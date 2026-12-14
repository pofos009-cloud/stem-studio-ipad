// คลังเพลงที่แยกแล้ว (IndexedDB ในเครื่อง) — แยกครบทั้งเพลงแล้วเก็บไว้ เปิดเพลงเดิมซ้ำ = เล่นได้ทันที ไม่ต้องประมวลผลใหม่
// เก็บเป็นก้อนละ 1 วิ แบบ 16 บิต (คาราโอเกะ 4 เส้น ≈ 0.35 MB/วิ → เพลง 4 นาที ≈ 85 MB บนดิสก์)
// เก็บไว้ล่าสุด MAX_SONGS เพลง เกินแล้วลบเพลงที่เปิดนานที่สุดทิ้ง

const DB = 'stem-cache'
const MAX_SONGS = 200 // คาราโอเกะ ~85 MB/เพลง · 6 แทรค ~250 MB/เพลง (200 เพลงคาราโอเกะ ≈ 17 GB — ดิสก์ C ว่าง ~170 GB)
let dbp = null

function db() {
  if (dbp) return dbp
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => {
      const d = r.result
      d.createObjectStore('songs', { keyPath: 'key' }) // ข้อมูลเพลง: key, title, duration, channels, rate, blocks, usedAt
      d.createObjectStore('blocks') // key = songKey + '#' + เลขก้อน → ArrayBuffer (Int16 เรียงเส้นต่อกัน)
    }
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
  return dbp
}

const tx = async (stores, mode, fn) => {
  const d = await db()
  return new Promise((resolve, reject) => {
    const t = d.transaction(stores, mode)
    let out
    t.oncomplete = () => resolve(out)
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error)
    out = fn(t)
  })
}

const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) })

/** กุญแจเพลง: รหัสวิดีโอ + ชนิดโมเดล + ความละเอียด (เปลี่ยนตั้งค่า = แยกใหม่) */
export const songKey = (vid, kind, quality) => `${vid}|${kind}|${quality}`

export async function hasSong(key) {
  try { return !!(await tx(['songs'], 'readonly', (t) => req(t.objectStore('songs').get(key)))) } catch { return false }
}

/**
 * บันทึกเพลงจากที่เก็บแทร็ก (PcmStore แบบ int16) — เรียกเมื่อแยกครบทั้งเพลงแล้ว
 * @param {import('./pcm-store.js').PcmStore} store
 */
export async function saveSong(key, store, { title, duration }) {
  const blocks = [...store.blocks.keys()].sort((a, b) => a - b)
  const B = store.block
  await tx(['songs', 'blocks'], 'readwrite', (t) => {
    const bs = t.objectStore('blocks')
    for (const idx of blocks) {
      const planes = store.blocks.get(idx)
      const buf = new Int16Array(B * store.channels)
      planes.forEach((p, c) => buf.set(p, c * B))
      bs.put(buf.buffer, key + '#' + idx)
    }
    t.objectStore('songs').put({ key, title, duration, channels: store.channels, rate: store.rate, blocks, usedAt: Date.now() })
  })
  await trim()
}

/** โหลดเพลงที่บันทึกไว้ใส่ที่เก็บแทร็ก → คืน true ถ้ามี · expectDur = ความยาวคลิปตอนนี้ (กันโหลดผิดเพลงตอนเปลี่ยนคลิป) */
export async function loadSong(key, store, expectDur) {
  const meta = await tx(['songs'], 'readonly', (t) => req(t.objectStore('songs').get(key)))
  if (!meta || meta.channels !== store.channels || meta.rate !== store.rate) return false
  if (expectDur && Math.abs(meta.duration - expectDur) > 1.5) return false
  const B = store.block
  const bufs = await tx(['blocks'], 'readonly', (t) => Promise.all(meta.blocks.map((idx) => req(t.objectStore('blocks').get(key + '#' + idx)))))
  meta.blocks.forEach((idx, i) => {
    const buf = bufs[i]
    if (!buf) return
    const all = new Int16Array(buf)
    const planes = []
    for (let c = 0; c < store.channels; c++) planes.push(all.slice(c * B, (c + 1) * B))
    store.blocks.set(idx, planes)
  })
  const total = Math.ceil(meta.duration * store.rate)
  store.filled.add(0, total)
  meta.usedAt = Date.now()
  tx(['songs'], 'readwrite', (t) => t.objectStore('songs').put(meta)).catch(() => {})
  return true
}

