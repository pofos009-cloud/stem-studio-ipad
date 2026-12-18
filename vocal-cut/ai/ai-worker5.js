// AI ตัวเบา: Spleeter 2 stems (Deezer, MIT) รันด้วย ONNX Runtime Web (Microsoft, MIT) บนซีพียูแกนเดียว ไม่ใช้การ์ดจอ
// รับเสียงสเตอริโอยาวไม่เกิน ~11.8 วิ → คืน "เสียงร้อง" ที่อัตราสุ่มเดิม (ดนตรี = ต้นฉบับ − เสียงร้อง ทำฝั่งผู้เรียก จึงไม่เสียรายละเอียด)
import * as ort from './vendor/ort.wasm.min.mjs'
ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href
ort.env.wasm.numThreads = 1
const N = 4096, HOP = 1024, T = 512, F = 1024, H = N / 2, PAD = N - HOP
const MODELS = ['v', 'a'], SIZE = [19681017, 19681024]
let sess = null, loading = null

async function getModel(name, onBytes, size) {
  const url = new URL('./models/' + name + '.onnx', import.meta.url).href
  let cache = null
  try { cache = await caches.open('vc-ai-1'); const hit = await cache.match(url); if (hit) { const b = new Uint8Array(await hit.arrayBuffer()); onBytes(b.length); return b } } catch { cache = null }
  const r = await fetch(url)
  if (!r.ok) throw new Error('โหลดโมเดลไม่ได้ (' + r.status + ')')
  const rd = r.body.getReader(), parts = []
  let n = 0
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onBytes(value.length) }
  const all = new Uint8Array(n); let o = 0
  for (const p of parts) { all.set(p, o); o += p.length }
  if (n !== (size || SIZE[MODELS.indexOf(name)])) throw new Error('ไฟล์โมเดลไม่ครบ')
  if (cache) cache.put(url, new Response(all)).catch(() => {})
  return all
}
async function load() {
  if (sess) return sess
  return loading || (loading = (async () => {
    let got = 0, last = 0
    const total = SIZE[0] + SIZE[1], s = []
    for (const m of MODELS) {
      const b = await getModel(m, (n) => { got += n; const p = Math.round(got / total * 100); if (p !== last) { last = p; postMessage({ t: 'prog', p }) } })
      s.push(await ort.InferenceSession.create(b, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }))
    }
    sess = s; postMessage({ t: 'ready' }); return s
  })().catch((e) => { loading = null; throw e }))
}

