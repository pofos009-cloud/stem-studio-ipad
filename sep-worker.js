// แยกเสียงทั้งเพลงด้วยโมเดล 6 แทรค (ช่วงละ 2.6 วิ) บนการ์ดจอ — หน้าเดี่ยว ไม่อยู่ในหน้า YouTube
// รับ L/R (44.1 kHz) → ส่งกลับ 6 แทรค × 2 ช่อง เป็น Int16 (ประหยัดหน่วยความจำครึ่งหนึ่ง)
import * as ort from './yt/vendor/ort.webgpu.min.mjs'
import { addIstft } from './yt/lib/istft.js'

ort.env.wasm.wasmPaths = new URL('./yt/vendor/', import.meta.url).href
ort.env.wasm.numThreads = 1
ort.env.webgpu.powerPreference = 'high-performance'

const SEG = 114660
const OV = Math.round(SEG * 0.25) // ช่วงซ้อนกันระหว่างช่วง (ไล่ระดับ ไม่มีรอยต่อ)
const STEP = SEG - OV
const OTHER = 2 // drums, bass, other, vocals, guitar, piano
const post = (m, t) => self.postMessage(m, t || [])

let sess = null

async function loadModel() {
  if (sess) return sess
  const base = new URL('./models/', import.meta.url).href
  const sizes = (await (await fetch(base + 'htdemucs6s_' + SEG + '.json', { cache: 'no-store' })).json()).sizes
  const total = sizes.reduce((a, b) => a + b, 0)
  let all = new Uint8Array(total)
  let off = 0
  for (let i = 0; i < sizes.length; i++) {
    const r = (await fetch(base + 'htdemucs6s_' + SEG + '.onnx.part' + i)).body.getReader()
    for (;;) {
      const { done, value } = await r.read()
      if (done) break
      all.set(value, off)
      off += value.length
      post({ t: 'load', p: off / total })
    }
  }
  post({ t: 'msg', s: 'กำลังเปิดโมเดลบนการ์ดจอ…' })
  const mode = 'lazyRelease'
  sess = await ort.InferenceSession.create(all, {
    executionProviders: [{ name: 'webgpu', storageBufferCacheMode: mode, defaultBufferCacheMode: mode }],
    graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false,
  })
  all = null
  return sess
}

self.onmessage = async (e) => {
  const { L, R } = e.data
  try {
    const s = await loadModel()
    const N = L.length
    const nSeg = Math.max(1, Math.ceil((N - OV) / STEP))
    const out = Array.from({ length: 12 }, () => new Int16Array(N))
    const mix = new Float32Array(2 * SEG)
    const t0 = performance.now()
    let gpuMs = 0
    for (let k = 0; k < nSeg; k++) {
      const st = k * STEP
      const n = Math.min(SEG, N - st)
      mix.fill(0)
      mix.set(L.subarray(st, st + n), 0)
      mix.set(R.subarray(st, st + n), SEG)
      const g0 = performance.now()
      const res = await s.run({ mix: new ort.Tensor('float32', mix, [1, 2, SEG]) })
      const spec = await res['/Pad_2_output_0'].getData()
      const xt = await res['/Add_4_output_0'].getData()
      for (const t of Object.values(res)) t.dispose()
      gpuMs = performance.now() - g0
      const stems = addIstft(spec, xt, 6, SEG)
      // เศษเสียง (ต้นฉบับ − ผลรวมทุกแทร็ก) ใส่ไว้ใน "อื่นๆ" → รวมทุกแทร็กได้ต้นฉบับเป๊ะ
      for (let c = 0; c < 2; c++) {
        const m = c * SEG, o = (OTHER * 2 + c) * SEG
        for (let i = 0; i < n; i++) {
          let sum = 0
          for (let q = 0; q < 6; q++) sum += stems[(q * 2 + c) * SEG + i]
          stems[o + i] += mix[m + i] - sum
        }
      }
      // ไล่ระดับหัว/ท้ายช่วงให้ต่อกันเนียน แล้วบวกลงผลรวม
      for (let ch = 0; ch < 12; ch++) {
        const src = ch * SEG, dst = out[ch]
        for (let i = 0; i < n; i++) {
          let w = 1
          if (k > 0 && i < OV) w = i / OV
          else if (k < nSeg - 1 && i >= SEG - OV) w = (SEG - i) / OV
          const v = dst[st + i] + Math.round(stems[src + i] * w * 32767)
          dst[st + i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v
        }
      }
      const done = Math.min(N, st + n) / 44100
      const el = (performance.now() - t0) / 1000
      post({ t: 'prog', k: k + 1, n: nSeg, sec: done, speed: done / el, gpuMs: Math.round(gpuMs) })
    }
    post({ t: 'done', out }, out.map((a) => a.buffer))
  } catch (err) {
    post({ t: 'err', s: String((err && err.message) || err).replace(/\/mnt\/[^ ]*onnxruntime\//g, '').slice(-300) })
  }
}
