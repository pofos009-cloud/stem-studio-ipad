// จัดข้อความเนื้อเพลงให้อ่านง่าย: ตัดป้าย [เพลง] [เสียงร้องเพลง] [Music] ♪ ออก · ตัดบรรทัดยาวเป็นท่อนสั้นพอดีจอ

// ป้ายในวงเล็บที่คำบรรยายอัตโนมัติชอบแทรก (ไม่ใช่เนื้อร้อง)
const TAG = /[[(（【]\s*(?:เพลง|ดนตรี|เสียงร้องเพลง|เสียงเพลง|เสียงดนตรี|ร้องเพลง|เสียง[^\])）】]{0,12}|ปรบมือ|หัวเราะ|music|applause|laughter|laughs|singing|instrumental|♪+)\s*[\])）】]/gi
const NOTES = /[♪♫♬♩]+/g

/** ตัดป้ายและสัญลักษณ์โน้ตออก · ช่องว่างซ้ำเหลือช่องเดียว */
export function cleanLyric(s) {
  return String(s || '')
    .replace(TAG, ' ')
    .replace(NOTES, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// สระ/วรรณยุกต์ไทยที่ต้องติดกับตัวอักษรข้างหน้า (ห้ามตัดบรรทัดก่อนตัวเหล่านี้)
const COMBINING = /[ัิ-ฺ็-๎]/
const LEADING = /[เ-ไ]/ // สระหน้า เ แ โ ใ ไ — ห้ามตัดหลังตัวเหล่านี้

/** หาตำแหน่งตัดที่ปลอดภัย (ไม่ตัดกลางสระ/วรรณยุกต์) ที่ไม่เกิน pos */
function safeCut(s, pos) {
  let p = Math.min(pos, s.length)
  while (p > 1 && (COMBINING.test(s[p]) || LEADING.test(s[p - 1]))) p--
  return p
}

/**
 * ตัดข้อความยาวเป็นท่อนละไม่เกิน max ตัวอักษร — ตัดที่ช่องว่างก่อน ถ้าคำยาวเกิน (ภาษาไทยมักไม่เว้นวรรค) ตัดตามความยาวแบบไม่ตัดกลางสระ
 * @returns {string[]}
 */
export function splitChunks(text, max = 40) {
  const s = cleanLyric(text)
  if (!s) return []
  if (s.length <= max) return [s]
  const out = []
  let cur = ''
  for (const w of s.split(' ')) {
    let word = w
    while (word.length > max) {
      // คำเดียวยาวเกิน → ตัดเป็นชิ้นตามความยาว
      if (cur) { out.push(cur); cur = '' }
      const p = safeCut(word, max)
      out.push(word.slice(0, p))
      word = word.slice(p)
    }
    if (!word) continue
    if (!cur) cur = word
    else if (cur.length + 1 + word.length <= max) cur += ' ' + word
    else { out.push(cur); cur = word }
  }
  if (cur) out.push(cur)
  return out
}

/**
 * บรรทัดเนื้อเพลงที่มีเวลา (t เริ่ม, d ยาว) แต่ข้อความยาว → เลือกท่อนที่กำลังร้องตามเวลาที่ผ่านไป
 * @returns {{ now: string, next: string }}
 */
export function pickChunk(line, t, max = 40) {
  const parts = splitChunks(line.s, max)
  if (parts.length <= 1) return { now: parts[0] || '', next: '' }
  const d = Math.max(0.5, line.d || 3)
  const k = Math.max(0, Math.min(parts.length - 1, Math.floor(((t - line.t) / d) * parts.length)))
  return { now: parts[k], next: parts[k + 1] || '' }
}

