// เธรดแยกเสียง — โหลดโมเดลทีละตัว (ไม่โหลดค้างสองตัว ประหยัด RAM)
//   karaoke: MDX-Net Kim_Vocal_2 (67 MB) เสียงร้อง/ดนตรี · ~2.8–3× เวลาจริง บน GTX 1050
//   stems:   HTDemucs 6 แทรค (216 MB) · WebGPU ~1.2× เวลาจริง
// v2: รันบน WebGPU อย่างเดียว (เอาเครื่องยนต์เสริม DirectML ออกแล้ว — ทำให้การ์ดจอรีเซ็ต/จอดับบน GTX 1050)
// รับเสียง 48 kHz ดิบมาแปลงเป็น 44.1 kHz เองในเธรดนี้ (หน้าแผงจะได้ไม่สะดุด)
import * as ort from '../vendor/ort.webgpu.min.mjs'
import { resampleArrays } from '../lib/pcm-store.js'
import { MDX, mdxSpec, mdxVocals } from '../lib/mdx.js'

const MODELS = {
  karaoke: 'https://huggingface.co/seanghay/uvr_models/resolve/main/Kim_Vocal_2.onnx', // iPad: โหลดตรงจาก Hugging Face
  stems: new URL('../../models/htdemucs6s_114660h.json', import.meta.url).href, // iPad: ช่วงสั้น แบ่งไฟล์
}
const SEG = 114660
let runner = null // { run(feeds: {ชื่อ: {data, dims}}) → Promise<{ชื่อ: Float32Array}>, release() }
let backend = ''
let kind = 'stems'
let cacheMode = ''

ort.env.wasm.wasmPaths = new URL('../vendor/', import.meta.url).href
ort.env.wasm.numThreads = 1 // หน้าในกรอบ YouTube ไม่มี SharedArrayBuffer
ort.env.webgpu.powerPreference = 'high-performance'

async function fetchModel(url, post) {
  if (url.endsWith('.json')) { // ไฟล์แบ่งหลายส่วน: อ่านขนาดจากไฟล์บอก แล้วเขียนต่อกันลงก้อนเดียว (ไม่ใช้ RAM 2 เท่า)
    const sizes = (await (await fetch(url, { cache: 'no-store' })).json()).sizes
    const total = sizes.reduce((a, b) => a + b, 0)
    const all = new Uint8Array(total)
    let off = 0
    for (let i = 0; i < sizes.length; i++) {
      const res = await fetch(url.replace(/.json$/, '.onnx.part' + i))
      if (!res.ok) throw new Error('โหลดไฟล์โมเดลไม่ได้ (' + res.status + ')')
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (off + value.length > total) throw new Error('ไฟล์โมเดลใหญ่กว่าที่แจ้ง')
        all.set(value, off); off += value.length
        post({ type: 'progress', got: off, total })
      }
    }
    if (off !== total) throw new Error('ไฟล์โมเดลไม่ครบ')
    return all
  }
  const res = await fetch(url)
  if (!res.ok) throw new Error('โหลดไฟล์โมเดลไม่ได้ (' + res.status + ')')
  const total = Number(res.headers.get('content-length')) || 0
  const reader = res.body.getReader()
  if (total > 0) { // ทางประหยัด: เขียนลงก้อนเดียว (เดิมเก็บชิ้นส่วน + ก้อนรวม = ใช้ RAM 2 เท่าชั่วขณะ)
    const all = new Uint8Array(total)
    let off = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (off + value.length > total) throw new Error('ไฟล์โมเดลใหญ่กว่าที่แจ้ง')
      all.set(value, off); off += value.length
      post({ type: 'progress', got: off, total })
    }
    return off === total ? all : all.subarray(0, off)
  }
  const parts = []
  let got = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    got += value.length
    post({ type: 'progress', got, total: total || got })
  }
  const all = new Uint8Array(got)
  let o = 0
  for (const p of parts) { all.set(p, o); o += p.length }
  return all
}

