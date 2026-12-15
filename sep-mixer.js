// ผสม 6 แทรค (Int16) ตามระดับเสียงที่ตั้ง — เล่น/หยุด/เลื่อนตำแหน่งได้
class Mixer extends AudioWorkletProcessor {
  constructor() {
    super()
    this.tr = null
    this.g = [1, 1, 1, 1, 1, 1]
    this.cur = [1, 1, 1, 1, 1, 1]
    this.pos = 0
    this.play = false
    this.tick = 0
    this.port.onmessage = (e) => {
      const d = e.data
      if (d.tracks) { this.tr = d.tracks; this.pos = 0 }
      if (d.gains) this.g = d.gains
      if (d.play != null) this.play = d.play
      if (d.seek != null) this.pos = Math.max(0, Math.floor(d.seek))
    }
  }
  process(_, outputs) {
    const out = outputs[0]
    const L = out[0], R = out[1] || out[0]
    if (!this.tr || !this.play) return true
    const N = this.tr[0].length
    const k = 1 / 32768
    for (let i = 0; i < L.length; i++) {
      if (this.pos >= N) { L[i] = R[i] = 0; continue }
      let l = 0, r = 0
      for (let s = 0; s < 6; s++) {
        this.cur[s] += (this.g[s] - this.cur[s]) * 0.002 // ปรับระดับนุ่มๆ ไม่มีเสียงแตก
        const g = this.cur[s]
        if (g < 1e-4) continue
        l += this.tr[s * 2][this.pos] * g
        r += this.tr[s * 2 + 1][this.pos] * g
      }
      L[i] = l * k
      R[i] = r * k
      this.pos++
    }
    if (++this.tick % 20 === 0) this.port.postMessage({ pos: this.pos, end: this.pos >= N })
    return true
  }
}
registerProcessor('sep-mixer', Mixer)
