// อ่านรูปคอร์ดที่ผู้ใช้แคปเอง (OCR ในเครื่อง ไม่ส่งรูปออกนอกเครื่อง) → แผ่นคอร์ดของเรา
// Tesseract (ไทย + อังกฤษ) อยู่ใน vendor/tesseract/ · โหลดเมื่อกดอ่านครั้งแรก · อ่านเสร็จปิดทิ้ง คืนหน่วยความจำ
// แยกบรรทัด "คอร์ด" (C Em Am/G …) กับบรรทัด "เนื้อร้อง" แล้วจับคู่: คอร์ดวางเหนือคำตามตำแหน่งแนวนอนในรูป

// ชื่อคอร์ด: ราก A–G (#/b) + ชนิด + ตัวเลข + เบส /X
export const CHORD_RE = /^[A-G](#|b|♯|♭)?(m|maj|min|dim|aug|sus|add|M)?\d{0,2}(sus\d|add\d|b5|#5|b9|#9)?(\/[A-G](#|b|♯|♭)?)?$/
const SECTION_RE = /^(intro|instru|instrumental|solo|outro|ending|hook|pre-?hook|chorus|verse|ท่อน\S*|ดนตรี|โซโล่|จบ)\b/i
/** แก้ชื่อคอร์ดที่ตัวอ่านเห็นผิดบ่อย: ตัว C เล็กๆ → o / 0 / O / c (วัดจริง: "C#" → "o#", "0#") · ตัดวงเล็บ/ดอกจัน */
export function fixChord(w) {
  let t = String(w || '').replace(/[(),*]/g, '').replace(/^[^A-Za-z0-9]+/, '').replace(/[^A-Za-z0-9#♯♭]+$/, '') // ตัดจุด/ขีดที่ติดหน้า-หลัง (".o#")
  if (CHORD_RE.test(t)) return t
  // ตัวที่ตัวอ่านสับสนบ่อย (วัดจริง): C→o/0/O/c · #→l/I/| · b→o ("Bbm"→"Bom") — ลองแก้ทีละแบบ เอาแบบแรกที่เป็นคอร์ดจริง
  const first = /^[oO0c]/.test(t) ? ['C' + t.slice(1), t] : [t]
  for (const a of first) {
    const tries = [a, a[0] + a.slice(1).replace(/^[lI|!]/, '#'), a[0] + a.slice(1).replace(/^o/, 'b'), a.replace(/^([A-G])o/, '$1b')]
    for (const v of tries) if (CHORD_RE.test(v)) return v
  }
  return t
}
const isChordTok = (w) => CHORD_RE.test(fixChord(w))

/** บรรทัดนี้เป็นบรรทัดคอร์ดล้วนไหม (คำส่วนใหญ่เป็นชื่อคอร์ด ไม่มีอักษรไทย) */
export function isChordLine(text) {
  const t = String(text || '').replace(/\(\s*\d+\s*times?\s*\)|\bx\s*\d+\b/gi, ' ').replace(/[|:]/g, ' ').trim() // ตัด "(2 Times)" "x2" ออกก่อน
  if (!t) return false
  // ขยะจากตัวอ่าน (จุด ขีด ตัวไทยตัวเดียว เลขไทย) ไม่นับ — วัดจริง: "๓ C" ". Em" "Am ด"
  let toks = t.split(/\s+/).filter((w) => w && !isNoise(w))
  // บรรทัดที่มีชื่อคอร์ดอยู่แล้ว: คำไทยสั้นๆ ≤ 2 ตัวคือคอร์ดที่อ่านผิด (วัดจริง: "C" → "เฒ") ไม่ใช่เนื้อร้อง
  if (toks.some(isChordTok)) toks = toks.filter((w) => !(/[฀-๿]/.test(w) && w.replace(/[ัิ-ฺ็-๎]/g, '').length <= 2))
  if (!toks.length || toks.some((w) => /[฀-๿]/.test(w))) return false // มีคำไทยจริง = เนื้อร้อง
  const ok = toks.filter(isChordTok).length
  return ok >= Math.max(1, Math.ceil(toks.length * 0.7))
}
/** บรรทัดขยะ (ขอบรูป/โฆษณา/รูปวาดคอร์ด): ไม่มีตัวไทย และไม่มีคำอังกฤษจริงยาว ≥ 4 ตัว — วัดจริง: "[ey" "cl 8" "Co WWF NN TR TW" */
export function isJunkLine(text) {
  const t = String(text || '')
  // มีตัวไทยแต่น้อย ปนสัญลักษณ์/เลข/อังกฤษ และสั้น = เศษคอร์ด/ขอบรูป (วัดจริง ". เซซี ol )" "จท 1 7.4 เว")
  const chars = t.replace(/\s/g, '')
  const th = (chars.match(/[฀-๿]/g) || []).length
  if (th && chars.length <= 14 && th / chars.length < 0.6 && !/[A-Za-z]{4,}/.test(t)) return true
  if (/[ก-ฮ]/.test(t)) return false
  return !/[A-Za-z]{4,}/.test(t.replace(/[A-Z]{2,}/g, '')) // ตัวใหญ่ล้วนสั้นๆ (WWF NN) ไม่นับเป็นคำ
}
/** ขยะตัวเล็กที่ตัวอ่านเห็นผิด: สัญลักษณ์ล้วน หรืออักษรไทย/เลขไทยตัวเดียว (ไม่นับสระ/วรรณยุกต์) */
function isNoise(w) {
  if (/^[^\w฀-๿#♯♭]+$/.test(w)) return true
  const base = w.replace(/[ัิ-ฺ็-๎]/g, '')
  return /^[฀-๿]$/.test(base) || /^[๐-๙]+$/.test(w) || /^[a-z]$/.test(w) || /^\d{1,2}$/.test(w) // ตัวพิมพ์เล็กตัวเดียว (คอร์ดเป็นพิมพ์ใหญ่เสมอ) · เลขโดดๆ
}

/**
 * แปลงผลอ่านจาก Tesseract → รายการแผ่นคอร์ด
 * @param lines [{ text, bbox:{x0,y0,x1,y1}, words:[{ text, bbox }] }] เรียงจากบนลงล่าง
 * @returns [{ type:'line', text, chords:[{pos,name}] } | { type:'inst', label, chords:[names] }]
 */
export function parseOcrLines(lines) {
  const L = (lines || []).map((l) => ({ text: String(l.text || '').replace(/\s+/g, ' ').trim(), bbox: l.bbox || { x0: 0, x1: 1, y0: 0, y1: 1 }, words: l.words || [] }))
    .filter((l) => l.text && l.text.split(' ').some((w) => !isNoise(w))) // บรรทัดขยะล้วน (ท . ๓) ทิ้ง
    .filter((l) => isChordLine(l.text) || SECTION_RE.test(l.text) || !isJunkLine(l.text))
  const out = []
  for (let i = 0; i < L.length; i++) {
    const l = L[i]
    // ท่อนดนตรี: "INTRO : C | Em | Am | F" หรือ "INSTRU :" ตามด้วยบรรทัดคอร์ด
    const sec = l.text.match(SECTION_RE)
    if (sec) {
      let rest = l.text.slice(sec[0].length).replace(/^[\s:：*-]+/, '')
      let chords = rest.split(/[\s|]+/).map(fixChord).filter((w) => CHORD_RE.test(w))
      if (!chords.length && L[i + 1] && isChordLine(L[i + 1].text)) { chords = L[i + 1].text.split(/[\s|]+/).map(fixChord).filter((w) => CHORD_RE.test(w)); i++ }
      const times = (rest + ' ' + (L[i] ? L[i].text : '')).match(/\(?\s*(\d+)\s*times?\s*\)?|x\s*(\d+)/i)
      out.push({ type: 'inst', label: sec[0].toUpperCase(), chords, times: times ? Number(times[1] || times[2]) : 0 })
      continue
    }
    if (isChordLine(l.text)) {
      const nx = L[i + 1]
      const words = (l.words.length ? l.words : l.text.split(/\s+/).map((t, k, a) => ({ text: t, bbox: { x0: l.bbox.x0 + ((l.bbox.x1 - l.bbox.x0) * k) / a.length, x1: 0 } }))).filter((w) => isChordTok(w.text))
      if (nx && !isChordLine(nx.text) && !SECTION_RE.test(nx.text)) {
        // คอร์ดเหนือเนื้อร้อง: ตำแหน่งตามแนวนอนเทียบกับความกว้างบรรทัดเนื้อร้อง
        const x0 = nx.bbox.x0, w = Math.max(1, nx.bbox.x1 - nx.bbox.x0)
        const chords = words.map((c) => ({ pos: Math.max(0, Math.min(0.95, (c.bbox.x0 - x0) / w)), name: fixChord(c.text) }))
        out.push({ type: 'line', text: nx.text, chords })
        i++
      } else {
        out.push({ type: 'inst', label: '', chords: words.map((c) => fixChord(c.text)), times: 0 })
      }
      continue
    }
    out.push({ type: 'line', text: l.text, chords: [] })
  }
  return out
}

// ---------- เปลี่ยนคีย์ชื่อคอร์ด (ข้อความ) ----------
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const IDX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
function noteIdx(n) {
  const m = /^([A-G])(#|b|♯|♭)?$/.exec(n)
  if (!m) return -1
  return (IDX[m[1]] + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0) + 12) % 12
}
/** "Am7/G" + 2 → "Bm7/A" · ใช้แฟลตถ้าคอร์ดเดิมเขียนแบบแฟลต */
export function transposeChord(name, semis) {
  const s = Math.round(semis || 0)
  const m = /^([A-G](?:#|b|♯|♭)?)(.*?)(?:\/([A-G](?:#|b|♯|♭)?))?$/.exec(String(name || '').trim())
  if (!m || !s) return name
  const flat = /b|♭/.test(m[1]) || /b|♭/.test(m[3] || '')
  const tr = (n) => { const i = noteIdx(n); return i < 0 ? n : (flat ? FLAT : SHARP)[(((i + s) % 12) + 12) % 12] }
  return tr(m[1]) + m[2] + (m[3] ? '/' + tr(m[3]) : '')
}

// ---------- ตัวอ่าน (เบราว์เซอร์เท่านั้น) ----------
let worker = null
let chordWorker = null
let lastH = 0 // ความสูงรูปที่เพิ่งเตรียม (ทิ้งบรรทัดที่ขอบรูปตัดครึ่ง)
let progressFn = null // เปอร์เซ็นต์ของงานอ่านปัจจุบัน
/**
 * หาคอลัมน์ในรูป (หน้าเว็บคอร์ดมักแบ่ง 2–4 คอลัมน์ · วัดจริง: แคปทั้งหน้าแล้วตัวอ่านอ่านข้ามคอลัมน์ ได้แค่ช่วงต้นเพลง)
 * @param ink จำนวนจุดสีเข้มในแต่ละแนวตั้ง x · @param H ความสูงรูป
 * @returns [[x0, x1], …] เรียงซ้ายไปขวา
 */
export function findColumns(ink, H) {
  const W = ink.length
  const empty = (x) => ink[x] <= Math.max(1, H * 0.002)
  const minGap = Math.max(10, Math.round(W * 0.012)), minCol = Math.max(30, Math.round(W * 0.06))
  const cols = []
  let x = 0
  while (x < W) {
    while (x < W && empty(x)) x++
    if (x >= W) break
    const s = x
    let gap = 0
    while (x < W && gap < minGap) { gap = empty(x) ? gap + 1 : 0; x++ }
    const e = x - gap
    if (e - s >= minCol) cols.push([s, e])
    else if (cols.length && e > s) cols[cols.length - 1][1] = e // ชิ้นเล็กๆ (เช่น ขีด/จุด) รวมกับคอลัมน์ก่อนหน้า
  }
  return cols.length ? cols : [[0, W]]
}
const isDark = (d, i) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2] < 175
/** ตัวสี (คอร์ดสีน้ำเงิน/ฟ้า/ม่วงแบบเว็บคอร์ดส่วนใหญ่): น้ำเงินเด่นกว่าแดง/เขียวชัดเจน */
const isColored = (d, i) => d[i + 2] - Math.max(d[i], d[i + 1]) > 60
/** เตรียมรูปส่วนหนึ่ง (คอลัมน์) ให้อ่านง่าย: ขยายให้ตัวอักษรสูงพอ (แคปจอตัวคอร์ดสูงแค่ ~10 px อ่านผิด C→o, Em→ท) + ขาวดำคมชัด */
async function sharpen(bmp, x0 = 0, x1 = bmp.width, mode = 'all') {
  const sw = Math.max(1, x1 - x0)
  const scale = Math.max(1, Math.min(3, 2400 / sw)) // ขยายสูงสุด 3 เท่า ไม่เกินกว้าง 2400 px
  const W = Math.round(sw * scale) + 40, H = Math.round(bmp.height * scale) // เผื่อขอบขาว 20 px ซ้ายขวา
  lastH = H
  const cv = new OffscreenCanvas(W, H)
  const c = cv.getContext('2d', { willReadFrequently: true })
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H)
  c.imageSmoothingEnabled = true
  c.imageSmoothingQuality = 'high'
  c.drawImage(bmp, x0, 0, sw, bmp.height, 20, 0, W - 40, H)
  const img = c.getImageData(0, 0, W, H), d = img.data
  // ห้ามลบจุดรอบตัวสีออกจากภาพเนื้อร้อง: ขอบ ClearType ของตัวดำโดนลบไปด้วย ตัวไทยหายหมด (วัดจริง 16 พ.ย.)
  for (let p = 0, i = 0; i < d.length; p++, i += 4) {
    // ความสว่าง: สีน้ำเงิน/ดำ = ตัวอักษร (มืด) · พื้นขาว/ครีม/เทาอ่อน = พื้น
    const y = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]
    const colored = isColored(d, i)
    // all = ตัวอักษรทั้งหมด · chord = เฉพาะตัวสี (คอร์ด) · text = เฉพาะตัวดำ/เทา (เนื้อร้อง)
    const v = mode === 'chord' ? (colored && y < 215 ? 0 : 255) : mode === 'text' ? (y < 175 && !colored ? 0 : 255) : y < 175 ? 0 : 255
    d[i] = d[i + 1] = d[i + 2] = v
  }
  c.putImageData(img, 0, 0)
  return cv.convertToBlob({ type: 'image/png' })
}
/** อ่านรูป → แผ่นคอร์ด · onProgress(0–100) */
export async function ocrChordImage(blob, onProgress) {
  progressFn = onProgress || null
  const T = await import('../vendor/tesseract/tesseract.esm.min.js')
  const createWorker = T.createWorker || (T.default && T.default.createWorker) // ไฟล์ ESM ของ tesseract ส่งออกเป็น default
  const base = new URL('../vendor/tesseract/', import.meta.url).href
  if (!worker) {
    worker = await createWorker(['tha', 'eng'], 1, {
      workerPath: base + 'worker.min.js', corePath: base, langPath: base + 'lang', gzip: true, workerBlobURL: false,
      logger: (m) => { if (progressFn && m && m.status === 'recognizing text') progressFn(Math.round((((curCol ? curCol.k : 0) + (m.progress || 0)) / (curCol ? curCol.n : 1)) * 100)) },
    })
    await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }) // อ่านเป็นก้อนข้อความเรียงบรรทัด
  }
  // ---- แยกคอลัมน์ก่อน แล้วอ่านทีละคอลัมน์ ซ้าย→ขวา (ได้ทั้งเพลงเรียงถูกลำดับ) ----
  const bmp = await createImageBitmap(blob)
  const probe = new OffscreenCanvas(bmp.width, bmp.height)
  const pc = probe.getContext('2d', { willReadFrequently: true })
  pc.drawImage(bmp, 0, 0)
  const d = pc.getImageData(0, 0, bmp.width, bmp.height).data
  const ink = new Uint32Array(bmp.width)
  for (let y = 0; y < bmp.height; y++) for (let x = 0; x < bmp.width; x++) if (isDark(d, (y * bmp.width + x) * 4)) ink[x]++
  let colored = 0
  for (let i = 0; i < d.length; i += 16) if (isColored(d, i) && isDark(d, i) !== undefined) colored++
  const cols = findColumns(ink, bmp.height)
  // คอร์ดเป็นตัวสี (แบบ dochord) → แยกอ่านเนื้อร้อง (ไทย) กับคอร์ด (อังกฤษ รับแค่ตัวคอร์ด) คนละรอบ แม่นกว่าอ่านรวมมาก
  // วัดจริง: อ่านรวม "Bm A D" → "Bn ค 0" · "D A/C#" → "D AICH"
  const byColor = colored / (d.length / 16) > 0.0015
  if (byColor && !chordWorker) {
    chordWorker = await createWorker(['eng'], 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base + 'lang', gzip: true, workerBlobURL: false })
    await chordWorker.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: 'ABCDEFGabdgijmsu#/0123456789+' })
  }
  const lineList = (data) => {
    const lines = []
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) lines.push({ text: l.text, bbox: l.bbox, words: (l.words || []).map((w) => ({ text: w.text, bbox: w.bbox })) })
    // บรรทัดที่แตะขอบบน/ล่างของรูป = ถูกตัดครึ่งตอนแคป อ่านเป็นขยะ (วัดจริง "กลรไสลี๓๑=๑เ…") → ทิ้ง
    return lines.filter((l) => l.bbox.y0 > 2 && l.bbox.y1 < lastH - 3).sort((a, b) => a.bbox.y0 - b.bbox.y0)
  }
  const out = []
  try {
    for (let k = 0; k < cols.length; k++) {
      curCol = { k, n: cols.length }
      if (byColor) {
        const text = lineList((await worker.recognize(await sharpen(bmp, cols[k][0], cols[k][1], 'text'), {}, { blocks: true })).data)
        const cw = lineList((await chordWorker.recognize(await sharpen(bmp, cols[k][0], cols[k][1], 'chord'), {}, { blocks: true })).data).flatMap((l) => l.words)
        out.push(...pairChords(text, cw))
      } else {
        out.push(...parseOcrLines(lineList((await worker.recognize(await sharpen(bmp, cols[k][0], cols[k][1]), {}, { blocks: true })).data)))
      }
    }
  } finally { bmp.close(); curCol = null }
  return out
}

