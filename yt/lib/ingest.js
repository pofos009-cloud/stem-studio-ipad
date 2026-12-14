// รุ่น iPad YouTube — สร้างจาก extension/lib/ingest.js ด้วย tools/make-ipad-yt.cjs (เพิ่ม AAC)
// รับไบต์เสียงที่ดักจากตัวเล่น YouTube → แกะ WebM → ถอดรหัส Opus → เก็บเป็นเสียง 48 kHz ตามเวลาในเพลง
import { WebmDemuxer } from './webm.js'
import { OpusDecoder } from './decoder.js'
import { PcmStore } from './pcm-store.js'
import { Mp4AacDemuxer } from './mp4aac.js'
import { AacDecoder } from './aac-decoder.js'

// iPad Safari: YouTube ส่งเสียงเป็น fMP4/AAC → แปลงผลจากตัวแกะ mp4 ให้หน้าตาเหมือน WebmDemuxer
class Mp4Adapter {
  constructor() { this.d = new Mp4AacDemuxer() }
  resetBytes() { this.d.buf = new Uint8Array(0) }
  push(bytes) {
    const r = this.d.push(bytes)
    const ev = []
    if (r.config) ev.push({ kind: 'config', codec: r.config.codec, sampleRate: r.config.sampleRate, channels: r.config.numberOfChannels, description: r.config.description })
    for (const f of r.frames) ev.push({ kind: 'frame', ts: f.ts, dur: f.dur, data: f.data })
    return ev
  }
}
const isMp4 = (mime) => /mp4/i.test(mime || '') && /mp4a/i.test(mime || '')

export class Ingest {
  constructor({ onWarn } = {}) {
    this.onWarn = onWarn || (() => {})
    this.streams = new Map() // sb → { ms, mime, demux, dec, off }
    // PCM 16 บิต (~190 KB/วิ) เก็บเฉพาะรอบตำแหน่งที่เล่น · ไบต์ Opus (เล็กมาก) เก็บทั้งเพลง ใช้ถอดรหัสใหม่เฉพาะช่วงตอนเลื่อนเพลง
    this.store = new PcmStore({ rate: 48000, channels: 2, int16: true })
    this.activeMs = null
    this.unsupported = null
    this.jobId = 0
    this.paused = true // ยังไม่เปิดแยกเสียง = แกะอย่างเดียว ไม่ถอดรหัส (ไม่กิน CPU/RAM)
  }

  /** ตัวเล่นเปลี่ยน MediaSource (เปิดคลิปใหม่/โฆษณา) → ใช้เฉพาะสตรีมของอันที่เล่นอยู่ */
  setActiveMs(ms) {
    if (ms === this.activeMs) return false
    this.activeMs = ms
    this.store.clear()
    this.unsupported = null
    for (const [sb, s] of this.streams) {
      if (s.ms !== ms) { s.dec && s.dec.close(); this.streams.delete(sb) }
    }
    return true
  }

  add(sb, ms, mime) {
    this.lastMs = ms
    const s = { ms, mime, demux: null, dec: null, off: 0, chunks: [] }
    if (/webm/i.test(mime) && /opus/i.test(mime)) {
      s.demux = new WebmDemuxer()
      s.dec = new OpusDecoder(
        (ts, planes, rate) => this.pcm(s, ts, planes, rate),
        (e) => this.onWarn('ถอดรหัสเสียงผิดพลาด: ' + (e && e.message || e)),
      )
    } else if (isMp4(mime)) {
      s.demux = new Mp4Adapter()
      s.dec = new AacDecoder(
        (ts, planes, rate) => this.pcm(s, ts, planes, rate),
        (e) => this.onWarn('ถอดรหัสเสียง AAC ผิดพลาด: ' + (e && e.message || e)),
      )
    } else if (ms === this.activeMs || this.activeMs == null) {
      this.unsupported = mime
    }
    this.streams.set(sb, s)
  }

  data(sb, ms, bytes, off) {
    let s = this.streams.get(sb)
    if (!s) return
    s.chunks.push({ bytes, off })
    s.bytes = (s.bytes || 0) + bytes.length
    this.rxBytes = (this.rxBytes || 0) + bytes.length // ไบต์ที่โหลดจากเน็ตสะสม (ช่องความเร็วโหลด)
    // คลิปยาว: เก็บก้อนแรก (หัวไฟล์) + ล่าสุดไม่เกิน 16 MB — ไม่ให้ RAM โตตามความยาวคลิป และถอดรหัสซ้ำไม่ต้องแกะทั้งคลิป
    while (s.bytes > 16 * 1048576 && s.chunks.length > 2) {
      const old = s.chunks.splice(1, 1)[0]
      if (old.bytes) s.bytes -= old.bytes.length
    }
    this.feed(s, bytes, off, ms === this.activeMs) // แกะทุกก้อนเสมอ (ให้ตัวแกะไม่หลุดจังหวะ) แต่ถอดรหัสเฉพาะคลิปที่เล่นอยู่
  }