// ---- FFT 4096 (ซ้าย+ขวาพร้อมกันในรอบเดียว) ----
const win = new Float64Array(N), rev = new Uint16Array(N), tw = []
for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < 12; b += 2) r |= ((i >> b) & 3) << (10 - b); rev[i] = r; win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N) }
for (let len = 4; len <= N; len *= 4) { const q = len / 4, t = new Float64Array(q * 6); for (let j = 0; j < q; j++) for (let m = 1; m <= 3; m++) { t[j * 6 + m * 2 - 2] = Math.cos(2 * Math.PI * j * m / len); t[j * 6 + m * 2 - 1] = -Math.sin(2 * Math.PI * j * m / len) } tw.push(t) }
function fft(re, im, inv) { // 4096 จุด ฐาน 4 (เร็วกว่าฐาน 2) · ย้อนกลับ = สลับจริง/จินตภาพ
  if (inv) { const t = re; re = im; im = t }
  for (let i = 0; i < N; i++) { const j = rev[i]; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t } }
  for (let s = 0, q = 1; q < N; q *= 4, s++) {
    const t = tw[s], len = q * 4
    for (let a = 0; a < N; a += len) for (let j = 0, w = 0; j < q; j++, w += 6) {
      const i0 = a + j, i1 = i0 + q, i2 = i1 + q, i3 = i2 + q
      const x1 = re[i1] * t[w] - im[i1] * t[w + 1], y1 = re[i1] * t[w + 1] + im[i1] * t[w], x2 = re[i2] * t[w + 2] - im[i2] * t[w + 3], y2 = re[i2] * t[w + 3] + im[i2] * t[w + 2], x3 = re[i3] * t[w + 4] - im[i3] * t[w + 5], y3 = re[i3] * t[w + 5] + im[i3] * t[w + 4]
      const x0 = re[i0], y0 = im[i0], ax = x0 + x2, ay = y0 + y2, bx = x0 - x2, by = y0 - y2, cx = x1 + x3, cy = y1 + y3, dx = x1 - x3, dy = y1 - y3
      re[i0] = ax + cx; im[i0] = ay + cy; re[i1] = bx + dy; im[i1] = by - dx; re[i2] = ax - cx; im[i2] = ay - cy; re[i3] = bx - dy; im[i3] = by + dx
    }
  }
}
// ---- แปลงอัตราสุ่ม 48k ↔ 44.1k (sinc 32 จุด) ----
const gcd = (a, b) => b ? gcd(b, a % b) : a
const banks = new Map()
function resample(x, from, to, nOut) {
  if (from === to) return x.slice(0, nOut)
  const g = gcd(from, to), L = to / g, M = from / g, K = 32, key = from + '>' + to
  let bank = banks.get(key)
  if (!bank) {
    bank = new Float32Array(L * K); const fc = Math.min(1, to / from) * 0.96
    for (let p = 0; p < L; p++) {
      let sum = 0
      for (let k = 0; k < K; k++) { const d = k - K / 2 + 1 - p / L, u = d / (K / 2); const w = Math.abs(u) >= 1 ? 0 : 0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u); const z = Math.PI * d * fc; const v = (Math.abs(z) < 1e-9 ? 1 : Math.sin(z) / z) * w; bank[p * K + k] = v; sum += v }
      for (let k = 0; k < K; k++) bank[p * K + k] /= sum
    }
    banks.set(key, bank)
  }
  const y = new Float32Array(nOut), n = x.length
  for (let i = 0; i < nOut; i++) {
    const num = i * M, i0 = Math.floor(num / L) - K / 2 + 1, p = (num % L) * K
    let s = 0
    if (i0 >= 0 && i0 + K <= n) for (let k = 0; k < K; k += 4) s += x[i0 + k] * bank[p + k] + x[i0 + k + 1] * bank[p + k + 1] + x[i0 + k + 2] * bank[p + k + 2] + x[i0 + k + 3] * bank[p + k + 3]
    else for (let k = 0; k < K; k++) { const j = i0 + k; if (j >= 0 && j < n) s += x[j] * bank[p + k] }
    y[i] = s
  }
  return y
}

