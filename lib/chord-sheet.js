// คาราโอเกะทั้งบรรทัด + แผ่นคอร์ด (คอร์ดอยู่เหนือเนื้อร้อง แบบเว็บคอร์ดเพลง)
// ฟังก์ชันล้วน ไม่แตะหน้าจอ → ทดสอบได้ (tests/chord-sheet.test.js)
import { cleanLyric } from './lyric-text.js'

// สระ/วรรณยุกต์ไทยที่ต้องติดตัวหน้า · สระหน้าที่ต้องติดตัวหลัง (ห้ามตัดตรงนี้)
const COMBINING = /[ัิ-ฺ็-๎]/
const LEADING = /[เ-ไ]/

/** ตำแหน่งตัดที่ใกล้ want ที่สุด: ช่องว่างก่อน ถ้าไม่มีช่องว่างแถวนั้นค่อยตัดแบบไม่ผ่ากลางสระ */
function cutNear(s, want) {
  let best = -1
  for (let i = 1; i < s.length; i++) if (s[i] === ' ' && (best < 0 || Math.abs(i - want) < Math.abs(best - want))) best = i
  if (best > 0 && Math.abs(best - want) <= Math.max(6, s.length * 0.25)) return { at: best, skip: 1 }
  let p = Math.max(1, Math.min(s.length - 1, want))
  while (p > 1 && (COMBINING.test(s[p]) || LEADING.test(s[p - 1]))) p--
  return { at: p, skip: 0 }
}

/** แบ่งข้อความเป็นแถวยาวใกล้เคียงกัน แถวละไม่เกิน max (ประมาณ) — ไม่ตัดกลางคำ/สระ */
export function balancedRows(text, max = 34) {
  const s = cleanLyric(text)
  if (!s) return []
  const n = Math.ceil(s.length / max)
  if (n <= 1) return [s]
  const rows = []
  let rest = s
  for (let k = n; k > 1; k--) {
    const c = cutNear(rest, Math.round(rest.length / k))
    rows.push(rest.slice(0, c.at).trim())
    rest = rest.slice(c.at + c.skip).trim()
  }
  if (rest) rows.push(rest)
  return rows.filter(Boolean)
}

/**
 * บรรทัดคาราโอเกะที่กำลังร้อง: ขึ้นทีละไม่เกิน 2 แถว (ทั้งประโยค อ่านทันร้องทัน)
 * บรรทัดยาวเกิน 2 แถว → แบ่งเป็นคู่ๆ แล้วเลือกคู่ตามเวลาที่ผ่านไป
 * @returns {{ rows: string[], t: number, d: number }} t/d = ช่วงเวลาของแถวที่โชว์ (ใช้ไล่สีตามเพลง)
 */
export function karaokeLine(line, t, max = 34) {
  const rows = balancedRows(line.s, max)
  const d = Math.max(0.5, line.d || 3)
  if (rows.length <= 2) return { rows, t: line.t, d }
  const total = rows.reduce((a, r) => a + r.length, 0)
  const pairs = []
  for (let i = 0; i < rows.length; i += 2) pairs.push(rows.slice(i, i + 2))
  // เวลาของแต่ละคู่ตามสัดส่วนความยาวตัวอักษร (ร้องยาวใช้เวลานาน)
  let acc = 0
  for (const p of pairs) {
    const len = p.reduce((a, r) => a + r.length, 0)
    const t0 = line.t + (acc / total) * d
    const dd = (len / total) * d
    acc += len
    if (t < t0 + dd || p === pairs[pairs.length - 1]) return { rows: p, t: t0, d: dd }
  }
  return { rows: pairs[0], t: line.t, d }
}

/**
 * คอร์ดที่เปลี่ยนในช่วง [t0, t0+d] → ตำแหน่ง 0–1 ตามเวลา (เอาไว้วางเหนือข้อความ)
 * chordAt(t) คืนชื่อคอร์ด หรือ '' ถ้ายังไม่รู้ · ไม่ซ้ำคอร์ดติดกัน · คอร์ดแรกวางที่ 0 เสมอ
 */