export async function listSongs() {
  try {
    const all = await tx(['songs'], 'readonly', (t) => req(t.objectStore('songs').getAll()))
    return all.sort((a, b) => b.usedAt - a.usedAt)
  } catch { return [] }
}

export async function removeSong(key) {
  const meta = await tx(['songs'], 'readonly', (t) => req(t.objectStore('songs').get(key)))
  if (!meta) return
  await tx(['songs', 'blocks'], 'readwrite', (t) => {
    for (const idx of meta.blocks) t.objectStore('blocks').delete(key + '#' + idx)
    t.objectStore('songs').delete(key)
  })
}

async function trim() {
  const all = await listSongs()
  for (const s of all.slice(MAX_SONGS)) await removeSong(s.key)
}

// ---------- บันทึก/อ่านทีละก้อน (ใช้ระหว่างเล่น) ----------

/** ข้อมูลเพลงที่บันทึกไว้ (มี blocks = เลขก้อนที่มีบนดิสก์) หรือ null */
export async function songMeta(key) {
  try { return (await tx(['songs'], 'readonly', (t) => req(t.objectStore('songs').get(key)))) || null } catch { return null }
}

/** เขียนก้อนที่แยกเสร็จแล้วลงดิสก์ (ทีละไม่กี่ก้อน ไม่ให้เขียนก้อนใหญ่จนกระตุก) */
export async function putBlocks(key, store, idxs, { title, duration }) {
  const B = store.block
  let isNew = false
  await tx(['songs', 'blocks'], 'readwrite', (t) => {
    const bs = t.objectStore('blocks')
    for (const idx of idxs) {
      const planes = store.blocks.get(idx)
      if (!planes) continue
      const buf = new Int16Array(B * store.channels)
      planes.forEach((pl, c) => buf.set(pl, c * B))
      bs.put(buf.buffer, key + '#' + idx)
    }
    const ss = t.objectStore('songs')
    const r = ss.get(key)
    r.onsuccess = () => {
      const m = r.result || { key, title, duration, channels: store.channels, rate: store.rate, blocks: [] }
      if (!r.result) isNew = true
      const set = new Set(m.blocks)
      for (const i of idxs) set.add(i)
      m.blocks = [...set].sort((a, b) => a - b)
      m.title = title || m.title
      m.duration = duration || m.duration
      m.usedAt = Date.now()
      ss.put(m)
    }
  })
  if (isNew) trim().catch(() => {})
}

/** อ่านก้อนจากดิสก์ → [{ idx, planes }] (ยังไม่ใส่ที่เก็บ — ให้ผู้เรียกเช็กก่อนว่ายังเป็นเพลงเดิม) */
export async function getBlocks(key, channels, B, idxs) {
  const bufs = await tx(['blocks'], 'readonly', (t) => Promise.all(idxs.map((i) => req(t.objectStore('blocks').get(key + '#' + i)))))
  const out = []
  idxs.forEach((idx, i) => {
    const buf = bufs[i]
    if (!buf) return
    const all = new Int16Array(buf)
    const planes = []
    for (let c = 0; c < channels; c++) planes.push(all.slice(c * B, (c + 1) * B))
    out.push({ idx, planes })
  })
  return out
}

/** ใส่ก้อนที่อ่านมาลงที่เก็บแทร็ก (นับว่าแยกเสร็จแล้ว) */
export function applyBlocks(store, items, total) {
  const B = store.block
  for (const { idx, planes } of items) {
    store.blocks.set(idx, planes)
    store.filled.add(idx * B, Math.min((idx + 1) * B, total))
  }
}