/**
 * จับคอร์ด (อ่านจากตัวสี มีตำแหน่ง) วางเหนือบรรทัดเนื้อร้อง (อ่านจากตัวดำ)
 * คอร์ดอยู่เหนือบรรทัดไหน → ใส่บรรทัดนั้นตามตำแหน่งแนวนอน · คอร์ดแถวเดียวกับป้ายท่อน (INTRO :) → เป็นคอร์ดของท่อน
 * คอร์ดที่ไม่มีบรรทัดรองรับ (แถวคอร์ดล้วน) → เป็นท่อนดนตรี
 */
/** แถวคอร์ดที่อ่านติดกันพร้อมขีดคั่น (วัดจริง "D|D|G|G" → "DDIGIG") → ["D","D","G","G"] · คอร์ดเดียวคืนตามเดิม */
export function splitChordRun(text) {
  const t = fixChord(text)
  if (CHORD_RE.test(t)) return [t]
  // แยกเฉพาะคำที่มีขีดคั่นจริง และยาวพอ (เศษจุด/ขีด "EE" ห้ามกลายเป็นคอร์ด — วัดจริง: ได้ E เต็มแผ่น)
  const raw = String(text || '')
  if (!/[|Il!]/.test(raw.slice(1, -1)) || raw.replace(/[^A-G]/g, '').length < 3) return []
  // ชิ้นที่ไม่มีขีดคั่นแต่ติดกัน (DD) → ตัดตามตัวอักษรราก A–G ถ้าทุกชิ้นเป็นคอร์ดและครบทุกตัวอักษร
  const pieces = (p) => {
    const f = fixChord(p)
    if (CHORD_RE.test(f)) return [f]
    const m = p.match(/[A-G](#|b)?(m(?!aj)|maj|dim|aug|sus)?\d{0,2}(\/[A-G](#|b)?)?/g) || []
    return m.length && m.join('').length >= p.length - 1 ? m : []
  }
  return String(text || '').split(/[|Il!]+/).filter(Boolean).flatMap(pieces)
}
export function pairChords(textLines, chordWords) {
  const lines = (textLines || []).map((l) => Object.assign({}, l, { text: String(l.text || '').replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.text && l.text.split(' ').some((w) => !isNoise(w)) && (SECTION_RE.test(l.text) || !isJunkLine(l.text)))
  const hs = lines.map((l) => l.bbox.y1 - l.bbox.y0).sort((a, b) => a - b)
  const lh = hs.length ? hs[hs.length >> 1] : 20
  const words = (chordWords || []).flatMap((w) => splitChordRun(w.text).map((name, k, a) => ({ name, bbox: { x0: w.bbox.x0 + ((w.bbox.x1 - w.bbox.x0) * k) / a.length, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1 } })))
  const items = lines.map((l) => {
    const sec = l.text.match(SECTION_RE)
    return { y: l.bbox.y1, l, sec, chords: [] }
  })
  const extra = []
  for (const w of words) {
    const cy = (w.bbox.y0 + w.bbox.y1) / 2
    // แถวเดียวกับป้ายท่อน
    const same = items.find((it) => it.sec && Math.abs((it.l.bbox.y0 + it.l.bbox.y1) / 2 - cy) < lh * 0.7)
    if (same) { same.chords.push(w); continue }
    // บรรทัดเนื้อร้องที่อยู่ใต้คอร์ดใกล้ที่สุด — วัดจากเส้นล่างของบรรทัด (ขอบบนโดนเศษสีของคอร์ดดันสูงขึ้นได้ · วัดจริง: คอร์ดหลุดเป็นแถวลอย)
    let best = null
    for (const it of items) {
      const gap = it.l.bbox.y1 - w.bbox.y1
      if (gap > lh * 0.3 && gap < lh * 2.3 && (!best || gap < best.gap)) best = { it, gap }
    }
    if (best && !best.it.sec) best.it.chords.push(w)
    else extra.push(w)
  }
  // แถวคอร์ดล้วน (เช่น ใต้ "INSTRU :") → รวมเป็นแถวตาม y
  const rows = []
  for (const w of extra.sort((a, b) => a.bbox.y0 - b.bbox.y0)) {
    const r = rows.find((q) => Math.abs(q.y - w.bbox.y1) < lh * 0.6)
    if (r) r.ws.push(w); else rows.push({ y: w.bbox.y1, ws: [w] })
  }
  const out = []
  for (const it of items) {
    const ws = it.chords.sort((a, b) => a.bbox.x0 - b.bbox.x0)
    if (it.sec) {
      const times = it.l.text.match(/\(?\s*(\d+)\s*times?\s*\)?|x\s*(\d+)/i)
      out.push({ y: it.y, item: { type: 'inst', label: it.sec[0].toUpperCase(), chords: ws.map((w) => w.name), times: times ? Number(times[1] || times[2]) : 0 } })
    } else {
      const x0 = it.l.bbox.x0, wd = Math.max(1, it.l.bbox.x1 - it.l.bbox.x0)
      out.push({ y: it.y, item: { type: 'line', text: it.l.text, chords: ws.map((w) => ({ pos: Math.max(0, Math.min(0.95, (w.bbox.x0 - x0) / wd)), name: w.name })) } })
    }
  }
  for (const r of rows) {
    // แถวคอร์ดล้วนต่อจากป้ายท่อนที่ยังไม่มีคอร์ด → เป็นคอร์ดของท่อนนั้น
    const prevSec = out.filter((o) => o.y < r.y && o.item.type === 'inst').pop()
    const ws = r.ws.sort((a, b) => a.bbox.x0 - b.bbox.x0)
    const names = ws.map((w) => w.name)
    const below = out.filter((o) => o.item.type === 'line' && o.y > r.y && o.y - r.y < lh * 2.5).sort((a, b) => a.y - b.y)[0]
    if (below && !below.item.chords.length) {
      const L = items.find((it) => it.y === below.y).l, x0 = L.bbox.x0, wd = Math.max(1, L.bbox.x1 - L.bbox.x0)
      below.item.chords = ws.map((w) => ({ pos: Math.max(0, Math.min(0.95, (w.bbox.x0 - x0) / wd)), name: w.name }))
    } else if (prevSec && !prevSec.item.chords.length && r.y - prevSec.y < lh * 2.5) prevSec.item.chords = names
    else out.push({ y: r.y, item: { type: 'inst', label: '', chords: names, times: 0 } })
  }
  return out.sort((a, b) => a.y - b.y).map((o) => o.item)
}
let curCol = null // คอลัมน์ที่กำลังอ่าน (คิดเปอร์เซ็นต์รวม)
export async function releaseOcr() {
  for (const w of [worker, chordWorker]) if (w) { try { await w.terminate() } catch { /* ไม่เป็นไร */ } }
  worker = null; chordWorker = null
}

/**
 * ต่อผลอ่านของรูปทีละจอ: ตัดบรรทัดที่ซ้ำตรงรอยต่อ (แคปจอถัดไปมักมีบรรทัดท้ายของจอก่อนติดมา)
 * หาส่วนท้ายของรูปก่อนที่ตรงกับส่วนต้นของรูปถัดไปยาวที่สุด (ไม่เกิน 12 รายการ · ข้อความเหมือนกันแทบทั้งหมด)
 */
export function mergeOcrParts(prev, next) {
  // อ่านบรรทัดเดียวกันจากคนละรูปอาจต่างกันนิดหน่อย → เหมือนกัน ≥ 85% ถือว่าบรรทัดเดียวกัน
  const same = (x, y) => { if (x === y) return true; if (x[0] !== y[0]) return false; const bg = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) || 0) + 1); return m }; const A = bg(x), B = bg(y); let h = 0; for (const [k, n] of A) h += Math.min(n, B.get(k) || 0); return (2 * h) / Math.max(1, x.length + y.length - 2) >= 0.8 }
  if (!prev.length) return next.slice()
  const key = (x) => (x.type === 'inst' ? 'I:' + x.chords.join('|') : 'L:' + String(x.text).replace(/\s+/g, ''))
  // เทียบเฉพาะบรรทัดเนื้อร้อง (คอร์ด/ท่อนดนตรีอ่านต่างกันได้ระหว่างรูป)
  // บรรทัดที่ขอบรูปมักถูกตัดครึ่ง (ล่างสุดของรูปก่อน / บนสุดของรูปถัดไป) → ยอมข้ามได้ฝั่งละ 0–2 บรรทัด
  // วัดจริง: รูปซ้อนกัน ~10 บรรทัด แต่บรรทัดล่างสุดของรูปแรกถูกตัดครึ่ง → แบบเดิมหารอยต่อไม่เจอ ได้บรรทัดซ้ำ
  const real = (x) => x.type === 'line' && !isJunkLine(x.text)
  const pl = prev.map((x, i) => (real(x) ? i : -1)).filter((i) => i >= 0)
  const nl = next.map((x, i) => (real(x) ? i : -1)).filter((i) => i >= 0)
  const P = pl.length
  let best = null
  for (let a = 0; a <= 2; a++) {
    for (let b = 0; b <= 2; b++) {
      for (let k = Math.min(20, P - a, nl.length - b); k >= 1; k--) {
        if (k < 2 && (a || b)) break // ข้ามขอบแล้วต้องตรงกันอย่างน้อย 2 บรรทัด กันจับผิด
        let ok = true
        for (let q = 0; q < k && ok; q++) ok = same(key(prev[pl[P - a - k + q]]), key(next[nl[b + q]]))
        if (ok) { if (!best || k > best.k) best = { a, b, k }; break }
      }
    }
  }
  if (!best) return prev.concat(next)
  const prevEnd = pl[P - best.a - 1] + 1 // ถึงบรรทัดสุดท้ายที่ตรงกัน (ตัดเศษขอบรูปทิ้ง)
  const nextStart = nl[best.b + best.k - 1] + 1 // ต่อจากบรรทัดที่ตรงกันในรูปถัดไป
  return prev.slice(0, prevEnd).concat(next.slice(nextStart))
}