export function chordsIn(chordAt, t0, d, step = 0.5) {
  const out = []
  let last = ''
  for (let t = t0; t < t0 + d; t += step) {
    const c = chordAt(t)
    if (!c || c === last) continue
    last = c
    out.push({ pos: out.length ? Math.min(0.92, (t - t0) / d) : 0, name: c })
  }
  return out
}

/** รายชื่อคอร์ดในช่วงดนตรี (ไม่มีเนื้อร้อง) ไม่ซ้ำติดกัน */
function chordRun(chordAt, t0, t1, step = 0.5) {
  const out = []
  for (let t = t0; t < t1; t += step) {
    const c = chordAt(t)
    if (c && c !== out[out.length - 1]) out.push(c)
  }
  return out
}

/**
 * แผ่นคอร์ดทั้งเพลง: บรรทัดเนื้อร้อง (คอร์ดอยู่เหนือคำ) + ช่วงดนตรี (INTRO / ดนตรี / OUTRO)
 * @param lines [{t, d, s}] เรียงตามเวลา
 * @param chordAt (t) => 'Am' | ''
 * @param dur ความยาวเพลง (วินาที)
 * @param gap ช่องว่างระหว่างบรรทัดกี่วินาทีถึงนับเป็นช่วงดนตรี
 */
export function buildSheet(lines, chordAt, dur = 0, gap = 6) {
  const L = (lines || []).map((x) => ({ t: x.t, d: Math.max(0.5, x.d || 3), s: cleanLyric(x.s) })).filter((x) => x.s)
  const out = []
  const inst = (label, t0, t1) => {
    if (t1 - t0 < 2) return
    const ch = chordRun(chordAt, t0, t1)
    out.push({ type: 'inst', label, t: t0, d: t1 - t0, chords: ch })
  }
  if (!L.length) return out
  inst('INTRO', 0, L[0].t)
  L.forEach((x, i) => {
    out.push({ type: 'line', t: x.t, d: x.d, text: x.s, chords: chordsIn(chordAt, x.t, x.d) })
    const nx = L[i + 1]
    const end = x.t + x.d
    if (nx && nx.t - end >= gap) inst('ดนตรี', end, nx.t)
  })
  const last = L[L.length - 1]
  if (dur > 0) inst('OUTRO', last.t + last.d, dur)
  return out
}

/** บรรทัดของแผ่นคอร์ดที่กำลังเล่นอยู่ (index) หรือ -1 */
export function sheetIndexAt(items, t) {
  let k = -1
  for (let i = 0; i < items.length && items[i].t <= t; i++) k = i
  return k
}

// ---------- จับคู่เนื้อเพลงจากรูป (คำถูกต้อง ไม่มีเวลา) กับเนื้อเพลงที่มีเวลา (AI ฟัง/คำบรรยาย) ----------
const norm = (s) => String(s || '').toLowerCase().replace(/[\s.,!?'"()\-–—…*:|]/g, '')
/** ความเหมือนของข้อความ 0–1 (Dice ของตัวอักษรคู่ติดกัน) — ทนคำผิดของ AI/ตัวอ่านได้ */
export function textSim(a, b) {
  const x = norm(a), y = norm(b)
  if (!x || !y) return 0
  if (x === y) return 1
  const bg = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1) } return m }
  const A = bg(x), B = bg(y)
  let hit = 0
  for (const [k, n] of A) hit += Math.min(n, B.get(k) || 0)
  const tot = Math.max(1, x.length - 1) + Math.max(1, y.length - 1)
  return (2 * hit) / tot
}

