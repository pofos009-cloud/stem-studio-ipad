// 🎛 ชุดเอฟเฟกต์ + ท่าดีเจ (V5 จอควบคุม Numpad) — ทำงานในเธรดเสียงของเบราว์เซอร์ทั้งหมด (ไม่แย่งภาพ)
// โครง: input → [ฟิลเตอร์ดีเจ] → [ไดรฟ์/บิตครัช แบบแทรก] → [เกต (stutter/echo-out)] → output
//                                     └→ ส่งต่อแบบขนาน: reverb · echo · delay · chorus · flanger · phaser · loop roll
// สร้างโหนดเฉพาะตอนเปิดใช้ (ปิด = ค่อยๆ เบาลงแล้วถอดสาย) → ไม่กิน CPU ตอนไม่ใช้
// ท่าดีเจเปลี่ยนเฉพาะเสียง ไม่เลื่อนวิดีโอ → ภาพยังตรงกับเสียงเสมอ

const T = 0.03 // เวลาเปลี่ยนค่าแบบนุ่ม (วินาที) — ไม่มีเสียงคลิก

export const FX_LIST = [
  ['reverb', '🏛 Reverb ก้องห้อง'], ['echo', '🔁 Echo เสียงสะท้อน'], ['delay', '⏱ Delay สั้น'],
  ['chorus', '🌊 Chorus หนาขึ้น'], ['flanger', '🌀 Flanger หมุนวน'], ['phaser', '🪐 Phaser กวาดเสียง'],
  ['drive', '🔥 Distortion แตกพร่า'], ['filter', '🌫 Filter ใต้น้ำ'], ['crush', '👾 Bit Crusher เกมเก่า'],
]

export class FxRack {
  constructor(ctx) {
    this.ctx = ctx
    this.input = ctx.createGain()
    this.output = ctx.createGain()
    // ฟิลเตอร์ดีเจ: lowpass 20 kHz + highpass 10 Hz = ผ่านตรง
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000; this.lp.Q.value = 0.8
    this.hp = ctx.createBiquadFilter(); this.hp.type = 'highpass'; this.hp.frequency.value = 10; this.hp.Q.value = 0.8
    // แทรก: dry + (waveshaper) wet
    this.insIn = ctx.createGain(); this.insDry = ctx.createGain(); this.insOut = ctx.createGain()
    this.gate = ctx.createGain() // stutter / echo out
    this.dry = ctx.createGain() // ทางหลัก (ลดลงตอน echo out)
    this.sendBus = ctx.createGain() // จุดส่งเข้าเอฟเฟกต์ขนาน
    this.input.connect(this.lp); this.lp.connect(this.hp); this.hp.connect(this.insIn)
    this.insIn.connect(this.insDry); this.insDry.connect(this.insOut)
    this.insOut.connect(this.dry); this.dry.connect(this.gate); this.gate.connect(this.output)
    this.insOut.connect(this.sendBus)
    this.fx = {} // ชื่อ → { on, nodes, wet, stop() }
    this.djTimers = []
    this.djName = ''
  }

  now() { return this.ctx.currentTime }
  ramp(p, v, tc = T) { const n = this.now(); if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(n); else p.cancelScheduledValues(n); p.setTargetAtTime(v, n, tc) }

  isOn(name) { return !!(this.fx[name] && this.fx[name].on) }
  activeList() { return Object.keys(this.fx).filter((k) => this.fx[k].on) }

  /** เปิด/ปิดเอฟเฟกต์ · amount 0–1 */
  set(name, on, amount = 0.5) {
    if (on) { if (!this.fx[name] || !this.fx[name].on) this.fx[name] = this.build(name, amount); else this.fx[name].amount && this.fx[name].amount(amount) }
    else if (this.fx[name]) { const f = this.fx[name]; f.on = false; f.stop(); delete this.fx[name] }
    return this.isOn(name)
  }
  toggle(name, amount) { return this.set(name, !this.isOn(name), amount) }
  allOff() { for (const k of Object.keys(this.fx)) this.set(k, false); this.djCancel() }

  // ---------- ส่งขนาน: wet gain เข้าก่อน output (ไม่ผ่านเกต echo-out จะได้หางเสียงต่อ) ----------
  parallel(chainIn, chainOut, wetLevel) {
    const ctx = this.ctx, send = ctx.createGain(), wet = ctx.createGain()
    send.gain.value = 1; wet.gain.value = 0
    this.sendBus.connect(send); send.connect(chainIn); chainOut.connect(wet); wet.connect(this.output)
    this.ramp(wet.gain, wetLevel, 0.06)
    return { send, wet, stop: (extra = []) => { this.ramp(wet.gain, 0, 0.08); setTimeout(() => { try { this.sendBus.disconnect(send) } catch { /* ไม่เป็นไร */ } for (const n of [send, wet, ...extra]) { try { n.disconnect() } catch { /* ไม่เป็นไร */ } } }, 600) } }
  }