async function webgpuRunner(msg, post, noGraph) {
  let gpuInfo = null
  let gpuWhy = ''
  if (msg.prefer !== 'wasm') {
    if (!self.navigator.gpu) gpuWhy = 'Chrome ปิด WebGPU อยู่'
    else {
      try {
        const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
        if (a) gpuInfo = a.info ? { vendor: a.info.vendor, arch: a.info.architecture } : {}
        else gpuWhy = 'Chrome ไม่ให้ใช้การ์ดจอ (มักเกิดหลังจอดับ/การ์ดจอรีเซ็ต)'
      } catch (e) { gpuWhy = 'ขอใช้การ์ดจอไม่ได้: ' + (e && e.message || e) }
    }
    // ไม่ได้การ์ดจอ → ไม่โหลดโมเดลเลย (ไม่ตกไป CPU ที่ทำให้แลคทั้งเครื่อง)
    if (!gpuInfo) throw Object.assign(new Error(gpuWhy), { nogpu: true })
  }
  let bytes = await fetchModel(MODELS[kind], post)
  post({ type: 'progress', got: bytes.length, total: bytes.length, phase: 'compile' })
  // ไม่จองหน่วยความจำเผื่อ (arena / memory pattern) — เครื่อง RAM น้อย ใช้เท่าที่จำเป็นพอ
  const opts = (ep) => ({ executionProviders: [ep], graphOptimizationLevel: kind === 'stems' ? 'disabled' : 'all', extra: { 'ep.webgpuexecutionprovider.maxNumPendingDispatches': '1' }, enableCpuMemArena: false, enableMemPattern: false })
  // การ์ดจอ: คืนบัฟเฟอร์หลังรันแต่ละรอบ (lazyRelease) — วัดแล้ว (11 พ.ย.) Kim_Vocal_2 ค้าง ~1,030 MB แทน 1,840 MB ของค่าเดิม
  // ห้ามใช้ 'disabled': onnxruntime-web 1.31.1 พัง ("Buffer used in submit while destroyed") แยกเสียงไม่ได้เลย
  const mode = msg.gpuCache || 'lazyRelease' // 14 พ.ย. ลอง 'simple' กับ 6 แทรคแล้ว ช้ากว่า (การ์ดจอ 6.5 วิ/ช่วง เทียบ 2.8 วิ) จึงคงไว้
  const gpuEp = { name: 'webgpu', storageBufferCacheMode: mode, defaultBufferCacheMode: mode }
  let session = null
  let graph = false
  // 14 ธ.ค. 2569 (RTX 5060): graph capture = บันทึกคำสั่งการ์ดจอทั้งโมเดลไว้ครั้งเดียว รอบต่อไปส่งซ้ำทั้งชุด
  // วัดจริง (คาราโอเกะ): การ์ดจอ 323 → 232 ms/ช่วง · เวลานิ่งขึ้น · ผลเท่าเดิมทุกค่า (fp32)
  // ใช้บัฟเฟอร์การ์ดจอตายตัวสำหรับอินพุต/เอาต์พุต · ล้มตอนสร้างหรือตอนอุ่นเครื่อง → กลับไปแบบเดิม (noGraph)
  // (ลอง fp16 แล้ว: คาราโอเกะเพี้ยน SNR 16 dB · 6 แทรคได้ NaN — ไม่ใช้)
  // ใช้เฉพาะคาราโอเกะ: ทดสอบแล้วผลตรงแบบเดิมทุกค่า · 6 แทรค (HTDemucs) แบบ graph ได้ผลเป็นศูนย์ทั้งหมด → ห้ามใช้
  // วัดทั้งสายพานแล้ว (3 รอบ): เปิด graph เร็วขึ้นไม่ต่างจากปิด → ปิดไว้เป็นค่าเริ่มต้น เปิดได้ด้วย init { graph: true }
  if (gpuInfo && !noGraph && msg.graph === true && kind === 'karaoke') {
    try { session = await ort.InferenceSession.create(bytes, { ...opts('webgpu'), enableGraphCapture: true }); backend = 'webgpu'; cacheMode = 'graph'; graph = true } catch { session = null }
  }
  if (gpuInfo && !session) {
    try { session = await ort.InferenceSession.create(bytes, opts(gpuEp)); backend = 'webgpu'; cacheMode = mode } catch (e) {
      try { session = await ort.InferenceSession.create(bytes, opts('webgpu')); backend = 'webgpu'; cacheMode = 'ค่าเดิม (' + e.message.slice(0, 60) + ')' } catch (e2) { throw Object.assign(new Error('เปิดโมเดลบนการ์ดจอไม่ได้: ' + e2.message.slice(0, 80)), { nogpu: true }) }
    }
  }
  if (!session) { session = await ort.InferenceSession.create(bytes, opts('wasm')); backend = 'wasm' }
  bytes = null // ไฟล์โมเดลอยู่ในการ์ดจอแล้ว คืนหน่วยความจำฝั่ง JS
  // การ์ดจอรีเซ็ต (Windows ตัดงานที่นานเกิน 2 วิ = จอดำแวบ) → บอกแผงให้หยุด AI ทันที ไม่ส่งงานซ้ำจนจอดำซ้ำ
  try {
    const dev = ort.env.webgpu && ort.env.webgpu.device
    if (dev && dev.lost) dev.lost.then((info) => { if (info && info.reason !== 'destroyed') post({ type: 'gpulost', msg: String(info.message || 'device lost').slice(0, 100) }) })
  } catch { /* ไม่เป็นไร */ }
  const own = (a) => (a.byteOffset === 0 && a.byteLength === a.buffer.byteLength ? a : new Float32Array(a))
  if (graph) return graphRunner(session, gpuInfo)
  return {
    gpuInfo,
    run: async (feeds) => {
      const f = {}
      for (const [name, t] of Object.entries(feeds)) f[name] = new ort.Tensor('float32', t.data, t.dims)
      const out = await session.run(f)
      const res = {}
      for (const [name, t] of Object.entries(out)) { res[name] = own(await t.getData()); try { t.dispose() } catch { /* ไม่เป็นไร */ } }
      return res
    },
    release: async () => {
      try { await session.release() } catch { /* ไม่เป็นไร */ }
      try { const d = ort.env.webgpu && ort.env.webgpu.device; if (d && d.destroy) d.destroy() } catch { /* ไม่เป็นไร */ }
    },
  }
}

