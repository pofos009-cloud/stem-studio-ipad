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

export const Mp4AacDemuxer = globalThis.Mp4AacDemuxer
