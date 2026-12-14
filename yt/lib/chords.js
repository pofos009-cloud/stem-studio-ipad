// หาคอร์ดเพลงจากเสียงดนตรี (ไม่รวมเสียงร้อง) — โครมา 12 โน้ต แล้วเทียบแม่แบบคอร์ดเมเจอร์/ไมเนอร์/7
// ทำในเครื่องล้วน ไม่ใช้ AI · แม่นพอสำหรับเพลงป็อปทั่วไป (คอร์ดซับซ้อนจะได้คอร์ดพื้นฐานที่ใกล้ที่สุด)
import { FFT } from './istft.js'

export const NOTES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const N = 8192
const RATE = 44100

// แม่แบบ: โน้ตในคอร์ด (นับครึ่งเสียงจากราก) และน้ำหนัก
const SHAPES = [
  { suffix: '', notes: [0, 4, 7], w: [1, 0.8, 0.9] },
  { suffix: 'm', notes: [0, 3, 7], w: [1, 0.8, 0.9] },
  { suffix: '7', notes: [0, 4, 7, 10], w: [1, 0.7, 0.8, 0.55] },
  { suffix: 'm7', notes: [0, 3, 7, 10], w: [1, 0.7, 0.8, 0.55] },
  { suffix: 'maj7', notes: [0, 4, 7, 11], w: [1, 0.7, 0.8, 0.5] },
]
const TEMPLATES = []
for (let root = 0; root < 12; root++) {
  for (const s of SHAPES) {
    const v = new Float64Array(12)
    s.notes.forEach((n, i) => { v[(root + n) % 12] = s.w[i] })
    let norm = 0
    for (const x of v) norm += x * x
    norm = Math.sqrt(norm)
    for (let i = 0; i < 12; i++) v[i] /= norm
    // คอร์ด 7 ต้องชัดกว่าคอร์ดพื้นฐานถึงจะเลือก (กันกระโดดไปมา)
    TEMPLATES.push({ root, suffix: s.suffix, v, bias: s.notes.length > 3 ? -0.03 : 0 })
  }
}

let shared = null
function tables() {
  if (shared) return shared
  const win = new Float64Array(N)
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)
  // ช่องความถี่ → โน้ต (65 Hz – 2.1 kHz ช่วงที่คอร์ดชัด)
  const pc = new Int8Array(N / 2).fill(-1)
  for (let k = 1; k < N / 2; k++) {
    const f = (k * RATE) / N
    if (f < 65 || f > 2100) continue
    const midi = 69 + 12 * Math.log2(f / 440)
    pc[k] = ((Math.round(midi) % 12) + 12) % 12
  }
  shared = { fft: new FFT(N), win, pc, re: new Float64Array(N), im: new Float64Array(N) }
  return shared
}

/** โครมาของสัญญาณโมโนยาว N (8192 = 0.19 วิ) → Float64Array(12) ปรับให้ยาว 1 · คืน null ถ้าเงียบ */
export function chroma(x) {
  const { fft, win, pc, re, im } = tables()
  let energy = 0
  for (let i = 0; i < N; i++) { re[i] = (x[i] || 0) * win[i]; im[i] = 0; energy += re[i] * re[i] }
  if (energy < 1e-4) return null
  fft.transform(re, im, false)
  const c = new Float64Array(12)
  for (let k = 1; k < N / 2; k++) {
    const p = pc[k]
    if (p < 0) continue
    c[p] += Math.sqrt(re[k] * re[k] + im[k] * im[k])
  }
  let norm = 0
  for (const v of c) norm += v * v
  norm = Math.sqrt(norm)
  if (!norm) return null
  for (let i = 0; i < 12; i++) c[i] /= norm
  return c
}

/** เทียบโครมากับแม่แบบ → { name, root, suffix, score } */
export function matchChord(c) {
  let best = null
  for (const t of TEMPLATES) {
    let s = t.bias
    for (let i = 0; i < 12; i++) s += c[i] * t.v[i]
    if (!best || s > best.score) best = { root: t.root, suffix: t.suffix, score: s }
  }
  best.name = NOTES[best.root] + best.suffix
  return best
}

/** ชื่อคอร์ดหลังเลื่อนคีย์ (ครึ่งเสียง) — ให้ตรงกับเสียงที่ได้ยินหลังปรับคีย์ */
export function transposeName(ch, semis) {
  if (!ch) return ''
  const r = (((ch.root + Math.round(semis)) % 12) + 12) % 12
  return NOTES[r] + ch.suffix
}

/**
 * คอร์ดที่เวลา frame (เฟรม 44.1 kHz) — เฉลี่ยโครมาหลายหน้าต่างในช่วง ±span วิ ให้นิ่ง
 * @param {(start:number, n:number) => Float32Array|null} readMono อ่านเสียงดนตรีแบบโมโน (null = ยังไม่มี)
 */
export function chordAt(readMono, frame, span = 0.35) {
  const hop = Math.round(RATE * 0.12)
  const sum = new Float64Array(12)
  let got = 0
  for (let f = frame - Math.round(span * RATE); f <= frame + Math.round(span * RATE) - N; f += hop) {
    const x = readMono(f, N)
    if (!x) continue
    const c = chroma(x)
    if (!c) continue
    for (let i = 0; i < 12; i++) sum[i] += c[i]
    got++
  }
  if (!got) return null
  let norm = 0
  for (const v of sum) norm += v * v
  norm = Math.sqrt(norm)
  for (let i = 0; i < 12; i++) sum[i] /= norm
  const m = matchChord(sum)
  return m.score > 0.55 ? m : null
}