// ขนาดเอาต์พุตของโมเดล (คงที่) — ใช้ถ้า outputMetadata ไม่บอก
const OUT_DIMS = { output: [1, 4, 3072, 256], '/Pad_2_output_0': [1, 6, 2, 2, 2049, 116], '/Add_4_output_0': [1, 6, 2, 114660] }

/** ตัวรันแบบ graph capture: อินพุต/เอาต์พุตอยู่บนบัฟเฟอร์การ์ดจอตายตัว (จองครั้งเดียว ใช้ซ้ำทุกช่วง) */
function graphRunner(session, gpuInfo) {
  const dev = ort.env.webgpu.device
  const U = GPUBufferUsage
  const ins = {}, outs = {}
  const meta = Array.isArray(session.outputMetadata) ? session.outputMetadata : []
  for (const name of session.outputNames) {
    const m = meta.find((x) => x && x.name === name)
    const dims = (m && Array.isArray(m.shape) && m.shape.length ? m.shape : OUT_DIMS[name]).map((d) => (typeof d === 'number' ? d : 1))
    const n = dims.reduce((a, b) => a * b, 1)
    const buf = dev.createBuffer({ size: n * 4, usage: U.STORAGE | U.COPY_SRC | U.COPY_DST })
    const read = dev.createBuffer({ size: n * 4, usage: U.MAP_READ | U.COPY_DST })
    outs[name] = { dims, n, buf, read, t: ort.Tensor.fromGpuBuffer(buf, { dataType: 'float32', dims }) }
  }
  const fetches = {}
  for (const [k, o] of Object.entries(outs)) fetches[k] = o.t
  return {
    gpuInfo,
    run: async (feeds) => {
      const f = {}
      for (const [name, t] of Object.entries(feeds)) {
        let i = ins[name]
        if (!i) {
          const buf = dev.createBuffer({ size: t.data.byteLength, usage: U.STORAGE | U.COPY_DST | U.COPY_SRC })
          i = ins[name] = { buf, t: ort.Tensor.fromGpuBuffer(buf, { dataType: 'float32', dims: t.dims }) }
        }
        dev.queue.writeBuffer(i.buf, 0, t.data.buffer, t.data.byteOffset, t.data.byteLength)
        f[name] = i.t
      }
      await session.run(f, fetches)
      const enc = dev.createCommandEncoder()
      for (const o of Object.values(outs)) enc.copyBufferToBuffer(o.buf, 0, o.read, 0, o.n * 4)
      dev.queue.submit([enc.finish()])
      const res = {}
      for (const [name, o] of Object.entries(outs)) {
        await o.read.mapAsync(GPUMapMode.READ)
        res[name] = new Float32Array(o.read.getMappedRange().slice(0))
        o.read.unmap()
      }
      return res
    },
    release: async (keepDev) => {
      try { await session.release() } catch { /* ไม่เป็นไร */ }
      for (const x of [...Object.values(ins), ...Object.values(outs)]) { try { x.buf.destroy() } catch { /* */ } try { x.read && x.read.destroy() } catch { /* */ } }
      if (keepDev) return // ถอยกลับแบบเดิมในเธรดเดียวกัน: ใช้การ์ดจอตัวเดิมต่อ
      try { const d = ort.env.webgpu && ort.env.webgpu.device; if (d && d.destroy) d.destroy() } catch { /* ไม่เป็นไร */ }
    },
  }
}

