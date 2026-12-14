// เล่นแทร็กที่แยกแล้วให้ตรงกับภาพวิดีโอ: แต่ละแทร็กมีตัวปรับดัง → รวม → ปรับคีย์ → EQ 5 ย่าน → ลำโพง
import { RATE } from './engine.js'
import { BANDS31 } from './fx-presets.js'
import { FxRack } from './fxrack.js'

export const EQ_BANDS = [
  { f: 80, type: 'lowshelf', label: 'เบส' },
  { f: 250, type: 'peaking', label: 'ทุ้ม' },
  { f: 1000, type: 'peaking', label: 'กลาง' },
  { f: 3500, type: 'peaking', label: 'ใส' },
  { f: 10000, type: 'highshelf', label: 'แหลม' },
]

const BLOCK = Math.round(RATE * 0.5)
const SLIDE = 0.0025 // ความเร็วที่ต่างได้ตอนค่อยๆ ไหลเข้าหาภาพ (ต้องตรงกับ worklets/stream.js)

export class StemPlayer {
  /** @param {AudioWorkletNode} streamNode ตัวเล่นสายต่อเนื่อง (worklets/stream.js) 6 ทางออก — ทางออกที่ i ต่อเข้าตัวปรับแทร็ก i */
  constructor(ctx, pitchNode, streamNode) {
    this.ctx = ctx
    this.stream = streamNode
    this.gains = []
    this.hl = [] // ✨ ไฮไลต์อัตโนมัติ (แยกจากปุ่มปรับดังของผู้ใช้)
    this.tone = [] // 🎚 โทนแยกแทรค: [เบส 150 Hz, แหลม 5 kHz] ต่อแทรค (0 dB = ผ่านตรง)
    this.bus = ctx.createGain()
    for (let s = 0; s < 6; s++) {
      const g = ctx.createGain(), h = ctx.createGain()
      g.connect(this.bus)
      const lo = ctx.createBiquadFilter(), hi = ctx.createBiquadFilter()
      lo.type = 'lowshelf'; lo.frequency.value = 150; lo.gain.value = 0
      hi.type = 'highshelf'; hi.frequency.value = 5000; hi.gain.value = 0
      h.connect(lo); lo.connect(hi); hi.connect(g)
      this.gains.push(g); this.hl.push(h); this.tone.push([lo, hi])
      streamNode.connect(h, s)
    }
    this.underruns = 0
    streamNode.port.onmessage = (e) => { if (e.data && e.data.type === 'under') this.underruns++; else if (e.data && e.data.type === 'nan') this.nans = (this.nans || 0) + 1 } // nan = ตัวเล่นเจอค่าเสียงเสียแล้วกรองทิ้ง (ไว้ดูว่ายังเกิดไหม)
    this.pitch = pitchNode
    this.eq = EQ_BANDS.map((b) => {
      const f = ctx.createBiquadFilter()
      f.type = b.type
      f.frequency.value = b.f
      f.Q.value = b.type === 'peaking' ? 1.0 : 0.7
      return f
    })
    this.master = ctx.createGain()
    this.limiter = ctx.createDynamicsCompressor() // กันเสียงแตกตอนดัน EQ/แทร็กสูง
    // นุ่มขึ้น (20 พ.ย.): เข่าโค้ง + 12:1 + ปล่อยช้าลง — ยังกันเสียงแตกได้ แต่ท่อนดังไม่แข็ง/ไม่กระพือ
    this.limiter.threshold.value = -1.5
    this.limiter.knee.value = 6
    this.limiter.ratio.value = 12
    this.limiter.attack.value = 0.005
    this.limiter.release.value = 0.2
    let node = this.bus
    if (pitchNode) { node.connect(pitchNode); node = pitchNode }
    for (const f of this.eq) { node.connect(f); node = f }
    node = this.buildPro(node)
    // 🎵 โทนนุ่มหู (ปิด = 0 dB ผ่านตรง)
    this.soft = [ctx.createBiquadFilter(), ctx.createBiquadFilter()]
    this.soft[0].type = 'peaking'; this.soft[0].frequency.value = 3200; this.soft[0].Q.value = 1.1; this.soft[0].gain.value = 0
    this.soft[1].type = 'highshelf'; this.soft[1].frequency.value = 10000; this.soft[1].gain.value = 0
    node.connect(this.soft[0]); this.soft[0].connect(this.soft[1]); node = this.soft[1]
    // 🎛 V5 เอฟเฟกต์ + ท่าดีเจ (จอควบคุม Numpad) — ปิดอยู่ = ผ่านตรง
    this.rack = new FxRack(ctx); node.connect(this.rack.input); node = this.rack.output
    node.connect(this.master)
    // 🔊 ปรับดังอัตโนมัติ: master → agc → limiter (agc = 1 เมื่อปิด)
    this.agc = ctx.createGain()
    this.master.connect(this.agc)
    this.agc.connect(this.limiter)
    this.agcAn = ctx.createAnalyser(); this.agcAn.fftSize = 2048
    this.master.connect(this.agcAn)
    this.agcBuf = new Float32Array(2048)
    this.agcHist = []
    this.agcDb = 0
    this.limiter.connect(ctx.destination)
    this.anchor = null
    this.nextF = 0
    this.driftHits = 0
    this.state = 'idle'
  }

