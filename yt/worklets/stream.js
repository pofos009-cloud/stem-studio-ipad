// ตัวเล่นเสียงแบบสายต่อเนื่อง (ทำงานในเธรดเสียง) — แทนการต่อก้อนเสียงสั้นๆ หลายก้อน ซึ่งรอยต่อทำให้เสียงแตกเป็นจังหวะ
// หน้าแผงส่งเสียงล่วงหน้าเป็นก้อน (เฟรมเริ่ม + เสียงแต่ละทางออก) และบอก "จุดยึด": เฟรมของ AudioContext ที่ cf ↔ เฟรมเพลง mf
// อัตราสุ่มของ AudioContext = 44100 = อัตราของแทร็กที่แยกแล้ว จึงเดินหน้าทีละเฟรมเท่ากันพอดี
// ขยับจุดยึดเล็กน้อย (ซิงค์กับภาพ) = ไขว้เสียงเก่า→ใหม่ 12 ms (ไม่กระโดดดังคลิก และไม่เปลี่ยนระดับเสียง)
// วัดจริง 18 พ.ย.: แบบเร่ง/ผ่อนความเร็ว 1.5–3% ทำเสียงเพี้ยน (ระดับเสียงขยับ) ได้ยินชัดตอนโน้ตยาว
const XN = 512 // ไขว้เสียง 512 เฟรม ≈ 12 ms
// ค่อยๆ ไหลเข้าหาภาพ (20 พ.ย.): อ่านเร็ว/ช้ากว่าปกติ 0.25% จนครบระยะ — ต่ำกว่าที่หูแยกระดับเสียงได้ ไม่มีรอยต่อ (อ่านกลางระหว่างเฟรมด้วยเส้นตรง)
const SLIDE = 0.0025
class StemStream extends AudioWorkletProcessor {
  constructor() {
    super()
    this.blocks = [] // เรียงตามเฟรมเริ่ม: { f, n, outs: [ [L, R] | null ] }
    this.anchor = null
    this.xOff = 0 // ระยะจากตำแหน่งใหม่ไปตำแหน่งเก่า (เฟรม) ระหว่างไขว้เสียง
    this.xLeft = 0
    this.under = 0
    this.adj = 0 // ระยะที่ไหลไปแล้ว (เฟรม มีเศษได้) — อ่านที่ base + i + adj
    this.slideLeft = 0 // ระยะที่ยังต้องไหล (เฟรม)
    this.port.onmessage = (e) => {
      const m = e.data
      if (m.type === 'block') {
        this.blocks.push(m)
        if (this.blocks.length > 1 && this.blocks[this.blocks.length - 2].f > m.f) this.blocks.sort((a, b) => a.f - b.f)
      } else if (m.type === 'slide') {
        if (this.anchor) this.slideLeft += m.n
      } else if (m.type === 'anchor') {
        if (m.slew && this.anchor) {
          const was = this.anchor.mf + (currentFrame - this.anchor.cf) + this.adj
          const now = m.mf + (currentFrame - m.cf)
          this.xOff = Math.round(was - now) // ต้องเป็นเฟรมเต็ม: ระหว่างไหล adj มีเศษ → อ่านตำแหน่งมีเศษ = undefined → NaN → ตัวกรองเสียงค้าง NaN ทั้งสาย = เงียบ (วัดจริง 23 พ.ย. 22:01)
          this.xLeft = Math.abs(this.xOff) > 0 ? XN : 0
        } else { this.xOff = 0; this.xLeft = 0 }
        this.anchor = { cf: m.cf, mf: m.mf }
        this.adj = 0; this.slideLeft = 0 // ตำแหน่งใหม่รวมระยะที่ไหลแล้วไว้ในตัว
      } else if (m.type === 'clear') {
        this.blocks = []
        this.anchor = null
        this.xLeft = 0
        this.adj = 0; this.slideLeft = 0
      }
    }
  }

  /** หาก้อนที่มีเฟรม f (เดินหน้าจาก bi) */
  find(f, bi) {
    const blocks = this.blocks
    while (bi < blocks.length && blocks[bi].f + blocks[bi].n <= f) bi++
    return bi
  }

  /** ค่าเสียงที่เฟรม f ของทางออก o ช่อง ch (ไม่มี = 0) */
  at(o, ch, f) {
    const bi = this.find(f, 0)
    const b = this.blocks[bi]
    if (!b || b.f > f) return 0
    const src = b.outs[o]
    return src ? src[ch][f - b.f] : 0
  }

