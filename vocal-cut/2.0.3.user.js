// ==UserScript==
// @name         Vocal Cut · ตัดเสียงร้อง YouTube (iPad)
// @description  ตัดเสียงร้องในคลิป YouTube แบบสด ปุ่ม 0% / 25% / 100% แบบกล่อง T300 — ไม่ใช้ AI เบามาก ใช้กับ iPad รุ่นไม่แรงได้
// @version      2.0.3
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @match        https://music.youtube.com/*
// @run-at       document-idle
// @inject-into  content
// @noframes
// @updateURL    https://pofos009-cloud.github.io/stem-studio-ipad/vocal-cut/vocal-cut.user.js
// @downloadURL  https://pofos009-cloud.github.io/stem-studio-ipad/vocal-cut/vocal-cut.user.js
// ==/UserScript==
// สร้างด้วย tools/make-ipad.py จาก extension/content.js (ห้ามแก้ตรงนี้)
// Vocal Cut บน YouTube — ปุ่มเปิดแผง + แผงตัดเสียงร้อง (สูตรเดียวกับ engine/dsp.py แต่ใช้โหนด Web Audio ล้วน ไม่ต้องใช้ worklet)
(() => {
  if (window.__vocalCut) return
  window.__vocalCut = true
  const api = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id ? chrome : null
  const P = { on: false, level: 0, bass_keep: true, cutoff: 150, treble_keep: true, treble: 9000, mode: api ? 'ai' : 't300', strength: 1, res: 'normal', mono: false, gain_db: 0, auto: true, tab: 'cut', open: false }
  let bypass = false

  // ---------- เก็บค่า ----------
  const store = {
    async load() {
      try {
        const r = api ? await api.storage.local.get('vc') : { vc: JSON.parse(localStorage.vcExt || 'null') }
        if (r && r.vc) Object.assign(P, r.vc)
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
      const mix = g(), auto = g()
      merge.connect(out); out.connect(mix); mix.connect(auto); auto.connect(lim); lim.connect(c.destination)
      const spOut = g(0); spOut.connect(mix)
      const anOut = c.createAnalyser(); anOut.fftSize = 2048; mix.connect(anOut) // วัดความดังหลังตัด → ชดเชยอัตโนมัติ
      const an = c.createAnalyser(); an.fftSize = 1024; inp.connect(an) // ตรวจว่าได้เสียงคลิปจริงไหม
      this.nodes = { inp, LL, RL, LR, RR, lowL, lowR, bq1, bq2, hiL, hiR, hq1, hq2, out, an, spOut, auto, anOut, mix, lim }
      this.buildSpectral()
      // ถ้าเสียงยังไม่เริ่ม (เบราว์เซอร์รอการคลิก) คลิก/กดปุ่มใดๆ บนหน้าจะปลุกให้ทำงาน
      const wake = () => { if (c.state !== 'running') c.resume().catch(() => {}) }
      document.addEventListener('pointerdown', wake, true)
      document.addEventListener('keydown', wake, true)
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
        s.connect(this.nodes.inp)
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
    pages: new Map(), blocks: new Map(), streams: new Map(), inflight: 0,
    nodes: new Map(), anchor: null, gV: null, gM: null, cover: false, err: '', done: 0, listening: false,
  }
  window.__vcAI = AIX; window.__vcA = A // ใช้ตรวจในโลกแยกของส่วนเสริม (หน้า YouTube มองไม่เห็น)
  const b64e = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s) }
  const b64d = (str) => { const s = atob(str), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer }
  const aiMsg = (m) => new Promise((ok) => { try { api.runtime.sendMessage(Object.assign({ type: 'vc-ai' }, m), (r) => ok(r || { ok: false, error: api.runtime.lastError && api.runtime.lastError.message })) } catch (e) { ok({ ok: false, error: String(e) }) } })
  function aiWanted() { return !!api && P.on && P.mode === 'ai' }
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
      let p = AIX.pages.get(pg)
      if (!p) { p = { L: new Float32Array(R), R: new Float32Array(R), f: new Uint8Array(R / 960) }; AIX.pages.set(pg, p) }
      const len = Math.min(n - i, R - o)
      p.L.set(planes[0].subarray(i, i + len), o); p.R.set(planes[1].subarray(i, i + len), o)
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
      if (p) { L.set(p.L.subarray(o, o + len), i); Rr.set(p.R.subarray(o, o + len), i) }
      i += len
    }
    return [L, Rr]
  }
  // ---- แกะ WebM/Opus ที่ดักได้ → PCM ----
  function aiFeed(sbId, s, it) {
    if (s.ms !== AIX.ms) return
    let st = AIX.streams.get(sbId)
    if (!st) {
      if (!/webm/i.test(s.mime) || !/opus/i.test(s.mime)) { AIX.err = 'คลิปนี้ไม่ใช่เสียง Opus — ใช้แบบ T300 แทน'; return }
      st = { demux: new AIX.mods.WebmDemuxer(), dec: null, cfg: null, configured: false }
      st.dec = new AIX.mods.OpusDecoder((ts, planes) => aiWrite(ts, planes), () => {})
      AIX.streams.set(sbId, st)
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
    if (!AIX.mods) {
      const [w, d] = await Promise.all([import(api.runtime.getURL('lib/webm.js')), import(api.runtime.getURL('lib/decoder.js'))])
      AIX.mods = { WebmDemuxer: w.WebmDemuxer, OpusDecoder: d.OpusDecoder }
    }
    const cap = window.__vcCap
    if (!cap) { AIX.err = 'โหลดหน้าใหม่ (F5) เพื่อเปิดโหมด AI'; return false }
    const ms = cap.msUrls.get(v.src)
    if (ms == null) return false
    if (ms !== AIX.ms) {
      AIX.cache = AIX.cache || new Map()
      if (AIX.ms != null) AIX.cache.set(AIX.ms, { pages: AIX.pages, blocks: AIX.blocks, streams: AIX.streams })
      const old = AIX.cache.get(ms)
      aiStop(); AIX.ms = ms
      for (const st of (old ? old.streams : AIX.streams).values()) { try { st.dec && st.dec.close() } catch { /* ไม่เป็นไร */ } }
      AIX.pages = old ? old.pages : new Map(); AIX.blocks = old ? old.blocks : new Map(); AIX.streams = new Map()
      if (old) AIX.cache.delete(ms)
      for (const [sb, s] of cap.streams) if (s.ms === ms) for (const it of s.items) aiFeed(sb, s, it) // ย้อนป้อนที่โหลดมาแล้ว (รวมช่วงที่โหลดระหว่างโฆษณา)
      while (AIX.cache.size > 1) AIX.cache.delete(AIX.cache.keys().next().value) // เก็บคลิปก่อนหน้าไว้ 1 คลิป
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
  // ---- เล่นให้ตรงกับภาพ ----
  function aiStop() {
    for (const ns of AIX.nodes.values()) ns.forEach((s) => { try { s.stop() } catch { /* ไม่เป็นไร */ } })
    AIX.nodes.clear(); AIX.anchor = null
  }
  function aiGains() {
    if (!AIX.gV) return
    const t = A.ctx.currentTime, v = A.el
    const vol = v ? (v.muted ? 0 : v.volume) : 1 // ตามระดับเสียงของ YouTube (แถบเสียง + ปรับความดังอัตโนมัติ) เหมือนเสียงคลิปจริง
    AIX.gV.gain.setTargetAtTime((bypass ? 1 : P.level) * vol, t, 0.01)
    AIX.gM.gain.setTargetAtTime(vol, t, 0.01)
  }
  function aiSetCover(c) {
    if (AIX.cover === c && A.nodes) return
    AIX.cover = c; A.aiCover = c
    if (A.nodes) A.nodes.mix.gain.setTargetAtTime(c ? 0 : 1, A.ctx.currentTime, 0.008) // เสียงจากวิดีโอ (สำรองแบบ T300) ปิดเมื่อ AI มีท่อนนี้
  }
  async function aiTick() {
    if (!aiWanted() || !A.ctx || !A.nodes) { if (AIX.nodes.size || AIX.cover) { aiStop(); aiSetCover(false) } return }
    aiPing()
    const v = A.el
    if (!v || !AIX.server) { aiStop(); aiSetCover(false); return }
    if (document.querySelector('#movie_player.ad-showing, #movie_player.ad-interrupting')) { aiStop(); aiSetCover(false); return } // โฆษณา: ไม่แยก ไม่ทิ้งงานของเพลง
    if (!(await aiEnsure(v))) { aiStop(); aiSetCover(false); return }
    if (!AIX.gV) { AIX.gV = A.ctx.createGain(); AIX.gM = A.ctx.createGain(); AIX.gV.connect(A.nodes.lim); AIX.gM.connect(A.nodes.lim) }
    aiGains()
    AIX.dur = Number.isFinite(v.duration) ? v.duration : 0
    if (!AIX.dur) return
    const B = AIX.B, T = v.currentTime, k0 = Math.floor(T / B)
    // ขอแยกท่อนข้างหน้า (ใกล้สุดก่อน) ทีละไม่เกิน 2 งาน
    for (let k = k0; k <= k0 + 12 && k * B < AIX.dur && AIX.inflight < 2; k++) {
      const b = AIX.blocks.get(k)
      if (b && (b.st !== 'err' || Date.now() - b.at < 3000)) continue
      const w1 = Math.min(AIX.dur, (k + 1) * B + AIX.M)
      if (aiCovered(Math.max(0, k * B - AIX.M), w1)) aiRequest(k)
    }
    const ad = document.querySelector('#movie_player.ad-showing')
    if (v.paused || v.seeking || v.playbackRate !== 1 || ad) { aiStop(); aiSetCover(!!(AIX.blocks.get(k0) || {}).v && !ad); return }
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
      const b = AIX.blocks.get(k)
      if (!b || !b.v || AIX.nodes.has(k)) continue
      let when = AIX.anchor.ct + (k * B - AIX.anchor.vt), inside = 0
      if (when < now + 0.02) { inside = now + 0.02 - when; when = now + 0.02 }
      if (inside >= b.v.duration) continue
      const ns = [[b.v, AIX.gV], [b.m, AIX.gM]].map(([buf, g]) => { const s = A.ctx.createBufferSource(); s.buffer = buf; s.connect(g); s.start(when, inside); return s })
      ns.when = when; AIX.nodes.set(k, ns)
    }
    for (const k of AIX.nodes.keys()) if (k < k0 - 1) AIX.nodes.delete(k)
    const cur = AIX.nodes.has(k0) && AIX.anchor && now >= AIX.anchor.ct
    aiSetCover(!!cur)
    for (const k of AIX.blocks.keys()) if (k < k0 - 3) AIX.blocks.delete(k) // ท่อนที่ผ่านไปแล้ว คืนหน่วยความจำ (เลื่อนย้อนกลับก็แยกใหม่ได้)
  }
  if (api) setInterval(() => { aiTick().catch((e) => { AIX.err = 'AI: ' + (e.message || e) }) }, 120)
  function aiStatus() {
    if (!api) return ''
    if (!AIX.server) return '⚠ ยังไม่ได้เปิด "Vocal Cut AI (iPad)" ในคอม — ดับเบิลคลิกไอคอนบนเดสก์ท็อป (ระหว่างนี้ใช้แบบ T300)'
    if (AIX.err) return AIX.err
    const v = A.el, B = AIX.B
    if (!v || !AIX.dur) return '🤖 AI พร้อม (' + (AIX.server.backend || '') + ')'
    let ahead = 0
    for (let k = Math.floor(v.currentTime / B); AIX.blocks.get(k) && AIX.blocks.get(k).v; k++) ahead++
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
    place()
    if (shown) paintStatus()
  }, 1000)

  // ชดเชยความดังอัตโนมัติ: ตัดเสียงกลางแล้วเพลงเบาลง → ดันกลับให้ดังใกล้ต้นฉบับ (สูงสุด +9 dB) ดนตรีจะไม่จมหาย
  let bi = null, bo = null, autoDb = 0
  setInterval(() => {
    const n = A.nodes; if (!n || !A.ctx) return
    let want = 0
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
  .msel { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 8px; } .msel .ai { grid-column: 1 / -1; } .msel.noai .ai { display: none; }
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
  [hidden] { display: none !important; }
  `
  const HTML = `
  <div class="wrap">
    <button class="launch" id="launch" title="เปิดแผงตัดเสียงร้อง"><img id="lico" alt="">ตัดเสียงร้อง</button>
    <div class="panel" id="panel">
      <header class="top" id="drag">
        <div class="brand"><span>🎤</span><b>ตัดเสียงร้อง</b><small>Vocal Cut</small></div>
        <button class="icon" id="close" title="ซ่อนแผง (เสียงยังตัดต่อ)">✕</button>
      </header>
      <main>
        <button class="power" id="power"><span class="power-ico">⏻</span>
          <span class="power-txt"><b id="pT">เปิดตัดเสียงร้อง</b><small id="pS">ตัดเสียงร้องของคลิปนี้</small></span></button>
        <div class="notice err" id="err" hidden></div>
        <div class="tabs"><button class="tab" data-tab="cut">🎚 ตัดเสียง</button><button class="tab" data-tab="tune">🔧 ปรับแต่ง</button></div>
        <section id="tCut" class="card">
          <div class="msel">
            <button class="ms ai" data-m="ai"><b>🤖 AI (แยกจริง)</b><small>ใช้การ์ดจอในคอม ดนตรีครบ</small></button>
            <button class="ms" data-m="t300"><b>⚡ T300</b><small>เบาเครื่อง ไม่ใช้ AI</small></button>
            <button class="ms" data-m="fine"><b>✨ ละเอียด</b><small>ตัดเบา เก็บดนตรีกลาง</small></button>
          </div>
          <div class="hint" id="aiSt" hidden></div>
          <div class="modes">
            <button class="mode" data-lv="0"><b>0%</b><small>ตัดเต็มที่</small></button>
            <button class="mode" data-lv="25"><b>25%</b><small>เหลือเบาๆ</small></button>
            <button class="mode" data-lv="100"><b>100%</b><small>ไม่ตัด</small></button>
            <button class="mbtn" id="m" title="สลับ 0% → 25% → 100% (Alt+V)">M</button>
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
          <div class="opt first" style="margin-top:6px"><label>เสียงร้องที่เหลือ</label><span class="val" id="vL">0%</span>
            <input class="full" type="range" id="rL" min="0" max="100" step="1"></div>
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
        <button class="wide" id="best" title="T300 · เก็บเบส 150 Hz · เก็บแหลม 9 kHz · ดัง 0 dB">🎯 ใช้ค่าที่จูนแล้ว</button>
        <div class="st"><span id="sV">–</span><span id="sLat"></span></div>
        <div class="hint">ตัดได้เฉพาะเสียงที่อยู่ “ตรงกลาง” — เสียงก้อง/ประสานกว้างๆ จะเหลืออยู่บ้าง · ถ้าเปิด “แยกเสียง (Stem Studio)” ในคลิปเดียวกัน ให้ใช้ทีละตัว</div>
      </main>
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
  if (api) $('lico').src = api.runtime.getURL('icons/32.png'); else $('lico').hidden = true
  let shown = false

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
    root.querySelector('.msel').classList.toggle('noai', !api)
    $('rngBox').hidden = P.mode === 'ai'
    $('aiSt').hidden = P.mode !== 'ai'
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
    paintStatus()
  }
  function paintStatus() {
    if (P.mode === 'ai' && $('aiSt')) $('aiSt').textContent = aiStatus()
    $('err').hidden = !A.err; $('err').textContent = A.err
    const v = findVideo()
    $('sV').textContent = !A.ctx ? 'ยังไม่ได้ต่อเสียง' : A.srcs.has(v) ? '🟢 ต่อเสียงคลิปแล้ว' : '⚪ ไม่พบวิดีโอ'
    const l = A.latency(); $('sLat').textContent = l != null ? `หน่วงเพิ่ม ≈ ${l} ms` : ''
  }
  function change(save = true) { A.apply(); if (typeof aiGains === 'function') aiGains(); render(); if (save) store.save() }
  function setLevel(v) { P.level = Math.max(0, Math.min(1, v)); change() }
  function cycle() { const lv = Math.round(P.level * 100); setLevel(lv === 0 ? 0.25 : lv === 25 ? 1 : 0) }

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
  $('best').onclick = () => { Object.assign(P, { mode: api ? 'ai' : 't300', bass_keep: true, cutoff: 150, treble_keep: true, treble: 9000, strength: 1, gain_db: 0, mono: false, res: 'normal' }); change() }
  $('rS').oninput = (e) => { P.strength = e.target.value / 100; change() }
  root.querySelectorAll('.ms').forEach((m) => m.onclick = () => { P.mode = m.dataset.m; change() })
  $('rT').oninput = (e) => { P.treble = +e.target.value; change() }
  root.querySelectorAll('.tab').forEach((t) => t.onclick = () => { P.tab = t.dataset.tab; change() })
  const ab = $('ab')
  const abSet = (on) => { if (bypass === on) return; bypass = on; ab.classList.toggle('held', on); A.apply(); aiGains() }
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
    $('launch').style.display = !shown && onWatch && !document.fullscreenElement ? 'block' : 'none'
  }
  if (api) api.runtime.onMessage.addListener((m) => { if (m && m.type === 'vc-toggle-panel') show(!shown) })

  store.load().then(() => { render(); if (P.open) show(true); place() })
})()
