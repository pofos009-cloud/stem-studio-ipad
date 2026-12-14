// เปลี่ยนคีย์ (Pitch Shift) โดยไม่เปลี่ยนความเร็ว — เส้นหน่วงสองจุดสลับกันแบบ Hann (granular)
// นำมาจากตัวปรับคีย์ของ DJ STUDIO (code-drawing-tool/src/studio/audio/worklets.ts) · ที่ 0 ส่งผ่านตรงๆ ไม่มีความหน่วง
class StemPitch extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'semi', defaultValue: 0, minValue: -12, maxValue: 12, automationRate: 'k-rate' }]
  }

  constructor() {
    super()
    this.N = Math.round(sampleRate * 0.1)
    this.size = this.N * 2 + 8
    this.buf = [new Float32Array(this.size), new Float32Array(this.size)]
    this.w = 0
    this.d = 0
  }

  // อ่านระหว่างเฟรมแบบโค้ง Hermite 4 จุด (เดิมเส้นตรง = ย่านแหลมทึบ/ซ่าตอนปรับคีย์)
  rd(b, pos) {
    const s = this.size
    let p = pos % s
    if (p < 0) p += s
    const i = Math.floor(p)
    const f = p - i
    const y0 = b[(i - 1 + s) % s], y1 = b[i], y2 = b[(i + 1) % s], y3 = b[(i + 2) % s]
    const c1 = 0.5 * (y2 - y0), c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3, c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2)
    return ((c3 * f + c2) * f + c1) * f + y1
  }

  process(inputs, outputs, params) {
    const inp = inputs[0]
    const out = outputs[0]
    if (!inp || !inp.length || !out.length) return true
    const frames = out[0].length
    const nch = Math.min(inp.length, out.length, 2)
    const semi = params.semi[0]
    const size = this.size
    if (Math.abs(semi) < 0.001) {
      for (let c = 0; c < nch; c++) out[c].set(inp[c])
      for (let i = 0; i < frames; i++) {
        for (let c = 0; c < nch; c++) this.buf[c][(this.w + i) % size] = inp[c][i]
      }
      this.w = (this.w + frames) % size
      this.d = 0
      return true
    }
    const ratio = Math.pow(2, semi / 12)
    const N = this.N
    const half = N / 2
    const TWO_PI = Math.PI * 2
    for (let i = 0; i < frames; i++) {
      const wi = this.w
      for (let c = 0; c < nch; c++) this.buf[c][wi] = inp[c][i]
      const p1 = this.d
      let p2 = p1 + half
      if (p2 >= N) p2 -= N
      const g1 = 0.5 - 0.5 * Math.cos((TWO_PI * p1) / N)
      const g2 = 0.5 - 0.5 * Math.cos((TWO_PI * p2) / N)
      for (let c = 0; c < nch; c++) {
        const b = this.buf[c]
        out[c][i] = g1 * this.rd(b, wi - p1) + g2 * this.rd(b, wi - p2)
      }
      this.w = (wi + 1) % size
      this.d += 1 - ratio
      if (this.d >= N) this.d -= N
      else if (this.d < 0) this.d += N
    }
    return true
  }
}
registerProcessor('stem-pitch', StemPitch)

