// 🎼 เนื้อเพลงที่มีเวลากำกับ (LRC) จาก LRCLIB: อ่านไฟล์ LRC · เลือกผลที่ตรงเพลงที่สุด · เลื่อนเวลาให้ตรงกับเวอร์ชันวิดีโอ
// เวลาใน LRC ส่วนใหญ่ทำจากเวอร์ชันอัลบั้ม แต่ MV มักมีอินโทร/ฉากพูดเพิ่ม → เทียบกับจุดเริ่มร้องจริงจากเสียงร้องที่แยกแล้ว

/** อ่านข้อความ LRC → [{ t, s }] เรียงตามเวลา (บรรทัดว่าง = ช่วงดนตรี ข้าม · หนึ่งบรรทัดมีหลายเวลาได้) */
export function parseLrc(text) {
  const out = []
  const om = /\[offset:\s*([+-]?\d+)\s*\]/i.exec(String(text || ''))
  const off = om ? Number(om[1]) / 1000 : 0 // แท็ก [offset:ms] บวก = เลื่อนเนื้อขึ้นก่อน (มาตรฐาน LRC)
  for (const raw of String(text || '').split(/\r?\n/)) {
    const tags = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)]
    if (!tags.length) continue
    const s = raw.replace(/\[[^\]]*\]/g, '').replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '').trim()
    for (const m of tags) {
      const t = Number(m[1]) * 60 + Number(String(m[2]).replace(':', '.')) - off
      if (Number.isFinite(t)) out.push({ t: Math.max(0, t), s })
    }
  }
  out.sort((a, b) => a.t - b.t)
  // ความยาวบรรทัด = ถึงบรรทัดถัดไป (ไม่เกิน 8 วิ) · บรรทัดว่างใช้เป็นจุดจบของบรรทัดก่อนหน้าแล้วทิ้ง
  const lines = []
  for (let i = 0; i < out.length; i++) {
    if (!out[i].s) continue
    const nx = out[i + 1]
    lines.push({ t: out[i].t, d: Math.max(0.5, Math.min(8, nx ? nx.t - out[i].t : 4)), s: out[i].s })
  }
  return lines
}

const norm = (x) => String(x || '').toLowerCase().replace(/\(.*?\)|\[.*?\]|（.*?）/g, ' ').replace(/feat\.?.*$|ft\.?.*$/i, '').replace(/[^\p{L}\p{N}]/gu, '')
const has = (a, b) => !!a && !!b && (a.includes(b) || b.includes(a))
const norm2 = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
/** คำในวงเล็บของชื่อเพลงที่บอกเวอร์ชัน (ไม่นับ feat./ร่วมกับ/เพลงประกอบ/official) */
function qualifiers(track) {
  const out = []
  for (const m of String(track || '').matchAll(/[(（[]([^)）\]]+)[)）\]]/g)) {
    const q = m[1]
    if (/feat|ft\.|ร่วมกับ|เพลงประกอบ|ost|official|from|prod/i.test(q)) continue
    const n = norm2(q)
    if (n.length >= 2) out.push(n)
  }
  return out
}

/** เลือกผลจาก LRCLIB ที่ตรงเพลงที่สุด: ชื่อเพลงต้องตรง · ศิลปินตรงได้คะแนนเพิ่ม · ความยาว: วิดีโอยาวกว่าได้ถึง 90 วิ (MV มีอินโทร) สั้นกว่าได้ 5 วิ
 *  ไม่ระบุว่าเป็น Live แต่ผลเป็น Live → หักคะแนน · คืน null ถ้าไม่มีอันไหนผ่าน */
export function pickLrc(results, { song, artist, dur, title }) {
  const ns = norm(song), na = norm(artist), wantLive = /live|คอนเสิร์ต|concert/i.test(title || '')
  let best = null
  for (const r of results || []) {
    if (!r || !r.syncedLyrics || r.instrumental) continue
    const nt = norm(r.trackName)
    if (!ns || !nt) continue
    const titleOk = nt === ns ? 1 : has(nt, ns) ? 0.85 : 0
    if (!titleOk) continue
    const artistOk = !na ? 0.5 : has(norm(r.artistName), na) ? 1 : 0
    let score = titleOk * 3 + artistOk * 2
    const diff = dur > 0 && r.duration > 0 ? dur - r.duration : 0 // บวก = วิดีโอยาวกว่า
    if (dur > 0 && r.duration > 0) {
      if (diff < -5 || diff > 90) continue
      score -= Math.abs(diff) <= 3 ? 0 : Math.min(1.5, Math.abs(diff) / 40)
    }
    const isLive = /live|concert|คอนเสิร์ต/i.test((r.trackName || '') + ' ' + (r.albumName || ''))
    if (isLive && !wantLive) score -= 1.5
    // คำในวงเล็บบอกเวอร์ชัน เช่น (3am call) กับ (Final Call) → ตรงกับชื่อคลิปได้คะแนน · ไม่มีในชื่อคลิปถูกหัก
    const nTitle = norm2(title)
    for (const q of qualifiers(r.trackName)) score += nTitle.includes(q) ? 1 : -0.8
    if (!best || score > best.score) best = { score, r, diff }
  }
  return best && best.score >= 3.5 ? best : null
}