async function init(msg) {
  const post = (m) => self.postMessage(m)
  kind = msg.kind === 'karaoke' ? 'karaoke' : 'stems'
  let gpu = null
  // 2) WebGPU ในเบราว์เซอร์
  let r = await webgpuRunner(msg, post)
  runner = r
  gpu = r.gpuInfo
  // รอบแรกช้า (คอมไพล์ shader) — อุ่นเครื่องไว้ก่อนผู้ใช้กดเล่น
  const t0 = performance.now()
  const warm = () => (kind === 'karaoke' ? runMdx(new Float32Array(4 * MDX.DIM_F * MDX.DIM_T), false) : runDemucs(new Float32Array(2 * SEG)))
  try { await warm() } catch (e) {
    if (cacheMode !== 'graph') throw e
    // graph capture ใช้กับเครื่อง/เบราว์เซอร์นี้ไม่ได้ → ปิดแล้วเปิดแบบเดิม
    post({ type: 'warn', msg: 'โหมดเร่ง graph ใช้ไม่ได้ กลับไปแบบเดิม: ' + String(e && e.message || e).slice(0, 80) })
    try { await r.release(true) } catch { /* ไม่เป็นไร */ }
    r = await webgpuRunner(msg, post, true)
    runner = r
    await warm()
  }
  post({ type: 'ready', backend, gpu, kind, cacheMode, warmMs: performance.now() - t0 })
}

async function runDemucs(mix) {
  const out = await runner.run({ mix: { data: mix, dims: [1, 2, SEG] } })
  return { spec: out['/Pad_2_output_0'], xt: out['/Add_4_output_0'] }
}

/** denoise = ละเอียดสูงสุดแบบ UVR: รันซ้ำกับสัญญาณกลับขั้ว แล้วเฉลี่ย (ตัดสัญญาณรบกวนที่โมเดลสร้างเอง) — ใช้การ์ดจอ 2 เท่า */
async function runMdx(spec, denoise) {
  const dims = [1, 4, MDX.DIM_F, MDX.DIM_T]
  if (!denoise) return (await runner.run({ input: { data: spec, dims } })).output
  const neg = new Float32Array(spec.length)
  for (let i = 0; i < spec.length; i++) neg[i] = -spec[i]
  const a = (await runner.run({ input: { data: spec, dims } })).output
  const b = (await runner.run({ input: { data: neg, dims } })).output
  for (let i = 0; i < a.length; i++) a[i] = 0.5 * (a[i] - b[i])
  return a
}

/** v2: เหลือตัวรันเดียว (WebGPU) — คงชื่อไว้ให้โค้ดเรียกเหมือนเดิม */
const withFallback = (fn) => fn()

// สายพาน 3 ขั้น (คิวแยกกัน ทำพร้อมกันได้: CPU ไม่ต้องรอการ์ดจอ การ์ดจอไม่ต้องรอ CPU)
let prepQ = Promise.resolve()
let gpuQ = Promise.resolve()
let postQ = Promise.resolve()
let lastDone = 0

/** ขั้นเตรียม (CPU): 48 kHz → 44.1 kHz (sinc) + สเปกตรัม */
function prepare(msg) {
  if (kind === 'karaoke') {
    const [l, r] = resampleArrays(msg.src, msg.s0, msg.srcRate, 44100, msg.dstStart, MDX.CHUNK)
    const spec = mdxSpec(l, r)
    // เก็บช่วงกลาง (ส่วนที่ได้ผลจริง) ของต้นฉบับไว้ทำ "ดนตรี = ต้นฉบับ − เสียงร้อง"
    const mix = new Float32Array(2 * MDX.GEN)
    mix.set(l.subarray(MDX.TRIM, MDX.TRIM + MDX.GEN), 0)
    mix.set(r.subarray(MDX.TRIM, MDX.TRIM + MDX.GEN), MDX.GEN)
    return { spec, mix }
  }
  const [l, r] = resampleArrays(msg.src, msg.s0, msg.srcRate, 44100, msg.dstStart, SEG)
  const mix = new Float32Array(2 * SEG)
  mix.set(l, 0)
  mix.set(r, SEG)
  return { mix, keep: mix.slice() } // keep = ไว้คำนวณเศษเสียงที่โมเดลไม่ได้จัดลงแทร็กไหน
}