  abort(sb) {
    const s = this.streams.get(sb)
    if (!s) return
    s.chunks.push({ abort: true })
    if (s.demux && s.ms === this.activeMs) s.demux.resetBytes()
  }

  feed(s, bytes, off, decode = true) {
    if (!s.demux) return
    s.off = off || 0
    for (const ev of s.demux.push(bytes)) {
      if (ev.kind === 'config') {
        if (!/opus|mp4a/i.test(ev.codec || '')) { this.unsupported = ev.codec; continue }
        s.cfg = ev
        s.configured = false
      } else if (ev.kind === 'frame' && decode && !this.paused && s.cfg) {
        if (!s.configured) { s.dec.configure(s.cfg); s.configured = true }
        s.dec.decode({ ts: ev.ts + s.off, data: ev.data, dur: ev.dur })
      }
    }
  }

  /**
   * ถอดรหัสใหม่เฉพาะช่วง [fromSec, toSec) จากไบต์ Opus ที่เก็บไว้ (ตอนเลื่อนเพลงไปช่วงที่ PCM ถูกทิ้งไปแล้ว)
   * ทยอยทีละ 5 วิ ไม่ทำรวดเดียว — CPU/RAM ไม่พุ่ง · สั่งใหม่ระหว่างทำ = ยกเลิกงานเก่า
   */
  decodeRange(fromSec, toSec) {
    const job = ++this.jobId
    for (const s of this.streams.values()) {
      if (s.ms !== this.activeMs || !s.demux) continue
      const dm = isMp4(s.mime) ? new Mp4Adapter() : new WebmDemuxer()
      let cfg = null
      const frames = []
      for (const c of s.chunks) {
        if (c.abort) { dm.resetBytes(); continue }
        for (const ev of dm.push(c.bytes)) {
          if (ev.kind === 'config') cfg = ev
          else if (ev.kind === 'frame') {
            const ts = ev.ts + (c.off || 0)
            if (ts >= fromSec - 0.2 && ts < toSec) frames.push({ ts, data: ev.data, dur: ev.dur })
          }
        }
      }
      if (!cfg || !frames.length) continue
      frames.sort((a, b) => a.ts - b.ts)
      const dec = new (isMp4(s.mime) ? AacDecoder : OpusDecoder)((ts, planes, rate) => { if (job === this.jobId) this.pcm(s, ts, planes, rate) })
      dec.configure(cfg)
      let i = 0
      let last = -1
      const step = () => {
        if (job !== this.jobId) { dec.close(); return }
        const end = Math.min(frames.length, i + 250)
        for (; i < end; i++) {
          if (frames[i].ts === last) continue // ไบต์ซ้ำ (YouTube ป้อนช่วงเดิมซ้ำตอนเลื่อน)
          last = frames[i].ts
          dec.decode(frames[i])
        }
        if (i < frames.length) setTimeout(step, 20)
        else if (dec.dec) dec.dec.flush().catch(() => {}).finally(() => dec.close())
      }
      step()
    }
  }

  /** ทิ้ง PCM (ตอนปิดระบบ) — ไบต์ Opus ยังเก็บไว้ */
  dropPcm() {
    this.jobId++
    this.store.clear()
  }

  pcm(s, ts, planes, rate) {
    if (s.ms !== this.activeMs) return
    if (rate !== 48000) return // YouTube Opus = 48 kHz เสมอ
    this.store.write(Math.round(ts * 48000), planes)
  }

  /** ลดหน่วยความจำ: ไบต์ดิบเก็บไว้ทั้งเพลงได้ (Opus เล็กมาก ~20 KB/วิ) · PCM ทิ้งเฉพาะส่วนที่ไกลจากตำแหน่งเล่นมาก (คลิปยาว) */
  prune(fromSec, toSec) {
    this.store.prune(Math.floor(fromSec * 48000), Math.ceil(toSec * 48000))
  }

  /** มีเสียงต่อเนื่องจากวินาทีที่ sec ไปถึงไหน */
  reachSec(sec) {
    return this.store.reach(Math.round(sec * 48000)) / 48000
  }
}

