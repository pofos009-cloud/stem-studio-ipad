// ถอดรหัส AAC (YouTube บน Safari ส่ง audio/mp4 mp4a) เป็นเสียง PCM 48 kHz ด้วย WebCodecs
// หน้าตาเหมือน OpusDecoder (lib/decoder.js) เพื่อให้ Ingest ใช้แทนกันได้ · เสียง 44.1 kHz แปลงเป็น 48 kHz ต่อเนื่องไม่มีรอยต่อ

export class AacDecoder {
  /** @param {(startSec:number, planes:Float32Array[], rate:number) => void} onPcm */
  constructor(onPcm, onError) {
    this.onPcm = onPcm
    this.onError = onError || (() => {})
    this.cfg = null
    this.dec = null
    this.expect = null
    this.rs = null // สถานะแปลงอัตราสุ่ม
  }

  configure(cfg) {
    this.cfg = { codec: cfg.codec || 'mp4a.40.2', sampleRate: cfg.sampleRate || 44100, numberOfChannels: cfg.channels || 2 }
    if (cfg.description) this.cfg.description = cfg.description
    this.restart()
  }

  restart() {
    try { if (this.dec && this.dec.state !== 'closed') this.dec.close() } catch { /* ปิดไปแล้ว */ }
    this.expect = null
    this.rs = null
    this.dec = new AudioDecoder({
      output: (ad) => this.output(ad),
      error: (e) => { this.onError(e); this.dec = null },
    })
    this.dec.configure(this.cfg)
  }

  output(ad) {
    try {
      const n = ad.numberOfFrames
      const ch = Math.min(ad.numberOfChannels, 2)
      const x = []
      for (let c = 0; c < ch; c++) {
        const p = new Float32Array(n)
        ad.copyTo(p, { planeIndex: c, format: 'f32-planar' })
        x.push(p)
      }
      if (ch === 1) x.push(x[0])
      const rate = ad.sampleRate
      const ts = ad.timestamp / 1e6
      if (rate === 48000) { this.onPcm(ts, x, 48000); return }
      this.resample(ts, x, rate, n)
    } finally {
      ad.close()
    }
  }

  // แปลงอัตราสุ่มแบบเส้นตรง ต่อเนื่องข้ามก้อน (จำตัวอย่างสุดท้ายของก้อนก่อนไว้)
  resample(ts, x, rate, n) {
    let r = this.rs
    const a0 = Math.round(ts * rate)
    if (!r || r.rate !== rate || Math.abs(a0 - r.a) > 2) {
      r = this.rs = { rate, a: a0, out: Math.ceil(a0 * 48000 / rate), prev: [x[0][0], x[1][0]] }
    }
    const a = r.a
    const step = rate / 48000
    const last = a + n - 1
    const start = r.out
    let j = start
    const L = new Float32Array(Math.ceil(n / step) + 2)
    const R = new Float32Array(L.length)
    let k = 0
    for (;; j++) {
      const p = j * step
      const i = Math.floor(p)
      if (i + 1 > last) break
      const f = p - i
      const i0 = i - a
      const l0 = i0 < 0 ? r.prev[0] : x[0][i0]
      const r0 = i0 < 0 ? r.prev[1] : x[1][i0]
      L[k] = l0 + (x[0][i0 + 1] - l0) * f
      R[k] = r0 + (x[1][i0 + 1] - r0) * f
      k++
    }
    r.out = j
    r.a = a + n
    r.prev = [x[0][n - 1], x[1][n - 1]]
    if (k) this.onPcm(start / 48000, [L.subarray(0, k), R.subarray(0, k)], 48000)
  }

  /** frame = { ts (วินาที), data, dur? } — เวลากระโดด (ผู้ใช้เลื่อนเพลง) จะเริ่มตัวถอดรหัสใหม่ */
  decode(frame) {
    if (!this.cfg) return
    if (!this.dec || this.dec.state === 'closed') this.restart()
    if (this.expect != null && Math.abs(frame.ts - this.expect) > 0.03) this.restart()
    this.expect = frame.ts + (frame.dur || 1024 / this.cfg.sampleRate)
    this.dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(frame.ts * 1e6), data: frame.data }))
  }

  close() {
    try { if (this.dec && this.dec.state !== 'closed') this.dec.close() } catch { /* ปิดไปแล้ว */ }
    this.dec = null
  }
}