/** หาเวลาที่ต้องเลื่อน: จุดเริ่มบรรทัด LRC (เลื่อน off แล้ว) ตรงกับจุดเริ่มร้องจริงได้มากที่สุด
 *  starts / phr ต้องเรียงตามเวลา · นับเฉพาะบรรทัดที่อยู่ในช่วงที่วิเคราะห์เสียงแล้ว (ก่อน cov) */
export function bestOffset(starts, phrStarts, { min = -20, max = 90, step = 0.1, tol = 0.35, cov = Infinity, covFrom = 0 } = {}) {
  const near = (t) => { // ระยะถึงจุดเริ่มร้องที่ใกล้สุด (ค้นแบบแบ่งครึ่ง)
    let lo = 0, hi = phrStarts.length - 1, bestD = Infinity
    while (lo <= hi) { const m = (lo + hi) >> 1; const d = phrStarts[m] - t; if (Math.abs(d) < bestD) bestD = Math.abs(d); if (d < 0) lo = m + 1; else hi = m - 1 }
    return bestD
  }
  let best = { off: 0, hit: -1, n: 0, dist: Infinity }
  const all = []
  for (let off = min; off <= max + 1e-9; off += step) {
    let hit = 0, n = 0, dist = 0
    for (const s of starts) { const t = s + off; if (t < Math.max(0, covFrom) || t >= cov) continue; n++; const d = near(t); if (d <= tol) { hit++; dist += d } }
    all.push([off, hit])
    // ตรงจำนวนเท่ากัน = เลือกที่ระยะรวมน้อยกว่า (ตรงกลางจริง) แล้วค่อยเลือกที่เลื่อนน้อยกว่า
    if (hit > best.hit || (hit === best.hit && (dist < best.dist - 1e-6 || (Math.abs(dist - best.dist) <= 1e-6 && Math.abs(off) < Math.abs(best.off))))) best = { off: Math.round(off * 10) / 10, hit, n, dist }
  }
  // ค่าอันดับสองที่อยู่ห่างจากค่าดีสุดเกิน 1 วิ (ไว้ดูว่าชนะขาดหรือแค่บังเอิญ)
  let second = 0
  for (const [o, h] of all) if (Math.abs(o - best.off) > 1 && h > second) second = h
  best.second = second
  return best
}

/** เลื่อนเวลา LRC ให้ตรงวิดีโอ: (1) เลื่อนทั้งเพลง (2) ปรับทีละช่วง 6 บรรทัด ±4 วิ (MV ตัดต่อ) (3) ขยับแต่ละบรรทัดเข้าจุดเริ่มร้อง ±0.5 วิ
 *  คืน { lines, offset, hit, n, confident } · ไม่มั่นใจ (ตรงน้อยกว่า 30%) = ไม่เลื่อน */
