// ถอดรหัสเฟรม Opus เป็นเสียง PCM ด้วย WebCodecs (มีในเบราว์เซอร์อยู่แล้ว ไม่ต้องโหลดอะไรเพิ่ม)

export class OpusDecoder {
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
    try { if (this.dec && this.dec.state !== 'closed') this.dec.close() } catch { /* ปิดไปแล้ว */ }
    this.expect = null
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
export function opusFrameSec(pkt) {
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