const A = new Float64Array(N), B = new Float64Array(N), hyp = (a, b) => Math.sqrt(a * a + b * b)
let how = '', vr = 0 // ท่อนนี้ประหยัดแบบไหน
async function separate(L0, R0, rate, mode) { // mode: fast (2.3) · fine (2.4) · smart = fast + เก็บเศษ · clean = fine + เก็บเศษเข้ม
  const fine = mode === 'fine' || mode === 'clean', clean = mode === 'smart' ? 1 : mode === 'clean' ? 2 : 0
  const [sv, sa] = await load()
  const n0 = L0.length, n = Math.min(Math.ceil(n0 * 44100 / rate), T * HOP - PAD)
  const L = resample(L0, rate, 44100, n), R = resample(R0, rate, 44100, n)
  const frames = Math.min(T, Math.ceil((n + PAD) / HOP)), W = H + 1
  const lr = new Float32Array(frames * W), li = new Float32Array(frames * W), rr = new Float32Array(frames * W), ri = new Float32Array(frames * W)
  const mag = new Float32Array(2 * T * F), off = T * F
  for (let t = 0; t < frames; t++) {
    const s0 = t * HOP - PAD, o = t * W
    for (let i = 0; i < N; i++) { const j = s0 + i, ok = j >= 0 && j < n; A[i] = ok ? L[j] * win[i] : 0; B[i] = ok ? R[j] * win[i] : 0 }
    fft(A, B, false)
    for (let k = 0; k <= H; k++) {
      const q = (N - k) & (N - 1)
      lr[o + k] = (A[k] + A[q]) / 2; li[o + k] = (B[k] - B[q]) / 2; rr[o + k] = (B[k] + B[q]) / 2; ri[o + k] = (A[q] - A[k]) / 2
      if (k < F) { mag[t * F + k] = hyp(lr[o + k], li[o + k]); mag[off + t * F + k] = hyp(rr[o + k], ri[o + k]) }
    }
  }
  let pw = 0
  for (let i = 0; i < n; i++) { const a = L[i], b = R[i]; pw += a * a + b * b }
  if (pw / n < 1e-9) { how = 'เงียบ'; return [new Float32Array(n0), new Float32Array(n0)] }
  const x = new ort.Tensor('float32', mag, [2, 1, T, F])
  const run = async (s) => { const r = await s.run({ x }), y = r.y, d = y.data.slice(); y.dispose && y.dispose(); return d }
  const V = await run(sv)
  let ev = 0, em = 0
  for (let i = 0; i < 2 * off; i++) { ev += V[i] * V[i]; em += mag[i] * mag[i] }
  vr = ev / (em + 1e-12)
  const none = mode !== 'fine' && mode !== 'clean' && vr < 0.0012 // แทบไม่มีเสียงร้องเลยทั้งท่อน → ไม่ต้องรันตัวที่สอง
  how = none ? 'ไม่มีคนร้อง' : ''
  const M = none ? mag.slice() : await run(sa)
  // โหมดละเอียด: ฟังอีกมุม (กลาง / ข้าง) แล้วแต่ละความถี่เลือกผลที่เสียงร้องเหลือน้อยกว่า
  let V2 = null, M2 = null
  if (fine) {
    for (let t = 0; t < frames; t++) for (let k = 0; k < F; k++) {
      const i = t * W + k
      mag[t * F + k] = hyp(lr[i] + rr[i], li[i] + ri[i]) / 2; mag[off + t * F + k] = hyp(lr[i] - rr[i], li[i] - ri[i]) / 2
    }
    V2 = await run(sv); M2 = await run(sa)
  }
  const oL = new Float64Array(T * HOP + N), oR = new Float64Array(T * HOP + N)
  const mk = (c, t, buf, V, M) => { // สัดส่วนเสียงร้องต่อความถี่ · สูงกว่า 11 kHz (โมเดลไม่เห็น) ใช้ค่าเฉลี่ยช่วงบนสุด
    const o = c * off + t * F; let hi = 0
    for (let k = 0; k < F; k++) { let v = V[o + k], m = M[o + k]; v *= Math.sqrt(v); m *= Math.sqrt(m); buf[k] = v / (v + m + 1e-10); /* ยกกำลัง 1.5: เสียงร้องเหลือน้อยลง ดนตรีเท่าเดิม (วัดกับเพลงไทย 4 เพลง) */ if (k >= F - 128) hi += buf[k] }
    buf.fill(hi / 128, F)
  }
  // ดนตรีต่อความถี่ (ซ้าย/ขวา) + สัดส่วนเสียงร้อง r
  const E = [lr, li, rr, ri].map((a) => a.slice()), r = [new Float32Array(frames * W), new Float32Array(frames * W)]
  const m0 = new Float32Array(W), m1 = new Float32Array(W), n0_ = new Float32Array(W), n1_ = new Float32Array(W)
  for (let t = 0; t < frames; t++) {
    mk(0, t, m0, V, M); mk(1, t, m1, V, M)
    if (fine) { mk(0, t, n0_, V2, M2); mk(1, t, n1_, V2, M2) }
    const o = t * W
    for (let k = 0; k <= H; k++) {
      const i = o + k, p = lr[i], q = li[i], u = rr[i], z = ri[i], e = 1 - m0[k], f = 1 - m1[k]
      let a = p * e, b = q * e, c = u * f, d = z * f, ra = m0[k], rb = m1[k]
      if (fine) { // เลือกมุมที่เสียงร้องเหลือน้อยกว่า
        const g = 1 - n0_[k], h = 1 - n1_[k], mr = (p + u) / 2 * g, mi = (q + z) / 2 * g, sr = (p - u) / 2 * h, si = (q - z) / 2 * h
        const x1 = mr + sr, y1 = mi + si, x2 = mr - sr, y2 = mi - si, l1 = x1 * x1 + y1 * y1, l2 = x2 * x2 + y2 * y2
        if (l1 < a * a + b * b) { a = x1; b = y1; ra = 1 - Math.sqrt(l1 / (p * p + q * q + 1e-18)) }
        if (l2 < c * c + d * d) { c = x2; d = y2; rb = 1 - Math.sqrt(l2 / (u * u + z * z + 1e-18)) }
      }
      E[0][i] = a; E[1][i] = b; E[2][i] = c; E[3][i] = d; r[0][i] = ra; r[1][i] = rb
    }
  }
  if (clean) for (let c = 0; c < 2; c++) { // เก็บเศษเสียงร้อง: ดูความถี่/เวลารอบข้าง ถ้ารอบๆ เป็นเสียงร้อง จุดนี้ก็น่าจะเป็นเศษของมัน (ไม่ต้องรัน AI เพิ่ม)
    const x = r[c], X = E[2 * c], Y = E[2 * c + 1], mx = new Float32Array(W), av = new Float32Array(W), cl = (t) => Math.max(0, Math.min(frames - 1, t)) * W
    for (let t = 0; t < frames; t++) {
      const a = cl(t - 2), b = cl(t - 1), d = t * W, e = cl(t + 1), f = cl(t + 2)
      for (let k = 0; k < W; k++) { mx[k] = Math.max(x[b + k], x[d + k], x[e + k]); av[k] = (x[a + k] + x[b + k] + x[d + k] + x[e + k] + x[f + k]) / 5 }
      for (let k = 0; k < W; k++) {
        const l = k ? k - 1 : 0, h = k < H ? k + 1 : H, top = Math.max(mx[l], mx[k], mx[h]), q = Math.max(x[d + k], clean === 2 ? top : (top + (av[l] + av[k] + av[h]) / 3) / 2)
        const g = Math.max(0, Math.min(1, (1 - q) / 0.8)); X[d + k] *= g; Y[d + k] *= g
      }
    }
  }
  for (let t = 0; t < frames; t++) {
    const o = t * W
    for (let k = 0; k <= H; k++) {
      const i = o + k, a = lr[i] - E[0][i], b = li[i] - E[1][i], c = rr[i] - E[2][i], d = ri[i] - E[3][i] // เสียงร้อง = ต้นฉบับ − ดนตรี
      A[k] = a - d; B[k] = b + c
      if (k > 0 && k < H) { A[N - k] = a + d; B[N - k] = c - b }
    }
    fft(A, B, true)
    const s0 = t * HOP
    for (let i = 0; i < N; i++) { const w = win[i] / (1.5 * N); oL[s0 + i] += A[i] * w; oR[s0 + i] += B[i] * w }
  }
  const cut = (y) => Float32Array.from(y.subarray(PAD, PAD + n))
  return [resample(cut(oL), 44100, rate, n0), resample(cut(oR), 44100, rate, n0)]
}