  impulse(sec, decay) {
    const ctx = this.ctx, len = Math.round(ctx.sampleRate * sec), ir = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let seed = 9001 + c * 313; for (let i = 0; i < len; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; d[i] = ((seed / 0x7fffffff) * 2 - 1) * Math.pow(1 - i / len, decay) } }
    return ir
  }

  lfo(freq, depth, target) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain()
    o.frequency.value = freq; g.gain.value = depth; o.connect(g); g.connect(target); o.start()
    return [o, g]
  }

  build(name, amount) {
    const ctx = this.ctx
    if (name === 'reverb') {
      const cv = ctx.createConvolver(); cv.buffer = this.impulse(2.6, 2.6)
      const p = this.parallel(cv, cv, 0.25 + amount * 0.45)
      return { on: true, stop: () => p.stop([cv]), amount: (a) => this.ramp(p.wet.gain, 0.25 + a * 0.45) }
    }
    if (name === 'echo' || name === 'delay') {
      const d = ctx.createDelay(2), fb = ctx.createGain(), tone = ctx.createBiquadFilter()
      d.delayTime.value = name === 'echo' ? 0.38 : 0.12; fb.gain.value = name === 'echo' ? 0.45 : 0.22
      tone.type = 'lowpass'; tone.frequency.value = name === 'echo' ? 4500 : 7000
      d.connect(tone); tone.connect(fb); fb.connect(d)
      const p = this.parallel(d, tone, name === 'echo' ? 0.35 + amount * 0.3 : 0.3 + amount * 0.25)
      return { on: true, d, fb, stop: () => p.stop([d, fb, tone]) }
    }
    if (name === 'chorus' || name === 'flanger') {
      const isF = name === 'flanger'
      const d = ctx.createDelay(0.05); d.delayTime.value = isF ? 0.003 : 0.022
      const fb = ctx.createGain(); fb.gain.value = isF ? 0.55 : 0
      d.connect(fb); fb.connect(d)
      const [o, g] = this.lfo(isF ? 0.22 : 0.9, isF ? 0.0022 : 0.005, d.delayTime)
      const p = this.parallel(d, d, isF ? 0.6 : 0.5)
      return { on: true, stop: () => { try { o.stop(0.7 + this.now()) } catch { /* ไม่เป็นไร */ } p.stop([d, fb, o, g]) } }
    }
    if (name === 'phaser') {
      const aps = [0, 1, 2, 3].map(() => { const a = ctx.createBiquadFilter(); a.type = 'allpass'; a.frequency.value = 800; a.Q.value = 0.7; return a })
      for (let i = 0; i < 3; i++) aps[i].connect(aps[i + 1])
      const lfos = aps.map((a) => this.lfo(0.35, 600, a.frequency))
      const p = this.parallel(aps[0], aps[3], 0.6)
      return { on: true, stop: () => { for (const [o] of lfos) { try { o.stop(0.7 + this.now()) } catch { /* ไม่เป็นไร */ } } p.stop([...aps, ...lfos.flat()]) } }
    }
    if (name === 'drive' || name === 'crush') {
      const ws = ctx.createWaveShaper(), n = 2048, curve = new Float32Array(n)
      if (name === 'drive') { const k = 8 + amount * 40; for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(k * x) / Math.tanh(k) } ws.oversample = '2x' }
      else { const steps = 10; for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.round(x * steps) / steps } }
      ws.curve = curve
      const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = name === 'drive' ? 6500 : 3800
      const wet = ctx.createGain(); wet.gain.value = 0
      this.insIn.connect(ws); ws.connect(tone); tone.connect(wet); wet.connect(this.insOut)
      this.ramp(wet.gain, name === 'drive' ? 0.55 : 0.8, 0.05); this.ramp(this.insDry.gain, name === 'drive' ? 0.6 : 0.3, 0.05)
      return { on: true, stop: () => { this.ramp(wet.gain, 0, 0.05); const other = name === 'drive' ? 'crush' : 'drive'; this.ramp(this.insDry.gain, this.isOn(other) ? (other === 'drive' ? 0.6 : 0.3) : 1, 0.05); setTimeout(() => { try { this.insIn.disconnect(ws) } catch { /* ไม่เป็นไร */ } for (const x of [ws, tone, wet]) { try { x.disconnect() } catch { /* ไม่เป็นไร */ } } }, 500) } }
    }
    if (name === 'filter') {
      this.ramp(this.lp.frequency, 700, 0.12)
      return { on: true, stop: () => this.ramp(this.lp.frequency, 20000, 0.12) }
    }
    return { on: false, stop() {} }
  }

  // =================== 🎧 ท่าดีเจ (กดครั้งเดียว · ใช้เวลาตามที่ตั้ง · กลับเองแบบเนียน) ===================
  djCancel() {
    for (const t of this.djTimers) clearTimeout(t)
    this.djTimers = []
    const n = this.now()
    for (const p of [this.lp.frequency, this.hp.frequency, this.gate.gain, this.dry.gain]) { if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(n); else p.cancelScheduledValues(n) }
    if (this.echoWas && this.fx.echo) { this.fx.echo.fb.gain.setTargetAtTime(this.echoWas.fb, n, 0.05); this.fx.echo.d.delayTime.setTargetAtTime(this.echoWas.d, n, 0.05) } this.echoWas = null
    this.ramp(this.lp.frequency, this.isOn('filter') ? 700 : 20000, 0.1); this.ramp(this.hp.frequency, 10, 0.1)
    this.ramp(this.gate.gain, 1, 0.05); this.ramp(this.dry.gain, 1, 0.08)
    if (this.roll) { const r = this.roll; this.roll = null; r.stop() }
    if (this.djTemp) { for (const k of this.djTemp) this.set(k, false); this.djTemp = null }
    this.djName = ''
  }
  later(ms, fn) { const t = setTimeout(fn, ms); this.djTimers.push(t) }
  tempFx(name, amount) { if (!this.isOn(name)) { this.set(name, true, amount); (this.djTemp = this.djTemp || []).push(name) } }

  /** คืนค่าเวลาที่ใช้ (วินาที) */
  dj(name, beat = 0.5) {
    this.djCancel()
    this.djName = name
    const n = this.now(), lp = this.lp.frequency, hp = this.hp.frequency, g = this.gate.gain, dry = this.dry.gain
    const end = (ms) => this.later(ms, () => this.djCancel())
    if (name === 'echoOut') { // 4 วิ: เสียงสะท้อนยาว ทางหลักค่อยๆ หาย แล้วกลับเข้าเพลง
      const mine = this.isOn('echo'); this.tempFx('echo', 1); const e = this.fx.echo; if (e && mine) this.echoWas = { fb: e.fb.gain.value, d: e.d.delayTime.value }; if (e) { e.fb.gain.setTargetAtTime(0.62, n, 0.05); e.d.delayTime.setTargetAtTime(Math.min(1.5, beat), n, 0.05) }
      dry.setTargetAtTime(0, n + 0.15, 0.25); dry.setTargetAtTime(1, n + 3.4, 0.15); end(4000); return 4
    }
    if (name === 'filterDown') { // 8 วิ: ทุ้มลงเหมือนอยู่ใต้น้ำ 4 วิ แล้วค่อยๆ ใสกลับ 4 วิ
      lp.setValueAtTime(20000, n); lp.exponentialRampToValueAtTime(380, n + 4); lp.exponentialRampToValueAtTime(20000, n + 8); end(8100); return 8
    }
    if (name === 'filterUp') { // 8 วิ: บางลงเหลือแต่แหลม แล้วกลับ
      hp.setValueAtTime(10, n); hp.exponentialRampToValueAtTime(1800, n + 4); hp.exponentialRampToValueAtTime(10, n + 8); end(8100); return 8
    }
    if (name === 'drop') { // 4 วิ: ตัดเบส/กลอง (ไฮพาส) แล้วกระแทกกลับ
      hp.setTargetAtTime(420, n, 0.04); hp.setValueAtTime(420, n + 3.95); hp.linearRampToValueAtTime(10, n + 4.0); end(4100); return 4
    }
    if (name === 'buildup') { // 8 วิ: ไต่ขึ้น (ไฮพาส + ก้อง) แล้วปล่อย Drop
      this.tempFx('reverb', 0.8)
      hp.setValueAtTime(10, n); hp.exponentialRampToValueAtTime(1500, n + 7.6); hp.setValueAtTime(1500, n + 7.6); hp.linearRampToValueAtTime(10, n + 8)
      end(8100); return 8
    }
    if (name === 'stutter') { // 2 วิ: เสียงสะดุดเป็นจังหวะ (ครึ่งจังหวะ)
      const step = Math.max(0.08, beat / 2)
      for (let t = 0; t < 2; t += step) { g.setTargetAtTime(1, n + t, 0.004); g.setTargetAtTime(0, n + t + step * 0.55, 0.004) }
      g.setTargetAtTime(1, n + 2, 0.01); end(2100); return 2
    }
    if (name === 'roll') { // กดค้าง/สูงสุด 2 วิ: วนท่อนสั้น (ดีเลย์ป้อนกลับเต็ม ตัดเสียงใหม่เข้า)
      const ctx = this.ctx, d = ctx.createDelay(2), fb = ctx.createGain(), inG = ctx.createGain(), wet = ctx.createGain()
      const len = Math.max(0.12, Math.min(1, beat / 2)); d.delayTime.value = len; fb.gain.value = 0.98; inG.gain.value = 1; wet.gain.value = 0
      this.sendBus.connect(inG); inG.connect(d); d.connect(fb); fb.connect(d); d.connect(wet); wet.connect(this.output)
      inG.gain.setValueAtTime(1, n); inG.gain.setValueAtTime(0, n + len) // จับท่อนเดียวแล้ววน
      wet.gain.setTargetAtTime(1, n + len, 0.01); dry.setTargetAtTime(0, n + len, 0.01)
      this.roll = { stop: () => { this.ramp(wet.gain, 0, 0.03); this.ramp(dry, 1, 0.03); setTimeout(() => { try { this.sendBus.disconnect(inG) } catch { /* ไม่เป็นไร */ } for (const x of [d, fb, inG, wet]) { try { x.disconnect() } catch { /* ไม่เป็นไร */ } } }, 300) } }
      end(2000); return 2
    }
    this.djName = ''
    return 0
  }
}

