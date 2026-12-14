// 🎵 คลิปนี้เป็นเพลงไหม (เจ้าของ 20 พ.ย.: "อันไหนไม่ใช่เพลง ก็ไม่ต้องเปิดเว็บหา")
// ใช้ข้อมูลที่หน้า YouTube มีอยู่แล้ว ไม่ต้องใช้เน็ต/AI: หมวดคลิป (genre) · ชื่อช่อง · คำในชื่อคลิป · ความยาว
// คืน { music: true | false | null, why } — null = ไม่แน่ใจ (ทำเหมือนเพลงตามเดิม ไม่ตัดฟีเจอร์ทิ้ง)

const MUSIC_WORD = /(\bM\/?V\b|official\s*(music\s*)?(video|audio|mv)|\blyrics?\b|\baudio\b|karaoke|คาราโอเกะ|\bcover\b|acoustic|live\s*session|\bremix\b|\bfeat\.|\bft\.|เพลง|คอร์ด|เนื้อเพลง|\bOST\b|ประกอบละคร|ประกอบซีรีส์|ลูกทุ่ง|หมอลำ|\bconcert\b|คอนเสิร์ต|\bplaylist\b)/i
const NOT_MUSIC_WORD = /(พากย์|ตอนที่|\bEP\.?\s?\d+|รีวิว|\breview\b|gameplay|\bgame\b|เกม|ข่าว|\bnews\b|podcast|พอดแคสต์|\bvlog\b|สอน|tutorial|unbox|แกะกล่อง|reaction|รีแอค|highlight|ไฮไลท์|ทำอาหาร|สูตร|\bcooking\b|mukbang|กินโชว์|ตอนจบ|full\s*episode|สารคดี|documentary)/i
const MUSIC_GENRE = /^music$/i

/** @param {{ title?: string, genre?: string, channel?: string, dur?: number }} m */
export function musicOf(m) {
  const title = String((m && m.title) || '')
  const genre = String((m && m.genre) || '').trim()
  const channel = String((m && m.channel) || '').trim()
  const dur = Number(m && m.dur) || 0
  const word = MUSIC_WORD.test(title)
  const notWord = NOT_MUSIC_WORD.test(title)
  if (MUSIC_GENRE.test(genre)) return { music: true, why: 'หมวดเพลงของ YouTube' }
  if (/ - topic$/i.test(channel) || /vevo/i.test(channel)) return { music: true, why: 'ช่องเพลง' }
  if (word && !notWord) return { music: true, why: 'ชื่อคลิปเป็นเพลง' }
  if (notWord && !word) return { music: false, why: 'ชื่อคลิปไม่ใช่เพลง' }
  if (genre && !word) return { music: false, why: 'หมวด ' + genre }
  if (dur > 15 * 60 && !word) return { music: false, why: 'ยาวเกิน 15 นาที' }
  return { music: null, why: '' }
}