  /** 🎚 ปรับเสียงละเอียด: EQ 31 ย่าน → เบสบูสต์ → ความใส → ดันพลัง (คอมเพรสเซอร์) → รอบทิศ (กลาง/ข้าง) → บรรยากาศ (ก้องสั้น)
   *  ใช้ตัวกรองในตัวเบราว์เซอร์ทั้งหมด (ทำงานในเธรดเสียง ไม่แย่งภาพ) · ค่า 0 = ผ่านตรง ไม่เปลี่ยนเสียง */
  buildPro(input) {
    const ctx = this.ctx
    let node = input
    this.eq31 = BANDS31.map((f) => {
      const b = ctx.createBiquadFilter()
      b.type = 'peaking'; b.frequency.value = f; b.Q.value = 4.3 // 1/3 อ็อกเทฟ
      b.gain.value = 0
      node.connect(b); node = b
      return b
    })
    const mk = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; b.gain.value = 0; return b }
    this.fxBassShelf = mk('lowshelf', 90); this.fxBassPunch = mk('peaking', 60, 1.1)
    this.fxClarShelf = mk('highshelf', 6500); this.fxClarPres = mk('peaking', 3000, 0.9)
    for (const b of [this.fxBassShelf, this.fxBassPunch, this.fxClarShelf, this.fxClarPres]) { node.connect(b); node = b }
    // ดันพลัง: บีบช่วงดัง-เบาให้แน่น แล้วชดเชยความดัง (ratio 1 = ผ่านตรง)
    this.fxComp = ctx.createDynamicsCompressor()
    this.fxComp.threshold.value = 0; this.fxComp.ratio.value = 1; this.fxComp.knee.value = 12; this.fxComp.attack.value = 0.01; this.fxComp.release.value = 0.2
    this.fxMakeup = ctx.createGain()
    node.connect(this.fxComp); this.fxComp.connect(this.fxMakeup); node = this.fxMakeup
    // รอบทิศ: L' = aL + bR · R' = bL + aR (a = (1+k)/2, b = (1−k)/2 · k = ความกว้าง 1 = เดิม)
    const sp = ctx.createChannelSplitter(2), mg = ctx.createChannelMerger(2)
    this.fxW = { ll: ctx.createGain(), rl: ctx.createGain(), lr: ctx.createGain(), rr: ctx.createGain() }
    this.fxW.ll.gain.value = 1; this.fxW.rr.gain.value = 1; this.fxW.rl.gain.value = 0; this.fxW.lr.gain.value = 0
    node.connect(sp)
    sp.connect(this.fxW.ll, 0); sp.connect(this.fxW.lr, 0); sp.connect(this.fxW.rl, 1); sp.connect(this.fxW.rr, 1)
    this.fxW.ll.connect(mg, 0, 0); this.fxW.rl.connect(mg, 0, 0); this.fxW.lr.connect(mg, 0, 1); this.fxW.rr.connect(mg, 0, 1)
    node = mg
    // บรรยากาศ: ทางเปียก (ก้องสั้น 1.4 วิ) ผสมเข้าไป · ต่อเฉพาะตอนเปิด (ปิด = ไม่กิน CPU)
    this.fxOut = ctx.createGain()
    node.connect(this.fxOut)
    this.fxWetIn = node
    this.fxRev = null; this.fxWet = null
    return this.fxOut
  }

  /** ก้องสั้นแบบห้อง: เสียงรบกวนที่ค่อยๆ จาง (ซ้าย-ขวาไม่เหมือนกัน = กว้าง) */
  makeReverb() {
    const ctx = this.ctx, len = Math.round(RATE * 1.4)
    const ir = ctx.createBuffer(2, len, RATE)
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c)
      let seed = 12345 + c * 777
      for (let i = 0; i < len; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; const t = i / len; d[i] = ((seed / 0x7fffffff) * 2 - 1) * Math.pow(1 - t, 3) * (i < 200 ? i / 200 : 1) }
    }
    this.fxRev = ctx.createConvolver(); this.fxRev.buffer = ir
    this.fxWet = ctx.createGain(); this.fxWet.gain.value = 0
    this.fxWetIn.connect(this.fxRev); this.fxRev.connect(this.fxWet); this.fxWet.connect(this.fxOut)
  }

  /** EQ 31 ย่าน (dB ±12) — ค่อยๆ เปลี่ยน (นุ่ม ไม่มีเสียงคลิก) */
  setEq31(db) {
    if (!this.eq31) return
    const t = this.ctx.currentTime
    this.eq31.forEach((b, i) => b.gain.setTargetAtTime(Math.max(-12, Math.min(12, Number(db[i]) || 0)), t, 0.05))
  }

  /** เอฟเฟกต์ 0–10: clarity ความใส · ambience บรรยากาศ · surround รอบทิศ · dyn ดันพลัง · bass เบสบูสต์ */
  setFx(fx) {
    if (!this.fxOut) return
    const t = this.ctx.currentTime, k = (v) => Math.max(0, Math.min(10, Number(v) || 0))
    const set = (p, v) => p.setTargetAtTime(v, t, 0.06)
    const bass = k(fx.bass), cl = k(fx.clarity), su = k(fx.surround), dy = k(fx.dyn), am = k(fx.ambience)
    set(this.fxBassShelf.gain, bass * 0.9); set(this.fxBassPunch.gain, bass * 0.5)
    set(this.fxClarShelf.gain, cl * 0.7); set(this.fxClarPres.gain, cl * 0.35)
    set(this.fxComp.threshold, -dy * 2.6); set(this.fxComp.ratio, 1 + dy * 0.35); set(this.fxMakeup.gain, Math.pow(10, (dy * 0.75) / 20))
    const w = 1 + su * 0.09 // กว้างขึ้นสูงสุด 1.9 เท่า (ไม่ถึงขั้นเสียงกลางหาย)
    set(this.fxW.ll.gain, (1 + w) / 2); set(this.fxW.rr.gain, (1 + w) / 2); set(this.fxW.lr.gain, (1 - w) / 2); set(this.fxW.rl.gain, (1 - w) / 2)
    if (am > 0 && !this.fxRev) this.makeReverb()
    if (this.fxWet) set(this.fxWet.gain, am * 0.03)
    if (am === 0 && this.fxRev) { // ปิดบรรยากาศ → ถอดตัวก้องออก (ประหยัด CPU) หลังเสียงจางหมด
      const rev = this.fxRev, wet = this.fxWet
      this.fxRev = null; this.fxWet = null
      setTimeout(() => { try { this.fxWetIn.disconnect(rev); rev.disconnect(); wet.disconnect() } catch { /* ไม่เป็นไร */ } }, 1600)
    }
  }

  /** 🎚 โทนแยกแทรค: tones[i] = [เบส dB, แหลม dB] (เปลี่ยนนุ่มๆ ไม่มีเสียงกระตุก) */
  setStemTones(tones) {
    const t = this.ctx.currentTime
    this.tone.forEach(([lo, hi], i) => { const v = (tones && tones[i]) || [0, 0]; lo.gain.setTargetAtTime(Number(v[0]) || 0, t, 0.05); hi.gain.setTargetAtTime(Number(v[1]) || 0, t, 0.05) })
  }

  setStemGains(arr) {
    const t = this.ctx.currentTime
    arr.forEach((v, i) => this.gains[i].gain.setTargetAtTime(v, t, 0.03))
  }

  /** เรียกทุก ~200 ms: on = เปิดปรับอัตโนมัติ · target = เป้าความดัง (dBFS RMS) */
  agcTick(on, target = -16) {
    const t = this.ctx.currentTime
    if (!on) { if (this.agcDb !== 0) { this.agcDb = 0; this.agcHist.length = 0; this.agc.gain.setTargetAtTime(1, t, 0.4) } return 0 }
    this.agcAn.getFloatTimeDomainData(this.agcBuf)
    let e = 0
    for (let i = 0; i < this.agcBuf.length; i++) e += this.agcBuf[i] * this.agcBuf[i]
    const db = 10 * Math.log10(e / this.agcBuf.length + 1e-12)
    if (db > -50) { this.agcHist.push(db); if (this.agcHist.length > 15) this.agcHist.shift() } // เงียบ = ไม่นับ
    if (this.agcHist.length < 5) return this.agcDb
    // เฉลี่ยแบบพลังงาน (ท่อนดังมีน้ำหนักกว่า) → ไม่ดึงท่อนเบาขึ้นจนเท่าท่อนฮุก
    const avg = 10 * Math.log10(this.agcHist.reduce((a, x) => a + Math.pow(10, x / 10), 0) / this.agcHist.length)
    // ดันขึ้นได้ไม่เกิน +4 dB และขึ้นช้า (อินโทรเบาไม่ถูกดันจนท่อนฮุกกระแทก · วัดจริง 20 พ.ย.: อินโทรถูกดัน +8.6) · ลดลงได้ −9 dB และลดเร็ว (เพลงดังเกินไม่แสบหู)
    const want = Math.max(-9, Math.min(4, target - avg))
    const k = want > this.agcDb ? 0.08 : 0.4
    if (Math.abs(want - this.agcDb) > 0.3) { this.agcDb += (want - this.agcDb) * k; this.agc.gain.setTargetAtTime(Math.pow(10, this.agcDb / 20), t, want > this.agcDb ? 2.5 : 0.5) }
    return this.agcDb
  }

  /** ✨ ไฮไลต์: db = [6 ค่า] dB ต่อแทรค (0 = ปกติ) */
  setHighlight(db) {
    const t = this.ctx.currentTime
    db.forEach((v, i) => { const want = Math.pow(10, (v || 0) / 20); if (Math.abs(this.hl[i].gain.value - want) > 0.01) this.hl[i].gain.setTargetAtTime(want, t, 0.6) })
  }

  /** 🎵 โทนนุ่มหู: amt 0 = ปิด · 1 = ปกติ · 2 = นุ่มมาก */
  setSoft(amt) {
    const t = this.ctx.currentTime, a = Math.max(0, Math.min(2, amt || 0))
    this.soft[0].gain.setTargetAtTime(-1.5 * a, t, 0.1)
    this.soft[1].gain.setTargetAtTime(-2 * a, t, 0.1)
  }

  setPitch(semi) {
    if (this.pitch) this.pitch.parameters.get('semi').value = semi
  }

  setEq(db) {
    const t = this.ctx.currentTime
    db.forEach((v, i) => this.eq[i].gain.setTargetAtTime(v, t, 0.03))
  }

  stopAll() {
    if (this.anchor) this.stream.port.postMessage({ type: 'clear' })
    this.anchor = null
    this.driftAvg = null
    this.driftBuf = []
  }

  /**
   * เรียกถี่ๆ (ทุก ~50 ms)
   * @param {number|null} media ตำแหน่งวิดีโอตอนนี้ (วินาที) — null = หยุด/ไม่ควรเล่น
   * @param {import('./pcm-store.js').PcmStore} stems
   * @param {number} lookahead วินาทีที่จองคิวล่วงหน้า
   * @returns {'idle'|'playing'|'starved'}
   */
  tick(media, stems, lookahead = 1.0) {
    const ctx = this.ctx
    if (media == null) {
      if (this.anchor) this.stopAll()
      return (this.state = 'idle')
    }
    const lat = (ctx.outputLatency || 0) + (ctx.baseLatency || 0)
    const nowF = (media + lat) * RATE // เฟรมที่ "หู" ควรได้ยินตอนนี้
    if (this.anchor) {
      // เทียบเสียงกับภาพแบบเฉลี่ยเคลื่อนที่ — ค่าที่วัดแกว่งชั่วคราวตอนเครื่องหน่วงจะไม่ทำให้เสียงหยุดเริ่มใหม่
      // ซิงค์ใหม่เฉพาะเมื่อคลาดจริงต่อเนื่อง (> 150 ms) หรือกระโดดไกล (> 0.6 วิ = ผู้ใช้เลื่อนเพลง)
      const drift = (this.anchor.mediaF + (ctx.currentTime - this.anchor.ctxT) * RATE - nowF) / RATE
      // ค่ากลางของ ~2.4 วิล่าสุด: เวลาวิดีโอที่วัดได้แกว่งเองหลายสิบ ms (เธรดหน้าเว็บหน่วง) — ค่ากลางไม่ตามค่าแกว่ง
      const buf = this.driftBuf || (this.driftBuf = [])
      buf.push(drift); if (buf.length > 48) buf.shift()
      const med = buf.length >= 24 ? [...buf].sort((a, b) => a - b)[buf.length >> 1] : null
      if (med != null) this.driftAvg = med
      const calm = ctx.currentTime >= (this.nudgeAt || 0)
      // เริ่มใหม่ (เงียบแวบหนึ่ง) เฉพาะผู้ใช้เลื่อนเพลง (> 1.5 วิ) — วัดจริง 20 พ.ย.: RAM เต็ม วิดีโอสะดุด → เดิมเกณฑ์ 0.3–0.6 วิ เริ่มใหม่ 23 ครั้ง/เพลง = กระตุก
      if (Math.abs(drift) > 1.5 || (med != null && Math.abs(med) > 1.5)) {
        // ผู้ใช้เลื่อนเพลง/วิดีโอค้างนานมาก → เริ่มใหม่
        this.stopAll()
        this.resyncs = (this.resyncs || 0) + 1
      } else if (med != null && (calm || Math.abs(med) > 0.3) && Math.abs(med) > 0.07) {
        // คลาดจริงต่อเนื่อง → ดึงเสียงเข้าหาภาพ (ต่ำกว่า 70 ms หูจับไม่ได้ ไม่แตะเลย)
        // วัดจริง 20 พ.ย.: เกณฑ์ 50 ms + กระโดดทุกครั้ง = ดึง 16–18 ครั้งใน 48 วิ ได้ยินจังหวะสะดุดตลอดเพลง
        const n = -Math.round(med * RATE)
        this.anchor.mediaF += n
        if (Math.abs(med) <= 0.1) { // เจ้าของให้ ⭐ เรื่องเสียงไม่ตรงภาพ (23 พ.ย.) → เกิน 100 ms ไขว้เข้าทันที (เดิม 150)
          // 70–150 ms: ค่อยๆ ไหลด้วยความเร็วต่าง 0.25% (≈ 4 เซนต์ ต่ำกว่าที่หูแยกระดับเสียงได้) ไม่มีรอยต่อ
          this.stream.port.postMessage({ type: 'slide', n })
          this.nudgeAt = ctx.currentTime + Math.abs(n) / (RATE * SLIDE) + 1
        } else {
          // 150 ms – 1.5 วิ (วิดีโอสะดุด): ไขว้เสียงไปตำแหน่งใหม่ 12 ms ไม่เงียบ ไม่เริ่มใหม่
          this.stream.port.postMessage({ type: 'anchor', cf: Math.round(this.anchor.ctxT * RATE), mf: this.anchor.mediaF, slew: true })
          this.nudgeAt = ctx.currentTime + 2
        }
        this.nudges = (this.nudges || 0) + 1
        buf.length = 0
        this.driftAvg = 0
      }
    }
    if (!this.anchor) {
      // เริ่มเล่นใหม่: นัดเวลาเริ่มล่วงหน้า 0.3 วิ (ยังตรงกับภาพ เพราะผูกกับเวลาวิดีโอ) — วัดจากเครื่องจริง 14 พ.ย.:
      // นัดแค่ 0.06 วิ แล้วจังหวะเปลี่ยนจากรอใต้แมวเป็นเล่น (YouTube กำลังเลื่อนกลับต้นเพลง เครื่องหน่วง 0.5–1.4 วิ)
      // ก้อนเสียงแรกส่งไม่ทัน → เสียงขาด 1–3 ครั้งตอนเริ่มทุกเพลง (21 จาก 21 ครั้งที่ขาด อยู่ใน 2–7 วิแรก)
      const lead = 0.3
      const f = Math.round(nowF + lead * RATE)
      // เริ่มเมื่อมีเสียงพร้อมอย่างน้อย 2 วิ (หรือถึงท้ายเพลง) — วัดจริง: เริ่มตอนมีแค่ 0.3 วิ ก้อนถัดไปยังอ่านจากดิสก์ไม่ทัน → เสียงขาด 6 ครั้งตอนเริ่ม
      if (!stems.has(f, Math.round(2 * RATE))) return (this.state = 'starved')
      this.anchor = { ctxT: ctx.currentTime + lead, mediaF: f }
      this.nextF = f
      this.stream.port.postMessage({ type: 'anchor', cf: Math.round(this.anchor.ctxT * RATE), mf: f })
    }
    const until = nowF + lookahead * RATE
    while (this.nextF < until) {
      let n = BLOCK
      if (!stems.has(this.nextF, n)) {
        n = stems.reach(this.nextF) - this.nextF
        if (n < 256) break
      }
      this.schedule(stems, this.nextF, n)
      this.nextF += n
    }
    // เสียงที่จองไว้จะหมดก่อนถึงตำแหน่งปัจจุบัน → ถือว่าขาดช่วง
    if (this.nextF < nowF + 0.05 * RATE) {
      this.stopAll()
      return (this.state = 'starved')
    }
    return (this.state = 'playing')
  }

  /** ส่งเสียงช่วง [f, f+n) ให้ตัวเล่นสายต่อเนื่อง (โอนบัฟเฟอร์ ไม่ก๊อป) */
  schedule(stems, f, n) {
    const planes = stems.read(f, n)
    // 12 เส้น = 6 แทร็ก (HTDemucs) · 4 เส้น = เสียงร้อง + ดนตรี (โมเดลคาราโอเกะ) → ทางออก "ร้อง" (3) กับ "อื่นๆ" (2)
    const routes = planes.length === 4 ? [[3, 0], [2, 2]] : [0, 1, 2, 3, 4, 5].map((o) => [o, o * 2])
    const outs = [null, null, null, null, null, null]
    const transfer = []
    for (const [o, p] of routes) {
      outs[o] = [planes[p], planes[p + 1]]
      transfer.push(planes[p].buffer, planes[p + 1].buffer)
    }
    this.stream.port.postMessage({ type: 'block', f, n, outs }, transfer)
  }
}

