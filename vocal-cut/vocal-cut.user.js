// ==UserScript==
// @name         Vocal Cut · ตัดเสียงร้อง YouTube (iPad)
// @description  ตัดเสียงร้องในคลิป YouTube แบบสด ปุ่ม 0% / 25% / 100% แบบกล่อง T300 — ดักเสียงที่ YouTube โหลดมาแล้วตัดในเครื่อง ไม่ใช้ AI เบามาก
// @version      3.0.0
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @match        https://music.youtube.com/*
// @run-at       document-idle
// @inject-into  content
// @noframes
// @updateURL    https://pofos009-cloud.github.io/stem-studio-ipad/vocal-cut/vocal-cut.user.js
// @downloadURL  https://pofos009-cloud.github.io/stem-studio-ipad/vocal-cut/vocal-cut.user.js
// ==/UserScript==
// สร้างด้วย tools/make-ipad.py จาก extension/hook.js + capture.js + lib/mp4aac.js + content.js (ห้ามแก้ตรงนี้)
;(() => {
if (window.top !== window || window.__vcLoader) return
window.__vcLoader = true
const MINE = "3.0.0", URL_ = 'https://pofos009-cloud.github.io/stem-studio-ipad/vocal-cut/core.js'
const embedded = () => {
;(() => {
if (window.top !== window || window.__vcUS) return
window.__vcOld = ["2.7.0", "2.6.0", "2.5.0", "2.4.0", "2.3.0", "2.2.0"]
const latest = () => {
;(() => {
if (window.top !== window || window.__vcUS) return
window.__vcUS = true
window.__vcVer = "3.0.0"
const vcBad = (e) => { // เริ่มไม่สำเร็จ → บอกบนจอ จะได้รู้ว่าติดตรงไหน
  const d = document.createElement('div')
  d.textContent = '⚠ Vocal Cut ' + window.__vcVer + ': ' + (e && e.message || e)
  d.style.cssText = 'position:fixed;left:16px;bottom:96px;z-index:2147483647;background:#7f1d1d;color:#fff;padding:8px 12px;border-radius:10px;font:13px sans-serif;max-width:70vw'
  document.documentElement.appendChild(d)
}
const vcTry = (f) => { try { f() } catch (e) { const t = setInterval(() => { if (document.documentElement) { clearInterval(t); vcBad(e) } }, 200) } }
vcTry(() => {
// ---- วางตัวดักเสียงลงในหน้า YouTube จริง: ยืม nonce ของหน้า + นโยบาย Trusted Types (แบบเดียวกับ Stem Studio iPad) ----
;(() => {
  const HOOK = "// รันในหน้า YouTube เอง (world: MAIN) ก่อนสคริปต์ YouTube — สำเนาไบต์เสียงที่ตัวเล่นป้อนให้ MediaSource\n// ได้เสียง \"ล่วงหน้า\" ตามที่ YouTube โหลดไว้ → ส่งให้ AI ในคอมแยกก่อนถึงตำแหน่งที่เล่นจริง (แนวเดียวกับ Stem Studio)\n// ไม่แก้ข้อมูลที่ส่งให้ตัวเล่น — แค่สำเนาออกมา\n(() => {\n  if (window.__vcHook) return\n  window.__vcHook = true\n  const MSx = window.MediaSource || window.ManagedMediaSource // iPad ใช้ ManagedMediaSource\n  const SBx = window.SourceBuffer || window.ManagedSourceBuffer\n  if (!MSx || !SBx) return\n  document.documentElement.setAttribute('data-vc-hook', '1')\n  let nextMs = 1, nextSb = 1\n  const ids = new WeakMap()\n  const post = (msg, tr) => { try { window.postMessage(Object.assign({ __vc: 1 }, msg), location.origin, tr || []) } catch { /* ไม่เป็นไร */ } }\n  const idOf = (ms) => { let id = ids.get(ms); if (!id) { id = nextMs++; ids.set(ms, id) } return id }\n\n  const oUrl = URL.createObjectURL\n  URL.createObjectURL = function (o) {\n    const url = oUrl.apply(this, arguments)\n    try { if ((o instanceof MSx || (window.ManagedMediaSource && o instanceof window.ManagedMediaSource))) post({ type: 'ms-url', ms: idOf(o), url }) } catch { /* ไม่เป็นไร */ }\n    return url\n  }\n  const oAdd = MSx.prototype.addSourceBuffer\n  MSx.prototype.addSourceBuffer = function (mime) {\n    const sb = oAdd.apply(this, arguments)\n    try { if (/^audio\\//i.test(String(mime))) { sb.__vc = { id: nextSb++, ms: idOf(this) }; post({ type: 'sb-add', sb: sb.__vc.id, ms: sb.__vc.ms, mime: String(mime) }) } } catch { /* ไม่เป็นไร */ }\n    return sb\n  }\n  const oApp = SBx.prototype.appendBuffer\n  SBx.prototype.appendBuffer = function (data) {\n    const t = this.__vc\n    if (t) {\n      try {\n        const u8 = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data)\n        const c = u8.slice()\n        post({ type: 'sb-data', sb: t.id, ms: t.ms, off: this.timestampOffset || 0, data: c.buffer }, [c.buffer])\n      } catch { /* ไม่เป็นไร */ }\n    }\n    return oApp.apply(this, arguments)\n  }\n  if (window.ManagedMediaSource && window.ManagedMediaSource !== MSx) {\n    const M2 = window.ManagedMediaSource, a2 = M2.prototype.addSourceBuffer\n    M2.prototype.addSourceBuffer = function (mime) {\n      const sb = a2.apply(this, arguments)\n      try { if (/^audio\\//i.test(String(mime))) { sb.__vc = { id: nextSb++, ms: idOf(this) }; post({ type: 'sb-add', sb: sb.__vc.id, ms: sb.__vc.ms, mime: String(mime) }) } } catch { /* ไม่เป็นไร */ }\n      return sb\n    }\n    const S2 = window.ManagedSourceBuffer\n    if (S2 && S2.prototype.appendBuffer !== SBx.prototype.appendBuffer) {\n      const ap2 = S2.prototype.appendBuffer\n      S2.prototype.appendBuffer = function (data) {\n        const t = this.__vc\n        if (t) { try { const u8 = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data); const c = u8.slice(); post({ type: 'sb-data', sb: t.id, ms: t.ms, off: this.timestampOffset || 0, data: c.buffer }, [c.buffer]) } catch { /* ไม่เป็นไร */ } }\n        return ap2.apply(this, arguments)\n      }\n    }\n  }\n  const oAbort = SBx.prototype.abort\n  SBx.prototype.abort = function () {\n    if (this.__vc) post({ type: 'sb-abort', sb: this.__vc.id, ms: this.__vc.ms })\n    return oAbort.apply(this, arguments)\n  }\n})()\n;(() => {\n  if (window.__vcReload) return\n  window.__vcReload = true\n  const reload = () => { try {\n    const v = document.querySelector('#movie_player video') || document.querySelector('video')\n    if (!v || !/^blob:/.test(v.currentSrc || v.src || '')) return\n    const p = document.getElementById('movie_player'), vd = p && p.getVideoData && p.getVideoData()\n    if (!vd || !vd.video_id || !p.loadVideoById) return\n    const t = p.getCurrentTime ? p.getCurrentTime() : 0, paused = v.paused\n    p.loadVideoById({ videoId: vd.video_id, startSeconds: t })\n    if (paused) setTimeout(() => { try { p.pauseVideo() } catch { /* ไม่เป็นไร */ } }, 800)\n  } catch { /* ไม่เป็นไร */ } }\n  window.addEventListener('message', (e) => { if (e.source === window && e.data && e.data.__vc === 2 && e.data.type === 'reload') reload() }) // content.js ขอเมื่อดักเสียงคลิปนี้ไม่ได้\n  if (document.readyState !== 'loading') reload() // วางช้า ก้อนแรกผ่านไปแล้ว → โหลดคลิปใหม่\n})()\n"
  let pol = null
  try { if (window.trustedTypes && trustedTypes.createPolicy) pol = trustedTypes.createPolicy('vc-hook', { createScript: (x) => x }) } catch { /* มีแล้ว */ }
  const hooked = () => document.documentElement && document.documentElement.getAttribute('data-vc-hook') === '1'
  let tries = 0, lastN = null
  function inject() {
    if (hooked()) return true
    const ns = document.querySelector('script[nonce]')
    const n = ns ? (ns.nonce || ns.getAttribute('nonce') || '') : ''
    if (n === lastN || ++tries > 20) return false // ลองใหม่เฉพาะเมื่อได้ nonce ใหม่ (กันวนจนหน้าค้าง)
    lastN = n
    try {
      const sc = document.createElement('script')
      if (n) sc.nonce = n
      sc.textContent = pol ? pol.createScript(HOOK) : HOOK
      ;(document.head || document.documentElement).appendChild(sc)
      sc.remove()
    } catch { /* ยังวางไม่ได้ */ }
    return hooked()
  }
  if (!inject()) {
    const mo = new MutationObserver(() => { if (inject()) mo.disconnect() })
    mo.observe(document, { childList: true, subtree: true })
    setTimeout(() => mo.disconnect(), 20000)
  }
})()

})
vcTry(() => {
// รับไบต์เสียงจาก hook.js ตั้งแต่หน้าเริ่มโหลด (ก้อนแรกคือหัวไฟล์ ห้ามพลาด) เก็บไว้ให้โหมด AI ใน content.js ใช้
(() => {
  if (window.__vcCap) return
  const cap = (window.__vcCap = { msUrls: new Map(), streams: new Map(), listeners: new Set() })
  window.addEventListener('message', (e) => {
    const d = e.data
    if (e.source !== window || !d || d.__vc !== 1) return
    if (d.type === 'ms-url') cap.msUrls.set(d.url, d.ms)
    else if (d.type === 'sb-add') {
      for (const [k, o] of cap.streams) if (o.ms < d.ms - 6) cap.streams.delete(k) // คลิปเก่ามากแล้ว คืนหน่วยความจำ
      cap.streams.set(d.sb, { ms: d.ms, mime: d.mime, items: [], bytes: 0 })
    }
    else if (d.type === 'sb-data' || d.type === 'sb-abort') {
      const s = cap.streams.get(d.sb)
      if (!s) return
      const it = d.type === 'sb-abort' ? { abort: true } : { data: new Uint8Array(d.data), off: d.off }
      s.items.push(it)
      if (it.data) s.bytes += it.data.length
      // เก็บหัวไฟล์ + ล่าสุดไม่เกิน 24 MB (Opus ~1 MB/นาที = เพลงยาวมากก็พอ)
      while (s.bytes > 24 * 1048576 && s.items.length > 2) { const o = s.items.splice(1, 1)[0]; if (o.data) s.bytes -= o.data.length }
    } else return
    const st = cap.streams.get(d.sb); cap.listeners.forEach((f) => { try { f(d, st, st && st.items[st.items.length - 1]) } catch { /* ไม่เป็นไร */ } })
  })
})()

})
vcTry(() => {
// แกะเสียง AAC จากไฟล์ fMP4 ที่ YouTube ป้อนให้ MediaSource (Safari ได้ audio/mp4 mp4a.40.2 แทน webm/opus)
// ใช้: const d = new Mp4AacDemuxer(); d.push(u8) → คืน { config?, frames: [{ ts (วินาที), dur, data }] }
// config = { codec: 'mp4a.40.2', sampleRate, numberOfChannels, description } ส่งให้ AudioDecoder.configure ได้ตรงๆ
;(function (root) {
  const u32 = (b, o) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]
  const typ = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3])
  const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'moof', 'traf', 'mvex', 'edts'])

  function boxes(b, start, end, cb) {
    let o = start
    while (o + 8 <= end) {
      let size = u32(b, o)
      const t = typ(b, o + 4)
      let hdr = 8
      if (size === 1) { size = u32(b, o + 8) * 4294967296 + u32(b, o + 12); hdr = 16 } else if (size === 0) size = end - o
      if (size < hdr || o + size > end) return o // ก้อนยังไม่ครบ
      cb(t, o, o + hdr, o + size)
      o += size
    }
    return o
  }

  // อ่านความยาวแบบ descriptor ของ esds
  function descLen(b, o) { let n = 0, i = 0; for (; i < 4; i++) { const c = b[o + i]; n = (n << 7) | (c & 0x7f); if (!(c & 0x80)) break } return [n, i + 1] }
  function parseEsds(b, s, e) {
    let o = s + 4 // version+flags
    while (o < e) {
      const tag = b[o]; const [len, ll] = descLen(b, o + 1); const body = o + 1 + ll
      if (tag === 0x03) { o = body + 3; const f = b[body + 2]; if (f & 0x80) o += 2; if (f & 0x40) o += 1 + b[o]; if (f & 0x20) o += 2; continue }
      if (tag === 0x04) { o = body + 13; continue }
      if (tag === 0x05) return b.slice(body, body + len)
      o = body + len
    }
    return null
  }

  class Mp4AacDemuxer {
    constructor() { this.buf = new Uint8Array(0); this.timescale = 0; this.config = null; this.trackId = 0; this.defDur = 0; this.defSize = 0 }

    push(u8) {
      const nb = new Uint8Array(this.buf.length + u8.length); nb.set(this.buf); nb.set(u8, this.buf.length); this.buf = nb
      const b = this.buf, out = { frames: [] }
      let moof = null
      const used = boxes(b, 0, b.length, (t, o, s, e) => {
        if (t === 'moov') { this.readMoov(b, s, e); out.config = this.config }
        else if (t === 'moof') moof = this.readMoof(b, o, s, e)
        else if (t === 'mdat' && moof) {
          for (const r of moof) {
            let p = r.dataStart, ts = r.base
            for (const smp of r.samples) {
              if (p + smp.size <= e) out.frames.push({ ts: ts / this.timescale, dur: smp.dur / this.timescale, data: b.slice(p, p + smp.size) })
              p += smp.size; ts += smp.dur
            }
          }
          moof = null
        }
      })
      // เก็บเฉพาะส่วนที่ยังแกะไม่ได้ (moof ที่ยังไม่มี mdat ก็ต้องเก็บไว้ด้วย)
      this.buf = b.slice(moof ? this.lastMoofAt : used)
      return out
    }

    readMoov(b, s, e) {
      const walk = (s, e) => boxes(b, s, e, (t, o, cs, ce) => {
        if (CONTAINERS.has(t)) return walk(cs, ce)
        if (t === 'mdhd') { const v = b[cs]; this.timescale = u32(b, cs + (v === 1 ? 20 : 12)) }
        else if (t === 'tkhd') { const v = b[cs]; this.trackId = u32(b, cs + (v === 1 ? 20 : 12)) }
        else if (t === 'trex') { this.defDur = u32(b, cs + 12); this.defSize = u32(b, cs + 16) }
        else if (t === 'stsd') boxes(b, cs + 8, ce, (t2, o2, s2, e2) => {
          if (t2 !== 'mp4a') return
          const ch = (b[s2 + 16] << 8) | b[s2 + 17], rate = u32(b, s2 + 24) >>> 16
          boxes(b, s2 + 28, e2, (t3, o3, s3, e3) => {
            if (t3 !== 'esds') return
            const asc = parseEsds(b, s3, e3)
            this.config = { codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: ch, description: asc }
            if (asc && asc.length >= 2) { const ot = asc[0] >> 3; this.config.codec = 'mp4a.40.' + ot }
          })
        })
      })
      walk(s, e)
    }

    readMoof(b, mo, s, e) {
      this.lastMoofAt = mo
      const runs = []
      boxes(b, s, e, (t, o, cs, ce) => {
        if (t !== 'traf') return
        let base = 0, dDur = this.defDur, dSize = this.defSize, baseOff = mo
        const pending = []
        boxes(b, cs, ce, (t2, o2, s2) => {
          const fl = (b[s2 + 1] << 16) | (b[s2 + 2] << 8) | b[s2 + 3]
          if (t2 === 'tfhd') {
            let p = s2 + 8
            if (fl & 1) { baseOff = u32(b, p) * 4294967296 + u32(b, p + 4); p += 8 } // ไม่ค่อยเจอ (ไบต์นับจากต้นไฟล์) — ถือว่าก้อนนี้เริ่มที่ 0
            if (fl & 2) p += 4
            if (fl & 8) { dDur = u32(b, p); p += 4 }
            if (fl & 0x10) { dSize = u32(b, p); p += 4 }
          } else if (t2 === 'tfdt') base = b[s2] === 1 ? u32(b, s2 + 4) * 4294967296 + u32(b, s2 + 8) : u32(b, s2 + 4)
          else if (t2 === 'trun') {
            const n = u32(b, s2 + 4); let p = s2 + 8, dataOff = 0
            if (fl & 1) { dataOff = u32(b, p) | 0; p += 4 }
            if (fl & 4) p += 4
            const samples = []
            for (let i = 0; i < n; i++) {
              let dur = dDur, size = dSize
              if (fl & 0x100) { dur = u32(b, p); p += 4 }
              if (fl & 0x200) { size = u32(b, p); p += 4 }
              if (fl & 0x400) p += 4
              if (fl & 0x800) p += 4
              samples.push({ dur, size })
            }
            pending.push({ dataOff, samples })
          }
        })
        for (const r of pending) { runs.push({ base, dataStart: baseOff + r.dataOff, samples: r.samples }); for (const x of r.samples) base += x.dur }
      })
      return runs
    }
  }
  root.Mp4AacDemuxer = Mp4AacDemuxer
  if (typeof module !== 'undefined') module.exports = { Mp4AacDemuxer }
})(typeof self !== 'undefined' ? self : globalThis)



})
vcTry(() => {
// ตัวแกะไฟล์ WebM แบบไหลต่อเนื่อง — รับไบต์ทีละก้อนตามที่ YouTube ป้อนให้ตัวเล่น (ก้อนไม่ตรงขอบ element)
// แล้วคืนเฟรมเสียง Opus พร้อมเวลา (วินาที) ออกมาทีละเฟรม

const ID = {
  EBML: 0x1a45dfa3,
  SEGMENT: 0x18538067,
  INFO: 0x1549a966,
  TIMECODE_SCALE: 0x2ad7b1,
  TRACKS: 0x1654ae6b,
  TRACK_ENTRY: 0xae,
  TRACK_NUMBER: 0xd7,
  TRACK_TYPE: 0x83,
  CODEC_ID: 0x86,
  CODEC_PRIVATE: 0x63a2,
  CODEC_DELAY: 0x56aa,
  AUDIO: 0xe1,
  SAMPLING_FREQ: 0xb5,
  CHANNELS: 0x9f,
  CLUSTER: 0x1f43b675,
  TIMECODE: 0xe7,
  SIMPLE_BLOCK: 0xa3,
  BLOCK_GROUP: 0xa0,
  BLOCK: 0xa1,
}

// element ที่ "เดินเข้าไปข้างใน" ได้เลยโดยไม่ต้องรอให้ครบทั้งก้อน
const ENTER = new Set([ID.SEGMENT, ID.INFO, ID.TRACKS, ID.TRACK_ENTRY, ID.AUDIO, ID.CLUSTER, ID.BLOCK_GROUP])

/** อ่านเลขความยาวแปรผันของ EBML — คืน null ถ้าไบต์ยังมาไม่ครบ */
function readVint(buf, pos, keepMarker) {
  if (pos >= buf.length) return null
  const first = buf[pos]
  if (first === 0) return { bad: true }
  let len = 1
  while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++
  if (pos + len > buf.length) return null
  let value = keepMarker ? first : first & (0xff >> len)
  let allOnes = value === (0xff >> len)
  for (let i = 1; i < len; i++) {
    value = value * 256 + buf[pos + i]
    if (buf[pos + i] !== 0xff) allOnes = false
  }
  return { value, len, unknown: !keepMarker && allOnes }
}

function readUint(buf, pos, len) {
  let v = 0
  for (let i = 0; i < len; i++) v = v * 256 + buf[pos + i]
  return v
}

function readFloat(buf, pos, len) {
  const dv = new DataView(buf.buffer, buf.byteOffset + pos, len)
  return len === 4 ? dv.getFloat32(0) : dv.getFloat64(0)
}

class WebmDemuxer {
  constructor() {
    this.buf = new Uint8Array(0)
    this.skip = 0
    this.scale = 1e6
    this.tracks = []
    this.cur = null
    this.clusterTc = null
    this.audioTrack = null
    this.configSent = false
  }

  /** ตัดไบต์ค้างทิ้ง (ตอน YouTube สั่ง abort/กระโดดเวลา) แต่จำข้อมูลแทร็กไว้ */
  resetBytes() {
    this.buf = new Uint8Array(0)
    this.skip = 0
    this.clusterTc = null
  }

  /**
   * ป้อนไบต์ก้อนใหม่ → คืนรายการเหตุการณ์
   *   { kind: 'config', codec, codecPrivate, sampleRate, channels, codecDelay }
   *   { kind: 'frame', ts, data }
   */
  push(chunk) {
    const out = []
    let data = chunk
    if (this.skip > 0) {
      const n = Math.min(this.skip, data.length)
      this.skip -= n
      data = data.subarray(n)
      if (!data.length) return out
    }
    if (this.buf.length) {
      const joined = new Uint8Array(this.buf.length + data.length)
      joined.set(this.buf, 0)
      joined.set(data, this.buf.length)
      data = joined
    }
    const buf = data
    let pos = 0
    while (pos < buf.length) {
      const id = readVint(buf, pos, true)
      if (!id) break
      if (id.bad) { pos++; continue }
      const size = readVint(buf, pos + id.len, false)
      if (!size) break
      if (size.bad) { pos++; continue }
      const hdr = id.len + size.len
      const eid = id.value

      if (ENTER.has(eid)) {
        pos += hdr
        if (eid === ID.CLUSTER) this.clusterTc = null
        else if (eid === ID.TRACK_ENTRY) { this.cur = {}; this.tracks.push(this.cur) }
        continue
      }
      if (eid === ID.EBML) {
        // ส่วนหัวไฟล์ใหม่ = สตรีมเริ่มใหม่ (เปลี่ยนคุณภาพเสียง) → ล้างข้อมูลแทร็กเดิม
        this.tracks = []
        this.cur = null
        this.audioTrack = null
        this.configSent = false
        this.scale = 1e6
      }
      if (size.unknown) { pos += hdr; continue }
      const end = pos + hdr + size.value
      if (end > buf.length) {
        // element ใหญ่ที่ไม่ต้องใช้ (Cues, Void ฯลฯ) → ข้ามไบต์ที่จะตามมาโดยไม่เก็บ
        if (!this.isLeafWeNeed(eid)) {
          this.skip = end - buf.length
          pos = buf.length
        }
        break
      }
      this.leaf(eid, buf, pos + hdr, size.value, out)
      pos = end
    }
    this.buf = pos < buf.length ? buf.slice(pos) : new Uint8Array(0)
    return out
  }

  isLeafWeNeed(eid) {
    return eid === ID.SIMPLE_BLOCK || eid === ID.BLOCK || eid === ID.CODEC_PRIVATE || eid === ID.TIMECODE ||
      eid === ID.EBML || eid === ID.TIMECODE_SCALE || eid === ID.CODEC_ID || eid === ID.SAMPLING_FREQ ||
      eid === ID.CHANNELS || eid === ID.TRACK_NUMBER || eid === ID.TRACK_TYPE || eid === ID.CODEC_DELAY
  }

  leaf(eid, buf, p, len, out) {
    const t = this.cur
    switch (eid) {
      case ID.TIMECODE_SCALE: this.scale = readUint(buf, p, len); break
      case ID.TRACK_NUMBER: if (t) t.number = readUint(buf, p, len); break
      case ID.TRACK_TYPE: if (t) t.type = readUint(buf, p, len); break
      case ID.CODEC_ID: if (t) t.codec = String.fromCharCode(...buf.subarray(p, p + len)).replace(/\0+$/, ''); break
      case ID.CODEC_PRIVATE: if (t) t.codecPrivate = buf.slice(p, p + len); break
      case ID.CODEC_DELAY: if (t) t.codecDelay = readUint(buf, p, len); break
      case ID.SAMPLING_FREQ: if (t) t.sampleRate = readFloat(buf, p, len); break
      case ID.CHANNELS: if (t) t.channels = readUint(buf, p, len); break
      case ID.TIMECODE: this.clusterTc = readUint(buf, p, len); break
      case ID.SIMPLE_BLOCK:
      case ID.BLOCK: this.block(buf, p, len, out); break
      default: break
    }
  }

  block(buf, p, len, out) {
    if (this.clusterTc == null) return
    const tn = readVint(buf, p, false)
    if (!tn || tn.bad) return
    const track = this.findAudioTrack()
    if (!track || tn.value !== track.number) return
    const q = p + tn.len
    const rel = (buf[q] << 24 >> 16) | buf[q + 1] // int16 มีเครื่องหมาย
    const flags = buf[q + 2]
    if ((flags >> 1) & 3) return // เฟรมแบบรวมหลายก้อน (lacing) — YouTube ไม่ใช้กับ Opus
    if (!this.configSent) {
      this.configSent = true
      out.push({
        kind: 'config',
        codec: track.codec,
        codecPrivate: track.codecPrivate || null,
        sampleRate: track.sampleRate || 48000,
        channels: track.channels || 2,
        codecDelay: track.codecDelay || 0,
      })
    }
    out.push({
      kind: 'frame',
      ts: ((this.clusterTc + rel) * this.scale) / 1e9,
      data: buf.slice(q + 3, p + len),
    })
  }

  findAudioTrack() {
    if (this.audioTrack) return this.audioTrack
    this.audioTrack = this.tracks.find((t) => t.type === 2 || /^A_/.test(t.codec || '')) || null
    return this.audioTrack
  }
}


// ถอดรหัสเฟรม Opus เป็นเสียง PCM ด้วย WebCodecs (มีในเบราว์เซอร์อยู่แล้ว ไม่ต้องโหลดอะไรเพิ่ม)

class OpusDecoder {
  /** @param {(startSec:number, planes:Float32Array[], rate:number) => void} onPcm */
  constructor(onPcm, onError) {
    this.onPcm = onPcm
    this.onError = onError || (() => {})
    this.cfg = null
    this.dec = null
    this.expect = null
  }

  configure(cfg) {
    this.cfg = {
      codec: 'opus',
      sampleRate: cfg.sampleRate || 48000,
      numberOfChannels: cfg.channels || 2,
    }
    if (cfg.codecPrivate) this.cfg.description = cfg.codecPrivate
    this.restart()
  }

  restart() {
    const old = this.dec // ถอดของที่ค้างให้เสร็จก่อนค่อยปิด ไม่งั้นเสียงก่อนจุดกระโดดหาย
    if (old && old.state === 'configured') old.flush().catch(() => {}).then(() => { try { old.close() } catch { /* ปิดไปแล้ว */ } })
    this.expect = null
    const dec = new AudioDecoder({
      output: (ad) => this.output(ad),
      error: (e) => { this.onError(e); if (this.dec === dec) this.dec = null },
    })
    this.dec = dec
    dec.configure(this.cfg)
  }

  output(ad) {
    try {
      const n = ad.numberOfFrames
      const ch = Math.min(ad.numberOfChannels, 2)
      const planes = []
      for (let c = 0; c < ch; c++) {
        const p = new Float32Array(n)
        ad.copyTo(p, { planeIndex: c, format: 'f32-planar' })
        planes.push(p)
      }
      if (ch === 1) planes.push(planes[0])
      this.onPcm(ad.timestamp / 1e6, planes, ad.sampleRate)
    } finally {
      ad.close()
    }
  }

  /** frame = { ts (วินาที), data } — เวลากระโดด (ผู้ใช้เลื่อนเพลง) จะเริ่มตัวถอดรหัสใหม่ */
  decode(frame) {
    if (!this.cfg) return
    if (!this.dec || this.dec.state === 'closed') this.restart()
    if (this.expect != null && Math.abs(frame.ts - this.expect) > 0.03) this.restart()
    // ความยาวเฟรม Opus ของ YouTube = 20 ms (อ่านจาก TOC ได้ แต่เดาไว้ก่อนแล้วปรับตามเฟรมถัดไป)
    this.expect = frame.ts + opusFrameSec(frame.data)
    this.dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(frame.ts * 1e6), data: frame.data }))
  }

  close() {
    try { if (this.dec && this.dec.state !== 'closed') this.dec.close() } catch { /* ไม่เป็นไร */ }
    this.dec = null
  }
}

/** ความยาวเสียงในแพ็กเก็ต Opus จากไบต์ TOC (RFC 6716 §3.1) */
function opusFrameSec(pkt) {
  if (!pkt || !pkt.length) return 0.02
  const toc = pkt[0]
  const config = toc >> 3
  let frameMs
  if (config < 12) frameMs = [10, 20, 40, 60][config & 3]
  else if (config < 16) frameMs = [10, 20][config & 1]
  else frameMs = [2.5, 5, 10, 20][config & 3]
  const code = toc & 3
  let count = 1
  if (code === 1 || code === 2) count = 2
  else if (code === 3) count = (pkt[1] || 0) & 0x3f
  return (frameMs * count) / 1000
}


globalThis.__vcMods = { WebmDemuxer, OpusDecoder }

})