export function alignLrc(lines, phr, covIn = Infinity, range = null) {
  // ช่วงที่วิเคราะห์เสียงร้องแล้ว: ตัวเลข = [0, ถึง) · [เริ่ม, ถึง) = เปิดระบบกลางเพลง
  const [c0, cov] = Array.isArray(covIn) ? covIn : [0, covIn]
  const L = lines.map((x) => Object.assign({}, x))
  if (!phr || phr.length < 3 || L.length < 3) return { lines: L, offset: 0, hit: 0, n: 0, confident: false }
  const ps = phr.map((p) => p[0]).sort((a, b) => a - b)
  const g = bestOffset(L.map((x) => x.t), ps, Object.assign({ cov, covFrom: c0 }, range || {}))
  // มั่นใจ = ตรง ≥ 40% และชนะค่าอันดับสองขาด (เดิม PORZAX: −14 วิ กับ +16 วิ ตรงพอๆ กัน = เดาสุ่ม)
  const confident = g.n >= 4 && g.hit >= Math.max(3, g.n * 0.4) && g.hit >= g.second * 1.25 && g.hit - g.second >= Math.max(2, Math.ceil(g.n * 0.1))
  if (!confident) return { lines: L, offset: 0, hit: g.hit, n: g.n, confident: false, guess: g.hit > 0 ? g.off : 0 } // guess = ค่าเลื่อนที่ดีที่สุด (ไว้ใช้เมื่อไม่มีแหล่งอื่นเลย)
  for (const x of L) x.t += g.off
  // ทีละช่วง: MV ตัดต่อ/ท่อนยาวกว่าอัลบั้ม → แต่ละช่วงคลาดไม่เท่ากัน
  for (let a = 0; a < L.length; a += 6) {
    const blk = L.slice(a, a + 6)
    if (blk[0].t >= cov) break
    const loc = bestOffset(blk.map((x) => x.t), ps, { min: -4, max: 4, cov, covFrom: c0 })
    if (loc.n >= 3 && loc.hit >= 3 && loc.off !== 0) for (const x of blk) x.t += loc.off
  }
  // ขยับเข้าจุดเริ่มร้องที่ใกล้สุด (เฉพาะช่วงที่วิเคราะห์แล้ว)
  for (const x of L) {
    if (x.t >= cov || x.t < c0) continue
    let bestP = null
    for (const p of ps) { const d = Math.abs(p - x.t); if (d <= 0.5 && (bestP == null || d < Math.abs(bestP - x.t))) bestP = p }
    if (bestP != null) { x.t = bestP; x.snap = true }
  }
  // เวลาต้องเดินหน้า + ความยาวไม่ทับบรรทัดถัดไป
  for (let i = 1; i < L.length; i++) if (L[i].t < L[i - 1].t + 0.3) L[i].t = L[i - 1].t + 0.3
  for (let i = 0; i + 1 < L.length; i++) L[i].d = Math.max(0.4, Math.min(L[i].d, L[i + 1].t - L[i].t))
  return { lines: L, offset: g.off, hit: g.hit, n: g.n, confident: true }
}

/** อ่าน SRT → [{ t, d, s }] (หลายบรรทัดในช่องเดียวรวมเป็นบรรทัดเดียว) */
export function parseSrt(text) {
  const out = []
  const ts = (h, m, sec, ms) => Number(h || 0) * 3600 + Number(m) * 60 + Number(sec) + Number(String(ms).padEnd(3, '0')) / 1000 // VTT ของ YouTube ไม่มีชั่วโมง
  for (const blk of String(text || '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const m = /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})[^\n]*/.exec(blk)
    if (!m) continue
    const t = ts(m[1], m[2], m[3], m[4]), t2 = ts(m[5], m[6], m[7], m[8])
    const body = blk.slice(blk.indexOf(m[0]) + m[0].length).split('\n').map((x) => x.replace(/<[^>]+>/g, '').trim()).filter(Boolean).join(' ')
    if (body) out.push({ t, d: Math.max(0.4, t2 - t), s: body })
  }
  return out.sort((a, b) => a.t - b.t)
}

/** แยกชนิดข้อความที่วางมา: 'lrc' (มี [mm:ss]) · 'srt' (มี -->) · 'text' */
export function lyricsKind(text) {
  const t = String(text || '')
  if ((t.match(/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/g) || []).length >= 3) return 'lrc'
  if ((t.match(/-->/g) || []).length >= 3) return 'srt'
  return 'text'
}

// ข้อความขยะที่ติดมาจากเว็บเนื้อเพลง/คอร์ด (ปุ่ม ป้าย เครดิต โฆษณา)
const JUNK = /^(advertisement|โฆษณา|แก้ไข|เพลงโปรด|แชร์|share|print|พิมพ์|full|scroll|metronome|compact|คอร์ดเพลง.*dochord|ดูคอร์ด|โหลด|download|อ่านต่อ|ความคิดเห็น|comments?|copyright|©|https?:\/\/|www\.)/i
/** ทำความสะอาดเนื้อเพลงที่วาง/อ่านมา: ตัดข้อความขยะ บรรทัดว่างซ้อน บรรทัดที่มีแต่สัญลักษณ์ · ช่องว่างเกิน */
export function cleanLyrics(lines) {
  const out = []
  for (const raw of lines || []) {
    const t = String(raw || '').replace(/\s+/g, ' ').trim()
    if (!t) continue
    if (JUNK.test(t)) continue
    if (!/[\p{L}\p{N}]/u.test(t)) continue // มีแต่สัญลักษณ์
    if (/^(เนื้อเพลง|lyrics?)\s*[:：]?$/i.test(t)) continue
    out.push(t)
  }
  return out
}