/**
 * ให้เวลากับรายการแผ่นคอร์ดจากรูป: จับคู่แบบเรียงลำดับ (DP) กับบรรทัดที่มีเวลา
 * บรรทัดเดียวของ AI อาจตรงกับหลายบรรทัดในรูป (AI รวมประโยค) → แบ่งเวลากันตามความยาว · ที่จับคู่ไม่ได้เติมเวลาจากเพื่อนบ้าน
 * @param items [{type:'line', text, chords} | {type:'inst', ...}] จาก parseOcrLines
 * @param timed [{t, d, s}] เรียงตามเวลา
 * @param dur ความยาวเพลง (วินาที)
 * @returns { items: [...items พร้อม t, d], matched: จำนวนบรรทัดที่จับคู่ได้ }
 */
export function alignLines(items, timed, dur = 0, phr = null, cov = Infinity) {
  const out = items.map((x) => Object.assign({}, x, { t: null, d: null }))
  // ป้ายท่อน '* ข้อความ' ที่ซ้ำกับบรรทัดถัดไป (หน้าคอร์ดเขียนชื่อท่อนฮุกแบบนี้) = ไม่ใช่เนื้อร้อง → ถือเป็นท่อนดนตรี
  const bare = (t) => String(t || '').replace(/^[\s*#()[\]0-9.]+/, '').replace(/[\s.…ๆ]+$/, '').trim()
  for (let i = 0; i + 1 < out.length; i++) {
    const a = out[i], b = out[i + 1]
    if (a.type === 'line' && b.type === 'line' && /^\s*[*#]/.test(a.text) && bare(a.text) && bare(a.text) === bare(b.text)) out[i] = { type: 'inst', label: '', chords: (a.chords || []).map((c) => c.name || c), times: 0, t: null, d: null }
  }
  const idx = out.map((x, i) => (x.type === 'line' ? i : -1)).filter((i) => i >= 0)
  // คำบรรยายซ้ำ (YouTube ส่งบรรทัดเดิมมา 2 ครั้งห่างกันเสี้ยววินาที — วัดจริง 17 พ.ย. ทุกบรรทัด) → เหลืออันเดียว
  const T = []
  for (const x of (timed || []).filter((x) => x && x.s && Number.isFinite(x.t)).sort((a, b) => a.t - b.t)) {
    const L = T[T.length - 1]
    if (L && L.s.trim() === String(x.s).trim() && x.t - L.t < 1.5) continue
    T.push(x)
  }
  const N = idx.length, M = T.length
  let matched = 0
  if (N && M) {
    const span = idx.map(() => new Uint8Array(M)) // 1 = ตรงกับสองท่อนติดกัน (j กับ j+1)
    const sim = idx.map((i, a) => T.map((l, j) => {
      const one = textSim(out[i].text, l.s)
      const two = j + 1 < M ? textSim(out[i].text, l.s + T[j + 1].s) : 0
      if (two > one + 0.08) { span[a][j] = 1; return two }
      return one
    }))
    const DUR = Math.max(dur > 0 ? dur : 60, T[M - 1].t + 10) // ความยาวผิด (เช่น ได้ความยาวโฆษณา) → อย่างน้อยยาวกว่าคำบรรยายบรรทัดสุดท้าย
    const TH = 0.2 // เกณฑ์ตรงกัน (เรียงลำดับบังคับอยู่แล้ว จึงลดได้โดยไม่จับผิด) · เดิม 0.25 ได้ 33/44
    const dp = Array.from({ length: N + 1 }, () => new Float64Array(M + 1))
    const bt = Array.from({ length: N + 1 }, () => new Int8Array(M + 1)) // 1 = ทแยง 2 = ข้ามบรรทัดรูป 3 = ข้ามบรรทัดเวลา 4 = บรรทัดเวลาเดิมซ้ำ
    for (let i = 1; i <= N; i++) {
      for (let j = 1; j <= M; j++) {
        // ท่อนซ้ำ (ฮุก) มีข้อความเหมือนกันหลายรอบ → เลือกรอบที่ตำแหน่งในเพลงใกล้กัน (สัดส่วนบรรทัด ≈ สัดส่วนเวลา)
        const s = sim[i - 1][j - 1] >= TH ? sim[i - 1][j - 1] - 0.5 * Math.abs((i - 1) / Math.max(1, N - 1) - T[j - 1].t / DUR) : -0.05
        let best = dp[i - 1][j - 1] + s, b = 1
        if (dp[i - 1][j] > best) { best = dp[i - 1][j]; b = 2 }
        if (dp[i][j - 1] > best) { best = dp[i][j - 1]; b = 3 }
        // บรรทัดเวลาเดียวกันใช้ซ้ำได้เฉพาะเมื่อข้อความบรรทัดเวลายาวพอจะมีหลายบรรทัดของแผ่นคอร์ดอยู่ในนั้นจริง
        // (วัดจริง: ท่อนฮุกซ้ำ 3 รอบหลังคำบรรยายจบ ถูกยัดรวมที่บรรทัดเวลาเดียว 0.3 วิต่อบรรทัด)
        if (bt[i - 1][j] && s > 0 && T[j - 1].s.length >= out[idx[i - 1]].text.length * 1.4 && dp[i - 1][j] + s * 0.9 > best) { best = dp[i - 1][j] + s * 0.9; b = 4 }
        dp[i][j] = best; bt[i][j] = b
      }
    }
    const pick = new Array(N).fill(-1)
    for (let i = N, j = M; i > 0 && j > 0;) {
      const b = bt[i][j]
      if (b === 1 || b === 4) { if (sim[i - 1][j - 1] >= TH) pick[i - 1] = j - 1; i--; if (b === 1) j-- }
      else if (b === 2) i--
      else j--
    }
    // ตัดคู่ที่เป็นไปไม่ได้: บรรทัดห่างกัน k บรรทัด แต่เวลาห่างกันน้อยกว่า k × 1.2 วิ (ร้องไม่ทัน) → คู่หลังจับผิด
    // (วัดจริง: คำบรรยายท้ายคลิปเป็นข้อความแฟนเพลง ถูกจับคู่กับท่อนฮุก 6 บรรทัดใน 4 วิ)
    for (let k = 0, last = -1; k < N; k++) {
      if (pick[k] < 0) continue
      if (last >= 0 && pick[k] !== pick[last] && T[pick[k]].t - T[pick[last]].t < (k - last) * (k - last >= 4 ? 1.6 : 1.0)) { pick[k] = -1; continue }
      last = k
    }
    // บรรทัดในรูปที่ได้บรรทัดเวลาเดียวกัน → แบ่งเวลาตามความยาวข้อความ
    for (let k = 0; k < N;) {
      const j = pick[k]
      if (j < 0) { k++; continue }
      let e = k
      while (e + 1 < N && pick[e + 1] === j) e++
      const L = span[k][j] && T[j + 1] ? { t: T[j].t, d: T[j + 1].t + Math.max(0.5, T[j + 1].d || 3) - T[j].t } : T[j], tot = idx.slice(k, e + 1).reduce((a, i) => a + Math.max(1, out[i].text.length), 0)
      let acc = 0
      for (let q = k; q <= e; q++) {
        const len = Math.max(1, out[idx[q]].text.length)
        out[idx[q]].t = L.t + (acc / tot) * Math.max(0.5, L.d || 3)
        out[idx[q]].d = (len / tot) * Math.max(0.5, L.d || 3)
        out[idx[q]].hit = true
        acc += len
        matched++
      }
      k = e + 1
    }
  }
  // เติมเวลาที่ขาด: ระหว่างบรรทัดที่รู้เวลา = เกลี่ยเท่าๆ กัน · ไม่รู้เลย = เกลี่ยทั้งเพลง
  const known = out.map((x, i) => (x.t != null ? i : -1)).filter((i) => i >= 0)
  let D = dur > 0 ? dur : Math.max(60, out.length * 4)
  for (const x of out) if (x.t != null) D = Math.max(D, x.t + (x.d || 2) + 5) // ไม่ให้สั้นกว่าบรรทัดที่รู้เวลาแล้ว
  const fill = (a, b, t0, t1) => { const n = b - a + 1; for (let k = 0; k < n; k++) { const x = out[a + k]; x.t = t0 + ((t1 - t0) * k) / n; x.d = Math.max(0.5, (t1 - t0) / n) } }
  if (!known.length) fill(0, out.length - 1, Math.min(10, D * 0.05), D * 0.95)
  else {
    if (known[0] > 0) fill(0, known[0] - 1, Math.max(0, out[known[0]].t - known[0] * 3.5), out[known[0]].t)
    for (let q = 0; q + 1 < known.length; q++) { const a = known[q], b = known[q + 1]; if (b - a > 1) fill(a + 1, b - 1, out[a].t + out[a].d, out[b].t) }
    const z = known[known.length - 1]
    if (z < out.length - 1) fill(z + 1, out.length - 1, out[z].t + out[z].d, Math.min(D, out[z].t + out[z].d + (out.length - 1 - z) * 3.5))
  }
  const byVoice = phr && phr.length ? snapToVoice(out, phr, D, cov) : 0
  // เวลาต้องเดินหน้าเสมอ (บรรทัดถัดไปไม่ย้อนก่อนบรรทัดก่อนหน้า · ห่างกันอย่างน้อย 0.6 วิ)
  let prevT = -1
  for (const x of out) { if (x.t == null) continue; if (x.t < prevT + 0.6) x.t = prevT + 0.6; prevT = x.t }
  for (let i = 0; i < out.length; i++) { const nx = out.slice(i + 1).find((y) => y.t != null); if (nx && out[i].t + out[i].d > nx.t) out[i].d = Math.max(0.4, nx.t - out[i].t) }
  return { items: out, matched, byVoice }
}

/** ช่วงที่มีเสียงร้องจริง จากเสียงร้องที่ตัวแยกเสียงของเราแยกออกมา
 *  rms = พลังเสียงร้องทุก step วินาที (ค่าติดลบ = ช่วงที่ยังไม่ได้แยก ข้าม) → [[เริ่ม, จบ], ...] */
export function vocalPhrases(rms, step = 0.05, opt = {}) {
  const n = rms ? rms.length : 0
  if (!n) return []
  const vals = []
  for (let i = 0; i < n; i++) if (rms[i] >= 0) vals.push(rms[i])
  if (vals.length < 20) return []
  vals.sort((a, b) => a - b)
  const p95 = vals[Math.floor(vals.length * 0.95)], floor = vals[Math.floor(vals.length * 0.2)]
  if (!(p95 > 1e-4)) return []
  const th = Math.max(floor * 2, floor + (p95 - floor) * (opt.k ?? 0.15))
  const raw = []
  let s = -1
  for (let i = 0; i <= n; i++) {
    const on = i < n && rms[i] > th
    if (on && s < 0) s = i
    if (!on && s >= 0) { raw.push([s * step, i * step]); s = -1 }
  }
  const gap = opt.gap ?? 0.3, minLen = opt.min ?? 0.35
  const m = []
  for (const p of raw) { const L = m[m.length - 1]; if (L && p[0] - L[1] < gap) L[1] = p[1]; else m.push(p.slice()) }
  // ท่อนที่ร้องต่อกันยาว (> 6 วิ) → ผ่าตรงจุดหายใจ (พลังเสียงต่ำสุดในท่อน) ให้ได้ช่วงละ ~1 บรรทัด
  // (วัดจริง 19 พ.ย.: 2 นาทีแรกได้แค่ 10 ช่วง ทั้งที่มี 20+ บรรทัด → ต้องเดาแบ่งเท่าๆ กัน คลาด)
  const out = []
  const W = Math.max(1, Math.round(0.1 / step)) // ค่าเฉลี่ยช่วงละ ~0.2 วิ
  for (const p of m) {
    const len = p[1] - p[0]
    if (len <= (opt.split ?? 6)) { out.push(p); continue }
    const a = Math.round(p[0] / step), b = Math.round(p[1] / step)
    const sm = []
    for (let i = a; i < b; i++) { let e = 0, c = 0; for (let j = Math.max(a, i - W); j <= Math.min(b - 1, i + W); j++) if (rms[j] >= 0) { e += rms[j]; c++ } sm.push(c ? e / c : 0) }
    const sorted = sm.slice().sort((x, y) => x - y), med = sorted[Math.floor(sorted.length / 2)] || 0
    const minGap = Math.round(2.5 / step)
    const cuts = []
    // จุดต่ำสุดในท้องถิ่นที่เบากว่า 70% ของค่ากลาง · ห่างกันอย่างน้อย 2.5 วิ · ไม่ชิดขอบท่อน
    const cand = []
    for (let i = minGap; i < sm.length - minGap; i++) if (sm[i] < med * 0.7 && sm[i] <= sm[i - 1] && sm[i] <= sm[i + 1]) cand.push(i)
    cand.sort((x, y) => sm[x] - sm[y])
    for (const i of cand) if (cuts.every((c) => Math.abs(c - i) >= minGap)) cuts.push(i)
    cuts.sort((x, y) => x - y)
    let st = p[0]
    for (const c of cuts) { const t = (a + c) * step; out.push([st, t]); st = t + step }
    out.push([st, p[1]])
  }
  return out.filter((p) => p[1] - p[0] >= minLen)
}

/** n บรรทัด ↔ ช่วงร้องในหน้าต่างเวลา: มากเกิน = รวมคู่ที่เว้นแคบสุด · น้อยเกิน = ผ่าช่วงยาวสุดตามสัดส่วนความยาวข้อความ */
export function fitPhrases(phr, lens) {
  const n = lens.length
  if (!n || !phr.length) return null
  const P = phr.map((p) => p.slice())
  while (P.length > n) {
    let k = 0, best = Infinity
    for (let i = 0; i + 1 < P.length; i++) { const g = P[i + 1][0] - P[i][1]; if (g < best) { best = g; k = i } }
    P.splice(k, 2, [P[k][0], P[k + 1][1]])
  }
  while (P.length < n) {
    let k = 0
    for (let i = 1; i < P.length; i++) if (P[i][1] - P[i][0] > P[k][1] - P[k][0]) k = i
    const [a, b] = P[k], mid = (a + b) / 2
    P.splice(k, 1, [a, mid], [mid, b])
  }
  return P.map((p) => ({ t: p[0], d: Math.max(0.3, p[1] - p[0]) }))
}

/** ทำให้ตรงจังหวะร้อง: (1) บรรทัดที่จับคู่ข้อความได้ → ขยับเวลาเริ่มไปที่จุดเริ่มร้องที่ใกล้สุด (±1 วิ)
 *  (2) บรรทัดที่ยังไม่รู้เวลา (เกลี่ยไว้) → วางลงช่วงที่ร้องจริงระหว่างบรรทัดที่รู้เวลา · คืนจำนวนบรรทัดที่วางตามเสียงร้อง */
const SNAP_KNOWN = false
export function snapToVoice(out, phr, D, cov = Infinity) {
  const lineIdx = out.map((x, i) => (x.type === 'line' ? i : -1)).filter((i) => i >= 0)
  const isKnown = new Set(lineIdx.filter((i) => out[i].hit))
  // บรรทัดที่จับคู่กับคำบรรยายของ YouTube ได้ = ใช้เวลาของ YouTube ตามนั้นเลย ไม่ขยับ (เจ้าของ 18 พ.ย.: ให้ตรงกับเนื้อเพลงของ YouTube)
  // เสียงร้องจริงใช้เฉพาะบรรทัดที่ YouTube ไม่มีเวลาให้
  let lastT0 = -1, shift = 0
  for (const i of SNAP_KNOWN ? lineIdx : []) {
    if (!isKnown.has(i)) continue
    const x = out[i]
    if (Math.abs(x.t - lastT0) < 0.05) { x.t += shift; continue } // บรรทัดที่แบ่งจากบรรทัดเวลาเดียวกัน → เลื่อนตามบรรทัดแรก
    lastT0 = x.t; shift = 0
    let best = null
    for (const p of phr) { const dd = Math.abs(p[0] - x.t); if (dd <= 1 && (!best || dd < Math.abs(best[0] - x.t))) best = p }
    if (best) { shift = best[0] - x.t; x.t = best[0]; x.voice = true }
  }
  // ความยาวการไล่สี = ช่วงที่ร้องจริง (เวลาเริ่มยังตาม YouTube) — คำบรรยายมักให้ความยาวตายตัว 2 วิ ไล่สีเสร็จก่อนร้องจบ
  for (let k = 0; k < lineIdx.length; k++) {
    const x = out[lineIdx[k]]
    if (!isKnown.has(lineIdx[k]) || x.t == null) continue
    const nx = k + 1 < lineIdx.length ? out[lineIdx[k + 1]] : null
    const ph = phr.find((q) => q[0] <= x.t + 0.5 && q[1] > x.t + 0.3)
    if (!ph) continue
    const lim = nx && nx.t != null && nx.t > x.t ? nx.t - x.t : 1e9
    const d = Math.min(lim, ph[1] - x.t)
    if (d >= 0.8) x.d = d
  }
  let placed = 0
  for (let a = 0; a < lineIdx.length;) {
    if (isKnown.has(lineIdx[a])) { a++; continue }
    let b = a
    while (b + 1 < lineIdx.length && !isKnown.has(lineIdx[b + 1])) b++
    const prev = a > 0 ? out[lineIdx[a - 1]] : null, next = b + 1 < lineIdx.length ? out[lineIdx[b + 1]] : null
    const w0 = prev ? prev.t + Math.min(prev.d || 2, 8) - 0.2 : 0, w1 = next ? next.t - 0.1 : D
    const run = lineIdx.slice(a, b + 1)
    // วิเคราะห์เสียงร้องได้ถึงแค่ cov วินาที → วางตามเสียงเฉพาะบรรทัดที่น่าจะอยู่ในช่วงนั้น (ตามสัดส่วนเวลา) ที่เหลือคงเวลาเกลี่ยไว้
    const wEnd = Math.min(w1, cov)
    let take = run.length
    if (wEnd < w1) take = wEnd > w0 + 2 ? Math.max(0, Math.min(run.length, Math.round(run.length * (wEnd - w0) / Math.max(1, w1 - w0)))) : 0
    if (take > 0) {
      const inWin = phr.filter((p) => p[0] >= w0 && p[0] < wEnd).map((p) => [p[0], Math.min(p[1], wEnd)])
      const part = run.slice(0, take)
      const fit = fitPhrases(inWin, part.map((i) => Math.max(1, out[i].text.length)))
      if (fit) {
        part.forEach((i, k) => { out[i].t = fit[k].t; out[i].d = fit[k].d; out[i].voice = true; placed++ })
        // บรรทัดที่เหลือ (ยังไม่ได้วิเคราะห์เสียง) → เกลี่ยต่อจากบรรทัดสุดท้ายที่วางแล้ว ถึงบรรทัดที่รู้เวลาถัดไป
        const rest = run.slice(take)
        if (rest.length) {
          const last = out[part[part.length - 1]], t0 = last.t + (last.d || 2), t1 = Math.max(t0 + rest.length * 1.5, w1)
          rest.forEach((i, k) => { out[i].t = t0 + ((t1 - t0) * k) / rest.length; out[i].d = Math.max(1, (t1 - t0) / rest.length) })
        }
      }
    }
    a = b + 1
  }
  // ท่อนดนตรี (INTRO/SOLO) ที่อยู่ระหว่างบรรทัด → ต่อจากบรรทัดก่อนหน้า ไม่ให้เวลาย้อน
  for (let i = 1; i < out.length; i++) if (out[i].type !== 'line' && out[i - 1].t != null) { const e = out[i - 1].t + (out[i - 1].d || 1); if (out[i].t < e) out[i].t = e }
  return placed
}