  /** ช่วงกำลังไหล: อ่านตำแหน่งมีเศษ ผสมสองเฟรมติดกันแบบเส้นตรง · ระยะไหลรวมจบที่จำนวนเต็มพอดี (ไม่มีรอยต่อตอนจบ) */
  slideProcess(outputs, len, base) {
    const blocks = this.blocks
    let missing = 0
    for (let i = 0; i < len; i++) {
      if (this.slideLeft !== 0) {
        const st = Math.sign(this.slideLeft) * Math.min(SLIDE, Math.abs(this.slideLeft))
        this.adj += st; this.slideLeft -= st
        if (Math.abs(this.slideLeft) < 1e-6) { this.slideLeft = 0; this.adj = Math.round(this.adj) }
      }
      const x = base + i + this.adj
      const f0 = Math.floor(x), fr = x - f0
      let bi = this.find(f0, 0)
      const b = blocks[bi]
      if (!b || b.f > f0) { if (currentFrame + i >= this.anchor.cf) missing++; continue }
      const k = f0 - b.f
      const nb = k + 1 < b.n ? b : blocks[bi + 1] && blocks[bi + 1].f === f0 + 1 ? blocks[bi + 1] : null
      const k1 = nb === b ? k + 1 : 0
      for (let o = 0; o < outputs.length; o++) {
        const src = b.outs[o]
        if (!src) continue
        const out = outputs[o]
        const s1 = nb ? nb.outs[o] : null
        for (let ch = 0; ch < 2; ch++) {
          if (!out[ch]) continue
          const a = src[ch][k]
          out[ch][i] = s1 ? a + (s1[ch][k1] - a) * fr : a
        }
      }
    }
    if (missing && base >= 0) {
      this.under += missing
      if (this.under >= 2048) { this.port.postMessage({ type: 'under', frames: this.under }); this.under = 0 }
    }
  }

  /** ค่าเสีย (NaN) ห้ามออกจากที่นี่เด็ดขาด — หลุดไปทีเดียว ตัวกรองเสียง (EQ/โทน) จะค้าง NaN จนเงียบทั้งเพลง */
  clean(outputs, len) {
    let bad = 0
    for (let o = 0; o < outputs.length; o++) for (let ch = 0; ch < outputs[o].length; ch++) { const a = outputs[o][ch]; for (let i = 0; i < len; i++) { const v = a[i]; if (v !== v || v === Infinity || v === -Infinity) { a[i] = 0; bad++ } } }
    if (bad) { this.nanN = (this.nanN || 0) + bad; if (this.nanN >= 128) { this.port.postMessage({ type: 'nan', frames: this.nanN }); this.nanN = 0 } }
  }

  process(inputs, outputs) {
    if (!this.anchor) return true
    try { return this.process0(inputs, outputs) } finally { this.clean(outputs, outputs[0][0].length) }
  }

  process0(inputs, outputs) {
    const len = outputs[0][0].length
    const base = this.anchor.mf + (currentFrame - this.anchor.cf)
    const blocks = this.blocks
    // เก็บเสียงที่เล่นไปแล้วไว้ 0.5 วิ: ตัวคุมซิงค์ขยับเสียงถอยหลังได้โดยไม่เงียบ
    const keepFrom = base + Math.min(0, this.xLeft ? this.xOff : 0, this.adj, this.adj + this.slideLeft) - sampleRate * 1.6 // เก็บย้อนหลัง 1.6 วิ: ไขว้เสียงถอยหลังได้ถึง 1.5 วิ ไม่เงียบ
    if (this.slideLeft !== 0 || this.adj !== Math.round(this.adj)) return this.slideProcess(outputs, len, base), true
    const adjI = this.adj
    while (blocks.length && blocks[0].f + blocks[0].n <= keepFrom) blocks.shift()
    let bi = 0, bo = 0
    let missing = 0
    for (let i = 0; i < len; i++) {
      const f = base + i + adjI
      bi = this.find(f, bi)
      const b = blocks[bi]
      const has = b && b.f <= f
      if (!has && !this.xLeft) { if (currentFrame + i >= this.anchor.cf) missing++; continue } // ยังไม่มีเสียงช่วงนี้ → เงียบ
      if (this.xLeft > 0) {
        // ไขว้เสียง: ตำแหน่งเก่าค่อยๆ เบาลง ตำแหน่งใหม่ค่อยๆ ดังขึ้น
        const w = this.xLeft / XN, fo = f + this.xOff
        bo = this.find(fo, bo)
        const ob = blocks[bo]
        const hasO = ob && ob.f <= fo
        for (let o = 0; o < outputs.length; o++) {
          const out = outputs[o]
          const sn = has ? b.outs[o] : null, so = hasO ? ob.outs[o] : null
          const kn = has ? f - b.f : 0, ko = hasO ? fo - ob.f : 0
          out[0][i] = (sn ? sn[0][kn] : 0) * (1 - w) + (so ? so[0][ko] : 0) * w
          if (out[1]) out[1][i] = (sn ? sn[1][kn] : 0) * (1 - w) + (so ? so[1][ko] : 0) * w
        }
        this.xLeft--
        continue
      }
      const k = f - b.f
      for (let o = 0; o < outputs.length; o++) {
        const src = b.outs[o]
        if (!src) continue
        const out = outputs[o]
        out[0][i] = src[0][k]
        if (out[1]) out[1][i] = src[1][k]
      }
    }
    // ไม่นับช่วงก่อนถึงเวลาเริ่มที่นัดไว้ (เงียบโดยตั้งใจ)
    if (missing && base >= 0) {
      this.under += missing
      if (this.under >= 2048) { this.port.postMessage({ type: 'under', frames: this.under }); this.under = 0 }
    }
    return true
  }
}
registerProcessor('stem-stream', StemStream)