/** ขั้นประกอบ (CPU) แล้วส่งผล */
function finish(msg, prep, out, t0) {
  const now = performance.now()
  // เวลาต่อช่วงแบบสายพาน = ห่างจากช่วงก่อนหน้าเสร็จ (ใช้คำนวณความเร็วจริง)
  const ms = lastDone && lastDone > t0 ? now - lastDone : now - t0
  lastDone = now
  if (kind === 'karaoke' && !msg.inThread) {
    // 14 ธ.ค. 2569: ส่งผลโมเดลให้เธรด iSTFT ประกอบเสียงร้อง/ดนตรีแทน (เหมือน 6 แทรค) — เธรดนี้ว่างไปเตรียมช่วงถัดไปได้ทันที
    // วัดจริง RTX 5060: เธรดนี้เคยทำทั้งเตรียม (~260 ms) + ประกอบ (~240 ms) ต่อช่วง = ช้ากว่าการ์ดจอ → คอขวดอยู่ที่ CPU
    self.postMessage({ type: 'done', id: msg.id, kind, spec: out, mix: prep.mix, ms, st: { prep: prep.prepMs, gpu: prep.gpuMs } }, [out.buffer, prep.mix.buffer])
  } else if (kind === 'karaoke') {
    const G = MDX.GEN
    const [vL, vR] = mdxVocals(out)
    const stems = new Float32Array(4 * G)
    stems.set(vL, 0)
    stems.set(vR, G)
    const mix = prep.mix
    for (let i = 0; i < G; i++) {
      stems[2 * G + i] = mix[i] - vL[i] // ดนตรี = ต้นฉบับ − เสียงร้อง (ไม่มีอะไรหาย)
      stems[3 * G + i] = mix[G + i] - vR[i]
    }
    self.postMessage({ type: 'done', id: msg.id, kind, stems, ms, st: { prep: prep.prepMs, gpu: prep.gpuMs, fin: performance.now() - now } }, [stems.buffer])
  } else {
    const { spec, xt } = out
    self.postMessage({ type: 'done', id: msg.id, kind, spec, xt, mix: prep.keep, ms, st: { prep: prep.prepMs, gpu: prep.gpuMs } }, [spec.buffer, xt.buffer, prep.keep.buffer])
  }
}

self.onmessage = (e) => {
  const msg = e.data
  if (msg.type === 'dispose') {
    // คืนหน่วยความจำการ์ดจอก่อนเธรดถูกปิด (รอสายพานว่างก่อน)
    Promise.allSettled([prepQ, gpuQ, postQ]).then(async () => {
      try { if (runner) await runner.release() } catch { /* ไม่เป็นไร */ }
      runner = null
      self.postMessage({ type: 'disposed' })
    })
    return
  }
  if (msg.type === 'init') {
    init(msg).catch((err) => self.postMessage({ type: err && err.nogpu ? 'nogpu' : 'error', msg: String(err && err.message || err) }))
  } else if (msg.type === 'run') {
    const t0 = performance.now()
    const fail = (err) => self.postMessage({ type: 'fail', id: msg.id, msg: String(err && err.message || err) })
    const prepP = prepQ = prepQ.then(() => { const a = performance.now(); const p = prepare(msg); p.prepMs = performance.now() - a; return p }).catch((err) => { fail(err); return null })
    const gpuP = gpuQ = gpuQ.then(async () => {
      const prep = await prepP
      if (!prep) return null
      try {
        const g0 = performance.now()
        const out = kind === 'karaoke' ? await withFallback(() => runMdx(prep.spec, !!msg.denoise)) : await withFallback(() => runDemucs(prep.mix))
        prep.spec = null // คืนหน่วยความจำ
        prep.gpuMs = performance.now() - g0
        return { prep, out }
      } catch (err) { fail(err); return null }
    })
    postQ = postQ.then(async () => {
      const r = await gpuP
      if (!r) return
      try { finish(msg, r.prep, r.out, t0) } catch (err) { fail(err) }
    })
  }
}

