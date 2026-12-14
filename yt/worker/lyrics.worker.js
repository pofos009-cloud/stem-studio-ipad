// เธรดน้องแมวเนื้อเพลง — AI ฟังเสียงร้องที่แยกแล้ว แล้วถอดเป็นเนื้อเพลงพร้อมเวลา (Whisper small · 4 บิต · การ์ดจอ)
// รับเสียงร้องโมโน 16 kHz ทีละท่อน (~1 นาที) → คืนบรรทัด [{ t, d, s }] เวลานับจากต้นท่อน
// ใช้ตัว AI ที่อยู่ในส่วนเสริมเท่านั้น (models/whisper-small) ไม่โหลดอะไรจากอินเทอร์เน็ต
import { pipeline, env } from '../vendor/transformers/transformers.min.js'

env.allowRemoteModels = false
env.allowLocalModels = true
env.localModelPath = new URL('../models/', import.meta.url).href
env.useBrowserCache = false
env.backends.onnx.wasm.wasmPaths = new URL('../vendor/transformers/', import.meta.url).href
env.backends.onnx.wasm.numThreads = 1 // หน้าในกรอบ YouTube ไม่มี SharedArrayBuffer

let asr = null

async function load() {
  if (asr) return asr
  self.postMessage({ type: 'state', text: 'โหลด AI ฟังเนื้อเพลง…' })
  asr = await pipeline('automatic-speech-recognition', 'whisper-small', {
    device: 'webgpu',
    dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' },
  })
  return asr
}

self.onmessage = async (e) => {
  const d = e.data
  if (d.type !== 'run') return
  try {
    const run = await load()
    const out = await run(d.audio, {
      task: 'transcribe',
      language: d.lang || null, // null = ให้ AI เดาภาษาเอง
      return_timestamps: true,
      max_new_tokens: 160, // ท่อนละไม่เกิน ~28 วิ — กัน AI แต่งคำซ้ำยาวไม่จบ (ทำให้ช้ามาก)
    })
    const chunks = (out && out.chunks) || []
    self.postMessage({
      type: 'result',
      id: d.id,
      lines: chunks.map((c) => {
        const s = c.timestamp && Number.isFinite(c.timestamp[0]) ? c.timestamp[0] : 0
        const end = c.timestamp && Number.isFinite(c.timestamp[1]) ? c.timestamp[1] : s + 3
        return { t: s, d: Math.max(0.5, end - s), s: String(c.text || '').replace(/\s+/g, ' ').trim() }
      }),
    })
  } catch (err) {
    self.postMessage({ type: 'error', id: d.id, msg: String((err && err.message) || err) })
  }
}

