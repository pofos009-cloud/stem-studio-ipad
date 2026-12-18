// ==UserScript==
// @name         Vocal Cut · ตัดเสียงร้อง YouTube (iPad)
// @description  ตัดเสียงร้องในคลิป YouTube แบบสด ปุ่ม 0% / 25% / 100% แบบกล่อง T300 — ดักเสียงที่ YouTube โหลดมาแล้วตัดในเครื่อง ไม่ใช้ AI เบามาก
// @version      2.7.0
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
const MINE = "2.7.0", URL_ = 'https://pofos009-cloud.github.io/stem-studio-ipad/vocal-cut/core.js'
const embedded = () => {
;(() => {
if (window.top !== window || window.__vcUS) return
window.__vcOld = ["2.6.0", "2.5.0", "2.4.0", "2.3.0", "2.2.0"]
const latest = () => {
;(() => {
if (window.top !== window || window.__vcUS) return
window.__vcUS = true
window.__vcVer = "2.7.0"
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
  const P = { on: false, level: 0, bass_keep: true, cutoff: 150, treble_keep: true, treble: 9000, mode: 'ai', aiq: 'smart', ahead: true, six: false, mx: [0, 0, 1, 1, 1, 1], eq: null, theme: 'teal', fx: 'full', viz: 'bars', mini: false, strength: 1, res: 'normal', mono: false, gain_db: 0, auto: true, tab: 'cut', open: false }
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
      merge.connect(out); out.connect(mix); mix.connect(auto); auto.connect(bus); lim.connect(c.destination)
      const spOut = g(0); spOut.connect(mix)
      const anOut = c.createAnalyser(); anOut.fftSize = 2048; mix.connect(anOut) // วัดความดังหลังตัด → ชดเชยอัตโนมัติ
      const an = c.createAnalyser(); an.fftSize = 1024; inp.connect(an) // ตรวจว่าได้เสียงคลิปจริงไหม
      this.nodes = { anEl, elG, inp, LL, RL, LR, RR, lowL, lowR, bq1, bq2, hiL, hiR, hq1, hq2, out, an, spOut, auto, anOut, mix, lim: bus, limR: lim, eqDry, anFx }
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
    f.src = LA.BASE + 'ai4.html?v=' + (window.__vcVer || '')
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
      LA.runs = (LA.runs || 0) + 1
      if (AIX.ai !== map || AIX.R !== R) return
      const X = Math.round(0.04 * R), old = LA.tail.get(k), oa = Math.round((a - w0) * R)
      if (old && old.map === map) for (let i = 0; i < old.L.length; i++) { const w = i / X; r.L[oa + i] = old.L[i] * (1 - w) + r.L[oa + i] * w; r.R[oa + i] = old.R[i] * (1 - w) + r.R[oa + i] * w } // ไล่รอยต่อระหว่างรอบ 40 ms
      const oe = Math.round((end - w0) * R)
      if (oe + X <= r.L.length) { LA.tail.set(k + n, { map, L: r.L.slice(oe, oe + X), R: r.R.slice(oe, oe + X) }); while (LA.tail.size > 8) LA.tail.delete(LA.tail.keys().next().value) }
      const i16 = (x) => { const y = new Int16Array(x.length); for (let i = 0; i < x.length; i++) y[i] = Math.max(-1, Math.min(1, x[i])) * 32767; return y }
      for (let i = 0; i < n; i++) {
        const b = blks[i], o = Math.round(((k + i) * B - w0) * R), len = Math.min(Math.round(Math.min(B, dur - (k + i) * B) * R), len0 - o)
        if (map.get(k + i) !== b || len <= 0) continue
        b.L = i16(r.L.subarray(o, o + len)); b.R = i16(r.R.subarray(o, o + len)); b.q = aq === P.aiq ? q : 0; b.v = b.m = null; b.err = 0
      }
      LA.runErr = ''
    } catch (e) {
      LA.runErr = String(e.message || e)
      blks.forEach((b) => { b.err = Date.now() })
    } finally {
      blks.forEach((b) => { b.pend = false }); LA.busy--
      LA.restTill = laAhead() > 90 ? Date.now() + (Date.now() - t0) * 0.6 : 0 // มีของล่วงหน้าพอแล้ว → พักสลับทำงาน เครื่องไม่ร้อน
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
      if (laAhead6() > 60) LA.rest6 = Date.now() + (Date.now() - t0) * 0.6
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
  const LOOK = 600 // อ่านล่วงหน้าไกลสุด (วินาที)
  function laTick(k0) {
    laStart()
    if (sixOn() && LA.ready && !LA.ready6 && !LA.ask6 && Date.now() - (LA.err6At || 0) > 8000) { LA.ask6 = 1; LA.prog6 = 0; LA.fr.contentWindow.postMessage({ __vcaiq: 1, t: 'load6' }, new URL(LA.BASE).origin) }
    if (LA.ready && !LA.busy6 && Date.now() > (LA.rest6 || 0)) laTick6(k0, Math.min(Math.ceil(AIX.dur / AIX.B) - 1, k0 + AHEAD6)) // ทำคู่กับตัวแยกเสียงร้อง
    if (!LA.ready || LA.busy) return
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
    if (!AIX.gV) { AIX.gV = A.ctx.createGain(); AIX.gM = A.ctx.createGain(); const to = api ? A.nodes.lim : A.nodes.inp; AIX.gV.connect(api ? to : A.nodes.lim); AIX.gM.connect(to); if (!api) { AIX.gA = A.ctx.createGain(); AIX.gA.connect(A.nodes.lim); AIX.gA.connect(A.nodes.an); AIX.gV.connect(A.nodes.an); AIX.g6 = SIX.map(() => { const g = A.ctx.createGain(); g.connect(A.nodes.lim); g.connect(A.nodes.an); return g }) } } // iPad: เสียงที่ดักมาเข้าตัวตัด T300
    aiGains()
    AIX.dur = Number.isFinite(v.duration) ? v.duration : 0
    if (!AIX.dur) return
    laTrim(v)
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
      if (Math.abs(d) > 0.15) { aiStop(); AIX.dAvg = null } // เลื่อนเพลง/สะดุดแรง → ตั้งใหม่ทันที
      else if (Math.abs(AIX.dAvg) > 0.025) { AIX.dAvg = null // นาฬิกาภาพกับเสียงเหลื่อมกันทีละนิด → แก้ที่รอยต่อท่อนถัดไป (ท่อนที่เล่นอยู่ไม่ตัด)
        AIX.anchor = { ct: now, vt: T }
        for (const [k, ns] of AIX.nodes) if (ns.when > now + 0.01) { ns.forEach((x) => { try { x.stop() } catch { /* ไม่เป็นไร */ } }); AIX.nodes.delete(k) }
        AIX.fixes = (AIX.fixes || 0) + 1
      }
    }
    if (!AIX.anchor) { AIX.anchor = { ct: now + 0.05, vt: T + 0.05 }; AIX.resets = (AIX.resets || 0) + 1 }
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
  setInterval(() => { aiTick().catch((e) => { AIX.err = 'AI: ' + (e.message || e) }) }, 120)
  function aiStatus() {
    if (!api) {
      if (!P.on) return ''
      if (!capLocal()) return '⚠ ดักเสียงจาก YouTube ไม่ได้ — ใช้เสียงจากวิดีโอโดยตรง (ถ้ายังได้ยินเสียงร้องเท่าเดิม ให้รีเฟรชหน้า)'
      if (AIX.err || AIX.missErr) return AIX.err || AIX.missErr
      if (P.mode === 'ai') {
        if (LA.err) return '⚠ ' + LA.err + ' — ใช้แบบ T300 แทน'
        if (!LA.ready) return `⬇ กำลังเตรียม AI ตัวเบา ${LA.prog}% (ครั้งแรกโหลดประมาณ 54 MB) — ระหว่างนี้ใช้ T300`
        if (AIX.prep) return `⏩ กำลังอ่านล่วงหน้าทั้งเพลง ${AIX.prep.p}% (ภาพจะกระโดดครู่เดียว แล้วกลับมาที่เดิม)`
        const k0 = A.el ? Math.floor(A.el.currentTime / AIX.B) : 0, nn = AIX.nodes.get(k0)
        let hq = 0; for (const b of AIX.ai.values()) if (b.q >= (laTwo() && !LA.slow ? 2 : 1)) hq++
        const all = Math.max(1, Math.ceil((AIX.dur || 1) / AIX.B)), fine = laTwo(), room = laLoaded() // room = เสียงที่ YouTube โหลดมาให้แล้ว
        const lim = room < 45 && A.el && AIX.dur - A.el.currentTime - room > 10 ? ` · YouTube โหลดมาให้แค่ ${room} วิ` : ''
        if (sixOn() && !LA.ready6) return LA.err6 ? '⚠ โหลด 6 แทรคไม่ได้: ' + LA.err6 : `⬇ กำลังเตรียม 6 แทรค ${LA.prog6 || 0}% (ครั้งแรกโหลด 39 MB) — ระหว่างนี้แยกแบบเดิม`
        if (sixOn() && AIX.cover && nn && nn.ai) return (nn.ai === 2 ? '🎚 6 แทรคทำงานแล้ว' : '⏳ กำลังแยก 6 แทรคท่อนนี้') + ` · ล่วงหน้า ${laAhead6().toFixed(0)} วิ · รอบละ ${((LA.ms6 || 0) / 1000).toFixed(1)} วิ` + (LA.slow6 ? ' · เครื่องแยกไม่ทัน ลองปิดโหมดประหยัดแบต' : '') + lim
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
  function change(save = true) { A.apply(); if (typeof aiGains === 'function') aiGains(); eqApply(); render(); if (save) store.save() }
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
  const abSet = (on) => { if (bypass === on) return; bypass = on; ab.classList.toggle('held', on); A.apply(); aiGains(); eqApply() }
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
  let hue = 170, col = THEMES.teal, eqOpen = false, eqArm = false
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
    renderEq(); paintMap(); kick()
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
  const fxRun = () => (shown || eqOpen) && fxLv() !== 'off' && !document.hidden && A.nodes && A.el && !A.el.paused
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
    if (!shown && !eqOpen) return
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
  const eqShow = (on) => { eqOpen = on; $('eqp').classList.toggle('show', on); renderEq(); kick() }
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

  store.load().then(() => { P.eq = Object.assign(EQ0(), P.eq || {}); if (!Array.isArray(P.eq.g) || P.eq.g.length !== 31) P.eq.g = EQ0().g; V.step = P.fx === 'lite' ? 66 : 30; render(); if (P.open) show(true); place() })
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
