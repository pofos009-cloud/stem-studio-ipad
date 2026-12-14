// น้องแมวเนื้อเพลง: AI ถอดเนื้อเพลงจากเสียงร้องที่แยกแล้ว — ฟังทีละช่วง (~1 นาที) ล่วงหน้าจากตำแหน่งที่เล่น
// ใช้ได้กับคลิปยาว (คลิปรวมเพลง) · สะสมผลไว้กับเพลง เปิดซ้ำได้ทันที
// ที่เก็บแยกจากระบบบันทึกเพลง (ฐานข้อมูล stem-lyrics) — ลบทิ้งได้โดยไม่กระทบเสียงที่บันทึกไว้

import { cleanLyric } from './lyric-text.js'

const DB = 'stem-lyrics'
const RATE_IN = 44100
const RATE_AI = 16000
const PIECE_MAX = 28 // วิ ต่อท่อนที่ส่งให้ AI (ไม่เกิน 30 วิ ที่ AI ฟังได้ทีเดียว)
const VOICE = 0.012 // ความดังเฉลี่ยที่ถือว่ามีเสียงร้อง (เสียงร้องที่แยกแล้ว ช่วงดนตรีจะเงียบเกือบสนิท)
export const AI_WIN = 60 // วิ ต่อหนึ่งงาน (ฟังทีละช่วง)
const AI_EXTRA = 10 // อ่านเกินท้ายช่วงไว้ ให้จบท่อนร้องที่ยังร้องค้างอยู่ ไม่ตัดกลางคำ

let dbp = null
function db() {
  if (dbp) return dbp
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('lyrics')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => { dbp = null; reject(r.error) }
  })
  return dbp
}

export async function loadAiLyrics(vid) {
  try {
    const d = await db()
    return await new Promise((resolve) => {
      const q = d.transaction('lyrics', 'readonly').objectStore('lyrics').get(vid)
      q.onsuccess = () => resolve(q.result || null)
      q.onerror = () => resolve(null)
    })
  } catch { return null }
}

export async function saveAiLyrics(vid, rec) {
  const d = await db()
  await new Promise((resolve, reject) => {
    const t = d.transaction('lyrics', 'readwrite')
    t.objectStore('lyrics').put(rec, vid)
    t.oncomplete = resolve
    t.onerror = () => reject(t.error)
  })
}

/** 44.1 kHz → 16 kHz (ใช้ตัวแปลงของเบราว์เซอร์ คุณภาพดี เร็ว) */
async function to16k(mono) {
  if (!mono.length) return new Float32Array(0)
  const n = Math.ceil(mono.length * RATE_AI / RATE_IN)
  const oc = new OfflineAudioContext(1, n, RATE_AI)
  const b = oc.createBuffer(1, mono.length, RATE_IN)
  b.copyToChannel(mono, 0)
  const s = oc.createBufferSource()
  s.buffer = b
  s.connect(oc.destination)
  s.start()
  return (await oc.startRendering()).getChannelData(0)
}

const rms = (a, from, to) => {
  let s = 0, n = 0
  for (let i = Math.max(0, from); i < Math.min(a.length, to); i++) { s += a[i] * a[i]; n++ }
  return n ? Math.sqrt(s / n) : 0
}

// คำที่ AI ชอบแต่งขึ้นเองตอนไม่มีเสียงร้อง
const JUNK = /ขอบคุณ(ที่|สำหรับการ)รับชม|ติดตาม(ช่อง|ได้)|ซับไตเติ้ล|คำบรรยาย|subscribe|thank(s| you) for watching|♪|^\.+$/i

/** คำเดียวกันซ้ำติดกันเกิน 4 ครั้ง (AI วนซ้ำ) → เหลือ 4 · บรรทัดยาวเกินตัด */
export function squash(text) {
  const w = text.split(' ')
  const out = []
  for (const x of w) { const n = out.length; if (n >= 4 && out[n - 1] === x && out[n - 2] === x && out[n - 3] === x && out[n - 4] === x) continue; out.push(x) }
  const t = out.join(' ')
  return t.length > 110 ? t.slice(0, 108) + '…' : t
}