let vcGone = false
const vcGo = () => { if (vcGone || !document.body) return; vcGone = true; clearInterval(vcT); vcTry(() => {
// Vocal Cut บน YouTube — ปุ่มเปิดแผง + แผงตัดเสียงร้อง (สูตรเดียวกับ engine/dsp.py แต่ใช้โหนด Web Audio ล้วน ไม่ต้องใช้ worklet)
(() => {
  if (window.__vocalCut) return
  window.__vocalCut = true
  const api = null
  const P = { on: false, level: 0, bass_keep: true, cutoff: 150, treble_keep: true, treble: 9000, mode: 'ai', aiq: 'smart', ahead: true, six: false, mx: [0, 0, 1, 1, 1, 1], eq: null, live: null, power: 'auto', cache: true, theme: 'teal', fx: 'full', viz: 'bars', mini: false, strength: 1, res: 'normal', mono: false, gain_db: 0, auto: true, tab: 'cut', open: false }
  let bypass = false

  // ---------- เก็บค่า ----------
  const store = {
    async load() {
      try {
        const r = api ? await api.storage.local.get('vc') : { vc: JSON.parse(localStorage.vcExt || 'null') }
        if (r && r.vc) Object.assign(P, r.vc)
        if (!api && !P.aiq6) { P.aiq = 'smart'; P.aiq6 = 1 } // รุ่น 2.6: แบบฉลาด (เบาครึ่งหนึ่ง เสียงร้องลอดน้อยกว่า) เป็นค่าเริ่มต้นครั้งเดียว
        if (!api && !P.aiDef) { P.mode = 'ai'; P.aiDef = 1 } // รุ่น 2.3: iPad มี AI ตัวเบาแล้ว → เปิดเป็นค่าเริ่มต้นครั้งเดียว
      } catch { /* ใช้ค่าเริ่มต้น */ }
      P.on = false // ต้องกดเปิดเองทุกครั้ง (Chrome ไม่ให้เปิดเสียงก่อนผู้ใช้คลิก)
    },
    save() {
      const v = { ...P }
      try { api ? api.storage.local.set({ vc: v }) : (localStorage.vcExt = JSON.stringify(v)) } catch { /* ไม่เป็นไร */ }
    },
  }

  // ---------- เสียง ----------
  // outL = aLL*L + aRL*R + k*LP(M),  outR = aLR*L + aRR*R + k*LP(M),  M = (L+R)/2
  // สเตอริโอ: aLL=aRR=1-k/2, aRL=aLR=-k/2  (= L - k*HP(M))
  // โมโน:    outL=outR=(1-k)*ch + k*((L-R)/2 + LP(M))

  // ---------- โหมดละเอียด: แยกเสียงกลางทีละความถี่ (STFT) ----------
  // ฟังก์ชันนี้ต้องไม่อ้างตัวแปรข้างนอก เพราะถูกแปลงเป็นข้อความไปรันใน AudioWorklet ด้วย
  function SpectralCore(sr, size) {
    const N = size || 2048, HOP = N / 4, HALF = N / 2
    const p = { active: false, vocal: 0, music: 1, strength: 0.8, low: 150, high: 9000, smooth: 0.5, gain: 1 }
    const win = new Float32Array(N)
    for (let i = 0; i < N; i++) win[i] = Math.sqrt(0.5 - 0.5 * Math.cos(2 * Math.PI * i / N))
    const inL = new Float32Array(N), inR = new Float32Array(N), olaL = new Float32Array(N), olaR = new Float32Array(N)
    const Q = N * 4, qL = new Float32Array(Q), qR = new Float32Array(Q)
    let qr = 0, qw = 0, qn = 0, fresh = 0
    const lr = new Float64Array(N), li = new Float64Array(N), rr = new Float64Array(N), ri = new Float64Array(N)
    const mask = new Float32Array(HALF + 1)
    // ตาราง bit-reverse และ twiddle คำนวณครั้งเดียว (ประหยัดเครื่อง)
    const rev = new Uint32Array(N)
    for (let i = 0, j = 0; i < N; i++) { rev[i] = j; let bit = N >> 1; while (j & bit) { j ^= bit; bit >>= 1 } j |= bit }
    const cosT = new Float64Array(HALF), sinT = new Float64Array(HALF)
    for (let i = 0; i < HALF; i++) { cosT[i] = Math.cos(2 * Math.PI * i / N); sinT[i] = Math.sin(2 * Math.PI * i / N) }
    function fft(re, im, inv) {
      for (let i = 0; i < N; i++) { const j = rev[i]; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t } }
      for (let len = 2; len <= N; len <<= 1) {
        const h = len >> 1, step = N / len
        for (let i = 0; i < N; i += len) {
          for (let j = 0; j < h; j++) {
            const cr = cosT[j * step], ci = inv ? sinT[j * step] : -sinT[j * step]
            const a = i + j, b = a + h
            const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr
            re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi
          }
        }
      }
    }
    function frame() {
      for (let i = 0; i < N; i++) { lr[i] = inL[i] * win[i]; rr[i] = inR[i] * win[i]; li[i] = 0; ri[i] = 0 }
      fft(lr, li, false); fft(rr, ri, false)
      const binHz = sr / N, kLo = Math.max(1, Math.floor(p.low / binHz)), kHi = Math.min(HALF, Math.ceil(p.high / binHz))
      const t0 = 0.98 - 0.5 * p.strength, att = 0.25 + 0.6 * (1 - p.smooth), rel = 0.08 + 0.5 * (1 - p.smooth)
      for (let k = 0; k <= HALF; k++) {
        let m = 0
        if (k >= kLo && k <= kHi) {
          const pl = lr[k] * lr[k] + li[k] * li[k], pr = rr[k] * rr[k] + ri[k] * ri[k], cross = lr[k] * rr[k] + li[k] * ri[k]
          const sim = pl + pr > 1e-12 ? (2 * cross) / (pl + pr) : 0 // 1 = ซ้ายขวาเหมือนกัน = เสียงกลาง
          m = sim <= t0 ? 0 : (sim - t0) / (1 - t0); m = m * m * (3 - 2 * m)
        }
        const pv = mask[k]; mask[k] = m > pv ? pv + (m - pv) * att : pv + (m - pv) * rel
      }
      const vg = p.vocal, mg = p.music
      for (let k = 0; k <= HALF; k++) {
        const m = k > 0 && k < HALF ? 0.25 * mask[k - 1] + 0.5 * mask[k] + 0.25 * mask[k + 1] : mask[k]
        const cR = 0.5 * (lr[k] + rr[k]) * m, cI = 0.5 * (li[k] + ri[k]) * m
        lr[k] = mg * (lr[k] - cR) + vg * cR; li[k] = mg * (li[k] - cI) + vg * cI
        rr[k] = mg * (rr[k] - cR) + vg * cR; ri[k] = mg * (ri[k] - cI) + vg * cI
        if (k > 0 && k < HALF) { lr[N - k] = lr[k]; li[N - k] = -li[k]; rr[N - k] = rr[k]; ri[N - k] = -ri[k] }
      }
      li[0] = ri[0] = li[HALF] = ri[HALF] = 0
      fft(lr, li, true); fft(rr, ri, true)
      const g = p.gain / N * 0.5 // Hann ซ้อนกันที่ hop N/4 รวมได้ 2
      for (let i = 0; i < N; i++) { olaL[i] += lr[i] * win[i] * g; olaR[i] += rr[i] * win[i] * g }
      for (let i = 0; i < HOP; i++) { qL[qw] = olaL[i]; qR[qw] = olaR[i]; qw = (qw + 1) % Q }
      qn = Math.min(Q, qn + HOP)
      olaL.copyWithin(0, HOP); olaL.fill(0, N - HOP); olaR.copyWithin(0, HOP); olaR.fill(0, N - HOP)
    }
    return {
      latency: N / sr,
      set(o) { Object.assign(p, o) },
      run(L, R, oL, oR) {
        const n = L.length
        if (!p.active) { oL.fill(0); oR.fill(0); return }
        for (let i = 0; i < n;) { // รับทีละช่วงจนครบ HOP แล้วประมวลผลหนึ่งเฟรม
          const c = Math.min(n - i, HOP - fresh)
          inL.copyWithin(0, c); inR.copyWithin(0, c)
          inL.set(L.subarray(i, i + c), N - c); inR.set(R.subarray(i, i + c), N - c)
          i += c; fresh += c
          if (fresh === HOP) { fresh = 0; frame() }
        }
        for (let i = 0; i < n; i++) {
          if (qn > 0) { oL[i] = qL[qr]; oR[i] = qR[qr]; qr = (qr + 1) % Q; qn-- } else { oL[i] = 0; oR[i] = 0 }
        }
      },
    }
  }

  const A = {
    ctx: null, nodes: null, srcs: new Map(), el: null, err: '', sp: null, spKind: '',
    build() {
      const c = (this.ctx = new AudioContext({ latencyHint: 'interactive' }))
      const g = (v = 1) => { const n = c.createGain(); n.gain.value = v; return n }
      const inp = g(); inp.channelCount = 2; inp.channelCountMode = 'explicit'; inp.channelInterpretation = 'speakers'
      const split = c.createChannelSplitter(2), merge = c.createChannelMerger(2)
      const LL = g(), RL = g(0), LR = g(0), RR = g()
      const mid = g(0.5)
      const bq1 = c.createBiquadFilter(), bq2 = c.createBiquadFilter()
      bq1.type = bq2.type = 'lowpass'; bq1.Q.value = 0.5412; bq2.Q.value = 1.3066 // 2 ตัวต่อกัน = Butterworth อันดับ 4 (Q แบบเส้นตรง)
      const lowL = g(0), lowR = g(0)
      // เก็บเสียงแหลม (ฉาบ ไฮแฮท ความใสของดนตรี) — ไม่ตัดย่านสูงกว่า treble Hz เพราะเสียงร้องอยู่ต่ำกว่านั้นเกือบหมด
      const hq1 = c.createBiquadFilter(), hq2 = c.createBiquadFilter()
      hq1.type = hq2.type = 'highpass'; hq1.Q.value = 0.5412; hq2.Q.value = 1.3066
      const hiL = g(0), hiR = g(0)
      const out = g(1)
      const lim = c.createDynamicsCompressor() // กันเสียงแตกเวลาเพิ่มความดัง
      lim.threshold.value = -3; lim.knee.value = 3; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.1
      inp.connect(split)
      split.connect(LL, 0); split.connect(LR, 0); split.connect(RL, 1); split.connect(RR, 1)
      split.connect(mid, 0); split.connect(mid, 1)
      mid.connect(bq1); bq1.connect(bq2); bq2.connect(lowL); bq2.connect(lowR)
      mid.connect(hq1); hq1.connect(hq2); hq2.connect(hiL); hq2.connect(hiR)
      hiL.connect(merge, 0, 0); hiR.connect(merge, 0, 1)
      LL.connect(merge, 0, 0); RL.connect(merge, 0, 0); lowL.connect(merge, 0, 0)
      LR.connect(merge, 0, 1); RR.connect(merge, 0, 1); lowR.connect(merge, 0, 1)
      const mix = g(), auto = g(), elG = g()
      const anEl = c.createAnalyser(); anEl.fftSize = 1024 // ตรวจว่าเสียงวิดีโอผ่านเข้าระบบเสียงของเราไหม
      elG.connect(inp) // เสียงจากตัววิดีโอโดยตรง (iPad: ปิดเมื่อมีเสียงที่ดักมาแทน)
      const bus = g(), eqDry = g(); bus.connect(eqDry); eqDry.connect(lim) // ทางผ่านไป EQ (ปิดอยู่ = ผ่านตรง)
      const anFx = c.createAnalyser(); anFx.fftSize = 2048; anFx.smoothingTimeConstant = 0.72; lim.connect(anFx) // ไว้วาดแสงตามเพลง
      merge.connect(out); out.connect(mix); const lvDry = g(); lvDry.connect(bus); mix.connect(auto); auto.connect(lvDry); lim.connect(c.destination)
      const spOut = g(0); spOut.connect(mix)
      const anOut = c.createAnalyser(); anOut.fftSize = 2048; mix.connect(anOut) // วัดความดังหลังตัด → ชดเชยอัตโนมัติ
      const an = c.createAnalyser(); an.fftSize = 1024; inp.connect(an) // ตรวจว่าได้เสียงคลิปจริงไหม
      this.nodes = { anEl, elG, inp, LL, RL, LR, RR, lowL, lowR, bq1, bq2, hiL, hiR, hq1, hq2, out, an, spOut, auto, anOut, mix, lim: bus, limR: lim, eqDry, anFx, lvDry }
      this.buildSpectral()
      // ถ้าเสียงยังไม่เริ่ม (เบราว์เซอร์รอการคลิก) คลิก/กดปุ่มใดๆ บนหน้าจะปลุกให้ทำงาน
      const wake = () => { if (c.state !== 'running') c.resume().catch(() => {}) }
      document.addEventListener('pointerdown', wake, true)
      document.addEventListener('keydown', wake, true)
      for (const ev of ['touchend', 'click']) document.addEventListener(ev, wake, true) // iPad นับเฉพาะปล่อยนิ้ว/คลิก
    },
    // ใช้ AudioWorklet (เธรดเสียงแยก ลื่นสุด) ถ้าหน้าเว็บยอม ไม่งั้นใช้ ScriptProcessor (ใช้ได้ทุกเครื่องรวม iPad รุ่นเก่า)
    async buildSpectral() {
      const c = this.ctx
      try {
        if (!c.audioWorklet) throw new Error('no worklet')
        const src = `const SpectralCore = ${SpectralCore.toString()};
class VC extends AudioWorkletProcessor {
  constructor(o) { super(); this.c = SpectralCore(sampleRate, o.processorOptions && o.processorOptions.N); this.port.onmessage = (e) => this.c.set(e.data) }
  process(i, o) { const a = i[0], b = o[0]; if (!a || !a.length) { b[0].fill(0); if (b[1]) b[1].fill(0); return true } this.c.run(a[0], a[1] || a[0], b[0], b[1] || b[0]); return true }
}
registerProcessor('vc-spectral', VC)`
        const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))
        await Promise.race([c.audioWorklet.addModule(url), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 3000))])
        this.spKind = 'worklet'
      } catch { this.spKind = 'sp' }
      this.makeSpectral()
    },
    // สร้างตัวแยกตามความละเอียดที่เลือก (ปกติ 2048 / สูง 4096 จุด) — เปลี่ยนเมื่อไหร่ก็สร้างใหม่
    makeSpectral() {
      const c = this.ctx, n = this.nodes
      const N = P.res === 'high' ? 4096 : 2048
      if (this.spNode) { try { n.inp.disconnect(this.spNode); this.spNode.disconnect() } catch { /* ไม่เป็นไร */ } }
      if (this.spKind === 'worklet') {
        const w = new AudioWorkletNode(c, 'vc-spectral', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', processorOptions: { N } })
        this.sp = { set: (o) => w.port.postMessage(o), latency: N / c.sampleRate }
        this.spNode = w
      } else {
        const core = SpectralCore(c.sampleRate, N)
        const sp = c.createScriptProcessor(1024, 2, 2)
        sp.onaudioprocess = (e) => {
          const ib = e.inputBuffer, ob = e.outputBuffer
          core.run(ib.getChannelData(0), ib.getChannelData(ib.numberOfChannels > 1 ? 1 : 0), ob.getChannelData(0), ob.getChannelData(1))
        }
        this.sp = { set: (o) => core.set(o), latency: core.latency + 1024 / c.sampleRate }
        this.spNode = sp
      }
      this.spN = N
      n.inp.connect(this.spNode); this.spNode.connect(n.spOut)
      this.apply(true)
      render()
    },
    attach(el) {
      if (!el || !this.ctx) return
      this.el = el
      if (this.srcs.has(el)) return
      try {
        const s = this.ctx.createMediaElementSource(el)
        s.connect(this.nodes.elG); s.connect(this.nodes.anEl)
        this.srcs.set(el, s)
        this.err = ''
      } catch (e) {
        this.err = 'ต่อเสียงคลิปนี้ไม่ได้ — ส่วนเสริม "แยกเสียง (Stem Studio)" อาจใช้เสียงคลิปนี้อยู่ ให้ปิดโหมดของตัวนั้นแล้วรีเฟรชหน้า (F5)'
      }
    },
    async start() {
      if (!this.ctx) this.build()
      // resume() อาจค้างรอการคลิกบนหน้า → รอไม่เกิน 0.4 วิ แล้วทำต่อ
      if (this.ctx.state !== 'running') { try { await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 400))]) } catch { /* ไม่เป็นไร */ } }
      this.attach(findVideo())
      this.apply(true)
    },
    apply(now) {
      if (!this.nodes) return
      const n = this.nodes, t = this.ctx.currentTime, tc = now ? 0.001 : 0.015
      const set = (node, v) => node.gain.setTargetAtTime(v, t, tc)
      if (this.spNode && this.spN !== (P.res === 'high' ? 4096 : 2048)) this.makeSpectral()
      const fine = P.on && P.mode === 'fine' && !!this.sp
      if (P.mode === 't300') { if (P.cutoff < 120) P.cutoff = 120; if (P.treble > 10000) P.treble = 10000 }
      const k = P.on && !fine && !bypass ? 1 - P.level : 0
      const gain = Math.pow(10, P.gain_db / 20)
      if (this.sp) this.sp.set({ active: fine, vocal: bypass ? 1 : P.level, music: 1, strength: P.strength, low: P.bass_keep ? P.cutoff : 40, high: P.treble_keep ? P.treble : 20000, smooth: 0.8, gain: P.level < 1 ? gain : 1 })
      set(n.spOut, fine ? 1 : 0)
      if (P.mono) { set(n.LL, 1 - 0.5 * k); set(n.RL, -0.5 * k); set(n.LR, 0.5 * k); set(n.RR, 1 - 1.5 * k) }
      else { set(n.LL, 1 - 0.5 * k); set(n.RL, -0.5 * k); set(n.LR, -0.5 * k); set(n.RR, 1 - 0.5 * k) }
      const low = P.bass_keep ? k : 0
      set(n.lowL, low); set(n.lowR, low)
      const hi = P.treble_keep ? k : 0
      set(n.hiL, hi); set(n.hiR, hi)
      n.hq1.frequency.setTargetAtTime(P.treble, t, tc); n.hq2.frequency.setTargetAtTime(P.treble, t, tc)
      n.bq1.frequency.setTargetAtTime(P.cutoff, t, tc); n.bq2.frequency.setTargetAtTime(P.cutoff, t, tc)
      set(n.out, fine ? 0 : k > 0 ? gain : 1)
    },
    latency() {
      if (!this.ctx) return null
      const fine = P.on && P.mode === 'fine' && this.sp ? this.sp.latency : 0
      return Math.round(((this.ctx.baseLatency || 0) + (this.ctx.outputLatency || 0) + fine) * 1000)
    },
  }
  if (!api && (location.hostname === '127.0.0.1' || window.__vcForceDebug)) window.__vcDebug = { A, P } // เฉพาะตอนทดสอบในเครื่อง
  // ---------- โหมด AI: แยกจริงด้วยการ์ดจอในคอม (Vocal Cut AI) ----------
  // ใช้เสียงที่ YouTube โหลดล่วงหน้า (hook.js → capture.js) แยกเป็นท่อนละ 5 วิ ก่อนถึงตำแหน่งที่เล่น แล้วเล่นให้ตรงกับภาพ
  // ท่อนไหนยังไม่เสร็จ (เช่น เพิ่งเลื่อนเพลง) ใช้แบบ T300 แทนชั่วคราว เสียงไม่ขาด
  const AIX = {
    B: 5, M: 1, R: 48000,
    server: null, pingAt: 0, mods: null, ms: null, dur: 0,
    pages: new Map(), blocks: new Map(), ai: new Map(), streams: new Map(), inflight: 0,
    nodes: new Map(), anchor: null, gV: null, gM: null, cover: false, err: '', done: 0, listening: false,
  }
  window.__vcAI = AIX; window.__vcA = A // ใช้ตรวจในโลกแยกของส่วนเสริม (หน้า YouTube มองไม่เห็น)
  const b64e = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s) }
  const b64d = (str) => { const s = atob(str), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer }
  const aiMsg = (m) => new Promise((ok) => { try { api.runtime.sendMessage(Object.assign({ type: 'vc-ai' }, m), (r) => ok(r || { ok: false, error: api.runtime.lastError && api.runtime.lastError.message })) } catch (e) { ok({ ok: false, error: String(e) }) } })
  // iPad (สคริปต์ Userscripts): ไม่มีคอมช่วย → ใช้เสียงที่ดักจาก YouTube ป้อนเข้าตัวตัด T300 แทนเสียงจากตัววิดีโอ (Safari ส่งเสียงวิดีโอให้ Web Audio ไม่ได้ทุกเครื่อง)
  const capLocal = () => !api && !!window.__vcCap && document.documentElement.getAttribute('data-vc-hook') === '1' && !window.__vcNoCap
  function aiWanted() { return P.on && (api ? P.mode === 'ai' : capLocal()) }
  async function aiPing() {
    if (Date.now() - AIX.pingAt < 4000) return
    AIX.pingAt = Date.now()
    const r = await aiMsg({ op: 'ping' })
    AIX.server = r && r.ok ? r.info : null
  }
  function aiReset(ms) {
    for (const s of AIX.streams.values()) { try { s.dec && s.dec.close() } catch { /* ไม่เป็นไร */ } }
    aiStop(); AIX.ms = ms; AIX.pages.clear(); AIX.blocks.clear(); AIX.streams.clear(); AIX.done = 0
  }
  // ---- เก็บเสียง 48 kHz เป็นหน้าละ 1 วิ ----
  function aiWrite(ts, planes) {
    const R = AIX.R, n = planes[0].length
    let idx = Math.round(ts * R)
    for (let i = 0; i < n; ) {
      if (idx + i < 0) { i++; continue }
      const g = idx + i, pg = Math.floor(g / R), o = g - pg * R
      if (laLong() && !laIn(pg)) { AIX.trimmed = true; i += R - o; continue }
      let p = AIX.pages.get(pg)
      if (!p) { const Arr = api ? Float32Array : Int16Array; p = { L: new Arr(R), R: new Arr(R), f: new Uint8Array(Math.ceil(R / 960)) }; AIX.pages.set(pg, p) }
      const len = Math.min(n - i, R - o)
      if (api) { p.L.set(planes[0].subarray(i, i + len), o); p.R.set(planes[1].subarray(i, i + len), o) }
      else for (let q = 0; q < len; q++) { p.L[o + q] = Math.max(-1, Math.min(1, planes[0][i + q])) * 32767; p.R[o + q] = Math.max(-1, Math.min(1, planes[1][i + q])) * 32767 }
      for (let f = Math.floor(o / 960); f <= Math.floor((o + len - 1) / 960); f++) p.f[f] = 1
      i += len
    }
  }
  function aiCovered(a, b) {
    const R = AIX.R
    for (let g = Math.floor(a * R); g < Math.floor(b * R) - 960; g += 960) {
      const pg = Math.floor(g / R), p = AIX.pages.get(pg)
      if (!p || !p.f[Math.floor((g - pg * R) / 960)]) return false
    }
    return true
  }
  function aiRead(a, b) { // → [L, R] Float32Array
    const R = AIX.R, s0 = Math.round(a * R), n = Math.max(0, Math.round(b * R) - s0)
    const L = new Float32Array(n), Rr = new Float32Array(n)
    for (let i = 0; i < n; ) {
      const g = s0 + i, pg = Math.floor(g / R), o = g - pg * R, len = Math.min(n - i, R - o), p = AIX.pages.get(pg)
      if (p && api) { L.set(p.L.subarray(o, o + len), i); Rr.set(p.R.subarray(o, o + len), i) }
      else if (p) for (let q = 0; q < len; q++) { L[i + q] = p.L[o + q] / 32767; Rr[i + q] = p.R[o + q] / 32767 }
      i += len
    }
    return [L, Rr]
  }
  AIX.read = (a, b) => aiRead(a, b) // ใช้ตรวจ
  // ---- แกะ WebM/Opus ที่ดักได้ → PCM ----
  function aiFeed(sbId, s, it) {
    if (s.ms !== AIX.ms) return
    let st = AIX.streams.get(sbId)
    if (!st) {
      if (/mp4/i.test(s.mime)) { // Safari/iPad: YouTube ส่งเสียง AAC ใน MP4
        const Dm = globalThis.Mp4AacDemuxer || (AIX.mods && AIX.mods.Mp4AacDemuxer)
        if (!Dm || typeof AudioDecoder === 'undefined') { AIX.err = 'เครื่องนี้ถอดเสียง AAC ไม่ได้ (ต้อง iPadOS 26 ขึ้นไป)'; return }
        st = { aac: true, demux: new Dm(), dec: null, cfg: null, last: null }
        st.fresh = () => { // ตัวถอดเสียงนับเวลาต่อเนื่องเอง ไม่สนใจช่วงที่ข้าม → เริ่มตัวใหม่ทุกครั้งที่เวลากระโดด (เลื่อนเพลง)
          const old = st.dec
          if (old && old.state === 'configured') old.flush().catch(() => {}).then(() => { try { old.close() } catch { /* ปิดแล้ว */ } })
          st.dec = new AudioDecoder({
            output: (ad) => {
              try { if (AIX.streams.get(sbId) !== st) return; const n = ad.numberOfFrames, ch = ad.numberOfChannels, pl = []; for (let c = 0; c < 2; c++) { const a = new Float32Array(n); ad.copyTo(a, { planeIndex: Math.min(c, ch - 1), format: 'f32-planar' }); pl.push(a) } aiWrite(ad.timestamp / 1e6, pl) } finally { ad.close() }
            },
            error: (e) => { AIX.err = 'ถอดเสียงไม่ได้: ' + (e.message || e) },
          })
          st.dec.configure(st.cfg); st.last = null
        }
        AIX.streams.set(sbId, st)
      } else if (/webm/i.test(s.mime) && /opus/i.test(s.mime) && AIX.mods && AIX.mods.WebmDemuxer) {
        if (typeof AudioDecoder === 'undefined') { AIX.err = 'เครื่องนี้ถอดเสียง Opus ไม่ได้ (ต้อง iPadOS 26 ขึ้นไป)'; return }
        if (AIX.R !== 48000) { AIX.R = 48000; AIX.pages.clear(); AIX.blocks.clear(); AIX.ai = new Map() } // Opus ถอดออกมาเป็น 48 kHz เสมอ
        st = { demux: new AIX.mods.WebmDemuxer(), dec: null, cfg: null, configured: false }
        const me = st
        st.dec = new AIX.mods.OpusDecoder((ts, planes) => { if (AIX.streams.get(sbId) === me) aiWrite(ts, planes) }, (e) => { AIX.err = 'ถอดเสียง Opus ไม่ได้: ' + (e && e.message || e) })
        AIX.streams.set(sbId, st)
      } else { AIX.err = 'คลิปนี้ไม่ใช่เสียงที่รองรับ (' + s.mime + ') — ใช้แบบ T300 แทน'; return }
    }
    if (st.aac) {
      if (it.abort) { st.demux.buf = new Uint8Array(0); return }
      const r = st.demux.push(it.data)
      if (r.config) {
        if (AIX.R !== r.config.sampleRate) { AIX.R = r.config.sampleRate; AIX.pages.clear(); AIX.blocks.clear(); AIX.ai = new Map() }
        st.cfg = r.config; st.last = null
        try { st.fresh() } catch (e) { AIX.err = 'ถอดเสียงไม่ได้: ' + (e.message || e); return }
      }
      if (!st.cfg) return
      for (const f of r.frames) {
        const ts = f.ts + (it.off || 0)
        if (st.dec.state !== 'configured' || (st.last != null && Math.abs(ts - st.last) > 0.05)) { try { st.fresh() } catch { return } }
        st.dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(ts * 1e6), duration: Math.round(f.dur * 1e6), data: f.data }))
        st.last = ts + f.dur
      }
      return
    }
    if (it.abort) { st.demux.resetBytes(); return }
    for (const ev of st.demux.push(it.data)) {
      if (ev.kind === 'config') { st.cfg = ev; st.configured = false }
      else if (ev.kind === 'frame' && st.cfg) {
        if (!st.configured) { st.dec.configure(st.cfg); st.configured = true }
        st.dec.decode({ ts: ev.ts + (it.off || 0), data: ev.data })
      }
    }
  }
  async function aiEnsure(v) {
    if (!AIX.mods && !api) AIX.mods = globalThis.__vcMods || {}
    if (!AIX.mods) {
      const [w, d] = await Promise.all([import(api.runtime.getURL('lib/webm.js')), import(api.runtime.getURL('lib/decoder.js'))])
      AIX.mods = { WebmDemuxer: w.WebmDemuxer, OpusDecoder: d.OpusDecoder }
    }
    const cap = window.__vcCap
    if (!cap) { AIX.err = api ? 'โหลดหน้าใหม่ (F5) เพื่อเปิดโหมด AI' : ''; return false }
    const ms = cap.msUrls.get(v.src)
    if (!api) { // iPad: เล่นมา 4 วิแล้วยังดักเสียงคลิปนี้ไม่ได้ → ให้หน้าโหลดคลิปใหม่ตรงจุดเดิม (ไม่เกิน 2 ครั้ง)
      const pgv = new URLSearchParams(location.search).get('v')
      if (AIX.missV !== pgv) { AIX.missV = pgv; AIX.missAt = 0; AIX.missN = 0; AIX.missErr = '' }
      let got = false
      if (ms != null) for (const s of cap.streams.values()) if (s.ms === ms && s.bytes) { got = true; break }
      if (got) { AIX.missAt = 0; AIX.missN = 0; AIX.missErr = '' }
      else if (!v.paused && v.readyState >= 2) {
        if (!AIX.missAt) AIX.missAt = Date.now()
        else if (Date.now() - AIX.missAt > 4000) {
          if ((AIX.missN = (AIX.missN || 0) + 1) <= 2) { AIX.missAt = Date.now() + 3000; window.postMessage({ __vc: 2, type: 'reload' }, location.origin) }
          else { AIX.missAt = Date.now() + 1e9; AIX.missErr = 'ดักเสียงของคลิปนี้ไม่ได้ — ลองรีเฟรชหน้า' }
        }
      }
    }
    if (ms == null) return false
    if (ms !== AIX.ms) {
      AIX.cache = AIX.cache || new Map()
      if (AIX.ms != null) AIX.cache.set(AIX.ms, { pages: AIX.pages, blocks: AIX.blocks, streams: AIX.streams })
      const old = AIX.cache.get(ms)
      aiStop(); AIX.ms = ms; AIX.err = ''
      for (const st of (old ? old.streams : AIX.streams).values()) { try { st.dec && st.dec.close() } catch { /* ไม่เป็นไร */ } }
      AIX.pages = old ? old.pages : new Map(); AIX.blocks = old ? old.blocks : new Map(); AIX.streams = new Map(); AIX.ai = new Map()
      if (old) AIX.cache.delete(ms)
      for (const [sb, s] of cap.streams) if (s.ms === ms) for (const it of s.items) aiFeed(sb, s, it) // ย้อนป้อนที่โหลดมาแล้ว (รวมช่วงที่โหลดระหว่างโฆษณา)
      while (AIX.cache.size > (api ? 1 : 0)) AIX.cache.delete(AIX.cache.keys().next().value) // เก็บคลิปก่อนหน้าไว้ 1 คลิป
    }
    if (!AIX.listening) { AIX.listening = true; cap.listeners.add((d, s, it) => { if (aiWanted() && s && it && d.sb != null) aiFeed(d.sb, s, it) }) }
    return true
  }
  // ---- ส่งท่อนให้คอมแยก ----
  async function aiRequest(k) {
    const B = AIX.B, M = AIX.M, dur = AIX.dur, a = k * B, w0 = Math.max(0, a - M), w1 = Math.min(dur, a + B + M)
    const blk = { st: 'pend' }; AIX.blocks.set(k, blk); AIX.inflight++
    try {
      const [L, R] = aiRead(w0, w1), n = L.length, pcm = new Int16Array(n * 2)
      for (let i = 0; i < n; i++) { pcm[2 * i] = Math.max(-1, Math.min(1, L[i])) * 32767; pcm[2 * i + 1] = Math.max(-1, Math.min(1, R[i])) * 32767 }
      const r = await aiMsg({ op: 'block', rate: AIX.R, pcm: b64e(pcm.buffer) })
      if (!r || !r.ok) throw new Error(r && r.error || 'แยกไม่สำเร็จ')
      if (AIX.blocks.get(k) !== blk) return
      const voc = new Int16Array(b64d(r.pcm)), s0 = Math.round((a - w0) * AIX.R), m = Math.min(Math.round(B * AIX.R), n - s0)
      const bv = A.ctx.createBuffer(2, m, AIX.R), bm = A.ctx.createBuffer(2, m, AIX.R)
      const vl = bv.getChannelData(0), vr = bv.getChannelData(1), ml = bm.getChannelData(0), mr = bm.getChannelData(1)
      for (let i = 0; i < m; i++) {
        const x = voc[2 * (s0 + i)] / 32768, y = voc[2 * (s0 + i) + 1] / 32768
        vl[i] = x; vr[i] = y; ml[i] = L[s0 + i] - x; mr[i] = R[s0 + i] - y
      }
      blk.v = bv; blk.m = bm; blk.st = 'ok'; AIX.done++; AIX.err = ''
    } catch (e) {
      blk.st = 'err'; blk.at = Date.now(); AIX.err = 'AI: ' + (e.message || e)
    } finally { AIX.inflight-- }
  }
  function capBlock(k) {
    const B = AIX.B, a = k * B, b = Math.min(AIX.dur, a + B)
    const [L, R] = aiRead(a, b), m = L.length
    if (!m) return
    const bm = A.ctx.createBuffer(2, m, AIX.R); bm.copyToChannel(L, 0); bm.copyToChannel(R, 1)
    AIX.blocks.set(k, { st: 'ok', m: bm, v: null }); AIX.done++
  }
  // ---- iPad: AI ตัวเบาในเครื่อง (หน้าย่อยที่ซ่อนอยู่ + worker บนซีพียู) ----
  const LA = { BASE: window.__vcAiBase || 'https://pofos009-cloud.github.io/stem-studio-ipad/vocal-cut/ai/', fr: null, ready: false, err: '', prog: 0, id: 0, wait: new Map(), tail: new Map(), busy: 0, busy6: 0, tries: 0, ms: 0 }
  window.__vcLA = LA
  const laOn = () => !api && P.mode === 'ai'
  function laFail(msg) {
    LA.err = msg; LA.ready = false; LA.errAt = Date.now(); LA.ready6 = false; LA.ask6 = 0
    for (const w of LA.wait.values()) w.no(new Error(msg))
    LA.wait.clear()
    if (LA.fr) { LA.fr.remove(); LA.fr = null }
  }
  function laStart() {
    if (LA.fr) {
      if (!LA.ready && Date.now() - LA.seen > 120000) laFail('โหลด AI ไม่สำเร็จ (เน็ตช้าหรือหลุด)')
      return
    }
    if (LA.err && (LA.tries > 3 || Date.now() - LA.errAt < 5000 * LA.tries)) return
    LA.tries++; LA.err = ''; LA.prog = 0; LA.seen = Date.now()
    const f = (LA.fr = document.createElement('iframe')), org = new URL(LA.BASE).origin
    f.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;border:0;opacity:.01;pointer-events:none;z-index:-1'
    f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1
    f.onload = () => { try { f.contentWindow.postMessage({ __vcaiq: 1, t: 'hi' }, org) } catch { /* รอ timeout */ } }
    f.src = LA.BASE + 'ai5.html?v=' + (window.__vcVer || '')
    document.documentElement.appendChild(f)
  }
  if (!api) window.addEventListener('message', (e) => {
    const m = e.data
    if (!LA.fr || e.source !== LA.fr.contentWindow || !m || m.__vcai !== 1) return
    LA.seen = Date.now()
    if (m.t === 'prog') LA.prog = m.p
    else if (m.t === 'prog6') LA.prog6 = m.p
    else if (m.t === 'ready6') { LA.ready6 = true; LA.err6 = '' }
    else if (m.t === 'err6') { LA.err6 = m.s; LA.ask6 = 0; LA.err6At = Date.now() }
    else if (m.t === 'ready') { LA.ready = true; LA.err = ''; LA.tries = 0 }
    else if (m.t === 'err') laFail(m.s)
    else { const w = LA.wait.get(m.id); LA.wait.delete(m.id); if (w) m.t === 'out' ? w.ok(m) : w.no(new Error(m.s)) }
  })
  const laAsk = (L, R, rate, fine, t = 'sep') => new Promise((ok, no) => {
    const id = ++LA.id
    LA.wait.set(id, { ok, no })
    LA.fr.contentWindow.postMessage({ __vcaiq: 1, t, id, rate, fine, L, R }, new URL(LA.BASE).origin, [L.buffer, R.buffer])
    setTimeout(() => { if (LA.wait.has(id)) laFail('AI ไม่ตอบ — กำลังเปิดใหม่') }, 30000)
  })
  // ผลของแต่ละท่อนเก็บเป็น Int16 (เฉพาะเสียงร้อง) ทั้งเพลง · q: 1 = เร็ว, 2 = ละเอียด · สร้างบัฟเฟอร์เล่นเฉพาะท่อนใกล้ๆ
  const laTwo = () => P.aiq === 'fine' || P.aiq === 'clean' // สองจังหวะ: เร็วก่อน แล้วค่อยแทนด้วยแบบเต็ม
  const laMode = (q) => P.aiq === 'fast' || (P.aiq === 'fine' && q < 2) ? 'fast' : P.aiq === 'fine' ? 'fine' : P.aiq === 'clean' && q === 2 ? 'clean' : 'smart'
  async function laRequest(k, n, pre, q) {
    const B = AIX.B, R = AIX.R, dur = AIX.dur, map = AIX.ai, a = k * B, end = Math.min(dur, (k + n) * B), w0 = Math.max(0, a - pre), w1 = Math.min(dur, end + 0.7)
    const blks = []
    for (let i = 0; i < n; i++) { const b = map.get(k + i) || { q: 0 }; b.pend = true; map.set(k + i, b); blks.push(b) }
    LA.busy++
    const t0 = Date.now(), aq = P.aiq
    try {
      const [L, Rr] = aiRead(w0, w1), len0 = L.length
      const r = await laAsk(L, Rr, R, laMode(q))
      if (q === 2) { LA.msFine = r.ms; LA.slow = r.ms > n * B * 900 } else LA.ms = r.ms // ละเอียดช้ากว่าเวลาจริง → กลับไปใช้แบบเร็วเอง
      LA.runs = (LA.runs || 0) + 1; if (r.how) LA.saved = (LA.saved || 0) + 1
      if (AIX.ai !== map || AIX.R !== R) return
      const X = Math.round(0.04 * R), old = LA.tail.get(k), oa = Math.round((a - w0) * R)
      if (old && old.map === map) for (let i = 0; i < old.L.length; i++) { const w = i / X; r.L[oa + i] = old.L[i] * (1 - w) + r.L[oa + i] * w; r.R[oa + i] = old.R[i] * (1 - w) + r.R[oa + i] * w } // ไล่รอยต่อระหว่างรอบ 40 ms
      const oe = Math.round((end - w0) * R)
      if (oe + X <= r.L.length) { LA.tail.set(k + n, { map, L: r.L.slice(oe, oe + X), R: r.R.slice(oe, oe + X) }); while (LA.tail.size > 8) LA.tail.delete(LA.tail.keys().next().value) }
      const i16 = (x) => { const y = new Int16Array(x.length); for (let i = 0; i < x.length; i++) y[i] = Math.max(-1, Math.min(1, x[i])) * 32767; return y }
      for (let i = 0; i < n; i++) {
        const b = blks[i], o = Math.round(((k + i) * B - w0) * R), len = Math.min(Math.round(Math.min(B, dur - (k + i) * B) * R), len0 - o)
        if (map.get(k + i) !== b || len <= 0) continue
        b.L = i16(r.L.subarray(o, o + len)); b.R = i16(r.R.subarray(o, o + len)); b.q = aq === P.aiq ? q : 0; b.v = b.m = null; b.err = 0; b.old = false; if (b.q) caSave(k + i, b)
      }
      LA.runErr = ''
    } catch (e) {
      LA.runErr = String(e.message || e)
      blks.forEach((b) => { b.err = Date.now() })
    } finally {
      blks.forEach((b) => { b.pend = false }); LA.busy--
      LA.restTill = laAhead() > 90 && P.power !== 'fast' ? Date.now() + (Date.now() - t0) * (P.power === 'eco' ? 1.5 : 0.6) : 0 // มีของล่วงหน้าพอแล้ว → พักสลับทำงาน เครื่องไม่ร้อน
    }
  }
  // ---- 6 แทรค (ทดลอง): เสียงร้องจากระบบเดิม → ร้องหลัก (ตรงกลาง) + ประสาน/ก้อง (ด้านข้าง) · ดนตรี → กลอง เบส เปียโน อื่นๆ ----
  const SIX = ['🎤 ร้องหลัก', '👥 ประสาน / ก้อง', '🥁 กลอง', '🎸 เบส', '🎹 เปียโน', '🎶 กีตาร์ / อื่นๆ'], AHEAD6 = 36 // เก็บล่วงหน้า 36 ท่อน (180 วิ ~100 MB) กันหน่วยความจำเต็ม
  const sixOn = () => laOn() && !!P.six
  async function laReq6(k, n) {
    const B = AIX.B, R = AIX.R, dur = AIX.dur, map = AIX.ai, V = (j) => { const b = map.get(j); return b && b.L ? b : null }
    const pre = V(k - 1) ? 0.7 : 0, post = V(k + n) ? 0.7 : 0, a = k * B, end = Math.min(dur, (k + n) * B), w0 = a - pre, blks = []
    for (let i = 0; i < n; i++) { const b = map.get(k + i); b.pend6 = true; blks.push(b) }
    LA.busy6++
    const t0 = Date.now()
    try {
      const [L, Rr] = aiRead(w0, Math.min(dur, end + post))
      for (let j = Math.floor(w0 / B + 1e-6); j <= k + n; j++) { const b = V(j); if (!b) continue; const o = Math.round((j * B - w0) * R); for (let i = Math.max(0, -o); i < b.L.length && o + i < L.length; i++) { L[o + i] -= b.L[i] / 32767; Rr[o + i] -= b.R[i] / 32767 } }
      const len0 = L.length, r = await laAsk(L, Rr, R, '', 'stems'), S = r.S
      LA.ms6 = r.ms; LA.runs6 = (LA.runs6 || 0) + 1; LA.slow6 = r.ms > n * B * 900
      if (AIX.ai !== map || AIX.R !== R) return
      const X = Math.round(0.04 * R), oa = Math.round(pre * R), oe = Math.round((end - w0) * R), old = LA.tail6
      if (old && old.map === map && old.k === k) S.forEach((y, c) => { for (let i = 0; i < X; i++) { const w = i / X; y[oa + i] = old.S[c][i] * (1 - w) + y[oa + i] * w } })
      LA.tail6 = oe + X <= len0 ? { map, k: k + n, S: S.map((y) => y.slice(oe, oe + X)) } : null
      for (let i = 0; i < n; i++) {
        const b = blks[i], o = Math.round(((k + i) * B - w0) * R), len = Math.min(b.L.length, len0 - o)
        b.S = S.map((y) => { const z = new Int16Array(len); for (let j = 0; j < len; j++) z[j] = Math.max(-1, Math.min(1, y[o + j])) * 32767; return z })
        b.t = null; b.err6 = 0
      }
      LA.run6Err = ''
    } catch (e) { LA.run6Err = String(e.message || e); blks.forEach((b) => { b.err6 = Date.now() }) } finally {
      blks.forEach((b) => { b.pend6 = false }); LA.busy6 = Math.max(0, LA.busy6 - 1)
      if (laAhead6() > 60 && P.power !== 'fast') LA.rest6 = Date.now() + (Date.now() - t0) * (P.power === 'eco' ? 1.5 : 0.6)
    }
  }
  function laTick6(k0, to) { // คืน true ถ้าเริ่มแยก 6 แทรคแล้ว
    if (!sixOn() || !LA.ready6) return false
    const need = (k) => { const b = AIX.ai.get(k); return !!(b && b.L && !b.S && !b.pend6 && (!b.err6 || Date.now() - b.err6 > 3000)) }
    for (let k = k0; k <= to; k++) if (need(k)) { laReq6(k, need(k + 1) ? 2 : 1); return true }
    return false
  }
  function laAhead6() { const t = A.el ? A.el.currentTime : 0; let k = Math.floor(t / AIX.B); while (AIX.ai.get(k) && AIX.ai.get(k).S) k++; return Math.max(0, Math.min(AIX.dur || 1e9, k * AIX.B) - t) }
  function laBuild6(b) { // ทุกแทรครวมกัน = ต้นฉบับพอดี
    if (b.t) return true
    const len = Math.min(b.m.length, b.S[0].length), R = AIX.R, mk = (c) => A.ctx.createBuffer(c, len, R), o = [mk(1), mk(2), mk(2), mk(2), mk(2), mk(2)], lead = o[0].getChannelData(0), v = [0, 1].map((c) => b.v.getChannelData(c))
    for (let j = 0; j < len; j++) lead[j] = (v[0][j] + v[1][j]) / 2
    for (let c = 0; c < 2; c++) {
      const [bk, d, s, p, r] = o.slice(1).map((x) => x.getChannelData(c)), m = b.m.getChannelData(c), D = b.S[c], Q = b.S[2 + c], N = b.S[4 + c]
      for (let j = 0; j < len; j++) { bk[j] = v[c][j] - lead[j]; d[j] = D[j] / 32767; s[j] = Q[j] / 32767; p[j] = N[j] / 32767; r[j] = m[j] - d[j] - s[j] - p[j] }
    }
    b.t = o
    return true
  }
  function laBuild(k, b) { // เสียงร้องที่เก็บไว้ + เสียงต้นฉบับ → บัฟเฟอร์พร้อมเล่น (ดนตรี = ต้นฉบับ − เสียงร้อง)
    if (b.m) return true
    const len = b.L.length, R = AIX.R, a = k * AIX.B, [L, Rr] = aiRead(a, a + len / R)
    if (L.length < len) return false
    const bv = A.ctx.createBuffer(2, len, R), bm = A.ctx.createBuffer(2, len, R)
    ;[[b.L, L, 0], [b.R, Rr, 1]].forEach(([voc, mix, c]) => { const v = bv.getChannelData(c), m = bm.getChannelData(c); for (let j = 0; j < len; j++) { v[j] = voc[j] / 32767; m[j] = mix[j] - v[j] } })
    b.v = bv; b.m = bm; b.t = null
    return true
  }
  function laAhead() { // แยกเสร็จต่อเนื่องไปข้างหน้ากี่วินาที
    const t = A.el ? A.el.currentTime : 0
    let k = Math.floor(t / AIX.B)
    while (AIX.ai.get(k) && AIX.ai.get(k).L) k++
    return Math.max(0, Math.min(AIX.dur || 1e9, k * AIX.B) - t)
  }
  function laLoaded() { let t = A.el ? Math.floor(A.el.currentTime) : 0; const s = t; while (AIX.pages.has(t)) t++; return t - s }
  const caWait = () => CA.busy && Date.now() - CA.t0 < 1500
  const laDone = (k0) => { if (sixOn()) return false; for (let k = k0, e = Math.ceil(AIX.dur / AIX.B); k < e; k++) { const b = AIX.ai.get(k); if (!b || !b.L) return !!(CA.hit && CA.hit.has(k) && !CA.bad) } return true } // ทั้งเพลงมีผลเก่าแล้ว → ไม่ต้องเปิดตัว AI เลย
  const LOOK = 600 // อ่านล่วงหน้าไกลสุด (วินาที)
  function laTick(k0) {
    if (!laDone(k0) && !caWait()) laStart()
    if (sixOn() && LA.ready && !LA.ready6 && !LA.ask6 && Date.now() - (LA.err6At || 0) > 8000) { LA.ask6 = 1; LA.prog6 = 0; LA.fr.contentWindow.postMessage({ __vcaiq: 1, t: 'load6' }, new URL(LA.BASE).origin) }
    if (LA.ready && !LA.busy6 && Date.now() > (LA.rest6 || 0)) laTick6(k0, Math.min(Math.ceil(AIX.dur / AIX.B) - 1, k0 + AHEAD6)) // ทำคู่กับตัวแยกเสียงร้อง
    if (CA.hit) for (let k = k0, e = Math.ceil(AIX.dur / AIX.B); k < e && CA.hit; k++) if (CA.hit.has(k)) caUse(k)
    if (!LA.ready || LA.busy || caWait()) return
    const B = AIX.B, dur = AIX.dur, now = Date.now(), last = Math.min(Math.ceil(dur / B), k0 + Math.ceil(LOOK / B))
    const need = (k, q) => { const b = AIX.ai.get(k); return k >= 0 && k * B < dur && (!b || (b.q < q && !b.pend && (!b.err || now - b.err > 3000))) }
    const go = (k, q, alone) => { // คืน true ถ้าเริ่มงานแล้ว
      if (!need(k, q)) return false
      const cov = (n, pre) => aiCovered(Math.max(0, k * B - pre), Math.min(dur, (k + n) * B + 0.7))
      if (need(k + 1, q)) {
        if (cov(2, 0.7)) { laRequest(k, 2, 0.7, q); return true }
        if (cov(2, 0)) { laRequest(k, 2, 0, q); return true }
        if (!alone) return false
      }
      if (cov(1, 0)) { laRequest(k, 1, cov(1, 5) ? 5 : 0, q); return true }
      return false
    }
    for (let k = k0; k <= k0 + 1; k++) if (go(k, 1, true)) return // ด่วน: ท่อนที่กำลังจะเล่น
    if (now < (LA.restTill || 0)) return
    if (P.power === 'eco') { const ah = laAhead(); if (LA.hold ? ah > 40 : ah > 120) { LA.hold = true; return } LA.hold = false } // ประหยัด: ทำเป็นชุดแล้วพักยาว ข้ามเพลงก็ไม่เสียแรงฟรี
    const q = laTwo() && !LA.slow ? 2 : 1
    for (let k = k0 + 1; k < last; k++) if (go(k, q, !need(k + 1, q) || (k + 1) * B >= dur)) return
    for (let k = k0; k >= Math.max(0, k0 - 24); k--) if (go(k, q, !need(k + 1, q))) return // ครบข้างหน้าแล้ว → เก็บท่อนที่ผ่านมา เผื่อเลื่อนย้อน
  }
  // ---- อ่านล่วงหน้าทั้งเพลง: YouTube โหลดล่วงหน้าเองแค่ ~50 วิ → ให้ตัวเล่นกระโดดไล่โหลดทีละช่วงแบบปิดเสียง แล้วกลับมาที่เดิม ----
  const adOn = () => !!document.querySelector('#movie_player.ad-showing, #movie_player.ad-interrupting')
  async function laPrep(v) {
    const dur = v.duration, t0 = v.currentTime, muted = v.muted, weM = AIX.weMuted, src = v.src
    const has = (t) => AIX.pages.has(t), zz = (ms) => new Promise((r) => setTimeout(r, ms)), end = Math.min(Math.floor(dur) - 1, Math.floor(t0) + (dur > 900 ? 300 : LOOK)), from = Math.floor(t0)
    AIX.prep = { p: 0 }; AIX.prepN = (AIX.prepN || 0) + 1
    aiStop(); v.muted = true
    let miss = 0, ad = false, full = false
    const started = Date.now(), same = () => P.on && P.ahead !== false && laOn() && v.src === src && A.el === v
    try {
      for (let g = 0; g < 60 && Date.now() - started < 45000 && same() && miss < 3; g++) {
        let t = from
        while (t < end && has(t)) t++
        AIX.prep.p = Math.round((t - from) / Math.max(1, end - from) * 100)
        if (t >= end) { full = true; break }
        const s = Date.now()
        v.currentTime = Math.min(dur - 0.5, t + 0.3)
        while (!has(Math.min(end, t + 2)) && Date.now() - s < 9000 && same() && !(ad = adOn())) { await zz(60); laTick(Math.floor(t0 / AIX.B)) }
        if (ad || adOn()) { ad = true; break } // โดนโฆษณาคั่น → หยุด ไม่ลองซ้ำกับคลิปนี้
        if (!has(Math.min(end, t + 2))) miss++
        await zz(200)
      }
      while (ad && adOn() && v.src === src && Date.now() - started < 180000) { v.muted = muted; await zz(300) }
    } finally {
      if (v.src === src) v.currentTime = t0
      // จำตามตัวเล่น (ไม่ใช่ที่อยู่หน้า เพราะที่อยู่เปลี่ยนก่อนคลิปจะสลับจริง) · ไม่ครบให้ลองใหม่ได้อีก 2 ครั้ง ยกเว้นโดนโฆษณา
      if (AIX.prepMsId !== AIX.ms) { AIX.prepMsId = AIX.ms; AIX.prepTry = 0 }
      AIX.prepTry++; AIX.prepNext = Date.now() + 5000
      if (v.src === src && (full || ad || AIX.prepTry >= 3)) AIX.prepV = AIX.ms
      v.muted = weM ? true : muted
      AIX.prep = null; AIX.prepAd = ad; AIX.prepMs = Date.now() - started
    }
  }
  // ---- เล่นให้ตรงกับภาพ ----
  function aiStop() {
    for (const ns of AIX.nodes.values()) ns.forEach((s) => { try { s.stop() } catch { /* ไม่เป็นไร */ } })
    AIX.nodes.clear(); AIX.anchor = null
  }
  function aiGains() {
    if (!AIX.gV) return
    const t = A.ctx.currentTime, v = A.el
    const vol = v ? (v.muted && !AIX.weMuted ? 0 : v.volume) : 1 // (iPad ไม่แตะปุ่มเสียงของ YouTube — ปิดเสียงต้นฉบับด้วย elG แทน) // ตามระดับเสียงของ YouTube (แถบเสียง + ปรับความดังอัตโนมัติ) เหมือนเสียงคลิปจริง
    AIX.gV.gain.setTargetAtTime((bypass ? 1 : P.level) * vol, t, 0.01)
    AIX.gM.gain.setTargetAtTime(vol, t, 0.01)
    if (AIX.gA) AIX.gA.gain.setTargetAtTime(vol, t, 0.01)
    if (AIX.g6) AIX.g6.forEach((g, i) => g.gain.setTargetAtTime((bypass ? 1 : P.mx[i]) * vol, t, 0.01))
  }
  function aiSetCover(c) {
    if (!c && AIX.weMuted) { AIX.weMuted = false; if (A.el) A.el.muted = false }
    if (AIX.cover === c && A.nodes) return
    if (!c) A.laPlay = false
    AIX.cover = c; A.aiCover = !api ? false : c
    if (A.nodes && !api) { A.nodes.elG.gain.setTargetAtTime(c ? 0 : 1, A.ctx.currentTime, 0.008); return } // iPad: เสียงจากตัววิดีโอปิด ใช้เสียงที่ดักมาแทน
    if (A.nodes) A.nodes.mix.gain.setTargetAtTime(c ? 0 : 1, A.ctx.currentTime, 0.008) // เสียงจากวิดีโอ (สำรองแบบ T300) ปิดเมื่อ AI มีท่อนนี้
  }
  // คลิปยาวเกิน 15 นาที: เก็บเสียงเฉพาะช่วงรอบตำแหน่งที่เล่น (ไม่ให้ iPad หน่วยความจำเต็ม) เลื่อนกลับไปไกลก็ถอดจากไบต์ที่เก็บไว้ใหม่
  const laLong = () => !api && AIX.dur > 900, laIn = (pg) => { const t = A.el ? A.el.currentTime : 0; return pg > t - 125 && pg < t + LOOK + 30 }
  function laTrim(v) {
    if (!laLong()) return
    for (const p of AIX.pages.keys()) if (!laIn(p)) { AIX.pages.delete(p); AIX.trimmed = true }
    for (const [k, b] of AIX.ai) if (!b.pend && !laIn(k * AIX.B)) AIX.ai.delete(k)
    const T = v.currentTime
    let buf = false
    for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= T && v.buffered.end(i) > T + 1) buf = true
    if (AIX.trimmed && buf && !v.seeking && !AIX.pages.has(Math.floor(T)) && Date.now() - (AIX.refedAt || 0) > 8000) {
      AIX.refedAt = Date.now(); AIX.refeeds = (AIX.refeeds || 0) + 1
      for (const st of AIX.streams.values()) { try { st.dec && st.dec.close() } catch { /* ไม่เป็นไร */ } }
      AIX.streams = new Map()
      for (const [sb, s] of window.__vcCap.streams) if (s.ms === AIX.ms) for (const it of s.items) aiFeed(sb, s, it)
    }
  }
  async function aiTick() {
    if (!aiWanted() || !A.ctx || !A.nodes) { if (AIX.nodes.size || AIX.cover) { aiStop(); aiSetCover(false) } return }
    if (api) aiPing()
    const v = A.el || findVideo()
    if (!v || (api && !AIX.server)) { aiStop(); aiSetCover(false); return }
    if (document.querySelector('#movie_player.ad-showing, #movie_player.ad-interrupting')) { aiStop(); aiSetCover(false); return } // โฆษณา: ไม่แยก ไม่ทิ้งงานของเพลง
    if (AIX.prep) return // กำลังไล่อ่านล่วงหน้า
    if (!(await aiEnsure(v))) { aiStop(); aiSetCover(false); return }
    if (!AIX.gV) { AIX.gV = A.ctx.createGain(); AIX.gM = A.ctx.createGain(); const to = api ? A.nodes.lvDry : A.nodes.inp; AIX.gV.connect(A.nodes.lvDry); AIX.gM.connect(to); if (!api) { AIX.gA = A.ctx.createGain(); AIX.gA.connect(A.nodes.lvDry); AIX.gA.connect(A.nodes.an); AIX.gV.connect(A.nodes.an); AIX.g6 = SIX.map(() => { const g = A.ctx.createGain(); g.connect(A.nodes.lvDry); g.connect(A.nodes.an); return g }) } } // iPad: เสียงที่ดักมาเข้าตัวตัด T300
    aiGains()
    AIX.dur = Number.isFinite(v.duration) ? v.duration : 0
    if (!AIX.dur) return
    laTrim(v); if (laOn()) caOpen()
    if (laOn() && P.ahead !== false && !v.paused && !v.seeking && v.readyState >= 3 && v.playbackRate === 1 && AIX.pages.size > 3 && AIX.prepV !== AIX.ms && Date.now() > (AIX.prepNext || 0)) {
      let t = Math.floor(v.currentTime); const e = Math.min(Math.floor(AIX.dur) - 1, t + (AIX.dur > 900 ? 300 : LOOK))
      while (t < e && AIX.pages.has(t)) t++
      if (t < e) { aiSetCover(false); laPrep(v); return }
      AIX.prepV = AIX.ms
    }
    const B = AIX.B, T = v.currentTime, k0 = Math.floor(T / B)
    // ขอแยกท่อนข้างหน้า (ใกล้สุดก่อน) ทีละไม่เกิน 2 งาน
    if (!api) for (let k = k0; k <= k0 + 3 && k * B < AIX.dur; k++) { if (!AIX.blocks.has(k) && aiCovered(k * B, Math.min(AIX.dur, (k + 1) * B))) capBlock(k) }
    if (laOn()) laTick(k0)
    if (api) for (let k = k0; k <= k0 + 12 && k * B < AIX.dur && AIX.inflight < 2; k++) {
      const b = AIX.blocks.get(k)
      if (b && (b.st !== 'err' || Date.now() - b.at < 3000)) continue
      const w1 = Math.min(AIX.dur, (k + 1) * B + AIX.M)
      if (aiCovered(Math.max(0, k * B - AIX.M), w1)) aiRequest(k)
    }
    const ad = document.querySelector('#movie_player.ad-showing')
    if (v.paused || v.seeking || v.playbackRate !== 1 || ad) { aiStop(); aiSetCover(!!(AIX.blocks.get(k0) || {}).m && !ad && v.playbackRate === 1); return }
    const now = A.ctx.currentTime
    if (AIX.anchor) {
      const d = AIX.anchor.vt + (now - AIX.anchor.ct) - T
      AIX.dAvg = AIX.dAvg == null ? d : AIX.dAvg * 0.9 + d * 0.1 // เวลาวิดีโออ่านได้หยาบ → ดูค่าเฉลี่ย ไม่ใช่ค่าที่กระตุก
      if (Math.abs(d) > 0.6 || (Math.abs(d) > 0.15 && ++AIX.odd > 1)) { aiStop(); AIX.dAvg = null; AIX.odd = 0 } // เลื่อนเพลง/สะดุดแรง → ตั้งใหม่ทันที
      else if (Math.abs(d) > 0.15) AIX.dAvg = null
      else if ((AIX.odd = 0, Math.abs(AIX.dAvg) > 0.025)) { AIX.dAvg = null // นาฬิกาภาพกับเสียงเหลื่อมกันทีละนิด → แก้ที่รอยต่อท่อนถัดไป (ท่อนที่เล่นอยู่ไม่ตัด)
        AIX.anchor = { ct: now, vt: T }
        for (const [k, ns] of AIX.nodes) if (ns.when > now + 0.01) { ns.forEach((x) => { try { x.stop() } catch { /* ไม่เป็นไร */ } }); AIX.nodes.delete(k) }
        AIX.fixes = (AIX.fixes || 0) + 1
      }
    }
    if (!AIX.anchor) { AIX.odd = 0; AIX.anchor = { ct: now + 0.05, vt: T + 0.05 }; AIX.resets = (AIX.resets || 0) + 1 }
    for (let k = k0; k <= k0 + 1; k++) {
      const la = laOn() ? AIX.ai.get(k) : null, isAi = !!(la && la.L && k <= k0 + 1 && laBuild(k, la)), b = isAi ? la : AIX.blocks.get(k), had = AIX.nodes.get(k)
      const kind = isAi ? (sixOn() && la.S && laBuild6(la) ? 2 : 1) : 0 // 0 = T300, 1 = ร้อง/ดนตรี, 2 = 6 แทรค
      if (!b || !b.m || (had && (api || had.ai === kind))) continue
      let when = AIX.anchor.ct + (k * B - AIX.anchor.vt), inside = 0
      const soon = now + (had ? 0.06 : 0.02)
      if (when < soon) { inside = soon - when; when = soon }
      if (inside >= b.m.duration) continue
      const fade = had && had.when < when // ท่อนนี้กำลังเล่นแบบ T300 อยู่ แล้ว AI เสร็จพอดี (หรือเปลี่ยนโหมด) → ไล่เสียงสลับ 40 ms
      if (had) had.forEach((x) => { try { if (fade) { x.f.gain.setValueAtTime(1, when); x.f.gain.linearRampToValueAtTime(0, when + 0.04); x.stop(when + 0.05) } else x.stop() } catch { /* ไม่เป็นไร */ } })
      const ns = (kind === 2 ? b.t.map((x, i) => [x, AIX.g6[i]]) : b.v ? [[b.v, AIX.gV], [b.m, isAi ? AIX.gA : AIX.gM]] : [[b.m, AIX.gM]]).map(([buf, g]) => {
        const s = A.ctx.createBufferSource(), f = (s.f = A.ctx.createGain())
        if (fade) { f.gain.setValueAtTime(0, when); f.gain.linearRampToValueAtTime(1, when + 0.04) }
        s.buffer = buf; s.connect(f); f.connect(g); s.start(when, inside); return s
      })
      ns.ai = kind
      ns.when = when; AIX.nodes.set(k, ns)
    }
    for (const k of AIX.nodes.keys()) if (k < k0 - 1) AIX.nodes.delete(k)
    const cur = AIX.nodes.has(k0) && AIX.anchor && now >= AIX.anchor.ct
    aiSetCover(!!cur); A.laPlay = !!(cur && AIX.nodes.get(k0).ai)
    if (!api) { // iPad: บัฟเฟอร์เล่นเก็บเฉพาะใกล้ๆ ส่วนเสียงร้องที่แยกแล้วเก็บไว้ทั้งเพลง
      for (const k of AIX.blocks.keys()) if (k < k0 - 1 || k > k0 + 5) AIX.blocks.delete(k)
      for (const [k, b] of AIX.ai) if (k < k0 - 1 || k > k0 + 2) { b.v = b.m = b.t = null; if (b.S && (k < k0 - 2 || k > k0 + AHEAD6 + 2)) b.S = null }
    }
    for (const k of AIX.blocks.keys()) if (k < k0 - 3) AIX.blocks.delete(k) // ท่อนที่ผ่านไปแล้ว คืนหน่วยความจำ (เลื่อนย้อนกลับก็แยกใหม่ได้)
  }
  let idleN = 0
  setInterval(() => { if (A.el && A.el.paused && !LA.busy && !LA.busy6 && !AIX.prep) { if (idleN++ % 8) return } else idleN = 0; aiTick().catch((e) => { AIX.err = 'AI: ' + (e.message || e) }) }, 120)
  function aiStatus() {
    if (!api) {
      if (!P.on) return ''
      if (!capLocal()) return '⚠ ดักเสียงจาก YouTube ไม่ได้ — ใช้เสียงจากวิดีโอโดยตรง (ถ้ายังได้ยินเสียงร้องเท่าเดิม ให้รีเฟรชหน้า)'
      if (AIX.err || AIX.missErr) return AIX.err || AIX.missErr
      if (P.mode === 'ai') {
        if (LA.err) return '⚠ ' + LA.err + ' — ใช้แบบ T300 แทน'
        const isOld = (AIX.ai.get(Math.floor(((A.el || {}).currentTime || 0) / AIX.B)) || {}).old
        if (!LA.ready && !isOld) return `⬇ กำลังเตรียม AI ตัวเบา ${LA.prog}% (ครั้งแรกโหลดประมาณ 54 MB) — ระหว่างนี้ใช้ T300`
        if (AIX.prep) return `⏩ กำลังอ่านล่วงหน้าทั้งเพลง ${AIX.prep.p}% (ภาพจะกระโดดครู่เดียว แล้วกลับมาที่เดิม)`
        const k0 = A.el ? Math.floor(A.el.currentTime / AIX.B) : 0, nn = AIX.nodes.get(k0)
        let hq = 0; for (const b of AIX.ai.values()) if (b.q >= (laTwo() && !LA.slow ? 2 : 1)) hq++
        const all = Math.max(1, Math.ceil((AIX.dur || 1) / AIX.B)), fine = laTwo(), room = laLoaded() // room = เสียงที่ YouTube โหลดมาให้แล้ว
        const lim = room < 45 && A.el && AIX.dur - A.el.currentTime - room > 10 ? ` · YouTube โหลดมาให้แค่ ${room} วิ` : ''
        if (sixOn() && !LA.ready6) return LA.err6 ? '⚠ โหลด 6 แทรคไม่ได้: ' + LA.err6 : `⬇ กำลังเตรียม 6 แทรค ${LA.prog6 || 0}% (ครั้งแรกโหลด 39 MB) — ระหว่างนี้แยกแบบเดิม`
        if (sixOn() && AIX.cover && nn && nn.ai) return (nn.ai === 2 ? '🎚 6 แทรคทำงานแล้ว' : '⏳ กำลังแยก 6 แทรคท่อนนี้') + ` · ล่วงหน้า ${laAhead6().toFixed(0)} วิ · รอบละ ${((LA.ms6 || 0) / 1000).toFixed(1)} วิ` + (LA.slow6 ? ' · เครื่องแยกไม่ทัน ลองปิดโหมดประหยัดแบต' : '') + lim
        if (AIX.cover && nn && nn.ai && isOld) return `💾 เพลงนี้เคยแยกไว้แล้ว ใช้ของเดิม ไม่ต้องแยกใหม่ · พร้อม ${Math.round(hq / all * 100)}% ของเพลง`
        if (AIX.cover && nn && nn.ai) return `🤖 AI ทำงานแล้ว · แยกล่วงหน้า ${laAhead().toFixed(0)} วิ` + (fine && LA.slow ? ' · เครื่องไม่ทัน ใช้แบบเบาแทน' : ` · เสร็จแล้ว ${Math.round(hq / all * 100)}% ของเพลง`) + lim + ` · รอบละ ${((fine && LA.msFine || LA.ms) / 1000).toFixed(1)} วิ`
        return LA.runErr ? '⚠ AI: ' + LA.runErr + ' — ใช้แบบ T300 แทน' : '⏳ AI กำลังแยกท่อนนี้ (ใช้ T300 ชั่วคราว)'
      }
      return AIX.cover ? '🎤 ตัดเสียงจากเสียงที่ดักมา (ทำงานแล้ว)' : '⏳ กำลังเตรียมเสียง… (เปิดคลิปใหม่หรือเลื่อนเพลงจะใช้เวลา 1–2 วิ)'
    }
    if (!AIX.server) return '⚠ ยังไม่ได้เปิด "Vocal Cut AI (iPad)" ในคอม — ดับเบิลคลิกไอคอนบนเดสก์ท็อป (ระหว่างนี้ใช้แบบ T300)'
    if (AIX.err) return AIX.err
    const v = A.el, B = AIX.B
    if (!v || !AIX.dur) return '🤖 AI พร้อม (' + (AIX.server.backend || '') + ')'
    let ahead = 0
    for (let k = Math.floor(v.currentTime / B); AIX.blocks.get(k) && AIX.blocks.get(k).m; k++) ahead++
    return (AIX.cover ? '🤖 กำลังเล่นเสียงที่ AI แยก' : '⏳ AI กำลังแยกท่อนนี้ (ใช้ T300 ชั่วคราว)') + ` · แยกล่วงหน้าแล้ว ${Math.max(0, ahead * B - (v.currentTime % B)).toFixed(0)} วิ`
  }
  function findVideo() {
    return document.querySelector('#movie_player video, video.html5-main-video') || document.querySelector('video')
  }
  // YouTube เปลี่ยนหน้าแบบไม่โหลดใหม่ — คอยดูว่าตัววิดีโอเปลี่ยนหรือไม่
  let silentFor = 0, buf = null
  setInterval(() => {
    const v = findVideo()
    if (A.ctx && v && v !== A.el) A.attach(v)
    // บางเครื่อง (เช่น iPad รุ่นเก่า) อาจส่งเสียงคลิปเข้าระบบเสียงไม่ได้ → แจ้งให้รู้แทนที่จะเงียบเฉยๆ
    if (A.nodes && P.on && v && !v.paused && !v.muted && v.volume > 0 && A.srcs.has(v)) {
      buf = buf || new Float32Array(A.nodes.an.fftSize)
      A.nodes.an.getFloatTimeDomainData(buf)
      let pk = 0; for (let i = 0; i < buf.length; i++) { const a = Math.abs(buf[i]); if (a > pk) pk = a }
      silentFor = pk < 1e-5 ? silentFor + 1 : 0
      const msg = 'ไม่ได้รับเสียงจากคลิป — เครื่องนี้อาจส่งเสียงวิดีโอให้ตัวตัดไม่ได้ ลองกดหยุดแล้วเล่นใหม่ หรือรีเฟรชหน้า'
      if (silentFor >= 4 && !A.err) A.err = msg
      else if (silentFor === 0 && A.err === msg) A.err = ''
    }
    // iPad: Safari ไม่ส่งเสียงวิดีโอผ่านเรา = ปิดต้นฉบับด้วย elG ไม่ได้ (จะได้ยินเสียงร้องเท่าเดิม) → ปิดเสียงที่ตัววิดีโอแทน
    if (!api && A.nodes && v && !v.paused && AIX.cover && !AIX.weMuted && !v.muted) {
      const pk = (an) => { const b = new Float32Array(an.fftSize); an.getFloatTimeDomainData(b); let m = 0; for (const x of b) m = Math.max(m, Math.abs(x)); return m }
      AIX.deaf = pk(A.nodes.an) > 1e-3 && (!A.srcs.has(v) || pk(A.nodes.anEl) < 1e-5) ? (AIX.deaf || 0) + 1 : 0
      if (AIX.deaf >= 2) { AIX.weMuted = true; v.muted = true; A.err = ''; aiGains() }
    }
    place()
    if (shown) paintStatus()
  }, 1000)

  // ชดเชยความดังอัตโนมัติ: ตัดเสียงกลางแล้วเพลงเบาลง → ดันกลับให้ดังใกล้ต้นฉบับ (สูงสุด +9 dB) ดนตรีจะไม่จมหาย
  let bi = null, bo = null, autoDb = 0
  setInterval(() => {
    const n = A.nodes; if (!n || !A.ctx) return
    let want = 0
    if (A.laPlay) return // iPad: AI เล่นอยู่ ไม่ผ่านตัวชดเชยนี้ → คงค่าเดิมไว้ ไม่ให้ดันเสียงดังผิดตอนสลับกลับ T300
    if (A.aiCover) { autoDb = 0; n.auto.gain.setTargetAtTime(1, A.ctx.currentTime, 0.01); return }
    if (P.on && P.auto !== false && P.level < 1) {
      bi = bi || new Float32Array(n.an.fftSize); bo = bo || new Float32Array(n.anOut.fftSize)
      n.an.getFloatTimeDomainData(bi); n.anOut.getFloatTimeDomainData(bo)
      let ei = 0, eo = 0; for (const x of bi) ei += x * x; for (const x of bo) eo += x * x
      ei /= bi.length; eo /= bo.length
      if (ei > 1e-7) want = Math.max(0, Math.min(9, 10 * Math.log10(ei / Math.max(eo, 1e-12))))
      else want = autoDb
    }
    autoDb += (want - autoDb) * 0.15
    n.auto.gain.setTargetAtTime(Math.pow(10, autoDb / 20), A.ctx.currentTime, 0.3)
    A.autoDb = autoDb
  }, 250)

  // ---------- EQ 31 ย่าน + บูสเสียง (ตัวกรองแบบ biquad: ไม่มีความหน่วงเพิ่ม · ปิดอยู่ = ไม่ผ่านตัวกรองเลย) ----------
  const EQF = [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000]
  const EQ0 = () => ({ on: false, g: Array(31).fill(0), name: 'flat', pre: 0, level: 0, q: 1, bal: 0, bass: 0, clear: 0, wide: 100, my: [null, null, null] })
  const EQ_SET = { // [ความถี่, dB] ไล่ต่อกันเป็นเส้น
    flat: ['🎯 เรียบ', [[20, 0]]],
    bass: ['🔊 เบสหนัก', [[20, 5], [63, 6], [125, 3.5], [250, 0], [4000, 0], [10000, 1.5]]],
    hae: ['🚚 รถแห่', [[20, 4], [50, 7], [100, 5], [250, -1], [800, -2], [2500, 2], [6300, 4], [12500, 5]]],
    isan: ['🎶 ลูกทุ่ง / อีสาน', [[20, 1], [80, 3], [200, 1], [500, -1], [2000, 1.5], [5000, 3], [12500, 2.5]]],
    kara: ['🎤 คาราโอเกะ', [[20, 1], [80, 3], [250, 0.5], [1000, -2], [3000, -2], [6300, 1], [12500, 3]]],
    rock: ['🎸 ร็อก', [[20, 2], [80, 4], [250, 0], [630, -1.5], [2000, 1], [4000, 3], [12500, 3]]],
    clear: ['💎 ใสกระจ่าง', [[20, 0], [200, -1], [500, -1], [2000, 1], [5000, 3], [10000, 4.5], [16000, 5]]],
    ipad: ['📱 ลำโพง iPad', [[20, 0], [80, 2], [160, 4], [315, 2], [1000, 0], [3150, -1], [8000, 1], [16000, 2]]],
    live: ['🎪 คอนเสิร์ต', [[20, 2], [63, 4], [160, 2], [400, -1.5], [1250, 0], [3150, 2], [8000, 3], [16000, 2]]],
    night: ['🌙 กลางคืน', [[20, -6], [63, -4], [160, -1], [500, 0], [2500, 1.5], [6300, 0], [16000, -2]]],
  }
  const eqCurve = (pts) => EQF.map((f) => {
    if (f <= pts[0][0]) return pts[0][1]
    for (let i = 1; i < pts.length; i++) if (f <= pts[i][0]) { const [a, x] = pts[i - 1], [b, y] = pts[i]; return Math.round((x + (y - x) * Math.log(f / a) / Math.log(b / a)) * 2) / 2 }
    return pts[pts.length - 1][1]
  })
  function eqPeakDb(f, f0, q, db, sr) { // การตอบสนองจริงของตัวกรอง 1 ย่าน (dB)
    if (!db) return 0
    const a = Math.pow(10, db / 40), w0 = 2 * Math.PI * Math.min(f0, sr * 0.49) / sr, al = Math.sin(w0) / (2 * q), w = 2 * Math.PI * f / sr, c = -2 * Math.cos(w0), cw = Math.cos(w), sw = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w)
    const m = (x, y, z) => { const re = x + y * cw + z * c2, im = y * sw + z * s2; return re * re + im * im }
    return 10 * Math.log10(m(1 + al * a, c, 1 - al * a) / m(1 + al / a, c, 1 - al / a))
  }
  // ความคมต่อย่าน: ชดเชยย่านแหลมที่ตัวกรองดิจิทัลบีบแคบเอง เส้นระหว่าง 10–20 kHz จึงเรียบ
  const eqQ = (f0, sr) => { const w = 2 * Math.PI * Math.min(f0, sr * 0.49) / sr; return 1 / (2 * Math.sinh(Math.LN2 / 2 / 3 / (0.65 * Math.max(0.8, Math.min(2, P.eq.q))) * Math.min(6, w / Math.sin(w)))) }
  // ย่านติดกันรบกวนกันเสมอ → แก้สมการให้เส้นเสียงจริงผ่านจุดที่ตั้งไว้พอดี (EQ ทั่วไปจะบวกเกิน)
  let eqInv = null, eqInvKey = ''
  function eqSolve(want, sr) {
    const n = 31, Q = EQF.map((f) => eqQ(f, sr)), key = P.eq.q + '|' + sr
    if (eqInvKey !== key) {
      const M = EQF.map((f, i) => [...EQF.map((f0, j) => eqPeakDb(Math.min(f, sr * 0.45), f0, Q[j], 6, sr) / 6), ...EQF.map((_, j) => +(i === j))])
      for (let c = 0; c < n; c++) {
        let p = c
        for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
        const tmp = M[c]; M[c] = M[p]; M[p] = tmp
        const d = M[c][c] || 1e-9
        for (let k = 0; k < 2 * n; k++) M[c][k] /= d
        for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let k = 0; k < 2 * n; k++) M[r][k] -= f * M[c][k] }
      }
      eqInv = M.map((r) => r.slice(n)); eqInvKey = key
    }
    const mul = (v) => eqInv.map((r) => r.reduce((s, x, i) => s + x * v[i], 0)), lim = (x) => Math.max(-20, Math.min(20, x))
    let x = mul(want).map(lim)
    for (let it = 0; it < 3; it++) {
      const e = mul(EQF.map((f, i) => want[i] - EQF.reduce((s, f0, j) => s + eqPeakDb(Math.min(f, sr * 0.45), f0, Q[j], x[j], sr), 0)))
      x = x.map((v, i) => lim(v + e[i]))
    }
    return x
  }
  const EQ = { n: null, on: false, x: Array(31).fill(0), lv: 0 }
  window.__vcEQ = EQ
  function eqBuild() {
    const c = A.ctx, g = (v = 1) => { const n = c.createGain(); n.gain.value = v; return n }
    const b = (type, f, q) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = Math.min(f, c.sampleRate * 0.49); if (q) n.Q.value = q; return n }
    const n = (EQ.n = { in: g(), wet: g(0), split: c.createChannelSplitter(2), merge: c.createChannelMerger(2), LL: g(), RL: g(0), LR: g(0), RR: g(), bass: b('lowshelf', 95), clear: b('highshelf', 6500), f: EQF.map((f) => b('peaking', f, 4.318)) })
    n.in.channelCount = 2; n.in.channelCountMode = 'explicit'
    n.in.connect(n.split); n.split.connect(n.LL, 0); n.split.connect(n.LR, 0); n.split.connect(n.RL, 1); n.split.connect(n.RR, 1)
    n.LL.connect(n.merge, 0, 0); n.RL.connect(n.merge, 0, 0); n.LR.connect(n.merge, 0, 1); n.RR.connect(n.merge, 0, 1)
    let p = n.merge
    for (const x of [n.bass, n.clear, ...n.f]) { p.connect(x); p = x }
    p.connect(n.wet); n.wet.connect(A.nodes.limR)
  }
  function eqApply() {
    if (!A.ctx || !A.nodes || !P.eq) return
    const E = P.eq, on = !!E.on && !bypass, t = A.ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.02)
    if (!E.on && !EQ.n) return // ไม่เคยเปิด = เส้นทางเสียงเดิมทุกอย่าง
    if (!EQ.n) eqBuild()
    const n = EQ.n, sr = A.ctx.sampleRate
    if (on && !EQ.on) { clearTimeout(EQ.off); A.nodes.lim.connect(n.in) }
    if (on) {
      EQ.x = eqSolve(E.g, sr)
      n.f.forEach((f, i) => { set(f.gain, EQ.x[i]); set(f.Q, eqQ(EQF[i], sr)) })
      set(n.bass.gain, E.bass); set(n.clear.gain, E.clear)
      const w = E.wide / 100, a = (1 + w) / 2, b = (1 - w) / 2, v = Math.pow(10, E.pre / 20), l = v * Math.min(1, 1 - E.bal / 100), r = v * Math.min(1, 1 + E.bal / 100)
      set(n.LL.gain, a * l); set(n.RL.gain, b * l); set(n.LR.gain, b * r); set(n.RR.gain, a * r)
    }
    if (on !== EQ.on) { // สลับแบบไล่เสียง ไม่มีเสียงแกรก
      n.wet.gain.setTargetAtTime(on ? Math.pow(10, EQ.lv / 20) : 0, t, 0.008); A.nodes.eqDry.gain.setTargetAtTime(on ? 0 : 1, t, 0.008)
      if (!on) EQ.off = setTimeout(() => { try { A.nodes.lim.disconnect(n.in) } catch { /* ไม่เป็นไร */ } }, 200) // ปิดแล้วถอดสาย ไม่กินเครื่อง
      EQ.on = on
    }
  }
  // ดังสม่ำเสมอทุกเพลง: วัดทุก 0.25 วิ แล้วค่อยๆ ดันเพลงเบา / ลดเพลงดัง
  let eqLb = null, eqMs = 0
  setInterval(() => {
    if (!EQ.on || !A.nodes || !A.el || A.el.paused) return
    let want = 0
    if (P.eq.level > 0) {
      const an = A.nodes.an; eqLb = eqLb || new Float32Array(an.fftSize); an.getFloatTimeDomainData(eqLb)
      let e = 0; for (const x of eqLb) e += x * x; e /= eqLb.length
      eqMs = eqMs ? eqMs * 0.96 + e * 0.04 : e
      want = eqMs > 1e-6 ? Math.max(-8, Math.min(8, -15 - 10 * Math.log10(eqMs))) * P.eq.level / 10 : EQ.lv
    } else eqMs = 0
    if (Math.abs(want - EQ.lv) > 0.02) { EQ.lv += (want - EQ.lv) * 0.12; EQ.n.wet.gain.setTargetAtTime(Math.pow(10, EQ.lv / 20), A.ctx.currentTime, 0.25) }
  }, 250)

  // ---------- แสดงสด 3.0: ห้องจำลอง · จัดวง · เพื่อนร่วมวง · กลอง · 100 แบบ ----------
  // เสียงตรงไม่ผ่านตัวหน่วงใดๆ (หน่วงเพิ่ม 0) · ปิดอยู่ = ถอดออกทั้งชุด ใช้ทางเดิมทุกอย่าง
  const LV0 = () => ({ on: false, name: '', amt: 100, pos: {}, band: '', bandOn: true, bandVol: 60, shift: 0, mul: 1, crowd: 50, cheer: true, kit: 'live', padVol: 80, fav: [], cat: 'stage' })
  // ห้อง: [เสียงก้อง วิ, หน่วงก่อนก้อง ms, ขนาด ม., ความสดของเสียงแหลม, เสียงสะท้อนกลับ ms, แรงสะท้อน]
  const ROOMS = {
    booth: [0.18, 1, 2, 0.5], living: [0.4, 4, 5, 0.5], bed: [0.28, 3, 4, 0.35], bath: [0.9, 2, 2.5, 0.95], car: [0.12, 1, 1.5, 0.4], box: [0.55, 4, 5, 0.75], pub: [0.6, 8, 10, 0.5], club: [0.9, 12, 16, 0.5], jazz: [0.75, 9, 9, 0.6],
    hall: [1.5, 20, 24, 0.6], concert: [2, 26, 36, 0.62], theatre: [1.2, 16, 20, 0.5], church: [2.9, 28, 34, 0.5], temple: [1.8, 18, 18, 0.55], arena: [2.3, 38, 60, 0.45], stadium: [2.8, 55, 90, 0.38, 210, 0.35], field: [0.8, 30, 70, 0.4, 165, 0.45],
    truck: [0.5, 12, 22, 0.6, 85, 0.4], street: [0.7, 14, 18, 0.55, 62, 0.35], tunnel: [2.2, 10, 8, 0.6, 45, 0.5], cave: [2.6, 22, 22, 0.35, 130, 0.35], roof: [0.5, 10, 24, 0.5, 96, 0.22], forest: [0.9, 24, 40, 0.3], plate: [1.6, 6, 7, 0.95], spring: [1.1, 8, 4, 0.7, 38, 0.45],
  }
  const lvRng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const lvIRs = new Map()
  function lvIR(c, key) { // เสียงสะท้อนช่วงแรก + หางก้องแยก 3 ย่าน (เสียงต่ำก้องนานกว่าเสียงแหลม เหมือนห้องจริง)
    const id = key + c.sampleRate; if (lvIRs.has(id)) return lvIRs.get(id)
    const [t60, pre, size, hf, slap, sg] = ROOMS[key], sr = c.sampleRate, n = Math.ceil(Math.min(3.1, t60 * 1.05 + pre / 1000 + 0.05) * sr), buf = c.createBuffer(2, n, sr), p0 = Math.round(pre / 1000 * sr)
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch), r = lvRng(977 * (ch + 1) + key.length * 131), kl = Math.pow(0.001, 1 / (t60 * 1.1 * sr)), km = Math.pow(0.001, 1 / (t60 * sr)), kh = Math.pow(0.001, 1 / (t60 * hf * 0.75 * sr)), al = 1 - Math.exp(-2 * Math.PI * 350 / sr), ah = 1 - Math.exp(-2 * Math.PI * 3200 / sr)
      let lo = 0, md = 0, gl = 1, gm = 1, gh = 1; const rise = Math.max(1, size / 343 * 0.8 * sr)
      for (let i = 0; i + p0 < n; i++) {
        const w = r() * 2 - 1; lo += (w - lo) * al; md += (w - md) * ah
        d[i + p0] = (lo * 1.6 * gl + (md - lo) * gm + (w - md) * 0.55 * gh) * Math.min(1, i / rise); gl *= kl; gm *= km; gh *= kh
      }
      let e = 0; for (let i = 0; i < n; i++) e += d[i] * d[i]
      const g = 1 / Math.sqrt(e || 1); for (let i = 0; i < n; i++) d[i] *= g * 0.86
      for (let k = 0; k < 9; k++) { // ผนังใกล้ๆ 9 ทิศ
        const t = size / 343 * (0.35 + 0.28 * k + 0.22 * r()), i = Math.round(t * sr), a = 0.3 / (1 + k * 0.45) * (r() > 0.5 ? 1 : -1)
        for (let q = 0; q < 5; q++) if (i + q < n) d[i + q] += a * [0.2, 0.5, 0.7, 0.4, 0.15][q]
      }
      if (slap) for (let m = 1; m <= 2; m++) { const i = Math.round((slap * m + (ch ? 7 : 0)) / 1000 * sr); for (let q = 0; q < 24; q++) if (i + q < n) d[i + q] += sg / m * 0.22 * (0.5 - 0.5 * Math.cos(2 * Math.PI * (q + 1) / 25)) }
    }
    if (lvIRs.size > 5) lvIRs.delete(lvIRs.keys().next().value)
    lvIRs.set(id, buf); return buf
  }
  // ---- 100 แบบ ----  r ห้อง, w ความก้อง | เสียงร้อง: vg ดัง vl ทุ้ม vm ชัด va ใส vd ไกล db ซ้อนเสียง ec เอคโค่ et จังหวะเอคโค่ fb วน pi เปลี่ยนคีย์เสียง ri หุ่นยนต์ | ดนตรี: mg ml mm ma md mw กว้าง
  // รวม: dr อุ่น/แตก hp lp ตัดต่ำ/สูง mo โมโน wo เทปยืด ro หมุนรอบหัว tr สั่น | am บรรยากาศ av ความดัง | bd เพื่อนร่วมวง
  const MODES = {
    stage: ['🎪 เวที / สถานที่', [
      ['🎤 ห้องอัดเสียง', { r: 'booth', w: 0.35, vm: 1, va: 1 }], ['🛋 ห้องนั่งเล่น', { r: 'living', w: 0.45, vl: 1 }], ['🛏 ห้องนอนตอนดึก', { r: 'bed', w: 0.4, vl: 1.5, ma: -2 }], ['🎙 ห้องคาราโอเกะ', { r: 'box', w: 0.5, ec: 0.22, et: 0.18, fb: 0.35, vm: 2 }],
      ['🍻 ร้านเหล้านั่งชิล', { r: 'pub', w: 0.5, md: 0.2, ml: 1.5, am: 'crowd', av: 0.25 }], ['🌃 ผับเบสแน่น', { r: 'club', w: 0.45, ml: 4, ma: 1, mw: 1.15 }], ['🎷 แจ๊สคลับ', { r: 'jazz', w: 0.5, vl: 1.5, ma: -1, mw: 1.15 }], ['🎭 โรงละคร', { r: 'theatre', w: 0.55, vm: 1.5, md: 0.2 }],
      ['🎼 ฮอลล์ออร์เคสตรา', { r: 'concert', w: 0.6, mw: 1.35, md: 0.25 }], ['🎹 หอประชุม', { r: 'hall', w: 0.6, mw: 1.2 }], ['🏟 คอนเสิร์ตอารีนา', { r: 'arena', w: 0.6, ml: 3, vm: 2, mw: 1.3, am: 'crowd', av: 0.35 }], ['⚽ สนามกีฬาใหญ่', { r: 'stadium', w: 0.65, ml: 3, vm: 2, mw: 1.3, am: 'crowd', av: 0.45 }],
      ['🎆 เทศกาลดนตรีกลางแจ้ง', { r: 'field', w: 0.5, ml: 3.5, vm: 2, mw: 1.35, am: 'crowd', av: 0.4 }], ['⛪ โบสถ์หินใหญ่', { r: 'church', w: 0.7, vl: 1, md: 0.2 }], ['🌉 บนดาดฟ้า', { r: 'roof', w: 0.4, va: 1, mw: 1.15, am: 'wind', av: 0.2 }], ['🚇 อุโมงค์', { r: 'tunnel', w: 0.6 }],
      ['🦇 ในถ้ำ', { r: 'cave', w: 0.7, ma: -2 }], ['🌲 กลางป่า', { r: 'forest', w: 0.5, am: 'cricket', av: 0.25 }], ['🏖 ริมทะเล', { r: 'roof', w: 0.3, am: 'sea', av: 0.4, vm: 1 }], ['🚿 ห้องน้ำ', { r: 'bath', w: 0.6, vm: 1 }]]],
    singer: ['🎤 นักร้องมาร้องให้ฟัง', [
      ['💗 ร้องอยู่ตรงหน้า', { v: 1, r: 'living', w: 0.28, vg: 2.5, vl: 1, vm: 2.5, va: 2, mg: -2.5, md: 0.35, mw: 1.3 }], ['👂 กระซิบข้างหู', { v: 1, r: 'booth', w: 0.15, vg: 3.5, vl: 3, vm: 1, va: 4, mg: -5, md: 0.5 }], ['🕯 ร้องสดในห้องเรา', { v: 1, r: 'living', w: 0.5, vg: 2, vl: 1.5, vm: 1.5, mg: -3, md: 0.3 }], ['🎸 อะคูสติกสบายๆ', { v: 1, r: 'jazz', w: 0.4, vg: 2, vl: 1, va: 2, ml: -1, ma: 1.5, mg: -1.5 }],
      ['🌟 ซูเปอร์สตาร์บนเวที', { v: 1, r: 'arena', w: 0.5, vg: 2, vm: 3, va: 1.5, ec: 0.16, et: 0.32, fb: 0.3, am: 'crowd', av: 0.3 }], ['👯 ร้องสองคน', { v: 1, r: 'hall', w: 0.35, db: 0.55, vg: 1 }], ['👨‍👩‍👧‍👦 หมู่นักร้องประสาน', { v: 1, r: 'theatre', w: 0.55, db: 1, vg: 1, va: 1 }], ['😇 เสียงสวรรค์', { v: 1, r: 'plate', w: 0.75, db: 0.5, va: 4, vl: -2, ec: 0.15, et: 0.4, fb: 0.4 }],
      ['🎙 ไมค์วินเทจ', { v: 1, r: 'plate', w: 0.35, vl: 2.5, va: -2, dr: 0.25 }], ['📻 นักจัดรายการวิทยุ', { v: 1, r: 'booth', w: 0.12, vg: 3, vl: 4, vm: 2, va: 1, mg: -3 }], ['🥹 บัลลาดซึ้งๆ', { v: 1, r: 'concert', w: 0.5, vg: 1.5, vl: 1, va: 2.5, ma: -1 }], ['🔥 แร็ปสด', { v: 1, r: 'club', w: 0.22, vg: 2.5, vm: 4, vl: -1, db: 0.25, ml: 3, dr: 0.15 }],
      ['🤘 ร็อกเสียงแตก', { v: 1, r: 'club', w: 0.35, vm: 3.5, vg: 1.5, dr: 0.5, ml: 2 }], ['🌌 เสียงลอยในอวกาศ', { v: 1, r: 'church', w: 0.8, ec: 0.35, et: 0.46, fb: 0.5, va: 2 }], ['🎞 นักร้องยุค 60', { v: 1, r: 'spring', w: 0.5, ec: 0.2, et: 0.11, fb: 0.2, hp: 90, lp: 9000, dr: 0.2 }], ['💎 ร้องใสเหมือนแผ่นมาสเตอร์', { v: 1, r: 'booth', w: 0.2, vm: 1.5, va: 3.5, vg: 1, mw: 1.15 }]]],
    band: ['🥁 นักดนตรีมาเล่นเป็นเพื่อน', [
      ['🪘 เพื่อนตีกลองคองก้า', { r: 'living', w: 0.35, bd: 'conga' }], ['🥁 มือกลองร็อกมาช่วย', { r: 'club', w: 0.35, bd: 'rock', ml: 1 }], ['👏 เพื่อนปรบมือตาม', { r: 'living', w: 0.4, bd: 'clap' }], ['🪇 เชกเกอร์ + แทมบูรีน', { r: 'jazz', w: 0.35, bd: 'shake' }],
      ['🎷 มือกลองแจ๊สแปรง', { r: 'jazz', w: 0.45, bd: 'swing' }], ['💃 วงลาติน', { r: 'pub', w: 0.4, bd: 'latin', mw: 1.15 }], ['🕺 ดิสโก้ยุค 70', { r: 'club', w: 0.35, bd: 'disco', ml: 2 }], ['🎧 ดีเจสี่จังหวะ', { r: 'club', w: 0.35, bd: 'house', ml: 3 }],
      ['🔊 ฮิปฮอป 808', { r: 'booth', w: 0.25, bd: 'trap', ml: 2 }], ['🌴 เร็กเก้ริมหาด', { r: 'roof', w: 0.35, bd: 'reggae', am: 'sea', av: 0.2 }], ['🤠 คันทรี่ตบเข่า', { r: 'pub', w: 0.35, bd: 'country' }], ['🎺 วงมาร์ชชิ่ง', { r: 'field', w: 0.4, bd: 'march' }],
      ['⚡ กลองกระเดื่องคู่', { r: 'arena', w: 0.35, bd: 'metal', ml: 1 }], ['🥂 วงฟังก์', { r: 'club', w: 0.3, bd: 'funk', ml: 1.5 }], ['🎶 เพื่อนทั้งวง', { r: 'hall', w: 0.45, bd: 'full', mw: 1.2 }], ['🙌 คนดูเคาะจังหวะทั้งฮอลล์', { r: 'arena', w: 0.6, bd: 'stomp', am: 'crowd', av: 0.3 }]]],
    thai: ['🇹🇭 ไทย / อีสาน', [
      ['🚚 รถแห่เบสหนัก', { r: 'truck', w: 0.45, ml: 5, mm: 1, ma: 3, vm: 3, dr: 0.2, bd: 'sam' }], ['🎪 หมอลำซิ่ง', { r: 'field', w: 0.45, vm: 3, ml: 3, ma: 2, ec: 0.18, et: 0.24, fb: 0.35, bd: 'sing', am: 'crowd', av: 0.3 }], ['🪘 กลองยาวแห่นาค', { r: 'street', w: 0.4, bd: 'yao', am: 'crowd', av: 0.25 }], ['🔔 ฉิ่งฉับลูกทุ่ง', { r: 'field', w: 0.35, bd: 'ching', vm: 1.5 }],
      ['🎡 งานวัด', { r: 'field', w: 0.5, hp: 110, mm: 2, ec: 0.15, et: 0.2, fb: 0.3, am: 'crowd', av: 0.4 }], ['🌾 ริมทุ่งนา', { r: 'forest', w: 0.4, am: 'cricket', av: 0.35 }], ['🎙 ลูกทุ่งเวทีใหญ่', { r: 'field', w: 0.45, vg: 1.5, vm: 2.5, ec: 0.2, et: 0.28, fb: 0.35, ml: 2 }], ['🛕 ศาลาวัด', { r: 'temple', w: 0.6, vl: 1 }],
      ['🎋 รำวงย้อนยุค', { r: 'hall', w: 0.4, lp: 9000, hp: 80, bd: 'ramwong' }], ['🎸 เพื่อชีวิตในร้านเหล้า', { r: 'pub', w: 0.45, vl: 2, vm: 1.5, ma: 1, am: 'crowd', av: 0.3 }], ['🔊 ลำโพงฮอร์นหมู่บ้าน', { r: 'field', w: 0.5, hp: 450, lp: 3800, dr: 0.35, mo: 1 }], ['🌧 อินดี้หน้าฝน', { r: 'living', w: 0.45, am: 'rain', av: 0.35, vl: 1, ma: -1.5 }]]],
    gear: ['🎧 เครื่องเสียง', [
      ['💿 แผ่นเสียงไวนิล', { r: 'living', w: 0.2, am: 'vinyl', av: 0.35, lp: 13000, dr: 0.18, wo: 0.15, ml: 1.5 }], ['📼 เทปคาสเซ็ต', { wo: 0.35, lp: 9500, dr: 0.25, am: 'hiss', av: 0.3 }], ['📻 วิทยุ AM เก่า', { hp: 320, lp: 4200, dr: 0.35, mo: 1, am: 'hiss', av: 0.35 }], ['📞 โทรศัพท์', { hp: 400, lp: 3200, dr: 0.2, mo: 1 }],
      ['📢 โทรโข่ง', { hp: 550, lp: 4200, dr: 0.7, mo: 1, r: 'street', w: 0.3 }], ['🎬 โรงหนัง', { r: 'theatre', w: 0.35, ml: 4, mw: 1.45, vm: 2 }], ['🚗 เครื่องเสียงรถยนต์', { r: 'car', w: 0.4, ml: 5, ma: 2 }], ['🎧 หูฟังสตูดิโอ', { mw: 1.2, vm: 0.5, va: 1.5, ma: 1 }],
      ['🔊 ลำโพงไฮเอนด์', { r: 'living', w: 0.18, ml: 1.5, ma: 1.5, mw: 1.2, va: 1, dr: 0.08 }], ['🔥 แอมป์หลอดอุ่นๆ', { dr: 0.35, ml: 1.5, ma: -1, vl: 1.5 }], ['🌙 Lo-Fi นอนดึก', { r: 'bed', w: 0.3, lp: 5500, wo: 0.4, dr: 0.25, am: 'vinyl', av: 0.4, ml: 2 }], ['🎮 เกมตู้ 8 บิต', { hp: 180, lp: 6500, dr: 0.8, mo: 1 }],
      ['🎠 กล่องดนตรี', { hp: 500, ma: 4, va: 3, r: 'plate', w: 0.5 }], ['📺 ทีวีจอตู้', { hp: 180, lp: 7000, dr: 0.15, mo: 1 }]]],
    voice: ['🎭 แปลงเสียงร้อง', [
      ['🐿 เสียงชิปมังก์', { v: 1, pi: 7, r: 'living', w: 0.2 }], ['👹 เสียงยักษ์', { v: 1, pi: -7, vl: 2, r: 'cave', w: 0.35 }], ['🤖 หุ่นยนต์', { v: 1, ri: 55, vm: 2, r: 'tunnel', w: 0.2 }], ['👻 เสียงผี', { v: 1, pi: -4, ec: 0.4, et: 0.35, fb: 0.55, r: 'church', w: 0.7, tr: 0.35 }],
      ['🧚 นางฟ้า', { v: 1, pi: 4, db: 0.6, va: 3, r: 'plate', w: 0.7 }], ['👽 มนุษย์ต่างดาว', { v: 1, ri: 130, ec: 0.3, et: 0.14, fb: 0.45, r: 'plate', w: 0.4 }], ['🧒 เสียงเด็กน้อย', { v: 1, pi: 4, vl: -2, r: 'living', w: 0.2 }], ['🧔 เสียงทุ้มเข้ม', { v: 1, pi: -3, vl: 3, r: 'booth', w: 0.2 }],
      ['🐸 ใต้น้ำ', { v: 1, lp: 900, wo: 0.8, r: 'cave', w: 0.4 }], ['🏔 ตะโกนบนภูเขา', { v: 1, ec: 0.5, et: 0.55, fb: 0.5, r: 'forest', w: 0.5 }]]],
    vibe: ['✨ บรรยากาศ / มิติ', [
      ['🌀 8D หมุนรอบหัว', { ro: 0.12, r: 'hall', w: 0.4 }], ['💫 8D หมุนช้า', { ro: 0.05, r: 'concert', w: 0.5 }], ['☔ ฝนตกพรำๆ', { am: 'rain', av: 0.45 }], ['🌊 คลื่นทะเล', { am: 'sea', av: 0.5 }], ['🦗 คืนจิ้งหรีด', { am: 'cricket', av: 0.4 }], ['🔥 ข้างกองไฟ', { r: 'forest', w: 0.3, am: 'fire', av: 0.45, vl: 1 }],
      ['🌐 กว้างรอบทิศ', { mw: 1.7, r: 'hall', w: 0.3 }], ['💃 ปาร์ตี้ไฟกะพริบ', { r: 'club', w: 0.35, ml: 4, tr: 0.25, bd: 'house', mw: 1.3 }], ['😴 กล่อมนอน', { lp: 4500, r: 'bed', w: 0.4, am: 'rain', av: 0.3, mg: -2 }], ['🚪 ฟังจากนอกห้อง', { lp: 480, ml: 3, r: 'bed', w: 0.5 }], ['🚀 ลอยในอวกาศ', { r: 'church', w: 0.75, mw: 1.5, ro: 0.03, va: 2 }], ['❤️ หัวใจเต้นตามเพลง', { r: 'bed', w: 0.3, bd: 'heart', vl: 1.5 }]]],
  }
  const MODE = {}; for (const [cat, [, list]] of Object.entries(MODES)) list.forEach(([name, sp], i) => { MODE[cat + i] = { name, sp, cat } })
  const TRIM = {stage0:-0.5,stage1:-0.8,stage2:-1.0,stage3:-1.3,stage4:-1.1,stage5:-1.7,stage6:-0.7,stage7:-1.4,stage8:-2.3,stage9:-1.0,stage10:-2.6,stage11:-4.0,stage12:-3.1,stage13:-1.5,stage14:-0.7,stage15:-1.7,stage16:-1.8,stage17:-0.9,stage18:-0.5,stage19:-1.3,singer0:-1.8,singer1:-1.7,singer2:-1.7,singer3:-1.3,singer4:-2.8,singer5:-1.5,singer6:-3.3,singer7:-2.3,singer8:-0.2,singer9:-1.9,singer10:-1.8,singer11:-1.7,singer12:-2.0,singer13:-3.2,singer14:-0.7,singer15:-1.1,band0:-0.5,band1:-0.5,band2:-0.7,band3:-0.3,band4:-0.5,band5:-0.6,band6:-0.7,band7:-0.9,band8:-0.5,band9:-0.5,band10:-0.4,band11:-0.7,band12:-0.5,band13:-0.5,band14:-0.6,band15:-1.1,thai0:-0.7,thai1:-2.5,thai2:-0.8,thai3:-0.8,thai4:-3.0,thai5:-0.6,thai6:-3.1,thai7:-1.1,thai8:-0.4,thai9:-0.9,thai10:4,thai11:-0.8,gear0:0.1,gear1:0.0,gear2:4.0,gear3:4,gear4:2.9,gear5:-2.1,gear6:-3.1,gear7:-0.3,gear8:-0.1,gear9:-0.5,gear10:-0.2,gear11:1.8,gear12:-2.4,gear13:4,voice0:0.2,voice1:-0.4,voice2:1.1,voice3:-1.4,voice4:-2.6,voice5:0.7,voice6:-0.4,voice7:0.3,voice8:1.5,voice9:-1.9,vibe0:-4.0,vibe1:-4.0,vibe2:-0.0,vibe3:-0.0,vibe4:-0.0,vibe5:-0.3,vibe6:-0.7,vibe7:-0.7,vibe8:0.1,vibe9:-1.7,vibe10:-5,vibe11:-0.7}
  const SEAT = { v: [0, 0.1], b: [0, 0.4], d: [0.05, 0.6], s: [-0.3, 0.45], p: [-0.65, 0.35], o: [0.6, 0.35], m: [0, 0.6] } // ที่ยืนเริ่มต้นบนเวที [ซ้าย-ขวา, ใกล้-ไกล]
  const db2 = (d) => Math.pow(10, d / 20)
  // สร้างวงจรของหนึ่งแบบ · IN = {v,m,x,s:[6]} → OUT · ใส่เฉพาะชิ้นที่แบบนั้นใช้ (แบบเบาๆ มีไม่กี่ชิ้น)
  function lvMake(c, sp, key, opt) {
    const N = [], src = [], k = opt.amt == null ? 1 : opt.amt, add = (n) => { N.push(n); return n }
    const g = (v = 1) => { const n = add(c.createGain()); n.gain.value = v; return n }
    const bq = (type, f, gain, q) => { const n = add(c.createBiquadFilter()); n.type = type; n.frequency.value = Math.min(f, c.sampleRate * 0.48); if (gain) n.gain.value = gain; if (q) n.Q.value = q; return n }
    const chain = (a, ...l) => { for (const b of l) if (b) { a.connect(b); a = b } return a }
    const dl = (t, max) => { const n = add(c.createDelay(max || 1)); n.delayTime.value = t; return n }
    const play = (n, when) => { src.push(n); N.push(n); n.start(when || 0); return n }
    const lfo = (f, depth, param, type, ph) => { const o = c.createOscillator(); if (type) o.type = type; o.frequency.value = f; const a = g(depth); o.connect(a); a.connect(param); play(o); return o }
    const sum = g(), out = g(0), IN = {}, pos = (id) => { const p = opt.pos && opt.pos[id]; return p && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? p : SEAT[id] }, H = {}
    const send = sp.r ? g(1) : null, trim = db2((TRIM[key] || 0) * k)
    const eq = (a, lo, mid, air) => chain(a, lo && bq('lowshelf', 180, lo * k), mid && bq('peaking', 2800, mid * k, 0.8), air && bq('highshelf', 8000, air * k))
    const place = (a, id, dist, isMono) => { // ตำแหน่งบนเวที: ไกล = เบาลง ทึบลง ก้องมากขึ้น
      const p = pos(id), pan = c.createStereoPanner ? add(c.createStereoPanner()) : g(), far = bq('highshelf', 5000), dir = g(), snd = send ? g() : null
      a.connect(far); far.connect(pan); pan.connect(dir); dir.connect(sum); if (snd) { far.connect(snd); snd.connect(send) }
      const set = (x, y, now) => { const d = Math.max(-0.6, Math.min(1, y - SEAT[id][1] + (dist || 0) * k)), T = c.currentTime, S = (q, v) => now ? (q.value = v) : q.setTargetAtTime(v, T, 0.03); if (pan.pan) S(pan.pan, x * 0.8); S(far.gain, -5 * d); S(dir.gain, db2(-5 * d)); if (snd) S(snd.gain, 0.6 + 0.7 * d) }
      set(p[0], p[1], true); H[id] = set
    }
    // --- เสียงร้อง ---
    const voice = g(db2((sp.vg || 0) * k)); IN.v = g(); IN.v.channelCount = 2; IN.v.channelCountMode = 'explicit'; IN.v.connect(voice)
    let vo = eq(voice, sp.vl, sp.vm, sp.va)
    if (sp.pi) { // เปลี่ยนคีย์เฉพาะเสียงร้อง: อ่านช้า/เร็วสลับสองหัว
      const semi = sp.pi * k, rate = Math.pow(2, semi / 12), L = 0.045, per = L / Math.abs(1 - rate), o = g(), up = rate > 1
      const nn = Math.max(256, Math.round(per * c.sampleRate)), ramp = c.createBuffer(1, nn, c.sampleRate), win = c.createBuffer(1, nn, c.sampleRate), rd = ramp.getChannelData(0), wd = win.getChannelData(0)
      for (let i = 0; i < nn; i++) { const u = i / nn; rd[i] = (up ? 1 - u : u) * L; wd[i] = Math.sin(Math.PI * u) ** 2 }
      for (const off of [0, 0.5]) { const d = dl(0, 0.2), w = g(0), a = c.createBufferSource(), b = c.createBufferSource(); a.buffer = ramp; b.buffer = win; a.loop = b.loop = true; a.connect(d.delayTime); b.connect(w.gain); for (const z of [a, b]) { src.push(z); N.push(z); z.start(c.currentTime + 0.01, off * per) } vo.connect(d); d.connect(w); w.connect(o) }
      vo = o
    }
    if (sp.ri) { const r = g(0), dry = g(1 - 0.75 * k), o = g(); lfo(sp.ri, 0.9 * k, r.gain); vo.connect(r); vo.connect(dry); r.connect(o); dry.connect(o); vo = o }
    if (sp.db) for (const [t, f, p] of [[0.021, 0.31, -0.8], [0.029, 0.23, 0.8]].concat(sp.db > 0.8 ? [[0.037, 0.41, -0.35], [0.045, 0.17, 0.4]] : [])) { // เงาเสียงร้องซ้ายขวา เพี้ยนเวลานิดๆ เหมือนหลายคนร้อง
      const d = dl(t, 0.1), a = g((sp.db > 0.8 ? 0.3 : 0.42) * sp.db * k), pn = c.createStereoPanner ? add(c.createStereoPanner()) : g(); if (pn.pan) pn.pan.value = p
      lfo(f, 0.0016, d.delayTime); chain(vo, bq('highpass', 220), d, a, pn); pn.connect(sum); if (send) pn.connect(send)
    }
    if (sp.ec) { const d1 = dl(sp.et, 1), d2 = dl(sp.et, 1), f = g((sp.fb || 0.3)), lp = bq('lowpass', 3800), mg = add(c.createChannelMerger(2)), e = g(sp.ec * k), mono = g(); mono.channelCount = 1; mono.channelCountMode = 'explicit'; chain(vo, bq('highpass', 250), mono, d1, lp, d2, f, d1); d1.connect(mg, 0, 0); d2.connect(mg, 0, 1); mg.connect(e); e.connect(sum); if (send) e.connect(send) }
    place(vo, 'v', sp.vd)
    // --- ดนตรี (2 แทรค = ทั้งวง · 6 แทรค = แยกที่ยืน) ---
    const wide = (a) => { // ความกว้าง กลาง/ข้าง (เบสอยู่กลางเสมอ)
      const w = 1 + ((sp.mw || 1) - 1) * k; if (Math.abs(w - 1) < 0.01) return a
      const st = add(c.createChannelSplitter(2)), mg = add(c.createChannelMerger(2)), A1 = (w - 1) / 2, hs = bq('highpass', 160), side = g(), neg = g(-1), l = g(A1), r2 = g(-A1), o = g(); side.channelCount = 1; side.channelCountMode = 'explicit'
      a.connect(o); a.connect(st); st.connect(side, 0); st.connect(neg, 1); neg.connect(side); side.connect(hs); hs.connect(l); hs.connect(r2); l.connect(mg, 0, 0); r2.connect(mg, 0, 1); mg.connect(o); return o // o = เดิม + ส่วนต่างซ้ายขวา
    }
    const music = (id) => { IN[id] = g(); const a = g(db2((sp.mg || 0) * k)); IN[id].connect(a); return a }
    place(wide(eq(music('m'), sp.ml, sp.mm, sp.ma)), 'm', sp.md)
    IN.x = g(); { const a = eq(IN.x, (sp.ml || 0) * 0.8, ((sp.vm || 0) + (sp.mm || 0)) / 2, ((sp.va || 0) + (sp.ma || 0)) / 2), w = wide(a); w.connect(sum); if (send) { const s = g(0.7); w.connect(s); s.connect(send) } }
    if (opt.six) {
      IN.s = [IN.v]
      for (const [i, id, e] of [[1, 'b', [0, sp.vm, sp.va]], [2, 'd', [sp.ml, 0, sp.ma]], [3, 's', [sp.ml, 0, 0]], [4, 'p', [0, sp.mm, sp.ma]], [5, 'o', [0, sp.mm, sp.ma]]]) { IN.s[i] = music('_' + id); const a = IN['_' + id]; IN.s[i] = a; N.push(a); const lv = eqOut(a, e, i === 1); place(id === 'o' ? wide(lv) : lv, id, i === 1 ? sp.vd : sp.md) }
    }
    function eqOut(a, e, vc) { const q = g(db2(((vc ? sp.vg : sp.mg) || 0) * k)); a.disconnect(); a.connect(q); return eq(q, ...e) }
    // --- ห้อง ---
    if (send) { const cv = add(c.createConvolver()), wet = g(sp.w * k * 0.9), hp = bq('highpass', 170); cv.normalize = false; cv.buffer = lvIR(c, sp.r); chain(send, hp, cv, wet, sum) }
    // --- ปลายทาง ---
    let a = sum
    if (sp.hp) { const f = 20 * Math.pow(sp.hp / 20, k); a = chain(a, bq('highpass', f, 0, -3), sp.hp > 300 && bq('highpass', f, 0, -3)) }
    if (sp.lp) { const f = 20000 * Math.pow(sp.lp / 20000, k); a = chain(a, bq('lowpass', f, 0, -3), sp.lp < 6000 && bq('lowpass', f, 0, -3)) }
    if (sp.dr) { const ws = add(c.createWaveShaper()), d = 1 + sp.dr * k * 7, cv = new Float32Array(2049), q = Math.tanh(d * 0.5) / 0.5; for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1; cv[i] = Math.tanh(x * d) / q } ws.curve = cv; a = chain(a, ws) }
    if (sp.mo) { const m = g(); m.channelCount = 1; m.channelCountMode = 'explicit'; a = chain(a, m) }
    if (sp.wo) { const d = dl(0.006, 0.05), w = sp.wo * k; lfo(0.6, 0.0011 * w, d.delayTime); lfo(5.3, 0.00009 * w, d.delayTime); a = chain(a, d) }
    if (sp.tr) { const t = g(1 - sp.tr * k / 2); lfo(sp.bd ? 4 : 5.5, sp.tr * k / 2, t.gain); a = chain(a, t) }
    if (sp.ro && c.createStereoPanner) { const p = add(c.createStereoPanner()); lfo(sp.ro, 0.85 * k, p.pan); a = chain(a, p) }
    const tr = g(trim); a.connect(tr); tr.connect(out)
    return { in: IN, out, seat: H, n: N.length, dispose() { for (const s of src) { try { s.stop() } catch { /* ไม่เป็นไร */ } } for (const n of N) { try { n.disconnect() } catch { /* ไม่เป็นไร */ } } } }
  }
  // ---- เสียงสังเคราะห์ในเครื่อง (ไม่ต้องโหลดไฟล์ ไม่มีเรื่องลิขสิทธิ์): กลอง เครื่องเคาะ คนดู ธรรมชาติ ----
  const SND = new Map()
  const synth = (sr) => {
    const r = lvRng(4242), T = Math.PI * 2, nz = () => r() * 2 - 1
    const mk = (sec, f) => { const n = Math.round(sec * sr), d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = f(i / sr, i); for (let i = 0; i < 64; i++) d[n - 1 - i] *= i / 64; return d }
    const lpf = (fc) => { let y = 0; const a = 1 - Math.exp(-T * Math.min(fc, sr * 0.45) / sr); return (x) => (y += (x - y) * a) }
    const hpf = (fc) => { const l = lpf(fc); return (x) => x - l(x) }, ex = (t, d) => Math.exp(-t / d)
    const bpf = (f, q) => { const w = T * Math.min(f, sr * 0.45) / sr, al = Math.sin(w) / 2 / q, a0 = 1 + al, b0 = al / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return (x) => { const y = b0 * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y } }
    const norm = (d, pk) => { let m = 0; for (const x of d) m = Math.max(m, Math.abs(x)); m = (pk || 0.9) / (m || 1); for (let i = 0; i < d.length; i++) d[i] *= m; return d }
    const sweep = (f1, f0, td) => { let p = 0; return (t) => Math.sin(p += T * (f0 + (f1 - f0) * Math.exp(-t / td)) / sr) } // เสียงที่ไหลจากสูงลงต่ำ
    const kick = (f0, dec, click, dr) => { const s = sweep(f0 * 4.2, f0, 0.022), h = hpf(1800); return norm(mk(dec * 4, (t) => Math.tanh(s(t) * ex(t, dec) * (dr || 1.4)) + h(nz()) * ex(t, 0.004) * click)) }
    const snare = (f, dec, wire) => { const a = sweep(f * 1.5, f, 0.02), b = sweep(f * 2.6, f * 1.78, 0.012), h = hpf(1500), l = lpf(9500); return norm(mk(dec * 5, (t) => a(t) * ex(t, 0.07) * 0.75 + b(t) * ex(t, 0.045) * 0.45 + l(h(nz())) * wire * (ex(t, dec) + 0.5 * ex(t, 0.012)))) }
    const metal = (sec, dec, fs, hp, nm, at) => { const ph = fs.map(() => r() * T), h = hpf(hp), h2 = hpf(hp * 0.8); return norm(mk(sec, (t) => { let x = 0; for (let i = 0; i < fs.length; i++) x += Math.sign(Math.sin(T * fs[i] * t + ph[i])) / fs.length; return h(x * 0.8 + nz() * nm) * (ex(t, dec) + 0.6 * ex(t, 0.008)) * Math.min(1, t / (at || 1e-4)) + 0 * h2(0) })) }
    const HAT = [2051, 3163, 4297, 5417, 6203, 8011], CR = [411, 587, 845, 1187, 1693, 2389, 3371, 4733, 6101, 7919]
    const drum = (f, dec, nm, bend) => { const s = sweep(f * (bend || 1.5), f, 0.03), s2 = sweep(f * 1.59 * 1.2, f * 1.59, 0.02), l = lpf(f * 14), h = hpf(500); return norm(mk(dec * 5, (t) => s(t) * ex(t, dec) + s2(t) * 0.35 * ex(t, dec * 0.4) + h(l(nz())) * nm * ex(t, 0.018))) } // หนังกลอง
    const bell = (modes, sec, dmp) => norm(mk(sec, (t) => modes.reduce((s, [f, a, d]) => s + a * (Math.sin(T * f * t) + 0.5 * Math.sin(T * (f * 1.0016) * t)) * ex(t, d * dmp), 0) * Math.min(1, t / 0.0006)))
    const CHING = [[2640, 1, 1.1], [5480, 0.55, 0.7], [8900, 0.3, 0.35], [12600, 0.15, 0.2]]
    const grains = function* (sec, n, f, q, dec, env) { const o = new Float32Array(Math.round(sec * sr)); for (let i = 0; i < n; i++) { if (i % 120 === 119) yield; const st = Math.floor(env() * o.length), b = bpf(f[0] + r() * (f[1] - f[0]), q), a = 0.3 + 0.7 * r(), m = Math.round(dec * 6 * sr); for (let j = 0; j < m && st + j < o.length; j++) o[st + j] += b(nz()) * Math.exp(-j / sr / dec) * a } return norm(o) }
    const crowd = function* (sec, n, rise) { // คนเฮ: หลายเสียงไล่ระดับ ผ่านรูปปาก "เฮ/วู้"
      const o = new Float32Array(Math.round(sec * sr))
      for (let v = 0; v < n; v++) {
        if (v % 3 === 2) yield
        const f0 = 170 + r() * 330, st = r() * sec * 0.25, len = sec * (0.4 + 0.35 * r()), woo = r() > 0.5, b1 = bpf(woo ? 420 : 720, 5), b2 = bpf(woo ? 900 : 1900, 7), b3 = bpf(2900, 8), a = 0.4 + r() * 0.6; let p = r()
        for (let i = Math.floor(st * sr), e = Math.min(o.length, Math.floor((st + len) * sr)), i0 = i; i < e; i++) { const u = (i - i0) / (e - i0), f = f0 * (1 + rise * Math.sin(Math.PI * Math.min(1, u * 1.3)) + 0.012 * Math.sin(u * 60)); p += f / sr; p -= Math.floor(p); const x = (p * 2 - 1) * 0.7 + nz() * 0.35; o[i] += (b1(x) + b2(x) * 0.6 + b3(x) * 0.25) * a * Math.min(1, u * 8) * Math.min(1, (1 - u) * 3) }
      }
      return norm(o, 0.8)
    }
    const loop = (sec, f) => { const x = Math.round(0.5 * sr), d = mk(sec + 0.5, f), n = d.length - x; for (let i = 0; i < x; i++) { const w = i / x; d[i] = d[i] * Math.sqrt(w) + d[n + i] * Math.sqrt(1 - w) } return norm(d.slice(0, n), 0.7) } // วนไม่มีรอยต่อ
    return {
      kick: () => kick(52, 0.13, 0.35), kickR: () => kick(58, 0.1, 0.8, 2), kick8: () => kick(43, 0.42, 0.12, 1.8), kickI: () => kick(49, 0.22, 0.5, 2.4),
      snare: () => snare(190, 0.09, 0.75), snareR: () => snare(172, 0.13, 1), snare8: () => snare(210, 0.06, 0.55), snareI: () => snare(235, 0.07, 0.9), rim: () => bell([[1720, 1, 0.018], [2950, 0.6, 0.012], [480, 0.5, 0.02]], 0.12, 1), brush: () => { const b = bpf(3600, 0.6); return norm(mk(0.3, (t) => b(nz()) * Math.min(1, t / 0.03) * ex(t, 0.07)), 0.6) },
      hat: () => metal(0.16, 0.028, HAT, 7000, 0.5), hatO: () => metal(0.8, 0.2, HAT, 6500, 0.5), crash: () => metal(2.6, 0.65, CR, 3200, 1.1), ride: () => metal(1.6, 0.42, CR.map((f) => f * 1.31), 4500, 0.25), china: () => metal(1.4, 0.3, CR.map((f) => f * 0.83), 2400, 1.2),
      tom1: () => drum(165, 0.17, 0.35), tom2: () => drum(122, 0.21, 0.35), tom3: () => drum(84, 0.27, 0.35), cgh: () => drum(232, 0.1, 0.3, 1.12), cgl: () => drum(158, 0.17, 0.2, 1.1), slap: () => drum(330, 0.035, 1.4, 1.1), yaoL: () => drum(74, 0.3, 0.2, 1.35), yaoH: () => drum(268, 0.055, 1.1, 1.15), bongo: () => drum(395, 0.07, 0.35, 1.1), timb: () => drum(310, 0.2, 0.5, 1.05),
      clap: () => { const b = bpf(1250, 1.1), h = hpf(600); return norm(mk(0.4, (t) => h(b(nz())) * ((t < 0.03 ? ex(t % 0.0105, 0.0035) : 0) + (t >= 0.03 ? ex(t - 0.03, 0.055) : 0)))) },
      tamb: () => metal(0.3, 0.06, [5210, 6870, 8240, 9410, 10900], 5200, 0.4, 0.004), shk: () => { const h = hpf(5200); return norm(mk(0.14, (t) => h(nz()) * Math.min(1, t / 0.02) * ex(t, 0.028)), 0.7) }, cow: () => bell([[562, 1, 0.09], [845, 0.85, 0.07], [1690, 0.3, 0.03]], 0.5, 1), tri: () => bell([[4100, 1, 0.6], [7300, 0.5, 0.4], [10800, 0.3, 0.25]], 1.6, 1),
      ching: () => bell(CHING, 2.2, 0.75), chap: () => bell(CHING, 0.2, 0.045), chab: () => metal(1.3, 0.3, CR.map((f) => f * 1.12), 2600, 0.7, 0.002), heart: () => { const k = kick(46, 0.09, 0, 1.2), o = new Float32Array(Math.round(0.6 * sr)); k.forEach((x, i) => { if (i < o.length) o[i] += x; const j = i + Math.round(0.24 * sr); if (j < o.length) o[j] += x * 0.6 }); return norm(o) },
      stomp: () => { const a = kick(62, 0.12, 0.6), o = new Float32Array(Math.round(0.5 * sr)); for (let v = 0; v < 9; v++) { const s = Math.round(r() * 0.028 * sr); for (let i = 0; i < a.length && s + i < o.length; i++) o[s + i] += a[i] * (0.5 + r()) } return norm(o) },
      claps: () => { let t = 0; return grains(0.5, 46, [800, 2100], 1.3, 0.011, () => Math.abs(r() + r() - 1) * 0.09 + 0.002 * (t++ % 3)) }, hey: () => crowd(0.75, 16, 0.12), horn: () => norm(mk(1.1, (t) => { let x = 0; for (const f of [466, 587, 698]) x += ((t * f * (1 - 0.05 * Math.max(0, t - 0.85))) % 1) * 2 - 1; return Math.tanh(x) * Math.min(1, t / 0.01) * Math.min(1, (1.1 - t) / 0.12) }), 0.7),
      applause: () => grains(4.5, 1500, [700, 2600], 1.2, 0.009, () => { const u = (r() + r() * 0.6) / 1.6; return u * 0.97 }), cheer: () => crowd(3.2, 34, 0.35),
      // วนเป็นพื้นหลัง
      a_crowd: function* () { let o = null; for (let k = 0; k < 12; k++) { const b = bpf(280 + r() * 1500, 2.2), p = r() * 9, f = 1.5 + r() * 3.5, d = loop(7, (t) => b(nz()) * Math.max(0.12, Math.sin(T * f * t + p + Math.sin(t * 1.7 + p)))); if (o) for (let i = 0; i < o.length; i++) o[i] += d[i]; else o = d; yield } return norm(o, 0.7) },
      a_rain: () => { const h = hpf(900), l = lpf(7500); let d = 0; return loop(6, () => { if (r() < 0.004) d = 1; d *= 0.985; return l(h(nz())) * (0.35 + d * 1.1) }) }, a_sea: () => { const l = lpf(900), h = hpf(120); return loop(9, (t) => h(l(nz())) * (0.25 + Math.pow(0.5 + 0.5 * Math.sin(T * t / 4.5 - 1.2), 2.2))) },
      a_cricket: () => loop(6, (t) => { let x = 0; for (const [f, rt, p] of [[4380, 1.4, 0], [4910, 1.9, 0.4], [3870, 1.1, 0.7]]) { const u = (t * rt + p) % 1; x += u < 0.42 ? Math.sin(T * f * t) * Math.pow(Math.sin(T * 14 * u), 2) : 0 } return x * 0.5 + nz() * 0.012 }), a_vinyl: () => { const l = lpf(1200); let c = 0; return loop(5.4, () => { if (r() < 0.00022) c = (r() > 0.5 ? 1 : -1) * (0.3 + r()); c *= 0.8; return l(nz()) * 0.045 + c }) },
      a_hiss: () => { const h = hpf(2500); return loop(5, () => h(nz())) }, a_wind: () => { const b = bpf(420, 0.8); return loop(8, (t) => b(nz()) * (0.4 + 0.6 * Math.pow(Math.sin(T * t / 8), 2))) }, a_fire: () => { const l = lpf(500), b = bpf(2300, 1.5); let d = 0; return loop(7, () => { if (r() < 0.0007) d = 0.4 + r(); d *= 0.992; return l(nz()) * 0.12 + b(nz()) * d * 1.6 }) },
    }
  }
  const SY = new Map()
  const sndSr = (c, id) => id.startsWith('a_') || /^(cheer|applause|hey)$/.test(id) ? (/^(a_crowd|cheer|hey)$/.test(id) ? 16000 : 24000) : c.sampleRate, sndHas = (c, id) => SND.has(id + sndSr(c, id))
  function* sndMake(c, id) { // เสียงหนักๆ ทำทีละชิ้นเล็กๆ หน้าไม่ค้าง
    const sr = sndSr(c, id), key = id + sr; if (SND.has(key)) return SND.get(key)
    if (!SY.has(sr)) SY.set(sr, synth(sr))
    let d = SY.get(sr)[id](); if (d.next) d = yield* d
    const b = c.createBuffer(1, d.length, sr); b.copyToChannel(d, 0); SND.set(key, b); return b
  }
  function snd(c, id) { const g = sndMake(c, id); for (;;) { const x = g.next(); if (x.done) return x.value } }
  const WQ = []; let wGen = null, wT = 0
  function sndWarm(c, ids) { // เตรียมเสียงไว้ก่อนแบบเบื้องหลัง ครั้งละไม่กี่ ms
    for (const id of ids) if (!sndHas(c, id) && !WQ.includes(id)) WQ.push(id)
    if (wT || !WQ.length) return
    wT = setInterval(() => { if (!wGen) { if (!WQ.length) { clearInterval(wT); wT = 0; return } wGen = sndMake(c, WQ[0]) } if (wGen.next().done) { wGen = null; WQ.shift() } }, 12)
  }
  const HEAVY = /^(a_|cheer|applause|hey)/
  const KITS = {
    live: ['🥁 กลองสด', {}], rock: ['🤘 ร็อก', { kick: 'kickR', snare: 'snareR' }], e808: ['🔊 808', { kick: 'kick8', snare: 'snare8' }], isan: ['🎪 รถแห่', { kick: 'kickI', snare: 'snareI', cgh: 'bongo', tom1: 'timb' }],
  }
  const PADS = [['crash', '💥 แครช'], ['ride', '🔔 ไรด์'], ['hatO', '🎩 ไฮแฮทเปิด'], ['hat', '🎩 ไฮแฮท'], ['tom1', '🥁 ทอม 1'], ['tom2', '🥁 ทอม 2'], ['tom3', '🥁 ทอมใหญ่'], ['clap', '👏 แคลป'], ['snare', '🥁 สแนร์'], ['kick', '🦶 กระเดื่อง'], ['cow', '🐮 คาวเบลล์'], ['tamb', '🪇 แทมบูรีน'],
    ['cgh', '🪘 คองก้าสูง'], ['cgl', '🪘 คองก้าต่ำ'], ['yaoH', '🪘 กลองยาว ปะ'], ['yaoL', '🪘 กลองยาว เท่ง'], ['ching', '🔔 ฉิ่ง'], ['chap', '🔕 ฉับ'], ['chab', '🥏 ฉาบ'], ['horn', '📯 แตรลม'], ['hey', '🗣 เฮ้!'], ['cheer', '🙌 เสียงเฮ'], ['applause', '👏 ปรบมือ'], ['stomp', '🦵 กระทืบเท้า']]
  // เพื่อนร่วมวง: 16 ช่อง = 4 จังหวะ · X ดัง x ปกติ . เบา - เงียบ · sw = จังหวะเหวี่ยง
  const BANDS = {
    conga: ['🪘 คองก้า', { cgh: 'x--x--x---x---xx', cgl: '------.-X-----x-', slap: '----x-------x---', shk: '.-.-.-.-.-.-.-.-' }], rock: ['🥁 กลองร็อก', { kickR: 'X------xX-x-----', snareR: '----X-------X---', hat: 'x-x-x-x-x-x-x-x-' }], clap: ['👏 ปรบมือ', { clap: '----x-------x---', claps: '----X-------X---' }], shake: ['🪇 เชก+แทม', { shk: 'x.x.x.x.x.x.x.x.', tamb: '----x-------x---' }],
    swing: ['🎷 สวิงแปรง', { brush: 'x---x-.-x---x-.-', ride: 'x---x--xx---x--x', hat: '----x-------x---' }, 1], latin: ['💃 ลาติน', { cow: 'X---x-x-X---x-x-', cgh: 'x--x--x---x---x-', cgl: '------------x--X', timb: '---.------.x----', shk: 'x.x.x.x.x.x.x.x.' }], disco: ['🕺 ดิสโก้', { kick: 'X---X---X---X---', hatO: '--x---x---x---x-', clap: '----X-------X---', tamb: 'x.x.x.x.x.x.x.x.' }], house: ['🎧 เฮาส์', { kick: 'X---X---X---X---', hatO: '--x---x---x---x-', clap: '----x-------x---' }],
    trap: ['🔊 ฮิปฮอป', { kick8: 'X-----x---x-----', snare8: '--------X-------', hat: 'x-x-x-x-x-xxx-x-' }], reggae: ['🌴 เร็กเก้', { kick: '--------X-------', rim: '--------X-------', hat: '--x---x---x---x-', shk: '.-.-.-.-.-.-.-.-', cgh: '--x---x---x---xx' }], country: ['🤠 คันทรี่', { stomp: 'X-------X-------', clap: '----X-------X---', shk: 'x-xxx-xxx-xxx-xx' }], march: ['🎺 มาร์ช', { kick: 'X-------X-------', snare: 'x---x-xxx---xxxx', chab: '----x-------x---' }],
    metal: ['⚡ กระเดื่องคู่', { kickR: 'xxxxxxxxxxxxxxxx', snareR: '----X-------X---', china: 'x---x---x---x---' }], funk: ['🥂 ฟังก์', { kick: 'X--x--x---x--x--', snare: '----X--.-.--X--.', hat: 'x.x.x.x.x.x.x.x.', cow: '--x-------x-----' }], full: ['🎶 ทั้งวง', { kick: 'X-----x-X-------', snare: '----X-------X---', hat: 'x-x-x-x-x-x-x-x-', cgh: '---x--x----x--x-', tamb: '----x-------x---', shk: '.x.x.x.x.x.x.x.x' }], stomp: ['🙌 ตบ-ตบ-แปะ', { stomp: 'X-X-----X-X-----', claps: '----X-------X---' }],
    sam: ['🚚 สามช่า', { kickI: 'X---X---X-x-X---', snareI: '----x-------x---', cgh: 'x-x---x-x-xx--x-', cow: 'X---x---X---x---', chab: '----x-------x---' }], sing: ['🎪 ซิ่งอีสาน', { kickI: 'X--xX---X--xX---', snareI: '--x---x---x---x-', cgh: 'x-xxx-xxx-xxx-xx', ching: '----x-------x---', chab: 'x-------x-------' }], yao: ['🪘 กลองยาว', { yaoL: 'X-----X-X-------', yaoH: '--x-x-----x-x-x-', ching: '----x-----------', chap: '------------x---', chab: 'x---x---x---x---' }], ching: ['🔔 ฉิ่งฉับ', { ching: 'x-------x-------', chap: '----x-------x---' }],
    ramwong: ['🎋 รำวง', { yaoL: 'X---X-X-X-------', yaoH: '--------------x-', cgh: '--x---x---x-x-x-', ching: 'x-------x-------', chap: '----x-------x---' }], heart: ['❤️ หัวใจ', { heart: 'X-------X-------' }],
  }
  // ---- หาจังหวะเพลงจากเสียงที่โหลดมาล่วงหน้า (ไม่ใช้ AI ไม่มีความหน่วง เพราะรู้ล่วงหน้าทั้งเพลง) ----
  const BT = { ver: 0, beats: [], bpm: 0, conf: 0, from: 0, to: 0, at: 0 }
  function lvEnv(p, R) { // พลังงาน 3 ย่าน 100 ครั้ง/วิ ต่อเสียง 1 วิ
    const h = R / 100, e = new Float32Array(300), al = 1 - Math.exp(-2 * Math.PI * 160 / R), ah = 1 - Math.exp(-2 * Math.PI * 2500 / R); let lo = 0, md = 0
    for (let f = 0; f < 100; f++) { let a = 0, b = 0, c = 0; for (let i = Math.round(f * h), z = Math.round((f + 1) * h); i < z; i++) { const x = p.L[i] + p.R[i]; lo += (x - lo) * al; md += (x - md) * ah; a += lo * lo; b += (md - lo) * (md - lo); c += (x - md) * (x - md) } e[f * 3] = a / h; e[f * 3 + 1] = b / h; e[f * 3 + 2] = c / h }
    return e
  }
  function beatTrack(E) { // E = [ต่ำ, กลาง, สูง]×เฟรม (พลังงาน) → { beats (เฟรม), bpm, conf }
    const n = E.length / 3, on = new Float32Array(n), B = [new Float32Array(n), new Float32Array(n), new Float32Array(n)]
    for (let b = 0; b < 3; b++) { let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, E[i * 3 + b]); const fl = mx * 1e-4 + 1; let p1 = 0, p2 = 0; for (let i = 0; i < n; i++) { const v = Math.log(E[i * 3 + b] + fl), d = i > 1 ? Math.max(0, v - Math.max(p1, p2) ) : 0; B[b][i] = d; on[i] += d * [1.1, 0.9, 0.8][b]; p2 = p1; p1 = v } }
    const sm = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let j = -3; j <= 3; j++) if (on[i + j] !== undefined) { const g = Math.exp(-j * j / 3.4); s += on[i + j] * g; w += g } sm[i] = s / w }
    let run = 0; const W = 100, o = new Float32Array(n); for (let i = 0; i < Math.min(W, n); i++) run += sm[i]; for (let i = 0; i < n; i++) { const a = Math.max(0, i - W), z = Math.min(n, i + W); if (i + W < n && i) run += sm[i + W - 1] || 0; if (i > W) run -= sm[i - W - 1]; o[i] = Math.max(0, sm[i] - run / (z - a)) }
    let sd = 0; for (const x of o) sd += x * x; sd = Math.sqrt(sd / n) || 1; for (let i = 0; i < n; i++) o[i] /= sd
    const ac = new Float32Array(490); for (let l = 25; l < 490; l++) { let s = 0; for (let i = l; i < n; i++) s += o[i] * o[i - l]; ac[l] = s / Math.max(1, n - l) }
    const at = (l) => { const i = Math.floor(l), f = l - i; return i + 1 < 490 ? ac[i] * (1 - f) + ac[i + 1] * f : 0 }
    let best = 0, lag = 50, tot = 0
    for (let l = 30; l <= 110; l += 0.1) { const s = (at(l) + 0.6 * at(2 * l) + 0.15 * at(3 * l) + 0.55 * at(4 * l)) * Math.exp(-0.5 * Math.pow(Math.log2(l / 52) / 0.75, 2)); tot += s; if (s > best) { best = s; lag = l } }
    const C = new Float32Array(n), P0 = new Int32Array(n).fill(-1), a = Math.round(lag * 0.6), z = Math.round(lag * 1.6), pen = []; for (let d = a; d <= z; d++) pen.push(-110 * Math.pow(Math.log(d / lag), 2))
    for (let i = 0; i < n; i++) { let m = 0, q = -1; for (let d = a; d <= z && d <= i; d++) { const s = C[i - d] + pen[d - a]; if (q < 0 || s > m) { m = s; q = i - d } } if (q >= 0 && m > 0) { C[i] = o[i] + m; P0[i] = q } else C[i] = o[i] }
    let e = n - 1; for (let i = Math.max(0, n - z); i < n; i++) if (C[i] > C[e]) e = i
    const bt = []; for (let i = e; i >= 0; i = P0[i]) { bt.push(i); if (P0[i] < 0) break } bt.reverse()
    const f = bt.map((i) => { const x = o[i - 1] || 0, y = o[i], w = o[i + 1] || 0, d = x - 2 * y + w; return i + (d < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (x - w) / d)) : 0) }) // ละเอียดกว่า 10 ms
    const s2 = f.map((x, i) => { if (i < 2 || i > f.length - 3) return x; return (f[i - 2] + f[i - 1] + x + f[i + 1] + f[i + 2]) / 5 }) // เดินเรียบเหมือนคนตี
    let on1 = 0; for (const i of bt) on1 += Math.max(o[i - 1] || 0, o[i], o[i + 1] || 0); on1 /= bt.length || 1
    let ph = 0, bs = -1e9; const pk = (b, i) => Math.max(b[i - 1] || 0, b[i] || 0, b[i + 1] || 0); for (let p = 0; p < 4; p++) { let s = 0; for (let i = p; i + 3 < bt.length; i += 4) s += pk(B[0], bt[i]) * 1.2 + pk(B[0], bt[i + 2]) * 0.5 - pk(B[0], bt[i + 1]) * 0.6 - pk(B[0], bt[i + 3]) * 0.6 + pk(B[1], bt[i + 1]) * 0.7 + pk(B[1], bt[i + 3]) * 0.7; if (s > bs) { bs = s; ph = p } }
    const span = bt.length > 2 ? (f[f.length - 1] - f[0]) / (f.length - 1) : lag
    return { beats: s2, bpm: 6000 / span, conf: on1, phase: ph }
  }
  // ---- ตัวคุม: สลับแบบไล่เสียง 60 ms ไม่มีเสียงแกรก · สร้างเฉพาะชิ้นที่ใช้ ----
  const LV = { g: null, key: '', on: false, hits: [], next: 0, amb: null, ambId: '', out: null, pad: null, beatsFor: null }
  window.__vcLV = Object.assign(LV, { MODE, BANDS, BT, lvMake, snd })
  const lvSp = () => (MODE[P.live.name] || {}).sp || {}
  const lvTaps = () => { const n = A.nodes, L = [[n.auto, 'x']]; if (AIX.gV) { L.push([AIX.gV, 'v'], [api ? AIX.gM : AIX.gA, 'm']); if (AIX.g6) AIX.g6.forEach((g, i) => L.push([g, i])) } return L.filter((x) => x[0]) }
  function lvKill(G) { for (const [s, d] of G.taps) { try { s.disconnect(d) } catch { /* ไม่เป็นไร */ } } G.dispose() }
  function lvApply(force) { // เรียกทุกครั้งที่ค่าเปลี่ยน ถ้าไม่มีอะไรเปลี่ยนจะไม่ทำอะไร
    if (!A.nodes || !P.live) return
    const c = A.ctx, L = P.live, on = !!(L.on && P.on && !bypass && MODE[L.name]), key = on ? [L.name, L.amt, +sixOn(), +!!AIX.gV].join() : ''
    if (key === LV.key && !force) return
    LV.key = key
    if (!LV.out) { LV.out = c.createGain(); LV.out.connect(A.nodes.lim) }
    const old = LV.g; let G = null, t = 0
    if (on) {
      try { G = lvMake(c, lvSp(), L.name, { amt: L.amt / 100, pos: L.pos, six: sixOn() }); LV.err = '' } catch (e) { LV.err = 'เครื่องนี้เล่นแบบนี้ไม่ได้: ' + (e && e.message || e); L.on = false; LV.key = ''; if (!LV.g) return } // พลาด = กลับเสียงเดิม ไม่เงียบ
    }
    if (G) {
      G.out.connect(A.nodes.lim); G.taps = []
      for (const [s, id] of lvTaps()) { const d = typeof id === 'number' ? G.in.s && G.in.s[id] : G.in[id]; if (d) { s.connect(d); G.taps.push([s, d]) } }
    }
    LV.g = G; t = c.currentTime + 0.012 // เวลาหลังสร้างวงจรเสร็จ (เครื่องช้าก็ไม่สะดุด)
    if (G) { G.out.gain.setValueAtTime(0, t); G.out.gain.linearRampToValueAtTime(1, t + 0.06) }
    const dry = A.nodes.lvDry.gain; dry.cancelScheduledValues(t)
    if (!old || !G) { dry.setValueAtTime(old ? 0 : 1, t); dry.linearRampToValueAtTime(G ? 0 : 1, t + 0.06) }
    if (old) { old.out.gain.cancelScheduledValues(t); old.out.gain.setValueAtTime(1, t); old.out.gain.linearRampToValueAtTime(0, t + 0.06); setTimeout(() => lvKill(old), 250) }
    LV.on = on; lvCancel()
  }
  function lvCancel(after) { const t = A.ctx ? A.ctx.currentTime : 0; for (const h of LV.hits) if (h.t > (after || t)) { try { h.n.stop() } catch { /* ไม่เป็นไร */ } } LV.hits = LV.hits.filter((h) => h.t <= t && h.t > t - 4); LV.next = 0 }
  function hit(id, vel, when, to, kit) { // เล่นเสียงหนึ่งที
    const c = A.ctx, k = KITS[kit || 'live'][1][id] || id
    if (HEAVY.test(k) && !sndHas(c, k)) { sndWarm(c, [k]); const t0 = Date.now(), w = setInterval(() => { if (sndHas(c, k)) { clearInterval(w); hit(id, vel, 0, to, kit) } else if (Date.now() - t0 > 4000) clearInterval(w) }, 40); return null }
    const s = c.createBufferSource(), g = c.createGain()
    s.buffer = snd(c, k); g.gain.value = vel; s.connect(g)
    const pan = { hat: 0.3, hatO: 0.3, ride: -0.35, crash: 0.4, tom1: 0.25, tom2: -0.05, tom3: -0.35, cgh: -0.45, cgl: -0.3, slap: -0.45, shk: 0.55, tamb: 0.5, cow: 0.4, ching: 0.35, chap: 0.35, chab: -0.4, yaoL: -0.15, yaoH: -0.3, claps: -0.2, china: -0.5, timb: 0.35 }[id]
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(to) } else g.connect(to)
    s.start(when || 0); s.onended = () => g.disconnect(); return s
  }
  const lvVol = () => { const v = A.el; return v ? (v.muted && !AIX.weMuted ? 0 : v.volume) : 1 }
  const bandId = () => P.live.band === 'none' ? '' : P.live.band || lvSp().bd || ''
  function lvBeats(T) { // อัปเดตแผนที่จังหวะเมื่อมีเสียงเพิ่ม (ทีละนิด ไม่ให้หน้ากระตุก)
    const R = AIX.R; let n = 0, a = Math.floor(T), b = a
    while (a > 0 && AIX.pages.has(a - 1)) a--
    while (AIX.pages.has(b)) b++
    for (let p = Math.floor(T); p < b && n < 12; p++) { const g = AIX.pages.get(p); if (g && !g.env && g.f[g.f.length - 2]) { g.env = lvEnv(g, R); n++ } }
    if (!n) for (let p = a; p < b && n < 12; p++) { const g = AIX.pages.get(p); if (!g.env) { if (!g.f[g.f.length - 2] && p < b - 1) g.env = new Float32Array(300); else if (g.f[g.f.length - 2]) { g.env = lvEnv(g, R); n++ } } }
    a = Math.floor(T); b = a
    const ok = (p) => AIX.pages.has(p) && AIX.pages.get(p).env; while (ok(a - 1)) a--; while (ok(b)) b++
    if (b - a < 8) return false
    if (BT.map === AIX.pages && T >= BT.from && T < BT.to - 3 && (b - a < (BT.to - BT.from) * 1.5 || n) && BT.bpm) return true
    if (BT.map === AIX.pages && BT.from === a && BT.to === b) return true
    if (n && b - T < 25 && BT.map === AIX.pages && BT.bpm && T < BT.to - 1) return true
    const E = new Float32Array((b - a) * 300); for (let p = a; p < b; p++) E.set(AIX.pages.get(p).env, (p - a) * 300)
    const r = beatTrack(E), sm = []; let mx = 0
    for (let p = 0; p < b - a; p++) { let s = 0; for (let i = 0; i < 300; i++) s += E[p * 300 + i]; sm.push(s); }
    const so = sm.slice().sort((x, y) => x - y), ref = so[Math.floor(so.length * 0.7)] || 1
    Object.assign(BT, { map: AIX.pages, from: a, to: b, beats: r.beats.map((x) => a + x / 100), bpm: r.bpm, conf: r.conf, phase: r.phase, loud: sm.map((x) => Math.min(1, Math.pow(x / ref, 0.35))), ver: BT.ver + 1 })
    lvCancel(A.ctx.currentTime + 0.05)
    return true
  }
  function lvAmb(want, vol) { // บรรยากาศวนเบาๆ
    const c = A.ctx, t = c.currentTime
    if (want && !sndHas(c, 'a_' + want)) { sndWarm(c, ['a_' + want]); want = '' }
    if (want !== LV.ambId) {
      if (LV.amb) { const o = LV.amb; o.g.gain.setTargetAtTime(0, t, 0.15); setTimeout(() => { try { o.s.forEach((s) => s.stop()); o.g.disconnect() } catch { /* ไม่เป็นไร */ } }, 900); LV.amb = null }
      LV.ambId = want
      if (want) { const b = snd(c, 'a_' + want), g = c.createGain(), m = c.createChannelMerger(2), s = [0, 1].map((ch) => { const n = c.createBufferSource(); n.buffer = b; n.loop = true; n.connect(m, 0, ch); n.start(0, ch * b.duration * 0.47); return n }); g.gain.value = 0; m.connect(g); g.connect(LV.out); LV.amb = { g, s } }
    }
    if (LV.amb) LV.amb.g.gain.setTargetAtTime(vol, t, 0.25)
  }
  function lvTick() { // ทุก 120 ms: ป้อนเพื่อนร่วมวงล่วงหน้า 1.3 วิ ตรงกับเวลาเพลงจริง
    if (!A.ctx || !P.live) return
    lvApply()
    const L = P.live, v = A.el, c = A.ctx, sp = lvSp()
    if (!LV.on || !v || v.paused) { if (LV.amb || LV.ambId) lvAmb(LV.on ? LV.ambId : '', 0); if (LV.hits.length) lvCancel(); return }
    const vol = lvVol(); LV.out.gain.setTargetAtTime(vol, c.currentTime, 0.02)
    lvAmb(sp.am || '', (sp.av || 0) * L.crowd / 100 * 0.16 * L.amt / 100)
    const T = v.currentTime
    if (L.cheer && sp.am === 'crowd' && AIX.dur > 40 && T > AIX.dur - 7 && LV.endFor !== AIX.ms) { LV.endFor = AIX.ms; hit('applause', 0.35, 0, LV.out); hit('cheer', 0.22, c.currentTime + 0.4, LV.out) } // ใกล้จบเพลง คนดูปรบมือ
    const bd = BANDS[bandId()]
    if (bd && LV.warm !== bandId()) { LV.warm = bandId(); sndWarm(c, Object.keys(bd[1])) }
    if (bd && !Object.keys(bd[1]).every((x) => sndHas(c, x))) return
    if (!bd || !L.bandOn || !AIX.anchor || !AIX.cover || !lvBeats(T)) { if (LV.hits.length) lvCancel(); return }
    if (LV.anc !== AIX.resets || LV.ver !== BT.ver || LV.bid !== bandId() + L.mul + L.shift) { LV.anc = AIX.resets; LV.ver = BT.ver; LV.bid = bandId() + L.mul + L.shift; lvCancel() }
    const now = c.currentTime, song = AIX.anchor.vt + (now - AIX.anchor.ct), end = song + 1.3, B = BT.beats
    let i = 0, hi = B.length; while (i < hi) { const m = (i + hi) >> 1; if (B[m] < song - 1) i = m + 1; else hi = m }
    const gain = L.bandVol / 100 * 0.5, quiet = /^(hat|shk|tamb|ride|brush)/, splash = /^(chab|china|crash|hatO)/, from = Math.max(song + 0.03, LV.next)
    for (i = Math.max(0, i - 1); i + 1 < B.length && B[i] < end; i++) {
      const len = B[i + 1] - B[i], sub = L.mul === 2 ? 8 : L.mul === 0.5 ? 2 : 4
      for (let q = 0; q < sub; q++) {
        let u = q / sub; if (bd[2] && q % 2) u = (q - 1) / sub + (q === 1 && sub === 4 ? 0.33 : 0.33)
        const st = B[i] + len * u; if (st < from || st >= end) continue
        const step = ((((i - BT.phase + 4000) * sub + q) + L.shift * 4) % 16 + 16) % 16, ld = BT.loud[Math.max(0, Math.min(BT.loud.length - 1, Math.floor(st) - BT.from))] || 0
        if (ld < 0.3) continue // เพลงเงียบ เพื่อนก็หยุดรอ
        for (const [id, pat] of Object.entries(bd[1])) { const ch = pat[step]; if (!ch || ch === '-') continue; const vel = (ch === 'X' ? 1 : ch === 'x' ? 0.68 : 0.36) * ld * (0.93 + 0.14 * Math.random()); const w = AIX.anchor.ct + (st - AIX.anchor.vt) + (Math.random() - 0.5) * 0.004; LV.hits.push({ t: w, n: hit(id, vel * gain * (splash.test(id) ? 0.42 : quiet.test(id) ? 0.5 : 1), Math.max(w, now), LV.out) }) }
      }
    }
    LV.next = end; LV.hits = LV.hits.filter((h) => h.t > now - 3)
  }
  setInterval(() => { try { lvTick() } catch (e) { LV.err = String(e && e.message || e) } }, 120)
  async function padHit(id, vel) { // แผ่นกลอง: เสียงออกทันที ไม่ผ่านตัวแยก
    if (!A.ctx) A.build()
    if (A.ctx.state !== 'running') A.ctx.resume().catch(() => {})
    if (!LV.pad) { LV.pad = A.ctx.createGain(); LV.pad.connect(A.nodes.lim) }
    LV.pad.gain.value = P.live.padVol / 100
    if (id === 'hat' && LV.lastO) { try { LV.lastO.stop(A.ctx.currentTime + 0.02) } catch { /* ไม่เป็นไร */ } LV.lastO = null } // เหยียบไฮแฮทปิด
    const s = hit(id, vel || 0.8, 0, LV.pad, P.live.kit); if (id === 'hatO') LV.lastO = s
    LV.pads = (LV.pads || 0) + 1
  }

  // ---- จำผลแยกไว้ในเครื่อง: เปิดเพลงเดิมซ้ำ ไม่ต้องแยกใหม่ (ไม่กินแบตรอบสอง) ----
  const CA = { db: null, key: '', hit: null, hits: 0, saved: 0, MAX: 6, off: false }
  window.__vcCA = CA
  const caReq = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
  async function caDb() {
    if (CA.db || CA.off) return CA.db
    try { const o = indexedDB.open('vocal-cut', 1); o.onupgradeneeded = () => { o.result.createObjectStore('b'); o.result.createObjectStore('m') }; CA.db = await caReq(o) } catch { CA.off = true }
    return CA.db
  }
  const caName = () => { const v = new URLSearchParams(location.search).get('v') || (location.pathname.match(/\/shorts\/([\w-]+)/) || [])[1]; return v && AIX.dur ? [v, Math.round(AIX.dur * 10), AIX.R, P.aiq].join('|') : '' }
  function caPrint(k) { // ลายนิ้วมือเสียงต้นฉบับของท่อนนี้ → กันเอาผลผิดเพลงมาใช้
    const o = new Int16Array(192), R = AIX.R; let j = 0
    for (const f of [0.6, 1.7, 2.8, 3.9]) { const g = Math.round((k * AIX.B + f) * R), pg = Math.floor(g / R), p = AIX.pages.get(pg), i0 = g - pg * R; for (let i = 0; i < 48; i++, j++) o[j] = p ? p.L[i0 + i] : 0 }
    return o
  }
  async function caOpen() { // เพลงใหม่ → ดูว่าเคยแยกไว้ไหม
    const key = caName(); if (!key || (key === CA.key && CA.map === AIX.ai) || P.cache === false || AIX.dur > 900 || api) return
    CA.key = key; CA.hit = null; CA.bad = 0; const map = (CA.map = AIX.ai); CA.t0 = Date.now(); CA.busy = true
    try {
      const d = await caDb(); if (!d) return
      const tx = d.transaction('b'), rg = IDBKeyRange.bound(key + '|', key + '|\uffff'), [ks, vs] = await Promise.all([caReq(tx.objectStore('b').getAllKeys(rg)), caReq(tx.objectStore('b').getAll(rg))])
      if (CA.key !== key || AIX.ai !== map) return
      if (ks.length) { CA.hit = new Map(ks.map((x, i) => [+x.slice(key.length + 1), vs[i]])); const t2 = d.transaction('m', 'readwrite'); t2.objectStore('m').put(Date.now(), key) }
    } catch { /* ไม่มีของเก่า */ } finally { CA.busy = false }
  }
  function caUse(k) { // ใช้ผลเก่าได้ → คืน true
    const h = CA.hit && CA.hit.get(k); if (!h) return false
    const B = AIX.B, e = Math.min(AIX.dur, (k + 1) * B); if (!aiCovered(k * B, e)) return false
    CA.hit.delete(k)
    const p = caPrint(k); let er = 0, en = 0; for (let i = 0; i < p.length; i++) { er += (p[i] - h.fp[i]) ** 2; en += p[i] ** 2 }
    if (er > en * 4e-4 + p.length * 40) { CA.bad = (CA.bad || 0) + 1; if (CA.bad > 2) CA.hit = null; return false }
    const b = AIX.ai.get(k) || {}; if (b.pend || b.L) return false
    AIX.ai.set(k, Object.assign(b, { L: h.L, R: h.R, q: h.q, v: null, m: null, err: 0, old: true })); CA.hits++; return true
  }
  async function caSave(k, b) {
    if (P.cache === false || api || AIX.dur > 900 || !b.L || b.old || CA.key !== caName()) return
    try {
      const d = await caDb(); if (!d) return
      const key = CA.key, tx = d.transaction(['b', 'm'], 'readwrite'); tx.objectStore('b').put({ L: b.L, R: b.R, q: b.q, fp: caPrint(k) }, key + '|' + k); tx.objectStore('m').put(Date.now(), key); CA.saved++
      if (CA.cut !== key) { CA.cut = key; await caTrim(d, CA.MAX) }
    } catch { CA.off = true }
  }
  async function caTrim(d, keep) { // เก็บไม่เกิน 6 เพลงล่าสุด (~40 MB ต่อเพลง)
    const tx = d.transaction('m'), [ks, ts] = await Promise.all([caReq(tx.objectStore('m').getAllKeys()), caReq(tx.objectStore('m').getAll())])
    for (const [k] of ks.map((x, i) => [x, ts[i]]).sort((a, b) => b[1] - a[1]).slice(keep)) { const t = d.transaction(['b', 'm'], 'readwrite'); t.objectStore('b').delete(IDBKeyRange.bound(k + '|', k + '|\uffff')); t.objectStore('m').delete(k) }
    CA.songs = Math.min(keep, ks.length)
  }
  // ---------- หน้าตา ----------
  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .wrap { --bg:#0b1220; --bg2:#111b2e; --line:#1e2b44; --line2:#24324d; --text:#e8eef9; --mute:#8c9ab3; --teal:#2dd4bf; --acc55:#2dd4bf55; --acc22:#2dd4bf22; --acc14:#2dd4bf14; --accDeep:#0f3b3a; --accDeep2:#13213d; --amber:#fbbf24;
    font: 13px/1.4 "Sarabun","Noto Sans Thai","Leelawadee UI",system-ui,sans-serif; color: var(--text); }
  button, input { font: inherit; color: var(--text); }
  button { cursor: pointer; }
  .launch { position: fixed; z-index: 2147483000; bottom: 96px; left: 16px; display: none; padding: 8px 14px; border-radius: 999px; border: 1px solid rgba(45,212,191,.6);
    background: rgba(12,20,32,.88); color: #e6fffb; font: 600 13px "Sarabun","Leelawadee UI",system-ui,sans-serif; box-shadow: 0 6px 20px rgba(0,0,0,.35); }
  .launch img { width: 18px; height: 18px; vertical-align: -4px; margin-right: 6px; }
  .launch.on { border-color: var(--teal); box-shadow: 0 0 0 2px #2dd4bf44, 0 6px 20px rgba(0,0,0,.35); }
  .panel { position: fixed; z-index: 2147483001; top: 80px; right: 16px; width: 330px; max-height: calc(100vh - 100px); display: none; flex-direction: column;
    background: var(--bg); border: 1px solid var(--line); border-radius: 16px; overflow: hidden; box-shadow: 0 12px 40px rgba(0,0,0,.45); }
  .panel.show { display: flex; }
  .top { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; background: linear-gradient(90deg,var(--accDeep),var(--accDeep2)); border-bottom: 1px solid var(--line); user-select: none; cursor: move; }
  .trk { display: grid; grid-template-columns: 1fr auto; gap: 0 10px; align-items: center; padding: 4px 0; } .trk button { text-align: left; font-weight: 600; padding: 4px 0; background: none; border: 0; } .trk input { grid-column: 1 / -1; }
  .vchip { align-self: center; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--teal); color: var(--teal); background: var(--acc14); font: 700 12px/1.5 system-ui,sans-serif; }
  .brand { display: flex; align-items: baseline; gap: 6px; } .brand b { font-size: 15px; } .brand small { color: var(--mute); font-size: 11px; }
  .icon { background: transparent; border: 0; color: var(--mute); width: 28px; height: 28px; border-radius: 8px; font-size: 15px; }
  .icon:hover { background: #ffffff14; color: var(--text); }
  main { overflow-y: auto; padding: 10px 12px 14px; display: flex; flex-direction: column; gap: 10px; }
  .power { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px; border-radius: 14px; border: 1px solid var(--acc55); background: linear-gradient(135deg,var(--accDeep),var(--accDeep2)); text-align: left; }
  .power:hover { border-color: var(--teal); }
  .power-ico { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; font-size: 20px; background: var(--acc22); color: var(--teal); flex: none; }
  .power-txt { display: flex; flex-direction: column; } .power-txt small { color: var(--mute); }
  .power.on { background: linear-gradient(135deg,#0d4f45,#173a5a); border-color: var(--teal); }
  .power.on .power-ico { background: var(--teal); color: #052b28; }
  .tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; background: var(--bg2); border: 1px solid var(--line); border-radius: 12px; }
  .tab { border: 0; background: transparent; color: var(--mute); padding: 7px; border-radius: 9px; font-weight: 600; }
  .tab.on { background: var(--text); color: var(--bg); }
  .card { background: var(--bg2); border: 1px solid var(--line); border-radius: 12px; padding: 10px; }
  .msel { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 8px; } .msel .ai { grid-column: 1 / -1; }
  .ms { border: 1px solid var(--line); background: var(--bg); border-radius: 11px; padding: 7px 6px; display: flex; flex-direction: column; align-items: center; gap: 1px; }
  .ms b { font-size: 13px; } .ms small { color: var(--mute); font-size: 10.5px; }
  .ms.on { border-color: var(--teal); background: var(--acc14); } .ms.on b { color: var(--teal); }
  .rng { background: var(--bg); border: 1px solid var(--line); border-radius: 11px; padding: 8px; margin-bottom: 8px; }
  .rng-h { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 5px; }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .chip { border: 1px solid var(--line); background: var(--bg2); padding: 4px 10px; border-radius: 999px; font-size: 12px; }
  .chip.on { border-color: var(--teal); color: var(--teal); background: var(--acc14); }
  .modes { display: grid; grid-template-columns: repeat(3,1fr) 46px; gap: 6px; }
  .mode { border: 1px solid var(--line); background: var(--bg); border-radius: 11px; padding: 8px 4px; display: flex; flex-direction: column; align-items: center; }
  .mode b { font-size: 19px; } .mode small { color: var(--mute); font-size: 10.5px; }
  .mode.on { border-color: var(--teal); background: var(--acc14); } .mode.on b { color: var(--teal); }
  .mbtn { width: 46px; height: 46px; align-self: center; border-radius: 50%; border: 2px solid var(--teal); background: var(--bg); color: var(--teal); font-weight: 800; font-size: 17px; }
  .opt { display: grid; grid-template-columns: 1fr auto; gap: 4px 10px; align-items: center; padding: 8px 0; border-top: 1px solid var(--line); }
  .opt.first { border-top: 0; } .opt .full { grid-column: 1 / -1; } .opt label { font-weight: 600; }
  .val { color: var(--teal); font-variant-numeric: tabular-nums; }
  .hint { color: var(--mute); font-size: 11px; }
  input[type=range] { -webkit-appearance: none; appearance: none; width: 100%; height: 6px; border-radius: 3px; margin: 6px 0;
    background: linear-gradient(90deg,var(--teal) var(--p,50%),var(--line2) var(--p,50%)); outline: none; }
  input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: #fff; border: 2px solid var(--teal); }
  input[type=range]:disabled { opacity: .4; }
  .sw { position: relative; width: 38px; height: 22px; display: inline-block; }
  .sw input { opacity: 0; width: 0; height: 0; position: absolute; }
  .sw span { position: absolute; inset: 0; border-radius: 11px; background: var(--line2); cursor: pointer; transition: .15s; }
  .sw span::after { content: ""; position: absolute; width: 16px; height: 16px; left: 3px; top: 3px; border-radius: 50%; background: #fff; transition: .15s; }
  .sw input:checked + span { background: var(--teal); } .sw input:checked + span::after { left: 19px; background: #052b28; }
  .wide { width: 100%; padding: 8px; border-radius: 9px; border: 1px solid var(--line); background: var(--bg); margin-top: 8px; user-select: none; }
  .wide.held { border-color: var(--amber); color: var(--amber); }
  .notice { padding: 8px 10px; border-radius: 10px; background: #3a2a0a; border: 1px solid #7a5a12; color: #fde68a; font-size: 11.5px; }
  .notice.err { background: #3b0f17; border-color: #7f1d2d; color: #fecdd3; }
  .st { display: flex; justify-content: space-between; color: var(--mute); font-size: 11px; }
  /* แผงแบบใหม่ */
  .panel, .eqp { background: linear-gradient(180deg,#0d1526,#090e19 60%); border: 1px solid var(--acc55); border-radius: 20px; }
  .panel { width: 350px; } .panel > * { position: relative; }
  .panel > .halo { position: absolute; inset: 0; pointer-events: none; opacity: .25; background: radial-gradient(120% 45% at 50% 0,var(--acc55),transparent 70%), radial-gradient(90% 35% at 100% 100%,var(--accDeep2),transparent 70%); will-change: opacity; }
  .top { background: linear-gradient(90deg,var(--accDeep),var(--accDeep2)); touch-action: none; }
  .brand b { background: linear-gradient(90deg,#fff,var(--teal)); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .power, .power.on { background: linear-gradient(135deg,var(--accDeep),var(--accDeep2)); flex: none; }
  .power.on .power-ico { background: linear-gradient(135deg,var(--teal),var(--c2)); box-shadow: 0 0 18px var(--acc55); }
  .fx .power.on .power-ico { animation: pl 2.4s ease-in-out infinite; } @keyframes pl { 50% { transform: scale(1.07); } }
  .viz { width: 100%; height: 54px; border-radius: 12px; background: #ffffff08; cursor: pointer; display: block; flex: none; }
  .mapb { background: #ffffff08; border-radius: 12px; padding: 8px; } #map { width: 100%; height: 12px; border-radius: 6px; display: block; cursor: pointer; }
  .stats { display: grid; grid-template-columns: repeat(3,1fr); gap: 4px; margin-top: 6px; text-align: center; } .stats b { display: block; color: var(--teal); font-size: 15px; font-variant-numeric: tabular-nums; } .stats small { color: var(--mute); font-size: 10.5px; }
  .tabs { grid-template-columns: repeat(3,1fr); } .tab { padding: 7px 2px; } .tab.on { background: linear-gradient(135deg,var(--teal),var(--c2)); color: #06121a; }
  .card { background: #ffffff08; } .mode.on, .ms.on { box-shadow: inset 0 0 14px var(--acc22); }
  .mode, .ms, .chip, .wide { transition: transform .12s, border-color .12s; } .mode:active, .ms:active, .chip:active, .wide:active { transform: scale(.96); }
  .eqrow { display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: center; } .eqrow .wide { margin: 0; display: flex; justify-content: space-between; font-weight: 600; border-color: var(--acc55); }
  .trk { grid-template-columns: 1fr auto 44px; } .trk .val { text-align: right; }
  .trk .ts { width: 28px; height: 28px; padding: 0; text-align: center; border: 1px solid var(--line2); border-radius: 8px; color: var(--mute); font-size: 11px; } .trk .ts.on { background: var(--teal); color: #06121a; border-color: var(--teal); }
  #mx6 .chips { margin: 4px 0 6px; }
  .panel.mini main > :not(.power):not(.viz):not(.eqrow) { display: none !important; }
  .eqp { position: fixed; z-index: 2147483002; left: 50%; bottom: 20px; transform: translateX(-50%); width: min(96vw,900px); display: none; overflow: hidden; box-shadow: 0 16px 50px rgba(0,0,0,.55); } .eqp.show { display: block; }
  .eqb { padding: 10px 12px; } .eqh { display: flex; align-items: center; gap: 8px; }
  .eqg { display: grid; grid-template-columns: 180px minmax(0,1fr); gap: 12px; margin: 10px 0 6px; } .eqp.off .eqg { opacity: .55; }
  #eqC { width: 100%; height: 300px; background: #05080f; border-radius: 14px; touch-action: none; cursor: crosshair; display: block; }
  .eqs { display: grid; grid-template-columns: 1fr auto; font-size: 12px; } .eqs input { grid-column: 1 / -1; }
  .eqf { display: flex; justify-content: space-between; align-items: center; gap: 8px; } .chip.held { border-color: var(--amber); color: var(--amber); }
  @media (max-width: 680px) { .eqg { grid-template-columns: minmax(0,1fr); } #eqC { height: 200px; order: -1; } #eqL { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; } .eqp { max-height: 86vh; overflow-y: auto; } }
  @media (prefers-reduced-motion: reduce) { .fx .power.on .power-ico { animation: none; } }
  /* แสดงสด */
  .lvt { display: grid; grid-template-columns: repeat(4,1fr); gap: 4px; margin-bottom: 8px; padding: 4px; background: #ffffff08; border-radius: 12px; }
  .lvg { display: grid; grid-template-columns: repeat(auto-fill,minmax(132px,1fr)); gap: 6px; margin: 8px 0; height: 232px; overflow-y: auto; align-content: start; -webkit-overflow-scrolling: touch; }
  .lm { display: flex; align-items: center; gap: 7px; text-align: left; padding: 8px; min-height: 44px; border-radius: 12px; border: 1px solid var(--line); background: linear-gradient(135deg,#ffffff0d,#ffffff04); font-size: 12px; line-height: 1.25; transition: transform .12s; }
  .lm i { font-style: normal; font-size: 20px; } .lm:active { transform: scale(.96); } .lm.on { border-color: var(--teal); background: linear-gradient(135deg,var(--accDeep),var(--accDeep2)); box-shadow: 0 0 14px var(--acc22); }
  .lvf { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; } .lvf b { color: var(--teal); flex: 1; min-width: 130px; }
  .lv2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0 16px; margin-top: 6px; }
  #lvC { width: 100%; height: 280px; background: #05080f; border-radius: 14px; touch-action: none; display: block; cursor: grab; margin-bottom: 8px; }
  .pads { display: grid; grid-template-columns: repeat(8,1fr); gap: 6px; margin: 8px 0; touch-action: none; }
  .pad { position: relative; height: 78px; border-radius: 14px; border: 1px solid hsl(var(--h) 70% 55% / .5); background: linear-gradient(160deg,hsl(var(--h) 60% 30% / .55),#0a101c); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font-size: 11px; user-select: none; -webkit-user-select: none; touch-action: none; padding: 2px; }
  .pad i { font-style: normal; font-size: 22px; } .pad small { position: absolute; right: 6px; top: 4px; color: var(--mute); font-size: 9.5px; } .pad.hit { transform: scale(.93); background: hsl(var(--h) 85% 55%); box-shadow: 0 0 22px hsl(var(--h) 85% 55% / .7); }
  @media (max-width: 680px) { .pads { grid-template-columns: repeat(4,1fr); } .pad { height: 62px; } .lv2 { grid-template-columns: minmax(0,1fr); } }
  .news { display: block; bottom: auto; left: 50%; top: 70px; transform: translateX(-50%); max-width: 92vw; border-color: var(--teal); font-size: 14px; padding: 11px 18px; }
  [hidden] { display: none !important; }
  `
  const HTML = `
  <div class="wrap">
    <button class="launch" id="launch" title="เปิดแผงตัดเสียงร้อง"><img id="lico" alt="">ตัดเสียงร้อง</button>
    <div class="panel" id="panel">
      <div class="halo" id="halo"></div>
      <header class="top" id="drag">
        <div class="brand"><span>🎤</span><b>ตัดเสียงร้อง</b><small>Vocal Cut</small><span class="vchip" id="hVer"></span></div>
        <div><button class="icon" id="mini" title="ย่อ / ขยาย">–</button><button class="icon" id="close" title="ซ่อนแผง (เสียงยังตัดต่อ)">✕</button></div>
      </header>
      <main>
        <button class="power" id="power"><span class="power-ico">⏻</span>
          <span class="power-txt"><b id="pT">เปิดตัดเสียงร้อง</b><small id="pS">ตัดเสียงร้องของคลิปนี้</small></span></button>
        <canvas class="viz" id="viz" title="แตะเพื่อเปลี่ยนแบบแสง"></canvas>
        <div class="notice err" id="err" hidden></div>
        <div class="mapb" id="mapBox" hidden>
          <canvas id="map" title="ทั้งเพลง: สีเข้ม = แยกเสร็จแล้ว · สีจาง = โหลดเสียงมาแล้ว · แตะเพื่อเลื่อนเพลง"></canvas>
          <div class="stats"><div><b id="s1">–</b><small>ล่วงหน้า</small></div><div><b id="s2">–</b><small>แยกแล้ว</small></div><div><b id="s3">–</b><small>ต่อรอบ</small></div></div>
        </div>
        <div class="eqrow"><button class="wide" id="eqBtn"><span>🎛 EQ 31 ย่าน · บูสเสียง</span><span class="val" id="eqN">ปิด</span></button><label class="sw"><input type="checkbox" id="eqOn2"><span></span></label></div>
        <div class="eqrow"><button class="wide" id="lvBtn"><span>🎪 แสดงสด · 100 แบบ</span><span class="val" id="lvN">ปิด</span></button><label class="sw"><input type="checkbox" id="lvOn2"><span></span></label></div>
        <div class="tabs"><button class="tab" data-tab="cut">🎚 ตัดเสียง</button><button class="tab" data-tab="tune">🔧 ปรับแต่ง</button><button class="tab" data-tab="look">🎨 แสงสี</button></div>
        <section id="tCut" class="card">
          <div class="modes">
            <button class="mode" data-lv="0"><b>0%</b><small>ตัดเต็มที่</small></button>
            <button class="mode" data-lv="25"><b>25%</b><small>เหลือเบาๆ</small></button>
            <button class="mode" data-lv="100"><b>100%</b><small>ไม่ตัด</small></button>
            <button class="mbtn" id="m" title="สลับ 0% → 25% → 100% (Alt+V)">M</button>
          </div>
          <div class="opt first" style="margin-top:6px"><label>เสียงร้องที่เหลือ</label><span class="val" id="vL">0%</span>
            <input class="full" type="range" id="rL" min="0" max="100" step="1"></div>
          <div class="rng" id="sixBox" hidden>
            <div class="opt first"><label>🎚 แยก 6 แทรค (ทดลอง)</label><label class="sw"><input type="checkbox" id="c6"><span></span></label>
              <div class="hint full">ครั้งแรกโหลดเพิ่ม 39 MB กินแบตมากขึ้น · แตะชื่อแทรคเพื่อปิด/เปิด</div></div>
            <div id="mx6" hidden><div class="chips"><button class="chip" data-mix="001111">🎵 ดนตรีล้วน</button><button class="chip" data-mix="111111">💿 เพลงเต็ม</button><button class="chip" data-mix="110000">🎤 ร้องล้วน</button><button class="chip" data-mix="110111">🥁 ซ้อมกลอง</button><button class="chip" data-mix="111011">🎸 ซ้อมเบส</button><button class="chip" data-mix="001100">🔥 กลอง+เบส</button></div></div>
          </div>
          <div class="msel">
            <button class="ms ai" data-m="ai"><b>${api ? '🤖 AI (แยกจริง)' : '🤖 AI ตัวเบา (ละเอียด)'}</b><small>${api ? 'ใช้การ์ดจอในคอม ดนตรีครบ' : 'แยกเสียงร้องจริงในเครื่องนี้ ไม่ใช้การ์ดจอ'}</small></button>
            <button class="ms" data-m="t300"><b>⚡ T300</b><small>เบาเครื่อง ไม่ใช้ AI</small></button>
            <button class="ms" data-m="fine"><b>✨ ละเอียด</b><small>ตัดเบา เก็บดนตรีกลาง</small></button>
          </div>
          <div class="hint" id="aiSt" hidden></div>
          <div class="rng" id="aiBox" hidden>
            <div class="rng-h"><b>🔬 ความละเอียด AI</b></div>
            <div class="chips"><button class="chip" data-q="smart">🧠 ฉลาด (เบา)</button><button class="chip" data-q="clean">🧹 เกลี้ยงสุด</button><button class="chip" data-q="fine">แบบ 2.4</button><button class="chip" data-q="fast">แบบ 2.3</button></div>
            <div class="hint" id="qH" style="margin-top:4px"></div>
            <div class="opt" style="margin-top:8px"><label>⏩ อ่านล่วงหน้าทั้งเพลง</label><label class="sw"><input type="checkbox" id="cA"><span></span></label>
              <div class="hint full">ตอนเริ่มเพลง ภาพจะกระโดดครู่เดียวเพื่อโหลดเสียงล่วงหน้า (คลิปยาวเกิน 15 นาที อ่านไปข้างหน้า 5 นาที)</div></div>
            <div class="rng-h" style="margin-top:8px"><b>🔋 การใช้พลังงาน</b></div>
            <div class="chips"><button class="chip" data-pw="fast">⚡ เร็วสุด</button><button class="chip" data-pw="auto">⚖️ สมดุล</button><button class="chip" data-pw="eco">🔋 ประหยัดแบต</button></div>
            <div class="hint" id="pwH" style="margin-top:4px"></div>
            <div class="opt" style="margin-top:8px"><label>💾 จำเพลงที่แยกแล้ว</label><label class="sw"><input type="checkbox" id="cC"><span></span></label>
              <div class="hint full">เปิดเพลงเดิมซ้ำ พร้อมเร็วขึ้นและไม่ต้องแยกใหม่ · เก็บ 6 เพลงล่าสุดในเครื่องนี้ (~40 MB ต่อเพลง) <button class="chip" id="cClr">🗑 ล้างที่จำไว้</button></div></div>
          </div>
          <div class="rng" id="rngBox">
            <div class="rng-h"><b>🎛 ย่านความถี่ที่ตัด</b><span class="val" id="vRng">200–8000 Hz</span></div>
            <div class="chips">
              <button class="chip" data-r="250,5000">แคบ</button><button class="chip" data-r="150,9000">ปกติ</button>
              <button class="chip" data-r="150,12000">กว้าง</button><button class="chip" data-r="80,16000">กว้างสุด</button>
            </div>
            <div class="rng-h" style="margin-top:6px" id="resH"><b>🔬 ความละเอียด</b></div>
            <div class="chips" id="resC">
              <button class="chip" data-res="normal">ปกติ</button><button class="chip" data-res="high">สูง (หน่วง +46 ms)</button>
            </div>
            <div class="hint" id="rngHint"></div>
          </div>
          <button class="wide" id="ab" title="กดค้างเพื่อฟังเสียงเดิม">👂 กดค้างเพื่อฟังเสียงเดิมเทียบ</button>
        </section>
        <section id="tTune" class="card" hidden>
          <div class="opt first"><label>เก็บเบสไว้</label><label class="sw"><input type="checkbox" id="cB"><span></span></label>
            <div class="hint full">ไม่ตัดย่านเสียงต่ำ เบส/กระเดื่องจึงไม่หาย</div></div>
          <div class="opt"><label>เก็บเบสต่ำกว่า</label><span class="val" id="vC">150 Hz</span>
            <input class="full" type="range" id="rC" min="40" max="300" step="10"></div>
          <div class="opt"><label>เก็บเสียงแหลม (ดนตรีใส)</label><label class="sw"><input type="checkbox" id="cT"><span></span></label>
            <div class="hint full">ไม่ตัดฉาบ/ไฮแฮท/ประกายเสียงย่านสูง ดนตรีชัดขึ้น เสียงร้องหลุดมานิดหน่อย</div></div>
          <div class="opt"><label>เก็บแหลมสูงกว่า</label><span class="val" id="vT">9 kHz</span>
            <input class="full" type="range" id="rT" min="4000" max="18000" step="500"></div>
          <div class="opt"><label>ชดเชยความดัง</label><span class="val" id="vG">+3 dB</span>
            <input class="full" type="range" id="rG" min="-6" max="9" step="0.5"></div>
          <div class="opt" id="oStr"><label>ความแรงการแยก (ละเอียด)</label><span class="val" id="vS">80%</span>
            <input class="full" type="range" id="rS" min="0" max="100" step="5">
            <div class="hint full">มาก = ดึงเสียงร้องออกได้มากขึ้น แต่ดนตรีที่อยู่ตรงกลางจะบางลงด้วย</div></div>
          <div class="opt" id="oMono"><label>ออกเป็นโมโน (แบบ T300)</label><label class="sw"><input type="checkbox" id="cM"><span></span></label>
            <div class="hint full">ปิด = ยังกว้างแบบสเตอริโอ · เปิด = ซ้ายขวาเหมือนกัน</div></div>
        </section>
        <section id="tLook" class="card" hidden>
          <div class="rng-h"><b>🎨 ธีมสี</b></div><div class="chips"><button class="chip" data-th="teal">มรกต</button><button class="chip" data-th="rose">แดงนีออน</button><button class="chip" data-th="pink">ชมพู</button><button class="chip" data-th="violet">ม่วง</button><button class="chip" data-th="gold">ทอง</button><button class="chip" data-th="lime">เขียว</button><button class="chip" data-th="rainbow">🌈 รุ้ง</button></div>
          <div class="rng-h" style="margin-top:10px"><b>🌊 แบบแสงตามเพลง</b></div><div class="chips"><button class="chip" data-vz="bars">แท่ง</button><button class="chip" data-vz="wave">คลื่น</button><button class="chip" data-vz="ring">วงแสง</button></div>
          <div class="rng-h" style="margin-top:10px"><b>✨ ความแรงของแสง</b></div><div class="chips"><button class="chip" data-fx="full">เต็ม</button><button class="chip" data-fx="lite">ประหยัด</button><button class="chip" data-fx="off">ปิด</button></div>
          <div class="hint" id="fxH" style="margin-top:6px"></div>
        </section>
        <div class="rng" id="verBox" hidden style="margin:0">
          <div class="rng-h"><b>↩ รุ่นที่ใช้</b><span class="val" id="vVer"></span></div>
          <div class="chips" id="verC"></div>
          <div class="hint" style="margin-top:4px">แตะเพื่อย้อนกลับรุ่นเก่า (หน้าจะรีเฟรช) กลับมารุ่นล่าสุดได้ทุกเมื่อ</div>
        </div>
        <button class="wide" id="best" title="T300 · เก็บเบส 150 Hz · เก็บแหลม 9 kHz · ดัง 0 dB">🎯 ใช้ค่าที่จูนแล้ว</button>
        <div class="st"><span id="sV">–</span><span id="sLat"></span></div>
        <div class="hint">ตัดได้เฉพาะเสียงที่อยู่ “ตรงกลาง” — เสียงก้อง/ประสานกว้างๆ จะเหลืออยู่บ้าง · ถ้าเปิด “แยกเสียง (Stem Studio)” ในคลิปเดียวกัน ให้ใช้ทีละตัว</div>
      </main>
    </div>
    <div class="eqp" id="lvp">
      <header class="top" id="lvD"><div class="brand"><span>🎪</span><b>แสดงสด</b><small>100 แบบ · จัดวง · กลอง · เพื่อนร่วมวง</small></div>
        <div class="eqh"><label class="sw"><input type="checkbox" id="lvOn"><span></span></label><button class="icon" id="lvClose">✕</button></div></header>
      <div class="eqb"><div class="lvt"><button class="tab" data-lt="mode">✨ 100 แบบ</button><button class="tab" data-lt="stage">🎭 จัดวง</button><button class="tab" data-lt="pad">🥁 ตีกลอง</button><button class="tab" data-lt="band">👥 เพื่อนร่วมวง</button></div>
        <div id="lt_mode"><div class="chips" id="lvCat"></div><div class="lvg" id="lvGrid"></div><div class="hint" id="lvNo">ยังไม่มีแบบที่เก็บไว้ — เลือกแบบที่ชอบแล้วกด ☆</div>
          <div class="lvf"><b id="lvCur"></b><button class="chip" id="lvFav"></button><button class="chip" id="lvNext">⏭ แบบถัดไป</button><button class="chip" id="lvRnd">🎲 สุ่ม</button><button class="chip" id="lvAb">👂 กดค้างฟังเสียงเดิม</button></div><div class="lv2" id="lvS1"></div></div>
        <div id="lt_stage" hidden><canvas id="lvC"></canvas><div class="lvf"><span class="hint" style="flex:1">ลากนักดนตรีไปยืนตรงไหนก็ได้ ซ้าย-ขวา ใกล้-ไกล เสียงจะย้ายตาม</span><label class="sw"><input type="checkbox" id="lvSix"><span></span></label><span>แยกครบวง 6 คน</span><button class="chip" id="lvSeat0">↺ ที่เดิม</button></div></div>
        <div id="lt_pad" hidden><div class="chips" id="lvKit"></div><div class="pads" id="lvPads"></div><div id="lvS3"></div></div>
        <div id="lt_band" hidden><div class="lvf"><b id="lvBt"></b><label class="sw"><input type="checkbox" id="lvBandOn"><span></span></label></div><div class="chips" id="lvBands" style="margin:8px 0"></div>
          <div class="lvf"><button class="chip" data-mul="0.5">½ ช้าลง</button><button class="chip" data-mul="1">ปกติ</button><button class="chip" data-mul="2">×2 เร็วขึ้น</button><button class="chip" id="lvShift"></button><span style="flex:1"></span><span>ปรบมือตอนจบเพลง</span><label class="sw"><input type="checkbox" id="lvCheer"><span></span></label></div>
          <div id="lvS4"></div><div class="lvf" style="margin-top:6px"><span class="hint">เรียกคนดู:</span><button class="chip" data-fxs="applause">👏 ปรบมือ</button><button class="chip" data-fxs="cheer">🙌 เฮ!</button><button class="chip" data-fxs="hey">🗣 เฮ้</button><button class="chip" data-fxs="horn">📯 แตร</button></div></div>
      </div>
    </div>
    <div class="eqp" id="eqp">
      <header class="top" id="eqD"><div class="brand"><span>🎛</span><b>EQ 31 ย่าน</b><small>บูสเสียง · ปรับละเอียด</small></div>
        <div class="eqh"><label class="sw"><input type="checkbox" id="eqOn"><span></span></label><button class="icon" id="eqClose">✕</button></div></header>
      <div class="eqb"><div class="chips" id="eqP"></div>
        <div class="eqg"><div id="eqL"></div><canvas id="eqC"></canvas></div>
        <div class="eqf"><span class="hint" id="eqM"></span><span><button class="chip" id="eqSave"></button> <button class="chip" id="eqReset">↺ เริ่มใหม่</button></span></div></div>
    </div>
  </div>`
  const host = document.createElement('div')
  host.id = 'vocal-cut-host'
  const root = host.attachShadow({ mode: 'open' })
  // YouTube บังคับ Trusted Types (Safari/iPad รุ่นใหม่ก็ด้วย) → ใส่ HTML ของแผงผ่านนโยบายของเราเอง
  let tt = null
  try { if (window.trustedTypes && trustedTypes.createPolicy) tt = trustedTypes.createPolicy('vocal-cut-ui', { createHTML: (x) => x }) } catch { /* มีชื่อนี้แล้ว */ }
  const html = `<style>${CSS}</style>${HTML}`
  root.innerHTML = tt ? tt.createHTML(html) : html
  document.documentElement.appendChild(host)
  const $ = (id) => root.getElementById(id)
  if (api) $('lico').src = api.runtime.getURL('icons/32.png'); else { $('lico').hidden = true; $('launch').append(' ' + (window.__vcVer || '')) } // iPad: โชว์รุ่นบนปุ่ม
  $('hVer').textContent = 'v' + (api ? api.runtime.getManifest().version : window.__vcVer || '?') // รุ่นบนหัวแผง
  let shown = false
  if (!P.eq) P.eq = EQ0()
  if (!P.live) P.live = LV0()

  function paintRange(r) { r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min) * 100) + '%') }
  function render() {
    const lv = Math.round(P.level * 100)
    $('rL').value = lv; $('vL').textContent = lv + '%'
    root.querySelectorAll('.mode').forEach((m) => m.classList.toggle('on', +m.dataset.lv === lv))
    $('cB').checked = P.bass_keep; $('rC').value = P.cutoff; $('rC').disabled = !P.bass_keep; $('vC').textContent = P.cutoff + ' Hz'
    $('rG').value = P.gain_db; $('vG').textContent = (P.gain_db > 0 ? '+' : '') + P.gain_db + ' dB'
    $('cM').checked = P.mono
    root.querySelectorAll('.ms').forEach((m) => m.classList.toggle('on', m.dataset.m === P.mode))
    $('rS').value = Math.round(P.strength * 100); $('vS').textContent = Math.round(P.strength * 100) + '%'
    $('oStr').hidden = P.mode !== 'fine'; $('oMono').hidden = P.mode === 'fine'
    const lo = P.bass_keep ? P.cutoff : 40, hi = P.treble_keep ? P.treble : 20000
    $('vRng').textContent = `${lo}–${hi} Hz`
    root.querySelectorAll('[data-r]').forEach((b) => { const [a, z] = b.dataset.r.split(',').map(Number); b.classList.toggle('on', P.bass_keep && P.treble_keep && a === P.cutoff && z === P.treble) })
    root.querySelectorAll('[data-res]').forEach((b) => b.classList.toggle('on', b.dataset.res === (P.res || 'normal')))
    $('resH').hidden = $('resC').hidden = P.mode !== 'fine'
    $('rngBox').hidden = P.mode === 'ai'
    $('aiBox').hidden = !!api || P.mode !== 'ai'; $('cA').checked = P.ahead !== false
    root.querySelectorAll('[data-q]').forEach((b) => b.classList.toggle('on', b.dataset.q === P.aiq))
    $('qH').textContent = { smart: 'งาน AI ครึ่งเดียว เก็บเศษเสียงร้องให้ด้วย — แนะนำ', clean: 'ตัดเสียงร้องหมดจดที่สุด แต่ดนตรีบางลงนิดตรงที่ร้อง กินเครื่องกว่า', fine: 'ละเอียดแบบรุ่น 2.4', fast: 'แบบรุ่น 2.3' }[P.aiq] || ''
    $('c6').checked = !!P.six; $('mx6').hidden = !P.six
    SIX.forEach((_, i) => { const r = $('x' + i), p = Math.round(P.mx[i] * 100); r.value = p; paintRange(r); $('y' + i).textContent = p ? p + '%' : 'ปิด'; $('n' + i).style.opacity = p ? 1 : 0.45 })
    $('aiSt').hidden = api ? P.mode !== 'ai' : !P.on // iPad: บอกว่าตัดจากเสียงที่ดักมาได้หรือยัง
    root.querySelectorAll('[data-r="80,16000"],[data-r="150,12000"]').forEach((b) => b.hidden = P.mode === 't300')
    $('rngHint').textContent = { '250,5000': 'ดนตรีใกล้ต้นฉบับสุด แต่เสียงร้องเหลือมากขึ้น', '150,9000': 'สมดุล (ค่าที่จูนแล้ว: ตัดเสียงร้องลึก เก็บเบสกับฉาบไว้)', '150,12000': 'ตัดเสียงร้องได้มากขึ้น ดนตรีบางลง', '80,16000': 'ตัดมากสุด แต่ดนตรีหายมาก (เบส/ฉาบโดนด้วย)' }[`${P.cutoff},${P.treble}`] || 'ปรับเองในแท็บปรับแต่ง'
    $('cT').checked = P.treble_keep; $('rT').value = P.treble; $('rT').disabled = !P.treble_keep; $('vT').textContent = (P.treble / 1000) + ' kHz'
    ;['rL', 'rC', 'rG', 'rT', 'rS'].forEach((i) => paintRange($(i)))
    root.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === P.tab))
    $('tCut').hidden = P.tab !== 'cut'; $('tTune').hidden = P.tab !== 'tune'
    $('power').classList.toggle('on', P.on)
    $('pT').textContent = P.on ? `กำลังตัดเสียงร้อง (เหลือ ${lv}%)` : 'เปิดตัดเสียงร้อง'
    $('pS').textContent = P.on ? 'กดอีกครั้งเพื่อกลับเป็นเสียงเดิม' : 'ตัดเสียงร้องของคลิปนี้'
    $('launch').classList.toggle('on', P.on)
    paintStatus(); renderLook()
  }
  function paintStatus() {
    if ((P.mode === 'ai' || !api) && $('aiSt')) { $('aiSt').textContent = aiStatus(); if (!api) $('aiSt').hidden = !P.on }
    $('err').hidden = !A.err; $('err').textContent = A.err
    const v = findVideo()
    $('sV').textContent = !A.ctx ? 'ยังไม่ได้ต่อเสียง' : A.srcs.has(v) ? '🟢 ต่อเสียงคลิปแล้ว' : '⚪ ไม่พบวิดีโอ'
    const l = A.latency(); $('sLat').textContent = l != null ? `หน่วงเพิ่ม ≈ ${l} ms` : ''
  }
  function change(save = true) { A.apply(); if (typeof aiGains === 'function') aiGains(); eqApply(); lvApply(); render(); if (save) store.save() }
  function setLevel(v) { P.level = Math.max(0, Math.min(1, v)); P.mx[0] = P.mx[1] = P.level; change() }
  function cycle() { const lv = Math.round(P.level * 100); setLevel(lv === 0 ? 0.25 : lv === 25 ? 1 : 0) }

  if (!Array.isArray(P.mx) || P.mx.length !== 6) P.mx = [P.level, P.level, 1, 1, 1, 1]
  SIX.forEach((name, i) => {
    const d = document.createElement('div'), b = document.createElement('button'), v = document.createElement('span'), r = document.createElement('input')
    d.className = 'trk'; b.id = 'n' + i; b.textContent = name; v.className = 'val'; v.id = 'y' + i; r.type = 'range'; r.id = 'x' + i; r.min = 0; r.max = 100; r.step = 5
    const set = (x) => { P.mx[i] = x; if (i === 0) P.level = x; change() }
    b.onclick = () => set(P.mx[i] ? 0 : 1); r.oninput = () => set(r.value / 100)
    d.append(b, v, r); $('mx6').appendChild(d)
  })
  $('c6').onchange = (e) => { P.six = e.target.checked; LA.slow6 = false; if (P.six) P.mx[0] = P.level; change() }

  let busy = false
  $('power').onclick = async () => {
    if (busy) return
    busy = true
    P.on = !P.on
    render()
    try { if (P.on) await A.start() } finally { busy = false }
    change()
  }
  root.querySelectorAll('.mode').forEach((m) => m.onclick = () => setLevel(m.dataset.lv / 100))
  $('m').onclick = cycle
  $('rL').oninput = (e) => setLevel(e.target.value / 100)
  $('cB').onchange = (e) => { P.bass_keep = e.target.checked; change() }
  $('rC').oninput = (e) => { P.cutoff = +e.target.value; change() }
  $('rG').oninput = (e) => { P.gain_db = +e.target.value; change() }
  $('cM').onchange = (e) => { P.mono = e.target.checked; change() }
  $('cT').onchange = (e) => { P.treble_keep = e.target.checked; change() }
  root.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => { const [a, z] = b.dataset.r.split(',').map(Number); Object.assign(P, { bass_keep: true, treble_keep: true, cutoff: a, treble: z }); change() })
  root.querySelectorAll('[data-res]').forEach((b) => b.onclick = () => { P.res = b.dataset.res; change() })
  $('best').onclick = () => { Object.assign(P, { mode: 'ai', bass_keep: true, cutoff: 150, treble_keep: true, treble: 9000, strength: 1, gain_db: 0, mono: false, res: 'normal' }); change() }
  root.querySelectorAll('[data-q]').forEach((b) => b.onclick = () => { P.aiq = b.dataset.q; LA.slow = false; LA.restTill = 0; for (const x of AIX.ai.values()) x.q = 0; change() })
  $('cA').onchange = (e) => { P.ahead = e.target.checked; if (P.ahead) { AIX.prepV = null; AIX.prepTry = 0; AIX.prepNext = 0 } change() }
  if (!api) { // ย้อนรุ่นได้: จำรุ่นที่เลือกไว้ แล้วตัวโหลดจะเอารุ่นนั้นมาใช้ตอนเปิดหน้า
    $('verBox').hidden = false; $('vVer').textContent = window.__vcVer || ''
    for (const v of [''].concat(window.__vcOld || [])) {
      const b = document.createElement('button')
      b.className = 'chip' + (v ? '' : ' on'); b.textContent = v || 'ล่าสุด'; b.dataset.ver = v
      b.onclick = () => { if (!v) return; P.tab = 'cut'; store.save(); try { localStorage.vcPin = v } catch { return } location.reload() }
      $('verC').appendChild(b)
    }
  }
  $('rS').oninput = (e) => { P.strength = e.target.value / 100; change() }
  root.querySelectorAll('.ms').forEach((m) => m.onclick = () => { P.mode = m.dataset.m; change() })
  $('rT').oninput = (e) => { P.treble = +e.target.value; change() }
  root.querySelectorAll('.tab').forEach((t) => t.onclick = () => { P.tab = t.dataset.tab; change() })
  const ab = $('ab')
  const abSet = (on) => { if (bypass === on) return; bypass = on; ab.classList.toggle('held', on); A.apply(); aiGains(); eqApply(); lvApply() }
  ab.onpointerdown = () => abSet(true)
  ;['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => ab.addEventListener(ev, () => abSet(false)))
  $('close').onclick = () => show(false)
  $('launch').onclick = () => show(true)
  // กันปุ่มลัดของ YouTube ทำงานตอนพิมพ์/กดในแผง
  ;['keydown', 'keyup', 'keypress'].forEach((ev) => host.addEventListener(ev, (e) => e.stopPropagation()))
  document.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && e.code === 'KeyV') {
      e.preventDefault(); e.stopPropagation()
      if (!shown) show(true); else cycle()
    }
  }, true)

  // ลากแผงได้
  let drag = null
  $('drag').addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return
    const r = $('panel').getBoundingClientRect()
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }
    $('drag').setPointerCapture(e.pointerId)
  })
  $('drag').addEventListener('pointermove', (e) => {
    if (!drag) return
    const p = $('panel')
    const x = Math.max(0, Math.min(innerWidth - 80, e.clientX - drag.dx)), y = Math.max(0, Math.min(innerHeight - 40, e.clientY - drag.dy))
    Object.assign(p.style, { left: x + 'px', top: y + 'px', right: 'auto' })
  })
  $('drag').addEventListener('pointerup', () => { drag = null })

  function show(on) { shown = on; P.open = on; $('panel').classList.toggle('show', on); place(); render(); store.save() }
  function place() {
    const onWatch = !!findVideo() && (/\/watch|\/shorts\//.test(location.pathname) || location.hostname === 'music.youtube.com')
    if (!host.isConnected) document.documentElement.appendChild(host) // หน้าเว็บลบแผงทิ้ง → ใส่กลับ
    $('launch').style.display = !shown && (onWatch || !api) && !document.fullscreenElement ? 'block' : 'none'
  }
  if (api) api.runtime.onMessage.addListener((m) => { if (m && m.type === 'vc-toggle-panel') show(!shown) })


  // ---------- ลูกเล่นหน้าตา (ไม่ยุ่งกับเสียง): ธีมสี · แสงตามเพลง · แถบทั้งเพลง · หน้าต่าง EQ ----------
  const THEMES = { teal: ['#2dd4bf', '#38bdf8'], rose: ['#fb3b6b', '#fb923c'], pink: ['#f472b6', '#c084fc'], violet: ['#a78bfa', '#60a5fa'], gold: ['#fbbf24', '#fb7185'], lime: ['#a3e635', '#2dd4bf'] }
  let hue = 170, col = THEMES.teal, eqOpen = false, eqArm = false, lvOpen = false
  const hex = (h) => { const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (0.64 - 0.32 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0') }; return '#' + f(0) + f(8) + f(4) }
  function paintTheme() {
    const w = root.querySelector('.wrap')
    col = P.theme === 'rainbow' ? [hex(hue), hex((hue + 70) % 360)] : THEMES[P.theme] || THEMES.teal
    for (const [k, v] of [['--teal', col[0]], ['--c2', col[1]], ['--acc55', col[0] + '55'], ['--acc22', col[0] + '22'], ['--acc14', col[0] + '14'], ['--accDeep', col[0] + '2e'], ['--accDeep2', col[1] + '1c']]) w.style.setProperty(k, v)
  }
  const fxLv = () => P.fx || 'full'
  const FXH = 'แผงปิด / เพลงหยุด = ไม่กินเครื่องเลย · เครื่องหน่วงจะลดแสงให้เอง'
  const solo = { i: -1, old: null }
  function renderLook() {
    paintTheme()
    $('panel').classList.toggle('mini', !!P.mini); $('mini').textContent = P.mini ? '▢' : '–'
    $('tLook').hidden = P.tab !== 'look'; $('sixBox').hidden = $('aiBox').hidden
    root.querySelector('.wrap').classList.toggle('fx', fxLv() === 'full')
    root.querySelectorAll('[data-th]').forEach((b) => b.classList.toggle('on', b.dataset.th === P.theme))
    root.querySelectorAll('[data-fx]').forEach((b) => b.classList.toggle('on', b.dataset.fx === fxLv()))
    root.querySelectorAll('[data-vz]').forEach((b) => b.classList.toggle('on', b.dataset.vz === (P.viz || 'bars')))
    $('viz').hidden = fxLv() === 'off'
    root.querySelectorAll('.ts').forEach((b, i) => b.classList.toggle('on', solo.i === i))
    renderEq(); renderLive(); paintMap(); kick()
    root.querySelectorAll('[data-pw]').forEach((b) => b.classList.toggle('on', b.dataset.pw === P.power)); $('cC').checked = P.cache !== false
    $('pwH').textContent = { fast: 'แยกทั้งเพลงรวดเดียว เครื่องอุ่นกว่า', auto: 'แยกเร็วช่วงแรก แล้วสลับพัก — แนะนำ', eco: 'แยกล่วงหน้าแค่ 2 นาทีแล้วพัก ข้ามเพลงบ่อยๆ ประหยัดที่สุด' }[P.power] || ''
  }
  // --- แถบทั้งเพลง + ช่องสถิติ ---
  function paintMap() {
    const v = A.el, ai = P.on && laOn() && v && AIX.dur > 0
    $('mapBox').hidden = !ai
    if (!ai) return
    const c = $('map'), W = (c.width = Math.max(50, c.clientWidth * 2)), H = (c.height = 24), x = c.getContext('2d'), n = Math.ceil(AIX.dur / AIX.B), w = W / AIX.dur
    x.fillStyle = '#ffffff12'; x.fillRect(0, 0, W, H)
    x.fillStyle = col[0] + '3c'; for (const p of AIX.pages.keys()) x.fillRect(p * w, 0, w + 1, H)
    let done = 0
    for (let k = 0; k < n; k++) { const b = AIX.ai.get(k); if (!b || !b.L) continue; done++; x.fillStyle = b.S && P.six ? col[1] : col[0]; x.fillRect(k * AIX.B * w, 0, AIX.B * w + 1, H) }
    x.fillStyle = '#fff'; x.fillRect(v.currentTime * w - 2, 0, 5, H)
    $('s1').textContent = Math.round(P.six ? laAhead6() : laAhead()) + ' วิ'; $('s2').textContent = Math.round(done / n * 100) + '%'
    $('s3').textContent = (((P.six && LA.ms6) || LA.ms || 0) / 1000).toFixed(1) + ' วิ'
  }
  $('map').onclick = (e) => { const r = $('map').getBoundingClientRect(); if (A.el && AIX.dur) A.el.currentTime = (e.clientX - r.left) / r.width * AIX.dur }
  // --- แสงตามเพลง: ~30 ภาพ/วิ เฉพาะตอนแผงเปิดและเพลงเล่น · เครื่องหน่วงเมื่อไหร่ลดแล้วปิดเอง ---
  const V = { raf: 0, last: 0, cost: 0, gap: 33, step: 30, bad: 0, bins: null, pk: new Float32Array(64), n: 0 }
  window.__vcFx = V
  const fxRun = () => (shown || eqOpen || lvOpen) && fxLv() !== 'off' && !document.hidden && A.nodes && A.el && !A.el.paused
  function kick() { if (!V.raf && fxRun()) { V.last = 0; V.raf = requestAnimationFrame(frame) } }
  function fit(c) { const d = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d); if (c.width !== w || c.height !== h) { c.width = w; c.height = h } return [w, h] }
  function frame(now) {
    V.raf = 0
    if (!fxRun()) { $('halo').style.opacity = 0.25; return }
    V.raf = requestAnimationFrame(frame)
    const dt = now - V.last
    if (dt < V.step) return
    const t0 = performance.now()
    if (V.last) V.gap = V.gap * 0.95 + Math.min(500, dt) * 0.05
    V.last = now; V.n++
    const an = A.nodes.anFx, b = V.bins || (V.bins = new Uint8Array(an.frequencyBinCount)); an.getByteFrequencyData(b)
    const hz = A.ctx.sampleRate / an.fftSize
    const band = (lo, hi) => { let m = 0; for (let i = Math.max(1, Math.floor(lo / hz)), e = Math.max(i + 1, Math.ceil(hi / hz)); i < e && i < b.length; i++) if (b[i] > m) m = b[i]; return m / 255 }
    if (shown) { $('halo').style.opacity = (0.2 + 0.8 * Math.pow(band(40, 130), 3)).toFixed(2); drawViz(an, band) }
    if (eqOpen) drawEq(band)
    if (lvOpen && lvTab === 'stage') drawStage(band)
    V.cost = V.cost * 0.95 + (performance.now() - t0) * 0.05
    V.bad = V.cost > 5 || V.gap > V.step * 2.5 ? V.bad + 1 : 0
    if (V.bad > 90) { V.bad = 0; V.gap = 33; if (V.step < 60) V.step = 66; else { P.fx = 'off'; $('fxH').textContent = 'เครื่องเริ่มหน่วง ระบบเลยปิดแสงให้เอง — กดเปิดใหม่ได้'; render() } }
  }
  function drawViz(an, band) {
    const c = $('viz'), [W, H] = fit(c), x = c.getContext('2d'); x.clearRect(0, 0, W, H)
    const g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, col[0]); g.addColorStop(1, col[1]); x.fillStyle = x.strokeStyle = g; x.lineWidth = 3
    if (P.viz === 'wave') {
      const d = V.wave || (V.wave = new Uint8Array(1024)); an.getByteTimeDomainData(d); x.beginPath()
      for (let i = 0; i < 128; i++) { const y = H / 2 + (d[i * 6] - 128) / 128 * H * 0.48; if (i) x.lineTo(i / 127 * W, y); else x.moveTo(0, y) }
      x.stroke(); return
    }
    const ring = P.viz === 'ring', n = ring ? 48 : 36
    if (ring) x.beginPath()
    for (let i = 0; i < n; i++) {
      const v = Math.pow(band(40 * Math.pow(350, i / n), 40 * Math.pow(350, (i + 1) / n)), 1.8); V.pk[i] = Math.max(v, V.pk[i] - 0.03)
      if (ring) {
        const a = i / n * Math.PI * 2 - Math.PI / 2, r = H * 0.2, l = r + H * 0.28 * v + 2
        for (const cx of [W * 0.2, W / 2, W * 0.8]) { x.moveTo(cx + Math.cos(a) * r, H / 2 + Math.sin(a) * r); x.lineTo(cx + Math.cos(a) * l, H / 2 + Math.sin(a) * l) }
      } else { const w = W / n, h = Math.max(2, v * H * 0.95); x.fillRect(i * w + 1, H - h, w - 3, h); x.fillRect(i * w + 1, H - V.pk[i] * H * 0.95 - 4, w - 3, 2) }
    }
    if (ring) x.stroke()
  }
  $('viz').onclick = () => { const s = ['bars', 'wave', 'ring']; P.viz = s[(s.indexOf(P.viz || 'bars') + 1) % 3]; render(); store.save() }
  root.querySelectorAll('[data-th]').forEach((b) => b.onclick = () => { P.theme = b.dataset.th; render(); store.save() })
  root.querySelectorAll('[data-vz]').forEach((b) => b.onclick = () => { P.viz = b.dataset.vz; render(); store.save() })
  root.querySelectorAll('[data-fx]').forEach((b) => b.onclick = () => { P.fx = b.dataset.fx; V.bad = 0; V.step = P.fx === 'lite' ? 66 : 30; V.gap = V.step; $('fxH').textContent = FXH; render(); store.save() })
  $('fxH').textContent = FXH
  $('mini').onclick = () => { P.mini = !P.mini; render(); store.save() }
  setInterval(() => {
    if (!shown && !eqOpen && !lvOpen) return
    if (lvOpen) lvInfo()
    if (P.theme === 'rainbow' && fxLv() !== 'off') { hue = (hue + 9) % 360; paintTheme() }
    paintMap(); if (eqOpen) eqMeter(); kick()
  }, 1000)
  document.addEventListener('visibilitychange', kick)
  // --- มิกซ์ด่วน 6 แทรค + ฟังเดี่ยว ---
  const setMix = (m) => { P.mx = m.slice(); P.level = P.mx[0]; change() }
  root.querySelectorAll('[data-mix]').forEach((b) => b.onclick = () => { solo.i = -1; setMix(b.dataset.mix.split('').map(Number)) })
  root.querySelectorAll('.trk').forEach((d, i) => {
    const s = document.createElement('button'); s.className = 'ts'; s.textContent = 'S'; s.title = 'ฟังแทรคนี้เดี่ยวๆ'
    s.onclick = () => { if (solo.i === i) { solo.i = -1; setMix(solo.old) } else { if (solo.i < 0) solo.old = P.mx.slice(); solo.i = i; setMix(P.mx.map((_, j) => +(j === i))) } }
    d.style.setProperty('--teal', ['#f472b6', '#c084fc', '#fbbf24', '#34d399', '#60a5fa', '#fb923c'][i]); d.insertBefore(s, d.children[1])
  })
  // --- หน้าต่าง EQ 31 ย่าน ---
  const sg = (v) => (v > 0 ? '+' : '') + v + ' dB'
  const EQS = [['pre', '🚀 บูสความดัง', -12, 12, 0.5, sg], ['level', 'ดังสม่ำเสมอทุกเพลง', 0, 10, 1, (v) => v ? v + '/10' : 'ปิด'], ['bass', 'เบสบูส', 0, 12, 0.5, sg], ['clear', 'ความใส', 0, 10, 0.5, sg], ['wide', 'ความกว้างเสียง', 0, 200, 5, (v) => v + '%'], ['bal', 'ซ้าย – ขวา', -100, 100, 5, (v) => v ? (v < 0 ? 'ซ้าย ' : 'ขวา ') + Math.abs(v) + '%' : 'กลาง'], ['q', 'ความคมของย่าน', 0.8, 2, 0.1, (v) => v.toFixed(1) + 'x']]
  const copy = (o) => JSON.parse(JSON.stringify(o))
  function eqChange(save = true) { eqApply(); renderEq(); if (save) store.save() }
  async function eqPower(on) {
    P.eq.on = on
    if (on && !P.on) { P.on = true; setLevel(1); try { await A.start() } catch { /* ดูข้อความในแผง */ } change() } // เปิด EQ ล้วนๆ = เพลงเต็ม ไม่ตัดร้อง
    eqChange()
  }
  const eqTouch = () => { if (P.eq.on) eqChange(); else eqPower(true) }
  for (const [k, name, lo, hi, st, f] of EQS) {
    const d = document.createElement('div'), l = document.createElement('label'), v = document.createElement('span'), r = document.createElement('input')
    d.className = 'eqs'; l.textContent = name; v.className = 'val'; r.type = 'range'; Object.assign(r, { min: lo, max: hi, step: st })
    r.oninput = () => { P.eq[k] = +r.value; eqTouch() }
    l.ondblclick = () => { P.eq[k] = EQ0()[k]; eqChange() }
    d.append(l, v, r); $('eqL').appendChild(d); d.paint = () => { r.value = P.eq[k]; paintRange(r); v.textContent = f(P.eq[k]) }
  }
  for (const [k, [name, pts]] of Object.entries(EQ_SET)) {
    const b = document.createElement('button'); b.className = 'chip'; b.dataset.eq = k; b.textContent = name
    b.onclick = () => { P.eq.g = eqCurve(pts); P.eq.name = k; eqTouch() }
    $('eqP').appendChild(b)
  }
  for (let i = 0; i < 3; i++) {
    const b = document.createElement('button'); b.className = 'chip'; b.dataset.my = i
    b.onclick = () => {
      if (eqArm || !P.eq.my[i]) { const e = copy(P.eq); delete e.my; delete e.on; P.eq.my[i] = e; eqArm = false } else Object.assign(P.eq, copy(P.eq.my[i]))
      P.eq.name = 'my' + i; eqTouch()
    }
    $('eqP').appendChild(b)
  }
  $('eqSave').onclick = () => { eqArm = !eqArm; renderEq() }
  $('eqReset').onclick = () => { const { my, on } = P.eq; P.eq = { ...EQ0(), my, on }; eqChange() }
  for (const id of ['eqOn', 'eqOn2']) $(id).onchange = (e) => eqPower(e.target.checked)
  const eqShow = (on) => { eqOpen = on; if (on && lvOpen) lvShow(false); $('eqp').classList.toggle('show', on); renderEq(); kick() }
  $('eqBtn').onclick = () => eqShow(!eqOpen); $('eqClose').onclick = () => eqShow(false)
  function renderEq() {
    const E = P.eq
    $('eqOn').checked = $('eqOn2').checked = !!E.on
    $('eqN').textContent = !E.on ? 'ปิด' : EQ_SET[E.name] ? EQ_SET[E.name][0] : /^my/.test(E.name) ? '⭐ ของฉัน ' + (+E.name[2] + 1) : 'ปรับเอง'
    if (!eqOpen) return
    $('eqp').classList.toggle('off', !E.on)
    root.querySelectorAll('.eqs').forEach((d) => d.paint())
    root.querySelectorAll('[data-eq]').forEach((b) => b.classList.toggle('on', b.dataset.eq === E.name))
    root.querySelectorAll('[data-my]').forEach((b) => { const i = +b.dataset.my; b.textContent = (eqArm ? '💾 ช่อง ' : E.my[i] ? '⭐ ของฉัน ' : '＋ ว่าง ') + (i + 1); b.classList.toggle('on', E.name === 'my' + i) })
    $('eqSave').classList.toggle('held', eqArm); $('eqSave').textContent = eqArm ? 'เลือกช่องที่จะเก็บ…' : '💾 เก็บค่านี้'
    drawEq(null); eqMeter()
  }
  function eqMeter() { const r = EQ.on && A.nodes ? A.nodes.limR.reduction : 0; $('eqM').textContent = r < -6 ? `⚠ ดังมาก ระบบกันแตกกดอยู่ ${r.toFixed(0)} dB — ลดบูสลงเสียงจะใสกว่า` : 'ลากจุดขึ้น/ลง หรือลากยาวข้ามหลายย่าน · แตะจุดสองทีกลับเป็น 0' }
  const EX = (i, W) => W * (0.03 + 0.94 * i / 30), EY = (db, H) => H * (0.1 + 0.74 * (12 - db) / 24)
  function drawEq(band) {
    const c = $('eqC'), [W, H] = fit(c), x = c.getContext('2d'), d = W / Math.max(1, c.clientWidth), g = P.eq.g, sr = A.ctx ? A.ctx.sampleRate : 48000
    if (!W) return
    x.clearRect(0, 0, W, H); x.lineWidth = d; x.textAlign = 'center'
    if (band) { x.fillStyle = col[1] + '30'; for (let i = 0; i < 31; i++) { const v = Math.pow(band(EQF[i] * 0.89, EQF[i] * 1.12), 1.6) * H * 0.72; x.fillRect(EX(i, W) - W * 0.012, H * 0.84 - v, W * 0.024, v) } }
    for (const db of [-12, -6, 0, 6, 12]) { x.strokeStyle = db ? '#ffffff12' : '#ffffff38'; x.beginPath(); x.moveTo(W * 0.02, EY(db, H)); x.lineTo(W * 0.98, EY(db, H)); x.stroke() }
    const key = g.join() + '|' + P.eq.q + '|' + sr
    if (V.ek !== key) { // เส้นเสียงจริง คำนวณใหม่เฉพาะตอนค่าเปลี่ยน
      V.ek = key; V.ep = []; const sol = eqSolve(g, sr)
      for (let i = 0; i <= 120; i++) { const f = Math.min(20 * Math.pow(1000, i / 120), sr * 0.45); let y = 0; for (let j = 0; j < 31; j++) if (Math.abs(sol[j]) > 0.01) y += eqPeakDb(f, EQF[j], eqQ(EQF[j], sr), sol[j], sr); V.ep.push(y) }
    }
    x.beginPath(); V.ep.forEach((y, i) => { const X = EX(i / 4, W), Y = EY(Math.max(-14, Math.min(14, y)), H); if (i) x.lineTo(X, Y); else x.moveTo(X, Y) })
    x.strokeStyle = col[0]; x.lineWidth = 2.5 * d; x.stroke(); x.lineTo(EX(30, W), H * 0.84); x.lineTo(EX(0, W), H * 0.84)
    const gr = x.createLinearGradient(0, 0, 0, H * 0.84); gr.addColorStop(0, col[0] + '66'); gr.addColorStop(1, col[0] + '00'); x.fillStyle = gr; x.fill()
    const small = c.clientWidth < 620
    for (let i = 0; i < 31; i++) {
      const X = EX(i, W), Y = EY(g[i], H)
      x.fillStyle = col[0]; x.beginPath(); x.arc(X, Y, (small ? 5 : 7) * d, 0, 7); x.fill(); x.fillStyle = '#0b1220'; x.beginPath(); x.arc(X, Y, (small ? 2 : 3) * d, 0, 7); x.fill()
      x.fillStyle = '#e8eef9'; x.font = `600 ${(small ? 8 : 10) * d}px system-ui,sans-serif`; if (g[i] || !small) x.fillText((g[i] > 0 ? '+' : '') + g[i], X, Y - 12 * d)
      if (!small || i % 3 === 0) { x.fillStyle = '#8c9ab3'; x.fillText(EQF[i] >= 1000 ? +(EQF[i] / 1000).toFixed(1) + 'k' : Math.round(EQF[i]), X, H * 0.95) }
    }
  }
  let ed = null
  const eAt = (e) => { const r = $('eqC').getBoundingClientRect(); return [Math.max(0, Math.min(30, Math.round(((e.clientX - r.left) / r.width - 0.03) / 0.94 * 30))), Math.max(-12, Math.min(12, Math.round((12 - ((e.clientY - r.top) / r.height - 0.1) / 0.74 * 24) * 2) / 2))] }
  $('eqC').onpointerdown = (e) => {
    const [i, db] = eAt(e), now = Date.now(); P.eq.name = 'me'
    if (ed && ed.i === i && now - ed.t < 350) { P.eq.g[i] = 0; ed = { i: -1, t: 0, up: true }; eqChange(); return }
    ed = { i, t: now, up: false }; try { $('eqC').setPointerCapture(e.pointerId) } catch { /* ไม่เป็นไร */ }
    P.eq.g[i] = db; if (P.eq.on) eqChange(false); else eqPower(true)
  }
  $('eqC').onpointermove = (e) => { if (!ed || ed.up) return; const [i, db] = eAt(e); for (let j = Math.min(i, ed.i); j <= Math.max(i, ed.i); j++) P.eq.g[j] = db; ed.i = i; eqChange(false) }
  $('eqC').onpointerup = $('eqC').onpointercancel = () => { if (ed) { ed.up = true; store.save() } }
  let ew = null
  $('eqD').onpointerdown = (e) => { if (e.target.closest('button,label')) return; const r = $('eqp').getBoundingClientRect(); ew = [e.clientX - r.left, e.clientY - r.top]; $('eqD').setPointerCapture(e.pointerId) }
  $('eqD').onpointermove = (e) => { if (ew) Object.assign($('eqp').style, { left: Math.max(0, Math.min(innerWidth - 120, e.clientX - ew[0])) + 'px', top: Math.max(0, Math.min(innerHeight - 40, e.clientY - ew[1])) + 'px', bottom: 'auto', transform: 'none' }) }
  $('eqD').onpointerup = $('eqD').onpointercancel = () => { ew = null }
  addEventListener('resize', () => { if (eqOpen) renderEq() })

  // ---------- หน้าต่าง "แสดงสด": 100 แบบ · จัดวง · แผ่นกลอง · เพื่อนร่วมวง ----------
  let lvTab = 'mode', lvDrag = null
  const mkb = (cls, text, fn) => { const b = document.createElement('button'); b.className = cls; b.textContent = text; b.onclick = fn; return b }
  const lvChange = () => { lvApply(); renderLive(); store.save() }
  async function lvPower(on) {
    P.live.on = on
    if (on && !MODE[P.live.name]) P.live.name = 'singer0'
    const v = on && lvSp().v
    if (on && !P.on) { P.on = true; setLevel(1); try { await A.start() } catch { /* ดูข้อความในแผง */ } change() } // เริ่มด้วยเพลงเต็ม
    else if (v && P.level < 0.3) setLevel(1) // แบบที่เน้นนักร้อง ต้องมีเสียงร้อง
    lvChange()
  }
  const lvPick = (id) => { P.live.name = id; if (lvSp().bd) { P.live.band = ''; P.live.bandOn = true } lvPower(true) }
  const ids = Object.keys(MODE)
  for (const [c, [name, list]] of [...Object.entries(MODES), ['fav', ['⭐ ที่ชอบ', []]]]) { const b = mkb('chip', name + (list.length ? ' ' + list.length : ''), () => { P.live.cat = c; renderLive(); store.save() }); b.dataset.lc = c; $('lvCat').appendChild(b) }
  for (const id of ids) { const b = mkb('lm', '', () => lvPick(id)), [e, ...w] = MODE[id].name.split(' '), i = document.createElement('i'), t = document.createElement('span'); i.textContent = e; t.textContent = w.join(' '); b.append(i, t); b.dataset.lm = id; $('lvGrid').appendChild(b) }
  root.querySelectorAll('[data-lt]').forEach((b) => b.onclick = () => { lvTab = b.dataset.lt; renderLive(); kick(); if (lvTab === 'pad') padWarm() })
  $('lvRnd').onclick = () => lvPick(ids[Math.floor(Math.random() * ids.length)])
  $('lvNext').onclick = () => lvPick(ids[(ids.indexOf(P.live.name) + 1) % ids.length])
  $('lvFav').onclick = () => { const f = P.live.fav, i = f.indexOf(P.live.name); if (i < 0) f.push(P.live.name); else f.splice(i, 1); renderLive(); store.save() }
  const lvAB = (on) => { abSet(on); $('lvAb').classList.toggle('held', on) }
  $('lvAb').onpointerdown = () => lvAB(true); ['pointerup', 'pointerleave', 'pointercancel'].forEach((e) => $('lvAb').addEventListener(e, () => lvAB(false)))
  const sld = (box, key, name, lo, hi, st) => { const d = document.createElement('div'), l = document.createElement('label'), v = document.createElement('span'), r = document.createElement('input'); d.className = 'eqs lvs'; l.textContent = name; v.className = 'val'; r.type = 'range'; Object.assign(r, { min: lo, max: hi, step: st }); let tm = 0; r.oninput = () => { P.live[key] = +r.value; d.paint(); clearTimeout(tm); tm = setTimeout(lvChange, 90) }; d.append(l, v, r); d.paint = () => { r.value = P.live[key]; paintRange(r); v.textContent = P.live[key] + '%' }; $(box).appendChild(d) }
  sld('lvS1', 'amt', '🎚 ความเข้มของแบบนี้', 10, 150, 5); sld('lvS1', 'crowd', '🌧 เสียงบรรยากาศ / คนดู', 0, 200, 5)
  sld('lvS4', 'bandVol', '🔊 ความดังเพื่อนร่วมวง', 0, 150, 5); sld('lvS3', 'padVol', '🔊 ความดังแผ่นกลอง', 10, 150, 5)
  for (const [k, [n]] of Object.entries(KITS)) { const b = mkb('chip', n, () => { P.live.kit = k; renderLive(); store.save() }); b.dataset.kit = k; $('lvKit').appendChild(b) }
  const padWarm = () => { try { if (!A.ctx) A.build() } catch { return } sndWarm(A.ctx, [...PADS.map((p) => p[0]), ...Object.values(KITS).flatMap((k) => Object.values(k[1]))]) }
  const KEYS = 'QWERTYUIASDFGHJKZXCVBNM,'
  function pad(id, vel) { padHit(id, vel); const b = root.querySelector(`[data-pad="${id}"]`); b.classList.add('hit'); clearTimeout(b.tm); b.tm = setTimeout(() => b.classList.remove('hit'), 110) }
  PADS.forEach(([id, n], i) => {
    const b = document.createElement('button'), [e, ...w] = n.split(' '), x = document.createElement('i'), s = document.createElement('span'); b.className = 'pad'; b.dataset.pad = id; x.textContent = e; s.textContent = w.join(' '); b.append(x, s)
    if (!('ontouchstart' in window)) { const k = document.createElement('small'); k.textContent = KEYS[i]; b.append(k) }
    b.style.setProperty('--h', i * 15); b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); pad(id) })
    $('lvPads').appendChild(b)
  })
  window.addEventListener('keydown', (e) => { // คอม: ตีกลองด้วยแป้นพิมพ์ เฉพาะตอนเปิดหน้ากลอง
    const t = e.target || {}
    if (!lvOpen || lvTab !== 'pad' || e.ctrlKey || e.altKey || e.metaKey || /^(INPUT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable) return
    const i = KEYS.indexOf((e.code || '').startsWith('Key') ? e.code[3] : e.key); if (i < 0) return
    e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) pad(PADS[i][0])
  }, true)
  for (const [k, n] of [['', '🎯 ตามแบบที่เลือก'], ...Object.entries(BANDS).map(([k, b]) => [k, b[0]])]) { const b = mkb('chip', n, () => { P.live.band = k; P.live.bandOn = true; if (!P.live.on) { if (!P.live.name) P.live.name = 'stage1'; lvPower(true) } else lvChange() }); b.dataset.bd = k; $('lvBands').appendChild(b) }
  $('lvBandOn').onchange = (e) => { P.live.bandOn = e.target.checked; lvChange() }
  $('lvCheer').onchange = (e) => { P.live.cheer = e.target.checked; lvChange() }
  root.querySelectorAll('[data-mul]').forEach((b) => b.onclick = () => { P.live.mul = +b.dataset.mul; lvChange() })
  $('lvShift').onclick = () => { P.live.shift = (P.live.shift + 1) % 4; lvChange() }
  root.querySelectorAll('[data-fxs]').forEach((b) => b.onclick = () => padHit(b.dataset.fxs, 0.7))
  $('lvSix').onchange = (e) => { P.six = e.target.checked; LA.slow6 = false; if (P.six) P.mx[0] = P.level; change(); renderLive() }
  $('lvSeat0').onclick = () => { P.live.pos = {}; lvApply(true); renderLive(); store.save() }
  // --- เวที: ลากนักดนตรีไปยืนตรงไหนก็ได้ เสียงย้ายตาม ---
  const WHO = { v: ['🎤', 'นักร้อง'], b: ['👥', 'ประสาน'], d: ['🥁', 'กลอง'], s: ['🎸', 'เบส'], p: ['🎹', 'เปียโน'], o: ['🎻', 'กีตาร์/อื่นๆ'], m: ['🎶', 'วงดนตรี'] }
  const who = () => sixOn() ? ['d', 'p', 'o', 's', 'b', 'v'] : ['m', 'v']
  const seat = (id) => P.live.pos[id] || SEAT[id]
  const sXY = (id, W, H) => { const [x, y] = seat(id), d = 1 - y * 0.42; return [W / 2 + x * W * 0.43 * d, H * (0.78 - y * 0.5), d] }
  function drawStage(band) {
    const c = $('lvC'), [W, H] = fit(c); if (!W) return
    const x = c.getContext('2d'), z = W / Math.max(1, c.clientWidth); x.clearRect(0, 0, W, H)
    const bass = band ? Math.pow(band(40, 130), 2) : 0.3, hi = band ? Math.pow(band(2000, 7000), 1.5) : 0.2
    x.fillStyle = col[0] + '18'; x.beginPath(); x.moveTo(W * 0.24, H * 0.26); x.lineTo(W * 0.76, H * 0.26); x.lineTo(W * 0.98, H * 0.92); x.lineTo(W * 0.02, H * 0.92); x.fill()
    if (P.live.on) for (let i = 0; i < 5; i++) { const px = W * (0.14 + 0.18 * i), tx = W * (0.5 + 0.42 * Math.sin((V.n || 0) / 40 + i * 1.9)), a = Math.round((0.06 + 0.3 * (i % 2 ? bass : hi)) * 255).toString(16).padStart(2, '0'), g = x.createLinearGradient(0, 0, 0, H * 0.9); g.addColorStop(0, col[i % 2] + a); g.addColorStop(1, col[i % 2] + '00'); x.fillStyle = g; x.beginPath(); x.moveTo(px, 0); x.lineTo(tx + W * 0.09, H * 0.92); x.lineTo(tx - W * 0.09, H * 0.92); x.fill() }
    x.textAlign = 'center'; x.textBaseline = 'middle'
    for (const id of who()) { const [X, Y, d] = sXY(id, W, H), r = (21 + bass * 5) * d * z; x.fillStyle = '#0b1220cc'; x.strokeStyle = lvDrag === id ? '#fff' : col[0]; x.lineWidth = 2 * z; x.beginPath(); x.arc(X, Y, r, 0, 7); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.font = `${22 * d * z}px system-ui`; x.fillText(WHO[id][0], X, Y + z); x.fillStyle = '#c9d4ea'; x.font = `600 ${11 * z}px system-ui`; x.fillText(WHO[id][1], X, Y + r + 9 * z) }
    x.fillStyle = '#8c9ab3'; x.font = `${11 * z}px system-ui`; x.fillText('🎧 คุณนั่งตรงนี้', W / 2, H * 0.965)
  }
  const lAt = (e) => { const r = $('lvC').getBoundingClientRect(), y = Math.max(0, Math.min(1, (0.78 - (e.clientY - r.top) / r.height) / 0.5)), x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) / 0.43 / (1 - y * 0.42))); return r.width ? [+x.toFixed(2), +y.toFixed(2)] : null }
  $('lvC').onpointerdown = (e) => { const r = $('lvC').getBoundingClientRect(), X = e.clientX - r.left, Y = e.clientY - r.top; let b = 46; lvDrag = null; for (const id of who()) { const [a, y] = sXY(id, r.width, r.height), d = Math.hypot(a - X, y - Y); if (d < b) { b = d; lvDrag = id } } if (lvDrag) try { $('lvC').setPointerCapture(e.pointerId) } catch { /* ไม่เป็นไร */ } }
  $('lvC').onpointermove = (e) => { if (!lvDrag) return; const p = lAt(e); if (!p) return; P.live.pos[lvDrag] = p; if (LV.g && LV.g.seat[lvDrag]) LV.g.seat[lvDrag](p[0], p[1]); if (!V.raf) drawStage(null) }
  $('lvC').onpointerup = $('lvC').onpointercancel = () => { if (lvDrag) { lvDrag = null; if (!P.live.on) lvPower(true); else store.save(); drawStage(null) } }
  const lvShow = (on) => { lvOpen = on; if (on && eqOpen) eqShow(false); $('lvp').classList.toggle('show', on); renderLive(); kick() }
  $('lvBtn').onclick = () => lvShow(!lvOpen); $('lvClose').onclick = () => lvShow(false)
  for (const id of ['lvOn', 'lvOn2']) $(id).onchange = (e) => lvPower(e.target.checked)
  function renderLive() {
    const L = P.live, m = MODE[L.name]
    $('lvOn').checked = $('lvOn2').checked = !!L.on; $('lvN').textContent = L.on && m ? m.name : 'ปิด'
    if (!lvOpen) return
    root.querySelectorAll('[data-lt]').forEach((b) => b.classList.toggle('on', b.dataset.lt === lvTab))
    for (const t of ['mode', 'stage', 'pad', 'band']) $('lt_' + t).hidden = t !== lvTab
    root.querySelectorAll('[data-lc]').forEach((b) => b.classList.toggle('on', b.dataset.lc === L.cat))
    root.querySelectorAll('[data-lm]').forEach((b) => { const id = b.dataset.lm; b.classList.toggle('on', L.on && id === L.name); b.hidden = L.cat === 'fav' ? !L.fav.includes(id) : MODE[id].cat !== L.cat })
    $('lvNo').hidden = L.cat !== 'fav' || L.fav.length > 0
    $('lvCur').textContent = m ? m.name : 'ยังไม่ได้เลือก'; $('lvFav').textContent = L.fav.includes(L.name) ? '⭐ ชอบแล้ว' : '☆ เก็บที่ชอบ'
    root.querySelectorAll('.lvs').forEach((d) => d.paint())
    root.querySelectorAll('[data-kit]').forEach((b) => b.classList.toggle('on', b.dataset.kit === L.kit)); root.querySelectorAll('[data-bd]').forEach((b) => b.classList.toggle('on', b.dataset.bd === L.band)); root.querySelectorAll('[data-mul]').forEach((b) => b.classList.toggle('on', +b.dataset.mul === L.mul))
    $('lvBandOn').checked = L.bandOn; $('lvCheer').checked = L.cheer; $('lvSix').checked = !!P.six
    $('lvShift').textContent = '⏭ เลื่อนจังหวะ' + (L.shift ? ' +' + L.shift : ''); lvInfo(); if (lvTab === 'stage') drawStage(null)
  }
  function lvInfo() {
    const b = bandId()
    $('lvBt').textContent = !b ? 'ยังไม่มีเพื่อนร่วมวง — เลือกด้านล่างได้เลย' : !P.live.on ? 'ปิดอยู่' : api ? 'เพื่อนร่วมวงใช้ได้เฉพาะรุ่น iPad' : LV.err ? '⚠ ' + LV.err : BT.bpm && BT.map === AIX.pages ? `🥁 จับจังหวะได้ ${Math.round(BT.bpm * P.live.mul)} ครั้ง/นาที · ${BT.conf > 1.6 ? 'ชัด' : 'เพลงนี้จังหวะไม่ชัด อาจคลาดบ้าง'}` : '⏳ กำลังฟังจังหวะเพลง…'
  }
  let lw = null
  $('lvD').onpointerdown = (e) => { if (e.target.closest('button,label')) return; const r = $('lvp').getBoundingClientRect(); lw = [e.clientX - r.left, e.clientY - r.top]; $('lvD').setPointerCapture(e.pointerId) }
  $('lvD').onpointermove = (e) => { if (lw) Object.assign($('lvp').style, { left: Math.max(0, Math.min(innerWidth - 120, e.clientX - lw[0])) + 'px', top: Math.max(0, Math.min(innerHeight - 40, e.clientY - lw[1])) + 'px', bottom: 'auto', transform: 'none' }) }
  $('lvD').onpointerup = $('lvD').onpointercancel = () => { lw = null }
  // --- พลังงาน ---
  root.querySelectorAll('[data-pw]').forEach((b) => b.onclick = () => { P.power = b.dataset.pw; LA.restTill = 0; LA.hold = false; render(); store.save() })
  $('cC').onchange = (e) => { P.cache = e.target.checked; store.save() }
  $('cClr').onclick = async () => { const d = await caDb(); if (d) { try { await caTrim(d, 0); CA.key = ''; $('cClr').textContent = '✓ ล้างแล้ว'; setTimeout(() => { $('cClr').textContent = '🗑 ล้างที่จำไว้' }, 1500) } catch { /* ไม่เป็นไร */ } } }
  // --- แจ้งบน iPad ครั้งเดียวเมื่อขึ้นรุ่นใหม่ ---
  function newsShow() {
    try { if (api || localStorage.vcNews === window.__vcVer) return; localStorage.vcNews = window.__vcVer } catch { return }
    const b = mkb('launch news', '🎉 Vocal Cut ' + window.__vcVer + ' เสร็จแล้ว! แสดงสด 100 แบบ · ตีกลอง · เพื่อนร่วมวง — แตะเพื่อลอง', () => { b.remove(); show(true); lvShow(true) })
    b.id = 'news'; root.querySelector('.wrap').appendChild(b); setTimeout(() => b.remove(), 20000)
  }
  store.load().then(() => { P.live = Object.assign(LV0(), P.live || {}); P.live.on = false; P.eq = Object.assign(EQ0(), P.eq || {}); if (!Array.isArray(P.eq.g) || P.eq.g.length !== 31) P.eq.g = EQ0().g; V.step = P.fx === 'lite' ? 66 : 30; render(); if (P.open) show(true); place(); newsShow() })
})()

}) }
const vcT = setInterval(vcGo, 150) // รอจนหน้ามี body (ไม่พึ่งเหตุการณ์โหลดหน้า ซึ่งอาจผ่านไปแล้วตอนแอปวางสคริปต์)
})()
}
let pin = null
try { pin = localStorage.vcPin } catch { /* ไม่มี */ }
if (!window.__vcOld.includes(pin)) return latest()
window.__vcUS = true // จองไว้ก่อน ไม่ให้ตัวโหลดเอารุ่นที่ติดมาไปรันซ้อน
;(async () => {
  let s = null
  try {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 5000)
    const r = await fetch('https://pofos009-cloud.github.io/stem-studio-ipad/vocal-cut/core-' + pin + '.js', { signal: ac.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
    s = r.ok ? await r.text() : null
    clearTimeout(t)
    if (s && !(s.startsWith('//VC-CORE ' + pin + '\n') && s.trimEnd().endsWith('//VC-END'))) s = null
  } catch { s = null }
  window.__vcUS = undefined
  if (s) try {
    let c = s
    try { if (window.trustedTypes && trustedTypes.createPolicy) c = trustedTypes.createPolicy('vc-pin', { createScript: (x) => x }).createScript(s) } catch { /* ใช้ข้อความตรงๆ */ }
    ;(0, eval)(c)
    const b = document.createElement('button')
    b.id = 'vocal-cut-back'; b.textContent = '↩ กลับ Vocal Cut รุ่นล่าสุด'
    b.style.cssText = 'position:fixed;left:16px;bottom:140px;z-index:2147483000;padding:6px 12px;border-radius:999px;border:1px solid #fbbf24;background:rgba(12,20,32,.9);color:#fde68a;font:600 12px sans-serif'
    b.onclick = () => { try { localStorage.removeItem('vcPin') } catch { /* ไม่เป็นไร */ } location.reload() }
    document.documentElement.appendChild(b)
  } catch (e) { window.__vcLoadErr = String(e) }
  if (!window.__vcUS) latest()
})()
})()
}
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false }
const run = (code) => { // หน้าบังคับ Trusted Types → ผ่านนโยบายของเราเอง
  let c = code
  try { if (window.trustedTypes && trustedTypes.createPolicy) c = trustedTypes.createPolicy('vc-core', { createScript: (x) => x }).createScript(code) } catch { /* ใช้ข้อความตรงๆ */ }
  ;(0, eval)(c)
}
const load = async () => {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 3000)
  try {
    const r = await fetch(URL_ + '?t=' + Math.floor(Date.now() / 120000), { signal: ac.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!r.ok) return null
    const s = await r.text(), m = /^\/\/VC-CORE (\d+\.\d+\.\d+)\n/.exec(s)
    return m && s.trimEnd().endsWith('//VC-END') && newer(m[1], MINE) ? s : null
  } catch { return null } finally { clearTimeout(t) }
}
load().then((s) => {
  if (s) try { run(s) } catch (e) { window.__vcLoadErr = String(e) }
  if (!window.__vcUS) embedded()
})
})()