// ---- 6 แทรค: แยก "ดนตรี" (ตัดเสียงร้องออกแล้ว) เป็น กลอง / เบส / เปียโน / อื่นๆ ด้วย Spleeter 5 stems (Deezer, MIT) ย่อน้ำหนักเป็น int8 ----
const M6 = ['piano', 'drums', 'bass', 'other'], SIZE6 = 9873289
let sess6 = null, load6P = null
function load6() {
  return load6P || (load6P = (async () => {
    let got = 0, last = 0
    const s = []
    for (const m of M6) {
      const b = await getModel('s5-' + m, (n) => { got += n; const p = Math.round(got / (4 * SIZE6) * 100); if (p !== last) { last = p; postMessage({ t: 'prog6', p }) } }, SIZE6)
      s.push(await ort.InferenceSession.create(b, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }))
    }
    sess6 = s; postMessage({ t: 'ready6' }); return s
  })().catch((e) => { load6P = null; throw e }))
}
async function stems(L0, R0, rate) { // คืน [กลองL, กลองR, เบสL, เบสR, เปียโนL, เปียโนR] (อื่นๆ = ดนตรี − สามอย่างนี้)
  const ss = await load6()
  const n0 = L0.length, n = Math.min(Math.ceil(n0 * 44100 / rate), T * HOP - PAD), L = resample(L0, rate, 44100, n), R = resample(R0, rate, 44100, n)
  const frames = Math.min(T, Math.ceil((n + PAD) / HOP)), W = H + 1, off = T * F, mag = new Float32Array(2 * off)
  const re = new Float32Array(frames * N), im = new Float32Array(frames * N) // ซ้าย + i·ขวา
  for (let t = 0; t < frames; t++) {
    const s0 = t * HOP - PAD, o = t * N
    for (let i = 0; i < N; i++) { const j = s0 + i, ok = j >= 0 && j < n; A[i] = ok ? L[j] * win[i] : 0; B[i] = ok ? R[j] * win[i] : 0 }
    fft(A, B, false); re.set(A, o); im.set(B, o)
    for (let k = 0; k < F; k++) { const q = (N - k) & (N - 1); mag[t * F + k] = hyp(A[k] + A[q], B[k] - B[q]) / 2; mag[off + t * F + k] = hyp(B[k] + B[q], A[q] - A[k]) / 2 }
  }
  const x = new ort.Tensor('float32', mag, [1, 2, T, F]), Y = []
  for (const s of ss) { const r = await s.run({ x }); Y.push(r.y.data.slice()); r.y.dispose && r.y.dispose() }
  for (let i = 0; i < 2 * off; i++) { // softmax
    const a = Y[0][i], b = Y[1][i], c = Y[2][i], d = Y[3][i], m = Math.max(a, b, c, d), p = Math.exp(a - m), q = Math.exp(b - m), u = Math.exp(c - m), z = p + q + u + Math.exp(d - m)
    Y[0][i] = p / z; Y[1][i] = q / z; Y[2][i] = u / z
  }
  const out = [], g0 = new Float32Array(W), g1 = new Float32Array(W)
  for (const id of [1, 2, 0]) {
    const oL = new Float64Array(T * HOP + N), oR = new Float64Array(T * HOP + N), G = Y[id]
    for (let t = 0; t < frames; t++) {
      for (const [g, o] of [[g0, t * F], [g1, off + t * F]]) { let hi = 0; for (let k = 0; k < F; k++) { g[k] = G[o + k]; if (k >= F - 128) hi += g[k] } g.fill(hi / 128, F) }
      const o = t * N
      for (let k = 0; k <= H; k++) {
        const q = (N - k) & (N - 1), ar = re[o + k], ai = im[o + k], br = re[o + q], bi = im[o + q]
        const a = (ar + br) / 2 * g0[k], b = (ai - bi) / 2 * g0[k], c = (ai + bi) / 2 * g1[k], d = (br - ar) / 2 * g1[k]
        A[k] = a - d; B[k] = b + c
        if (k > 0 && k < H) { A[N - k] = a + d; B[N - k] = c - b }
      }
      fft(A, B, true)
      const s0 = t * HOP
      for (let i = 0; i < N; i++) { const w = win[i] / (1.5 * N); oL[s0 + i] += A[i] * w; oR[s0 + i] += B[i] * w }
    }
    for (const y of [oL, oR]) out.push(resample(Float32Array.from(y.subarray(PAD, PAD + n)), 44100, rate, n0))
  }
  return out
}

let chain = Promise.resolve()
onmessage = (e) => {
  const m = e.data
  if (m.t === 'load') load().catch((er) => postMessage({ t: 'err', s: String(er && er.message || er).slice(0, 200) }))
  else if (m.t === 'load6') load6().catch((er) => postMessage({ t: 'err6', s: String(er && er.message || er).slice(0, 200) }))
  else if (m.t === 'stems') chain = chain.then(async () => {
    try { const t0 = performance.now(), S = await stems(m.L, m.R, m.rate); postMessage({ t: 'out', id: m.id, S, ms: Math.round(performance.now() - t0) }, S.map((a) => a.buffer)) } catch (er) { postMessage({ t: 'fail', id: m.id, s: String(er && er.message || er).slice(0, 200) }) }
  })
  else if (m.t === 'sep') chain = chain.then(async () => {
    try { const t0 = performance.now(), [L, R] = await separate(m.L, m.R, m.rate, m.fine); postMessage({ t: 'out', id: m.id, L, R, how, vr, ms: Math.round(performance.now() - t0) }, [L.buffer, R.buffer]) } catch (er) { postMessage({ t: 'fail', id: m.id, s: String(er && er.message || er).slice(0, 200) }) }
  })
}