/** หาช่วงที่มีเสียงร้องจริง แล้วรวมเป็นท่อนละไม่เกิน PIECE_MAX วิ (ช่วงดนตรีล้วนไม่ส่งให้ AI เลย — เร็วขึ้นมาก และไม่แต่งคำเอง) */
export function voicedPieces(audio) {
  const F = RATE_AI / 4 // ช่องละ 0.25 วิ
  const on = []
  for (let x = 0; x < audio.length; x += F) on.push(rms(audio, x, x + F) > VOICE)
  const regs = []
  let s = -1, lastOn = -99
  on.forEach((v, i) => {
    if (v) { if (s < 0) s = i; lastOn = i }
    else if (s >= 0 && i - lastOn > 5) { regs.push([s, lastOn + 1]); s = -1 } // เงียบเกิน 1.25 วิ = จบช่วง
  })
  if (s >= 0) regs.push([s, lastOn + 1])
  const pieces = []
  for (const [a, b] of regs) {
    if (b - a < 2) continue // สั้นกว่า 0.5 วิ = เสียงหลุด ไม่ใช่ร้อง
    const from = Math.max(0, a - 1), to = b + 1 // เผื่อหัวท้าย 0.25 วิ
    const last = pieces[pieces.length - 1]
    if (last && (to - last[0]) * 0.25 <= PIECE_MAX && (from - last[1]) * 0.25 < 4) last[1] = to // ต่อกับท่อนก่อนถ้ายังไม่ยาวเกิน
    else for (let x = from; x < to; x += PIECE_MAX * 4) pieces.push([x, Math.min(to, x + PIECE_MAX * 4)])
  }
  return pieces.map(([a, b]) => [Math.floor(a * F), Math.min(audio.length, Math.floor(b * F))])
}

/** ทำความสะอาดผล: ตัดช่วงที่ไม่มีเสียงร้องจริง (AI แต่งขึ้น) · ตัดบรรทัดซ้ำติดกันเกิน 2 ครั้ง */
function clean(lines, audio) {
  const out = []
  for (const l0 of lines) {
    const l = { t: l0.t, d: l0.d, s: squash(cleanLyric(l0.s || '')) }
    if (!l.s || JUNK.test(l.s)) continue
    if (rms(audio, Math.floor(l.t * RATE_AI), Math.floor((l.t + l.d) * RATE_AI)) < 0.008) continue
    const a = out[out.length - 1], b = out[out.length - 2]
    if (a && b && a.s === l.s && b.s === l.s) continue
    out.push(l)
  }
  return out
}

// ---------- เธรด AI (เปิดค้างไว้ระหว่างใช้ · ว่าง 90 วิ ปิดคืน RAM) ----------
let worker = null
let idleTimer = 0
let jobN = 0
function getWorker() {
  clearTimeout(idleTimer)
  if (!worker) worker = new Worker(new URL('../worker/lyrics.worker.js', import.meta.url), { type: 'module' })
  return worker
}
export function releaseAi() {
  clearTimeout(idleTimer)
  if (worker) { worker.terminate(); worker = null }
}
const idleLater = () => { clearTimeout(idleTimer); idleTimer = setTimeout(releaseAi, 90000) }

function listen(audio, lang, onState) {
  const w = getWorker()
  const id = ++jobN
  return new Promise((resolve, reject) => {
    w.onmessage = (e) => {
      if (e.data.type === 'state') onState({ phase: 'load', text: e.data.text })
      else if (e.data.id !== id) return
      else if (e.data.type === 'result') resolve(e.data.lines)
      else if (e.data.type === 'error') reject(new Error(e.data.msg))
    }
    w.onerror = (e) => { releaseAi(); reject(new Error(e.message || 'เธรด AI ล้ม')) }
    w.postMessage({ type: 'run', id, audio, lang }, [audio.buffer])
  })
}

/**
 * ฟังเนื้อเพลง 1 ช่วง เริ่มที่ from วินาที (ยาว ~AI_WIN วิ · ขยายถึงจบท่อนร้องที่ค้างอยู่ ไม่เกิน AI_EXTRA)
 * @param {{ from:number, dur:number, lang:string|null, readVocals:(a:number,b:number)=>Promise<Float32Array|null>, onState:(s:object)=>void }} o
 * @returns {Promise<{ from:number, to:number, lines:Array<{t:number,d:number,s:string}> }>}
 */
export async function transcribeRange(o) {
  const { from, dur, lang, readVocals, onState } = o
  const len = Math.min(AI_WIN + AI_EXTRA, dur - from)
  const mono = await readVocals(from, from + len)
  if (!mono) throw new Error('เสียงร้องช่วงนี้ยังแยกไม่ครบ')
  const audio = await to16k(mono)
  const last = from + len >= dur - 0.5
  // ท่อนที่เริ่มก่อนครบ 1 นาที เป็นของงานนี้ · ท่อนที่เริ่มหลังจากนั้นเป็นของงานถัดไป
  const pieces = voicedPieces(audio).filter((p) => last || p[0] / RATE_AI < AI_WIN)
  let to = last ? len : Math.min(len, AI_WIN)
  if (pieces.length) to = Math.max(to, Math.min(len, pieces[pieces.length - 1][1] / RATE_AI))
  const lines = []
  try {
    for (let i = 0; i < pieces.length; i++) {
      onState({ phase: 'listen', pct: Math.round((i / pieces.length) * 100) })
      const piece = audio.slice(pieces[i][0], pieces[i][1])
      let res
      try { res = await listen(piece, lang, onState) } catch (e) {
        // ท่อนที่ AI ไม่ได้ยินคำใดเลย ไลบรารีแจ้ง "token_ids must be a non-empty array" → ข้ามท่อนนี้ (เดิมทำให้ทั้งงานล้ม)
        if (/token_ids|non-empty/i.test(String(e && e.message))) continue
        throw e
      }
      const base = pieces[i][0] / RATE_AI
      for (const l of res) lines.push({ t: l.t + base, d: l.d, s: l.s })
    }
  } finally { idleLater() }
  const out = clean(lines, audio).map((l) => ({ t: +(l.t + from).toFixed(2), d: +l.d.toFixed(2), s: l.s }))
  return { from, to: from + to, lines: out }
}

/** รวมผลช่วงใหม่เข้ากับที่เคยฟังไว้ (ช่วงที่ฟังแล้ว cov = [[เริ่ม, จบ], ...]) แล้วบันทึก */
export async function mergeRange(vid, rec, res) {
  rec = rec || { vid, lines: [], cov: [], model: 'whisper-small-q4' }
  rec.lines = rec.lines.filter((l) => l.t < res.from || l.t >= res.to).concat(res.lines).sort((a, b) => a.t - b.t)
  const cov = rec.cov.concat([[res.from, res.to]]).sort((a, b) => a[0] - b[0])
  const merged = []
  for (const c of cov) {
    const m = merged[merged.length - 1]
    if (m && c[0] <= m[1] + 0.5) m[1] = Math.max(m[1], c[1])
    else merged.push([c[0], c[1]])
  }
  rec.cov = merged
  rec.at = Date.now()
  await saveAiLyrics(vid, rec)
  return rec
}

/** ฟังแล้วหรือยัง (ณ วินาที t) */
export const covered = (rec, t) => !!rec && Array.isArray(rec.cov) && rec.cov.some(([a, b]) => t >= a - 0.01 && t < b)
/** จุดแรกที่ยังไม่ได้ฟัง ตั้งแต่ t เป็นต้นไป */
export function nextGap(rec, t) {
  let p = t
  if (!rec || !Array.isArray(rec.cov)) return p
  // ช่องว่างสั้นกว่า 0.5 วิ ระหว่างช่วงถือว่าต่อกัน (ไม่ส่งให้ AI ฟังซ้ำทั้งช่วง)
  const cov = rec.cov.slice().sort((x, y) => x[0] - y[0])
  for (const [a, b] of cov) if (p >= a - 0.5 && p < b) p = b
  return p
}

