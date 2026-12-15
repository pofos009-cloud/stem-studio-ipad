// รุ่น iPad YouTube 1.0.23 — สำเนาจาก extension/panel.js (tools/make-ipad-yt.cjs)
// แผงควบคุม (หน้าของส่วนเสริมที่ฝังในกรอบบน YouTube) — หน้าจอ + ตัวแยกเสียง + เครื่องเล่น อยู่ที่นี่ทั้งหมด
import { StemEngine, RATE, QUALITY } from './lib/engine.js'
import { StemPlayer, EQ_BANDS } from './lib/player.js'
import { SHAPES, shapePath, renderIcon } from './lib/icon-shapes.js'
import { parseLrc, pickLrc, alignLrc, parseSrt, lyricsKind, cleanLyrics } from './lib/lrc.js'
import { musicOf } from './lib/music-detect.js'
import { FX_PRESETS, FX_CATS, FX_KEYS, FX_NAMES, BANDS31, bandLabel } from './lib/fx-presets.js'
import { STEMS } from './lib/istft.js'
import { transposeName } from './lib/chords.js'
import { songKey, listSongs, removeSong, songMeta, putBlocks, getBlocks, applyBlocks } from './lib/cache.js'
import { cleanLyric, splitChunks, pickChunk } from './lib/lyric-text.js'
import { makeBuiltinInterlude } from './lib/builtin-interlude.js'
import { ocrChordImage, releaseOcr, transposeChord, mergeOcrParts } from './lib/chord-ocr.js'
import { karaokeLine, chordsIn, balancedRows, buildSheet, sheetIndexAt, alignLines, textSim, vocalPhrases } from './lib/chord-sheet.js'
import { loadAiLyrics, transcribeRange, mergeRange, covered, nextGap, releaseAi, AI_WIN } from './lib/lyrics-ai.js'

const $ = (id) => document.getElementById(id)

const STEM_UI = [
  { key: 'vocals', idx: 3, name: 'เสียงร้อง', color: '#f472b6' },
  { key: 'drums', idx: 0, name: 'กลอง', color: '#f59e0b' },
  { key: 'guitar', idx: 4, name: 'กีตาร์', color: '#f87171' },
  { key: 'bass', idx: 1, name: 'เบส', color: '#34d399' },
  { key: 'piano', idx: 5, name: 'เปียโน', color: '#60a5fa' },
  { key: 'other', idx: 2, name: 'อื่นๆ', color: '#a8a29e' },
]

const EQ_PRESETS = [
  { key: 'flat', name: 'ปกติ', db: [0, 0, 0, 0, 0] },
  { key: 'bass', name: 'เบสหนัก', db: [6, 3, 0, 0, 1] },
  { key: 'clear', name: 'ใสชัด', db: [-1, 0, 1, 3, 4] },
  { key: 'warm', name: 'นุ่มอุ่น', db: [2, 2, 0, -2, -3] },
  { key: 'voice', name: 'ร้องเด่น', db: [-2, -1, 3, 2, 0] },
  { key: 'party', name: 'ปาร์ตี้', db: [5, 1, -1, 2, 4] },
  { key: 'custom', name: 'ปรับเอง', db: null },
]

const KARAOKE = { none: [0, 100], guide: [25, 100], orig: [100, 100] }

let lyrHold = { vid: null, i: -1, at: 0 } // บรรทัดที่โชว์อยู่ (กันกระพริบ)
let lyrSrcLock = null // เพลงที่ล็อกให้ใช้เนื้อเพลงจากแผ่นคอร์ด
let introAt = -1e9 // ✨ อินโทรล่าสุดเมื่อไร (กันซ้ำ)
const DEFAULTS = {
  mode: 'karaoke',
  karaoke: { preset: 'none', vocals: 0, music: 100 },
  stems: { gain: [100, 100, 100, 100, 100, 100], mute: [false, false, false, false, false, false], solo: [false, false, false, false, false, false] },
  key: 0,
  cents: 0,
  volume: 100, // ระดับเสียงรวม 0–100 ปรับทีละ 1 // ปรับคีย์ละเอียด ทีละ 1/100 ครึ่งเสียง (−100…+100)
  eq: { preset: 'flat', db: [0, 0, 0, 0, 0] },
  sync: 0,
  whenLate: 'light', // AI แยกไม่ทัน → ใช้โหมดเบาคั่น (ไม่หยุดวิดีโอ)
  quality: 'light', // เครื่องเบา (RAM 6 GB · GTX 1050): ใช้การ์ดจอน้อยสุด
  videoQ: 'large', // ภาพไม่เกิน 480p ระหว่างแยกเสียง — Chrome ใช้ RAM/การ์ดจอถอดรหัสวิดีโอน้อยลงมาก
  backend: 'auto',
  keepAll: false,
  useCache: true, // บันทึกเสียงที่แยกแล้วลงดิสก์ทีละ 1 วิ ระหว่างเล่น → ย้อนเพลง/เปิดซ้ำไม่ต้องแยกใหม่ (RAM เก็บแค่รอบๆ ตำแหน่งที่เล่น)
  quotes: ['ร้องให้สุดเสียง แล้วยิ้มให้สุดใจ 🎤', 'เพลงเพราะที่สุด คือเพลงที่ได้ร้องกับคนที่รัก 💕', 'เหนื่อยมาทั้งวัน ฟังเพลงกับน้องแมวก่อนนะ 🐱', 'ร้องเพี้ยนก็ไม่เป็นไร ขอแค่มีความสุข ✨', 'ทุกโน้ตคือกำลังใจ ทุกจังหวะคือรอยยิ้ม 🎶'],
  ovTheme: 'night', // ธีมป้ายบนจอวิดีโอ
  icon: 'cat', // ตัวละคร (แมว · แมวดำ · กระต่าย · หมี)
  vizStyle: 'ring', // คลื่นเพลง: วงกลม · แท่ง · คลื่นเส้น · ปิด
  lyrScale: 1, // ขนาดตัวอักษรเนื้อเพลง
  lyrView: 'karaoke', // karaoke = ทั้งบรรทัดไล่สีตามเพลง · classic = ท่อนสั้น
  lyrChords: true, // คอร์ดเหนือเนื้อร้อง + ป้ายคอร์ด
  lyrNext: true, // บรรทัดถัดไป
  lyrPre: true, // AI ฟังเนื้อเพลงก่อนเล่น (โหมดลื่นสุด)
  sheetView: 'h', // แผ่นคอร์ด: h = หลายคอลัมน์ · v = คอลัมน์เดียว
  sheetFont: 15, sheetChords: true, sheetFollow: true, sheetCompact: false, capo: 0,
  webAuto: true, // เปิดระบบ/เปลี่ยนเพลงแล้วเปิดหน้าคอร์ด dochord ให้เอง (เจ้าของสั่ง 16 พ.ย.)
  chordImgShow: true, // โชว์รูปคอร์ดที่แคปไว้บนวิดีโอ
  lyrics: false, // น้องแมวเนื้อเพลง: เนื้อเพลง + คอร์ดบนจอวิดีโอ
  chords: false, // แสดงคอร์ด (ปิดไว้: หาคอร์ดตลอดเวลากิน CPU)
  prepWait: true, // หยุดวิดีโอรอแยกเสียงให้ได้ 30% ของเพลงก่อนเริ่มเล่น (เจ้าของสั่ง 13 พ.ย.: หายกระตุกก่อนแล้วค่อยเล่น)
  interFilter: true,
  interPause: false, // เพลงคั่น: หยุดวิดีโอรอไหม (ค่าเริ่มต้น = ไม่หยุด เล่นต่อแบบปิดเสียง) // เพลงคั่น: ตัดเสียงร้อง+เบสให้
  gpuFull: true, // ใช้การ์ดจอเต็มที่ ไม่พักระหว่างเล่น (แยกล่วงหน้าเร็วสุด)
  fullSong: true, // แยกทั้งเพลงล่วงหน้า (เท่าที่ YouTube โหลดมา) — ลดกระตุก
  ramMax: 900, // งบ RAM ของ Chrome (MB) · 0 = ไม่จำกัด
  theme: 'mint', // ธีมสี: mint · pink · purple · orange · sky · light
  level: 'auto', // v2: light = ไม่ใช้ AI · auto = AI + ปรับเองไม่ให้แลค · fine = AI ละเอียดสุด
  light: false, // โหมดเบาพิเศษ: ไม่ใช้ AI ตัดเสียงร้องด้วยการหักล้างเสียงกลางในหน้า YouTube
  karaokeModel: 'small', // small = โมเดลคาราโอเกะตัวเล็ก (เบา) · big = ใช้ตัว 6 แทรค (ละเอียดกว่า หนักกว่า)
}

// ---------- ที่เก็บค่าตั้ง (chrome.storage ถ้ามี ไม่งั้น localStorage) ----------
const store = {
  async load() {
    try {
      if (globalThis.chrome && chrome.storage && chrome.storage.local) {
        const r = await chrome.storage.local.get('settings')
        return r.settings || null
      }
      return ipadClamp(JSON.parse(localStorage.getItem('stem-settings') || 'null'))
    } catch { return null }
  },
  save(v) {
    try {
      if (globalThis.chrome && chrome.storage && chrome.storage.local) chrome.storage.local.set({ settings: v })
      else localStorage.setItem('stem-settings', JSON.stringify(v))
    } catch { /* เก็บไม่ได้ก็ไม่เป็นไร */ }
  },
}

let S = ipadClamp(structuredClone(DEFAULTS))
let saveTimer = null
const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => store.save(S), 300) }

// ---------- สถานะ ----------
let enabled = false
let ctx = null
let player = null
let vstate = null
let vstateAt = 0
let prevVidTitle = '', vidSince = 0
/** ชื่อเพลงเป็นของคลิปนี้จริงแล้ว (ไม่ใช่ชื่อค้างของคลิปก่อน — YouTube เปลี่ยนรหัสคลิปก่อนเปลี่ยนชื่อ) */
function titleOk(st) { return !!(st && st.title && !(prevVidTitle && st.title === prevVidTitle && performance.now() - vidSince < 15000)) }
let sepIdleSince = 0 // เพลงแยกครบแล้วเล่นนิ่งตั้งแต่เมื่อไร (ปล่อยตัว AI)
let fpsHoldN = 0 // ครั้งที่พักตัวแยกเพราะภาพสะดุดระหว่างเล่น
let agcDbNow = 0 // ปรับดังอัตโนมัติอยู่กี่ dB
let staleN = 0 // จำนวนจังหวะที่หน้า YouTube เงียบ (ค้าง)
let muted = null
let waitPause = false // เราสั่งหยุดวิดีโอรอแยกเสียง
let enabledWall = 0 // เวลาเปิดระบบ (นาฬิกาจริง เทียบกับเวลาที่หน้าเว็บบันทึกการหยุด)
let otherKick = 0
let lostPause = { since: 0, n: 0 } // ตัวกันวิดีโอค้างหยุด: นับครั้งที่ต้องสั่งเล่นต่อเอง (ดูใน diag)
let userOverride = false // ผู้ใช้กดเล่นเองระหว่างที่เรารอ → เล่นต้นฉบับไปก่อน
let enabledAt = 0
let playState = 'idle'
let src = 'ai' // โหมดผสม: ตอนนี้ฟังจาก 'ai' หรือ 'light' (แบบเบา)
let fadeTimer = 0
/** ข้ามจาก AI ไปแบบเบาแบบเฟด (เปิดเสียงหน้า + ค่อยๆ ลดเสียง AI) ไม่ให้มีช่วงเงียบหรือเสียงกระโดด */
function xfadeToLight() {
  setMuted(false)
  if (!player || !ctx) return
  const g = player.master.gain
  g.cancelScheduledValues(ctx.currentTime)
  g.setTargetAtTime(0, ctx.currentTime, 0.04)
  clearTimeout(fadeTimer)
  fadeTimer = setTimeout(() => {
    fadeTimer = 0
    if (src === 'light') player.stopAll()
    g.cancelScheduledValues(ctx.currentTime)
    g.setTargetAtTime(volNow() / 100, ctx.currentTime, 0.01)
  }, 180)
}
/** กลับมาฟังจาก AI: เสียง AI ค่อยๆ ขึ้น · เสียงหน้า (แบบเบา) ค่อยๆ ลง */
function xfadeToAi() {
  clearTimeout(fadeTimer)
  fadeTimer = 0
  if (!player || !ctx) return
  const g = player.master.gain
  g.cancelScheduledValues(ctx.currentTime)
  g.setValueAtTime(0, ctx.currentTime)
  g.setTargetAtTime(volNow() / 100, ctx.currentTime + 0.06, 0.04)
}
let lastNotice = ''
// "เตรียมก่อนเล่น": เปิดเพลง/เปลี่ยนเพลง → หยุดวิดีโอไว้ แยกเสียงล่วงหน้าให้ได้ PREP_TARGET วิ ก่อน แล้วค่อยเล่นยาวๆ ไม่สะดุด
const PREP_SHARE = 0.3 // แยกให้ได้ 30% ของเพลงก่อนเริ่มเล่น (เจ้าของสั่ง 13 พ.ย.)
const PREP_MAX_WAIT = 75 // วิ — กันรอนานเกิน (คลิปยาวมาก) ครบแล้วเริ่มเล่นเลย ส่วนที่เหลือแยกต่อระหว่างเล่น
const PREP_MIN_READY = 10 // ครบ 30 วิแล้ว ต้องแยกไว้อย่างน้อยเท่านี้ก่อนเริ่ม (กันเสียงขาดทันทีที่เล่น)
const PREP_TARGET = 30 // เครื่องเบา: เตรียม 30 วิพอ (เดิม 45) รอน้อยลง ไม่ทำงานหนักยาวๆ ตอนเริ่มเพลง
// ความเร็ววิดีโอที่ซ่อนอยู่ใต้แมวตอนรอ · ลอง 4 เท่าแล้ว (15 พ.ย. ตามที่เจ้าของแนะนำ): วิดีโอวิ่งต่อเนื่อง การ์ดจอใช้ต่อช่วงพุ่ง 3 → 12 วิ
// AI ช้าลงเหลือ 0.44 เท่า → กลับมา 2 เท่า (วัดแล้วดีที่สุด) · ภาพ 144p ตอนรอยังใช้อยู่
const PREP_FAST = 2 // 📥 คิวเตรียมเพลง: เร่งคลิปเพลง 2 เท่า (ไม่ใช่โฆษณา) · เครื่องตึงหนักกลับ 1 เท่า
const PREP_RATE = 1 // เจ้าของ 21 พ.ย.: "อย่าเร่ง เดี๋ยว YouTube แจ้งเตือน" → ไม่เร่งความเร็ววิดีโอเลย (เดิม 2 เท่าใต้แมว)
const PREP_HARD_CAP = 100 // วินาที (เผื่อเวลาโฆษณา/เปลี่ยนเพลง ~20 วิ — วัดจริง 19 พ.ย.: ตั้ง 115 แล้วรวมได้ 127 วิ): รอใต้แมวรวมทุกขั้น (แยก + ฟังเนื้อเพลง) ไม่เกินนี้เด็ดขาด — เจ้าของ: ไม่เกิน 2 นาที ห้าม 3
let prep = null // { startedAt, target, lastIn, lastInAt, wePaused }
/** เตือน RAM น้อยในแท็บ 6 แทรค (ไม่ห้าม แค่บอก) */
function paintBigWarn() {
  const low = S.mode === 'stems' && ram.ok && ram.total > 0 && ram.free < 1200
  $('bigGate').hidden = !low
  if (low) $('bigGate').textContent = '⚠ RAM ว่างเหลือ ' + (ram.free / 1024).toFixed(1) + ' GB — แยก 6 แทรคใช้ RAM เพิ่มราว 1 GB เครื่องอาจหน่วง (ยังใช้ได้ · ปิดแท็บ/แอพที่ไม่ใช้จะลื่นขึ้น)'
}
let releaseTimer = null // ปิดแล้วรอสักพักค่อยคืนหน่วยความจำ (กดเปิด-ปิดถี่ๆ ไม่ต้องโหลดโมเดลใหม่)
let qualityFor = null // คลิปที่สั่งลดความละเอียดภาพไปแล้ว
const RELEASE_AFTER = 30000 // ปิดระบบแล้วถือโมเดลไว้ 30 วิ (กดเปิดกลับเร็ว ไม่ต้องอุ่นการ์ดจอใหม่) แล้วค่อยคืนหน่วยความจำ

const QUALITY_HINT = {
  light: 'ใช้การ์ดจอน้อยสุด เครื่องลื่นสุด รอยต่อทุก 7 วิ อาจได้ยินเล็กน้อย',
  balanced: 'สมดุลระหว่างความลื่นกับความเนียน',
  fine: 'รอยต่อเนียนสุด เสียงละเอียด ใช้การ์ดจอมากขึ้นราว 20%',
  max: '⚠ ละเอียดสูงสุด: รันโมเดลสองรอบ ช้าลง 2 เท่า รอนานขึ้นเท่าตัว — การ์ดจอเครื่องนี้ (GTX 1050) แนะนำ "ละเอียด"',
}

const engine = new StemEngine({
  onStatus: () => {},
  onWarn: (m) => notice(m, true),
})

// ---------- ติดต่อหน้า YouTube ----------
const toParent = (msg) => window.parent.postMessage(Object.assign({ __stemp: 1 }, msg), '*')

window.addEventListener('message', (e) => {
  if (e.source !== window.parent) return
  const d = e.data
  if (!d || !d.__stemc) return
  switch (d.type) {
    case 'sb-add': engine.ingest.add(d.sb, d.ms, d.mime); break
    case 'sb-data': if (enabled && S.light) break; engine.ingest.data(d.sb, d.ms, new Uint8Array(d.data), d.off); break
    case 'sb-abort': engine.ingest.abort(d.sb); break
    case 'pong': pageVer = (d.v || 0) >= 11 ? d.v : 0; break // 5 = จอปุ่ม Numpad · 4 = มีปุ่ม Numpad + ไฟข้างจอ (ต่ำกว่านี้ = ตัวเก่า → รีโหลดหน้าให้เอง)
    case 'syncNudge': syncNudge(Number(d.d) || 0); break
    case 'syncHere': syncHere(); break
    case 'npkey': npKey(d.k, d.down !== false, !!d.repeat); break
    case 'npclick': if (d.text) npRun(d.text); else { npKey(d.k, true, false); if (d.k === '+' || d.k === '-') setTimeout(() => npKey(d.k, false, false), 60) } break
    case 'syncReset': syncReset(); break
    case 'lyrOnlyToggle': S.lyrOnly = !S.lyrOnly; save(); lyrSig = ''; notice(S.lyrOnly ? '📝 เหลือแค่เนื้อเพลง — เอาแสง/วงคลื่น/หน้าธีมออกแล้ว' : '✨ เปิดแสงธีมกลับมาแล้ว', false); break
    case 'coverToggle': if (S.cover) { S.cover.on = !S.cover.on; decoSend(); notice(S.cover.on ? '🖼 เปิดหน้าธีมแล้ว' : '🖼 ปิดหน้าธีมแล้ว — เห็นวิดีโอตามปกติ', false) } break
    case 'lightStatus':
      if (!lightStatus || lightStatus.pitch !== d.pitch) setTimeout(refresh) // อัปเดตข้อความใต้คีย์
      lightStatus = d
      lightAskAt = 0
      if (!d.ok && lightWanted()) {
        notice(d.reason === 'needclick'
          ? '👆 คลิกที่หน้า YouTube (ตรงไหนก็ได้ เช่น บนวิดีโอ) หนึ่งครั้ง — Chrome ต้องให้คลิกบนหน้าเองก่อนถึงจะปรับเสียงได้'
          : 'โหมดเบายังต่อกับเสียงวิดีโอไม่ได้ (' + d.reason + ') — กด F5 ที่หน้า YouTube แล้วเปิดใหม่', true)
      } else if (d.ok && lastNotice.startsWith('👆')) notice('')
      break
    case 'perf': paintPerf(d); lastPerf = d; break
    case 'panelrect': panelRect = toScreenRect(d.r); break
    case 'lyrics':
      if (d.vid && lyr.vid && d.vid !== lyr.vid && d.vid !== 'sim') break // เนื้อเพลงของคลิปอื่น (มาช้า) ไม่ใช้
      if (lyr.fromLive && d.mode !== 'full') break // มีเนื้อเพลงที่จำไว้จากรอบก่อน (มีเวลา) ดีกว่าคำบรรยายสด
      lyr.lines = (d.lines || []).slice().sort((a, b) => a.t - b.t)
      lyr.mode = d.mode
      lyr.asr = !!d.asr
      lyr.live = ''
      break
    case 'lyr-live': if (d.tr) { lyrTrLive = { vid: lyr.vid, text: d.text || '' }; break } lyr.live = d.text || ''; liveRecord(); break // 🌐 แปลแล้ว = แถวคำแปล
    case 'lyrics-tr': if (d.vid && lyr.vid && d.vid === lyr.vid) lyrTr = { vid: d.vid, lines: (d.lines || []).slice().sort((a, b) => a.t - b.t), from: d.from || '' }; break // 🌐 ซับแปล
    case 'chordimg-hide': S.chordImgShow = false; save(); $('shImgShow').checked = false; chordImg.sentFor = null; break
    case 'popoutState':
      $('btnPop').classList.toggle('on', !!d.on)
      if (d.err) notice('🪟 ' + d.err, true)
      else if (d.on) notice('🪟 แยกหน้าต่างแล้ว — ย้าย/ย่อขยายหน้าต่างได้ อยู่เหนือทุกโปรแกรม · ปิดหน้าต่าง = กลับมาอยู่บนวิดีโอ', false)
      break
    case 'pipcmd':
      // ปุ่มในหน้าต่างลอย
      if (d.cmd === 'mix1' || d.cmd === 'mix2' || d.cmd === 'mix3') applyMix(Number(d.cmd.slice(3)))
      else if (d.cmd === 'next') toParent({ type: 'next' })
      else if (d.cmd === 'vocals') {
        if (S.mode === 'karaoke') S.karaoke.vocals = S.karaoke.vocals > 0 ? 0 : 100
        refresh()
      } else if (d.cmd === 'key+' || d.cmd === 'key-') {
        S.key = Math.max(-12, Math.min(12, S.key + (d.cmd === 'key+' ? 1 : -1)))
        refresh()
      }
      break
    case 'state':
      if (!vstate || d.vid !== vstate.vid) { prevVidTitle = vstate ? vstate.title || '' : ''; vidSince = performance.now() } // จำชื่อของคลิปก่อน (กันชื่อค้าง)
      vstate = d
      vstateAt = performance.now()
      if (!d.pausedByUs && waitPause && !d.paused) { waitPause = false; userOverride = true }
      break
  }
})

function mediaNow() {
  if (!vstate) return 0
  const t = vstate.t
  if (vstate.paused || vstate.seeking || vstate.ended) return t
  // ใช้เวลานาฬิกาจริงที่หน้า YouTube แนบมา (ไม่ใช่เวลาที่ข้อความมาถึง) — ไม่แกว่งตามความหน่วงของเครื่อง
  const since = vstate.wall ? performance.timeOrigin + performance.now() - vstate.wall : performance.now() - vstateAt
  return t + (Math.max(0, since) / 1000) * (vstate.rate || 1)
}

// เบราว์เซอร์ยังไม่ให้แผงส่งเสียง (เปิด/รีโหลดโดยไม่มีคนแตะแผง) → ห้ามปิดเสียง YouTube ไม่งั้นเงียบทั้งคู่ (เจ้าของ 20 พ.ย. 02:09: "เสียงหายไปไหน")
let ctxNoted = 0
function ctxBlocked() { return !!(ctx && ctx.state !== 'running') }
function setMuted(on) {
  if (prepSilent()) on = true // 📥 เตรียมเพลงล่วงหน้าแบบเงียบ: ไม่ปล่อยเสียงต้นฉบับ
  if (on && ctxBlocked()) {
    on = false
    if (performance.now() - ctxNoted > 15000) { ctxNoted = performance.now(); notice('🔇 แตะที่แผงแยกเสียง 1 ครั้ง เพื่อเปิดเสียงที่แยกแล้ว (เบราว์เซอร์บังคับ) — ระหว่างนี้เล่นเสียงเดิมของ YouTube ไปก่อน', true) }
    try { ctx.resume() } catch { /* รอคนแตะ */ }
  }
  if (muted === on) return
  muted = on
  toParent({ type: 'mute', on })
}

// ---------- หน้าจอ ----------
function paintRange(el) {
  const min = Number(el.min), max = Number(el.max), v = Number(el.value)
  el.style.setProperty('--p', ((v - min) / (max - min)) * 100 + '%')
}

function buildStems() {
  const box = $('stemRows')
  box.innerHTML = ''
  STEM_UI.forEach((st, i) => {
    const row = document.createElement('div')
    row.className = 'row'
    row.innerHTML = `<span class="sw" style="--c:${st.color}"></span><label>${st.name}</label>` +
      `<input type="range" min="0" max="150" step="1" style="--c:${st.color}"><output></output>` +
      `<button class="ms m" title="ปิดแทรคนี้">M</button><button class="ms s" title="ฟังแทรคนี้แทรคเดียว">S</button>`
    const [range] = row.getElementsByTagName('input')
    const out = row.querySelector('output')
    const bm = row.querySelector('.m')
    const bs = row.querySelector('.s')
    range.addEventListener('input', () => { S.stems.gain[i] = Number(range.value); refresh() })
    bm.addEventListener('click', () => { S.stems.mute[i] = !S.stems.mute[i]; refresh() })
    bs.addEventListener('click', () => { S.stems.solo[i] = !S.stems.solo[i]; refresh() })
    row._ui = { range, out, bm, bs }
    box.appendChild(row)
  })
}

function buildEq() {
  const chips = $('eqPresets')
  EQ_PRESETS.forEach((p) => {
    const b = document.createElement('button')
    b.className = 'chip'
    b.dataset.k = p.key
    b.textContent = p.name
    b.addEventListener('click', () => {
      S.eq.preset = p.key
      if (p.db) S.eq.db = p.db.slice()
      refresh()
    })
    chips.appendChild(b)
  })
  const box = $('eqBands')
  EQ_BANDS.forEach((band, i) => {
    const d = document.createElement('div')
    d.className = 'band'
    d.innerHTML = `<output></output><input type="range" min="-12" max="12" step="1"><label>${band.label}</label><small>${band.f >= 1000 ? band.f / 1000 + 'k' : band.f}</small>`
    const r = d.querySelector('input')
    r.addEventListener('input', () => { S.eq.db[i] = Number(r.value); S.eq.preset = 'custom'; refresh() })
    box.appendChild(d)
  })
}

function stemGains() {
  if (S.mode === 'karaoke') {
    const v = S.karaoke.vocals / 100, m = S.karaoke.music / 100
    return STEMS.map((name) => (name === 'vocals' ? v : m))
  }
  const g = new Array(6).fill(0)
  const anySolo = S.stems.solo.some(Boolean)
  STEM_UI.forEach((st, i) => {
    const on = anySolo ? S.stems.solo[i] : !S.stems.mute[i]
    g[st.idx] = on ? S.stems.gain[i] / 100 : 0
  })
  return g
}

function refresh() {
  // โหมดเบาใช้ได้แค่คาราโอเกะ (ไม่มี AI แยก 6 แทรค) — ปุ่มที่ใช้ไม่ได้เป็นสีจาง
  if (S.light && S.mode !== 'karaoke') S.mode = 'karaoke'
  document.body.classList.toggle('light', !!S.light)
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.mode === S.mode))
  $('paneKaraoke').hidden = S.mode !== 'karaoke'
  $('paneStems').hidden = S.mode !== 'stems'

  document.querySelectorAll('#karaokePresets .chip').forEach((c) => c.classList.toggle('on', c.dataset.k === S.karaoke.preset))
  for (const [id, key] of [['kVocals', 'vocals'], ['kMusic', 'music']]) {
    $(id).value = S.karaoke[key]
    $(id + 'Out').textContent = S.karaoke[key] + '%'
    paintRange($(id))
  }
  $('kVocals').style.setProperty('--c', '#f472b6')

  const anySolo = S.stems.solo.some(Boolean)
  ;[...$('stemRows').children].forEach((row, i) => {
    const u = row._ui
    u.range.value = S.stems.gain[i]
    u.out.textContent = S.stems.gain[i] + '%'
    paintRange(u.range)
    u.bm.classList.toggle('on', S.stems.mute[i])
    u.bs.classList.toggle('on', S.stems.solo[i])
    row.classList.toggle('off', anySolo ? !S.stems.solo[i] : S.stems.mute[i])
  })

  $('keyVal').textContent = (S.key > 0 ? '+' : '') + S.key + (S.cents ? (S.cents > 0 ? ' +' : ' ') + S.cents + '¢' : '')
  $('keyHint').textContent = enabled && S.light && lightStatus && lightStatus.pitch === false ? 'โหมดเบาปรับคีย์ไม่ได้ในหน้านี้' : S.key === 0 && !S.cents ? 'คีย์เดิม' : (S.key + S.cents / 100 > 0 ? 'สูงขึ้น ' : 'ต่ำลง ') + Math.abs(S.key + S.cents / 100).toFixed(2) + ' ครึ่งเสียง'
  $('volume').value = S.volume
  $('volumeOut').textContent = S.volume
  paintRange($('volume'))
  $('cents').value = S.cents
  $('centsOut').textContent = (S.cents > 0 ? '+' : '') + S.cents + ' เซนต์'
  paintRange($('cents'))

  document.querySelectorAll('#eqPresets .chip').forEach((c) => c.classList.toggle('on', c.dataset.k === S.eq.preset))
  $('eqName').textContent = EQ_PRESETS.find((p) => p.key === S.eq.preset)?.name || ''
  ;[...$('eqBands').children].forEach((d, i) => {
    const r = d.querySelector('input')
    r.value = S.eq.db[i]
    paintRange(r)
    d.querySelector('output').textContent = (S.eq.db[i] > 0 ? '+' : '') + S.eq.db[i]
  })

  document.querySelectorAll('#qualitySeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === S.quality))
  $('qualityHint').textContent = QUALITY_HINT[S.quality] || ''
  $('videoQ').value = S.videoQ
  $('sync').value = S.sync
  paintRange($('sync'))
  $('syncOut').textContent = (S.sync > 0 ? '+' : '') + S.sync + ' ms'
  $('sSync').textContent = (S.sync > 0 ? '+' : '') + S.sync
  $('whenLate').value = S.whenLate
  $('backendSel').value = S.backend
  $('keepAll').checked = S.keepAll
  $('useCache').checked = S.useCache
  $('fullSong').checked = S.fullSong
  $('interFilter').checked = S.interFilter
  $('interPause').checked = S.interPause
  $('gpuFull').checked = S.gpuFull
  engine.fullSong = !!S.fullSong
  engine.fullSpeed = !!S.gpuFull // ไม่พักการ์ดจอระหว่างเล่น
  // ช่วงไหนบันทึกบนดิสก์แล้ว (ระบบบันทึกลงเครื่อง) ตัวแยกเสียงข้ามไปเลย ไม่ต้องแยกซ้ำ
  engine.saveOn = !!S.useCache
  engine.extDone = (f) => !!(disk.key && disk.saved.has(Math.floor(f / engine.stems.block)))
  $('ramMax').value = String(S.ramMax)
  $('chordsOn').checked = S.chords
  if (document.activeElement !== $('quotesTa')) $('quotesTa').value = (S.quotes || []).join('\n')
  $('prepWait').checked = S.prepWait
  // ติ๊กข้างแถบโหลด: เลือกได้ 1 จาก 2 (โหลดก่อน/เล่นพร้อม) เสมอ · หาคอร์ดอัตโนมัติเป็นติ๊กแยก เปิด/ปิดอิสระ
  document.querySelectorAll('#startTicks input[name="startTick"]').forEach((r) => { r.checked = r.value === (S.startMode || 'fast') })
  if ($('webAutoTick')) $('webAutoTick').checked = !!S.webAuto
  engine.trimKaraoke = true // RAM เก็บแค่ 60 วิย้อนหลัง — ไกลกว่านั้นอ่านจากดิสก์

  if (player) {
    player.setStemGains(stemGains())
    player.setPitch(Math.max(-12, Math.min(12, S.key + S.cents / 100)))
    player.setEq(S.eq.db)
    applyFx()
    player.master.gain.setTargetAtTime(volNow() / 100, player.ctx.currentTime, 0.03)
  }
  engine.setOverlap(QUALITY[S.quality] ?? QUALITY.fine)
  engine.denoise = S.quality === 'max'
  $('lightMode').checked = S.light
  document.querySelectorAll('#levelSeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === S.level))
  $('levelHint').textContent = S.level === 'light' ? (S.autoLight ? 'เครื่องหน่วง — พัก AI ไว้ก่อน ใช้แบบเบา (จะลองกลับเองเมื่อเครื่องว่าง)' : 'ไม่ใช้ AI · ไม่กินเครื่อง · ตัดเสียงร้องที่อยู่กลาง')
    : S.level === 'auto' ? 'AI ' + ({ fine: 'ละเอียด', balanced: 'สมดุล', light: 'เบา' }[S.quality] || '') + ' · ปรับเองให้ลื่นตามเครื่อง' + (S.ramMax ? ' · คุม RAM ≤ ' + S.ramMax + ' MB' : '') : 'AI ละเอียดสุด · ใช้การ์ดจอมากขึ้น'
  sendLight()
  // โหมดคาราโอเกะใช้โมเดลตัวเล็ก · แท็บ 6 แทรค (หรือเลือก "ตัวใหญ่") ค่อยโหลดตัวใหญ่ — โหลดทีละตัวเท่านั้น
  // 6 แทรครวมกับระบบแล้ว (เจ้าของสั่ง 14 พ.ย.): กดแท็บแล้วใช้ได้ทันที จำค่าไว้ · RAM น้อยแค่เตือน ไม่ห้าม
  const kind = S.mode === 'stems' || (S.mode === 'karaoke' && S.karaokeModel === 'big') ? 'stems' : 'karaoke'
  paintBigWarn()
  if (engine.setKind(kind)) {
    if (player) player.stopAll()
    // สลับโหมด = ต้องแยกเพลงใหม่ด้วยตัว AI อีกตัว → แมวคลุมจอ + รอเหมือนเปิดเพลงใหม่ (เคยแยกไว้แล้วจะอ่านจากเครื่องทันที)
    if (enabled && !S.light) { startPrep(); busySince = performance.now(); inter.want = true }
  }
  $('karaokeModel').value = S.karaokeModel
  engine.keepAll = S.keepAll
  save()
}

function bind() {
  // กันแผงเลื่อนทั้งก้อน: การเลื่อนไปหาหัวข้อ (scrollIntoView) เลื่อนได้แค่กล่องข้างใน แถบหัวต้องอยู่ที่เดิมเสมอ
  window.addEventListener('scroll', () => { if (window.scrollY || window.scrollX) window.scrollTo(0, 0) })
  for (const el of [document.documentElement, document.body]) el.addEventListener('scroll', () => { if (el.scrollTop) el.scrollTop = 0 })
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => { S.mode = t.dataset.mode; refresh() }))
  document.querySelectorAll('#karaokePresets .chip').forEach((c) => c.addEventListener('click', () => {
    S.karaoke.preset = c.dataset.k
    ;[S.karaoke.vocals, S.karaoke.music] = KARAOKE[c.dataset.k]
    refresh()
  }))
  $('kVocals').addEventListener('input', (e) => { S.karaoke.vocals = Number(e.target.value); S.karaoke.preset = matchKaraoke(); refresh() })
  $('kMusic').addEventListener('input', (e) => { S.karaoke.music = Number(e.target.value); S.karaoke.preset = matchKaraoke(); refresh() })
  $('keyDown').addEventListener('click', () => { S.key = Math.max(-12, S.key - 1); refresh() })
  $('keyUp').addEventListener('click', () => { S.key = Math.min(12, S.key + 1); refresh() })
  $('keyReset').addEventListener('click', () => { S.key = 0; S.cents = 0; refresh() })
  $('cents').addEventListener('input', (e) => { S.cents = Number(e.target.value); refresh() })
  $('volume').addEventListener('input', (e) => { S.volume = Number(e.target.value); refresh() })
  document.querySelectorAll('#qualitySeg button').forEach((b) => b.addEventListener('click', () => { S.quality = b.dataset.v; refresh() }))
  $('sync').addEventListener('input', (e) => { S.sync = Number(e.target.value); refresh() })
  $('whenLate').addEventListener('change', (e) => { S.whenLate = e.target.value; refresh() })
  $('karaokeModel').addEventListener('change', (e) => { S.karaokeModel = e.target.value; refresh() })
  document.querySelectorAll('#levelSeg button').forEach((b) => b.addEventListener('click', () => setLevel(b.dataset.v)))
  $('lightMode').addEventListener('change', (e) => {
    S.light = e.target.checked
    // ติ๊กโหมดเบาตอนระบบยังปิด = เปิดระบบให้เลย (การติ๊กนับเป็นการคลิก Chrome จึงยอมเปิดเสียง)
    if (S.light && !enabled) { if (S.mode !== 'karaoke') S.mode = 'karaoke'; refresh(); togglePower(); return }
    if (enabled) {
      if (S.light) { engine.shutdown(); if (prep) endPrep(true); setMuted(false); if (player) player.stopAll(); if (ctx) ctx.suspend().catch(() => {}) } // คืนการ์ดจอ/RAM/CPU ทันที
      else { ensureCtx().then((ok) => { if (ok && enabled && !S.light) { toParent({ type: 'hello' }); wantBoot(); startPrep() } }) } // hello = ขอไบต์เสียงที่ข้ามไปตอนโหมดเบาคืนมา
    }
    refresh()
  })
  $('useCache').addEventListener('change', (e) => { S.useCache = e.target.checked; refresh() })
  $('fullSong').addEventListener('change', (e) => { S.fullSong = e.target.checked; refresh() })
  $('interFilter').addEventListener('change', (e) => { S.interFilter = e.target.checked; inter.buf = null; refresh() })
  $('interPause').addEventListener('change', (e) => { S.interPause = e.target.checked; refresh() })
  $('btnInter').addEventListener('click', () => $('interFile').click())
  $('interFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''
    if (!f) return
    await interSave(f.name, await f.arrayBuffer(), S.interSlot || 1, /^video\//.test(f.type) || /\.(mp4|mov|webm)$/i.test(f.name))
    inter.buf = null
    interShowName()
  })
  $('btnInterNext').addEventListener('click', () => interNext())
  $('interBuiltin').checked = S.interBuiltin !== false
  // 🎸 วงดนตรีคนก้าน
  $('bandOn').checked = S.bandOn !== false
  $('bandLight').value = S.bandLight || 'party'
  $('bandColor').value = S.bandColor || '#5eead4'
  $('bandScale').value = String(S.bandScale || 1.4)
  $('bandPos').value = S.bandPos || 'bl'
  $('bandOn').addEventListener('change', (e) => { S.bandOn = e.target.checked; save() })
  $('bandLight').addEventListener('change', (e) => { S.bandLight = e.target.value; save() })
  $('bandColor').addEventListener('input', (e) => { S.bandColor = e.target.value; S.bandLight = 'custom'; $('bandLight').value = 'custom'; save() })
  $('bandScale').addEventListener('input', (e) => { S.bandScale = Number(e.target.value); save() })
  $('bandPos').addEventListener('change', (e) => { S.bandPos = e.target.value; save() })
  $('ttOn').checked = S.ttOn !== false
  $('ttOn').addEventListener('change', (e) => { S.ttOn = e.target.checked; save(); if (!S.ttOn) ttHide(); ttRender() })
  $('ttOrder').value = S.ttOrder || 'seq'
  $('ttOrder').addEventListener('change', (e) => { S.ttOrder = e.target.value; save(); ttRender() })
  $('ttAddBtn').addEventListener('click', () => ttAddFrom($('ttAdd').value + ' ' + $('ttName').value))
  $('ttAdd').addEventListener('keydown', (e) => { if (e.key === 'Enter') ttAddFrom($('ttAdd').value + ' ' + $('ttName').value) })
  $('softAmt').value = String(S.softAmt == null ? 1 : S.softAmt)
  $('softAmt').addEventListener('change', (e) => { S.softAmt = Number(e.target.value); save(); if (player) player.setSoft(S.softAmt) })
  $('hlOn').checked = S.hlOn !== false
  $('hlOn').addEventListener('change', (e) => { S.hlOn = e.target.checked; save() })
  $('hlAmt').value = String(S.hlAmt || 3)
  $('hlAmt').addEventListener('change', (e) => { S.hlAmt = Number(e.target.value); hlS.solo = -2; save() })
  $('bandLabels').checked = S.bandLabels !== false
  $('bandLabels').addEventListener('change', (e) => { S.bandLabels = e.target.checked; save() })
  $('transOn').checked = S.transOn !== false
  $('transOn').addEventListener('change', (e) => { S.transOn = e.target.checked; save(); lyr.vid = null }) // ขอคำบรรยายใหม่พร้อม/ไม่พร้อมคำแปล
  $('transLang').value = S.transLang || 'th'
  $('transLang').addEventListener('change', (e) => { S.transLang = e.target.value; save(); lyr.vid = null })
  // 📒 สมุดลิงก์
  $('nbSort').value = S.nbSort || 'custom'
  $('nbSort').addEventListener('change', (e) => { S.nbSort = e.target.value; save(); nbRender() })
  $('nbFind').addEventListener('input', (e) => { S.nbFind = e.target.value; nbRender() })
  const nbAddGo = () => { if (nbAdd($('nbUrl').value, $('nbNote').value)) { $('nbUrl').value = ''; $('nbNote').value = ''; notice('📒 เก็บลิงก์แล้ว', false) } }
  $('nbAddBtn').addEventListener('click', nbAddGo)
  $('nbUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') nbAddGo() })
  $('nbAddCur').addEventListener('click', () => { const st = vstate; if (!st || !st.vid) { notice('ยังไม่มีเพลงที่กำลังเล่น', true); return } if (nbAdd('https://youtu.be/' + st.vid, '')) { const n = nbList().find((x) => x.id === 'yt:' + st.vid); if (n && !n.title) { n.title = cleanTitle(st.title || '').slice(0, 80); save(); nbRender() } notice('📒 เก็บเพลงนี้ในสมุดลิงก์แล้ว', false) } })
  nbRender()
  // ✅ เพลงที่แยกไว้แล้ว
  $('sepSort').value = S.sepSort || 'new'
  $('sepSort').addEventListener('change', (e) => { S.sepSort = e.target.value; save(); sepRender() })
  $('sepFind').addEventListener('input', (e) => { S.sepFind = e.target.value; sepRender() })
  $('sepRefresh').addEventListener('click', () => sepRender())
  $('sepCopyAll').addEventListener('click', () => { const txt = sepShown.map((x) => cleanTitle(x.title) + '\n' + 'https://youtu.be/' + x.vid).join('\n\n'); if (!txt) { notice('ยังไม่มีรายการ', true); return } navigator.clipboard.writeText(txt).then(() => notice('📋 คัดลอกลิงก์ ' + sepShown.length + ' เพลงแล้ว', false)).catch(() => {}) })
  $('sepSave').addEventListener('click', () => {
    if (!sepShown.length) { notice('ยังไม่มีรายการ', true); return }
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
    const rows = sepShown.map((x, i) => '<li><a href="https://youtu.be/' + x.vid + '" target="_blank">' + esc(cleanTitle(x.title)) + '</a> <small>แยกแล้ว ' + x.pct + '% · ' + fmtSec(x.dur) + '</small></li>').join('\n')
    const html = '<!doctype html><meta charset="utf-8"><title>เพลงที่แยกไว้แล้ว</title><style>body{font-family:system-ui,sans-serif;background:#0f0c23;color:#e9e5ff;padding:20px}a{color:#5eead4}li{margin:6px 0}small{opacity:.7}</style><h2>✅ เพลงที่แยกไว้แล้ว (' + sepShown.length + ' เพลง · ' + new Date().toLocaleString('th-TH') + ')</h2><ol>' + rows + '</ol>'
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); a.download = 'เพลงที่แยกไว้แล้ว.html'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 2000)
    notice('💾 บันทึกรายการ ' + sepShown.length + ' เพลงแล้ว (ไฟล์ เพลงที่แยกไว้แล้ว.html ในโฟลเดอร์ดาวน์โหลด)', false)
  })
  sepRender()
  document.querySelectorAll('#setTabs .chip[data-cat="notes"]').forEach((b) => b.addEventListener('click', () => { sepRender(); nbRender(); prepRender(); noteRender() }))
  // 📝 โน้ตบั๊ก
  $('bugNoteSave').addEventListener('click', () => busyBtn('bugNoteSave', async () => { if (!$('bugNoteTx').value.trim()) return false; await noteSave() }, 'บันทึกเรียบร้อยแล้ว'))
  $('bugNoteSend').addEventListener('click', () => busyBtn('bugNoteSend', noteSend, 'ส่งเรียบร้อยแล้ว — Claude จะถามคุณก่อนเริ่มแก้'))
  $('bugNoteTx').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) noteSave() })
  $('bugNoteOpen').addEventListener('click', () => chrome.tabs.create({ url: 'http://127.0.0.1:47800/bugs' }).catch(() => window.open('http://127.0.0.1:47800/bugs', '_blank')))
  // 📥 คิวเตรียมเพลงล่วงหน้า
  $('prepMute').checked = S.prepMute !== false
  $('prepMute').addEventListener('change', (e) => { S.prepMute = e.target.checked; save(); refresh() })
  $('prepAdd').addEventListener('click', () => { const lines = $('prepPaste').value.split(/\s+/).filter(Boolean); const n = prepAdd(lines); $('prepPaste').value = ''; notice(n ? '📥 ใส่คิวแล้ว ' + n + ' เพลง' : '📥 ไม่พบลิงก์ YouTube ใหม่', false) })
  $('prepAddNb').addEventListener('click', () => { const n = prepAdd((S.notes || []).filter((x) => /youtu/.test(x.url || '')).map((x) => ({ url: x.url, title: x.title }))); notice('📥 ใส่คิวจากสมุดลิงก์ ' + n + ' เพลง', false) })
  $('prepAddCur').addEventListener('click', () => { if (vstate && vstate.vid) { const n = prepAdd([{ vid: vstate.vid, title: vstate.title }]); notice(n ? '📥 ใส่เพลงนี้ลงคิวแล้ว' : '📥 เพลงนี้อยู่ในคิวแล้ว', false) } })
  $('prepGo').addEventListener('click', () => { S.prepOn = !S.prepOn; if (!S.prepOn) { toParent({ type: 'rate1' }); const c = (S.prepQ || []).find((x) => x.st === 'doing'); if (c) c.st = 'wait'; refresh() } save(); prepRender(); notice(S.prepOn ? '📥 เริ่มเตรียมเพลงตามคิว — ปล่อยเครื่องไว้ได้เลย (แนะนำ: ปิดแอพอื่นก่อน)' : '📥 หยุดเตรียมเพลงแล้ว', false) })
  $('prepClear').addEventListener('click', () => { S.prepQ = (S.prepQ || []).filter((x) => x.st !== 'done'); save(); prepRender() })
  prepRender() // เปิดแท็บ = อ่านคลังใหม่
  // 🎛 ชุดตั้งค่าสำเร็จ V4 (กดแล้วโหลดแผงใหม่ให้ค่ามีผลครบ)
  const PRESETS = {
    eco: { quality: 'light', startMode: 'fast', bandOn: false, cardOn: false, autoSaver: true, videoQ: 'small', webAuto: false, agc: true },
    bal: { quality: 'balanced', startMode: 'fast', bandOn: true, cardOn: true, autoSaver: true, videoQ: 'medium', webAuto: true, agc: true },
    hq: { quality: 'fine', startMode: 'fast', bandOn: true, cardOn: true, autoSaver: true, videoQ: 'large', webAuto: true, agc: true },
  }
  document.querySelectorAll('.v4-presets [data-preset]').forEach((b) => {
    b.classList.toggle('on', S.preset === b.dataset.preset)
    b.addEventListener('click', () => { const p = PRESETS[b.dataset.preset]; if (!p) return; Object.assign(S, p); S.preset = b.dataset.preset; save(); notice('🎛 ใช้ชุด "' + b.textContent.trim() + '" แล้ว — โหลดแผงใหม่ให้ค่ามีผล', false); setTimeout(() => location.reload(), 700) })
  })
  // 🧱 เพดานเสียง · 🌐 ตัวแปลออนไลน์
  $('limCeil').value = String(S.limCeil != null ? S.limCeil : -1.5)
  $('limCeil').addEventListener('change', (e) => { S.limCeil = Number(e.target.value); save() })
  $('ytInter').checked = S.ytInter === true
  $('ytInter').addEventListener('change', (e) => { S.ytInter = e.target.checked; save() })
  $('trNet').checked = S.trNet !== false
  $('trNet').addEventListener('change', (e) => { S.trNet = e.target.checked; save() })
  // 🎚 โทนแยกแทรค
  if (!Array.isArray(S.stemTone) || S.stemTone.length !== 6) S.stemTone = Array.from({ length: 6 }, () => [0, 0])
  const tonePaint = () => { const i = Number($('toneStem').value), v = S.stemTone[i] || [0, 0]; $('toneLo').value = String(v[0]); $('toneHi').value = String(v[1]); $('toneLoV').textContent = (v[0] > 0 ? '+' : '') + v[0] + ' dB'; $('toneHiV').textContent = (v[1] > 0 ? '+' : '') + v[1] + ' dB' }
  const toneSet = () => { const i = Number($('toneStem').value); S.stemTone[i] = [Number($('toneLo').value), Number($('toneHi').value)]; if (player) player.setStemTones(S.stemTone); tonePaint(); save() }
  $('toneStem').addEventListener('change', tonePaint)
  $('toneLo').addEventListener('input', toneSet)
  $('toneHi').addEventListener('input', toneSet)
  $('toneReset').addEventListener('click', () => { S.stemTone = Array.from({ length: 6 }, () => [0, 0]); if (player) player.setStemTones(S.stemTone); tonePaint(); save(); notice('🎚 คืนโทนทุกแทรคเป็น 0 แล้ว', false) })
  tonePaint()
  $('agcOn').checked = S.agc !== false
  $('autoSaver').checked = S.autoSaver !== false
  $('autoSaver').addEventListener('change', (e) => { S.autoSaver = e.target.checked; save() })
  $('agcOn').addEventListener('change', (e) => { S.agc = e.target.checked; save() })
  $('agcTarget').value = String(S.agcTarget || -16)
  $('agcTarget').addEventListener('change', (e) => { S.agcTarget = Number(e.target.value); save() })
  $('adSkipOn').checked = S.adSkip !== false
  $('adSkipOn').addEventListener('change', (e) => { S.adSkip = e.target.checked; save(); toParent({ type: 'adskip', on: S.adSkip }) })
  toParent({ type: 'adskip', on: S.adSkip !== false })
  $('cardOn').checked = S.cardOn !== false
  $('cardOn').addEventListener('change', (e) => { S.cardOn = e.target.checked; save() })
  ttRender(); interQuickPaint()
  folderRefresh().then(interQuickPaint); setInterval(() => folderRefresh().then(interQuickPaint), 20000)
  $('interBuiltin').addEventListener('change', (e) => { S.interBuiltin = e.target.checked; save(); stopInterlude(true); inter.buf = null; interShowName() })
  $('btnInterClear').addEventListener('click', async () => { stopInterlude(true); await interSave(null, null); inter.buf = null; interShowName() })
  // 🔗 ช่องวางลิงก์บนหน้าแรก: เพิ่ม + เล่นคลิปนั้นทันที
  const ttQuickGo = () => {
    const p = ttParse($('ttQuick').value)
    if (!p.ids.length) { notice('ลิงก์นี้ไม่ใช่คลิป YouTube/TikTok', true); return }
    S.ttLinks = [...new Set([...(S.ttLinks || []), ...p.ids])]; S.ttMeta = p.meta; S.ttOn = true
    S.ttIdx = S.ttLinks.indexOf(p.ids[0]); save(); $('ttQuick').value = ''; ttRender()
    if (inter.node || ttShown) { stopInterlude(true) }
    inter.preferLink = true // วางลิงก์เอง = เล่นลิงก์นี้ (ก่อนไฟล์ในโฟลเดอร์)
    ttMetaFetch(p.ids[0])
    $('interQuick').click() // เล่นเลย (หยุดเพลงหลัก)
  }
  $('ttQuickGo').addEventListener('click', ttQuickGo)
  // ⬇ ดาวน์โหลดเข้าโฟลเดอร์: เปิดคลิปใน TikTok ให้กดดาวน์โหลดของ TikTok เอง → เครื่องยนต์จับไฟล์ที่โหลดเสร็จ คัดลอกเข้าโฟลเดอร์ให้
  let dlPoll = 0
  const ttQuickSave = async () => {
    const raw = $('ttQuick').value.trim(), p = ttParse(raw)
    if (!p.ids.length) { notice('ลิงก์นี้ไม่ใช่คลิป YouTube/TikTok', true); return }
    if (/^yt:/.test(p.ids[0])) { ttQuickGo(); return } // ▶ ลิงก์ YouTube เล่นได้เลย ไม่ต้องดาวน์โหลด
    const id = p.ids[0], m = p.meta[id] || {}
    S.ttLinks = [...new Set([...(S.ttLinks || []), id])]; S.ttMeta = p.meta; save(); ttRender(); ttMetaFetch(id)
    const url = (/^https:\/\/(www\.)?tiktok\.com\//.test(raw.split(/\s/)[0]) ? raw.split(/\s/)[0].split('?')[0] : 'https://www.tiktok.com/' + (m.author || '@tiktok') + '/video/' + id)
    let ok = false
    try {
      const r = await fetch('http://127.0.0.1:47800/api/interlude/watch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: (m.title && m.title !== 'เพลงคั่น TikTok' ? m.title : '') || ('TikTok-' + id) }), signal: AbortSignal.timeout(4000) })
      ok = r.ok
    } catch { ok = false }
    if (!ok) { notice('⬇ ต้องเปิดเครื่องยนต์ (STEM-ENGINE) ก่อน ระบบถึงจะเก็บไฟล์เข้าโฟลเดอร์ให้ได้', true); return }
    $('ttQuick').value = ''
    chrome.tabs.create({ url, active: true }).catch(() => window.open(url, '_blank'))
    notice('⬇ เปิดคลิปใน TikTok แล้ว — คลิกขวาที่วิดีโอ → "ดาวน์โหลดวิดีโอ" (หรือ แชร์ → ดาวน์โหลด) · โหลดเสร็จระบบเก็บเข้าโฟลเดอร์ 📂 เพลงคั้น ให้เอง (รอ 5 นาที) · ไม่มีปุ่มดาวน์โหลด = เจ้าของคลิปไม่อนุญาต', false)
    clearInterval(dlPoll)
    let shown = 0
    dlPoll = setInterval(async () => {
      try {
        const j = await (await fetch('http://127.0.0.1:47800/api/interlude/watch', { cache: 'no-store', signal: AbortSignal.timeout(4000) })).json()
        const got = (j.done || []).filter((d) => d.name)
        if (got.length > shown) {
          shown = got.length
          const nm = got[got.length - 1].name
          await folderRefresh()
          const ix = folder.files.findIndex((f) => f.name === nm)
          if (ix >= 0) { S.folderIdx = ix; save() } // ไฟล์ใหม่ = เพลงคั่นถัดไป
          interQuickPaint()
          notice('✅ เก็บ "' + nm.replace(/\.[a-z0-9]+$/i, '') + '" เข้าโฟลเดอร์เพลงคั่นแล้ว — กด 🎵 ฟังได้เลย', false)
        }
        const bad = (j.done || []).find((d) => d.err)
        if (bad) notice('⬇ คัดลอกไฟล์ไม่สำเร็จ: ' + bad.err, true)
        if (!j.active) clearInterval(dlPoll)
      } catch { /* เครื่องยนต์ไม่ตอบ รอบหน้าลองใหม่ */ }
    }, 3000)
  }
  $('ttQuickSave').addEventListener('click', ttQuickSave)
  $('ttQuick').addEventListener('keydown', (e) => { if (e.key === 'Enter') ttQuickSave() }) // Enter = ดาวน์โหลดเข้าโฟลเดอร์ (▶ = ลองเล่นแบบฝัง)
  // 📁 ไฟล์วิดีโอ/เพลงที่บันทึกไว้: เก็บในคลัง (ช่องว่างแรก) + เล่นทันที เสียงเต็มคุณภาพ
  const interAddPlay = async (f) => {
    if (!f) return
    if (!/^(audio|video)\//.test(f.type) && !/\.(mp3|wav|m4a|ogg|flac|mp4|mov|webm)$/i.test(f.name)) { notice('ไฟล์นี้ไม่ใช่วิดีโอ/เพลง', true); return }
    if (f.size > 300 * 1024 * 1024) { notice('ไฟล์ใหญ่เกิน 300 MB — ตัดให้สั้นลงก่อน', true); return }
    if (!(await ensureCtx())) return
    const buf = await f.arrayBuffer()
    try { await ctx.decodeAudioData(buf.slice(0)) } catch { notice('🚫 "' + f.name + '" ไม่มีเสียง หรือเบราว์เซอร์เปิดไฟล์ชนิดนี้ไม่ได้', true); return }
    const names = await interSlotNames()
    let n = names.indexOf(f.name) + 1 // ไฟล์เดิม = ใช้ช่องเดิม
    if (!n) n = names.findIndex((x) => !x) + 1
    if (!n) n = ((S.interSlot || 1) % INTER_SLOTS) + 1 // เต็มทุกช่อง → ทับช่องถัดจากช่องที่ใช้อยู่
    await interSave(f.name, buf, n, true)
    S.interSlot = n; save(); inter.buf = null
    await interShowName()
    if (inter.node || ttShown) stopInterlude(true)
    inter.preferFile = true
    notice('📁 เก็บ "' + f.name + '" ไว้ช่อง ' + n + ' แล้ว — กำลังเล่น (กด ⏹ ปิดเพลงคั่น = เพลงหลักเล่นต่อ)', false)
    $('interQuick').click()
  }
  window.__interAddPlay = interAddPlay // ใช้กับคำสั่งทดสอบ ifiletest
  $('ttQuickFile').addEventListener('click', () => $('ttQuickPick').click())
  $('ttQuickPick').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; interAddPlay(f) })
  {
    const box = $('ttQuickBox')
    box.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); box.classList.add('drop') } })
    box.addEventListener('dragleave', () => box.classList.remove('drop'))
    box.addEventListener('drop', (e) => { box.classList.remove('drop'); const f = e.dataTransfer && e.dataTransfer.files[0]; if (!f) return; e.preventDefault(); interAddPlay(f) })
  }
  // 🎵 ปุ่มลัดหน้าแรก (ช่องโหลด/แยกเสียง): เปิด/ปิดเพลงคั่นทันที (เจ้าของ 20 พ.ย.: "ให้ทำง่ายๆ")
  $('interQuick').addEventListener('click', async () => {
    if (inter.node || ttShown) { inter.manual = false; stopInterlude(); if (inter.manualPaused) { inter.manualPaused = false; toParent({ type: 'resume' }) } interQuickPaint(); return }
    inter.manual = true // เปิดเอง = เล่นจนกว่าจะกดปิด (ระบบไม่ปิดเองตอนไม่ได้รอ)
    await ensureCtx() // กดปุ่ม = เปิดเสียงของแผงได้ (เพลงคั่นในตัวสำรองต้องใช้)
    if (!inter.buf) await interLoad()
    if (vstate && !vstate.paused && !vstate.ad) { inter.manualPaused = true; toParent({ type: 'pause' }) } // หยุดเพลงหลักระหว่างเพลงคั่น (ปิดแล้วเล่นต่อ)
    if (ttWanted()) ttShow()
    else { if (!(await ensureCtx())) return; if (await interLoad()) startInterlude() }
    interQuickPaint()
  })
  $('btnInterTest').addEventListener('click', async () => {
    if (inter.node || ttShown) { stopInterlude(); return }
    if (ttWanted()) { ttShow(); return } // มีเพลงคั่น TikTok → เปิดการ์ดให้ฟังเลย (กดอีกครั้ง = ปิด)
    if (!(await ensureCtx())) return
    if (await interLoad()) startInterlude()
  })
  interShowName()
  paintMix()
  // ตั้งค่าแยกแท็บ: แต่ละกล่องรู้ว่าอยู่หมวดไหนจากของข้างใน
  {
    const catOf = (o) => o.dataset.catx ? o.dataset.catx : o.querySelector('#lyrViewChips,#lyrPre,#quotesTa') ? (o.querySelector('#quotesTa') ? 'look' : 'lyr')
      : o.matches('.look') || o.querySelector('#themeChips') ? 'look'
      : o.querySelector('#interFile') ? 'inter'
      : o.querySelector('#startModeChips,#prepWait,#videoQ,#syncOut,#whenLate,#chordsOn') ? 'play'
      : o.querySelector('#useCache,#btnSave,#ramMax,#keepAll') ? 'store' : 'ai'
    const opts = [...document.querySelectorAll('#moreBox > .opt')]
    opts.forEach((o) => { o.dataset.cat = catOf(o) })
    const show = (c) => {
      S.setTab = c
      opts.forEach((o) => o.classList.toggle('cat-off', o.dataset.cat !== c))
      document.querySelectorAll('#setTabs .chip').forEach((b) => b.classList.toggle('on', b.dataset.cat === c))
    }
    document.querySelectorAll('#setTabs .chip').forEach((b) => b.addEventListener('click', () => { show(b.dataset.cat); save() }))
    if (!S.setTabNewV) { S.setTab = 'new'; S.setTabNewV = 1 } // เปิดตั้งค่าครั้งแรกหลังอัปเดต = เห็นฟีเจอร์ใหม่ก่อน
    show(S.setTab || 'new')
  }
  // 🔎 ค้นหาตั้งค่า: พิมพ์แล้วโชว์ทุกกล่องที่มีคำนั้น (ทุกหมวด) · ลบคำ = กลับหมวดเดิม
  $('setFind').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase()
    if (!q) { const b = document.querySelector('#setTabs .chip[data-cat="' + (S.setTab || 'new') + '"]'); if (b) b.click(); return }
    document.querySelectorAll('#moreBox > .opt').forEach((o) => o.classList.toggle('cat-off', !o.textContent.toLowerCase().includes(q)))
    document.querySelectorAll('#setTabs .chip').forEach((b) => b.classList.remove('on'))
  })
  $('restoreQ').checked = S.restoreQ !== false
  $('restoreQ').addEventListener('change', (e) => { S.restoreQ = e.target.checked; save() })
  $('gpuFull').addEventListener('change', (e) => { S.gpuFull = e.target.checked; refresh() })
  $('ramMax').addEventListener('change', (e) => { S.ramMax = Number(e.target.value); ram.bad = 0; refresh(); ramTick() })
  $('chordsOn').addEventListener('change', (e) => { S.chords = e.target.checked; refresh() })
  // หน้าตาบนจอวิดีโอ: ธีม · ตัวละคร · คลื่นเพลง · ขนาดตัวอักษร
  const LOOK = {
    ovThemeChips: [['vcd', '🎤 คาราโอเกะคลาสสิก'], ['night', 'กลางคืน'], ['pastel', 'พาสเทล'], ['mint', 'มิ้นท์'], ['ocean', 'ทะเล'], ['sunset', 'ตะวันตก'], ['clear', 'ใส']],
    iconChips: [['none', '🚫 ไม่มี'], ['cat', 'แมว'], ['cat-black', 'แมวดำ'], ['bunny', 'กระต่าย'], ['bear', 'หมี'], ['custom', '🖼 รูป/ชื่อของฉัน']],
    vizChips: [['ring', '⭕ วงกลม'], ['neon', '💠 วงนีออน'], ['burst', '✴ ดาวกระจาย'], ['bars', '📊 แท่ง'], ['mirror', '🎚 แท่งสะท้อน'], ['dots', '🟩 ไฟ LED'], ['spectrum', '⛰ ภูเขาเสียง'], ['wave', '〰 คลื่นเส้น'], ['off', 'ปิด']],
  }
  const LOOK_KEY = { ovThemeChips: 'ovTheme', iconChips: 'icon', vizChips: 'vizStyle' }
  for (const [box, items] of Object.entries(LOOK)) {
    for (const [k, name] of items) {
      const b = document.createElement('button')
      b.className = 'chip'
      b.dataset.k = k
      if (box === 'iconChips' && k !== 'custom' && k !== 'none') { const im = document.createElement('img'); im.src = 'icons/' + k + '.svg'; im.alt = ''; b.append(im, ' ' + name) } else b.textContent = name
      b.addEventListener('click', () => {
        S[LOOK_KEY[box]] = k; paintLook(); save()
        if (box === 'ovThemeChips' && k === 'vcd') { toParent({ type: 'layout', preset: 'bottom' }); notice('🎤 คาราโอเกะคลาสสิก — ตัวขาวขอบน้ำเงิน ร้องแล้วเปลี่ยนสี วางล่างจอ', false) }
      })
      $(box).appendChild(b)
    }
  }
  // จัดหน้าจอ: กดครั้งแรก = เปิดโหมดลากย้าย (ป้ายรับเมาส์) · กดอีกครั้ง = เสร็จ
  let layoutEditOn = false
  $('btnLayoutEdit').addEventListener('click', () => {
    if (!S.lyrics) { notice('เปิด 🐱 น้องแมวเนื้อเพลงก่อน ป้ายบนวิดีโอถึงจะขึ้นให้จัดได้', false); return }
    layoutEditOn = !layoutEditOn
    $('btnLayoutEdit').classList.toggle('on', layoutEditOn)
    $('btnLayoutEdit').textContent = layoutEditOn ? '✓ เสร็จ' : '✋ ลากย้าย/ยืดหด'
    toParent({ type: 'layout', edit: layoutEditOn })
    notice(layoutEditOn ? 'ลากป้ายบนวิดีโอเพื่อย้าย · ลากวงกลมมุมขวาล่างเพื่อยืดหด · เสร็จแล้วกด ✓ เสร็จ' : '', false)
  })
  document.querySelectorAll('#layoutChips [data-preset]').forEach((b) => b.addEventListener('click', () => toParent({ type: 'layout', preset: b.dataset.preset })))
  document.querySelectorAll('#lyrViewChips .chip').forEach((b) => b.addEventListener('click', () => { S.lyrView = b.dataset.k; paintLook(); save() }))
  $('lyrChords').addEventListener('change', (e) => { S.lyrChords = e.target.checked; save() })
  $('lyrPre').addEventListener('change', (e) => { S.lyrPre = e.target.checked; save() })
  $('lyrNext').addEventListener('change', (e) => { S.lyrNext = e.target.checked; save() })
  const setStart = (k, say) => {
    S.startMode = k; save()
    document.querySelectorAll('#startModeChips .chip').forEach((c) => c.classList.toggle('on', c.dataset.k === k))
    document.querySelectorAll('#startTicks input[name="startTick"]').forEach((r) => { r.checked = r.value === k })
    if (say) notice(k === 'smooth' ? '🧊 โหลดก่อนค่อยเล่น — แยกทั้งเพลงก่อน (รอไม่เกิน 2 นาที) เล่นลื่นไม่ขาด' : '⚡ เล่นเลย มีเสียงตลอด — ไม่หยุดวิดีโอ ไม่ปิดเสียง ไม่ตัดไปเพลงคั่น · ระหว่างแยกใช้เสียงจาก YouTube แยกพอแล้วเปลี่ยนเป็นเสียงแยกเอง', false)
  }
  document.querySelectorAll('#startModeChips .chip').forEach((b) => b.addEventListener('click', () => setStart(b.dataset.k, true)))
  document.querySelectorAll('#startTicks input[name="startTick"]').forEach((r) => r.addEventListener('change', () => { if (r.checked) setStart(r.value, true) }))
  setStart(S.startMode || 'fast', false)
  // สีเนื้อเพลงเอง
  const syncColors = () => { $('lyrColor').value = S.lyrColor || '#ffffff'; $('lyrHi').value = S.lyrHi || '#2dd4bf' }
  syncColors()
  $('lyrColor').addEventListener('input', (e) => { S.lyrColor = e.target.value; save() })
  $('lyrHi').addEventListener('input', (e) => { S.lyrHi = e.target.value; save() })
  $('lyrColorReset').addEventListener('click', () => { S.lyrColor = ''; S.lyrHi = ''; save(); syncColors() })
  // รูปพื้นหลังเนื้อเพลง (เก็บในเครื่อง)
  $('lyrBgPick').addEventListener('click', () => $('lyrBgFile').click())
  $('lyrBgFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''
    if (!f) return
    if (f.size > 12 * 1048576) { notice('รูปใหญ่เกิน 12 MB', true); return }
    await chordImgDb('put', '__lyrbg', { blob: f, at: Date.now() })
    lyrBgLoad()
  })
  $('lyrBgClear').addEventListener('click', async () => { await chordImgDb('delete', '__lyrbg'); lyrBgLoad() })
  lyrBgLoad()
  $('lyrScale').addEventListener('input', (e) => { S.lyrScale = Number(e.target.value) / 100; paintLook(); save() })
  paintLook()
  $('quotesTa').addEventListener('input', (e) => { S.quotes = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 50); save() })
  $('btnSheet').addEventListener('click', () => { if ($('sheetView').hidden) openSheet(); else closeSheet() })
  $('shClose').addEventListener('click', closeSheet)
  const shKey = (dk) => { S.key = Math.max(-12, Math.min(12, S.key + dk)); refresh(); sheetSig = ''; paintSheetHead() }
  $('shKeyDn').addEventListener('click', () => shKey(-1))
  $('shKeyUp').addEventListener('click', () => shKey(1))
  $('shCapoDn').addEventListener('click', () => { S.capo = Math.max(0, (S.capo || 0) - 1); save(); sheetSig = ''; paintSheetHead() })
  $('shCapoUp').addEventListener('click', () => { S.capo = Math.min(11, (S.capo || 0) + 1); save(); sheetSig = ''; paintSheetHead() })
  $('shReset').addEventListener('click', () => { S.key = 0; S.capo = 0; S.sheetFont = 15; refresh(); sheetSig = ''; paintSheetHead() })
  $('shViewH').addEventListener('click', () => { S.sheetView = 'h'; save(); paintSheetHead() })
  $('shViewV').addEventListener('click', () => { S.sheetView = 'v'; save(); paintSheetHead() })
  $('shFontDn').addEventListener('click', () => { S.sheetFont = Math.max(11, (S.sheetFont || 15) - 1); save(); paintSheetHead() })
  $('shFontUp').addEventListener('click', () => { S.sheetFont = Math.min(30, (S.sheetFont || 15) + 1); save(); paintSheetHead() })
  $('shChords').addEventListener('change', (e) => { S.sheetChords = e.target.checked; save(); paintSheetHead() })
  $('shFollow').addEventListener('change', (e) => { S.sheetFollow = e.target.checked; save() })
  $('shCompact').addEventListener('change', (e) => { S.sheetCompact = e.target.checked; save(); paintSheetHead() })
  $('shBody').addEventListener('click', (e) => {
    // คลิกบรรทัด = ข้ามไปร้องตรงนั้น
    if (e.target.id === 'shAiNow') { if (!S.lyrics) { S.lyrics = true; save() } aiLyr.force = true; sheetSig = ''; notice('🐱 AI กำลังฟังเนื้อเพลง — หยุดวิดีโอไว้จะเร็วและลื่นที่สุด', false); return }
    const it = e.target.closest('.sh-it')
    if (it && it.dataset.t) toParent({ type: 'seek', t: Math.max(0, Number(it.dataset.t) - 0.3), play: false })
  })
  document.querySelectorAll('#mixChips [data-mix]').forEach((b) => b.addEventListener('click', () => applyMix(Number(b.dataset.mix))))
  $('btnNextSong').addEventListener('click', () => toParent({ type: 'next' }))
  document.addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('input,textarea,select')) return
    if (e.key === '1' || e.key === '2' || e.key === '3') applyMix(Number(e.key))
  })
  // ---- คอร์ดจากเว็บ / รูปคอร์ด ----
  $('shWeb').addEventListener('click', () => openChordWeb(true))
  const setWebAuto = (on) => {
    S.webAuto = on; save()
    $('shWebAuto').checked = on; $('webAutoSet').checked = on; $('webAutoTick').checked = on
    notice(on ? '🔎 เปิดหาคอร์ดอัตโนมัติ — เปลี่ยนเพลงแล้วเปิดหน้าคอร์ดให้เอง' : '🔎 ปิดหาคอร์ดอัตโนมัติ — กด "หาคอร์ดในเว็บ" เองเมื่อต้องการ', false)
    if (on) openChordWeb(true)
  }
  $('shWebAuto').checked = !!S.webAuto
  $('webAutoSet').checked = !!S.webAuto
  $('shWebAuto').addEventListener('change', (e) => setWebAuto(e.target.checked))
  $('webAutoSet').addEventListener('change', (e) => setWebAuto(e.target.checked))
  $('webAutoTick').checked = !!S.webAuto
  $('tickGear').addEventListener('click', () => { // ⚙ ข้างติ๊ก → ตั้งค่าเนื้อเพลง/หน้าต่างคอร์ด
    closeStats(); closeSheet(); if (typeof closeFx === 'function') closeFx()
    $('setView').hidden = false; $('btnSettings').classList.add('on')
    const tab = document.querySelector('#setTabs [data-cat="lyr"]'); if (tab) tab.click()
    setTimeout(() => { const el = document.querySelector('.cw-set'); if (el) el.scrollIntoView({ block: 'center' }) }, 50)
  })
  $('webAutoTick').addEventListener('change', (e) => setWebAuto(e.target.checked))
  // 🪟 ตั้งค่าหน้าต่างคอร์ด
  S.cw = Object.assign({ layout: 'half', zoom: 0.9, scroll: true, front: true, follow: true }, S.cw || {})
  if (!S.cw.zoomV) { S.cw.zoom = 0.9; S.cw.zoomV = 1 } // เจ้าของ 17 พ.ย.: หน้าคอร์ด 80–90% เห็นทั้งเพลงในจอเดียว
  $('cwFollow').checked = S.cw.follow !== false
  $('cwFollow').addEventListener('change', (e) => { S.cw.follow = e.target.checked; save(); cwFollow.i = -2 })
  $('cwLayout').value = S.cw.layout; $('cwZoom').value = String(S.cw.zoom); $('cwScroll').checked = !!S.cw.scroll; $('cwFront').checked = !!S.cw.front
  const cwSet = (k, v) => { S.cw[k] = v; save(); chordWeb.fixed = ''; cwPlace(true) }
  $('cwLayout').addEventListener('change', (e) => cwSet('layout', e.target.value))
  const lockPaint = () => { $('winLock').checked = S.winLock !== false; $('winLockQuick').classList.toggle('on', S.winLock !== false); $('winLockQuick').textContent = S.winLock !== false ? '🔒' : '🔓' }
  const lockSet = (v) => { S.winLock = v; save(); lockPaint(); if (v && layoutEditOn) $('btnLayoutEdit').click(); notice(v ? '🔒 ล็อกตำแหน่งแล้ว — หน้าต่างคอร์ด/เพลงคั่นกลับที่เดิมเอง · แผงลากไม่ได้' : '🔓 ปลดล็อก — ลากย้ายหน้าต่างได้อิสระ', false) }
  $('winLock').addEventListener('change', (e) => lockSet(e.target.checked))
  $('winLockQuick').addEventListener('click', () => lockSet(S.winLock === false))
  lockPaint()
  $('cwZoom').addEventListener('change', (e) => cwSet('zoom', Number(e.target.value)))
  $('cwScroll').addEventListener('change', (e) => cwSet('scroll', e.target.checked))
  $('cwFront').addEventListener('change', (e) => cwSet('front', e.target.checked))
  $('shImgShow').checked = S.chordImgShow !== false
  $('shImgShow').addEventListener('change', (e) => { S.chordImgShow = e.target.checked; save(); chordImg.sentFor = null })
  $('shImgPaste').addEventListener('click', async () => {
    // ลองอ่านคลิปบอร์ดตรงๆ ก่อน (ได้ถ้าเบราว์เซอร์อนุญาต) ไม่ได้ก็บอกวิธีกด Ctrl+V
    try {
      const items = await navigator.clipboard.read()
      for (const it of items) { const ty = it.types.find((x) => x.startsWith('image/')); if (ty) { await chordImgSave(await it.getType(ty)); return } }
      notice('📋 คลิปบอร์ดยังไม่มีรูป — แคปด้วย Win+Shift+S ก่อน แล้วกดปุ่มนี้อีกครั้ง (หรือคลิกแผงแล้วกด Ctrl+V)', false)
    } catch { notice('📋 คลิกที่แผงนี้ 1 ครั้ง แล้วกด Ctrl+V เพื่อวางรูปคอร์ดที่แคปไว้ (หรือลากไฟล์รูปมาวาง)', false) }
  })
  $('shImgDel').addEventListener('click', async () => { const v = vstate && vstate.vid; if (!v) return; await chordImgDb('delete', v); chordImg.sentFor = null; chordImgInfo(null); sheetOcr = { vid: null, items: [] }; sheetSig = '' })
  $('shImgOcr').addEventListener('click', () => runChordOcr(true))
  $('shLyrImport').addEventListener('click', () => $('shLyrFile').click())
  $('shLyrFile').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importLyricsText(await f.text(), f.name) })
  document.addEventListener('paste', (e) => {
    const f = [...(e.clipboardData ? e.clipboardData.items : [])].find((x) => x.type.startsWith('image/'))
    if (!f) {
      // ไม่มีรูป แต่มีข้อความ + อยู่หน้าแผ่นคอร์ด → นำเข้าเป็นเนื้อเพลง (ช่องพิมพ์ปกติไม่ยุ่ง)
      const txt = e.clipboardData ? e.clipboardData.getData('text/plain') : ''
      const ttp = ttParse(txt), tts = ttp.ids
      if (tts.length && !/INPUT|TEXTAREA/.test((document.activeElement && document.activeElement.tagName) || '')) {
        e.preventDefault(); S.ttLinks = [...new Set([...(S.ttLinks || []), ...tts])]; S.ttMeta = ttp.meta; S.ttOn = true; save()
        $('ttOn').checked = true; ttRender()
        notice('🎬 เพิ่มเพลงคั่น TikTok แล้ว (' + S.ttLinks.length + ' คลิป) — เล่นตอนระบบรอเตรียมเพลง', false)
        return
      }
      const tag = (document.activeElement && document.activeElement.tagName) || ''
      if (txt && txt.split('\n').length >= 3 && (sheetOpen() || lyricsKind(txt) !== 'text') && !/INPUT|TEXTAREA/.test(tag)) { e.preventDefault(); importLyricsText(txt, 'วาง') }
      return
    }
    e.preventDefault()
    if (!$('setView').hidden) { thImgSave(f.getAsFile()); return } // อยู่หน้าตั้งค่า = วางเป็นรูปธีม
    chordImgSave(f.getAsFile())
  })
  const sv = $('sheetView')
  sv.addEventListener('dragover', (e) => { e.preventDefault(); sv.classList.add('drop') })
  sv.addEventListener('dragleave', () => sv.classList.remove('drop'))
  sv.addEventListener('drop', (e) => {
    e.preventDefault(); sv.classList.remove('drop')
    const f = [...(e.dataTransfer ? e.dataTransfer.files : [])].find((x) => x.type.startsWith('image/'))
    if (f) chordImgSave(f)
  })
  // ⚙ ตั้งค่า: ย้ายกล่องตั้งค่าเดิมทั้งก้อนมาไว้ในหน้าตั้งค่าแยก (ปุ่ม/ค่าทุกตัวทำงานเหมือนเดิม)
  $('setBody').appendChild($('moreBox'))
  $('moreBox').open = true
  const closeSet = () => { $('setView').hidden = true; $('btnSettings').classList.remove('on') }
  $('btnSettings').addEventListener('click', () => {
    if (!$('setView').hidden) { closeSet(); return }
    closeStats(); closeSheet()
    $('setView').hidden = false; $('btnSettings').classList.add('on')
  })
  // 📝 ปุ่มโน้ตบนแถบบน (เจ้าของ 23 พ.ย. 'ไหนฟีเจอร์โน้ต ไม่มี' — เดิมซ่อนอยู่ใน ⚙ → 📒 สมุดลิงก์) → เปิดหน้าโน้ตในแผง ไปที่ช่องพิมพ์ทันที
  $('btnClaude').addEventListener('click', () => $('btnNotes').click()) // กดไอคอน Claude = เปิดโน้ต/สนทนา
  $('btnNotes').addEventListener('click', () => {
    closeStats(); closeSheet()
    $('setView').hidden = false; $('btnSettings').classList.add('on')
    const chip = document.querySelector('#setTabs .chip[data-cat="notes"]'); if (chip) chip.click()
    setTimeout(() => { const ta = $('bugNoteTx'); if (ta) { ta.scrollIntoView({ block: 'center', behavior: 'smooth' }); ta.focus() } noteRender() }, 120)
  })
  $('chkToggle').addEventListener('click', () => { S.chkOpen = !S.chkOpen; save(); refresh() })
  // ✏️ แก้ซับเพลงนี้
  $('btnLyrEdit').addEventListener('click', () => { if (le.open) leClose(); else leOpen() })
  $('leClose').addEventListener('click', () => { if (usrLyr.draft) { usrLyr = { vid: null, lines: null, loaded: false }; lyrSig = '' } leClose() })
  $('leTap').addEventListener('click', leTap)
  $('leUndo').addEventListener('click', () => { if (!le.hist.length) return; le.lines = JSON.parse(le.hist.pop()); le.idx = Math.max(0, le.idx - 1); le.taps = Math.max(0, le.taps - 1); leRender(); leApplyLive() })
  $('leSave').addEventListener('click', () => busyBtn('leSave', leSave, 'บันทึกซับ + โน้ตสรุปเรียบร้อยแล้ว'))
  $('leReset').addEventListener('click', leReset)
  $('leAdd').addEventListener('click', () => { lePush(); const t = Math.max(0, mediaNow() - LE_LEAD); let k = le.lines.findIndex((x) => x.t > t); if (k < 0) k = le.lines.length; le.lines.splice(k, 0, { t, d: 3, s: '' }); le.idx = k; leRender(); const r = $('leList').querySelector('.le-row.sel .le-s'); if (r) r.focus() })
  document.addEventListener('keydown', (e) => { if (!le.open || e.code !== 'Space' || /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '')) return; e.preventDefault(); leTap() })
  // 🔊 เสียงเทียบภาพ (หน้าแรก)
  const syncPaint = () => { const el = $('avOut'); if (el) el.textContent = (S.sync > 0 ? '+' : '') + (S.sync || 0) + ' ms' }
  $('avEarlier').addEventListener('click', () => { S.sync = Math.max(-500, (S.sync || 0) - 20); save(); refresh(); syncPaint(); notice('🔊 เลื่อนเสียงให้เร็วขึ้น 20 ms (ตอนนี้ ' + S.sync + ' ms)', false) })
  $('avLater').addEventListener('click', () => { S.sync = Math.min(500, (S.sync || 0) + 20); save(); refresh(); syncPaint(); notice('🔊 เลื่อนเสียงให้ช้าลง 20 ms (ตอนนี้ ' + S.sync + ' ms)', false) })
  $('avReset').addEventListener('click', () => { S.sync = 0; save(); refresh(); syncPaint() })
  syncPaint()
  $('bugCopySum') && $('bugCopySum').addEventListener('click', async () => { const bt = $('bugCopySum'); bt.textContent = 'กำลังสรุป…'; let ok = false; try { const t = await engFetch('http://127.0.0.1:47800/api/summary', { cache: 'no-store' }).then((r) => r.text()); await navigator.clipboard.writeText(t); ok = true } catch { ok = false } bt.textContent = ok ? '✓ คัดลอกแล้ว' : '⚠ คัดลอกไม่ได้'; notice(ok ? '📋 คัดลอกสรุปแล้ว — ไปวาง (Ctrl+V) ในแชทกับ Claude ได้เลย' : '⚠ คัดลอกไม่ได้ (ตัวแยกเสียงยังไม่เปิด?)', false); setTimeout(() => { bt.textContent = '📋 คัดลอกสรุป' }, 4000) })
  $('setClose').addEventListener('click', closeSet)
  // ↻ กด = โหลดใหม่ในแผง (ไม่รีโหลดวิดีโอ): กลับต้นเพลง เก็บที่แยกไว้ทุกก้อน เติมเฉพาะช่วงที่ขาด แล้วเล่นเอง
  // Shift+กด = รีโหลดทั้งส่วนเสริม (โค้ดล่าสุด) แล้วกลับมาเพลงเดิม
  $('redoSoft').addEventListener('click', () => softReload())
  $('redoHard').addEventListener('click', () => hardRedo())
  $('btnReload').addEventListener('click', (e) => {
    if (e.shiftKey) {
      notice('↻ กำลังโหลดระบบใหม่ทั้งหมด…', false)
      const vid = vstate && vstate.vid
      if (vid) toParent({ type: 'reloadpage' })
      setTimeout(() => { try { chrome.runtime.reload() } catch { location.reload() } }, 500)
      return
    }
    softReload()
  })
  $('btnStats').addEventListener('click', () => { if ($('statsView').hidden) openStats(); else closeStats() })
  $('stClose').addEventListener('click', closeStats)
  document.querySelectorAll('#stSort .chip').forEach((b) => b.addEventListener('click', () => {
    statSort = b.dataset.k
    document.querySelectorAll('#stSort .chip').forEach((c) => c.classList.toggle('on', c === b))
    renderStats()
  }))
  $('btnPop').addEventListener('click', () => {
    // หน้าต่างลอยต้องมีเนื้อหาให้โชว์ → เปิดน้องแมวเนื้อเพลงให้ด้วย
    if (!S.lyrics && lyrReady(vstate)) { S.lyrics = true; save() }
    toParent({ type: 'popout' })
  })
  $('btnLyr').addEventListener('click', () => {
    if (!S.lyrics && !lyrReady(vstate)) {
      notice('🐱 น้องแมวเนื้อเพลงใช้ได้กับเพลงที่แยกเสียงแล้ว — เปิดแยกเสียงแล้วรอเตรียมเพลงเสร็จก่อนนะ', false)
      return
    }
    S.lyrics = !S.lyrics
    save()
    notice(S.lyrics ? '🐱 น้องแมวเนื้อเพลง: เปิดแล้ว — ดูเนื้อเพลงกับคอร์ดบนจอวิดีโอได้เลย' : '', false)
  })
  $('prepWait').addEventListener('change', (e) => { S.prepWait = e.target.checked; if (!S.prepWait && prep) endPrep(true); refresh() })
  $('btnClearCache').addEventListener('click', async () => {
    for (const x of await listSongs()) await removeSong(x.key)
    disk = { key: null, gen: -1, saved: new Set(), busy: false, lastSave: 0, hits: 0 }
    refreshCacheInfo()
  })
  $('prepSkip').addEventListener('click', () => { if (prep) { prepSoft(); userOverride = !engine.ready || engine.aheadSec() < 3 } })
  $('videoQ').addEventListener('change', (e) => {
    S.videoQ = e.target.value
    qualityFor = null
    if (enabled && S.videoQ === 'keep') toParent({ type: 'quality', q: 'restore' })
    refresh()
  })
  $('backendSel').addEventListener('change', (e) => { S.backend = e.target.value; refresh(); if (engine.sep) notice('เปลี่ยนตัวประมวลผลแล้ว — มีผลเมื่อเปิดหน้า YouTube ใหม่', false) })
  $('keepAll').addEventListener('change', (e) => { S.keepAll = e.target.checked; refresh() })
  $('power').addEventListener('click', togglePower)
  bindLayout()
  $('btnReloadPage').addEventListener('click', () => { try { chrome.runtime.sendMessage({ type: 'reload-tab' }) } catch { /* หน้าจำลองไม่มี chrome.runtime */ } })
  $('btnSave').addEventListener('click', saveWav)
  $('btnMin').addEventListener('click', () => minimize(true))
  $('btnExpand').addEventListener('click', (e) => { e.stopPropagation(); minimize(false) })
  // แผงย่อ: คลิก (ไม่ลาก) ตรงไหนก็ขยาย · ลากเพื่อย้ายที่ได้เหมือนหัวแผง
  {
    const mini = $('mini')
    let moved = false
    dragger(mini, (dx, dy, phase) => { if (phase === 'start') moved = false; else if (Math.abs(dx) + Math.abs(dy) > 4) moved = true; toParent({ type: 'drag', phase, dx, dy }) }, (dx, dy) => { toParent({ type: 'drag', phase: 'end', dx, dy }); if (!moved) minimize(false) })
  }
  $('btnClose').addEventListener('click', () => {
    if (enabled) togglePower()
    clearTimeout(releaseTimer)
    engine.shutdown() // ปิดแผง = คืน RAM/การ์ดจอทันที
    engFetch('http://127.0.0.1:47800/api/diag', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ at: Date.now(), vid: vstate && vstate.vid, closed: 'ปุ่มปิดแผง' }) }).catch(() => {})
    toParent({ type: 'close' })
  })
}

function matchKaraoke() {
  for (const [k, [v, m]] of Object.entries(KARAOKE)) if (S.karaoke.vocals === v && S.karaoke.music === m) return k
  return 'custom'
}

/** ป้ายแจ้งบนหน้า YouTube: เปิด/ปิดแยกเสียง + ชื่อเพลง */
function toast(on) {
  const title = (vstate && vstate.title) || 'เพลงนี้'
  let done = false
  try { done = !!(vstate && vstate.dur > 0 && songAllDone(vstate.dur)) } catch { done = false }
  // เดิมขึ้น 'เล่นดนตรีคั่นไปก่อน' ทั้งที่เพลงแยกครบแล้ว/⚡ เล่นเสียงเดิมอยู่ (เจ้าของเห็นว่าเป็นบั๊ก 22 พ.ย.)
  const mode = S.light ? 'แบบเบา' : done ? 'แยกไว้แล้ว เล่นได้ทันที' : engine.ready ? 'AI' : noMuteStart() ? 'กำลังเตรียม AI — เล่นเสียงเดิมไปก่อน (ไม่ปิดเสียง)' : 'กำลังเตรียม AI'
  toParent({ type: 'toast', on, text: (on ? '🎚 เปิดแยกเสียงแล้ว · ' + mode : '⏻ ปิดแยกเสียงแล้ว · เสียงต้นฉบับ') + ' · ' + title })
}

function minimize(on) {
  document.body.classList.toggle('minimized', on)
  toParent({ type: 'size', minimized: on })
}

// ---------- หน้าตา: ธีมสี · ลากย้าย · ยืดหด · แนวนอน/แนวตั้ง ----------
const THEMES = [
  { key: 'mint', name: 'มิ้นต์', c: '#2dd4bf' }, { key: 'pink', name: 'ชมพู', c: '#f472b6' }, { key: 'purple', name: 'ม่วง', c: '#a78bfa' },
  { key: 'orange', name: 'ส้ม', c: '#fb923c' }, { key: 'sky', name: 'ฟ้า', c: '#38bdf8' }, { key: 'light', name: 'สว่าง', c: '#f5f7fb' },
]
function applyTheme() {
  document.body.dataset.theme = S.theme || 'mint'
  document.querySelectorAll('#themeChips .chip').forEach((c) => c.classList.toggle('on', c.dataset.k === S.theme))
}
function buildThemes() {
  const box = $('themeChips')
  for (const t of THEMES) {
    const b = document.createElement('button')
    b.className = 'chip theme'
    b.dataset.k = t.key
    b.innerHTML = '<i></i>'
    b.querySelector('i').style.background = t.c
    b.appendChild(document.createTextNode(t.name))
    b.addEventListener('click', () => { S.theme = t.key; applyTheme(); save() })
    box.appendChild(b)
  }
}
/** ลาก (pointer capture — ลากออกนอกแผงได้) แล้วส่งระยะที่เลื่อนให้หน้า YouTube ขยับแผง · ส่งไม่เกินเฟรมละครั้ง ไม่ให้หนักเครื่อง */
function dragger(el, onMove, onEnd) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return
    const x0 = e.screenX, y0 = e.screenY
    el.setPointerCapture(e.pointerId)
    let raf = 0, last = null
    const move = (ev) => {
      last = [ev.screenX - x0, ev.screenY - y0]
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (last) onMove(last[0], last[1], 'move') })
    }
    const up = (ev) => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      cancelAnimationFrame(raf)
      onEnd(ev.screenX - x0, ev.screenY - y0)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    onMove(0, 0, 'start')
  })
}
function bindLayout() {
  bindImgTheme()
  bindDeco()
  bindFx()
  buildThemes()
  applyTheme()
  $('btnTheme').addEventListener('click', () => {
    const i = THEMES.findIndex((t) => t.key === S.theme)
    S.theme = THEMES[(i + 1) % THEMES.length].key
    applyTheme()
    save()
  })
  const head = document.querySelector('.top')
  const lockedNote = () => { if (performance.now() - (lockedNote.at || 0) > 4000) { lockedNote.at = performance.now(); notice('🔒 ล็อกตำแหน่งอยู่ — กด 🔒 ที่หน้าแรกเพื่อปลดล็อกก่อนย้ายแผง', false) } }
  // เจ้าของ 23 พ.ย. 'เคลื่อนย้ายแผงไม่ได้' (ล็อกตำแหน่งไว้ตั้งแต่ 21 พ.ย.) → ลากแผง = ต้องการย้าย: ปลดล็อกให้เองแล้วลากต่อได้ทันที
  const unlockForMove = () => { if (S.winLock === false) return; S.winLock = false; save(); try { $('winLock').checked = false; $('winLockQuick').classList.remove('on'); $('winLockQuick').textContent = '🔓' } catch { /* ไม่เป็นไร */ } notice('🔓 ปลดล็อกตำแหน่งให้แล้ว — ย้าย/ยืดแผงได้เลย (กด 🔒 ที่หน้าแรกเพื่อล็อกใหม่)', false) }
  dragger(head, (dx, dy, phase) => { if (phase === 'start') unlockForMove(); toParent({ type: 'drag', phase, dx, dy }) }, (dx, dy) => { toParent({ type: 'drag', phase: 'end', dx, dy }) })
  head.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) toParent({ type: 'dock' }) })
  let w0 = 0, h0 = 0
  dragger($('grip'), (dx, dy, phase) => {
    if (phase === 'start') { w0 = window.innerWidth; h0 = window.innerHeight; unlockForMove(); return }
    toParent({ type: 'resize', w: w0 + dx, h: h0 + dy, save: false })
  }, (dx, dy) => { toParent({ type: 'resize', w: w0 + dx, h: h0 + dy }) })
  // แนวนอน = กว้าง 760 สูง 400 · แนวตั้ง = กว้าง 340 สูง 600
  $('btnOrient').addEventListener('click', () => {
    const wide = window.innerWidth >= 600
    toParent(wide ? { type: 'resize', w: 340, h: 600 } : { type: 'resize', w: 760, h: 400 })
  })
  // ที่จับยืดหด 8 ทิศ (ใช้พิกัดจอ ไม่เพี้ยนตอนแผงขยับตามขอบซ้าย/บน)
  for (const el of document.querySelectorAll('.rz')) {
    const edge = el.dataset.e
    dragger(el, (dx, dy, phase) => { el.classList.add('on'); toParent({ type: 'resize2', phase: phase === 'start' ? 'start' : 'move', edge, dx, dy }) },
      (dx, dy) => { el.classList.remove('on'); toParent({ type: 'resize2', phase: 'end', edge, dx, dy }) })
  }
  // จัดหน้าตามขนาด: คอลัมน์ 1/2/3 · ตัวหนังสือ/ปุ่มย่อ-ขยายตามความกว้างคอลัมน์ · เตี้ย = กระชับ
  let fitRaf = 0
  const fit = () => {
    fitRaf = 0
    const w = window.innerWidth, h = window.innerHeight
    const b = document.body
    const cols = w >= 940 ? 3 : w >= 600 ? 2 : 1
    b.classList.toggle('wide', cols >= 2)
    b.classList.toggle('wide3', cols === 3)
    b.classList.toggle('xs', w < 330)
    b.classList.toggle('short', h < 460)
    const colW = w / cols
    const z = b.classList.contains('minimized') ? 1 : Math.max(0.85, Math.min(1.2, colW / 340))
    $('app').style.zoom = z.toFixed(3) // ย่อ-ขยายเฉพาะเนื้อหา (ที่จับยืดหดอยู่นอก ไม่เพี้ยน)
    b.style.setProperty('--z', z.toFixed(3))
  }
  window.addEventListener('resize', () => { if (!fitRaf) fitRaf = requestAnimationFrame(fit) })
  fit()
}

function notice(msg, isErr) {
  const n = $('notice')
  if (!msg) { n.hidden = true; lastNotice = ''; return }
  if (msg === lastNotice) return
  try { if (typeof brainNotices !== 'undefined' && /^(⚠|🔇|🛡|RAM)/.test(msg)) { const k = msg.replace(/[0-9,.]+/g, '#').slice(0, 60); brainNotices[k] = (brainNotices[k] || 0) + 1 } } catch { /* ไม่เป็นไร */ }
  lastNotice = msg
  n.hidden = false
  n.className = 'notice' + (isErr ? ' err' : '')
  n.textContent = msg
}

// ---------- เปิด/ปิด ----------
async function togglePower() {
  if (enabled) {
    enabled = false
    S.wasOn = false; save() // ปิดเอง = รีโหลดแล้วไม่เปิดเอง
    if (prep) endPrep(true)
    sendLight(true)
    engine.enabled = false
    if (player) player.stopAll()
    setMuted(false)
    if (waitPause) { waitPause = false; toParent({ type: 'resume' }) }
    toParent({ type: 'quality', q: 'restore' })
    qualityFor = null
    if (ctx) ctx.suspend().catch(() => {}) // หยุดเธรดเสียง (ตัวปรับคีย์) ไม่ให้กิน CPU ตอนปิด
    clearTimeout(releaseTimer)
    releaseTimer = setTimeout(() => { if (!enabled) { engine.shutdown(); paint() } }, RELEASE_AFTER)
    toast(false)
    paint()
    return
  }
  clearTimeout(releaseTimer)
  if (!S.light && !(await ensureCtx())) return
  toParent({ type: 'activate' })
  enabled = true
  S.wasOn = true; save() // จำว่าเปิดอยู่ → รีโหลด/อัปเดตส่วนเสริมแล้วเปิดกลับเอง (เจ้าของ 20 พ.ย.: "ไม่มีอะไรเปลี่ยนเลย" = ระบบปิดค้างหลังรีโหลด)
  enabledAt = performance.now()
  enabledWall = Date.now()
  userOverride = false
  engine.enabled = true
  if (S.webAuto) setTimeout(() => openChordWeb(false), 300) // เปิดระบบปุ๊บ ออกไปหาหน้าคอร์ดเพลงนี้ทันที
  noGpuShown = false
  inter.want = true
  busySince = performance.now()
  toast(true)
  if (S.light) { introAt = performance.now(); playIntro() } // โหมดเบาไม่มีช่วงเตรียมเพลง → อินโทรตอนเปิด (โหมดปกติ: อินโทรใน startPrep)
  if (S.light) sendLight(true) // โหมดเบา: ไม่โหลดโมเดล ไม่เปิดเธรดเสียงของแผง
  else { wantBoot(); startPrep() }
  muted = null
  refresh()
  paint()
}

/** เธรดเสียงของแผง (ตัวเล่นแทรคที่แยกแล้ว + ตัวปรับคีย์) — โหมด AI เท่านั้น โหมดเบาไม่ต้องใช้ */
async function ensureCtx() {
  try {
    if (!ctx) {
      ctx = new AudioContext({ sampleRate: RATE, latencyHint: 'playback' })
      await ctx.audioWorklet.addModule(new URL('./worklets/pitch.js', import.meta.url))
      await ctx.audioWorklet.addModule(new URL('./worklets/stream.js', import.meta.url))
      const pitch = new AudioWorkletNode(ctx, 'stem-pitch', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] })
      const stream = new AudioWorkletNode(ctx, 'stem-stream', { numberOfInputs: 0, numberOfOutputs: 6, outputChannelCount: [2, 2, 2, 2, 2, 2] })
      player = new StemPlayer(ctx, pitch, stream)
      player.setStemTones(S.stemTone) // 🎚 โทนแยกแทรคที่ตั้งไว้
      player.setSoft(S.softAmt == null ? 1 : S.softAmt) // 🎵 โทนนุ่มหู
      // แตะ/กดคีย์ที่ไหนก็ได้ในแผง = ปลดล็อกเสียง (เบราว์เซอร์ให้ส่งเสียงเมื่อมีคนแตะเท่านั้น)
      for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}) }, true)
    }
    await ctx.resume()
    return true
  } catch (e) {
    notice('เปิดระบบเสียงไม่ได้: ' + (e.message || e), true)
    return false
  }
}

// ---------- คลังเพลงที่แยกแล้ว: เปิดซ้ำเล่นทันที · แยกครบทั้งเพลงแล้วบันทึกเอง ----------
// ---------- บันทึกลงดิสก์ทีละช่วง: ย้อนเพลง/เปิดซ้ำ = อ่านจากดิสก์ ไม่ต้องให้การ์ดจอแยกใหม่ ----------
let disk = { key: null, gen: -1, saved: new Set(), busy: false, lastSave: 0, hits: 0 }
function cacheTick(st) {
  if (!S.useCache || !enabled || S.light || !st || !st.vid || st.ad || !(st.dur > 0)) return
  // เพลงเดียวกัน = คลิปเดียวกัน + โหมดเดียวกัน (คาราโอเกะ/6 แทรค) — ไม่ผูกกับระดับความละเอียด
  // (เดิมผูกกับความละเอียด: ระบบปรับอัตโนมัติเปลี่ยนระดับระหว่างเล่น → ชื่อที่บันทึกเปลี่ยน → เปิดซ้ำหาไม่เจอ ต้องแยกใหม่)
  // กันเสียงเพลงเก่าไปปนเพลงใหม่ (เจ้าของเจอ 14 พ.ย.): ตอนกดเพลงถัดไป YouTube เปลี่ยนรหัสคลิปในลิงก์ "ก่อน" เสียงเพลงใหม่มาถึง
  // ช่วงนั้นเสียงที่แยกอยู่ยังเป็นเพลงเก่า → ถ้าบันทึกตอนนั้นจะไปเก็บเสียงเพลงเก่าไว้ในชื่อเพลงใหม่
  // จึงผูก "รหัสคลิป" เข้ากับ "สายเสียง" (MediaSource) ตอนเริ่มเพลง: สายเสียงใหม่มา → รอให้รหัสคลิปเปลี่ยนตาม (ไม่เกิน 3 วิ) ค่อยล็อก
  // รหัสคลิปเปลี่ยนทั้งที่สายเสียงยังเดิม → หยุดอ่าน/บันทึกทันทีจนกว่าเสียงเพลงใหม่จะมา
  const ms = engine.ingest.activeMs
  if (ms == null) return
  if (disk.ms !== ms) {
    if (disk.waitMs !== ms) {
      disk.waitMs = ms; disk.waitAt = performance.now(); disk.prevVid = disk.vid
      disk.key = null; disk.saved = new Set() // เลิกใช้ของเพลงเก่าทันที (ไม่ให้ตัวแยกข้ามช่วง/นับว่าพร้อม จากรายการของเพลงเก่า)
    }
    if (st.vid === disk.prevVid && performance.now() - disk.waitAt < 3000) return
  } else if (st.vid !== disk.vid) return
  const id = st.vid + '|' + engine.kind + '|' + ms
  const gen = engine.gen
  if (disk.id !== id) {
    // เพลงใหม่: หาที่เคยบันทึกไว้ทุกระดับความละเอียด เลือกอันที่มีมากที่สุด แล้วบันทึกต่อในชื่อนั้นตลอดเพลง
    disk = { id, ms, vid: st.vid, key: null, gen, saved: new Set(), busy: true, lastSave: 0, hits: 0 }
    const cands = ['fine', 'max', 'balanced', 'light', 'fast'].map((q) => songKey(st.vid, engine.kind, q)) // รวม max (เดิมหาไม่เจอ ต้องแยกใหม่ทุกครั้ง)
    Promise.all(cands.map((k) => songMeta(k).then((m) => [k, m]))).then((rs) => {
      if (disk.id !== id) return
      let best = null
      for (const [k, m] of rs) {
        if (m && m.channels === engine.stems.channels && Math.abs(m.duration - st.dur) <= 1.5 && (!best || m.blocks.length > best[1].blocks.length)) best = [k, m]
      }
      disk.key = best ? best[0] : songKey(st.vid, engine.kind, S.quality)
      if (best) {
        for (const i of best[1].blocks) disk.saved.add(i)
        if (best[1].blocks.length > 5) notice('💾 เพลงนี้เคยแยกไว้ ' + best[1].blocks.length + ' วิ — อ่านจากเครื่อง ไม่ต้องแยกใหม่', false)
      }
    }).catch(() => { if (disk.id === id && !disk.key) disk.key = songKey(st.vid, engine.kind, S.quality) })
      .finally(() => { if (disk.id === id) disk.busy = false })
    return
  }
  disk.gen = gen // ที่เก็บในหน่วยความจำเริ่มใหม่ (เช่น เปลี่ยนความละเอียด) — ของบนดิสก์ยังใช้ได้เหมือนเดิม
  if (disk.busy || !disk.key) return
  const key = disk.key
  const B = engine.stems.block // 1 ก้อน = 1 วิ
  const total = Math.ceil(st.dur * RATE)
  // ระหว่างรอเตรียมเพลง (วิดีโอวิ่งข้างใต้แมว) อ่านจากจุดเริ่มเพลง ไม่ใช่ตำแหน่งวิดีโอที่วิ่งนำไป
  const play = Math.floor(prep && !prep.soft && prep.startPos != null ? prep.startPos : mediaNow())
  // 1) ช่วงที่กำลังจะเล่น (และย้อนหลังนิด) มีบนดิสก์แต่ไม่อยู่ใน RAM → อ่านขึ้นมา (เร็วกว่าแยกใหม่หลายร้อยเท่า)
  const want = []
  // อ่านกลับจากดิสก์แค่ 35 วิข้างหน้า (ตรงกับที่ตัวแยกเสียงเก็บใน RAM 40 วิ — ไม่งั้นอ่านขึ้นมาแล้วโดนปล่อยทิ้งวนไป)
  const hi = Math.min(Math.ceil(st.dur), play + (engine.fullSong ? 35 : engine.aheadHigh + 10))
  // ทีละไม่กี่ก้อน (6 แทรค ก้อนละ ~1 MB · วัดจากเครื่องจริง: อ่านรวดเดียวทำ FPS ตกเป็น 0 ตอนเริ่มเล่น)
  const batch = engine.kind === 'stems' ? 4 : 12
  for (let i = Math.max(0, play - 2); i < hi && want.length < batch; i++) { // ทีละ 16 ก้อน (ใกล้สุดก่อน) อ่านเร็ว ไม่บล็อกการบันทึกนาน
    if (disk.saved.has(i) && !engine.stems.has(i * B, Math.min(B, total - i * B))) want.push(i)
  }
  if (want.length) {
    disk.busy = true
    getBlocks(key, engine.stems.channels, B, want)
      .then((items) => { if (disk.key === key && engine.gen === gen) { applyBlocks(engine.stems, items, total); disk.hits += items.length } })
      .catch(() => {})
      .finally(() => { disk.busy = false })
    return
  }
  // 2) ก้อนที่แยกเสร็จแล้วแต่ยังไม่ได้บันทึก → เขียนทีละไม่เกิน 10 ก้อน วินาทีละครั้ง (ไม่เขียนก้อนใหญ่จนกระตุก)
  if (performance.now() - disk.lastSave < 1000) return
  const todo = []
  for (const idx of engine.stems.blocks.keys()) {
    if (disk.saved.has(idx)) continue
    const n = Math.min(B, total - idx * B)
    if (n > 0 && engine.stems.has(idx * B, n)) todo.push(idx)
    if (todo.length >= 10) break
  }
  if (!todo.length) return
  disk.lastSave = performance.now()
  disk.busy = true
  putBlocks(key, engine.stems, todo, { title: st.title, duration: st.dur })
    .then(() => { for (const i of todo) disk.saved.add(i); if (disk.saved.size % 30 < todo.length) refreshCacheInfo() })
    .catch((e) => notice('บันทึกลงเครื่องไม่สำเร็จ: ' + (e && e.message || e), true))
    .finally(() => { disk.busy = false })
}

/** รายการเพลงที่แยกแล้ว → หน้า YouTube ใส่จุดหลังชื่อเพลง (เขียว = ครบ · เหลือง = บางส่วน) */
async function sendSavedVids() {
  try {
    const all = await listSongs()
    const m = {}
    for (const x of all) {
      const vid = String(x.key || '').split('|')[0]
      const pct = x.duration > 0 ? Math.min(100, Math.round(((x.blocks ? x.blocks.length : 0) / x.duration) * 100)) : 0
      if (vid && pct > (m[vid] || 0)) m[vid] = pct
    }
    toParent({ type: 'savedVids', map: m })
  } catch { /* ไม่เป็นไร */ }
}
setInterval(sendSavedVids, 20000)
setTimeout(sendSavedVids, 2500) // เปิดแผงปุ๊บ ส่งจุดเพลงที่แยกแล้วให้หน้า YouTube ทันที
setTimeout(sendSavedVids, 2500)
async function refreshCacheInfo() {
  const all = await listSongs()
  const est = all.reduce((a, x) => a + (x.blocks ? x.blocks.length : 0) * (x.channels || 4) * 2 * (x.rate || 44100), 0)
  $('cacheInfo').textContent = all.length ? 'ใช้พื้นที่ราว ' + Math.round(est / 1048576) + ' MB · ' + 'บันทึกไว้ ' + all.length + ' เพลง: ' + all.slice(0, 3).map((x) => x.title).join(' · ') + (all.length > 3 ? ' …' : '') : 'ยังไม่มีเพลงที่บันทึกไว้'
}

// ---------- v2: 3 โหมด ----------
/** เลือกระดับ: เบา = ไม่ใช้ AI · อัตโนมัติ = AI ที่ระบบปรับเองไม่ให้แลค · ละเอียด = AI เต็มที่ */
function setLevel(v, auto = false) {
  S.level = v
  if (!auto) { S.autoLight = false; tune.bad = tune.good = 0 }
  if (v === 'fine') S.quality = 'fine'
  if (v === 'auto' && !auto) S.quality = 'balanced'
  const wantLight = v === 'light'
  if (wantLight !== S.light) {
    $('lightMode').checked = wantLight
    $('lightMode').dispatchEvent(new Event('change'))
  } else refresh()
}

// ---------- v2: ปรับเองไม่ให้แลค (เฉพาะโหมดอัตโนมัติ) ----------
// ดูป้าย FPS / ภาพตก / หน่วง ทุกวินาที: แดงติดกัน 5 วิ → ลดภาระหนึ่งขั้น · เขียวติดกัน 45 วิ → เพิ่มคุณภาพกลับหนึ่งขั้น
// ขั้น: AI ละเอียด → AI สมดุล → AI เบา → พัก AI ใช้แบบเบา (ไม่ใช้การ์ดจอ)
const LADDER = ['fine', 'balanced', 'light', 'nolight']
const tune = { bad: 0, good: 0 }
function tuneTick(fpsL, dropL, lagL) {
  return // iPad: ไม่ปรับเอง
  if (!enabled || (S.level !== 'auto' && !S.autoLight)) return
  // น้องแมวกำลังฟังเนื้อเพลง (ใช้การ์ดจอชั่วคราว ทั้งเพลงแยกเสร็จแล้ว) → ไม่ลดความละเอียดเพราะหน่วงช่วงนี้
  if (aiLyr.busy) return
  // AI แยกช้ากว่าเพลง (ต่ำกว่า 1.1 เท่า) ระหว่างเล่น = ตามไม่ทันตลอด ไม่มีวันได้ฟังเสียงจาก AI → นับเป็นหน่วงด้วย จะได้ลดความละเอียดให้ตามทัน
  const sp = engine.speed()
  const slowAi = !S.light && engine.ready && sp > 0 && sp < 1.1 && vstate && !vstate.paused
  const bad = fpsL === 'err' || dropL === 'err' || lagL === 'err' || slowAi
  const good = fpsL === 'ok' && (dropL === 'ok' || dropL === '') && lagL === 'ok'
  tune.bad = bad ? tune.bad + 1 : 0
  tune.good = good ? tune.good + 1 : 0
  if (tune.bad >= 5) { tune.bad = 0; stepDown('เครื่องหน่วง') }
  else if (tune.good >= 45 && !ram.over && ram.mb < (S.ramMax || 1e9) - 150) { tune.good = 0; stepUp() }
}
/** ลดภาระหนึ่งขั้น: AI ละเอียด → สมดุล → เบา (เจ้าของสั่ง 13 พ.ย.: ห้ามพัก AI เอง — AI ทำงานต่อเต็มที่ตอนใช้ ลดได้แค่ความละเอียด) */
function stepDown(why) {
  const at = S.autoLight ? 3 : Math.max(0, LADDER.indexOf(S.quality))
  if (at >= 2) return false
  S.quality = LADDER[at + 1]
  refresh()
  notice(why + ' — ลดความละเอียด AI เป็น "' + ({ balanced: 'สมดุล', light: 'เบา' }[S.quality]) + '" (AI ยังทำงานต่อ)', false)
  return true
}
function stepUp() {
  const at = S.autoLight ? 3 : Math.max(0, LADDER.indexOf(S.quality))
  if (at <= 1) return
  if (at === 3) { S.autoLight = false; setLevel('auto', true); S.quality = 'light'; refresh() }
  else { S.quality = LADDER[at - 1]; refresh() }
}

// ---------- คุม RAM ของ Chrome ให้อยู่ในงบ ----------
const ram = { mb: 0, over: false, bad: 0, ok: false, busy: false }
// 🛡 เครื่องใกล้ค้าง (วัดจริง 22 พ.ย.: CPU 96–98% · RAM ว่าง 300–600 MB จาก 6 GB · สลับหน่วยความจำลงดิสก์ 13,000–21,000 หน้า/วิ → จอค้าง/ดับ)
// ระดับ 1 = ตึง → แยกล่วงหน้าแค่ 15 วิพอ (ไม่เร่งแยกทั้งเพลง) · ระดับ 2 = หนัก → นำหน้า 8 วิพอ + ระหว่างรอพักครึ่งเวลา + วิดีโอ 240p
// ต้องเป็นติดกัน 2 ครั้ง (10 วิ) ถึงขึ้นระดับ · ลงเมื่อ RAM ว่าง ≥ 600 MB และ CPU < 85% · ไม่ตัดเสียงเพลง (พักเฉพาะตอนมีเสียงสำรองนำหน้าพอ)
const press = { lv: 0, hi: 0, mid: 0, holdN: 0, cycle: 0 }
function pressUpdate() {
  if (S.autoSaver === false || !ram.free) { press.lv = 0; press.hi = 0; press.mid = 0; return }
  const cpu = ram.cpu >= 0 ? ram.cpu : 0
  const hi = ram.free < 200 || (ram.free < 350 && cpu >= 90)
  const mid = hi || ram.free < 450 || cpu >= 93
  press.hi = hi ? press.hi + 1 : 0
  press.mid = mid ? press.mid + 1 : 0
  const prev = press.lv
  if (press.hi >= 2 || ram.free < 150) press.lv = 2 // RAM ว่าง < 150 MB = ค้างแน่ ไม่ต้องรอซ้ำ (วัดจริง 19:47:48–53 จอเหลือ 1–3 FPS ระหว่างรอยืนยัน 10 วิ)
  else if (press.mid >= 2) press.lv = prev === 2 && ram.free < 450 ? 2 : 1 // RAM กลับมาแล้ว (CPU สูงอย่างเดียว) ไม่ค้างระดับหนัก (สมุดบั๊ก: ตึง=2 ทั้งที่ RAM ว่าง 928 MB → ภาพ 240p/พักตัวแยกเกินจำเป็น)
  else if (ram.free >= 600 && cpu < 85) press.lv = 0
  else if (!mid && prev === 2) press.lv = 1
  if (press.lv === 2 && prev < 2) notice('🛡 เครื่องใกล้ค้าง (RAM ว่าง ' + ram.free + ' MB · CPU ' + cpu + '%) — พักตัวแยกเสียงเป็นช่วงๆ ให้เครื่องหายใจ เพลงยังมีเสียงต่อ', false)
  else if (press.lv === 0 && prev && lastNotice.startsWith('🛡 เครื่องใกล้ค้าง')) notice('')
}
async function ramTick() {
  if (ram.busy) return // ถามทีละครั้ง (เคยค้างสะสมจนเต็มช่องเชื่อมต่อ)
  ram.busy = true
  try { await ramTick0() } finally { ram.busy = false }
}
async function ramTick0() {
  let mb = 0
  try {
    const r = await engFetch('http://127.0.0.1:47800/api/mem', { cache: 'no-store' })
    if (!r.ok) throw new Error('HTTP ' + r.status)
    const j = await r.json()
    mb = j.chromeMB || 0
    ram.free = j.freeMB || 0
    ram.total = j.totalMB || 0
    ram.cpu = typeof j.cpu === 'number' ? j.cpu : -1
    pressUpdate()
    if (press.mid && !ram.fast) { ram.fast = true; setTimeout(() => { ram.fast = false; ramTick() }, 2000) } // เริ่มตึง → ถามถี่ขึ้น (2 วิ) จะได้พักทัน
    paintRamBadge(mb)
    paintBigWarn()
    // RAM ทั้งเครื่องเหลือน้อยมาก = เครื่องสลับหน่วยความจำลงดิสก์ → จอกะพริบดำ/ขาว กระตุก (ไม่ใช่เครื่องพัง)
    if (enabled && !S.light && ram.free && ram.free < 350) notice('RAM ทั้งเครื่องเหลือ ' + ram.free + ' MB — จอกะพริบ/กระตุกมาจาก RAM เต็ม (เครื่องไม่ได้พัง) · แนะนำ: ใช้โหมดคาราโอเกะ หรือปิดแท็บ/แอพที่ไม่ใช้', true)
    else if (ram.free >= 600 && lastNotice.startsWith('RAM ทั้งเครื่องเหลือ')) notice('') // RAM กลับมาแล้ว → เอาคำเตือนออก (เดิมค้างจนดูเหมือนยังพัง)
  } catch {
    ram.ok = false
    $('ramNow').textContent = '(อ่านค่าไม่ได้ — เปิดแอพ Stem Studio ก่อน)'
    const b = $('pfRam'); b.textContent = 'RAM ?'; b.className = ''; b.title = 'อ่าน RAM ของเครื่องไม่ได้ — เปิดแอพ "Stem Studio แยกเสียง" (ไอคอนบนหน้าจอ) ทิ้งไว้ ระบบจะอ่านค่าจริงจากเครื่องได้'
    return
  }
  if (!S.ramMax) { ram.over = false; ram.ok = true; return }
  ram.ok = true
  ram.mb = mb
  ram.over = mb > S.ramMax
  $('ramNow').textContent = '(ตอนนี้ ' + mb.toLocaleString() + ' MB)'
  if (!enabled || (S.level !== 'auto' && !S.autoLight)) { ram.bad = 0; return }
  ram.bad = ram.over ? ram.bad + 1 : 0
  if (ram.bad >= 2) {
    // เกินงบติดกัน 10 วิ → ลดภาพวิดีโอก่อน (ไม่เสียคุณภาพเสียง) แล้วค่อยลด AI
    ram.bad = 0
    const why = 'Chrome ใช้ RAM ' + mb.toLocaleString() + ' MB เกินงบ ' + S.ramMax.toLocaleString() + ' MB'
    if (S.videoQ !== 'medium') { S.videoQ = 'medium'; qualityFor = null; refresh(); notice(why + ' — ลดภาพวิดีโอเหลือ 360p', false) }
    else if (engine.kind === 'stems') notice(why + ' — โหมด 6 แทรคใช้ RAM มากกว่าคาราโอเกะราว 1 GB ถ้ากระตุก ลองแท็บคาราโอเกะ', false)
    else stepDown(why)
  }
}
setInterval(ramTick, 5000)
setTimeout(ramTick, 800)
/** ป้าย RAM: "RAM 4.6/5.9G" — ใช้อยู่/ใช้ได้ทั้งหมด · เขียว = ว่างมากกว่า 1 GB · เหลือง = ว่าง 400 MB–1 GB · แดง = ว่างไม่ถึง 400 MB (เครื่องเริ่มสลับหน่วยความจำ กระตุก) */
function paintRamBadge(chromeMB) {
  const b = $('pfRam')
  if (!ram.total) return
  const used = ram.total - ram.free
  const g = (mb) => (mb / 1024).toFixed(1)
  b.textContent = 'RAM ' + g(used) + '/' + g(ram.total) + 'G'
  b.className = ram.free < 400 ? 'err' : ram.free < 1024 ? 'warn' : 'ok'
  b.title = 'RAM ของเครื่องนี้ (ตัวเลขจริง อัปเดตทุก 5 วิ)\n' +
    '· ติดตั้งไว้ 8 GB · Windows ใช้ได้ ' + g(ram.total) + ' GB (การ์ดจอในตัวกันไว้ใช้เองที่เหลือ)\n' +
    '· ใช้อยู่ ' + g(used) + ' GB · ว่าง ' + ram.free.toLocaleString() + ' MB\n' +
    '· Chrome ใช้ ' + chromeMB.toLocaleString() + ' MB\n' +
    (ram.free < 400 ? '⚠ ว่างน้อยมาก: เครื่องสลับหน่วยความจำลงดิสก์ → กระตุก/จอกะพริบ · กด ⚡ เบา หรือปิดแอพ Claude/แท็บอื่น' : ram.free < 1024 ? 'เริ่มตึง: ปิดแท็บที่ไม่ใช้จะลื่นขึ้น' : 'สบาย')
}

// ---------- v2: ประหยัดพลังงาน — หยุดวิดีโอนาน 60 วิ = คืน AI · กดเล่นต่อ = โหลดกลับเอง (ระหว่างนั้นแบบเบาคั่น) ----------
let pausedSince = 0
let sleeping = false
let lastSepWorkAt = 0 // ตัวแยกทำงานล่าสุดเมื่อไร (ยังทำงานอยู่ = ไม่พัก)
let pauseBoost = false // ผู้ใช้หยุดวิดีโอ → แยกต่อทั้งเพลง (ไม่ใช่แค่ 45 วิล่วงหน้า)
let boostAt = 0
function sleepTick(st) {
  if (engine.sep && !engine.ready) { if (!aiLoadSince) aiLoadSince = performance.now() } else aiLoadSince = 0
  if (!enabled || S.light || !st) return
  // ระหว่างเตรียมเพลง ระบบเป็นคนหยุดวิดีโอเอง (รอ AI ฟังเนื้อเพลง/รอแยก) ไม่ใช่ผู้ใช้หยุด → ห้ามพัก AI
  // (วัดจริง 16 พ.ย.: พักตัวแยกกลางช่วงฟังเนื้อเพลง → การรอค้างตลอดไป เพลงไม่เริ่มเล่นใน 8 นาที)
  const paused = (st.paused || st.ended) && !(prep && !prep.soft)
  if (paused) { if (!pausedSince) pausedSince = performance.now() } else pausedSince = 0
  // วัดจริง 17 พ.ย.: หยุดวิดีโอที่ 30% → ตัวแยกทำล่วงหน้าแค่ 45 วิแล้วพัก ครบ 30 วิไม่มีงาน = พัก AI ทั้งที่ยังขาด 70%
  // → กดเล่นต่อเสียงขาด 203 ครั้ง · แก้: หยุดวิดีโอ = การ์ดจอว่าง แยกต่อจนครบทั้งเพลง (บันทึกลงดิสก์ทีละก้อน)
  const nowB = performance.now()
  if (paused && engine.ready && !prep && st.dur > 0 && nowB - boostAt > 2000) {
    boostAt = nowB
    if (!songAllDone(st.dur)) {
      if (!pauseBoost) { pauseBoost = true; engine.aheadHigh = S.useCache ? 1e6 : 120; engine.prepKeep = !!S.useCache; engine.pump() }
      if (nowB - pausedSince < 600000) lastSepWorkAt = nowB // ยังมีงานค้าง = ห้ามพัก (ไม่เกิน 10 นาที เผื่อ YouTube ไม่ส่งเสียงต่อ)
    }
  }
  if (pauseBoost && (!paused || prep)) { pauseBoost = false; if (!prep) { engine.aheadHigh = aheadFor(); engine.prepKeep = false } }
  // หยุดวิดีโอ = การ์ดจอว่าง → แยกต่อจนหมดเสียงที่ YouTube โหลดมาให้ แล้วค่อยพัก (เจ้าของ 17 พ.ย.: กดหยุดแล้วต้องโหลดต่อ อยู่ที่เดิม)
  // พักเฉพาะตอนไม่มีงานแยกมา 30 วิแล้ว — เดิมพักทันทีที่หยุดครบ 60 วิ งานที่ค้างหายไป ต้องเริ่มใหม่ตอนกดเล่น
  if (engine.inSep > 0) lastSepWorkAt = performance.now()
  if (paused && !sleeping && engine.sep && performance.now() - pausedSince > 60000 && performance.now() - lastSepWorkAt > 30000) {
    sleeping = true
    engine.shutdown()
    notice('หยุดวิดีโอนาน — พัก AI คืนการ์ดจอ/RAM แล้ว กดเล่นต่อได้เลย ระบบกลับมาเอง', false)
  } else if (!paused && sleeping) {
    sleeping = false
    toParent({ type: 'hello' }) // ขอไบต์เสียงคืน (ตอนพักทิ้ง PCM ไปแล้ว)
    wantBoot()
    notice('')
  }
}
// ---------- เพลงคั่นตอนโหลด ----------
const inter = { want: false, buf: null, node: null, gain: null, pausedByUs: false, name: '' }
const interDb = () => new Promise((res, rej) => { const r = indexedDB.open('stem-interlude', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
const slotKey = (n) => (n > 1 ? 'file' + n : 'file')
async function interSave(name, buf, slot = S.interSlot || 1, raw = false) {
  const db = await interDb()
  await new Promise((res, rej) => { const t = db.transaction('f', 'readwrite'); if (buf) t.objectStore('f').put({ name, buf, raw }, slotKey(slot)); else t.objectStore('f').delete(slotKey(slot)); t.oncomplete = res; t.onerror = () => rej(t.error) })
  db.close()
}
const INTER_SLOTS = 6
/** 📂 โฟลเดอร์เพลงคั่นบนเครื่อง (ผ่านเครื่องยนต์) — ใส่ไฟล์วิดีโอ/เพลงในโฟลเดอร์ = เพลงคั่นตามลำดับชื่อ */
const folder = { dir: '', files: [], at: 0, ok: false }
async function folderRefresh() {
  try {
    const r = await fetch('http://127.0.0.1:47800/api/interlude/list', { cache: 'no-store', signal: AbortSignal.timeout(4000) })
    if (!r.ok) throw new Error(String(r.status))
    const j = await r.json()
    const sig = (j.files || []).map((f) => f.name + f.size).join('|')
    if (sig !== folder.files.map((f) => f.name + f.size).join('|') && !inter.node) inter.buf = null // ไฟล์ในโฟลเดอร์เปลี่ยน → โหลดใหม่ครั้งหน้า
    folder.dir = j.dir || ''; folder.files = j.files || []; folder.ok = true
  } catch { folder.ok = false; folder.files = [] }
  folder.at = performance.now()
  const el = $('folderInfo')
  if (el) el.textContent = !folder.ok ? '📂 โฟลเดอร์เพลงคั่น: ต้องเปิดเครื่องยนต์ (STEM-ENGINE) ก่อน' : '📂 ' + folder.dir + ' — ' + (folder.files.length ? folder.files.length + ' ไฟล์: ' + folder.files.map((f, i) => (i + 1) + '. ' + f.name.replace(/\.[a-z0-9]+$/i, '')).join(' · ') : 'ยังไม่มีไฟล์ (ใส่ไฟล์วิดีโอ/เพลงที่บันทึกไว้ในโฟลเดอร์นี้ได้เลย)')
}
const folderNext = () => folder.files.length ? folder.files[(S.folderIdx || 0) % folder.files.length] : null
let interSelfTestInfo = ''
/** ทดสอบคลังไฟล์ (คำสั่ง ifiletest): อัดคลิปวิดีโอ+เสียงบี๊ปเบาๆ 3 วิในแผง → ทางเดียวกับลากไฟล์มาวาง → เล่น 6 วิ → ลบไฟล์ทดสอบ คืนช่องเดิม */
async function interSelfTest() {
  if (!(await ensureCtx())) { interSelfTestInfo = 'ctx ไม่พร้อม'; return }
  const prev = S.interSlot || 1
  const cv = document.createElement('canvas'); cv.width = 160; cv.height = 90
  const g2 = cv.getContext('2d')
  const osc = ctx.createOscillator(), dst = ctx.createMediaStreamDestination(), gg = ctx.createGain()
  gg.gain.value = 0.05; osc.frequency.value = 523; osc.connect(gg); gg.connect(dst); osc.start()
  const ms = new MediaStream([...cv.captureStream(15).getVideoTracks(), ...dst.stream.getAudioTracks()])
  const type = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus'].find((t) => MediaRecorder.isTypeSupported(t))
  const rec = new MediaRecorder(ms, { mimeType: type }), parts = []
  rec.ondataavailable = (e) => parts.push(e.data)
  let fr = 0
  const iv = setInterval(() => { g2.fillStyle = 'hsl(' + (fr++ * 20) + ',80%,50%)'; g2.fillRect(0, 0, 160, 90) }, 66)
  await new Promise((r) => { rec.onstop = r; rec.start(); setTimeout(() => rec.stop(), 3000) })
  clearInterval(iv); osc.stop()
  const file = new File(parts, 'ทดสอบคลัง.' + (/mp4/.test(type) ? 'mp4' : 'webm'), { type: type.split(';')[0] })
  interSelfTestInfo = type + ' · ' + file.size + ' B'
  await window.__interAddPlay(file)
  interSelfTestInfo += ' · เล่น=' + !!inter.node + ' raw=' + !!inter.raw + ' ยาว=' + (inter.buf ? inter.buf.duration.toFixed(1) : 0) + 'วิ ช่อง=' + S.interSlot
  setTimeout(async () => {
    const slot = S.interSlot
    inter.manual = false; stopInterlude(true); if (inter.manualPaused) { inter.manualPaused = false; toParent({ type: 'resume' }) }
    if (/^ทดสอบคลัง\./.test(inter.name || '')) await interSave(null, null, slot)
    S.interSlot = prev; save(); inter.buf = null; await interShowName(); interQuickPaint()
    interSelfTestInfo += ' · ลบไฟล์ทดสอบแล้ว'
  }, 6000)
}
/** ชื่อไฟล์ของทุกช่อง ('' = ว่าง) */
async function interSlotNames() {
  const out = Array(INTER_SLOTS).fill('')
  try {
    const db = await interDb()
    for (let n = 1; n <= INTER_SLOTS; n++) {
      out[n - 1] = await new Promise((res) => { const r = db.transaction('f').objectStore('f').get(slotKey(n)); r.onsuccess = () => res((r.result && r.result.name) || ''); r.onerror = () => res('') })
    }
    db.close()
  } catch { /* ไม่เป็นไร */ }
  return out
}
async function interGet(slot = S.interSlot || 1) {
  const db = await interDb()
  const v = await new Promise((res) => { const r = db.transaction('f').objectStore('f').get(slotKey(slot)); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null) })
  db.close()
  if (v) return v
  if (slot > 1) return null // ช่อง 2 ขึ้นไปว่าง = ไม่มีเพลงคั่น (ไม่ใช้ไฟล์ในโฟลเดอร์)
  // ไม่ได้เลือกในแผง → หาไฟล์ในโฟลเดอร์ส่วนเสริม interlude/
  for (const ext of ['mp3', 'm4a', 'wav', 'ogg']) {
    try {
      const r = await fetch(new URL('./interlude/interlude.' + ext, import.meta.url), { cache: 'no-store' })
      if (r.ok) return { name: 'ไฟล์ในโฟลเดอร์ส่วนเสริม (interlude.' + ext + ')', buf: await r.arrayBuffer() }
    } catch { /* ไม่มีไฟล์นี้ */ }
  }
  return null
}
const BUILTIN_NAME = 'เพลงคั่นในตัว (ดนตรีเบาๆ ที่ระบบแต่งเอง)'
async function interShowName() {
  try {
    const v = await interGet()
    inter.name = v ? v.name : S.interBuiltin !== false ? BUILTIN_NAME : ''
    $('interName').textContent = v ? '(ช่อง ' + (S.interSlot || 1) + ': ' + v.name + ')' : S.interBuiltin !== false ? '(ใช้เพลงคั่นในตัว — เพิ่มไฟล์ของคุณได้)' : '(ช่อง ' + (S.interSlot || 1) + ' ยังไม่ได้เลือก)'
  } catch { /* ไม่เป็นไร */ }
  const names = await interSlotNames()
  const box = $('interSlots')
  box.replaceChildren(...names.map((nm, i) => {
    const b = document.createElement('button')
    b.className = 'chip' + ((S.interSlot || 1) === i + 1 ? ' on' : '')
    b.textContent = (i + 1) + ' · ' + (nm ? nm.replace(/\.[a-z0-9]+$/i, '').slice(0, 18) : '+ เพิ่ม')
    b.title = nm || 'กดเพื่อเพิ่มไฟล์เพลงของคุณใส่ช่องนี้'
    b.addEventListener('click', async () => { await interUse(i + 1); if (!nm) $('interFile').click() })
    return b
  }))
}
/** สลับเพลงคั่นไปช่อง n (ถ้ากำลังเล่นอยู่ เล่นช่องใหม่ต่อทันที) */
async function interUse(n) {
  const playing = !!inter.node
  S.interSlot = n; save()
  stopInterlude(true)
  inter.buf = null
  await interShowName()
  if (playing && inter.name && (await interLoad())) startInterlude()
}
/** ⏭ ช่องถัดไปที่มีไฟล์ */
async function interNext() {
  const names = await interSlotNames()
  const cur = S.interSlot || 1
  for (let k = 1; k <= INTER_SLOTS; k++) {
    const n = ((cur - 1 + k) % INTER_SLOTS) + 1
    if (names[n - 1] || n === 1) { if (n !== cur) await interUse(n); return }
  }
}
/** ถอดรหัสไฟล์เพลงคั่น — เก็บแค่ 60 วิแรก (เล่นวน) ประหยัด RAM */
let interLoading = false
async function interLoad() {
  if (inter.buf) return true
  if (interLoading || !ctx) return false
  interLoading = true
  try {
    let v = await interGet()
    inter.fromFolder = false
    if ((!v || /^ไฟล์ในโฟลเดอร์ส่วนเสริม/.test(v.name)) && folderNext()) {
      const f = folderNext()
      try {
        const r = await fetch('http://127.0.0.1:47800/api/interlude/file?name=' + encodeURIComponent(f.name), { cache: 'no-store', signal: AbortSignal.timeout(30000) })
        if (r.ok) { v = { name: f.name, buf: await r.arrayBuffer(), raw: true }; inter.fromFolder = true; inter.name = '📂 ' + f.name }
      } catch { /* เครื่องยนต์ไม่ตอบ → ใช้ตัวเดิม */ }
    }
    if (!v) {
      if (S.interBuiltin === false) return false
      inter.buf = await makeBuiltinInterlude(ctx.sampleRate) // ไม่มีไฟล์ → ดนตรีที่ระบบแต่งเอง (สร้างครั้งเดียว)
      inter.builtin = true
      return true
    }
    inter.builtin = false
    inter.raw = !!v.raw // ไฟล์จากคลัง 🎬 = เสียงเต็ม ไม่ตัดเสียงร้อง
    const full = await ctx.decodeAudioData(v.buf.slice(0))
    const n = Math.min(full.length, Math.round((inter.raw ? 120 : 60) * full.sampleRate)) // คลิป TikTok ส่วนใหญ่ ≤ 2 นาที → เล่นครบคลิปไม่ตัดกลางเพลง
    const b = ctx.createBuffer(2, n, full.sampleRate)
    for (let c = 0; c < 2; c++) b.copyToChannel(full.getChannelData(Math.min(c, full.numberOfChannels - 1)).subarray(0, n), c)
    inter.buf = b
    return true
  } catch { return false } finally { interLoading = false }
}
/** เล่นเพลงคั่น (วน) · ตัดเสียงร้อง (ซ้าย−ขวา) และเบส (กรองความถี่ต่ำออก) ถ้าติ๊กไว้ */
/** 🎬 เพลงคั่น TikTok: รหัสคลิปจากลิงก์ (…/video/รหัส) */
const ttIdOf = (u) => { const y = /(?:youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/i.exec(String(u || '')); if (y) return 'yt:' + y[1]; const m = /tiktok\.com\/(?:.*?\/)?video\/(\d{8,})/i.exec(String(u || '')) || /^(\d{15,})$/.exec(String(u || '').trim()); return m ? m[1] : '' }
let ttShown = null, ttClosedVid = null, ttRamNote = 0
/** อ่านรายการเพลงคั่นจากข้อความ: บรรทัดละลิงก์ · ข้อความต่อท้ายลิงก์ = ชื่อเพลงบนการ์ด · @ชื่อในลิงก์ = ชื่อช่อง */
function ttParse(text) {
  const ids = [], meta = Object.assign({}, S.ttMeta || {})
  for (const ln of String(text || '').split(/\r?\n/)) {
    for (const part of ln.split(/\s+(?=https?:)/)) {
      const id = ttIdOf(part); if (!id) continue
      ids.push(id)
      const h = /tiktok\.com\/@([\w.]+)/i.exec(part), name = part.replace(/https?:\/\/\S+/g, '').trim()
      meta[id] = { title: name || (meta[id] && meta[id].title) || 'เพลงคั่น TikTok', author: h ? '@' + h[1] : (meta[id] && meta[id].author) || '' }
    }
  }
  return { ids: [...new Set(ids)], meta }
}
const ttText = () => (S.ttLinks || []).map((id) => { const m = (S.ttMeta || {})[id] || {}; return 'https://www.tiktok.com/' + (m.author && m.author.startsWith('@') ? m.author + '/' : '') + 'video/' + id + (m.title && m.title !== 'เพลงคั่น TikTok' ? ' ' + m.title : '') }).join('\n')
/** เพิ่มเพลงคั่นจากข้อความ (ลิงก์ + ชื่อต่อท้าย) */
function ttAddFrom(text) {
  const p = ttParse(text)
  if (!p.ids.length) { notice('ลิงก์นี้ไม่ใช่คลิป YouTube/TikTok', true); return }
  S.ttLinks = [...new Set([...(S.ttLinks || []), ...p.ids])]; S.ttMeta = p.meta; S.ttOn = true; save()
  $('ttAdd').value = ''; $('ttName').value = ''; $('ttOn').checked = true
  ttRender(); notice('🎬 เพิ่มเพลงคั่นแล้ว (' + S.ttLinks.length + ' คลิป)', false)
}
const ttTitle = (id) => ((S.ttMeta || {})[id] || {}).title || 'เพลงคั่น TikTok'
/** วาดรายการเพลงคั่น: ลำดับ · ชื่อแก้ได้ · ▲▼ ▶ ✕ · วงกลม = เพลงถัดไป */
function ttRender() {
  const box = $('ttList'); if (!box) return
  setTimeout(interQuickPaint, 0)
  const ids = S.ttLinks || [], nx = ids.length ? (S.ttIdx || 0) % ids.length : -1
  box.textContent = ''
  ids.forEach((id, i) => {
    const m = (S.ttMeta || {})[id] || {}, row = document.createElement('div')
    row.className = 'tt-row' + (i === nx ? ' next' : '')
    row.innerHTML = '<input type="radio" name="ttNextPick" title="เล่นอันนี้เป็นเพลงคั่นถัดไป"><b>' + (i + 1) + '</b><span class="src-b ' + (/^yt:/.test(id) ? 'yt' : 'tt') + '">' + (/^yt:/.test(id) ? 'YouTube' : 'TikTok') + '</span>' + (ttBad(id) ? '<b title="TikTok โหลดไม่ขึ้น — ระบบข้ามให้เอง (ลองใหม่ใน 30 นาที)">🚫</b>' : '') + '<input type="text" title="แก้ชื่อที่โชว์บนการ์ด"><span class="ops"><button data-a="up" title="เลื่อนขึ้น">▲</button><button data-a="dn" title="เลื่อนลง">▼</button><button data-a="play" title="ลองฟัง">▶</button><button data-a="del" title="ลบ">✕</button></span>'
    const r = row.querySelector('input[type=radio]'), t = row.querySelector('input[type=text]')
    r.checked = i === nx; t.value = ttTitle(id) + (m.author ? ' · ' + m.author : '')
    r.addEventListener('change', () => { S.ttIdx = i; save(); ttRender() })
    t.addEventListener('change', () => { const name = t.value.replace(/\s*·\s*@[\w.]+\s*$/, '').trim(); S.ttMeta = Object.assign({}, S.ttMeta || {}, { [id]: Object.assign({}, m, { title: name || 'เพลงคั่น TikTok' }) }); save(); ttRender() })
    row.querySelector('.ops').addEventListener('click', (e) => {
      const a = e.target && e.target.dataset && e.target.dataset.a; if (!a) return
      const L = [...ids]
      if (a === 'up' && i > 0) { [L[i - 1], L[i]] = [L[i], L[i - 1]]; if (S.ttIdx === i) S.ttIdx = i - 1; else if (S.ttIdx === i - 1) S.ttIdx = i }
      else if (a === 'dn' && i < L.length - 1) { [L[i + 1], L[i]] = [L[i], L[i + 1]]; if (S.ttIdx === i) S.ttIdx = i + 1; else if (S.ttIdx === i + 1) S.ttIdx = i }
      else if (a === 'del') { L.splice(i, 1); if ((S.ttIdx || 0) > i) S.ttIdx--; if (ttShown === id) ttHide() }
      else if (a === 'play') { S.ttIdx = i; if (ttShown) ttHide(); ttShow(); ttRender(); return }
      S.ttLinks = L; save(); ttRender()
    })
    box.appendChild(row)
  })
  $('ttNext').textContent = !ids.length ? 'ยังไม่มีเพลงคั่น — วางลิงก์ TikTok ด้านบน' : S.ttOn === false ? 'ปิดเพลงคั่น TikTok อยู่ (ใช้เพลงคั่นในตัว)' : (S.ttOrder === 'rand' ? '🔀 สุ่ม · ' : '') + '⏭ เพลงคั่นถัดไป: #' + (nx + 1) + ' ' + ttTitle(ids[nx])
}
/** คิวถัดไปตามโหมด (ตามลำดับ/สุ่ม ไม่ซ้ำอันเดิม) */
// ---------- 📒 สมุดลิงก์ (V4) ----------
function nbList() { if (!Array.isArray(S.notes)) S.notes = []; return S.notes }
const nbTags = (t) => [...String(t || '').matchAll(/#([\p{L}\p{M}\p{N}_]+)/gu)].map((m) => m[1])
function nbTitle(n) { const m = (S.ttMeta || {})[n.id] || {}; return n.title || (m.title && m.title !== 'เพลงคั่น TikTok' ? m.title : '') || (/^yt:/.test(n.id) ? 'YouTube ' + n.id.slice(3) : 'TikTok ' + n.id) }
function nbAdd(raw, note) {
  const id = ttIdOf(raw); if (!id) { notice('ลิงก์นี้ไม่ใช่ YouTube/TikTok', true); return false }
  const L = nbList(); let n = L.find((x) => x.id === id)
  if (n) { if (note) { n.note = note; n.tags = [...new Set([...(n.tags || []), ...nbTags(note)])] } } else { n = { id, url: String(raw).trim().split(/\s/)[0], note: note || '', tags: nbTags(note), added: Date.now(), plays: 0, title: '' }; L.push(n) }
  const au = /tiktok\.com\/@([\w.]+)/i.exec(raw); if (au) S.ttMeta = Object.assign({}, S.ttMeta || {}, { [id]: Object.assign({}, (S.ttMeta || {})[id] || {}, { author: '@' + au[1] }) })
  save(); nbRender(); Promise.resolve(ttMetaFetch(id)).then(nbRender)
  return true
}
function nbSorted() {
  const k = S.nbSort || 'custom', q = String(S.nbFind || '').trim().toLowerCase()
  const out = nbList().filter((n) => !q || (nbTitle(n) + ' ' + (n.note || '') + ' ' + (n.tags || []).join(' ')).toLowerCase().includes(q))
  if (k === 'name') out.sort((a, b) => nbTitle(a).localeCompare(nbTitle(b), 'th'))
  else if (k === 'new') out.sort((a, b) => b.added - a.added)
  else if (k === 'plays') out.sort((a, b) => (b.plays || 0) - (a.plays || 0))
  return out
}
function nbRender() {
  const box = $('nbList'); if (!box) return
  const list = nbSorted()
  box.textContent = ''
  if (!list.length) { box.innerHTML = '<small class="hint">ยังไม่มีลิงก์ — วางลิงก์ด้านบน หรือกด ➕ เพลงที่กำลังเล่น</small>'; return }
  for (const n of list) {
    const row = document.createElement('div'); row.className = 'nb-row'
    const yt = /^yt:/.test(n.id)
    row.style.borderLeft = '3px solid ' + (yt ? '#ef4444' : '#a855f7'); row.innerHTML = '<span class="src-b ' + (yt ? 'yt' : 'tt') + '">' + (yt ? 'YouTube' : 'TikTok') + '</span><div class="nb-main"><input class="nb-t" title="แก้ชื่อ"><input class="nb-n" placeholder="โน้ต / #แท็ก"></div><span class="ops"><button data-a="up" title="เลื่อนขึ้น">▲</button><button data-a="dn" title="เลื่อนลง">▼</button><button data-a="play" title="' + (yt ? 'เปิดเป็นเพลงหลัก' : 'เปิดเป็นเพลงคั่น (หน้าต่างเล็ก)') + '">▶</button><button data-a="inter" title="ใส่รายการเพลงคั่น">🎵</button><button data-a="open" title="เปิดลิงก์ในแท็บใหม่">🔗</button><button data-a="copy" title="คัดลอกลิงก์">📋</button><button data-a="del" title="ลบ">✕</button></span>'
    const t = row.querySelector('.nb-t'), no = row.querySelector('.nb-n')
    t.value = nbTitle(n); no.value = n.note || ''
    // กดชื่อ = เปิดลิงก์ในแท็บใหม่ · ดับเบิลคลิก = แก้ชื่อ (เจ้าของ 21 พ.ย.: 'กดไม่ได้')
    t.readOnly = true; t.style.cursor = 'pointer'; t.title = 'กด = เปิดลิงก์ · ดับเบิลคลิก = แก้ชื่อ'
    t.addEventListener('click', () => { if (!t.readOnly) return; const u = n.url || (yt ? 'https://youtu.be/' + n.id.slice(3) : 'https://www.tiktok.com/video/' + n.id); chrome.tabs.create({ url: u }).catch(() => window.open(u, '_blank')) })
    t.addEventListener('dblclick', () => { t.readOnly = false; t.style.cursor = 'text'; t.focus(); t.select() })
    t.addEventListener('blur', () => { t.readOnly = true; t.style.cursor = 'pointer' })
    t.addEventListener('change', () => { n.title = t.value.trim(); save() })
    no.addEventListener('change', () => { n.note = no.value; n.tags = nbTags(no.value); save() })
    row.querySelector('.ops').addEventListener('click', (e) => {
      const a = e.target && e.target.dataset && e.target.dataset.a; if (!a) return
      const L = nbList(), i = L.indexOf(n)
      if (a === 'up' || a === 'dn') { if ((S.nbSort || 'custom') !== 'custom') { S.nbSort = 'custom'; $('nbSort').value = 'custom' } const j = a === 'up' ? i - 1 : i + 1; if (j >= 0 && j < L.length) { L.splice(i, 1); L.splice(j, 0, n) } }
      else if (a === 'del') L.splice(i, 1)
      else if (a === 'open') chrome.tabs.create({ url: n.url || (yt ? 'https://youtu.be/' + n.id.slice(3) : 'https://www.tiktok.com/video/' + n.id) }).catch(() => window.open(n.url, '_blank')) // 🔗 เปิดลิงก์ในแท็บใหม่
      else if (a === 'copy') navigator.clipboard.writeText(n.url || (yt ? 'https://youtu.be/' + n.id.slice(3) : 'https://www.tiktok.com/video/' + n.id)).then(() => notice('📋 คัดลอกลิงก์แล้ว', false)).catch(() => {})
      else if (a === 'inter') { S.ttLinks = [...new Set([...(S.ttLinks || []), n.id])]; S.ttOn = true; ttRender(); notice('🎵 ใส่ "' + nbTitle(n) + '" ในรายการเพลงคั่นแล้ว', false) }
      else if (a === 'play') {
        n.plays = (n.plays || 0) + 1
        if (yt) toParent({ type: 'goto', vid: n.id.slice(3) })
        else { S.ttLinks = [...new Set([...(S.ttLinks || []), n.id])]; S.ttIdx = S.ttLinks.indexOf(n.id); S.ttOn = true; if (inter.node || ttShown) stopInterlude(true); inter.preferLink = true; $('interQuick').click() }
      }
      save(); nbRender()
    })
    box.appendChild(row)
  }
}
// ---------- ✅ เพลงที่แยกไว้แล้ว (คลังบนดิสก์) ----------
async function sepList() {
  const m = new Map()
  for (const x of await listSongs()) {
    const vid = String(x.key || '').split('|')[0]
    if (!/^[\w-]{11}$/.test(vid)) continue
    const pct = x.duration > 0 ? Math.min(100, Math.round(((x.blocks ? x.blocks.length : 0) / x.duration) * 100)) : 0
    const st = statLocal && statLocal[vid]
    const o = m.get(vid)
    if (o) { o.keys.push(x.key); if (pct > o.pct) Object.assign(o, { pct, mode: String(x.key).split('|')[1] || '' }); o.at = Math.max(o.at, x.usedAt || 0); continue }
    m.set(vid, { vid, keys: [x.key], title: x.title || (st && st.title) || vid, pct, dur: Math.round(x.duration || 0), mode: String(x.key).split('|')[1] || '', at: x.usedAt || 0 })
  }
  return [...m.values()]
}
let sepShown = []
/** 🎤 ศิลปินของเพลง: จากคิวเตรียมเพลง (ใส่ชื่อศิลปินไว้) → ไม่มีก็หาชื่อศิลปินที่รู้จักในชื่อคลิป → ไม่เจอ = อื่นๆ */
function artistOf(vid, title) {
  const q = Array.isArray(S.prepQ) ? S.prepQ : []
  const hit = q.find((x) => x.vid === vid && x.artist)
  if (hit) return hit.artist
  const t = String(title || '').toLowerCase().replace(/\s+/g, '')
  const names = [...new Set(q.map((x) => x.artist).filter(Boolean).concat(S.artistNames || []))] // ชื่อศิลปินที่จำไว้ (เบา ~30 ชื่อ) ใช้แม้ล้างคิวแล้ว
  for (const n of names) { const k = n.toLowerCase().replace(/\s+/g, ''); if (k.length >= 3 && t.includes(k)) return n }
  return 'อื่นๆ'
}
async function sepRender() {
  const box = $('sepList'); if (!box) return
  let list = await sepList()
  const total = list.length, full = list.filter((x) => x.pct >= 95).length
  const q = String(S.sepFind || '').trim().toLowerCase()
  if (q) list = list.filter((x) => String(x.title).toLowerCase().includes(q))
  const k = S.sepSort || 'new'
  if (k === 'name') list.sort((a, b) => cleanTitle(a.title).localeCompare(cleanTitle(b.title), 'th'))
  else if (k === 'done') list.sort((a, b) => b.pct - a.pct || b.at - a.at)
  else if (k === 'artist') { for (const x of list) x.art = artistOf(x.vid, x.title); list.sort((a, b) => (a.art === 'อื่นๆ') - (b.art === 'อื่นๆ') || a.art.localeCompare(b.art, 'th') || cleanTitle(a.title).localeCompare(cleanTitle(b.title), 'th')) }
  else list.sort((a, b) => b.at - a.at)
  sepShown = list
  if (full >= 5) badgeGive('sep5'); if (full >= 20) badgeGive('sep20'); if (full >= 50) badgeGive('sep50')
  $('sepCount').textContent = '(' + total + ' เพลง · แยกครบ ' + full + ' · เปิดได้ทันที ไม่ต้องรอ)'
  box.textContent = ''
  if (!list.length) { box.innerHTML = '<small class="hint">' + (total ? 'ไม่เจอเพลงที่ค้นหา' : 'ยังไม่มีเพลงที่แยกเก็บไว้ (เปิด 💾 บันทึกลงเครื่อง แล้วเปิดเพลงสักเพลง)') + '</small>'; return }
  let lastArt = null
  for (const x of list) {
    // 🎤 จัดหมวดตามศิลปิน: หัวข้อศิลปิน + จำนวนเพลง/แยกครบ
    if (k === 'artist' && x.art !== lastArt) { lastArt = x.art; const g = list.filter((y) => y.art === x.art); const h = document.createElement('div'); h.className = 'sep-art-h'; h.textContent = '🎤 ' + x.art + ' · ' + g.length + ' เพลง · ครบ ' + g.filter((y) => y.pct >= 95).length; box.appendChild(h) }
    const row = document.createElement('div'); row.className = 'nb-row'
    const full1 = x.pct >= 95
    row.innerHTML = '<span class="nb-k" style="color:' + (full1 ? '#4ade80' : '#facc15') + '">' + (full1 ? '●' : '◐') + '</span><div class="nb-main"><span class="sep-t"></span><small class="sep-m"></small></div><span class="ops"><button data-a="play" title="เปิดเลย (แยกไว้แล้ว ไม่ต้องรอ)">▶</button><button data-a="nb" title="เก็บลงสมุดลิงก์">📒</button><button data-a="open" title="เปิดลิงก์ในแท็บใหม่">🔗</button><button data-a="copy" title="คัดลอกลิงก์">📋</button><button data-a="del" title="ลบออกจากคลัง (เปิดครั้งหน้าต้องแยกใหม่)">🗑</button></span>'
    row.querySelector('.sep-t').textContent = cleanTitle(x.title).slice(0, 80)
    row.querySelector('.sep-m').textContent = 'แยกแล้ว ' + x.pct + '% · ' + fmtSec(x.dur) + ' · ' + (x.mode === 'karaoke' ? 'คาราโอเกะ' : '6 แทรค')
    row.querySelector('.ops').addEventListener('click', async (e) => {
      const b = e.target, a = b && b.dataset && b.dataset.a; if (!a) return
      const url = 'https://youtu.be/' + x.vid
      if (a === 'play') toParent({ type: 'goto', vid: x.vid })
      else if (a === 'nb') { if (nbAdd(url, '#แยกแล้ว')) { const n = nbList().find((y) => y.id === 'yt:' + x.vid); if (n && !n.title) { n.title = cleanTitle(x.title).slice(0, 80); save(); nbRender() } notice('📒 เก็บลงสมุดลิงก์แล้ว', false) } }
      else if (a === 'open') chrome.tabs.create({ url }).catch(() => window.open(url, '_blank')) // 🔗 เปิดลิงก์ในแท็บใหม่
      else if (a === 'copy') navigator.clipboard.writeText(url).then(() => notice('📋 คัดลอกลิงก์แล้ว', false)).catch(() => {})
      else if (a === 'del') {
        if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'ลบ?'; setTimeout(() => { b.classList.remove('sure'); b.textContent = '🗑' }, 3000); return } // กันกดพลาด: ต้องกด 2 ครั้ง
        for (const k2 of x.keys) await removeSong(k2)
        notice('🗑 ลบ "' + cleanTitle(x.title).slice(0, 40) + '" ออกจากคลังแล้ว', false); sepRender(); sendSavedVids()
      }
    })
    box.appendChild(row)
  }
}
function ttAdvance(i, n) { if (n <= 1) return 0; if (S.ttOrder === 'rand') { let j = i; while (j === i) j = Math.floor(Math.random() * n); return j } return (i + 1) % n }
// คลิปที่ TikTok ตอบว่าเล่นไม่ได้ (ลองโหลดใหม่ครบ 5 ครั้งแล้ว) — จำไว้ 30 นาที แล้วลองใหม่เอง
// เครื่องหมายก่อน 21 พ.ย. 00:29 มาจากวิธีฝังที่ผมทำพังเอง (ไม่ใช่คลิปเสีย) → ไม่นับ
const TT_ERR_FROM = 1795196426618, TT_ERR_KEEP = 30 * 60e3 // ล้มเป็นพักๆ → จำแค่ 30 นาที (ล้มที่นับต้องลองโหลดใหม่ครบ 5 ครั้งแล้ว)
const ttBad = (id) => { const e = ((S.ttMeta || {})[id] || {}).err || 0; return e > TT_ERR_FROM && Date.now() - e < TT_ERR_KEEP }
function ttWanted() {
  if (inter.preferFile) return false // ผู้ใช้สั่งเล่นไฟล์จากคลัง
  if (folder.files.length && !inter.preferLink) return false // มีไฟล์ในโฟลเดอร์เพลงคั่น = ใช้ไฟล์ (ขึ้นทันที ไม่พึ่งเน็ต/TikTok)
  if (S.ttOn === false || !Array.isArray(S.ttLinks) || !S.ttLinks.length) return false
  if (vstate && ttClosedVid === vstate.vid) return false // ผู้ใช้กด × ในเพลงนี้แล้ว
  // RAM น้อยมาก = กันแลค ใช้เพลงคั่นในตัว (เดิม 600 MB: เครื่องนี้ว่าง 300–500 ตลอด → TikTok ไม่เคยได้เล่น · เจ้าของ 20 พ.ย. "เพลงคั่นไม่เล่น")
  // กดปุ่มเอง = เปิด TikTok เสมอ (เจ้าของต้องการเสียงจากลิงก์)
  if (!inter.manual && ram.ok && ram.free < (ttShown ? 80 : 120)) { if (!ttShown && performance.now() - (ttRamNote || 0) > 30000) { ttRamNote = performance.now(); notice('🎬 RAM ว่างเหลือ ' + ram.free + ' MB — ใช้เพลงคั่นในตัวแทน TikTok ไปก่อน (กันแลค)', false) } return false }
  return true
}
function ttShow() {
  if (ttShown) return
  if (!Array.isArray(S.ttLinks) || !S.ttLinks.length) { notice('🎬 ยังไม่มีเพลงคั่น TikTok — วางลิงก์ที่ ⚙ ตั้งค่า → เพลงคั่น', true); return }
  const ids = S.ttLinks
  let i = (S.ttIdx || 0) % ids.length
  const ytOff = (x) => S.ytInter !== true && !inter.preferLink && /^yt:/.test(x) // ลิงก์ YouTube ปิดไว้ (เจ้าของ 22 พ.ย.: เปิด YouTube พร้อมกันกินเครื่อง)
  for (let k = 0; k < ids.length && (ttBad(ids[i]) || ytOff(ids[i])); k++) i = (i + 1) % ids.length
  if (ytOff(ids[i])) { notice('🎵 ยังไม่มีลิงก์ TikTok ในรายการ — ลิงก์ YouTube ปิดไว้ (กินเครื่อง) · เปิดได้ในแท็บ 🎵 เพลงคั่น', true); return } // ข้ามคลิปที่ TikTok ไม่ให้เล่น (ถ้าเสียหมดก็ลองอันเดิม)
  S.ttIdx = ttAdvance(i, ids.length); save(); ttRender() // ครั้งหน้าคลิปถัดไป
  ttShown = ids[i]; ttShownAt = performance.now()
  ttPopOpen(ids[i]) // ▶ YouTube/TikTok เล่นในหน้าต่างเล็ก (หน้าเว็บปกติ)
  setTimeout(interQuickPaint, 0)
  const meta = (S.ttMeta || {})[ids[i]] || {}
  // หน้าต่างคอร์ดเปิดอยู่ (ครึ่งจอขวา/1 ใน 3) บังกลางจอ → วางวงไว้กลางส่วนที่มองเห็น
  const lay = (S.cw && S.cw.layout) || 'half', cwOpen = chordWeb.winId != null
  const cxOf = (open) => !open ? 50 : lay === 'half' ? 20 : lay === 'third' ? 42 : 50
  const cx = cxOf(cwOpen)
  // แผงเพิ่งโหลดใหม่ = ลืมหน้าต่างคอร์ด → ถามเบราว์เซอร์ว่ามีหน้าต่างเล็ก (popup) เปิดค้างไหม แล้วขยับวงตาม
  // ตำแหน่งจริงของหน้าต่างคอร์ด (ผู้ใช้ลากได้) → หน้าเว็บคำนวณกลางส่วนที่มองเห็นเอง
  chrome.windows.getAll({ windowTypes: ['popup'], populate: true }).then((ws) => { const w = ws.find((x) => x.state !== 'minimized' && x.id !== ttPop.win && !(x.tabs || []).some((t) => /tiktok\.com|stem_inter=1/.test(t.url || t.pendingUrl || ''))); if (w && ttShown === ids[i]) { const m2 = (S.ttMeta || {})[ids[i]] || {}; toParent({ type: 'ttshow', cx, cwLeft: w.left, id: ids[i], title: m2.title || 'เพลงคั่น TikTok', author: m2.author || '' }) } }).catch(() => {})
  toParent({ type: 'ttshow', cx, id: ids[i], title: meta.title || 'เพลงคั่น TikTok', author: meta.author || '', next: ids.length > 1 ? '#' + (S.ttIdx + 1) + ' ' + ttTitle(ids[S.ttIdx]) : '' })
}
/** ชื่อคลิป/ช่องจาก TikTok (oEmbed ทางการ) → เก็บไว้โชว์บนการ์ด */
async function ttMetaFetch(id) {
  try {
    if (/^yt:/.test(id)) { // ▶ YouTube: ชื่อเพลง/ช่องจาก oEmbed ทางการ
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id.slice(3)), { signal: AbortSignal.timeout(6000) })
      if (!r.ok) return
      const j = await r.json(), old = (S.ttMeta || {})[id] || {}
      const title = old.title && old.title !== 'เพลงคั่น TikTok' ? old.title : String(j.title || '').slice(0, 70)
      S.ttMeta = Object.assign({}, S.ttMeta || {}, { [id]: Object.assign({}, old, { title: title || 'เพลงคั่น YouTube', author: String(j.author_name || '').slice(0, 30) }) }); save(); ttRender()
      if (ttShown === id) toParent({ type: 'ttshow', id, title: S.ttMeta[id].title, author: S.ttMeta[id].author })
      return
    }
    const r = await fetch('https://www.tiktok.com/oembed?url=' + encodeURIComponent('https://www.tiktok.com/video/' + id), { signal: AbortSignal.timeout(6000) })
    if (!r.ok) return
    const j = await r.json()
    const title = String(j.title || '').replace(/#\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 70)
    S.ttMeta = Object.assign({}, S.ttMeta || {}, { [id]: { title: title || 'เพลงคั่น TikTok', author: String(j.author_name || '').slice(0, 30) } }); save()
    if (ttShown === id) toParent({ type: 'ttshow', id, title: S.ttMeta[id].title, author: S.ttMeta[id].author })
  } catch { /* ไม่มีเน็ต/ถูกบล็อก = ใช้ชื่อเดิม */ }
}
/** ปุ่มลัดเพลงคั่น: ข้อความตามสถานะ */
function interQuickPaint() {
  const on = !!(inter.node || ttShown), b = $('interQuick'), i = $('interQuickInfo'); if (!b) return
  b.textContent = on ? '⏹ ปิดเพลงคั่น' : '🎵 เปิดเพลงคั่น'
  const ids = S.ttLinks || []
  i.textContent = ttShown ? 'กำลังเล่น: ' + ttTitle(ttShown) : inter.node && inter.fromFolder ? 'กำลังเล่น: ' + String(inter.name || '').replace(/\.[a-z0-9]+$/i, '') : !inter.node && folderNext() ? 'ถัดไป: 📂 ' + folderNext().name.replace(/\.[a-z0-9]+$/i, '') : inter.node && inter.preferFile ? 'กำลังเล่น: ' + String(inter.name || '').replace(/\.[a-z0-9]+$/i, '') : ids.length && S.ttOn !== false ? 'ถัดไป: #' + (((S.ttIdx || 0) % ids.length) + 1) + ' ' + ttTitle(ids[(S.ttIdx || 0) % ids.length]) : 'เพลงคั่นในตัว'
}
let ttShownAt = 0, ttMuteNote = '', ttErrFor = ''
/** เรียกทุกจังหวะ: TikTok ไม่มีเสียงเกิน 6 วิ → เพลงคั่นในตัวแทน · TikTok มีเสียง → หยุดเพลงคั่นในตัว */
function ttAudioGuard(st) {
  if (!ttShown) { ttShownAt = 0; return }
  const now = performance.now()
  const tp0 = st && st.tt
  if (((tp0 && tp0.id === ttShown && /Error/.test(tp0.last || '')) || (ttPop.err && ttPop.forId === ttShown)) && ttErrFor !== ttShown) { // ข่าวของคลิปนี้เท่านั้น
    ttErrFor = ttShown
    const bad = ttShown, m = (S.ttMeta || {})[bad] || {}
    S.ttMeta = Object.assign({}, S.ttMeta || {}, { [bad]: Object.assign({}, m, { err: Date.now() }) }); save()
    const others = (S.ttLinks || []).filter((x) => x !== bad && !ttBad(x))
    if (/^yt:/.test(bad)) notice('🚫 "' + ttTitle(bad) + '" — YouTube เล่นไม่ได้' + (ttPop.err ? ' (' + ttPop.err + ')' : '') + (others.length ? ' · ข้ามไปเพลงถัดไป' : ' · ใช้เพลงคั่นในตัวแทน'), true)
    else notice('🚫 คลิป "' + ttTitle(bad) + '" — TikTok โหลดไม่ขึ้น (ลองโหลดใหม่ครบ 5 ครั้งแล้ว · ลองอีกทีใน 30 นาที) · ทางที่ชัวร์: บันทึกคลิปจากปุ่มของ TikTok แล้วลากไฟล์มาวางช่อง 🔗' + (others.length ? ' · ข้ามไปคลิปถัดไป' : ' · ใช้เพลงคั่นในตัวแทน'), true)
    if (others.length) { const man = inter.manual; S.ttIdx = (S.ttLinks || []).indexOf(others[0]); ttHide(); inter.manual = man; ttShow(); return }
    if (!inter.node && ctx && ctx.state === 'running') { if (inter.buf) startBuiltin(); else interLoad().then((ok) => { if (ok && ttShown) startBuiltin() }) }
    return
  }
  if (!ttShownAt) ttShownAt = now
  const tp = st && st.tt
  const audible = ttPop.ok || !!(tp && tp.id === ttShown && tp.live && tp.muted === false)
  if (audible) { if (inter.node) stopBuiltin(); return }
  // หน้าต่างเพลงคั่น (TikTok/YouTube) กำลังโหลด/เล่นโฆษณาที่ปิดเสียงอยู่ → ไม่เปิดเพลงคั่นในตัวทับ (เจ้าของ 21 พ.ย.: 'เปิด TikTok มีเสียงแปลกๆ มาด้วย' = ดนตรีในตัวดังซ้อน) · ล้มจริงค่อยใช้ในตัว (ตัวคุมด้านบน)
  if (ttPop.win != null && !ttPop.err) return
  if (now - ttShownAt > 12000 && !inter.node && ctx && ctx.state === 'running') {
    if (inter.buf) startBuiltin(); else interLoad().then((ok) => { if (ok && ttShown) startBuiltin() })
    if (ttMuteNote !== ttShown) { ttMuteNote = ttShown; notice('🔇 TikTok ยังไม่มีเสียง (เบราว์เซอร์บล็อก) — เล่นเพลงคั่นในตัวแทน · แตะปกบนการ์ดเพื่อเปิดเสียง TikTok', false) }
  }
}
function ttHide() { ttPopClose(); if (!ttShown) return; ttShown = null; toParent({ type: 'tthide' }); interQuickPaint() }
/** หน้าต่างเล็ก TikTok: เปิด · สั่งเปิดเสียง/เล่น · อ่านสถานะจริง */
const ttPop = { win: null, tab: null, ok: false, st: '', iv: 0, t: 0 }
async function ttPopOpen(id) {
  ttPopClose()
  return ytPopOpen(id) // ทั้ง YouTube และ TikTok ใช้หน้าต่างเล็กแบบเดียวกัน (ตัวเล่นแบบฝังใช้ไม่ได้บนเครื่องนี้)
  // หน้าคลิป TikTok แบบปกติ (ตัวเล่นแบบฝัง player/v1 ขึ้น 'Unable to load player' บนเครื่องนี้ — วัดจริง 21 พ.ย.)
  const au = ((S.ttMeta || {})[id] || {}).author || ''
  const url = 'https://www.tiktok.com/' + (/^@[\w.]+$/.test(au) ? au : '@tiktok') + '/video/' + String(id).replace(/\D/g, '')
  const sh = screen.availHeight || 768
  try {
    const w = await chrome.windows.create({ url, type: 'popup', width: 300, height: 540, left: 0, top: Math.max(0, sh - 560), focused: false })
    if (ttShown !== id) { chrome.windows.remove(w.id).catch(() => {}); return } // ปิดไปแล้วระหว่างเปิด
    ttPop.win = w.id; ttPop.tab = w.tabs && w.tabs[0] ? w.tabs[0].id : null; ttPop.st = 'เปิดหน้าต่าง'
  } catch (e) { ttPop.st = 'เปิดไม่ได้: ' + String((e && e.message) || e).slice(0, 40); return }
  ttPop.iv = setInterval(async () => {
    if (ttPop.tab == null) return
    try {
      const r = await chrome.scripting.executeScript({ target: { tabId: ttPop.tab }, func: () => {
        const v = document.querySelector('video')
        if (!v) return { has: false, err: (document.body && document.body.innerText || '').slice(0, 60) }
        try { if (v.muted) v.muted = false; v.volume = 1; if (v.paused) v.play().catch(() => {}) } catch { /* ไม่เป็นไร */ }
        return { has: true, paused: v.paused, muted: v.muted, t: Math.round(v.currentTime) }
      } })
      const res = r && r[0] && r[0].result
      if (!res) return
      if (!res.has) { ttPop.ok = false; ttPop.st = 'ยังไม่มีวิดีโอ' + (res.err ? ' (' + res.err + ')' : ''); return }
      ttPop.ok = !res.paused && !res.muted; ttPop.t = res.t
      ttPop.st = (res.paused ? 'หยุด' : 'เล่น') + (res.muted ? ' · ปิดเสียง' : ' · มีเสียง') + ' · ' + res.t + ' วิ'
    } catch (e) { ttPop.ok = false; ttPop.st = 'สั่งไม่ได้: ' + String((e && e.message) || e).slice(0, 40) }
  }, 2000)
}
/** ▶ หน้าต่าง YouTube เล็ก: เล่นเพลงคั่นจากลิงก์ YouTube (หน้า watch ปกติ) · สั่งเล่น/เปิดเสียง/วนเพลง · โฆษณาในหน้าต่าง = ปิดเสียง + กดข้าม */
async function ytPopOpen(id) {
  const isYt = /^yt:/.test(id), v = isYt ? id.slice(3).replace(/[^\w-]/g, '') : String(id).replace(/\D/g, '')
  const au = ((S.ttMeta || {})[id] || {}).author || ''
  const url = isYt ? 'https://www.youtube.com/watch?v=' + v + '&stem_inter=1' : 'https://www.tiktok.com/' + (/^@[\w.]+$/.test(au) ? au : '@tiktok') + '/video/' + v
  const ww = isYt ? 420 : 340, wh = isYt ? 300 : 600
  const sh = screen.availHeight || 768
  const dk = (S.cw && S.cw.layout === 'dock') ? dockRects() : null
  const box = dk ? dk.inter : { left: 0, top: Math.max(0, sh - wh - 20), width: ww, height: wh }
  if (ram.ok && ram.free > 0 && ram.free < 200) { // หน้าเว็บ YouTube/TikTok กิน ~300 MB → เครื่องค้าง/จอดับ
    notice('🎵 RAM ทั้งเครื่องเหลือ ' + ram.free + ' MB — ไม่เปิดหน้าต่างเพลงคั่น (กันจอค้าง/ดับ) · ใช้ไฟล์ในโฟลเดอร์/เพลงคั่นในตัวแทน · ปิดแท็บที่ไม่ใช้แล้วกด 🎵 ใหม่', true)
    if (!inter.node && ctx && ctx.state === 'running') { if (inter.buf) startBuiltin(); else interLoad().then((ok) => { if (ok && ttShown) startBuiltin() }) } // เพลงคั่นในตัว/ไฟล์แทนทันที (ไม่นับว่าลิงก์เสีย)
    return
  }
  ttPop.forId = id; ttPop.err = ''; ttPop.started = false
  // เบราว์เซอร์ไม่เริ่มเล่นวิดีโอในหน้าต่างที่ยังไม่เคยโผล่ให้เห็น (วัดจริง 11:00: หน้าต่างอยู่หลัง Edge ใหญ่ ค้าง 0 วิ)
  // → เปิดแบบโผล่ขึ้นหน้า · เริ่มเล่นแล้วคืนหน้าจอให้หน้าต่างหลัก (เสียงเพลงคั่นดังต่อ)
  try { ttPop.main = (await chrome.windows.getCurrent()).id } catch { ttPop.main = null }
  try {
    const w = await chrome.windows.create(Object.assign({ url, type: 'popup', focused: true }, box))
    if (ttShown !== id) { chrome.windows.remove(w.id).catch(() => {}); return }
    ttPop.win = w.id; ttPop.tab = w.tabs && w.tabs[0] ? w.tabs[0].id : null; ttPop.st = 'เปิดหน้าต่าง ' + (isYt ? 'YouTube' : 'TikTok')
  } catch (e) { ttPop.st = 'เปิดไม่ได้: ' + String((e && e.message) || e).slice(0, 40); return }
  const t0 = performance.now()
  ttPop.iv = setInterval(async () => {
    if (ttPop.tab == null) return
    try {
      const r = await chrome.scripting.executeScript({ target: { tabId: ttPop.tab }, func: () => {
        // โฆษณา: ดูทุกตัวเล่นในหน้า + ป้าย 'ได้รับการสนับสนุน' (วัดจริง 11:04: หน้าต่างเล็กเล่นโฆษณาแต่ #movie_player ไม่มี ad-showing → ไม่ได้ปิดเสียง)
        const ps = [...document.querySelectorAll('.html5-video-player')], p = ps.find((x) => x.id === 'movie_player') || ps[0]
        // TikTok: วิดีโอที่ใหญ่ที่สุดบนหน้า = คลิปหลัก (ไม่ใช่คลิปแนะนำ)
        const v = (p && p.querySelector('video')) || [...document.querySelectorAll('video')].sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight))[0]
        const errEl = document.querySelector('.ytp-error')
        if (errEl && errEl.offsetParent !== null) return { err: (errEl.innerText || 'เล่นไม่ได้').replace(/\s+/g, ' ').slice(0, 80) }
        if (!v) return { has: false }
        const vis = (el) => !!el && el.offsetParent !== null
        const ad = ps.some((x) => x.classList.contains('ad-showing') || x.classList.contains('ad-interrupting')) || [...document.querySelectorAll('.ytp-ad-badge, .ytp-ad-simple-ad-badge, .ytp-ad-player-overlay, .ytp-ad-player-overlay-layout, .ytp-ad-preview-container, .ytp-ad-text, .ytp-ad-duration-remaining')].some(vis)
        try {
          if (ad) { v.muted = true; const b = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern'); if (b && b.offsetParent !== null) b.click() }
          else { v.loop = true; if (v.muted) v.muted = false; if (v.volume < 1) v.volume = 1; if (v.paused) v.play().catch(() => {}) }
        } catch { /* ไม่เป็นไร */ }
        return { has: true, ad, paused: v.paused, muted: v.muted, t: Math.round(v.currentTime), title: (document.title || '').replace(/ - YouTube$/, '').slice(0, 60) }
      } })
      const res = r && r[0] && r[0].result
      if (!res) return
      if (res.err) { ttPop.ok = false; ttPop.err = res.err; ttPop.st = '🚫 ' + res.err; return }
      if (!res.has) { ttPop.ok = false; ttPop.st = 'กำลังโหลดหน้า'; if (performance.now() - t0 > 30000) ttPop.err = 'โหลดไม่ขึ้น 30 วิ'; return }
      ttPop.ok = !res.ad && !res.paused && !res.muted; ttPop.t = res.t
      if (ttPop.ok && res.t > 0 && !ttPop.started) { ttPop.started = true; } // เล่นแล้ว: คงหน้าต่างเพลงคั่นไว้หน้าสุด (เจ้าของอยากเห็นเรียงข้างแผงตลอด · TikTok หยุดเองถ้าไม่อยู่หน้าสุด · เพลงหลักหยุดอยู่แล้ว) // เล่นแล้ว → คืนหน้าจอหน้าต่างหลัก
      if (!ttPop.started && !res.ad && res.t === 0 && performance.now() - t0 > 7000 && performance.now() - (ttPop.pokeAt || 0) > 7000) { ttPop.pokeAt = performance.now(); chrome.windows.update(ttPop.win, { focused: true }).catch(() => {}) } // ยังไม่เริ่ม → ดึงหน้าต่างเพลงคั่นขึ้นมาอีกครั้ง
      ttPop.st = res.ad ? 'โฆษณาในหน้าต่างเพลงคั่น (ปิดเสียง)' : (res.paused ? 'หยุด' : 'เล่น') + (res.muted ? ' · ปิดเสียง' : ' · มีเสียง') + ' · ' + res.t + ' วิ'
    } catch (e) { ttPop.ok = false; ttPop.st = 'สั่งไม่ได้: ' + String((e && e.message) || e).slice(0, 40) }
  }, 1500)
}
// ผู้ใช้กด X ปิดหน้าต่างเพลงคั่นเอง = ปิดเพลงคั่น + เพลงหลักเล่นต่อ (เหมือนกด ⏹)
/** 🔇 หน้าคอร์ดขึ้นหน้าขอดูโฆษณา (Offerwall ของ Google: ดูโฆษณาสั้นๆ = ใช้ทั้งเว็บ 12 ชม.) → ปิดเสียงหน้าต่างคอร์ดให้ (เว็บขอให้ลดเสียงเอง)
 *  ไม่กดแทน/ไม่ข้ามโฆษณา: การกดหรือข้ามแทนคน = ปลอมการดูโฆษณา Google จับได้ว่าเป็นบอท เว็บบล็อกเจ้าของได้ (เจ้าของ 21 พ.ย. ขอ แต่ไม่ทำ) */
const cwGate = { mutedAt: 0, noted: 0 }
setInterval(async () => {
  if (chordWeb.tabId == null) return
  try {
    const r = await chrome.scripting.executeScript({ target: { tabId: chordWeb.tabId }, func: () => /ดูโฆษณาสั้นๆ|ดูเนื้อหาเพิ่มเติม|Watch a short ad|View more content/i.test((document.body && document.body.innerText) || '') })
    const gate = !!(r && r[0] && r[0].result)
    if (gate) {
      if (!cwGate.mutedAt) chrome.tabs.update(chordWeb.tabId, { muted: true }).catch(() => {})
      cwGate.mutedAt = Date.now()
      if (Date.now() - cwGate.noted > 120000) { cwGate.noted = Date.now(); notice('🎸 หน้าคอร์ดขอให้ดูโฆษณาสั้นๆ 1 ครั้ง (ใช้ได้ทั้งเว็บ 12 ชม.) — กด ▶ ในหน้าต่างคอร์ดเองครั้งเดียว · ระบบปิดเสียงหน้าต่างคอร์ดให้แล้ว เพลงของคุณไม่โดนกวน · แผ่นคอร์ดในระบบยังอ่านได้ตามปกติ', false) }
    } else if (cwGate.mutedAt && Date.now() - cwGate.mutedAt > 60000) { cwGate.mutedAt = 0; chrome.tabs.update(chordWeb.tabId, { muted: false }).catch(() => {}) } // หน้านั้นหายไป 1 นาที (ดูจบแล้ว) → คืนเสียง
  } catch { /* หน้ายังโหลด/ปิดไปแล้ว */ }
}, 3000)
/** 🔒 ล็อกตำแหน่ง: หน้าต่างคอร์ด/เพลงคั่นถูกลาก-ขยาย → กลับที่เดิม (ไม่แย่งโฟกัส) */
setInterval(async () => {
  if (S.winLock === false) return
  const fix = async (id, want) => {
    if (id == null || !want) return
    try {
      const w = await chrome.windows.get(id)
      if (w.state !== 'normal' || Math.abs(w.left - want.left) > 6 || Math.abs(w.top - want.top) > 6 || Math.abs(w.width - want.width) > 6 || Math.abs(w.height - want.height) > 6) await chrome.windows.update(id, Object.assign({ state: 'normal' }, want))
    } catch { /* ปิดไปแล้ว */ }
  }
  const lay = (S.cw && S.cw.layout) || 'half'
  if (chordWeb.winId != null && !['keep', 'full'].includes(lay)) { const c = cwRect(); await fix(chordWeb.winId, { left: c.L, top: c.T, width: c.W, height: c.H }) }
  const dk = lay === 'dock' ? dockRects() : null
  if (ttPop.win != null && dk) await fix(ttPop.win, dk.inter)
}, 2500)
try { chrome.windows.onRemoved.addListener((wid) => { if (wid !== ttPop.win) return; ttPop.win = ttPop.tab = null; inter.manual = false; stopInterlude(); if (inter.manualPaused) { inter.manualPaused = false; toParent({ type: 'resume' }) } interQuickPaint() }) } catch { /* ไม่มีสิทธิ์ */ }
function ttPopClose() { ttPop.err = ''; ttPop.forId = ''; ttPop.st = ''; clearInterval(ttPop.iv); ttPop.iv = 0; if (ttPop.win != null) chrome.windows.remove(ttPop.win).catch(() => {}); ttPop.win = ttPop.tab = null; ttPop.ok = false }

function startInterlude() {
  if (ttWanted()) { ttShow(); return } // คลิป TikTok (ตัวคุมเสียงด้านล่างเติมเพลงคั่นในตัวให้ ถ้า TikTok ไม่มีเสียง)
  if (ttShown) ttHide() // RAM ลดลงระหว่างเล่น → ปิดคลิป กลับเพลงคั่นในตัว
  startBuiltin()
}
/** เพลงคั่นในตัว/ไฟล์ของผู้ใช้ (เล่นผ่านเสียงของแผง) */
function startBuiltin() {
  if (inter.node || !inter.buf || !ctx) return
  const src = ctx.createBufferSource()
  src.buffer = inter.buf
  src.loop = true
  const g = ctx.createGain()
  g.gain.value = 0
  let node = src
  if (S.interFilter && !inter.builtin && !inter.raw) {
    const split = ctx.createChannelSplitter(2), inv = ctx.createGain(), side = ctx.createGain(), merge = ctx.createChannelMerger(2), hp = ctx.createBiquadFilter()
    inv.gain.value = -1; side.gain.value = 0.8
    hp.type = 'highpass'; hp.frequency.value = 160 // ตัดเบส
    src.connect(split); split.connect(side, 0); split.connect(inv, 1); inv.connect(side)
    side.connect(hp); hp.connect(merge, 0, 0); hp.connect(merge, 0, 1)
    node = merge
  }
  node.connect(g)
  g.connect(ctx.destination)
  g.gain.setTargetAtTime(volNow() / 100, ctx.currentTime, 0.15)
  src.start()
  inter.node = src
  inter.gain = g
}
function stopInterlude(now) {
  ttHide()
  inter.manual = false
  inter.preferFile = false
  inter.preferLink = false
  if (inter.fromFolder && inter.node) { S.folderIdx = ((S.folderIdx || 0) + 1) % Math.max(1, folder.files.length); save(); inter.buf = null; inter.fromFolder = false } // ครั้งหน้าไฟล์ถัดไป
  stopBuiltin(now)
}
function stopBuiltin(now) {
  if (!inter.node) return
  const src = inter.node, g = inter.gain
  inter.node = inter.gain = null
  g.gain.setTargetAtTime(0, ctx.currentTime, now ? 0.01 : 0.25)
  setTimeout(() => { try { src.stop() } catch { /* หยุดแล้ว */ } g.disconnect() }, now ? 50 : 1200)
}
/** เรียกจากวงหลัก: คืน true = กำลังเล่นเพลงคั่น (ข้ามส่วนอื่น) */
function interTick(st) {
  if (st && st.ad) return false
  if (noMuteStart() && !inter.manual) { // ⚡ = เพลงของผู้ใช้มีเสียงตลอด ไม่ตัดไปเพลงคั่นเอง
    if (inter.want) interOff()
    if ((inter.node || ttShown) && !adPlaying) stopInterlude()
    return false
  }
  if (!inter.want || S.light || !enabled || !st || !st.has) { if ((inter.node || ttShown) && !adPlaying && !inter.manual) stopInterlude(); return false }
  if (!inter.name) { inter.want = false; return false } // ยังไม่ได้เลือกไฟล์
  // ผู้ใช้กดเล่นวิดีโอเองระหว่างเพลงคั่น → เลิกเพลงคั่น
  // (ต้องเห็นวิดีโอหยุดจริงก่อน — ข้อความหยุดเพิ่งส่งไป สถานะรอบถัดไปยังเป็น 'เล่น' อยู่ ไม่ใช่ผู้ใช้กดเล่น)
  if (inter.pausedByUs && st.paused) inter.sawPaused = true
  if (inter.pausedByUs && inter.sawPaused && !st.paused && !st.pausedByUs) { inter.want = false; inter.pausedByUs = inter.sawPaused = false; stopInterlude(); return false }
  const ready = engine.ready && engine.aheadSec() >= Math.min(4, Math.max(0.5, (st.dur || 1e9) - mediaNow() - 0.5))
  if (ready) {
    inter.want = false
    if (inter.manual && (ttShown || inter.node)) {
      // ผู้ใช้เปิดเพลงคั่นเอง (เช่นวางลิงก์ TikTok ระหว่างรอ) → เล่นต่อจนกดปิด · เพลงหลักพร้อมแล้วแต่รอไว้ กดปิดเพลงคั่น = เล่นต่อ
      // (เดิมแยกเสร็จแล้วปิดเพลงคั่นที่ผู้ใช้เปิดเองทิ้งหลังเล่น ~20 วิ — วัดจริง 21 พ.ย. 00:34)
      inter.pausedByUs = inter.sawPaused = false
      inter.manualPaused = true
      if (!st.paused) toParent({ type: 'pause' })
      setMuted(true)
      if (player) player.tick(null)
      playState = 'interlude'
      return true
    }
    stopInterlude()
    if (inter.pausedByUs) { inter.pausedByUs = inter.sawPaused = false; toParent({ type: 'resume' }) }
    return false
  }
  if (S.interPause && !st.paused && !inter.pausedByUs) { toParent({ type: 'pause' }); inter.pausedByUs = true; inter.sawPaused = false }
  setMuted(true)
  if (player) player.tick(null)
  if (!inter.buf) interLoad().then((ok) => { if (ok && inter.want) startInterlude() })
  else startInterlude()
  playState = 'interlude'
  return true
}

/** เลิกเพลงคั่น: ถ้าเพลงคั่นเป็นคนหยุดวิดีโอไว้ ต้องสั่งเล่นต่อด้วย (เดิมตั้ง want = false เฉยๆ วิดีโอค้างหยุดตลอด) */
function interOff() {
  inter.want = false
  if (inter.pausedByUs) { inter.pausedByUs = inter.sawPaused = false; toParent({ type: 'resume' }) }
}
// ---------- โฆษณา: เพลงคั่นแทนเสียงโฆษณา ----------
let adPlaying = false
function adInterlude(on) {
  if (on) {
    // โฆษณาเร่ง 16 เท่า จบในไม่กี่วิ → ใช้ไฟล์เพลงคั่น/เพลงในตัว (ขึ้นทันที) ไม่โหลดตัวเล่น TikTok
    // (วัดจริง 21 พ.ย. 10:28: โหลด TikTok ระหว่างโฆษณา ภาพตกเหลือ 11 FPS · ตัวเล่น TikTok ใน Edge ก็ล้มอยู่แล้ว)
    if (adPlaying) return
    if (!inter.name || !ctx) return
    adPlaying = true
    if (inter.buf) startBuiltin()
    else interLoad().then((ok) => { if (ok && adPlaying) startBuiltin() })
  } else if (adPlaying) {
    adPlaying = false
    stopInterlude()
  }
}

// ---------- ป้ายกลางวิดีโอ (แมว): บอกว่าระบบกำลังทำอะไร ----------
let busySince = 0
let overlaySig = ''
let overlayAt = 0
function overlayTick(st) {
  let o = { show: false }
  const title = (st && st.title) || ''
  if (enabled && st && st.ad) {
    o = { show: true, kind: 'ad', title: '📺 กำลังโฆษณา', line: inter.name && !S.light ? 'ปิดเสียงโฆษณาแล้ว · เปิดเพลงคั่นของเราแทน' : 'ปิดเสียงโฆษณาแล้ว · รอโฆษณาจบ', detail: title }
  } else if (enabled && !S.light && prep && !prep.soft && prep.sepDone) {
    const done = aiLyr.rec ? Math.min(99, Math.round((nextGap(aiLyr.rec, prep.startPos || 0) / Math.max(1, st.dur)) * 100)) : 0
    o = { show: true, cover: true, icon: S.icon, kind: 'busy', title: '🎵 ' + title, line: 'แยกเสียงครบแล้ว · 🐱 น้องแมวกำลังฟังเนื้อเพลง ให้เนื้อร้องขึ้นก่อนร้อง', detail: 'ฟังเนื้อเพลงแล้ว ' + done + '% ของเพลง' + (aiLyr.busy ? ' (ช่วงนี้ ' + aiLyr.pct + '%)' : '') + ' · ไม่อยากรอ กด "เล่นเลยไม่รอ" ในแผง หรือเอาติ๊ก "ให้ AI ฟังเนื้อเพลงก่อนเล่น" ออก' }
  } else if (enabled && !S.light && prep && !prep.soft) {
    const pct = $('prepPct').textContent
    o = { show: true, cover: true, icon: S.icon, kind: 'busy', title: '🎵 ' + title, line: 'ระบบกำลังประมวลผล รอสักครู่ จะเตรียมให้เร็วที่สุด', detail: (smoothFirst() ? '🧊 แยกครบทั้งเพลงก่อนเล่น (เล่นแล้วลื่น ไม่วูบ) ' : engine.kind === 'stems' ? '⚡ เริ่มเร็ว: แยกพอให้ที่เหลือทันระหว่างเล่น (ภาพอาจวูบบ้าง) ' : 'แยกให้ได้ 30% ของเพลงก่อนเล่น ') + pct + ' · ' + $('prepEta').textContent + (adPlaying ? ' · เพลงคั่นกำลังเล่น' : '') + ' · ไม่อยากรอ กด "เล่นเลยไม่รอ" ในแผง' }
  } else if (enabled && !S.light && busySince && performance.now() - busySince < 45000 && playState !== 'playing' && st && st.paused && !prep) {
    const L = engine.load
    const step = !engine.ready ? (L.phase === 'compile' ? 'อุ่นการ์ดจอ (เตรียม AI)…' : 'โหลด AI…') : 'แยกเสียงล่วงหน้า ' + Math.floor(engine.aheadSec()) + ' วิ (เริ่มเล่นเมื่อได้ 3 วิ)'
    o = { show: true, kind: 'busy', title: '🎵 ' + title, line: 'ระบบกำลังประมวลผล รอสักครู่ จะเตรียมให้เร็วที่สุด', detail: step + (playState === 'interlude' ? ' · เพลงคั่นกำลังเล่น' : playState === 'lightfill' ? ' · ฟังดนตรีคั่นไปก่อน' : '') }
  } else if (playState === 'playing') busySince = 0
  const sig = JSON.stringify(o)
  // ส่งซ้ำทุก 2 วิ (ป้ายบนหน้า YouTube หายเองถ้าไม่ได้ข่าวเกิน 5 วิ)
  if (sig === overlaySig && performance.now() - overlayAt < 2000) return
  overlaySig = sig
  overlayAt = performance.now()
  toParent(Object.assign({ type: 'overlay' }, o))
}

let lightSent = ''
let lightStatus = null
let lightAskAt = 0
let noGpuShown = false
let pageVer = 0 // รุ่นสคริปต์ในหน้า YouTube (0 = ยังไม่ตอบ = ตัวเก่า)
/** ต้องใช้สายโหมดเบาในหน้าไหม: โหมดเบาล้วน หรือโหมดผสม (AI + โหมดเบาคั่นตอน AI ไม่ทัน) */
/** ⚡ เล่นเลย มีเสียงตลอด (ไม่หยุด/ไม่ปิดเสียง/ไม่ตัดไปเพลงคั่นเอง) */
const noMuteStart = () => false
let lv1Since = 0
let smoothWaited = null // เพลงที่ 🧊 รอไปแล้ว 1 รอบ → ช่วงที่ AI ไม่ทัน ห้ามหยุดวิดีโอรอซ้ำ (ใช้เสียงต้นฉบับแทน)
const lateLight = () => false
const lateWait = () => true
const lightWanted = () => false
function sendLight(force) {
  // ระดับเสียงร้องของโหมดเบา: คาราโอเกะใช้แถบเสียงร้อง · 6 แทรคใช้ระดับแทรคเสียงร้อง
  const vocals = S.mode === 'karaoke' ? S.karaoke.vocals : Math.round(stemGains()[STEMS.indexOf('vocals')] * 100)
  const cfg = lightWanted()
    ? { on: true, vocals, music: S.mode === 'karaoke' ? S.karaoke.music : 100, key: S.key + S.cents / 100, eq: S.eq.db, volume: S.volume,
        bass: !!S.light || noMuteStart() } // แบบเบาล้วน = มีเบส · ดนตรีคั่นตอนโหลด AI (โหมดผสม) = ตัดเสียงร้องและเบส เหลือแต่ดนตรี
    : { on: false }
  const sig = JSON.stringify(cfg)
  if (!force && sig === lightSent) return
  lightSent = sig
  if (cfg.on) lightAskAt = performance.now()
  toParent({ type: 'ping' })
  toParent({ type: 'light', cfg })
}

/** แยกล่วงหน้าได้ไกลแค่ไหน (วินาที) — ไกล = AI ทำงานต่อเนื่องเก็บไว้มาก ช่วงเครื่องหน่วงยังมีเสียงจาก AI ให้เล่น
 *  (RAM ใช้เพิ่มน้อยมาก: คาราโอเกะ 90 วิ ≈ 32 MB · ที่แยกแล้วบันทึกลงดิสก์ด้วย) */
const aheadFor = () => (engine.kind === 'karaoke' ? 90 : 45)

function startPrep() {
  // ✨ เริ่มแยกเพลงใหม่ทุกครั้ง = เอฟเฟกต์อินโทรก่อน (ระหว่างนั้นแยกเสียงไปพร้อมกันใต้แมว ไม่เสียเวลา) · กันซ้ำภายใน 8 วิ
  if (enabled && performance.now() - introAt > 8000) { introAt = performance.now(); playIntro() }
  if (prep && prep.holding) toParent({ type: 'holdplay', on: false }) // เปลี่ยนเพลงระหว่างรอ: คืนความเร็วปกติ
  if (!S.prepWait || noMuteStart()) { prep = null; engine.aheadHigh = aheadFor(); return } // เล่นเลยไม่รอ (⚡ = เล่นเลยเสมอ)
  prep = { startedAt: performance.now(), target: PREP_TARGET, lastIn: 0, lastInAt: performance.now(), wePaused: false, pauseAt: 0 }
  engine.aheadHigh = 1e6 // ระหว่างวิดีโอหยุดรอ แยกต่อเนื่องเต็มที่จนได้ 30% ของเพลง
  engine.holdUntil = Math.min(engine.holdUntil || 0, performance.now() + 300) // ไม่ต้องรอ 1.5 วิหลังเปลี่ยนเพลง
  engine.prepKeep = true
  userOverride = false
}

/** เลิกหยุดรอ แต่ยังแยกต่อเต็มที่ระหว่างเล่นจนได้ 30% ของเพลง (การ์ดจอไม่พัก ไม่ทิ้งก้อนที่ยังไม่บันทึก) */
function prepSoft() {
  if (!prep || prep.soft) return
  if (smoothFirst() && vstate && vstate.vid) smoothWaited = vstate.vid
  holdRelease()
  const weP = prep.wePaused
  prep.soft = true
  prep.wePaused = false
  adInterlude(false)
  interOff()
  if (weP && waitPause) { waitPause = false; toParent({ type: 'resume' }) }
}

/** เลิกเล่นข้างใต้แมว: ความเร็วปกติ + กลับไปจุดเริ่มเพลง แล้วเล่นจริง */
let pinPos = 0
let pinUntil = 0
let rateFixFor = null // คลิปที่คืนความเร็วให้แล้ว
let heldRate = false // เราเป็นคนเร่งวิดีโอ (รอใต้แมว) → ต้องคืนความเร็วปกติเองเสมอ
function holdRelease() {
  if (heldRate && !(prep && prep.holding)) { heldRate = false; toParent({ type: 'holdplay', on: false }) } // จบรอทางอื่น/เปลี่ยนเพลงกลางทาง: วิดีโอค้าง 2 เท่า (วัดจริง 15 พ.ย.)
  if (!prep || !prep.holding) return
  heldRate = false
  prep.holding = false
  toParent({ type: 'holdplay', on: false })
  if (prep.startPos != null) {
    toParent({ type: 'seek', t: prep.startPos, play: true })
    pinPos = prep.startPos
    pinUntil = performance.now() + 1500
  }
}

function endPrep(resume) {
  if (smoothFirst() && vstate && vstate.vid) smoothWaited = vstate.vid
  holdRelease()
  const weP = prep && prep.wePaused
  const was = !!prep
  prep = null
  engine.prepKeep = false
  engine.aheadHigh = aheadFor() // เครื่องเบา: แยกล่วงหน้าแค่พอ แล้วพักการ์ดจอ
  if (was) { adInterlude(false); interOff() } // เลิกเพลงคั่นที่เล่นระหว่างรอ
  // เราเป็นคนหยุดวิดีโอไว้ (รอ AI โหลด/YouTube ส่งเสียง) → กดเล่นต่อให้เอง (เดิมเล่นต่อเฉพาะกรณี wePaused · วัดจริง: วิดีโอค้างหยุด)
  if (resume && (weP || waitPause)) { waitPause = false; toParent({ type: 'resume' }) }
}

/** เป้าที่ต้องแยกก่อนเล่น = 30% ของเพลง (นับจากตำแหน่งที่เล่น ไม่เกินท้ายเพลง)
 *  6 แทรคที่ไม่ได้เปิดบันทึกลงดิสก์: RAM เก็บได้ราว 60 วิ → เป้าไม่เกิน 55 วิ */
const fmtSec = (x) => { x = Math.max(0, Math.floor(x)); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0') }
/** 6 แทรค = แยกครบทั้งเพลงก่อนเล่น (ไม่เกิน 6 นาที) — วัดจากเครื่องจริง 14 พ.ย.: AI ทำงานระหว่างเล่นทำ FPS เหลือ ~20
 *  (การ์ดจอตัวเดียววาดวิดีโอด้วย) · แยกครบก่อน = ตอนเล่นไม่มี AI แย่ง FPS 100 · คาราโอเกะเบากว่า ใช้ 30% เหมือนเดิม */
const smoothFirst = () => engine.kind === 'stems' && S.startMode === 'smooth'
/** ⚡ เริ่มเร็ว (6 แทรค): เสียงสำรองกี่วินาทีถึงเริ่มเล่นได้โดยไม่ขาด
 *  AI แยกได้ s เท่าของเวลาจริง (ระหว่างเล่นช้าลงราว 25% เพราะแบ่งการ์ดจอกับวิดีโอ) · s > 1 = แยกนำหน้าไปได้เองตลอดเพลง → สำรองแค่ 25 วิพอ
 *  เครื่องช้า (s ≤ 1.1) → ต้องสำรองส่วนที่แยกไม่ทัน: เหลือ × (1 − 1/s) + 20 วิ */
function fastGoal(remain) {
  const s = Math.max(0.3, (engine.speed() || 1.8) * 0.75)
  const need = s > 1.1 ? 25 : remain * (1 - 1 / s) + 20
  return Math.min(remain, Math.max(15, need))
}
/** ลื่นสุด: แยกล่วงหน้าเท่าไรถึงเริ่มเล่นได้ แล้วส่วนที่เหลือแยกทันระหว่างเล่น (ใช้การ์ดจอครึ่งเดียว ภาพไม่กระตุก) */
function smoothGoal(remain) {
  const sp = engine.speed() > 0.3 ? engine.speed() : 1.6
  const r = sp * 0.5
  const need = r >= 1 ? 45 : remain * (1 - r) + 45
  return Math.min(remain, 360, Math.max(45, need))
}
function prepGoal(st, t) {
  const dur = st.dur > 0 ? st.dur : 0
  // 🧊 ลื่นสุด = แยกครบทั้งเพลงก่อนเล่น (ระหว่างเล่นไม่มีงานแยกแย่งการ์ดจอ) · วัดจริง 20 พ.ย.: เริ่มก่อนแยกครบ (smoothGoal) แล้วแยกระหว่างเล่น = ภาพค้าง 2–3 วิ ~4 ครั้ง/5 นาที
  // ⚡ เล่นไปพร้อมโหลด = เริ่มเร็ว (smoothGoal: แยกพอให้ส่วนที่เหลือทันระหว่างเล่น)
  // 🧊 ฉลาดขึ้น (เจ้าของ 23 พ.ย. 'เพลงนี้เคยแยกแล้ว ทำไมให้แยกใหม่'): ไม่ต้องรอครบทั้งเพลง — รอแค่พอให้ส่วนที่เหลือแยกทันก่อนเล่นไปถึง
  // ต้องนำหน้า A ≥ (ที่เหลือ)/(ความเร็วแยก+1) × 1.5 · เพลงที่เคยแยกไว้ครึ่งเพลงจึงเล่นได้ทันที แยกต่อระหว่างเล่น
  const sp = Math.max(1, Math.min(4, engine.speed ? engine.speed() || 1.5 : 1.5))
  let g = dur ? (smoothFirst() ? Math.min(dur - t, 360, Math.max(30, ((dur - t) / (sp + 1)) * 1.5)) : engine.kind === 'stems' ? smoothGoal(Math.max(1, dur - t)) : Math.min(dur * PREP_SHARE, 600)) : PREP_TARGET
  if (engine.kind !== 'karaoke' && !S.useCache) g = Math.min(g, 55)
  return Math.max(3, Math.min(g, Math.max(1, (dur || 1e9) - t - 1)))
}

/** แยกไว้แล้วต่อเนื่องจากตำแหน่งที่เล่นกี่วินาที — นับทั้งใน RAM และที่บันทึกลงดิสก์แล้ว (ก้อนละ 1 วิ) */
function readyAhead(t, upto) {
  const st = engine.stems
  const B = st.block
  const f = Math.round(t * RATE)
  const end = f + Math.ceil((upto + 2) * RATE)
  const total = engine.totalFrames()
  let i = Math.floor(f / B)
  while (i * B < end) {
    const n = Number.isFinite(total) ? Math.min(B, total - i * B) : B
    if (n <= 0) return Math.max(0, total - f) / RATE // ถึงท้ายเพลงแล้ว
    if (!(st.has(i * B, n) || (disk.key && disk.saved.has(i)))) break
    i++
  }
  return Math.max(0, i * B - f) / RATE
}

/** ระหว่างเตรียม: หยุดวิดีโอไว้ แยกเสียงไปเรื่อยๆ จนได้ตามเป้า แล้วเล่นต่อเอง · คืน true = ยังเตรียมอยู่ */
/** รอนานสุดกี่วิ: ปกติ 75 วิ · 6 แทรค (แยกครบก่อนเล่น) = ตามความยาวเป้า ÷ ความเร็ว AI + เผื่อ 30 วิ */
function prepMaxWait() {
  if (smoothFirst() && prep) return 10 // 26 พ.ย. ลดจาก 15 · เจ้าของให้ ⭐ เรื่องรอนาน (23 พ.ย.) → รอไม่เกิน 15 วิ ที่เหลือแยกต่อระหว่างเล่น (ช่วงไม่ทันใช้เสียงต้นฉบับ)
  if (!smoothFirst() || !prep) return PREP_MAX_WAIT
  const sp = Math.max(1.2, engine.speed() || 1.8)
  // เผื่อเวลารอ YouTube ส่งเสียงด้วย (วัดจริง: สูตรเดิม target÷ความเร็ว+30 ตึงเกิน → เริ่มเล่นตอน AI ยังทำช่วงท้าย FPS ตก 2 วิ)
  // เจ้าของ 17 พ.ย.: รอไม่เกิน 2 นาที ห้ามถึง 3 นาที → เพดาน 110 วิ (ที่เหลือแยกต่อระหว่างเล่น)
  return Math.min(PREP_HARD_CAP - 5, Math.max(PREP_MAX_WAIT, (prep.target || 60) / (sp * 0.75) + 45))
}

/** ก่อนเริ่มเล่น: เปิดหน้าคอร์ด → อ่านคอร์ด → จับเวลาให้ตรงเสียงร้อง (จากเสียงที่แยกแล้ว) → ค่อยเล่น · บอกสถานะทีละขั้น
 *  ไม่เกินเพดาน 2 นาทีของการรอทั้งหมด · หาคอร์ดไม่เจอ/ปิดหาอัตโนมัติ = เล่นเลย */
/** ก่อนเล่น: มี LRC แต่ยังเทียบกับเสียงร้องไม่มั่นใจ → รอให้วิเคราะห์เสียงร้องส่วนที่แยกแล้วก่อน (ไม่เกิน 25 วิ ไม่เกินเพดานรอรวม) */
function lrcGate(st, now) {
  if (!st || lrc.vid !== st.vid || notMusic(st)) return false
  if (lrc.status === '' || lrc.status === 'searching') { if (!prep.lrcSince) prep.lrcSince = now; return now - prep.lrcSince < 8000 } // ยังค้น LRC อยู่ รอสั้นๆ
  if (!lrc.lines) return false
  const r = lrcTimed(st)
  if (r && r.confident) return false
  if (!prep.lrcSince) prep.lrcSince = now
  if (now - prep.lrcSince > 25000 || PREP_HARD_CAP * 1000 - (now - prep.startedAt) < 4000) return false
  if (!st.paused && now - (prep.holdAt || 0) > 1000) { prep.holdAt = now; prep.holding = true; waitPause = true; toParent({ type: 'pause' }) }
  notice('🎯 กำลังจับเวลาเนื้อเพลงให้ตรงเสียงร้องก่อนเล่น…', false)
  return true
}
function sheetGate(st, now) {
  if (!S.webAuto || !st || !st.vid || notMusic(st)) return false
  const left = PREP_HARD_CAP * 1000 - (now - prep.startedAt)
  if (left < 4000) return false
  const hold = () => { if (!st.paused && now - (prep.holdAt || 0) > 1000) { prep.holdAt = now; prep.holding = true; waitPause = true; toParent({ type: 'pause' }) } }
  const has = sheetOcr.vid === st.vid && sheetOcr.items.length
  if (!has) {
    const gaveUp = webRead.vid === st.vid && (webRead.tries > 16 || (chordWeb.qi > chordQueries(st.title).length))
    if (gaveUp || !prep.sheetSince && (prep.sheetSince = now) && false) return false
    if (now - prep.sheetSince > 40000) return false // หน้าคอร์ดไม่มาใน 40 วิ → เล่นเลย
    hold(); notice('🌐 เปิดหน้าคอร์ดแล้ว · กำลังอ่านคอร์ด… (แยกเสียงครบแล้ว รอให้ตรงก่อนเล่น)', false)
    return true
  }
  // รอจับเวลาเฉพาะช่วงที่แยกเสียงไว้แล้ว (เริ่มเล่นก่อนแยกครบทั้งเพลง → ท้ายเพลงยังวิเคราะห์ไม่ได้ เดิมรอ 100% ค้างที่ 96% จนหมดเวลา 30 วิ ทุกเพลง)
  const needTo = Math.min((st.dur || 0) - 1, (prep.startPos || 0) + (prep.target || 0) - 2)
  const vr = voxRange(st)
  if (vox.vid === st.vid && vox.chunks && vox.doneN < vox.chunks.length && !(vr[1] >= needTo && vr[0] <= (prep.startPos || 0) + VOX_CHUNK)) {
    if (!prep.voxSince) prep.voxSince = now
    if (now - prep.voxSince > 30000) return false
    hold(); notice('🎯 อ่านคอร์ดแล้ว ' + sheetOcr.items.filter((x) => x.type === 'line').length + ' บรรทัด · กำลังจับเวลาให้ตรงเสียงร้อง ' + Math.round((vox.doneN / vox.chunks.length) * 100) + '%', false)
    return true
  }
  if (!prep.gateSaid) { prep.gateSaid = true; const A = ocrTimed(st); const m = matchInfo(A); notice('✓ คอร์ดพร้อม · ตรงกับเสียง ' + m.pct + '% — เริ่มเล่น', false) }
  return false
}

function prepTick(st, t0) {
  let t = t0
  const now = performance.now()
  // เพดานเด็ดขาด: รอครบ 115 วิ = เล่นเลย (ส่วนที่เหลือแยก/ฟังต่อระหว่างเล่น) — ไม่ว่าจะติดอะไรอยู่
  if (!prep.soft && now - prep.startedAt > PREP_HARD_CAP * 1000 && (engine.ready || songOnDisk())) {
    if (aiLyr.busy) { releaseAi(); aiLyr.busy = false }
    prepSoft()
    notice('⏱ รอครบ 2 นาทีแล้ว เริ่มเล่นเลย — ส่วนที่เหลือระบบทำต่อระหว่างเล่น', false)
    return false
  }
  if (prep.soft) {
    if (engine.ready) {
      prep.target = prepGoal(st, t)
      if (readyAhead(t, prep.target) >= prep.target - 0.2) endPrep(false)
    }
    return false // ให้ระบบเล่นตามปกติ (AI ที่แยกแล้ว / ดนตรีเติมช่วงที่ยังไม่ถึง)
  }
  player.tick(null)
  setMuted(true) // เสียงวิดีโอปิดไว้ (ข้างใต้แมว)
  if (prep.startPos == null) prep.startPos = Math.max(0, t)
  // เพลงที่แยกเสร็จแล้วบนดิสก์ → ไม่ต้องรอ AI โหลด เริ่มเล่นได้ทันที (อ่านจากเครื่อง)
  {
    const g = prepGoal(st, prep.startPos)
    // เฉพาะตอนตัว AI ยังไม่ทำงาน (เพลงที่แยกไว้แล้ว) — ถ้า AI กำลังแยกอยู่ ให้ไปตัดสินด้านล่างที่รอ AI ว่างงานก่อน
    if (!engine.ready && !engine.inSep && readyAhead(prep.startPos, g) >= g - 0.2) { endPrep(true); return false }
  }
  // วิดีโอเล่นอยู่ข้างใต้แมวแบบเร็ว 2 เท่า → YouTube โหลดเสียงต่อไปเรื่อยๆ (หยุดเฉยๆ YouTube โหลดแค่ราว 1 นาที)
  // AI ยังไม่พร้อม (กำลังโหลด/อุ่นการ์ดจอ) → หยุดวิดีโอไว้ก่อน (YouTube โหลดล่วงหน้าราว 1 นาทีให้อยู่แล้ว ไม่ต้องวิ่งทิ้ง)
  // 🧊 กำลังโหลดโมเดลเกิน 15 วิ (วัดจริง 26 พ.ย.: โหลด 20–22 วิ เงียบรอทั้งหมด) → เล่นเลยด้วยเสียงต้นฉบับ พร้อมเมื่อไหร่ค่อยเปลี่ยนเป็นเสียงแยก
  if (!engine.ready && smoothFirst() && now - prep.startedAt > prepMaxWait() * 1000) { endPrep(true); return false }
  if (!engine.ready) {
    if (!st.paused && now - (prep.holdAt || 0) > 1000) { prep.holdAt = now; waitPause = true; toParent({ type: 'pause' }) }
  }
  t = prep.startPos // นับความคืบหน้าจากจุดเริ่มเพลง
  if (inter.name && !prep.soft) adInterlude(true) // ระหว่างรอ เปิดเพลงคั่นของเรา (ถ้าเลือกไฟล์ไว้)
  // AI ยังโหลดไม่เสร็จ → ยังไม่นับเวลา "YouTube ไม่ส่งเสียงใหม่" (เครื่องช้าโหลดนาน ไม่ใช่ YouTube ค้าง)
  if (!engine.ready) { prep.lastInAt = now; prep.readyAt = 0; if (!engine.sep && !engine.pendingBoot) wantBoot(); return true } // ตัวแยกถูกปิดไประหว่างรอ → โหลดกลับ ไม่ค้าง
  if (!prep.readyAt) prep.readyAt = now
  const inAhead = Math.max(0, engine.ingest.reachSec(t) - t)
  if (inAhead > prep.lastIn + 0.5) { prep.lastIn = inAhead; prep.lastInAt = now }
  const target = prepGoal(st, t)
  prep.target = target
  const ready = readyAhead(t, target)
  // 6 แทรค: รอให้ AI ทำช่วงที่ค้างอยู่เสร็จก่อน (วัดจริง: ช่วงสุดท้ายยังรันตอนเริ่มเล่น → FPS 18 หน่วง 1 วิ ที่วินาทีที่ 7)
  // (วัดจริงอีกเพลง: จบรอตอนขาดท้ายเพลง ~1 วิ แล้ว AI ทำอีก 1–2 ช่วงระหว่างเล่น → FPS 14 นาน 8 วิ) → 6 แทรคต้องรอ AI ว่างงานจริง 1.5 วิ
  if (engine.inSep === 0) { if (!prep.idleSince) prep.idleSince = now } else prep.idleSince = 0
  const aiIdle = !smoothFirst() || (prep.idleSince && now - prep.idleSince > 1500)
  // 💾 เพลงนี้แยกครบและบันทึกไว้แล้ว = เล่นเลย ไม่ต้องรอจับเวลาเนื้อเพลง/คอร์ด/AI ฟังเนื้อเพลงใหม่ (ทำต่อเบื้องหลังระหว่างเล่น) · เจ้าของ 21 พ.ย.: "บันทึกแล้วเล่นเลย ไม่จำเป็นต้องรอ"
  const replay = songAllDone(st.dur || 0)
  // แยกครบแล้ว → (ถ้าเปิดไว้) รอ AI ฟังเนื้อเพลงทั้งเพลงก่อน เนื้อเพลงจะขึ้นก่อนร้องตลอดเพลง · ไม่เกิน 150 วิ · AI ล้ม = เล่นเลย
  // เข้าช่วงนี้แล้วอยู่ต่อจนจบ (เดิม: ส่วนที่แยกไว้ในหน่วยความจำลดลงนิดเดียว ตัวกันค้างอื่นจบการรอ → AI ฟังต่อระหว่างเล่น ภาพตกเหลือ 1 FPS)
  if (prep.sepDone || (ready >= target - 0.2 && aiIdle)) {
    // วัดจริง: AI ฟังได้ราว 1 นาทีของเพลงต่อ 50 วิ → ฟังล่วงหน้า 90 วิแรกพอ (รอเพิ่ม ~1 นาที) ที่เหลือฟังต่อตอนหยุดวิดีโอ/เครื่องว่าง
    // 🧊 เกินเวลารอ (10 วิ) แล้ว = ห้ามรอ AI ฟังเนื้อ/จับเวลาซับต่อ (วัดจริง 26 พ.ย.: แยกพร้อม 195 วิแล้วยังรอฟังเนื้ออีก 100 วิ) — ทำต่อระหว่างเล่น
    const capped = smoothFirst() && now - prep.startedAt > prepMaxWait() * 1000
    if (!capped && !replay && preListenOn(st) && !aiLyr.err && nextGap(aiLyr.rec, Math.ceil(prep.startPos || 0)) < Math.min(st.dur - 1, (prep.startPos || 0) + 90)) {
      if (!prep.sepDone) prep.sepDone = now
      if (now - prep.sepDone < 150000 && now - prep.startedAt < PREP_HARD_CAP * 1000) { // รวมทั้งหมดไม่เกิน 115 วิ
        if (!st.paused && now - (prep.holdAt || 0) > 1000) { prep.holdAt = now; prep.holding = true; waitPause = true; toParent({ type: 'pause' }) }
        return true
      }
      // หมดเวลา: หยุดงาน AI ที่ค้าง ไม่ให้ไปแย่งการ์ดจอตอนเล่น (ส่วนที่ฟังเสร็จแล้วยังเก็บไว้)
      if (aiLyr.busy) { releaseAi(); aiLyr.busy = false }
    }
    // ฟังเนื้อเพลงเสร็จ แต่ยังแยกไม่ครบทั้งเพลง (เข้ามาทางตัวกันค้าง) → กลับไปแยกส่วนที่เหลือก่อน ไม่ให้ไปแยกระหว่างเล่นจนแลค
    if (prep.sepDone && !(ready >= target - 0.2 && aiIdle) && now - prep.startedAt < prepMaxWait() * 1000) { prep.sepDone = 0; prep.bestAt = now; return true }
    if (!capped && !replay && lrcGate(st, now)) return true // รอจับเวลาเนื้อเพลง LRC ให้ตรงเสียงร้องก่อนเล่น (เจ้าของ: "ให้ระบบรู้ก่อนค่อยเริ่มเล่น")
    if (!capped && !replay && sheetGate(st, now)) return true // รอคอร์ดจากเว็บ + จับเวลาให้ตรงเสียงร้องก่อนเล่น
    endPrep(true); return false
  }
  // วิดีโอข้างใต้แมว: วิ่ง 2 เท่าเฉพาะตอน YouTube ส่งเสียงมาไม่พอ (นำหน้าส่วนที่แยกแล้วไม่ถึง 25 วิ) · พอแล้วหยุดไว้
  // (วัดจากเครื่องจริง 14 พ.ย.: วิ่ง 2 เท่าตลอดทำให้ FPS เหลือ 2–24 แผงหน่วง 1.3 วิ เพราะการ์ดจอต้องถอดภาพ 2 เท่าพร้อมกับ AI)
  const fedOk = inAhead >= Math.min(target - 0.5, ready + 45) // โหลดจากเน็ตนำหน้าที่แยกแล้ว 45 วิ (เดิม 25) → ตัวแยกไม่ต้องรอเสียง
  if (!st.ended && !fedOk && (st.paused || Math.abs((st.rate || 1) - PREP_RATE) > 0.01) && now - (prep.holdAt || 0) > 1000) {
    prep.holdAt = now
    prep.holding = true
    waitPause = false
    heldRate = true
    toParent({ type: 'holdplay', on: true, rate: PREP_RATE })
  } else if (!st.paused && inAhead >= Math.min(target - 0.5, ready + 45) && now - (prep.holdAt || 0) > 1000) {
    prep.holdAt = now
    prep.holding = true
    waitPause = true
    toParent({ type: 'pause' })
  }
  // กันค้าง: แยกได้ไม่เพิ่มเลย 20 วิ (ทั้งที่ AI พร้อมแล้ว) → เล่นเลย แล้วแยกต่อระหว่างเล่น ไม่ปล่อยให้รอไม่จบ
  if (ready > (prep.best || 0) + 0.5) { prep.best = ready; prep.bestAt = now }
  if (!prep.bestAt) prep.bestAt = now
  if (now - prep.bestAt > 20000 && ready >= Math.min(PREP_MIN_READY, target - 0.2)) {
    if (enterListen(st, now)) return true
    prepSoft()
    notice('การเตรียมเพลงไม่ขยับ 20 วิ — เริ่มเล่นแล้ว ระบบแยกต่อระหว่างเล่น', false)
    return false
  }
  // รอครบ PREP_MAX_WAIT → เริ่มเล่นเลย ส่วนที่เหลือแยกต่อระหว่างเล่น (แยกเร็วกว่าเล่น ~2 เท่า จึงนำหน้าตลอด)
  // 🧊 ครบ 15 วิแล้ว ไม่ต้องรอให้แยกพอ (วัดจริง 26 พ.ย.: โหลดโมเดล 20 วิ + แยก 16 วิ = รอเงียบ 36 วิ) → เล่นเลย ช่วงที่ AI ยังไม่ทันใช้เสียงต้นฉบับ
  if ((now - prep.startedAt) / 1000 >= prepMaxWait() && (ready >= Math.min(PREP_MIN_READY, target - 0.2) || smoothFirst())) { if (!smoothFirst() && enterListen(st, now)) return true; prepSoft(); return false }
  // YouTube ไม่ส่งเสียงใหม่มา 4 วิ และแยกหมดเท่าที่มีแล้ว → YouTube รอให้กดเล่นก่อนถึงจะโหลดต่อ (คลิปยาว/เพลงถัดไป)
  // → เล่นวิดีโอต่อเอง ระบบแยกต่อระหว่างเล่น ไม่ค้างรอ
  // (เศษท้ายที่สั้นกว่า 1 ช่วงของโมเดลยังแยกไม่ได้จนกว่าเสียงต่อไปจะมา จึงเผื่อไว้ 1.5 ช่วง · ไม่มีเสียงใหม่ 12 วิ = เล่นต่อแน่นอน)
  const win = engine.planner && engine.planner.S ? engine.planner.S / RATE : 6
  const idle = now - prep.lastInAt
  // ไม่มีเสียงใหม่ 15 วิ ทั้งที่วิดีโอเล่นอยู่ข้างใต้ + แยกครบเท่าที่มีแล้ว → ได้เท่านี้ เริ่มเล่นจริง (แยกส่วนที่เหลือระหว่างเล่น)
  if (now - prep.readyAt > 5000 && idle > 15000 && ready >= Math.max(0, inAhead - win * 1.5 - 1)) {
    if (enterListen(st, now)) return true
    prepSoft()
    return false
  }
  return true
}

// ---------- วงรอบหลัก ----------
function loop() {
  const st = vstate
  ttAudioGuard(st)
  sleepTick(st)
  if (enabled && S.light) {
    if (player && player.anchor) player.tick(null)
    if (st && st.ad) { setMuted(true); playState = 'ad'; return } // โฆษณา: ปิดเสียง
    setMuted(false); playState = 'light'; if (prep) endPrep(true)
    if (st && S.videoQ !== 'keep' && st.vid && qualityFor !== st.vid + S.videoQ && !st.ad) { qualityFor = st.vid + S.videoQ; toParent({ type: 'quality', q: S.videoQ }) }
    return
  }
  // ไม่รู้ว่าวิดีโอใช้ MediaSource ไหน (เช่น ตัวเล่นสร้างก่อนส่วนเสริมโหลด) → ใช้ตัวล่าสุดที่มีเสียง
  const ms = st && st.ms != null ? st.ms : engine.ingest.lastMs
  if (ms != null && engine.setActiveMs(ms)) {
    if (enabled && !(st && st.ad)) startPrep() // เปลี่ยนเพลง → เตรียมก่อนเล่น
    else if (enabled) prepAfterAd = true // สายเสียงของโฆษณา → รอเพลงจริงค่อยเตรียม
    inter.want = true
    busySince = performance.now()
  }
  cacheTick(st)
  bootTick(st)
  const t = mediaNow()
  const pinned = performance.now() < pinUntil
  engine.setPlayhead(pinned ? pinPos : prep && !prep.soft && prep.startPos != null ? prep.startPos : t, st && st.dur) // ระหว่างรอ: แยกจากจุดเริ่มเพลง
  engine.comfortSec = engine.ready && !(prep && !prep.soft) ? readyAhead(t, 100) : 0 // นำหน้าจริง (รวมดิสก์) ไว้ให้ตัวแยกตัดสินใจพักการ์ดจอ
  // หัวหน้าทีม AI: AI ฟังเนื้อเพลงกำลังใช้การ์ดจอ และตัวแยกนำหน้าพอ → ตัวแยกพักให้ ไม่รันพร้อมกัน (การ์ดจอตัวเดียว)
  if (aiLyr.busy && !(prep && !prep.soft) && engine.comfortSec >= 20) engine.holdUntil = Math.max(engine.holdUntil || 0, performance.now() + 500)
  engine.videoPaused = !st || st.paused || st.ended || !!(prep && !prep.soft) // วิดีโอหยุด = การ์ดจอว่างจากภาพ ให้ AI เร่งได้เต็มที่

  if (!enabled || !player) { if (player && player.anchor) player.tick(null); playState = 'off'; return }
  if (!st || !st.has) { player.tick(null); playState = 'novideo'; return }
  // ห้ามสลับความละเอียดภาพระหว่างเพลง (ลอง 144p ตอนรอแล้ว 15 พ.ย.): ทุกครั้งที่สลับ YouTube สร้างตัวเล่นเสียงใหม่ (MediaSource ใหม่)
  // → หาเพลงที่แยกเก็บไว้ไม่เจอ วนเตรียมใหม่ไม่จบ · ตั้งครั้งเดียวต่อคลิปตามที่ผู้ใช้เลือกเท่านั้น
  // เจ้าของ 15 พ.ย.: แยกเสร็จแล้วคืนความละเอียดเดิม → ทำครั้งเดียวต่อเพลง เฉพาะตอนแยกครบทั้งเพลงและบันทึกลงดิสก์แล้ว
  // (ตอนนั้นไม่ต้องใช้เสียงจาก YouTube แล้ว ตัวเล่นเสียงใหม่ของ YouTube ไม่กระทบ) · ไม่ครบ = คงความละเอียดเดิมตลอดเพลง
  // 🛡 RAM ทั้งเครื่อง < 250 MB → วิดีโอ 240p ชั่วคราว (ถอดภาพเบาลง เสียงไม่เปลี่ยน) · กลับมา > 800 MB → คืนค่าที่ตั้งไว้
  if (press.lv >= 1) { lv1Since = lv1Since || performance.now() } else lv1Since = 0
  if (S.autoSaver !== false && st.vid && !st.ad && lv1Since && performance.now() - lv1Since > 20000 && qualityFor !== st.vid + ':saver' && qualityFor !== st.vid + ':480') { qualityFor = st.vid + ':480'; toParent({ type: 'quality', q: 'medium' }); notice('🛡 เครื่องตึงต่อเนื่อง — ลดวิดีโอเป็น 480p ชั่วคราว ให้ภาพลื่นขึ้น (เสียงไม่เปลี่ยน)', false) }
  if (S.autoSaver !== false && ram.ok && ram.free && (ram.free < 250 || press.lv >= 2) && st.vid && !st.ad && qualityFor !== st.vid + ':saver') { qualityFor = st.vid + ':saver'; toParent({ type: 'quality', q: 'small' }); notice('🛡 RAM ทั้งเครื่องเหลือ ' + ram.free + ' MB — ลดความคมชัดวิดีโอเป็น 240p ชั่วคราว (เสียงไม่เปลี่ยน) กันจอค้าง', false) }
  else if (qualityFor === st.vid + ':saver' && ram.ok && ram.free > 800 && press.lv === 0) qualityFor = null
  const restored = qualityFor === st.vid + ':restored'
  if (S.restoreQ !== false && S.videoQ !== 'keep' && !restored && qualityFor === st.vid + S.videoQ && !st.ad && (!prep || prep.soft)
    && playState === 'playing' && disk.key && songAllDone(st.dur || 0) && !(S.autoSaver !== false && ram.ok && ram.free < 600)) {
    qualityFor = st.vid + ':restored'
    toParent({ type: 'quality', q: 'restore' })
  } else if (S.videoQ !== 'keep' && st.vid && !restored && qualityFor !== st.vid + S.videoQ && qualityFor !== st.vid + ':saver' && !st.ad) {
    qualityFor = st.vid + S.videoQ
    toParent({ type: 'quality', q: S.videoQ })
  }
  if (!st.paused && vstateAt && performance.now() - vstateAt > 8000) {
    // หน้า YouTube ไม่ส่งข่าวมาเกิน 2.5 วิ (หน้าค้าง/เบราว์เซอร์ค้าง) → หยุดเสียงรอ ไม่เดาเวลาเดินต่อ (เคยเล่นทิ้ง+ซิงค์ใหม่รัวจน CPU 108%)
    if (player.anchor) player.tick(null)
    staleN++; playState = 'stale'; return
  }
  if (st.ad) {
    // โฆษณา: ไม่ต้องแยกเสียง (พักตัวแยกไว้) · ยกเลิกการรอที่เริ่มเพราะโฆษณา · ปิดเสียงโฆษณา เล่นเพลงคั่นของเราแทน
    engine.holdUntil = Math.max(engine.holdUntil || 0, performance.now() + 800)
    if (prep && !prep.soft) {
      if (prep.holding) { prep.holding = false; toParent({ type: 'holdplay', on: false }) } // ความเร็วปกติ ไม่เลื่อนเวลาระหว่างโฆษณา
      endPrep(false)
      prepAfterAd = true
    }
    adSeenAt = performance.now()
    player.tick(null); setMuted(true); adInterlude(true); playState = 'ad'; return
  }
  if (prepAfterAd) { prepAfterAd = false; startPrep(); busySince = performance.now() } // โฆษณาจบ → เริ่มเตรียมเพลงจริง // โฆษณา: ปิดเสียงโฆษณา เล่นเพลงคั่นของเราแทน
  if (!prep || prep.soft) adInterlude(false)
  if ((!prep || prep.soft) && heldRate) holdRelease() // กันวิดีโอค้างความเร็วที่เราเร่งไว้
  // 📥 เตรียมเพลงล่วงหน้า: เล่นคลิปเพลง 2 เท่า (โฆษณาไม่เร่ง — ตัวเนื้อหาคืน 1 เท่าเองเมื่อเป็นโฆษณา) · ไม่ต้องเล่นเสียงแยก (เงียบ) · ให้ตัวแยกทำล่วงหน้าเต็มที่
  if (prepFor(st)) {
    const want = press.lv >= 1 ? 1 : PREP_FAST // เครื่องเริ่มตึง = 1 เท่า (วัดจริง 23 พ.ย. 21:03: RAM ว่าง 4 MB · CPU 100% · จอดับ)
    engine.aheadHigh = S.useCache ? 1e6 : 240; engine.prepKeep = !!S.useCache
    // 🛡 ตัวกันค้างต้องทำงานตอนเตรียมเพลงด้วย (เดิมทางนี้ return ก่อนถึงตัวพัก → ตัวแยกวิ่งเต็มที่ตลอด): ตึง = พักเป็นช่วง · หนัก = พักนานขึ้น
    if (press.lv && engine.ready && performance.now() - press.cycle > 2000) { press.cycle = performance.now(); engine.holdUntil = Math.max(engine.holdUntil || 0, performance.now() + (press.lv >= 2 ? 1600 : 800)); press.holdN++ }
    if (!st.ended && st.paused && performance.now() - (prepRun.playAt || 0) > 3000) { prepRun.playAt = performance.now(); toParent({ type: 'seek', t: Math.max(0, st.t || 0), play: true }) }
    if (!st.ended && Math.abs((st.rate || 1) - want) > 0.01 && performance.now() - (prepRun.rateAt || 0) > 1500) { prepRun.rateAt = performance.now(); toParent({ type: 'prepspeed', rate: want }) }
    player.tick(null); setMuted(true); playState = 'prepfast'; return
  }
  if ((!prep || prep.soft) && !heldRate && Math.abs((st.rate || 1) - 2) < 0.001 && rateFixFor !== st.vid) { rateFixFor = st.vid; toParent({ type: 'rate1' }) } // ค้าง 2 เท่าจากรอบก่อน
  if ((!prep || prep.soft) && Math.abs((st.rate || 1) - 1) > 0.001) { player.tick(null); setMuted(false); playState = 'rate'; return }
  // กันจอค้าง/ดับระหว่างรอแยกเสียง: ภาพต่ำกว่า 25 FPS → พัก AI 0.7 วิ ให้การ์ดจอวาดภาพ (วัดจริง 21 พ.ย. 11:11–11:15: FPS 2–5 = จอค้าง)
  if (prep && !prep.soft && lastPerf && lastPerf.fps > 0 && lastPerf.fps < 25 && engine.ready) { engine.holdUntil = Math.max(engine.holdUntil || 0, performance.now() + 700); fpsHoldN++ }
  if (press.lv && engine.ready && S.autoSaver !== false) {
    const now = performance.now()
    if ((!prep || prep.soft) && !st.paused) {
      if (readyAhead(t, 30) >= (press.lv >= 2 ? 8 : 15)) { engine.holdUntil = Math.max(engine.holdUntil || 0, now + (press.lv >= 2 ? 2500 : 1500)); press.holdN++ }
    } else if (press.lv >= 2 && now - press.cycle > 2400) { press.cycle = now; engine.holdUntil = Math.max(engine.holdUntil || 0, now + 1200); press.holdN++ }
  }
  if (prep && prepTick(st, t)) { playState = 'prep'; return }
  // กันกระตุกตอน RAM ใกล้หมด: เล่นอยู่ + แยกล่วงหน้าพอแล้ว → พักตัวแยกไว้ก่อน (เครื่องสลับหน่วยความจำลงดิสก์ = ภาพสะดุด)
  if (!st.paused && ram.ok && ram.free < 350 && engine.ready && readyAhead(t, 60) >= 20) engine.holdUntil = Math.max(engine.holdUntil || 0, performance.now() + 2500)
  // 🧹 เพลงแยกครบ + บันทึกลงเครื่องแล้ว + เล่นนิ่ง 15 วิ → ปล่อยตัว AI ออกจาก RAM/การ์ดจอ (เปลี่ยนเพลงแล้วโหลดใหม่เอง)
  // วัดจริง 20 พ.ย.: RAM ทั้งเครื่องเหลือ 1–2 MB ระหว่างเล่นเพลงที่แยกครบแล้ว (ตัว AI ยังค้างในหน่วยความจำ) → ภาพเหลือ 1–35 FPS
  if (playState === 'playing' && !st.paused && engine.sep && engine.ready && !engine.inSep && !prep && S.useCache && st.dur > 0 && songAllDone(st.dur)) {
    if (!sepIdleSince) sepIdleSince = performance.now()
    else if (performance.now() - sepIdleSince > 15000 && !(ram.ok && ram.free > 600)) { sepIdleSince = 0; engine.release(); notice('🧹 เพลงนี้แยกครบแล้ว — ปล่อยตัว AI ออกจาก RAM ให้เครื่องลื่น (เปลี่ยนเพลงแล้วโหลดใหม่เอง)', false) }
  } else sepIdleSince = 0
  // เริ่มเล่นก่อนแยกครบ (ลื่นสุดแบบใหม่): ภาพเริ่มสะดุด (FPS < 50) และนำหน้าพอ → พักตัวแยกสั้นๆ ให้การ์ดจอวาดภาพก่อน
  // 🛡 ภาพตกหนักระหว่างเล่น (< 25 FPS) และแยกนำหน้าพอ (≥ 8 วิ) → พัก AI 0.8 วิ ให้การ์ดจอวาดภาพก่อน
  if (S.autoSaver !== false && !st.paused && lastPerf && lastPerf.fps > 0 && lastPerf.fps < 25 && engine.ready && readyAhead(t, 20) >= 8) { engine.holdUntil = Math.max(engine.holdUntil || 0, performance.now() + 800); fpsHoldN++ }
  // ภาพเหลือต่ำกว่า 15 FPS หรือแผงหน่วงเกิน 0.8 วิ (ทดสอบ 26 พ.ย.: เพลงแรกเข้า ภาพ 1–2 FPS แผงหน่วง 2 วิ) → พักตัวแยกนาน 2 วิ ถ้านำหน้า ≥ 5 วิ
  if (S.autoSaver !== false && !st.paused && engine.ready && ((lastPerf && lastPerf.fps > 0 && lastPerf.fps < 15) || panelLag > 800) && readyAhead(t, 10) >= 5) { engine.holdUntil = Math.max(engine.holdUntil || 0, performance.now() + 2000); fpsHoldN++ }
  if (!st.paused && lastPerf && lastPerf.fps > 0 && lastPerf.fps < 50 && engine.ready && readyAhead(t, 40) >= 30) { engine.holdUntil = Math.max(engine.holdUntil || 0, performance.now() + 1500); fpsHoldN++ }
  // กันค้าง: ไม่ได้เตรียมเพลงแล้ว แต่วิดีโอยังหยุดเพราะเราสั่งหยุดไว้ หรือค้างที่ต้นเพลงหลังโฆษณา → เล่นต่อเอง
  // (วัดจริง 17 พ.ย.: หลังโฆษณา วิดีโอหยุดที่ 0:00 นาน 5 นาที ไม่แยก ไม่เล่น)
  if (!prep && engine.ready && !engine.noGpu && st.paused && !st.ended && (waitPause || (t < 1.5 && performance.now() - adSeenAt < 20000 && adKickVid !== st.vid)) && performance.now() - resumeKickAt > 3000) {
    if (!waitPause) adKickVid = st.vid
    resumeKickAt = performance.now(); waitPause = false; toParent({ type: 'resume' })
  }
  // หน้าเว็บบอกว่าเราเป็นคนหยุดวิดีโอ แต่ไม่มีอะไรรออยู่แล้ว (ไม่ได้เตรียมเพลง ไม่ได้รอแยก ไม่ได้เล่นเพลงคั่น) นานเกิน 2.5 วิ → เล่นต่อเอง
  if (!prep && st.paused && st.pausedByUs && !st.ended && !waitPause && !(inter.want && inter.pausedByUs) && !inter.manualPaused && !pinned) {
    if (!lostPause.since) lostPause.since = performance.now()
    else if (performance.now() - lostPause.since > 2500) { lostPause.since = 0; lostPause.n++; inter.pausedByUs = false; toParent({ type: 'resume' }) }
  } else lostPause.since = 0
  if (!prep && !waitPause && st.paused && !st.ended && st.pz && st.pz.by === 'other' && st.pz.at >= enabledWall - 1000 && st.pz.at - enabledWall < 10000 && otherKick !== st.pz.at && Date.now() - st.pz.at > 1200) {
    otherKick = st.pz.at; lostPause.n++
    toParent({ type: 'seek', t: Math.max(0, st.t || 0), play: true }) // 'resume' เล่นต่อเฉพาะที่เราหยุดเอง → ใช้ seek ตำแหน่งเดิม + เล่น
  }
  if (pinned) { player.tick(null); setMuted(true); playState = 'prep'; return } // กำลังกลับไปต้นเพลง
  if (interTick(st)) return
  // กันวิดีโอค้างหยุด: เคยสั่งหยุดรอไว้ แต่ตอนนี้ตั้งค่าไม่ให้หยุดแล้ว → เล่นต่อทันที
  if ((S.whenLate !== 'wait' && !S.prepWait) || noMuteStart()) {
    if (prep) endPrep(true)
    else if (waitPause) { waitPause = false; toParent({ type: 'resume' }) }
  }
  if (engine.noGpu) {
    // การ์ดจอใช้ไม่ได้ → โหมดเบาแทน AI (ไม่ใช้ CPU เพราะเครื่องนี้แยกไม่ทันจนแลคทั้งเครื่อง)
    player.tick(null)
    // การ์ดจอเคยรีเซ็ต (จอดำ) → ป้องกันถาวร: เลิกใช้การ์ดจอเต็มที่ กลับไปพักเป็นจังหวะ (ลดโอกาสจอดำซ้ำ)
    if (engine.gpuLostAt && S.gpuFull) { S.gpuFull = false; S.gpuSafe = Date.now() }
    if (!noGpuShown) { noGpuShown = true; refresh(); if (waitPause) { waitPause = false; toParent({ type: 'resume' }) } }
    setMuted(false)
    playState = 'nogpu'
    return
  }
  // ช่วงนี้มีเสียงที่แยกไว้แล้ว (เช่น อ่านจากดิสก์) → เล่นได้เลย ไม่ต้องรอโมเดลโหลดเสร็จ
  const haveHere = engine.stems.has(Math.round(t * RATE), Math.round(0.5 * RATE))
  if (!engine.ready && !haveHere) {
    player.tick(null)
    // ระหว่างโหลดโมเดล: ถ้าเลือก "หยุดวิดีโอรอ" ให้หยุดรอเลย ไม่ปล่อยเสียงต้นฉบับ (ที่มีเสียงร้อง) ออกมา
    if (lateWait() && !userOverride && engine.load.phase !== 'error') {
      setMuted(true)
      if (!st.paused && !waitPause) { waitPause = true; toParent({ type: 'pause' }) }
      playState = 'loading'
    } else { setMuted(false); playState = lateLight() ? 'lightfill' : 'loading' }
    return
  }

  if (st.paused || st.seeking || st.ended) {
    player.tick(null)
    // รอให้แยกล่วงหน้าพอสำหรับ 1 ช่วงของโมเดล (~6 วิ) ก่อนเล่นต่อ จะได้ไม่สะดุดซ้ำทันที
    // คาราโอเกะตัวเล็กแยกได้ทีละ ~4.3 วิ เร็ว 2–3× เวลาจริง → รอแค่ราว 1 ช่วงก็พอ (ไม่ต้องรอ 2–3 ช่วงหลังกดย้อน)
    const need = Math.min(6, Math.max(3, (engine.planner.S / RATE) * 0.9))
    if (waitPause && st.paused && engine.aheadSec() >= Math.min(need, Math.max(0.5, (st.dur || 1e9) - t - 0.2))) {
      waitPause = false
      toParent({ type: 'resume' })
    }
    playState = waitPause ? 'waiting' : 'paused'
    return
  }

  // จองเสียงไว้ล่วงหน้าในเธรดเสียง 4 วิ (ซ่อนแท็บ 6 วิ) — เครื่องหน่วงจนวงรอบมาช้า เสียงก็ไม่ขาด
  // (ปรับเสียงร้อง/EQ/คีย์ยังทันที เพราะปรับในสายเสียง ไม่ได้อบลงในเสียงที่จองไว้)
  // 🔇→🔊 ตัวกันเงียบ: เสียงแยกออกมาเงียบผิดปกติ → ใช้เสียงต้นฉบับของ YouTube ช่วงนี้แทน (เจ้าของ 23 พ.ย. 'เสียงเพลงฉันไม่มี')
  if (performance.now() < silentGuard.hold && silentGuard.vid === st.vid) { player.tick(null); setMuted(false); playState = 'original'; return }
  const lookahead = document.hidden ? 6 : 4
  if (lateLight()) {
    const nowF = Math.round((t - S.sync / 1000) * RATE)
    const aheadNow = Math.max(0, engine.stems.reach(nowF) - nowF) / RATE
    const toEnd = st.dur > 0 ? st.dur - t : Infinity
    if (src === 'ai' && aheadNow < 0.35 && toEnd > 1) { src = 'light'; xfadeToLight() }
    // กลับมาใช้ AI เมื่อแยกล่วงหน้าพอ: AI เร็ว (≥ 1.5 เท่า) รอแค่ 3 วิ · ช้ากว่านั้นรอ 6 วิ กันสลับไปมา
    else if (src === 'light' && aheadNow >= Math.min(noMuteStart() ? 15 : engine.speed() >= 1.5 ? 3 : 6, Math.max(0.5, toEnd - 0.3))) { src = 'ai'; xfadeToAi() }
    if (src === 'light') {
      if (!fadeTimer) player.tick(null)
      else player.tick(t - S.sync / 1000, engine.stems, 0.2) // ระหว่างเฟด เล่น AI ที่เหลือต่อให้จบนุ่มๆ
      setMuted(false)
      playState = 'lightfill'
      return
    }
  }
  const r = player.tick(t - S.sync / 1000, engine.stems, lookahead)
  if (r !== 'playing' && lateLight() && src === 'ai') { src = 'light'; xfadeToLight() }
  if (r === 'playing') {
    setMuted(true)
    userOverride = false
    playState = 'playing'
  } else {
    if (lateWait() && !userOverride) {
      setMuted(true)
      if (!waitPause) { waitPause = true; toParent({ type: 'pause' }) }
      playState = 'waiting'
    } else {
      setMuted(false)
      playState = lateLight() ? 'lightfill' : 'original'
    }
  }
}

// ---------- แสดงสถานะ ----------
function paint() {
  const p = $('power')
  const st = vstate
  const L = engine.load
  const loading = enabled && !engine.ready && L.phase !== 'error'
  p.classList.toggle('on', enabled)
  p.classList.toggle('busy', loading)
  $('powerTitle').textContent = enabled ? 'กำลังทำงาน' : 'เปิดแยกเสียง'
  $('powerSub').textContent = enabled
    ? S.light ? '⚡ โหมดเบา ไม่ใช้ AI · กดอีกครั้งเพื่อฟังต้นฉบับ' : (engine.kind === 'karaoke' ? 'โมเดลคาราโอเกะตัวเล็ก' : 'โมเดล 6 แทรค') + ' · กดอีกครั้งเพื่อฟังต้นฉบับ'
    : 'กดเพื่อแยกเสียงเพลงในคลิปนี้'

  let text = 'ยังไม่เปิด', dot = '', step = -1
  if (enabled) {
    if (L.phase === 'error') { text = 'โหลดโมเดลไม่สำเร็จ'; dot = 'err'; step = 0 }
    else if (L.phase === 'download') { text = 'กำลังโหลดโมเดล ' + Math.round((L.got / L.total) * 100) + '%'; dot = 'warn'; step = 0 }
    else if (L.phase === 'compile') { text = 'กำลังเตรียมการ์ดจอ (ครั้งแรกนานหน่อย)'; dot = 'warn'; step = 1 }
    else if (engine.ingest.unsupported) { text = 'คลิปนี้ใช้เสียงแบบ ' + engine.ingest.unsupported + ' ยังไม่รองรับ'; dot = 'err'; step = 2 }
    else if (playState === 'ad') { text = '📺 โฆษณา — ปิดเสียงโฆษณาแล้ว' + (adPlaying ? ' · เล่นเพลงคั่นแทน' : ''); dot = 'warn'; step = 2 }
    else if (playState === 'rate') { text = 'ความเร็วไม่ใช่ 1× — เล่นเสียงต้นฉบับ'; dot = 'warn'; step = 2 }
    else if (playState === 'stale') { text = 'หน้า YouTube ไม่ตอบสนอง — หยุดเสียงรอ (ถ้าค้างนาน กด F5 ที่หน้า YouTube)'; dot = 'err'; step = 3 }
    else if (playState === 'novideo') { text = 'เปิดคลิปเพลงใน YouTube ได้เลย'; dot = 'warn'; step = 2 }
    else if (playState === 'playing') { text = engine.resting ? 'พร้อม · แยกไว้พอแล้ว พักการ์ดจอ' : 'พร้อม · กำลังเล่นเสียงที่แยกแล้ว'; dot = 'ok'; step = 3 }
    else if (playState === 'waiting') { text = 'กำลังแยกเสียง วิดีโอจะเล่นต่อเอง'; dot = 'warn'; step = 2 }
    else if (playState === 'nogpu') { text = 'การ์ดจอใช้ไม่ได้ — ใช้โหมดเบาแทน AI'; dot = 'warn'; step = 0 }
    else if (playState === 'interlude') { text = '🎵 เพลงคั่นระหว่างเตรียม AI' + (S.interPause ? ' — วิดีโอรอให้พร้อมแล้วเล่นต่อเอง' : ''); dot = 'warn'; step = engine.ready ? 2 : 1 }
    else if (sleeping) { text = '💤 พัก AI ประหยัดพลังงาน — กดเล่นแล้วกลับมาเอง'; dot = ''; step = -1 }
    else if (playState === 'lightfill') { text = engine.ready ? 'AI แยกไม่ทัน — ใช้โหมดเบาคั่นไปก่อน' : 'กำลังโหลด AI — ใช้โหมดเบาไปก่อน'; dot = 'warn'; step = engine.ready ? 2 : 0 }
    else if (playState === 'original') { text = 'แยกไม่ทัน — เล่นเสียงต้นฉบับไปก่อน'; dot = 'warn'; step = 2 }
    else if (playState === 'paused') { text = engine.aheadSec() > 0 ? 'พร้อม · หยุดวิดีโออยู่' : 'กำลังแยกเสียงล่วงหน้า'; dot = engine.aheadSec() > 0 ? 'ok' : 'warn'; step = engine.aheadSec() > 0 ? 3 : 2 }
    else { text = 'กำลังแยกเสียง'; dot = 'warn'; step = 2 }
  }
  if (enabled && playState === 'light') {
    const ok = lightStatus && lightStatus.ok
    text = ok ? '✅ โหมดเบา · กำลังตัดเสียงร้อง (ไม่ใช้ AI)' : lightStatus && lightStatus.reason === 'needclick' ? 'รอคลิกบนหน้า YouTube หนึ่งครั้ง' : 'กำลังต่อสายเสียงของวิดีโอ…'
    dot = ok ? 'ok' : 'warn'; step = ok ? 3 : 2
  }
  if (enabled && playState === 'prep') { text = 'กำลังเตรียมเพลงก่อนเล่น'; dot = 'warn'; step = engine.ready ? 2 : L.phase === 'compile' ? 1 : 0 }
  profRun('แผง:คิวเตรียม', paintPrep)
  profRun('แผง:คอร์ด', paintChords)
  $('stText').textContent = text
  $('stDot').className = 'dot ' + dot
  ;[...$('steps').children].forEach((s, i) => { s.className = i < step ? 'done' : i === step ? 'now' : '' })

  profRun('แผง:แผนที่เพลง', paintSongMap, st)
  profRun('ป้ายแมว', overlayTick, st)
  profRun('เนื้อเพลง/คาราโอเกะ', lyrTick, st)
  const ahead = enabled ? engine.aheadSec() : 0
  $('aheadBar').style.width = Math.min(100, (ahead / aheadFor()) * 100) + '%'
  $('aheadMax').textContent = '+' + aheadFor() + ' วิ'
  $('aheadTxt').textContent = 'แยกไว้ล่วงหน้า ' + Math.round(ahead) + ' วิ'
  $('sAhead').textContent = Math.round(ahead) + ' วิ'
  const sp = engine.speed()
  $('sSpeed').textContent = sp ? sp.toFixed(1) + '×' : '–'
  $('sBackend').textContent = engine.backend === 'webgpu' ? 'GPU' : engine.backend === 'wasm' ? 'CPU' : '–'
  $('sBackend').title = engine.backend === 'webgpu' ? 'WebGPU ในเบราว์เซอร์' : ''
  $('btnSave').disabled = !enabled || ahead <= 0
  // ตัวเลขตรวจอาการ: ถ้าเสียงสะดุด ให้ดูว่าเพิ่มขึ้นตัวไหน (ซิงค์ใหม่ = ตัวคุมซิงค์ · เสียงขาด = แยกไม่ทัน/เครื่องหน่วง)
  paintTeam()
  paintJobs()
  $('diag').textContent = player ? `ตรวจอาการ: ซิงค์ใหม่ ${player.resyncs || 0} ครั้ง · เสียงขาด ${player.underruns || 0} ครั้ง` + (engine.cacheMode ? ` · คืนหน่วยความจำการ์ดจอ: ${engine.cacheMode}` : '') + (engine.gpuRestMs ? ` · พักการ์ดจอ ${engine.gpuRestMs} ms/ช่วง` : '') + stageText() : ''

  // ไม่มีไบต์เสียงเข้ามาเลย = หน้า YouTube เปิดไว้ก่อนลงส่วนเสริม
  // ขอโหมดเบาไปแล้ว 2 วิ หน้า YouTube ไม่ตอบ = สคริปต์ในหน้ายังเป็นตัวเก่า (กด ⟳ ส่วนเสริมแล้วแต่ยังไม่ F5)
  if (enabled && engine.noGpu && !S.light) {
    notice(engine.gpuLostAt
      ? 'การ์ดจอรีเซ็ต (จอดำแวบ) — พัก AI ไว้ ใช้แบบเบาแทนเพื่อไม่ให้จอดำซ้ำ · กดปิด/เปิดระบบเพื่อลอง AI ใหม่ · แก้ถาวร: เพิ่มเวลารอการ์ดจอ (TdrDelay) ตามคู่มือ'
      : 'การ์ดจอใช้ไม่ได้ใน Chrome ตอนนี้ (' + engine.noGpu + ') — ปิด AI ไว้ ใช้โหมดเบาแทน ไม่ใช้ CPU เพราะจะแลคทั้งเครื่อง · แก้: ปิด Chrome ทุกหน้าต่างแล้วเปิดใหม่', true)
  }
  const stale = lightWanted() && lightAskAt && performance.now() - lightAskAt > 2000
  $('btnReloadPage').hidden = !stale
  if (stale) {
    if (!pageVer) {
      notice('โหมดเบา: หน้า YouTube นี้ยังใช้สคริปต์ตัวเก่า — กำลังรีโหลดหน้าให้…', true)
      autoReloadPage()
    } else {
      notice('👆 คลิกบนวิดีโอ YouTube หนึ่งครั้ง — Chrome ยังไม่ให้ส่วนเสริมปรับเสียงจนกว่าจะคลิกบนหน้า', true)
      toParent({ type: 'light', cfg: JSON.parse(lightSent) }) // ถามซ้ำ
      lightAskAt = performance.now()
    }
  } else if (enabled && !S.light && st && st.has && !st.ad && engine.ingest.streams.size === 0 && performance.now() - enabledAt > 2500) {
    notice('ยังไม่ได้รับเสียงจากคลิป — กด F5 รีโหลดหน้า YouTube หนึ่งครั้ง แล้วกดเปิดใหม่', true)
  } else if (enabled && engine.speed() && engine.speed() < 0.9 && playState !== 'playing') {
    notice('เครื่องนี้แยกเสียงช้ากว่าเวลาจริง (' + engine.speed().toFixed(2) + '×) — วิดีโออาจหยุดรอเป็นช่วงๆ ลองตั้งความละเอียดเป็น "เบา" ใน ⚙ ตั้งค่าเพิ่มเติม', false)
  } else if (lastNotice && !lastNotice.startsWith('โหลดโมเดลไม่สำเร็จ') && !lastNotice.startsWith('เธรด') && !lastNotice.startsWith('👆') && !lastNotice.startsWith('โหมดเบา') && !lastNotice.startsWith('กำลังอัปเดต') && !lastNotice.startsWith('การ์ดจอใช้ไม่ได้') && !lastNotice.startsWith('เพลงนี้เคยแยกไว้') && !lastNotice.startsWith('เครื่อง') && !lastNotice.startsWith('Chrome ใช้ RAM') && !lastNotice.startsWith('RAM ทั้งเครื่อง') && !lastNotice.startsWith('หยุดวิดีโอนาน')) {
    notice('')
  }
  $('miniText').textContent = enabled ? (prep && !prep.soft ? 'เตรียมเพลง ' + $('prepPct').textContent : text) : 'แยกเสียง (ปิดอยู่)'
  $('miniDot').className = 'dot ' + dot
}

/** กล่อง "กำลังเตรียมเพลง" — เปอร์เซ็นต์และเวลาที่เหลือ คำนวณจากความเร็วจริงของเครื่องนี้ */
function paintPrep() {
  const box = $('prep')
  box.hidden = !(enabled && prep)
  if (box.hidden) return
  const L = engine.load
  const target = prep.target || PREP_TARGET
  const ahead = engine.ready ? readyAhead(prep.startPos != null && !prep.soft ? prep.startPos : mediaNow(), target) : 0
  box.querySelector('.prep-top b').textContent = prep.soft ? '🎶 เล่นไปพร้อมแยกต่อ' : '⏳ กำลังเตรียมเพลง'
  box.querySelector('.hint').textContent = prep.soft
    ? 'กำลังเล่นอยู่ — AI ยังแยกต่อเต็มที่จนได้ 30% ของเพลง ช่วงที่ยังไม่ถึงจะเติมด้วยดนตรีแบบเบา'
    : 'คลิปยังไม่เริ่ม — วิดีโอวิ่งเงียบๆ อยู่ข้างใต้แมวให้ YouTube โหลดเสียงมาให้แยก ' + (smoothFirst() ? 'แยกครบทั้งเพลงแล้ว (6 แทรค) จะกลับไปต้นเพลงแล้วเริ่มเล่นเอง — ตอนเล่นไม่มี AI แย่งการ์ดจอ ลื่นตลอดเพลง' : 'ได้ 30% ของเพลงแล้วจะกลับไปต้นเพลงแล้วเริ่มเล่นเอง (ส่วนที่เหลือแยกต่อระหว่างเล่น)')
  $('prepSkip').hidden = !!prep.soft
  const speed = engine.speed() || (engine.kind === 'karaoke' ? 2.5 : 1.3) // ยังไม่มีตัวเลขจริง = ใช้ค่าที่วัดไว้บนเครื่องนี้
  let pct, eta, phase
  const maxW = prepMaxWait()
  const left = Math.max(0, maxW - (performance.now() - prep.startedAt) / 1000)
  if (!engine.ready) {
    const lf = L.phase === 'download' ? (L.got / Math.max(1, L.total)) * 0.6 : L.phase === 'compile' ? 0.75 : 0.1
    pct = 15 * lf
    eta = (L.phase === 'download' ? 3 * (1 - L.got / Math.max(1, L.total)) + 8 : 8) + target / speed
    phase = L.phase === 'compile' ? 'อุ่นการ์ดจอ' : 'โหลดโมเดล'
  } else {
    pct = 15 + 85 * Math.min(1, ahead / target)
    const hold = Math.max(0, ((engine.holdUntil || 0) - performance.now()) / 1000)
    eta = hold + Math.max(0, target - ahead) / Math.max(0.3, speed)
    phase = 'แยกแล้ว ' + fmtSec(ahead) + ' / ' + fmtSec(target) + (smoothFirst() ? ' (พอให้ที่เหลือแยกทันระหว่างเล่น)' : engine.kind === 'stems' ? ' (เริ่มเร็ว)' : ' (30% ของเพลง)')
  }
  if (!prep.soft) {
    eta = Math.min(eta, Math.max(left, ahead >= PREP_MIN_READY ? 0 : (PREP_MIN_READY - ahead) / Math.max(0.3, speed)))
    pct = Math.max(pct, 100 * (1 - left / maxW))
  }
  $('prepPct').textContent = Math.round(pct) + '%'
  $('prepBar').style.width = Math.min(100, pct) + '%'
  $('prepEta').textContent = phase + ' · อีกประมาณ ' + Math.max(1, Math.ceil(eta)) + ' วิ'
}

// ---------- คอร์ดเพลง ----------
const CH_STEP = 0.5 // วิ
let chordLine = new Map() // ช่อง (เวลา/0.5) → คอร์ด | null
let chordGen = -1
function musicMono(start, n) {
  const st = engine.stems
  if (!st.has(start, n)) return null
  // ไม่เอาเสียงร้องและกลอง (คอร์ดชัดขึ้น)
  const chans = st.channels === 4 ? [2, 3] : [2, 3, 4, 5, 8, 9, 10, 11]
  const planes = st.read(start, n, chans)
  const out = new Float32Array(n)
  for (const p of planes) for (let i = 0; i < n; i++) out[i] += p[i]
  return out
}
// หาคอร์ดทีละช่องในเธรดเบื้องหลัง: ช่องจากตอนนี้ไปข้างหน้า 12 วิ ที่ยังไม่มี → ส่งเสียงดนตรีโมโน ±0.5 วิ ไปให้คำนวณ
let chordWorker = null
let chordBusy = false
function chordTick() {
  if (!enabled || !(S.chords || S.lyrics || sheetOpen()) || !(engine.ready || songOnDisk()) || chordBusy) return
  if (chordGen !== engine.gen) { chordLine = new Map(); chordGen = engine.gen }
  if (!chordWorker) {
    chordWorker = new Worker(new URL('./worker/chords.worker.js', import.meta.url), { type: 'module' })
    chordWorker.onmessage = (e) => {
      chordBusy = false
      if (e.data.gen === undefined || e.data.gen === chordGen) chordLine.set(e.data.k, e.data.chord)
    }
  }
  const t = mediaNow()
  for (let k = Math.floor(t / CH_STEP); k < Math.floor((t + 12) / CH_STEP); k++) {
    if (chordLine.has(k)) continue
    const f = Math.round(k * CH_STEP * RATE)
    const half = Math.round(0.3 * RATE) + 8192
    const data = musicMono(f - half, 2 * half)
    if (!data) return // ช่วงนี้ยังแยกไม่เสร็จ
    chordBusy = true
    chordWorker.postMessage({ k, data, center: half }, [data.buffer])
    return
  }
  if (!sheetOpen() || !vstate || !(vstate.dur > 0)) return
  let tries = 0
  for (let k = 0; k < Math.floor(vstate.dur / CH_STEP); k++) {
    if (chordLine.has(k)) continue
    if (++tries > 6) return
    const f = Math.round(k * CH_STEP * RATE)
    const half = Math.round(0.3 * RATE) + 8192
    const data = musicMono(f - half, 2 * half)
    if (!data) continue // ช่วงนี้ยังไม่ได้แยก
    chordBusy = true
    chordWorker.postMessage({ k, data, center: half }, [data.buffer])
    return
  }
}
/** คอร์ดพื้นฐาน (เมเจอร์/ไมเนอร์) — อ่านง่ายเวลาร้อง/เล่นกีตาร์ตาม และไม่แกว่งระหว่าง G / G7 / Gmaj7 */
const basic = (c) => (c ? { root: c.root, suffix: /^m(?!aj)/.test(c.suffix) ? 'm' : '' } : null)
const same = (a, b) => !!a && !!b && a.root === b.root && a.suffix === b.suffix
/** คอร์ดที่ช่อง k แบบนิ่ง: เสียงข้างมากของ 3 ช่องรอบๆ (k−1, k, k+1) */
function stableAt(k) {
  const v = [chordLine.get(k - 1), chordLine.get(k), chordLine.get(k + 1)].map(basic)
  if (same(v[0], v[1]) || same(v[1], v[2])) return v[1]
  if (same(v[0], v[2])) return v[0]
  return v[1]
}
/** ชื่อคอร์ดในแผ่นคอร์ด → ระดับเสียง 0–11 + เมเจอร์/ไมเนอร์ (เทียบกับตัวจับคอร์ดได้) */
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
function chordKey(name) {
  const m = /^([A-G])([#b]?)(m(?!aj))?/.exec(String(name || '').trim())
  if (!m) return null
  return ((PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12) + (m[3] ? 'm' : '')
}
const detKey = (c) => (c ? c.root + (c.suffix === 'm' ? 'm' : '') : null)
/** เลื่อนคีย์คอร์ด "9m" ไป s ครึ่งเสียง */
function shiftKey(key, sh) { const m = /^(\d+)(m?)$/.exec(String(key || '')); return m ? ((+m[1] + sh) % 12 + 12) % 12 + m[2] : null }
/** แผ่นคอร์ดต่างจากเสียงจริงกี่ครึ่งเสียง: ลองทั้ง 12 แบบ นับว่าคอร์ดในแผ่นไปตรงกับที่ได้ยินจริงใกล้ๆ (±1.5 วิ) กี่ตัว · ไม่ชัด = 0 */
let chShift = { sig: '', s: 0, hit: 0, tot: 0, h0: 0 }
function sheetChordShift() {
  const st = vstate, A = ocrAlign
  if (!st || !A || !A.items.length || !A.sig.includes('|' + st.vid + '|') || !chordLine.size) return 0
  const sig = A.sig + '|' + Math.floor(chordLine.size / 20)
  if (sig === chShift.sig) return chShift.s
  const cnt = new Array(12).fill(0)
  let tot = 0
  for (const x of A.items) {
    if (x.type !== 'line' || !x.chords || !x.chords.length || x.t == null || !(x.d > 0)) continue
    for (const c of x.chords) {
      const m = /^(\d+)(m?)$/.exec(String(chordKey(typeof c === 'string' ? c : c.name) || ''))
      if (!m) continue
      const tg = x.t + (c.pos || 0) * x.d, seen = new Set()
      for (let k = Math.floor((tg - 1.5) / CH_STEP); k <= Math.ceil((tg + 1.5) / CH_STEP); k++) {
        const b = stableAt(k)
        if (b && (b.suffix === 'm' ? 'm' : '') === m[2]) seen.add(((b.root - +m[1]) % 12 + 12) % 12)
      }
      if (seen.size) tot++
      for (const q of seen) cnt[q]++
    }
  }
  let best = 0
  for (let q = 1; q < 12; q++) if (cnt[q] > cnt[best]) best = q
  const second = Math.max(...cnt.filter((_, q) => q !== best))
  // ต้องชัด: ตรงอย่างน้อย 6 ตัว · มากกว่าคีย์ตามแผ่น (0) อย่างน้อย 3 ตัว และมากกว่าอันดับสอง 1.3 เท่า
  const sh = best !== 0 && cnt[best] >= 6 && cnt[best] >= cnt[0] + 3 && cnt[best] >= second * 1.3 ? best : 0
  chShift = { sig, s: sh, hit: cnt[sh], tot, h0: cnt[0] }
  return sh
}
/** หาจุดที่คอร์ด name เริ่มดังจริงใกล้เวลา tg (±win วิ) · ไม่เจอ = คืน null */
function snapChordTime(name, tg, win = 1.2) {
  const want = shiftKey(chordKey(name), sheetChordShift())
  if (!want || !chordLine.size) return null
  let best = null
  for (let k = Math.floor((tg - win) / CH_STEP); k <= Math.ceil((tg + win) / CH_STEP); k++) {
    const b = stableAt(k)
    if (!b || detKey(b) !== want) continue
    const a = stableAt(k - 1)
    if (a && same(a, b)) continue // ต้องเป็นจุดเริ่มของคอร์ดนี้
    const tt = k * CH_STEP
    if (best == null || Math.abs(tt - tg) < Math.abs(best - tg)) best = tt
  }
  return best
}
/** คอร์ดเหนือเนื้อร้องของบรรทัด: ขยับตำแหน่งตามเวลาที่ได้ยินจริง (pos = สัดส่วนในบรรทัด) */
function snapLineChords(line) {
  if (!line || !line.chords || !line.chords.length || !(line.d > 0)) return line && line.chords
  return line.chords.map((c) => {
    const ts = snapChordTime(c.name, line.t + c.pos * line.d, Math.min(1.2, line.d * 0.25))
    return ts == null ? c : Object.assign({}, c, { pos: Math.max(0, Math.min(0.97, (ts - line.t) / line.d)), snap: true })
  })
}
/** ท่อนดนตรี: เวลาเริ่มของแต่ละคอร์ด (จับจากเสียงได้ = ใช้ · ไม่ได้ = แบ่งเท่าๆ กัน) */
function instChordTimes(names, t0, t1) {
  const n = names.length, span = Math.max(0.5, t1 - t0), out = []
  for (let j = 0; j < n; j++) {
    const g = t0 + (span * j) / n
    const ts = j === 0 ? null : snapChordTime(names[j], g, Math.min(1.5, span / n * 0.6))
    out.push(ts != null && ts > (out[j - 1] ?? -1) ? ts : g)
  }
  return out
}
function paintChords() {
  const card = $('chordCard')
  card.hidden = !enabled || !S.chords
  if (card.hidden) return
  const t = mediaNow()
  const k0 = Math.floor(t / CH_STEP)
  const now = stableAt(k0)
  let next = null, inSec = 0
  // คอร์ดถัดไป = คอร์ดที่ต่างจากตอนนี้และอยู่ต่อเนื่องอย่างน้อย 2 ช่อง (1 วิ)
  for (let k = k0 + 1; k < k0 + 24; k++) {
    if (chordLine.get(k + 1) === undefined) break
    const a = basic(chordLine.get(k)), b = basic(chordLine.get(k + 1))
    if (a && same(a, b) && !same(a, now)) { next = a; inSec = k * CH_STEP - t; break }
  }
  const shift = S.key + S.cents / 100 // ปรับคีย์แล้ว ชื่อคอร์ดเลื่อนตามเสียงที่ได้ยิน
  $('chordNow').textContent = now ? transposeName(now, shift) : '–'
  $('chordNext').textContent = next ? transposeName(next, shift) : '–'
  $('chordIn').textContent = next ? 'อีก ' + Math.max(0, inSec).toFixed(1) + ' วิ' : ''
}

// ---------- น้องแมวเนื้อเพลง: เนื้อเพลง + คอร์ด บนจอวิดีโอ ----------
let lyr = { vid: null, lines: [], mode: '', asr: false, live: '' }
let lyrSig = ''
let lyrAt = 0
/** ใช้ได้เฉพาะเพลงที่แยกเสียงแล้ว: กำลังเล่นเสียง AI หรือมีเสียงที่แยกไว้รอบๆ ตำแหน่งที่เล่น */
function lyrReady(st) {
  if (!enabled || S.light || !st || !st.has || st.ad || (prep && !prep.soft && !prep.sepDone) || !(engine.ready || songOnDisk())) return false
  return playState === 'playing' || readyAhead(mediaNow(), 4) >= 4
}
/** คอร์ดตอนนี้ / ถัดไป (ใช้ตัวหาคอร์ดเดิม) */
function chordAtTime(t) {
  const c = stableAt(Math.floor(t / CH_STEP))
  return c ? transposeName(c, S.key + S.cents / 100) : ''
}
function chordInfo() {
  const t = mediaNow()
  const k0 = Math.floor(t / CH_STEP)
  const now = stableAt(k0)
  let next = null, inSec = 0
  for (let k = k0 + 1; k < k0 + 24; k++) {
    if (chordLine.get(k + 1) === undefined) break
    const a = basic(chordLine.get(k)), b = basic(chordLine.get(k + 1))
    if (a && same(a, b) && !same(a, now)) { next = a; inSec = k * CH_STEP - t; break }
  }
  const shift = S.key + S.cents / 100
  return { now: now ? transposeName(now, shift) : '', next: next ? transposeName(next, shift) : '', inSec }
}
// ---------- AI ถอดเนื้อเพลงจากเสียงร้องที่แยกแล้ว (ทำหลังแยกทั้งเพลงเสร็จ · บันทึกไว้กับเพลง) ----------
let aiLyr = { vid: null, status: '', rec: null, pct: 0, err: '', busy: false }
/** แยกครบทั้งเพลงแล้วหรือยัง (ใน RAM หรือบนดิสก์) */
function songAllDone(dur) {
  const B = engine.stems.block
  // ท้ายเพลง 2 วิสุดท้ายไม่นับ (ก้อนสุดท้ายที่ไม่เต็มวิมักไม่ได้บันทึก — วัดจริง: บันทึก 279 จาก 280 ก้อน แล้วระบบโหลด AI ใหม่ทั้งที่ไม่จำเป็น)
  const total = Math.ceil(Math.max(1, dur - 2) * RATE)
  for (let i = 0; i * B < total; i++) {
    const n = Math.min(B, total - i * B)
    if (!(engine.stems.has(i * B, n) || (disk.key && disk.saved.has(i)))) return false
  }
  return true
}
/** เสียงร้องโมโน 44.1 kHz ช่วง [from, to) วินาที — จาก RAM ถ้ามี ไม่งั้นอ่านจากดิสก์ */
async function readVocals(from, to) {
  const B = engine.stems.block
  const total = Math.ceil(to * RATE)
  const ch = engine.kind === 'karaoke' ? [0, 1] : [6, 7] // ช่องเสียงร้อง (คาราโอเกะ: ร้อง ซ/ข · 6 แทรค: ช่องที่ 7–8)
  const i0 = Math.floor(from), i1 = Math.ceil(to)
  const out = new Float32Array(Math.max(0, total - i0 * B))
  const fromDisk = []
  for (let i = i0; i < i1; i++) {
    const n = Math.min(B, total - i * B)
    if (n <= 0) break
    if (engine.stems.has(i * B, n)) {
      const [l, r] = engine.stems.read(i * B, n, ch)
      for (let k = 0; k < n; k++) out[(i - i0) * B + k] = (l[k] + r[k]) * 0.5
    } else if (disk.key && disk.saved.has(i)) fromDisk.push(i)
    else return null
  }
  if (fromDisk.length) {
    const items = await getBlocks(disk.key, engine.stems.channels, B, fromDisk)
    if (items.length !== fromDisk.length) return null
    for (const { idx, planes } of items) {
      const n = Math.min(B, total - idx * B)
      const l = planes[ch[0]], r = planes[ch[1]]
      for (let k = 0; k < n; k++) out[(idx - i0) * B + k] = (l[k] + r[k]) / 65536
    }
  }
  return out
}
function aiLyrTick(st) {
  // 📥 เตรียมเพลง + แยกครบแล้ว: ระหว่างโฆษณายาว (วัดจริง 22 พ.ย. โฆษณา 6.5 นาที) ให้ AI ฟังเนื้อจากเสียงที่บันทึกไว้ต่อได้ ไม่ต้องรอ
  if (st && st.ad && prepFor(st) && songOnDisk()) { const pd = (prepCur() || {}).dur || (vox.vid === st.vid ? vox.dur : 0); if (pd > 30) st = Object.assign({}, st, { ad: false, dur: pd, paused: true }) }
  if (aiLyr.busy && !aiLyr.force && S.autoSaver !== false && ram.ok && ram.free && ram.free < 250) { releaseAi(); aiLyr.busy = false; aiLyr.pct = 0; notice('🛡 RAM ทั้งเครื่องเหลือ ' + ram.free + ' MB — พัก AI ฟังเนื้อเพลงก่อน (กันจอค้าง) ฟังต่อเองเมื่อ RAM ว่าง', false) }
  if (aiLyr.busy && st && !st.paused && playState === 'playing' && !aiLyr.force && !aiLyr.doc && lyrNoRoom()) { releaseAi(); aiLyr.busy = false; aiLyr.pct = 0 } // เล่นอยู่ = ลื่นก่อน · ฟังต่อตอนหยุดวิดีโอ
  if ((!S.lyrics && !prepFor(st)) || !enabled || S.light || !st || !st.vid) { if ((!S.lyrics && !prepFor(st)) || !enabled) releaseAi(); return }
  if (aiLyr.vid !== st.vid) {
    const vid = st.vid
    aiLyr = { vid, status: 'checking', rec: null, pct: 0, err: '', busy: false }
    loadAiLyrics(vid).then((r) => {
      if (aiLyr.vid !== vid) return
      aiLyr.rec = r && Array.isArray(r.cov) ? r : null // ผลรุ่นเก่า (ฟังทั้งเพลง ไม่มี cov) ถือว่าครบทั้งเพลง
      if (r && !Array.isArray(r.cov)) aiLyr.rec = Object.assign({}, r, { cov: [[0, 1e9]] })
      aiLyr.status = 'ready'
    })
    return
  }
  if (prepFor(st)) {
    aiLyr.force = true // ตอนเตรียมเพลง: ข้ามเกณฑ์ปกติ แต่…
    if (!aiLyr.busy && !songAllDone(st.dur)) { aiLyr.why = 'รอแยกเสียงครบก่อน (ไม่ใช้การ์ดจอพร้อมกัน กันจอดับ)'; return }
    if (!aiLyr.busy && (press.lv >= 2 || (ram.ok && ram.free && ram.free < 350))) { aiLyr.why = 'RAM ไม่พอ รอก่อน'; return }
    if (aiLyr.busy && ram.ok && ram.free && ram.free < 150) { releaseAi(); aiLyr.busy = false; aiLyr.pct = 0; aiLyr.why = 'RAM เหลือ ' + ram.free + ' MB — พัก AI'; return }
  }
  // มีเนื้อจากเว็บแล้ว: ไม่ฟังใหม่ระหว่างใช้งาน (กินเครื่อง) แต่ผลที่ฟังไว้ตอนเตรียมเพลง ต้องโหลดมาใช้จับเวลา (เดิม return ก่อนโหลด → เตรียมไว้ก็ไม่ได้ใช้)
  if (hasWebSheet(st) && !prepFor(st) && !aiLyr.doc) { if (aiLyr.busy) { releaseAi(); aiLyr.busy = false; aiLyr.pct = 0 } return } // มีเนื้อ/คอร์ดจากเว็บ/รูปแล้ว = ไม่ต้องให้ AI ฟัง (จับเวลาจากเสียงร้องแทน)
  const W = (w) => { aiLyr.why = w; return true } // เหตุที่ AI ยังไม่ฟัง (ดูใน diag)
  if (aiLyr.status !== 'ready' || aiLyr.busy || !(st.dur > 0) || st.ad || (prep && !prep.soft && !prep.sepDone && !prepFor(st)) || !(engine.ready || songOnDisk())) { if (!aiLyr.busy) W('status:' + aiLyr.status + ' eng:' + engine.ready + ' disk:' + songOnDisk()); return }
  // เสียงที่แยกอยู่ต้องเป็นของคลิปนี้จริง (ตอนเปลี่ยนเพลง รหัสคลิปเปลี่ยนก่อนเสียงใหม่มาถึง)
  if (S.useCache && (disk.vid !== st.vid || disk.ms !== engine.ingest.activeMs)) { W('diskms'); return }
  if (!aiLyr.force && S.autoSaver !== false && ram.ok && ram.free && ram.free < 500) return // 🛡 RAM ทั้งเครื่องน้อย → ไม่โหลด AI ฟังเนื้อเพลง (~300 MB) กันเครื่องสลับลงดิสก์/จอดับ
  if (prep && !prep.soft && !prep.sepDone && !prepFor(st)) return // ใต้แมว: การ์ดจอ/แรมเป็นของตัวแยก (แยกเสร็จแล้วค่อยให้ AI ฟังเนื้อเพลง) (วัดจริง: AI ฟังเริ่มตอนรอ → โหลดโมเดลชนตอนเริ่มเล่น FPS ตกถึง 1)
  if (!st.paused && !aiLyr.force && !aiLyr.doc && (aiLyr.fpsHold || lyrNoRoom())) return // ระหว่างเล่น: เคยทำ FPS ตก หรือแรมเครื่องเหลือน้อย → ฟังต่อเฉพาะตอนหยุดวิดีโอ (ลื่นก่อน)
  // ช่วยกันทำงาน: AI ฟังเนื้อเพลงใช้การ์ดจอตอนที่ตัวแยกเสียงนำหน้าพอแล้ว (≥ 30 วิ) หรือวิดีโอหยุดอยู่ — ไม่แย่งจนเสียงสะดุด
  // ใต้แมว: เริ่มที่จุดเริ่มแยกพอดี (เดิมถอย 2 วิ → ช่วงก่อนจุดเริ่มไม่ได้แยกไว้ AI ไม่เริ่มเลย รอเปล่า 71 วิ)
  const underCat = !!(prep && prep.sepDone)
  const t = underCat ? Math.ceil(prep.startPos || 0) : prepFor(st) || aiLyr.doc ? 0 : mediaNow() // 📥 ตอนเตรียมเพลง: เติมช่วงที่ยังไม่ได้ฟังตั้งแต่ต้นเพลง (เดิมฟังแค่จากจุดที่เล่นไปข้างหน้า → ช่วงต้นที่ข้ามไปไม่เคยได้ฟัง)
  let p = nextGap(aiLyr.rec, underCat ? t : Math.max(0, t - 2))
  // 📥 ตอนเตรียมเพลง: ช่องแรกยังแยกเสียงไม่ครบ (เช่น ต้นเพลงที่เลยไปแล้ว) → ข้ามไปฟังช่องถัดไปที่แยกเสร็จแล้วก่อน ไม่ต้องรอจนเพลงจบ
  if (prepFor(st)) for (let k = 0; k < 12 && p < st.dur - 1; k++) { const L = Math.min(AI_WIN + 10, st.dur - p); if (readyAhead(p, L) >= L - 0.5) break; p = nextGap(aiLyr.rec, p + 10) }
  // ฟังล่วงหน้าไว้ 4 นาทีพอ · ถ้าแยกครบทั้งเพลงแล้ว (การ์ดจอว่าง) ฟังต่อไปจนจบเพลงเลย
  if (p >= st.dur - 1 || (p > t + 240 && !songAllDone(st.dur) && !prepFor(st) && !aiLyr.doc)) { W('p:' + Math.round(p) + '/' + Math.round(st.dur)); return }
  if (underCat && p >= Math.min(st.dur - 1, t + 90)) return // ใต้แมวฟังครบ 90 วิแรกแล้ว → ไม่รับงานใหม่ (วัดจริง: รับงานต่อตอนจบรอ แล้วทำต่อระหว่างเล่น 50 วิ FPS เหลือ 50–69)
  const len = Math.min(AI_WIN + 10, st.dur - p)
  if (readyAhead(p, len) < len - 0.5) { W('notsep p:' + Math.round(p) + ' ra:' + Math.round(readyAhead(p, len)) + '/' + Math.round(len)); return } // ช่วงนั้นยังแยกเสียงไม่ครบ
  if (!(st.paused || aiLyr.force || aiLyr.doc || readyAhead(t, 30) >= 30 || songAllDone(st.dur))) return
  const vid = st.vid
  aiLyr.busy = true
  aiLyr.pct = 0
  aiLyr.at = p
  transcribeRange({
    from: p, dur: st.dur,
    lang: /[฀-๿]/.test(st.title || '') ? 'thai' : null, // ชื่อคลิปเป็นไทย = เพลงไทย
    readVocals,
    onState: (x) => { if (aiLyr.vid === vid && x.pct != null) aiLyr.pct = x.pct },
  }).then((res) => mergeRange(vid, aiLyr.vid === vid ? aiLyr.rec : null, res)).then((rec) => {
    if (aiLyr.vid !== vid) return
    aiLyr.rec = rec
    aiLyr.err = ''
  }).catch((e) => {
    if (aiLyr.vid !== vid) return
    aiLyr.err = String((e && e.message) || e)
    aiLyr.failAt = performance.now()
  }).finally(() => {
    if (aiLyr.vid !== vid) return
    // ล้มเหลว → พัก 20 วิ ค่อยลองใหม่ (ไม่วนกินเครื่อง)
    if (aiLyr.err) setTimeout(() => { if (aiLyr.vid === vid) aiLyr.busy = false }, 20000)
    else aiLyr.busy = false
  })
}

/** เวลาต่อ 1 ช่วงของแต่ละขั้น (ดูว่าช้าตรงไหน) */
function stageText() {
  const s = engine.stage
  if (!s || s.gpu == null) return ''
  const r = (x) => (x == null ? '–' : Math.round(x))
  return ` · ต่อช่วง: เตรียม ${r(s.prep)} · การ์ดจอ ${r(s.gpu)} · ประกอบ ${r(s.ist != null && engine.kind === 'stems' ? s.ist : s.fin)} ms`
}

function lyrTick(st) {
  aiLyrTick(st)
  const btn = $('btnLyr')
  const ok = lyrReady(st)
  btn.classList.toggle('on', !!S.lyrics)
  btn.classList.toggle('ready', ok)
  // เปลี่ยนคลิป → ขอเนื้อเพลงใหม่
  if (S.lyrics && enabled && st && st.vid && lyr.vid !== st.vid) {
    lyr = { vid: st.vid, lines: [], mode: 'loading', asr: false, live: '' }
    toParent({ type: 'lyrics', cmd: 'get', vid: st.vid, tlang: S.transOn !== false ? S.transLang || 'th' : '' })
    lyrTr = { vid: null, lines: [] }; lyrTrLive = { vid: null, text: '' }
    liveLoad(st.vid)
  } else if ((!S.lyrics || !enabled) && lyr.vid) {
    toParent({ type: 'lyrics', cmd: 'off' })
    lyr = { vid: null, lines: [], mode: '', asr: false, live: '' }
  }
  let v = { show: false }
  if (S.lyrics && ok) {
    // เนื้อเพลงขึ้นก่อนร้อง 0.8 วิ (เจ้าของ 16 พ.ย.: "แปลไปก่อนคำพูด") — การไล่สียังตรงเวลาร้องจริง (นับจากเวลาวิดีโอในหน้า)
    const t = mediaNow() + 0.8
    let line = '', next = '', kara = null
    // เนื้อเพลงจาก AI (ฟังจากเสียงร้องจริง) มาก่อน · ยังไม่มี = ใช้คำบรรยายของ YouTube ไปก่อน
    const aiOn = aiLyr.vid === st.vid && covered(aiLyr.rec, t)
    const OA = ocrTimed(st)
    // ไม่มีเนื้อเพลงแหล่งอื่น (ไม่มี LRC/คำบรรยาย) → โชว์แผ่นคอร์ดทันทีที่จับเวลาจากเสียงร้องได้ 2 บรรทัด (เดิมต้อง 30% ของเพลง = จอว่างเกือบครึ่งเพลง · วัดจริง 20 พ.ย. คนใช่ที่ใกล้กัน)
    const otherLyr = !!((lrc.vid === st.vid && lrc.lines) || (lyr.vid === st.vid && lyr.mode === 'full' && lyr.lines.length))
    let fromImg = !!(OA && OA.matched + (OA.byVoice || 0) >= (otherLyr ? Math.max(2, OA.lines * 0.3) : 2)) // นับบรรทัดที่วางตามเสียงร้องจริงด้วย (เพลงไม่มีคำบรรยาย)
    // ล็อกแหล่งเนื้อเพลงต่อเพลง: เคยใช้แผ่นคอร์ดแล้ว ใช้ต่อไปตลอดเพลง (เดิมสลับไปมากับคำบรรยาย YouTube ทุกครั้งที่ตัวเลขขยับ = เนื้อร้องกระโดด 'ร่วน')
    if (fromImg) lyrSrcLock = st.vid; else if (lyrSrcLock === st.vid && OA && OA.lines) fromImg = true // จับเวลาได้พอ → ใช้เนื้อเพลงจากรูป
    const LRt = !fromImg ? lrcTimed(st) : null
    syncLoad(st.vid)
    const lrcT = !!(lrc.vid === st.vid && lrc.lines)
    // ความมั่นใจ: lrc = เวลาจากคนทำ · match = จับคู่คำบรรยาย YouTube · voice/guess = เดาจากเสียง/เกลี่ย
    usrLoad(st.vid)
    const UL = usrLyr.vid === st.vid && usrLyr.lines ? usrLyr.lines.map((x) => ({ t: x.t, d: x.d, s: x.s, conf: 'user' })) : null // ✏️ ที่เจ้าของแก้เอง ใช้ก่อนทุกแหล่ง
    const L0 = UL || fromImg ? (UL || OA.items.filter((x) => x.type === 'line').map((x) => ({ t: x.t, d: x.d, s: String(x.text || '').replace(/^\s*[*#]+\s*/, ''), chords: x.chords, conf: x.hit ? (lrcT ? 'lrc' : 'match') : x.voice ? 'voice' : 'guess' })))
      : LRt ? LRt.lines.map((x) => Object.assign({}, x, { conf: 'lrc' })) : aiOn ? aiLyr.rec.lines : lyr.mode === 'full' ? lyr.lines.map((x) => Object.assign({}, x, { conf: 'match' }))
      // ไม่มีแหล่งอื่นเลย (วัดจริง 20 พ.ย. ลั่นทม: LRC ไม่มั่นใจ → จอว่างทั้งเพลง) → ใช้ LRC + ค่าเลื่อนที่ดีที่สุดในช่วงที่เป็นไปได้ (ดีกว่าว่าง)
      : lrcGuess(st)
    lyrSrcNow = !(L0 && L0.length) ? '' : UL ? 'user' : fromImg ? 'sheet' : LRt ? 'lrc' : aiOn ? 'ai' : lyr.mode === 'full' ? 'yt' : 'guess' // แหล่งเนื้อเพลงที่โชว์ (ใช้เลือกวิธีแปลให้ตรงบรรทัด)
    lyrLast = { vid: st.vid, L: L0 }
    const L = syncApply(st.vid, L0)
    if (L && L.length) {
      let i = -1
      for (let j = 0; j < L.length && L[j].t <= t; j++) i = j
      // กันกระพริบ: บรรทัดที่อัดแน่น (ห่างกันไม่ถึง 0.9 วิ) โชว์บรรทัดเดิมให้ครบ 0.9 วิก่อนค่อยเปลี่ยน
      const nowMs = performance.now()
      if (lyrHold.vid === st.vid && i > lyrHold.i && lyrHold.i >= 0 && nowMs - lyrHold.at < 900 && L[i] && L[lyrHold.i] && L[i].t - L[lyrHold.i].t < 0.9) i = lyrHold.i
      if (i !== lyrHold.i || lyrHold.vid !== st.vid) lyrHold = { vid: st.vid, i, at: nowMs }
      const cur = i >= 0 ? L[i] : null
      const nxt = L[i + 1]
      // บรรทัดจบไปนานแล้ว (ช่วงดนตรี) → โชว์ ♪ กับบรรทัดที่จะมา
      // ตัดป้าย [เพลง] ออก · บรรทัดยาวโชว์เฉพาะท่อนที่กำลังร้อง (ท่อนละไม่เกิน 40 ตัว อ่านง่าย ไม่เละ)
      // ช่วงดนตรียาว (≥ 4 วิ) → นับถอยหลัง ● ● ● 3 วิสุดท้ายก่อนบรรทัดถัดไปขึ้น (ทีละ 1 วิ) · ไม่ดึงบรรทัดเก่ากลับมาโชว์
      const curEnd = cur ? cur.t + Math.max(cur.d, 1) + 1.5 : -1
      const gapLong = !!(nxt && nxt.t - (cur ? cur.t + Math.max(cur.d, 1) : 0) >= 4)
      const cdLeft = nxt ? nxt.t - 0.8 - mediaNow() : 99 // วินาทีก่อนบรรทัดถัดไปขึ้นจอ
      const cdOn = gapLong && S.lyrCount !== false && t > curEnd && cdLeft <= 3 && cdLeft > -0.2
      const showCur = !!cur && !cdOn && (t <= curEnd || (!!nxt && nxt.t - t < 1.5 && !gapLong))
      if (showCur && S.lyrView !== 'classic') {
        // คาราโอเกะ: ทั้งประโยค ≤ 2 แถว (ยาวกว่านั้นโชว์ทีละคู่ตามเวลาที่ร้อง) · ตัวใหญ่ = แถวสั้นลง
        // ไล่สีตามช่วงที่ร้องจริง (จากเสียงร้องที่แยกแล้ว) — คำบรรยาย YouTube มักให้ความยาวตายตัว ไล่สีเสร็จก่อนร้องจบ
        let curK = cur
        if (vox.vid === st.vid && vox.phr && vox.phr.length) {
          const ph = vox.phr.find((q) => q[0] <= cur.t + 0.5 && q[1] > cur.t + 0.3)
          if (ph) { const lim = nxt && nxt.t > cur.t ? nxt.t - cur.t : 1e9, d = Math.min(lim, ph[1] - cur.t); if (d >= 0.8) curK = Object.assign({}, cur, { d }) }
        }
        const k = karaokeLine(curK, t, Math.round(34 / Math.max(0.6, S.lyrScale || 1)))
        // คอร์ด: จากรูป (ตำแหน่งตามรูป เปลี่ยนคีย์ตามที่ตั้ง) หรือจากที่ระบบฟังเอง
        const snapped = cur.chords ? snapLineChords(cur) : null
        const imgCh = snapped ? snapped.map((c) => ({ pos: c.pos, name: transposeChord(c.name, S.key - (S.capo || 0)) })) : null
        kara = { rows: k.rows, t: k.t, d: k.d, kf: voiceKeyframes(st, k.t, k.d), chords: S.lyrChords === false ? [] : imgCh || chordsIn(chordAtTime, k.t, k.d) }
        lastKara = kara
        const T6 = tstFor(st.vid), lk = cur.t + '|' + k.t
        if (T6.kL !== lk) { T6.kL = lk; T6.lines++; if (kara.kf) T6.kf++ }
        if (snapped && T6.kC !== cur.t && mediaNow() >= cur.t) { T6.kC = cur.t; T6.ch += snapped.length; T6.chSnap += snapped.filter((c) => c.snap).length }
        line = k.rows.join(' ')
        next = nxt ? balancedRows(nxt.s, 60)[0] || '' : ''
      } else if (showCur) {
        const c = pickChunk(cur, t, 40)
        line = c.now || '♪'
        next = c.next || (nxt ? splitChunks(nxt.s, 40)[0] || '' : '')
      } else if (cdOn) {
        const left = Math.max(1, Math.min(3, Math.ceil(cdLeft)))
        line = Array(left).fill('●').join(' ')
        const T6 = tstFor(st.vid); if (T6.kI !== nxt.t) { T6.kI = nxt.t; T6.cd++ }
        next = nxt ? splitChunks(nxt.s, 40)[0] || '' : ''
      } else {
        line = '♪'
        next = nxt ? splitChunks(nxt.s, 40)[0] || '' : ''
      }
    } else if (lyr.mode === 'live' && !aiOn) {
      // คำบรรยายสดจากจอ YouTube: มักรวมหลายประโยค → โชว์ท่อนท้ายสุด (คำที่เพิ่งร้อง)
      const parts = splitChunks(lyr.live, 40)
      line = parts.length ? parts[parts.length - 1] : '♪'
    }
    const c = chordInfo()
    const aiNote = aiOn ? ''
      : aiLyr.busy && !aiLyr.err ? '🐱 AI กำลังฟังเนื้อเพลงช่วงนี้ ' + aiLyr.pct + '% — เสร็จแล้วเปลี่ยนเป็นเนื้อเพลงของ AI เอง'
      : aiLyr.err ? 'AI ฟังเนื้อเพลงไม่สำเร็จ (' + aiLyr.err.slice(0, 60) + ') — จะลองใหม่'
      : aiLyr.status === 'ready' ? '🐱 AI จะฟังเนื้อเพลงช่วงนี้ให้ เมื่อแยกเสียงล่วงหน้าพอ' : ''
    const ytNote = lyr.mode === 'loading' ? 'กำลังหาเนื้อเพลง…'
      : lyr.mode === 'none' ? 'คลิปนี้ไม่มีเนื้อเพลง (คำบรรยาย) ใน YouTube — น้องแมวโชว์คอร์ดให้อย่างเดียว'
      : lyr.asr ? 'เนื้อเพลงจากคำบรรยายอัตโนมัติของ YouTube อาจผิดบ้าง' : ''
    const lrcNote = lrc.vid === st.vid && lrc.lines ? '🎼 เวลาจาก LRCLIB' + (lrcAl.res && lrcAl.res.confident && lrcAl.res.offset ? ' · เลื่อนให้ตรงวิดีโอ ' + (lrcAl.res.offset > 0 ? '+' : '') + lrcAl.res.offset + ' วิ' + (lrcAl.res.why === 'wide' ? ' (ระบบค้นเพิ่มเอง)' : '') + ' · 🔎 ตรงเสียง ' + Math.round((lrcAl.res.hit / Math.max(1, lrcAl.res.n)) * 100) + '%' : '') : ''
    const curLine = L && L.length ? (() => { let k = -1; for (let j = 0; j < L.length && L[j].t <= t; j++) k = j; return k >= 0 ? L[k] : null })() : null
    const confTxt = curLine && curLine.conf ? ({ user: '✓ แก้โดยเจ้าของ', lrc: '✓ เวลาจากคนทำ', match: '● จับคู่คำบรรยาย', voice: '○ เดาจากเสียงร้อง', guess: lrcAl.res && lrcAl.res.why === 'novoc' ? '🔎 ระบบตรวจพบ: ไม่มีเสียงร้อง (ดนตรีล้วน) → เลื่อนตามอินโทร ' + (lrcAl.res.guess > 0 ? '+' : '') + lrcAl.res.guess + ' วิ' : lrcAl.res && lrcAl.res.why === 'kara' ? '○ คาราโอเกะ: เลื่อนตามอินโทร ' + (lrcAl.res.guess > 0 ? '+' : '') + lrcAl.res.guess + ' วิ' : '○ เกลี่ยเวลา' })[curLine.conf] : ''
    const syncTxt = sync.vid === st.vid && (sync.off || sync.anchors.length) ? '🕹 แก้เวลาแล้ว' : ''
    const note0 = !fromImg && lrcNote ? lrcNote : fromImg ? (lrcNote ? lrcNote + ' · ' : '') + (sheetOcrSrc === 'web' ? '🌐 เนื้อเพลงจากเว็บ' : sheetOcrSrc === 'paste' ? '📄 เนื้อเพลงที่วางเอง' : '📷 เนื้อเพลงจากรูป') + ' · 🎯 ตรงกับเสียง ' + matchInfo(OA).pct + '%' + (voxCovered(st) < Infinity && vox.chunks ? ' · กำลังจับจังหวะร้อง ' + Math.round((vox.doneN / vox.chunks.length) * 100) + '%' : '') : aiOn ? '' : [aiNote, ytNote].filter(Boolean).join(' · ')
    lyrInfoNote = [note0, confTxt, syncTxt].filter(Boolean).join(' · ') // ที่มาเนื้อเพลง/เวลา → โชว์ในแผง (รายการสถานะ) แทนบนวิดีโอ
    const note = '' // เจ้าของ 23 พ.ย.: ป้าย 'เวลาจาก LRCLIB · ตรงเสียง …' บนวิดีโอ ให้ย้ายไปไว้ในแผงกับเพื่อนมัน
    const qs = S.quotes || []
    const quote = qs.length ? qs[Math.floor(Date.now() / 10000) % qs.length] : ''
    // หน้า YouTube เรียบง่าย: มีคอร์ดเหนือคำร้องแล้ว (จากเว็บ/รูป) ไม่ต้องโชว์ป้ายคอร์ดใหญ่ซ้ำ — แผ่นคอร์ดเต็มอยู่ในแผง 📜
    if (S.lyrChords === false || (kara && kara.chords && kara.chords.length && fromImg)) { c.now = ''; c.next = '' }
    if (S.lyrNext === false) next = ''
    v = { show: true, kara, style: { only: !!S.lyrOnly, font: S.lyrFont || '', weight: S.lyrWeight || '', theme: S.ovTheme, icon: S.icon === 'custom' && !deco.icon ? 'cat' : S.icon, viz: S.vizStyle, vcol: S.vizCol || '', scale: S.lyrScale, color: S.lyrColor || '', hi: S.lyrHi || '', bg: !!lyrBg.has }, quote, chord: c.now, chordNext: c.next, chordIn: c.next ? 'อีก ' + Math.max(0, Math.round(c.inSec * 2) / 2).toFixed(1) + ' วิ' : '', line: line === '♪' && !(L && L.length) && lyr.mode !== 'live' ? '' : line, next, note, tr: (lastTr = (trApiFor = line && line !== '♪' ? line : '', trAt(st, mediaNow() + 0.3))) }
    if (next && lyrSrcNow && lyrSrcNow !== 'yt' && S.transOn !== false && S.trNet !== false) trApiLine(String(next)) // แปลบรรทัดถัดไปรอไว้
  }
  const sig = JSON.stringify(v)
  if (sig === lyrSig && performance.now() - lyrAt < 2000) return
  lyrSig = sig
  lyrAt = performance.now()
  toParent(Object.assign({ type: 'lyrview' }, v))
}

let viz = { an: null, src: null, buf: null }
// ---------- 🎸 วงดนตรีคนก้าน: ระดับเสียงต่อแทรค (หลังปุ่มปรับดัง = แทรคที่ปิดไว้ ตัวนั้นก็หยุดเล่น) ----------
// ทางออกของตัวเล่น: 0 กลอง · 1 เบส · 2 อื่นๆ · 3 ร้อง · 4 กีตาร์ · 5 เปียโน (คาราโอเกะมีแค่ 3 ร้อง กับ 2 ดนตรี)
const band = { an: null, buf: null, on: false, skip: 0 }
/** ระดับเสียงต่อแทรค 0–1 (หลังปุ่มปรับดังของผู้ใช้) · ใช้ร่วมกันระหว่างวงดนตรีกับไฮไลต์ */
function stemLevels() {
  if (!band.an) {
    band.an = player.gains.map((g) => { const a = ctx.createAnalyser(); a.fftSize = 256; g.connect(a); return a })
    band.buf = new Float32Array(256)
  }
  return band.an.map((a) => {
    a.getFloatTimeDomainData(band.buf)
    let e = 0
    for (let i = 0; i < band.buf.length; i++) e += band.buf[i] * band.buf[i]
    return Math.round(Math.min(1, Math.sqrt(Math.sqrt(e / band.buf.length)) * 1.6) * 100) / 100
  })
}
// ---------- ✨ ไฮไลต์อัตโนมัติ: ท่อนโซโล่ ดันเครื่องดนตรีที่เด่นขึ้น ----------
// แทรค: 0 กลอง · 1 เบส · 2 อื่นๆ · 3 ร้อง · 4 กีตาร์ · 5 เปียโน · ต้องเป็นแบบ 6 แทรค (คาราโอเกะไม่มีแทรคกีตาร์/กลองแยก)
const hlS = { sm: [0, 0, 0, 0, 0, 0], solo: -1, since: 0, on: false }
function highlightTick() {
  if (press.lv >= 1) return // เครื่องตึง = พักไฮไลต์อัตโนมัติ
  const want = S.hlOn !== false && enabled && player && player.hl && ctx && ctx.state === 'running' && playState === 'playing' && engine.kind === 'stems'
  if (!want) { if (hlS.on) { hlS.on = false; hlS.solo = -1; player && player.hl && player.setHighlight([0, 0, 0, 0, 0, 0]) } return }
  hlS.on = true
  const lv = stemLevels(), M = hlS.sm
  for (let i = 0; i < 6; i++) M[i] += (lv[i] - M[i]) * 0.25
  // โซโล่ = เสียงร้องเงียบ และเครื่องดนตรีหนึ่งดังเด่นกว่าตัวอื่นชัด ต่อเนื่อง ≥ 1.2 วิ
  let best = -1
  if (M[3] < 0.14) { for (const i of [4, 5, 0]) if (M[i] > 0.3 && (best < 0 || M[i] > M[best])) best = i; if (best >= 0 && M[best] < Math.max(...[0, 1, 2, 4, 5].filter((j) => j !== best).map((j) => M[j])) * 1.15) best = -1 }
  const now = performance.now()
  if (best !== hlS.cand) { hlS.cand = best; hlS.since = now }
  const solo = now - hlS.since > 1200 ? best : hlS.solo
  if (solo !== hlS.solo) {
    hlS.solo = solo
    const amt = S.hlAmt || 3, db = [0, 0, 0, 0, 0, 0]
    if (solo >= 0) db[solo] = amt
    player.setHighlight(db)
  }
}
/** 🛡 อัตโนมัติ: ภาพ < 35 FPS หรือ RAM < 300 MB → พักวง/การ์ดชั่วคราว · กลับมาเองเมื่อ ≥ 55 FPS และ RAM ≥ 500 MB (มีช่วงกันสลับไปมา) */
const bandAuto = { hidden: false, at: 0 }
function bandHealthy() {
  if (S.autoSaver === false) { bandAuto.hidden = false; return true }
  if (press.lv >= 1) { bandAuto.hidden = true; bandAuto.at = performance.now(); return false } // ทีมวัด 27 พ.ย.: ตึงแล้วงานตกแต่งยังวิ่ง → ปิดทันทีตั้งแต่ระดับ 1
  const fps = lastPerf && lastPerf.fps > 0 ? lastPerf.fps : 60, free = ram.ok && ram.free ? ram.free : 9999, now = performance.now()
  const cpu = ram.cpu >= 0 ? ram.cpu : 0
  if (!bandAuto.hidden && (fps < 35 || free < 300 || cpu >= 92) && now - bandAuto.at > 5000) { bandAuto.hidden = true; bandAuto.at = now }
  else if (bandAuto.hidden && fps >= 55 && free >= 500 && cpu < 80 && now - bandAuto.at > 8000) { bandAuto.hidden = false; bandAuto.at = now }
  return !bandAuto.hidden
}
function bandTick() {
  const want = S.bandOn !== false && bandHealthy() && enabled && player && ctx && ctx.state === 'running' && playState === 'playing'
  if (!want) { if (band.on) { band.on = false; toParent({ type: 'band', off: true }) } return }
  // ภาพสะดุด → ส่งครึ่งเดียว (15 ครั้ง/วิ) ให้การ์ดจอวาดวิดีโอก่อน
  if (lastPerf && lastPerf.fps > 0 && lastPerf.fps < 50 && (band.skip = (band.skip + 1) % 2)) return
  const lv = stemLevels()
  band.on = true
  toParent({ type: 'band', lv, now: vstate ? { title: cleanTitle(vstate.title || '').slice(0, 80), t: mediaNow(), d: vstate.dur || 0 } : null, st: { light: S.bandLight || 'party', color: S.bandColor || '#5eead4', scale: S.bandScale || 1.4, pos: S.bandPos || 'bl', card: S.cardOn !== false, labels: S.bandLabels !== false }, solo: hlS.solo })
}
let vizSkip = 0
function vizTick() {
  if (press.lv >= 1 && (vizSkip = (vizSkip + 1) % 3)) return // เครื่องตึง = คลื่นเพลงเหลือ 1 ใน 3
  if (!lyrSig || lyrSig === '{"show":false}' || !player || !ctx) return
  // ภาพสะดุด/แผงหน่วง → ส่งคลื่นเพลงครึ่งเดียว (10 ครั้ง/วิ) ให้การ์ดจอวาดวิดีโอก่อน (สมุดบั๊ก: คลื่นเพลง 4.4 วิ ต่อรอบรายงาน)
  if ((panelLag > 150 || (lastPerf && lastPerf.fps > 0 && lastPerf.fps < 50)) && (vizSkip = (vizSkip + 1) % 2)) return
  if (viz.src !== player.limiter) {
    if (!viz.an) { viz.an = ctx.createAnalyser(); viz.an.fftSize = 512; viz.an.smoothingTimeConstant = 0.6; viz.buf = new Uint8Array(viz.an.frequencyBinCount) }
    try { player.limiter.connect(viz.an) } catch { return }
    viz.src = player.limiter
  }
  viz.an.getByteFrequencyData(viz.buf)
  // 24 ย่านแบบลอการิทึม (ราว 90 Hz – 16 kHz) + เบส (90–280 Hz) ไว้จับจังหวะ
  const b = new Array(24)
  const lo = 1, hi = 170
  for (let i = 0; i < 24; i++) {
    const a = Math.floor(lo * Math.pow(hi / lo, i / 24)), z = Math.max(a + 1, Math.floor(lo * Math.pow(hi / lo, (i + 1) / 24)))
    let sum = 0
    for (let k = a; k < z; k++) sum += viz.buf[k]
    b[i] = Math.round((sum / (z - a)) / 2.55)
  }
  const bass = Math.round(((viz.buf[1] + viz.buf[2] + viz.buf[3]) / 3) / 2.55)
  toParent({ type: 'viz', b, bass })
}

// ---------- ตรวจอาการบนเครื่องจริง: ส่งตัวเลขสำคัญไปเก็บในช่องซ่อนบนหน้า YouTube ทุก 2 วิ ----------
/** คำสั่งจากโปรแกรมบนเครื่อง (ตรวจหาสาเหตุ): เปิด/ปิด · โหมด · ระดับ · น้องแมว */
function runCmd(c) {
  if (!c || typeof c !== 'object') return
  if (c.cmd === 'power' && !!c.on !== !!enabled) togglePower()
  else if (c.cmd === 'mode' && (c.v === 'karaoke' || c.v === 'stems')) { S.mode = c.v; refresh() }
  else if (c.cmd === 'level' && ['auto', 'fine', 'light'].includes(c.v)) setLevel(c.v)
  else if (c.cmd === 'lyrics') { S.lyrics = !!c.on; save() }
  else if (c.cmd === 'skip' && prep) prepSoft()
  else if (c.cmd === 'mix' && [1, 2, 3].includes(Number(c.v))) applyMix(Number(c.v)) // มิกซ์ด่วน (ทดสอบ)
  else if (c.cmd === 'lyrai') { if (!S.lyrics) { S.lyrics = true; save() } aiLyr.force = true; sheetSig = '' } // = ปุ่ม 🐱 ให้ AI ฟังเนื้อเพลงตอนนี้ (ทดสอบ)
  else if (c.cmd === 'ocr') runChordOcr(true) // = ปุ่ม 🔤 อ่านรูปเป็นแผ่นคอร์ด (ทดสอบ)
  else if (c.cmd === 'ocrfile' && /^dev-[\w.-]+\.png$/.test(String(c.path || ''))) fetch(chrome.runtime.getURL(c.path)).then((r) => r.blob()).then(chordImgSave) // ทดสอบด้วยรูปในโฟลเดอร์ส่วนเสริม
  else if (c.cmd === 'ocrdump') ocrNote = 'DUMP ' + JSON.stringify(sheetOcr.items.map((x) => (x.type === 'inst' ? '#' + x.label + ':' + x.chords.join(',') : x.text.slice(0, 12) + '[' + x.chords.map((c) => c.name).join(',') + ']'))) // ตรวจผลอ่าน (ทดสอบ)
  else if (c.cmd === 'chordweb') openChordWeb(true) // = ปุ่ม 🔎 หาคอร์ดในเว็บ (ทดสอบ)
  else if (c.cmd === 'chordimgtest') fetch(chrome.runtime.getURL('icons/logo.svg')).then((r) => r.blob()).then(chordImgSave) // ทดสอบการโชว์รูปบนวิดีโอ
  else if (c.cmd === 'sheet') { if (c.on === false) closeSheet(); else openSheet() } // เปิด/ปิดแผ่นคอร์ด (ทดสอบ)
  else if (c.cmd === 'stats') { if (c.on === false) closeStats(); else if (c.scroll != null) $('stBody').scrollTop = +c.scroll || 0; else openStats() } // เปิด/ปิดหน้าสถิติ (ทดสอบ)
  else if (c.cmd === 'np') { if (c.key) npKey(c.key, c.down !== false, false); else npRun(c.text) } // ทดสอบจอควบคุม Numpad
  else if (c.cmd === 'fx') { const pr = FX_PRESETS.find((x) => x.name === c.name || x.key === c.key); if (pr) fxApplyPreset(pr); else if (c.on != null) { S.fx.on = !!c.on; applyFx() } ocrNote = 'FX ' + S.fx.preset + ' on=' + S.fx.on + ' pre=' + (player && player.fxOut ? player.fxOut.gain.value.toFixed(2) : '-') } // ทดสอบชุดเสียง
  else if (c.cmd === 'seek' && Number.isFinite(+c.t)) toParent({ type: 'seek', t: Math.max(0, +c.t), play: true }) // ทดสอบ: ไปวินาทีที่ t
  else if (c.cmd === 'ttaddmany' && Array.isArray(c.items)) { let n = 0; for (const it of c.items) { const id = ttIdOf(it.url); if (!id) continue; n++; S.ttLinks = [...new Set([...(S.ttLinks || []), id])]; S.ttMeta = Object.assign({}, S.ttMeta || {}, { [id]: { title: String(it.title || '').slice(0, 70), author: String(it.author || '').slice(0, 30) } }); if (!nbList().some((x) => x.id === id)) nbList().push({ id, url: it.url, title: String(it.title || '').slice(0, 80), note: it.note || '', tags: nbTags(it.note || ''), added: Date.now(), plays: 0 }) } S.ttOn = true; save(); ttRender(); nbRender(); notice('🎵 เพิ่มเพลงคั่น ' + n + ' ลิงก์ (อยู่ในรายการเพลงคั่น + สมุดลิงก์)', false) } // เพิ่มหลายลิงก์ทีเดียว ไม่เล่น
  else if (c.cmd === 'ttremove' && Array.isArray(c.ids)) { S.ttLinks = (S.ttLinks || []).filter((x) => !c.ids.includes(x)); S.ttIdx = 0; save(); ttRender(); interQuickPaint() } // ลบลิงก์ทดสอบออกจากรายการ
  else if (c.cmd === 'ttsave' && typeof c.text === 'string') { $('ttQuick').value = c.text; $('ttQuickSave').click() } // ทดสอบ: วางลิงก์ + ⬇
  else if (c.cmd === 'ttadd' && typeof c.text === 'string') { $('ttQuick').value = c.text; $('ttQuickGo').click() } // ทดสอบ = วางลิงก์ในช่องหน้าแรก
  else if (c.cmd === 'ifiletest') interSelfTest().catch((e) => { interSelfTestInfo = 'ล้ม: ' + String((e && e.message) || e).slice(0, 80) })
  else if (c.cmd === 'ttshow') { if (!(inter.node || ttShown)) $('interQuick').click() } // ทดสอบ = กดปุ่ม 🎵 จริง (หยุดเพลงหลัก + เพลงคั่น)
  else if (c.cmd === 'tthide') { inter.manual = false; stopInterlude(); if (inter.manualPaused) { inter.manualPaused = false; toParent({ type: 'resume' }) } }
  else if (c.cmd === 'import' && typeof c.text === 'string') importLyricsText(c.text, 'ทดสอบ') // ทดสอบ: นำเข้าเนื้อเพลงเหมือนกด Ctrl+V
  else if (c.cmd === 'lrcdel' && vstate && vstate.vid) { chordImgDb('delete', '__lrc:' + vstate.vid); lrc = { vid: null, status: '', lines: null }; lrcAl = { sig: '', res: null }; lyrSig = ''; sheetSig = '' } // ทดสอบ: ลบเนื้อเพลงที่นำเข้า
  else if (c.cmd === 'tmpopt' && c.set && typeof c.set === 'object') { for (const k of ['lyrChords', 'lyrCount']) if (k in c.set) S[k] = !!c.set[k]; lyrSig = '' } // ทดสอบ: เปิดชั่วคราว ไม่บันทึก (รีโหลดแล้วกลับเป็นค่าของเจ้าของ)
  else if (c.cmd === 'chdump') { const st = vstate, A = ocrTimed(st), now = mediaNow(), r1 = (x) => Math.round(x * 10) / 10, det = []; for (let k = Math.floor((now - 15) / CH_STEP); k <= Math.ceil((now + 15) / CH_STEP); k++) { const b = stableAt(k); det.push(b ? detKey(b) : chordLine.has(k) ? '-' : '?') } ocrNote = 'CHDUMP ' + JSON.stringify({ now: r1(now), from: r1(Math.floor((now - 15) / CH_STEP) * CH_STEP), size: chordLine.size, key: S.key, capo: S.capo, det: det.join(' '), lines: A ? A.items.filter((x) => x.t != null && Math.abs(x.t - now) < 16).map((x) => [x.type === 'line' ? 'L' : 'I', r1(x.t), r1(x.d), (x.chords || []).map((c) => (typeof c === 'string' ? c : c.name + '@' + (c.pos != null ? Math.round(c.pos * 100) / 100 : '')) + '=' + chordKey(typeof c === 'string' ? c : c.name)).join(',')]) : null }) } // ทดสอบคอร์ด
  else if (c.cmd === 'lyrdump') { const st = vstate, A = ocrTimed(st), r1 = (x) => Math.round(x * 10) / 10; ocrNote = 'DUMP ' + JSON.stringify({ dur: st && st.dur, phr: vox.vid === (st && st.vid) && vox.phr ? vox.phr.map((p) => [r1(p[0]), r1(p[1])]) : null, voxDone: vox.doneN + '/' + (vox.chunks ? vox.chunks.length : 0), items: A ? A.items.map((x) => [x.type === 'line' ? 'L' : 'I', r1(x.t), r1(x.d), (x.text || x.label || '').slice(0, 22), x.hit ? 1 : 0, x.voice ? 1 : 0]) : null, matched: A && A.matched, byVoice: A && A.byVoice, yt: lyr.vid === (st && st.vid) ? lyr.lines.map((l) => [r1(l.t), r1(l.d || 0), String(l.s).slice(0, 22)]) : null }) } // ดูเวลาคำร้องทั้งหมด (ทดสอบ)
  else if (c.cmd === 'hardredo') hardRedo()
  else if (c.cmd === 'reloadpanel') location.reload() // รีโหลดเฉพาะแผง (วิดีโอเล่นต่อ มีเสียงต้นฉบับระหว่างรอ) — ใช้แทนรีโหลดทั้งส่วนเสริมเมื่อแก้แค่ panel.js
  else if (c.cmd === 'softreload') softReload() // ↻ ในแผง (ทดสอบผ่าน /api/cmd)
  else if (c.cmd === 'reload') { toParent({ type: 'reloadpage' }); setTimeout(() => { try { chrome.runtime.reload() } catch { /* หน้าจำลอง */ } }, 500) } // รีโหลดส่วนเสริมทันที (ไฟล์ใหม่บนดิสก์)
  else if (c.cmd === 'prepadd' && Array.isArray(c.vids)) prepAdd(c.vids.map((v) => (typeof v === 'string' ? { vid: v } : v)))
  else if (c.cmd === 'prepdump') engFetch('http://127.0.0.1:47800/api/diag', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ at: Date.now(), dump: 'prepq', items: (S.prepQ || []).filter((x) => x.st !== 'wait').map((x) => [x.vid, x.st, (x.title || '').slice(0, 40), x.why || '', x.tries || 0]) }) }).catch(() => {})
  else if (c.cmd === 'prepclear') { const names = [...new Set((S.prepQ || []).map((x) => x.artist).filter(Boolean).concat(S.artistNames || []))]; S.artistNames = names.slice(0, 80); S.prepQ = (S.prepQ || []).filter((x) => x.st === 'doing' && false); S.prepOn = false; toParent({ type: 'rate1' }); save(); prepRender(); refresh(); notice('📥 ล้างคิวเตรียมเพลงแล้ว (เก็บเป็นหน้าลิงก์แทน ไม่ให้หนักระบบ)', false) } // เจ้าของ 23 พ.ย.: คิวยาวให้เป็นลิงก์ อย่าเอาเข้าระบบ
  else if (c.cmd === 'prepgo') { S.prepOn = true; save(); prepRender() }
  else if (c.cmd === 'prepstop') { toParent({ type: 'rate1' }); S.prepOn = false; const cur = (S.prepQ || []).find((x) => x.st === 'doing'); if (cur) cur.st = 'wait'; save(); prepRender(); refresh() }
  else if (c.cmd === 'aldump' && vstate) { const st = vstate, r1 = (x) => Math.round(x * 10) / 10; engFetch('http://127.0.0.1:47800/api/diag', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ at: Date.now(), dump: 'al', vid: st.vid, dur: st.dur, cov: voxRange(st), lrcDur: lrc.meta && lrc.meta.dur, lrc: lrc.vid === st.vid && lrc.lines ? lrc.lines.map((x) => [r1(x.t), x.s]) : null, phr: vox.vid === st.vid && vox.phr ? vox.phr.map((p) => [r1(p[0]), r1(p[1])]) : null, chunks: vox.chunks ? Array.from(vox.chunks).join('') : '' }) }).catch(() => {}) } // ตรวจการเลื่อนเวลา LRC
  else if (c.cmd === 'goto' && /^[\w-]{11}$/.test(String(c.vid || ''))) toParent({ type: 'goto', vid: c.vid }) // ทดสอบหลายเพลงต่อกัน
}
/** ปุ่มตั้งค่าหน้าตา: เน้นตัวที่เลือก */
function paintLook() {
  for (const [box, key] of Object.entries({ ovThemeChips: 'ovTheme', iconChips: 'icon', vizChips: 'vizStyle' })) {
    document.querySelectorAll('#' + box + ' .chip').forEach((c) => c.classList.toggle('on', c.dataset.k === S[key]))
  }
  document.querySelectorAll('#lyrViewChips .chip').forEach((c) => c.classList.toggle('on', c.dataset.k === (S.lyrView || 'karaoke')))
  $('lyrChords').checked = S.lyrChords !== false
  $('lyrNext').checked = S.lyrNext !== false
  $('lyrPre').checked = S.lyrPre !== false
  $('lyrScale').value = Math.round((S.lyrScale || 1) * 100)
  $('lyrScaleTxt').textContent = Math.round((S.lyrScale || 1) * 100) + '%'
}
/** แรมทั้งเครื่องเหลือไม่พอให้ AI ฟังเนื้อเพลงทำงานพร้อมวิดีโอ
 *  วัดจริง 15 พ.ย.: AI ฟังระหว่างเล่น FPS เฉลี่ย 98 → 72 · เริ่มตอนแรมเหลือ 1,239 MB โหลดโมเดลแล้วแรมเหลือ 70 MB FPS ตกถึง 36 → ต้องเหลือ ≥ 2 GB */
const lyrNoRoom = () => !!(ram.free && ram.free < 2000)
// ---------- จำคำบรรยายสดพร้อมเวลา (เปิดเพลงเดิมครั้งหน้า เนื้อเพลงขึ้นก่อนร้อง) ----------
// คำบรรยายสดขึ้นตอนกำลังร้อง (ช้ากว่าเสียง ~0.8 วิ) และค่อยๆ ยาวขึ้นทีละคำ → รวมเป็นบรรทัดเดียวจนขึ้นประโยคใหม่
let liveRec = { vid: null, lines: [], dirty: false }
function liveRecord() {
  const st = vstate
  if (!st || !st.vid || st.ad || st.paused || playState !== 'playing') return
  if (liveRec.vid !== st.vid) liveSave(), (liveRec = { vid: st.vid, lines: [], dirty: false })
  const parts = splitChunks(lyr.live, 60)
  const txt = parts.length ? parts[parts.length - 1] : ''
  if (!txt) return
  const t = Math.max(0, mediaNow() - 0.8)
  const L = liveRec.lines
  const last = L[L.length - 1]
  if (last && (txt.startsWith(last.s) || last.s.startsWith(txt)) && t - last.t < 12) { if (txt.length > last.s.length) last.s = txt; last.d = Math.max(0.5, t - last.t + 0.8) }
  else { if (last) last.d = Math.max(0.5, Math.min(last.d || 3, t - last.t)); L.push({ t, d: 2, s: txt }) }
  liveRec.dirty = true
}
function liveSave() {
  if (!liveRec.vid || !liveRec.dirty || liveRec.lines.length < 3) return
  const key = 'liveLyr:' + liveRec.vid, lines = liveRec.lines.slice(0, 400)
  liveRec.dirty = false
  try {
    chrome.storage.local.get(key).then((r) => {
      const old = (r && r[key]) || []
      // เก็บรอบที่ได้บรรทัดมากกว่า (ฟังไม่ครบเพลงก็ไม่ทับของเดิมที่ครบกว่า)
      if (lines.length >= old.length) chrome.storage.local.set({ [key]: lines })
    })
  } catch { /* หน้าจำลอง */ }
}
setInterval(liveSave, 20000)
/** เพลงที่เคยเล่นแล้ว: ใช้คำบรรยายสดที่จำไว้เป็นเนื้อเพลงมีเวลา (ขึ้นก่อนร้องได้) */
function liveLoad(vid) {
  try {
    chrome.storage.local.get('liveLyr:' + vid).then((r) => {
      const L = r && r['liveLyr:' + vid]
      if (!Array.isArray(L) || L.length < 3 || lyr.vid !== vid || lyr.mode === 'full') return
      lyr.lines = L.slice().sort((a, b) => a.t - b.t)
      lyr.mode = 'full'
      lyr.fromLive = true
    })
  } catch { /* หน้าจำลอง */ }
}

// ---------- 🔎 คอร์ดจากเว็บ (เปิดหน้าเว็บจริงข้างจอ) + 📋 รูปคอร์ดที่ผู้ใช้แคปเอง ----------
/** ชื่อเพลงสำหรับค้น: ตัดเลขแจ้งเตือน วงเล็บ Official MV/Audio ฯลฯ */
function songQuery(title) {
  return cleanTitle(title)
    .replace(/[【\[(（「|][^】\])）」|]*(official|mv|audio|lyric|music video|ost|ver|version|live|4k|hd)[^】\])）」|]*[】\])）」|]?/gi, ' ')
    .replace(/\b(official|mv|audio|lyrics?|music video)\b/gi, ' ')
    .replace(/[|【】\[\]「」()（）]/g, ' ')
    .replace(/(^|\s)(feat|ft)\.?(?=\s)/gi, ' ')
    .replace(/\s*-\s*/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
}
/** แยกชื่อเพลง/ศิลปินจากชื่อคลิป: "ศิลปิน - เพลง [IN MY ROOM SESSION]" → { song, artist } */
function songParts(title) {
  const junk = /\b(in my room session|session|performance video|official video|official mv|visuali[sz]er|teaser|lyric video|live|cover|karaoke|remix|mv|m\/v)\b/gi
  // คลิปคาราโอเกะ: "คาราโอเกะ เพลง - ศิลปิน" → เพลงคือส่วนที่มีคำว่าคาราโอเกะ (วัดจริง 17 พ.ย.: ได้ชื่อศิลปินไปค้นแทน)
  const kara = /คาราโอเกะ|karaoke/i
  const t = cleanTitle(title || '').replace(/[[(（【「][^\])）】」]*[\])）】」]/g, ' ').replace(junk, ' ')
  let parts = t.split(/\s[-–—:]\s|\s*[|｜]\s*|\s\/{1,2}\s/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const th = (x) => /[\u0E00-\u0E7F]/.test(x)
  const ki = parts.findIndex((x) => kara.test(x))
  parts = parts.map((x) => x.replace(/คาราโอเกะ|karaoke/gi, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean)
  let song = parts.length > 1 ? parts[1] : parts[0] || '', artist = parts.length > 1 ? parts[0] : ''
  if (parts.length > 1 && th(parts[0]) && !th(parts[1])) { song = parts[0]; artist = parts[1] } // ชื่อไทยมักเป็นชื่อเพลง
  if (parts.length > 1 && ki === 0) { song = parts[0]; artist = parts[1] }
  song = song.replace(/(^|\s)(feat|ft)\b\.?.*$/i, '').trim()
  // ท้ายชื่อแบบ 'Ost.ชื่อซีรีส์' / 'เพลงประกอบละคร…' ไม่ใช่ชื่อเพลง (วัดจริง 20 พ.ย.: ค้นเว็บคอร์ดไม่เจอเพราะชื่อยาวเกิน)
  song = song.replace(/(^|\s)(o\.?s\.?t\b\.?|เพลงประกอบ).*$/i, '').trim() || song
  const first = artist.split(/\s+(?:x|&|และ|feat\.?|ft\.?|,)\s+/i)[0].trim()
  return { song, artist: first }
}
const normT = (x) => String(x || '').toLowerCase().replace(/\|.*$/, '').replace(/คอร์ดเพลง|คอร์ด|chords?|dochord(\.com)?/gi, '').replace(/[^\p{L}\p{N}]/gu, '')
/** หน้าเว็บเป็นเพลงเดียวกันไหม: ชื่อเพลง (ไม่นับช่องว่าง/เครื่องหมาย) อยู่ในชื่อหน้า หรือคล้ายกันมาก */
function songMatch(title, pageTitle) {
  const { song } = songParts(title)
  const a = normT(song), b = normT(pageTitle)
  if (!a || !b) return false
  if (b.includes(a)) return true
  return textSim(a, b.slice(0, a.length + 4)) >= 0.6
}
/** คำค้นทีละแบบ: เพลง+ศิลปิน → เพลงอย่างเดียว → ชื่อคลิปเต็ม */
function chordQueries(title) {
  const { song, artist } = songParts(title)
  return [...new Set([song && artist ? song + ' ' + artist : '', song, songQuery(title)].filter(Boolean))]
}
let chordWeb = { winId: null, tabId: null, forVid: null, qi: 0, fixed: '' }
/** ขนาด/ตำแหน่งหน้าต่างคอร์ดตามที่ตั้ง: ครึ่งจอขวา · 1/3 จอขวา · กลางจอ */
/** 🧩 เรียงข้างแผง: แผง | เพลงคั่น (ขวาบน) / คอร์ด (ใต้เพลงคั่น) — ตามภาพที่เจ้าของจัดเอง 21 พ.ย. · แผงชิดขวาจอ = วางทางซ้ายของแผงแทน */
let panelRect = null
/** ระดับซูมของแท็บ YouTube (หน้าเว็บซูม = พิกัด CSS ไม่ตรงจอ) */
let pageZoom = 0
async function zoomRefresh() { try { const t = await chrome.tabs.getCurrent(); if (t && t.id != null) pageZoom = (await chrome.tabs.getZoom(t.id)) || 0 } catch { pageZoom = 0 } }
zoomRefresh(); setInterval(zoomRefresh, 10000)
function toScreenRect(r) {
  if (!r || r.iw == null) return r || null
  let z = pageZoom > 0.2 && pageZoom < 5 ? pageZoom : (r.ow - 16) / r.iw // ไม่รู้ซูม → ประมาณจากความกว้างหน้าต่าง/หน้าเว็บ
  if (!(z > 0.2 && z < 5)) z = 1
  const bw = Math.max(0, (r.ow - r.iw * z) / 2) // ขอบหน้าต่าง
  return { x: Math.round(r.sx + bw + r.l * z), y: Math.round(r.sy + Math.max(0, r.oh - r.ih * z - bw) + r.t * z), w: Math.round(r.w * z), h: Math.round(r.h * z), z }
}
function dockRects() {
  if (!panelRect) return null
  const sw = screen.availWidth || 1366, sh = screen.availHeight || 768, sl = screen.availLeft || 0, st = screen.availTop || 0
  const IW = 440, IH = 330, CW = 540
  const right = panelRect.x + panelRect.w
  // ฝั่งขวาของแผงมีที่ ≥ 300 = วางขวาเสมอ (ย่อความกว้างให้พอดีจอ) แบบภาพที่เจ้าของจัด · ไม่พอค่อยวางซ้าย
  const avail = sl + sw - right, toRight = avail >= 300
  const iw = toRight ? Math.min(IW, avail) : IW, cw = toRight ? Math.min(CW, avail) : CW
  const x = toRight ? right : Math.max(sl, panelRect.x - Math.max(iw, cw))
  const top = Math.max(st, panelRect.y)
  const ctop = Math.min(st + sh - 200, top + IH + 6)
  return { inter: { left: Math.round(x), top: Math.round(top), width: iw, height: IH }, chord: { left: Math.round(x), top: Math.round(ctop), width: cw, height: Math.round(st + sh - ctop) } }
}
function cwRect() {
  const sw = screen.availWidth || 1366, sh = screen.availHeight || 768, lay = (S.cw && S.cw.layout) || 'half'
  const dk = lay === 'dock' ? dockRects() : null
  if (dk) return { W: dk.chord.width, L: dk.chord.left, sw, sh, T: dk.chord.top, H: dk.chord.height }
  const W = lay === 'third' ? Math.round(sw / 3) : lay === 'center' ? Math.round(sw * 0.5) : lay === 'keep' ? 520 : Math.round(sw / 2)
  const L = lay === 'center' ? Math.round((sw - W) / 2) : sw - W
  return { W, L, sw, sh, T: 0, H: sh }
}
function cwPlace(front) {
  if (chordWeb.winId == null || !S.cw || S.cw.layout === 'keep') { if (front && chordWeb.winId != null) chrome.windows.update(chordWeb.winId, { focused: true }).catch(() => {}); return }
  if (S.cw.layout === 'full') { chrome.windows.update(chordWeb.winId, Object.assign({ state: 'maximized' }, front ? { focused: true } : {})).catch(() => {}); return } // เต็มจอ: เห็นคอร์ดทั้งเพลง (เสียงยังเล่นจากแท็บ YouTube)
  const { W, L, T, H } = cwRect()
  chrome.windows.update(chordWeb.winId, Object.assign({ state: 'normal', width: W, height: H, left: L, top: T }, front ? { focused: true } : {})).catch(() => {})
}
/** ในหน้าคอร์ด: เลื่อนไปที่คอร์ดเลย (ข้ามเมนู/รูปด้านบน) · คืน true เมื่อเจอส่วนคอร์ด */
function cwScrollToChord() {
  const box = document.querySelector('.single-entry-content-cord') || document.querySelector('.entry-content')
  if (!box) return false
  const head = document.querySelector('h1') || box
  const y = Math.max(0, Math.min(head.getBoundingClientRect().top, box.getBoundingClientRect().top) + window.scrollY - 8)
  window.scrollTo({ top: y, behavior: 'instant' })
  return true
}
/** หน้าคอร์ดโหลดเสร็จ → ซูมตัวหนังสือ + เลื่อนไปที่คอร์ด (ทำครั้งเดียวต่อหน้า · ลองซ้ำจนหน้าโหลดเสร็จ) */
async function cwFixTick() {
  if (chordWeb.tabId == null || !S.cw) return
  let tab
  try { tab = await chrome.tabs.get(chordWeb.tabId) } catch { return }
  // ไม่ต้องรอโหลดครบ (โฆษณา/รูปช้า) — เจอส่วนคอร์ดเมื่อไหร่จัดเลย · โหลดครบแล้วจัดซ้ำอีกครั้ง (รูปด้านบนดันหน้าเลื่อน)
  if (!tab || !/dochord\.com\/\d+/.test(tab.url || '')) return
  const key = tab.url + (tab.status === 'complete' ? '#done' : '')
  if (chordWeb.fixed === key || chordWeb.fixed === tab.url + '#done') return
  if (chordWeb.zoomFor !== tab.url) { try { await chrome.tabs.setZoom(chordWeb.tabId, Number(S.cw.zoom) || 0.9); chordWeb.zoomFor = tab.url } catch { /* บางหน้าซูมไม่ได้ */ } }
  let ok = true
  if (S.cw.scroll) { try { const r = await chrome.scripting.executeScript({ target: { tabId: chordWeb.tabId }, func: cwScrollToChord }); ok = !!(r && r[0] && r[0].result) } catch { ok = false } }
  if (!ok) return
  if (chordWeb.fixed !== tab.url && chordWeb.fixed !== key) {
    // เช็คทันทีว่าหน้านี้เป็นเพลงที่เปิดอยู่ไหม
    const st = vstate
    if (st && st.title) notice(songMatch(st.title, tab.title) ? '🌐 ✓ หน้าคอร์ดตรงกับเพลงนี้ — กำลังอ่านคอร์ดและจับเวลา' : '🌐 ⚠ หน้าคอร์ดนี้อาจไม่ใช่เพลงที่เปิด (' + String(tab.title || '').replace(/\s*\|.*$/, '').slice(0, 36) + ') — ค้นใหม่ให้อัตโนมัติ', false)
  }
  chordWeb.fixed = key
}
setInterval(() => profRun('จัดหน้าคอร์ด', cwFixTick), 400)
/** ในหน้าคอร์ด: ไฮไลต์บรรทัดที่ i แล้วเลื่อนให้อยู่กลางจอ · บรรทัดก่อนหน้าจางลงนิด (รู้ว่าร้องไปแล้ว) */
function cwHighlight(i, frac) {
  const box = document.querySelector('.single-entry-content-cord') || document.querySelector('.entry-content')
  if (!box) return false
  const els = []
  for (const p of box.querySelectorAll('p')) {
    let text = '', ch = 0
    for (const n of p.childNodes) { if (n.nodeType === 3) text += n.textContent; else if (n.classList && n.classList.contains('c_chord')) ch++; else text += n.textContent || '' }
    text = text.replace(/\s+/g, ' ').trim()
    const sec = /^(INTRO|INSTRU|INSTRUMENTAL|SOLO|OUTRO|ENDING|HOOK)\b/i.test(text)
    if (sec || (!text.replace(/[|:()\d\sTimes]/gi, '') && ch) || text) els.push(p)
  }
  if (!document.getElementById('stem-hl-style')) {
    const st = document.createElement('style'); st.id = 'stem-hl-style'
    st.textContent = '.stem-hl{background:rgba(250,204,21,.38)!important;border-radius:8px;box-shadow:0 0 0 4px rgba(250,204,21,.55);transition:background .25s}.stem-hl-past{opacity:.5;transition:opacity .4s}.stem-hl.stem-hl-inst{background:rgba(239,68,68,.18)!important;box-shadow:0 0 0 4px rgba(239,68,68,.6)}.stem-ch-on{color:#ef4444!important;font-weight:800}'
    document.head.appendChild(st)
  }
  els.forEach((e, k) => { e.classList.toggle('stem-hl', k === i); e.classList.toggle('stem-hl-past', k < i) })
  const el = els[i]
  if (!el) {
    // ก่อนถึงบรรทัดแรก (เล่นซ้ำ/เลื่อนกลับต้นเพลง): ล้างไฮไลต์ + เลื่อนกลับต้นหน้า (เดิมค้างที่ท้ายเพลง)
    document.querySelectorAll('.stem-ch-on').forEach((c) => c.classList.remove('stem-ch-on'))
    if (i < 0 && els[0]) els[0].scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' })
    return false
  }
  // ท่อนดนตรี (INTRO/INSTRU/SOLO): กรอบแดง + คอร์ดเปลี่ยนเป็นสีแดงทีละตัวตามเวลาที่เล่น
  document.querySelectorAll('.stem-ch-on').forEach((c) => { if (!el.contains(c)) c.classList.remove('stem-ch-on') })
  const raw = el.textContent.replace(/\s+/g, ' ').trim()
  const inst = /^(INTRO|INSTRU|INSTRUMENTAL|SOLO|OUTRO|ENDING|HOOK)\b/i.test(raw) || !raw.replace(/[A-G][#b]?(m|maj|min|sus|dim|aug|add)?\d*(\/[A-G][#b]?)?/g, '').replace(/[|:()\d\s]|times?/gi, '')
  els.forEach((e) => e.classList.remove('stem-hl-inst'))
  if (inst) {
    el.classList.add('stem-hl-inst')
    const cs = [...el.querySelectorAll('.c_chord')]
    const k = Math.min(cs.length - 1, Math.floor(Math.max(0, Math.min(0.999, frac || 0)) * cs.length))
    cs.forEach((c, j) => c.classList.toggle('stem-ch-on', j <= k))
  }
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' })
  return true
}
let cwFollow = { i: -2, vid: null }
async function cwFollowTick() {
  const st = vstate
  if (!S.cw || S.cw.follow === false || chordWeb.tabId == null || !st || !st.vid || chordWeb.forVid !== st.vid || st.ad) return
  if (sheetOcrSrc !== 'web' || sheetOcr.vid !== st.vid) return
  const A = ocrTimed(st)
  if (!A || !A.items.length) return
  const t = mediaNow() // ตรงเวลาร้องจริง (เจ้าของ 18 พ.ย.: ไฮไลต์ไปก่อนเสียง)
  let i = -1
  for (let k = 0; k < A.items.length; k++) { const x = A.items[k]; if (x.t == null) continue; if (x.t + syncShift(st.vid, x.t) <= t) i = k; else break }
  if (cwFollow.vid !== st.vid) cwFollow = { i: -2, vid: st.vid }
  if (i < 0 && A.items[0] && A.items[0].type !== 'line') i = 0 // ยังไม่ถึงคำแรก = อยู่ในอินโทร
  let frac = 0
  if (i >= 0) { const x = A.items[i], nx = A.items.slice(i + 1).find((y) => y.t != null); const st0 = i === 0 && x.type !== 'line' ? 0 : x.t; const end = nx ? nx.t : x.t + (x.d || 4); frac = (t - st0) / Math.max(0.5, end - st0) }
  const isInst = i >= 0 && A.items[i].type !== 'line'
  if (isInst && A.items[i].chords && A.items[i].chords.length > 1) {
    const x = A.items[i], nx = A.items.slice(i + 1).find((y) => y.t != null)
    const t0 = i === 0 ? 0 : x.t + syncShift(st.vid, x.t), t1 = nx ? nx.t + syncShift(st.vid, nx.t) : t0 + (x.d || 4)
    const names = x.chords.map((c) => (typeof c === 'string' ? c : c.name))
    const times = instChordTimes(names, t0, t1)
    { const T6 = tstFor(st.vid); if (T6.kInst !== i + '|' + Math.round(t0 * 10)) { T6.kInst = i + '|' + Math.round(t0 * 10); T6.inst += names.length - 1; for (let q = 1; q < times.length; q++) if (Math.abs(times[q] - (t0 + ((t1 - t0) * q) / names.length)) > 0.01) T6.instSnap++ } }
    let j = 0
    for (let q = 0; q < times.length; q++) if (times[q] <= t) j = q
    frac = (j + 0.5) / names.length // ให้หน้าเว็บไล่ถึงคอร์ดที่ j
  }
  const step = isInst ? Math.floor(frac * 16) : 0 // ท่อนดนตรี: อัปเดตทีละช่วงเพื่อไล่คอร์ดสีแดง
  if (i === cwFollow.i && step === cwFollow.step) return
  cwFollow.i = i; cwFollow.step = step // i = −1 (ก่อนบรรทัดแรก) ก็ส่ง → หน้าคอร์ดล้างไฮไลต์เก่าเมื่อเล่นซ้ำ
  chrome.scripting.executeScript({ target: { tabId: chordWeb.tabId }, func: cwHighlight, args: [i, frac] }).catch(() => {})
}
setInterval(() => profRun('ตามเพลงในหน้าคอร์ด', cwFollowTick), 500)
/** 🎵 คลิปนี้ไม่ใช่เพลงแน่ๆ (หมวด/ชื่อ/ช่อง) → ไม่เปิดเว็บ ไม่ค้นเนื้อเพลง (แจ้งครั้งเดียวต่อคลิป) */
let musicMemo = { k: '', r: null }, musicNoted = ''
function musicInfo(st) {
  const k = st ? st.vid + '|' + (st.genre || '') + '|' + (st.channel || '') + '|' + (st.title || '') : ''
  if (musicMemo.k !== k) musicMemo = { k, r: st ? musicOf({ title: st.title, genre: st.genre, channel: st.channel, dur: st.dur }) : { music: null, why: '' } }
  return musicMemo.r
}
function notMusic(st) {
  const r = musicInfo(st)
  if (r.music !== false) return false
  if (musicNoted !== st.vid) { musicNoted = st.vid; notice('🎬 คลิปนี้ไม่ใช่เพลง (' + r.why + ') — ไม่เปิดเว็บหาคอร์ด/เนื้อเพลง · อยากหาเองกด 🔎', false) }
  return true
}
async function openChordWeb(force) {
  const st = vstate
  if (!st || !st.vid || !st.title) { notice('เปิดคลิปเพลงก่อน แล้วค่อยกดหาคอร์ด', false); return }
  if (!force && notMusic(st)) return
  // 🛡 RAM ทั้งเครื่องน้อยมาก → ไม่เปิดหน้าคอร์ดเอง (หน้าเว็บคอร์ด+โฆษณากินหลายร้อย MB · วัดจริง 21 พ.ย.: RAM ต่ำสุด 7–28 MB ตอนทดสอบ) · กดเปิดเองได้
  if (!force && S.autoSaver !== false && ram.ok && ram.free && ram.free < 300) { notice('🛡 RAM ทั้งเครื่องเหลือ ' + ram.free + ' MB — ยังไม่เปิดหน้าคอร์ดเอง (กันจอค้าง) · กด 🎸 เปิดเองได้', false); return }
  if (!titleOk(st)) return // ชื่อยังเป็นของเพลงก่อน → ค้นแล้วได้เพลงเก่า
  if (!force && chordWeb.forVid === st.vid) return
  if (chordWeb.forVid !== st.vid) chordWeb.qi = 0 // เพลงใหม่ = เริ่มคำค้นแบบแรก
  chordWeb.forVid = st.vid
  chordWeb.openedAt = performance.now()
  const qs = chordQueries(st.title)
  const qText = qs[Math.min(chordWeb.qi, qs.length - 1)]
  const listOnly = chordWeb.qi >= qs.length // ค้นครบทุกแบบแล้วไม่ตรง → เปิดรายการผลค้นหาให้เลือกเอง
  // ค้นผ่าน Google เฉพาะเว็บ dochord (หน้าค้นหาของ dochord เองขึ้นหน้าขาว — ติดด่านตรวจของเว็บ) · ผู้ใช้กดเลือกเพลงเอง
  // เปิดหน้าคอร์ดเพลงนั้นเลย (ผลแรก) — DuckDuckGo ขึ้นต้นด้วย "\\" = ไปผลแรกทันที · ไม่ตรงเพลง กด ← กลับไปเลือกเองได้
  const url = 'https://duckduckgo.com/?q=' + encodeURIComponent((listOnly ? '' : '\\') + qText + ' คอร์ด site:dochord.com')
  const { W, L, sw, sh, T, H } = cwRect()
  // แผงโหลดใหม่ (เปลี่ยนเพลง) ลืมหน้าต่างเดิม → หาหน้าต่างเล็ก (popup) ที่เปิดค้างไว้มาใช้ซ้ำ ไม่เปิดซ้อน
  if (chordWeb.winId == null) {
    try {
      const ws = await chrome.windows.getAll({ windowTypes: ['popup'], populate: true })
      const w0 = ws.find((w) => w.id !== ttPop.win && w.tabs && w.tabs.length && !w.tabs.some((t) => /tiktok\.com|stem_inter=1/.test(t.url || t.pendingUrl || ''))) // ไม่หยิบหน้าต่างเพลงคั่น
      if (w0) { chordWeb.winId = w0.id; chordWeb.tabId = w0.tabs[0].id }
    } catch { /* ไม่เป็นไร */ }
  }
  try {
    if (chordWeb.tabId != null) {
      await chrome.tabs.update(chordWeb.tabId, { url })
      chordWeb.fixed = ''
      cwPlace(force || (S.cw && S.cw.front))
      return
    }
  } catch { chordWeb.tabId = null }
  try {
    // หน้าต่าง YouTube เต็มจอจะบังหน้าคอร์ด → ย่อหน้าต่าง YouTube ให้เหลือฝั่งซ้าย หน้าคอร์ดอยู่ฝั่งขวา (เห็นพร้อมกัน)
    try {
      const me = await chrome.windows.getCurrent()
      if (me && me.id != null && !['center', 'keep', 'full', 'dock'].includes(S.cw.layout)) await chrome.windows.update(me.id, { state: 'normal', left: 0, top: 0, width: Math.max(640, L), height: sh })
    } catch { /* ย่อไม่ได้ก็ไม่เป็นไร */ }
    const w = await chrome.windows.create({ url, type: 'popup', width: W, height: H, left: L, top: T, focused: true })
    chordWeb.winId = w.id
    chordWeb.fixed = ''
    if (S.cw && S.cw.layout === 'full') cwPlace(true)
    else chrome.windows.update(w.id, { state: 'normal', width: W, height: H, left: L, top: T }).catch(() => {}) // Edge บางทีเปิดหน้าต่างเต็มจอ → บังคับขนาด
    chordWeb.tabId = w.tabs && w.tabs[0] ? w.tabs[0].id : null
    chrome.windows.onRemoved.addListener((id) => { if (id === chordWeb.winId) chordWeb = { winId: null, tabId: null, forVid: null } })
  } catch (e) { notice('เปิดหน้าคอร์ดไม่ได้: ' + String((e && e.message) || e).slice(0, 60), true) }
}
// ---------- 🌐 อ่านคอร์ดจากหน้าเว็บที่เปิดอยู่ (หน้าต่างคอร์ดของผู้ใช้) ----------
// dochord: บรรทัด = p.cv-th · คอร์ด = span.c_chord (data-std = คีย์ต้นฉบับ) แทรกตรงตัวอักษรที่เปลี่ยนคอร์ด
function readDochordPage() {
  const box = document.querySelector('.single-entry-content-cord') || document.querySelector('.entry-content')
  if (!box) return null
  const out = []
  for (const p of box.querySelectorAll('p.cv-th, p')) {
    let text = '', chords = []
    for (const n of p.childNodes) {
      if (n.nodeType === 3) text += n.textContent
      else if (n.classList && n.classList.contains('c_chord')) chords.push({ at: text.length, name: n.getAttribute('data-std') || n.textContent.trim() })
      else text += n.textContent || ''
    }
    text = text.replace(/\s+/g, ' ').trim()
    const sec = /^(INTRO|INSTRU|INSTRUMENTAL|SOLO|OUTRO|ENDING|HOOK)\b/i.exec(text)
    if (sec || (!text.replace(/[|:()\d\sTimes]/gi, '') && chords.length)) {
      const times = /\(?\s*(\d+)\s*times?\s*\)?/i.exec(text)
      out.push({ type: 'inst', label: sec ? sec[1].toUpperCase() : '', chords: chords.map((c) => c.name), times: times ? Number(times[1]) : 0 })
    } else if (text) {
      const L = Math.max(1, text.length)
      out.push({ type: 'line', text, chords: chords.map((c) => ({ pos: Math.min(0.95, c.at / L), name: c.name })) })
    }
  }
  return { title: document.title, url: location.href, items: out }
}
/** ปิดหน้าต่างโฆษณาที่บังหน้าคอร์ด (เจ้าของอนุญาต 17 พ.ย.) — กดเฉพาะปุ่ม "ปิด/Close/✕" ของกล่องที่ลอยทับหน้า ไม่กดตัวโฆษณา */
// (เลิกกดปิดโฆษณาบนหน้า dochord ให้เอง — 21 พ.ย. เว็บขึ้นหน้าเตือน "ตรวจพบตัวบล็อกโฆษณา" · เจ้าของ: อย่าไปยุ่งกับโฆษณา ปิดเองได้)
let webRead = { vid: null, tries: 0, at: 0 }
/** หน้าต่างคอร์ดเปิดเพลงนี้แล้ว → อ่านคำร้อง/คอร์ด มาทำแผ่นคอร์ด (ลองซ้ำจนหน้าโหลดเสร็จ ไม่เกิน ~25 วิ) */
async function webReadTick() {
  const st = vstate
  if (!st || !st.vid || chordWeb.tabId == null || chordWeb.forVid !== st.vid || !titleOk(st)) return
  if (webRead.vid === st.vid && (webRead.done || webRead.tries > 16)) return
  if (sheetOcr.vid === st.vid && sheetOcr.items.length && sheetOcrSrc === 'web') { webRead = { vid: st.vid, done: true, tries: 0, at: 0 }; return }
  if (performance.now() - webRead.at < 1500) return
  if (webRead.vid !== st.vid) webRead = { vid: st.vid, tries: 0, at: 0 }
  webRead.at = performance.now(); webRead.tries++
  let res = null
  try {
    const r = await chrome.scripting.executeScript({ target: { tabId: chordWeb.tabId }, func: readDochordPage })
    res = r && r[0] && r[0].result
  } catch { return } // ยังไม่ใช่หน้า dochord (กำลังค้น/โหลด)
  if (!res || !res.items || res.items.filter((x) => x.type === 'line').length < 4) return
  // หน้าเว็บต้องเป็นเพลงเดียวกัน (ชื่อเพลงต้องอยู่ในชื่อหน้า) — วัดจริง 17 พ.ย.: เปิด "อย่ามากกว่าฉันก็พอ" ได้หน้า "อ่วยคืน"
  if (!songMatch(st.title, res.title)) {
    const qs = chordQueries(st.title)
    if (chordWeb.qi < qs.length) {
      chordWeb.qi++
      webRead = { vid: st.vid, tries: 0, at: performance.now() + 1500 }
      notice(chordWeb.qi < qs.length ? '🌐 หน้าที่เจอไม่ใช่เพลงนี้ (' + String(res.title).replace(/\s*\|.*$/, '').slice(0, 40) + ') — ค้นใหม่ด้วยคำอื่น…' : '🌐 ค้นอัตโนมัติไม่เจอเพลงนี้ — กดเลือกเพลงที่ถูกในหน้าต่างคอร์ด ระบบอ่านให้เอง', false)
      openChordWeb(true)
    } else webRead.tries = 0 // รอผู้ใช้กดเลือกเพลงในหน้าต่าง แล้วอ่านใหม่
    return
  }
  webRead.done = true
  const v = (await chordImgDb('get', st.vid)) || {}
  res.items = res.items.filter((x) => x.type !== 'line' || cleanLyrics([x.text]).length) // ตัดปุ่ม/ป้าย/เครดิตที่ติดมา
  v.ocr = res.items; v.src = 'web'; v.url = res.url; v.pageTitle = res.title; v.at = v.at || Date.now()
  await chordImgDb('put', st.vid, v)
  sheetOcr = { vid: st.vid, items: res.items }; sheetSig = ''; sheetOcrSrc = 'web'
  const n = res.items.filter((x) => x.type === 'line').length
  notice('🌐 อ่านคอร์ดจากหน้าเว็บแล้ว ' + n + ' บรรทัด (ตรงตามเว็บ) — จับเวลาให้ตรงเสียงอัตโนมัติ', false)
  // เจ้าของ 17 พ.ย.: ไม่ต้องให้ AI ฟังเนื้อร้อง — ใช้เนื้อ/คอร์ดจากเว็บ แล้วจับเวลาให้ตรงเสียงร้องที่ตัวแยกเสียงแยกไว้ (🎙 จังหวะร้อง)
  if (!S.lyrics) { S.lyrics = true; save() } // โชว์คาราโอเกะบน YouTube
  if (aiLyr.busy) { releaseAi(); aiLyr.busy = false }
}
setInterval(() => profRun('อ่านคอร์ดจากเว็บ', webReadTick), 1500)
// โฆษณาในหน้าต่างคอร์ดมักโผล่ทีหลัง → คอยกดปิดให้ 2 นาทีหลังเปิดหน้า (ทุก 3 วิ)
setInterval(() => {
}, 3000)

// รูปคอร์ดเก็บต่อเพลง (IndexedDB · ในเครื่องเท่านั้น)
const chordImg = { sentFor: null, at: 0 }
function chordImgDb(op, vid, val) {
  return new Promise((res) => {
    const r = indexedDB.open('stem-chordimg', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('img')
    r.onerror = () => res(null)
    r.onsuccess = () => {
      const db = r.result
      const t = db.transaction('img', op === 'get' ? 'readonly' : 'readwrite')
      const os = t.objectStore('img')
      const q = op === 'get' ? os.get(vid) : op === 'put' ? os.put(val, vid) : os.delete(vid)
      q.onsuccess = () => res(op === 'get' ? q.result || null : true)
      q.onerror = () => res(null)
      t.oncomplete = () => db.close()
    }
  })
}
function chordImgInfo(v) { if (v && !v.blob) { $('shImgInfo').textContent = v.src === 'web' ? '🌐 อ่านจากหน้าเว็บแล้ว' : ''; return } $('shImgInfo').textContent = v ? 'มีรูปของเพลงนี้แล้ว' + (v.parts > 1 ? ' ' + v.parts + ' รูปต่อกัน' : '') + ' (' + Math.round(v.blob.size / 1024) + ' KB)' : 'เพลงนี้ยังไม่มีรูป' }
/** ต่อรูปบน-ล่าง (กว้างเท่ารูปที่กว้างกว่า พื้นขาว) */
async function stackImages(a, b) {
  const A = await createImageBitmap(a), B = await createImageBitmap(b)
  const W = Math.max(A.width, B.width), H = A.height + B.height
  if (H > 16000) throw new Error('ยาวเกิน')
  const cv = new OffscreenCanvas(W, H), c = cv.getContext('2d')
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H)
  c.drawImage(A, 0, 0); c.drawImage(B, 0, A.height)
  A.close(); B.close()
  return cv.convertToBlob({ type: 'image/png' })
}
async function chordImgSave(blob) {
  const st = vstate
  if (!blob || !st || !st.vid) { notice('เปิดคลิปเพลงก่อน แล้วค่อยวางรูป', false); return }
  if (blob.size > 15 * 1048576) { notice('รูปใหญ่เกิน 15 MB', true); return }
  // หน้าเว็บยาวเกินจอ: แคปทีละจอแล้ววางต่อกันได้ (เพลงเดิมภายใน 5 นาที = ต่อท้าย · กด "ลบรูป" เพื่อเริ่มใหม่)
  const old = await chordImgDb('get', st.vid)
  let joined = false
  const piece = blob
  let list = [piece]
  if (old && old.blob && Date.now() - (old.at || 0) < 5 * 60000) {
    try { blob = await stackImages(old.blob, blob); joined = true; list = (old.list || [old.blob]).concat(piece) } catch { /* ต่อไม่ได้ = ใช้รูปใหม่แทน */ }
  }
  // blob = รูปรวม (โชว์บนวิดีโอ) · list = รูปทีละจอ (อ่านทีละรูป แล้วตัดบรรทัดซ้ำตรงรอยต่อ)
  const v = { blob, list, at: Date.now(), title: cleanTitle(st.title || ''), parts: list.length }
  await chordImgDb('put', st.vid, v)
  if (joined) notice('🖼 ต่อท้ายรูปเดิมแล้ว (' + v.parts + ' รูป) — อ่านทั้งหมดใหม่ให้…', false)
  chordImg.sentFor = null
  chordImgInfo(v)
  if (!S.chordImgShow) { S.chordImgShow = true; $('shImgShow').checked = true; save() }
  if (!joined) notice('🖼 เก็บรูปคอร์ดแล้ว — กำลังอ่านเป็นแผ่นคอร์ด… (หน้าเว็บยาว: แคปจอถัดไปแล้ววางต่อได้ภายใน 5 นาที)', false)
  runChordOcr()
}
// ---------- 🔤 อ่านรูป → แผ่นคอร์ด ----------
let sheetOcr = { vid: null, items: [] }
let sheetOcrSrc = ''
let ocrBusy = false, ocrNote = '' // ข้อความล่าสุดของการอ่านรูป (ไว้ตรวจ)
function ocrSay(m, bad) { ocrNote = m; notice(m, bad) }
let ocrPending = null // รูปที่รออ่านตอนหยุดวิดีโอ
async function runChordOcr(force) {
  const st = vstate
  if (!st || !st.vid || ocrBusy) return
  // กำลังเล่นอยู่ = ห้ามกระตุก (วัดจริง: อ่านระหว่างเล่น FPS ตกเหลือ 27–55 นาน 35 วิ) → รออ่านตอนหยุดวิดีโอ/รอใต้แมว · กดปุ่มเอง = อ่านเลย
  if (!force && !st.paused && playState === 'playing') { ocrPending = st.vid; ocrSay('📋 เก็บรูปแล้ว — จะอ่านเป็นแผ่นคอร์ดตอนหยุดวิดีโอ (ไม่ให้ภาพกระตุก) · อยากอ่านเลยกด 🔤', false); return }
  ocrPending = null
  const v = await chordImgDb('get', st.vid)
  if (!v) { notice('เพลงนี้ยังไม่มีรูปคอร์ด — แคปด้วย Win+Shift+S แล้วกด Ctrl+V ที่แผงก่อน', false); return }
  ocrBusy = true
  const vid = st.vid
  const t0 = performance.now()
  try {
    ocrSay('🔤 กำลังอ่านรูปคอร์ด (ครั้งแรกโหลดตัวอ่านภาษาไทย ~10 วิ)…', false)
    const parts = v.list && v.list.length ? v.list : [v.blob]
    let items = []
    for (let i = 0; i < parts.length; i++) {
      const r = await ocrChordImage(parts[i], (pct) => ocrSay('🔤 กำลังอ่านรูปคอร์ด ' + Math.round(((i + pct / 100) / parts.length) * 100) + '%' + (parts.length > 1 ? ' (รูป ' + (i + 1) + '/' + parts.length + ')' : ''), false))
      items = mergeOcrParts(items, r)
    }
    const n = items.filter((x) => x.type === 'line').length
    if (!n) { ocrSay('อ่านรูปไม่ออก — ลองแคปให้ตัวหนังสือใหญ่/ชัดขึ้น หรือแคปทีละคอลัมน์ (ใช้มุมมองแนวตั้งในเว็บ)', true); return }
    v.ocr = items
    await chordImgDb('put', vid, v)
    if (vstate && vstate.vid === vid) {
      sheetOcr = { vid, items }; sheetSig = ''; sheetOcrSrc = 'img'
      if (sheetLines(vstate).length < 3) { if (!S.lyrics) { S.lyrics = true; save() } aiLyr.force = true } // ยังไม่มีเวลาที่ร้อง → ให้ AI ฟังเนื้อเพลงมาจับเวลา
    }
    ocrSay('🔤 อ่านรูปเสร็จ ' + n + ' บรรทัด ใน ' + Math.round((performance.now() - t0) / 1000) + ' วิ — เปิด 📜 แผ่นคอร์ดดูได้เลย เปลี่ยนคีย์/คาโป้ได้ · ถ้าคำไหนผิด แคปใหม่ให้ชัดขึ้น', false)
    if (!sheetOpen()) openSheet()
  } catch (e) {
    ocrSay('อ่านรูปไม่สำเร็จ: ' + String((e && e.message) || e).slice(0, 80), true)
  } finally {
    ocrBusy = false
    releaseOcr() // อ่านเสร็จคืนหน่วยความจำทันที
  }
}
/** เปลี่ยนเพลง/เปิด-ปิด → ส่งรูปของเพลงนี้ไปโชว์บนวิดีโอ (ทุก 1.5 วิ เช็กครั้งเดียวต่อสถานะ) */
async function chordImgTick() {
  const st = vstate
  if (!st || !st.vid) return
  if (ocrPending === st.vid && (st.paused || playState !== 'playing')) runChordOcr(true) // หยุดวิดีโอแล้ว → อ่านรูปที่รอไว้
  if (!titleOk(st)) return // ชื่อยังเป็นของเพลงก่อน: รอชื่อจริงก่อนค่อยโหลด/ตรวจแผ่นคอร์ดที่บันทึกไว้ (ไม่งั้นของผิดเพลงผ่านการตรวจ)
  const want = st.vid + '|' + (S.chordImgShow !== false)
  if (chordImg.sentFor === want || performance.now() - chordImg.at < 1500) return
  chordImg.at = performance.now()
  chordImg.sentFor = want
  if (S.webAuto) openChordWeb(false) // เปลี่ยนเพลงปุ๊บ หน้าคอร์ดเปลี่ยนตามทันที (ไม่ต้องเปิดแยกเสียงก่อน — เจ้าของ 16 พ.ย.)
  const v = await chordImgDb('get', st.vid)
  if (sheetOpen()) chordImgInfo(v)
  // แผ่นคอร์ดจากเว็บที่ไม่ได้ตรวจชื่อเพลง/ชื่อไม่ตรง (ของเก่าที่อาจอ่านผิดเพลง) → ทิ้ง แล้วหาใหม่
  if (v && v.src === 'web' && v.ocr && !(v.pageTitle && songMatch(st.title, v.pageTitle))) { delete v.ocr; delete v.src; await chordImgDb('put', st.vid, v); webRead = { vid: null, tries: 0, at: 0 } }
  if (v && v.ocr && v.ocr.length) { sheetOcrSrc = v.src || 'img'; if (sheetOcr.vid !== st.vid) { sheetOcr = { vid: st.vid, items: v.ocr }; sheetSig = '' } }
  else if (sheetOcr.vid && sheetOcr.vid !== st.vid) { sheetOcr = { vid: null, items: [] }; sheetSig = '' }
  toParent({ type: 'chordimg', blob: v && v.blob && S.chordImgShow !== false ? v.blob : null, dur: st.dur }) // โชว์ได้แม้ไม่ได้เปิดแยกเสียง
}
setInterval(() => profRun('รูปคอร์ด', chordImgTick), 1500)

// ---------- 🎚 ปรับเสียงละเอียด ----------
const FX_DEF = { on: true, preset: 'flat', eq31: new Array(31).fill(0), clarity: 0, ambience: 0, surround: 0, dyn: 0, bass: 0, linkStems: true, mine: [] }
let fxCat = 'all', fxQ = '', fxRaf = 0
const fxAll = () => FX_PRESETS.concat((S.fx.mine || []).map((m) => Object.assign({ cat: 'mine', icon: '⭐' }, m)))
/** ส่งค่าเข้าตัวเล่น · ลดความดังรวมอัตโนมัติตามที่ดันขึ้น (ไม่ให้แตก/ไม่ให้ตัวกันเสียงแตกบีบจนแบน) */
function applyFx() {
  if (!player || !S.fx || !player.setEq31) return
  const on = S.fx.on !== false
  player.setEq31(on ? S.fx.eq31 : FX_DEF.eq31)
  player.setFx(on ? S.fx : {})
  const e = S.fx.eq31, mid = e.slice(4, 28)
  const lift = on ? Math.max(0, mid.reduce((a, b) => a + b, 0) / mid.length) * 0.7 + Math.max(0, Math.max(...e)) * 0.25 + S.fx.bass * 0.35 + S.fx.clarity * 0.12 : 0
  player.fxOut.gain.setTargetAtTime(Math.pow(10, -Math.min(9, lift) / 20), player.ctx.currentTime, 0.08)
}
function fxApplyPreset(pr) {
  S.fx.eq31 = pr.eq31.slice()
  for (const k of FX_KEYS) S.fx[k] = pr.fx[k] || 0
  S.fx.preset = pr.key
  S.fx.on = true
  if (S.fx.linkStems) {
    STEM_UI.forEach((u, i) => { S.stems.gain[i] = pr.stems ? Math.max(0, Math.min(150, pr.stems[u.key] ?? 100)) : 100; S.stems.mute[i] = false; S.stems.solo[i] = false })
  }
  refresh(); paintFx(true); save()
  notice(pr.icon + ' ' + pr.name + (S.fx.linkStems && pr.stems ? ' · ปรับระดับ 6 แทรคให้ด้วย' : ''), false)
}
function fxDraw() {
  const cv = $('fxCanvas')
  if (!cv || $('fxView').hidden) return
  const W = cv.clientWidth || 400
  if (cv.width !== W * 2) { cv.width = W * 2; cv.height = 340 }
  const c = cv.getContext('2d'), w = cv.width, h = cv.height, top = 24, bot = h - 44, mid = (top + bot) / 2, sc = (bot - top) / 24
  const css = getComputedStyle(document.body), acc = css.getPropertyValue('--teal').trim() || '#2dd4bf', mute = css.getPropertyValue('--mute').trim() || '#8c9ab3'
  c.clearRect(0, 0, w, h)
  const X = (i) => 26 + (i / 30) * (w - 52), Y = (v) => mid - v * sc
  c.strokeStyle = 'rgba(140,154,179,.18)'; c.lineWidth = 1
  for (const v of [-12, -6, 0, 6, 12]) { c.beginPath(); c.moveTo(14, Y(v)); c.lineTo(w - 14, Y(v)); c.stroke() }
  c.setLineDash([4, 6])
  for (let i = 0; i < 31; i++) { c.beginPath(); c.moveTo(X(i), top); c.lineTo(X(i), bot); c.stroke() }
  c.setLineDash([])
  const e = S.fx.eq31
  // พื้นใต้เส้น
  const g = c.createLinearGradient(0, top, 0, bot); g.addColorStop(0, acc + '66'); g.addColorStop(1, acc + '08')
  c.beginPath(); c.moveTo(X(0), Y(0))
  for (let i = 0; i < 31; i++) c.lineTo(X(i), Y(e[i]))
  c.lineTo(X(30), Y(0)); c.closePath(); c.fillStyle = g; c.fill()
  c.beginPath(); for (let i = 0; i < 31; i++) { if (i) c.lineTo(X(i), Y(e[i])); else c.moveTo(X(i), Y(e[i])) }
  c.strokeStyle = acc; c.lineWidth = 3; c.stroke()
  c.font = '600 17px Sarabun, system-ui, sans-serif'; c.textAlign = 'center'
  for (let i = 0; i < 31; i++) {
    c.fillStyle = '#0b1220'; c.beginPath(); c.arc(X(i), Y(e[i]), w > 1100 ? 9 : 7, 0, Math.PI * 2); c.fill()
    c.strokeStyle = acc; c.lineWidth = 3; c.stroke()
    c.fillStyle = mute
    if (e[i] && (w > 1100 || i % 2 === 0)) c.fillText((e[i] > 0 ? '+' : '') + e[i], X(i), Y(e[i]) - 15) // แผงแคบ = ตัวเลขเว้นช่อง ไม่ทับกัน
    if (i % 2 === 0) c.fillText(bandLabel(BANDS31[i]), X(i), h - 14)
  }
}
function paintFx(full) {
  if (!$('fxView') || $('fxView').hidden) return
  const pr = fxAll().find((x) => x.key === S.fx.preset)
  $('fxNowIcon').textContent = pr ? pr.icon : '🎚'
  $('fxNowName').textContent = pr ? pr.name : 'ปรับเอง'
  $('fxNowCat').textContent = pr ? (FX_CATS.find((c) => c[0] === pr.cat) || ['', '⭐ ชุดของฉัน'])[1] : 'แก้จากชุดเดิม — กดบันทึกเป็นชุดของฉันได้'
  $('fxOn').checked = S.fx.on !== false
  $('fxLink').checked = !!S.fx.linkStems
  $('fxView').classList.toggle('off', S.fx.on === false)
  $('fxMineDel').hidden = !(pr && pr.cat === 'mine')
  for (const k of FX_KEYS) { const r = $('fxk_' + k); if (r) { r.value = S.fx[k]; paintRange(r); $('fxv_' + k).textContent = S.fx[k] } }
  fxDraw()
  if (full) {
    document.querySelectorAll('#fxCats .chip').forEach((b) => b.classList.toggle('on', b.dataset.k === fxCat))
    const q = fxQ.trim().toLowerCase()
    const list = fxAll().filter((x) => (fxCat === 'all' || x.cat === fxCat) && (!q || x.name.toLowerCase().includes(q)))
    $('fxGrid').replaceChildren(...list.map((x) => {
      const b = document.createElement('button')
      b.className = 'fx-p' + (x.key === S.fx.preset ? ' on' : '')
      const i = document.createElement('i'); i.textContent = x.icon
      b.append(i, x.name)
      b.title = x.name + (x.stems ? ' · ปรับระดับแทรคด้วย' : '')
      b.addEventListener('click', () => fxApplyPreset(x))
      return b
    }))
    if (!list.length) $('fxGrid').textContent = 'ไม่พบชุดเสียงที่ค้นหา'
  }
}
function fxChanged() { S.fx.preset = 'custom'; if (!fxRaf) fxRaf = requestAnimationFrame(() => { fxRaf = 0; applyFx(); paintFx(false) }); save() }
function openFx() {
  closeStats(); closeSheet()
  $('setView').hidden = true; $('btnSettings').classList.remove('on')
  $('fxView').hidden = false; $('btnFx').classList.add('on')
  paintFx(true)
}
function closeFx() { $('fxView').hidden = true; $('btnFx').classList.remove('on') }
function bindFx() {
  S.fx = Object.assign({}, FX_DEF, S.fx || {})
  if (!Array.isArray(S.fx.eq31) || S.fx.eq31.length !== 31) S.fx.eq31 = FX_DEF.eq31.slice()
  $('btnFx').addEventListener('click', () => { if ($('fxView').hidden) openFx(); else closeFx() })
  $('fxClose').addEventListener('click', closeFx)
  for (const id of ['btnStats', 'btnSheet', 'btnSettings']) $(id).addEventListener('click', closeFx, true) // เปิดหน้าอื่น = ปิดหน้านี้
  $('fxOn').addEventListener('change', (e) => { S.fx.on = e.target.checked; applyFx(); paintFx(false); save() })
  $('fxLink').addEventListener('change', (e) => { S.fx.linkStems = e.target.checked; save() })
  // เอฟเฟกต์ 5 ตัว
  const box = $('fxKnobs')
  for (const k of FX_KEYS) {
    const row = document.createElement('div'); row.className = 'fx-k'
    const lb = document.createElement('span'); lb.textContent = FX_NAMES[k]
    const r = document.createElement('input'); r.type = 'range'; r.min = '0'; r.max = '10'; r.step = '0.5'; r.id = 'fxk_' + k
    const v = document.createElement('b'); v.id = 'fxv_' + k
    r.addEventListener('input', () => { S.fx[k] = Number(r.value); fxChanged() })
    row.append(lb, r, v); box.append(row)
  }
  // ปุ่มลัด
  $('fxFlat').addEventListener('click', () => { S.fx.eq31 = FX_DEF.eq31.slice(); for (const k of FX_KEYS) S.fx[k] = 0; S.fx.preset = 'flat'; applyFx(); paintFx(true); save() })
  const scale = (f) => { S.fx.eq31 = S.fx.eq31.map((v) => Math.max(-12, Math.min(12, Math.round(v * f * 2) / 2))); for (const k of FX_KEYS) S.fx[k] = Math.max(0, Math.min(10, Math.round(S.fx[k] * f * 2) / 2)); fxChanged() }
  $('fxMore').addEventListener('click', () => scale(1.2))
  $('fxLess').addEventListener('click', () => scale(0.8))
  $('fxSoft').addEventListener('click', () => { // นุ่มลง: เกลี่ยย่านติดกันให้เนียน + ลดแหลมนิด
    const e = S.fx.eq31
    S.fx.eq31 = e.map((v, i) => { const a = e[Math.max(0, i - 1)], b = e[Math.min(30, i + 1)]; return Math.round(((a + v * 2 + b) / 4 - (i >= 24 ? 0.5 : 0)) * 2) / 2 })
    fxChanged()
  })
  // ชุดของฉัน
  $('fxMineSave').addEventListener('click', () => {
    const name = $('fxMineName').value.trim() || 'ชุดของฉัน ' + ((S.fx.mine || []).length + 1)
    const m = { key: 'm' + Date.now(), name, eq31: S.fx.eq31.slice(), fx: Object.fromEntries(FX_KEYS.map((k) => [k, S.fx[k]])), stems: Object.fromEntries(STEM_UI.map((u, i) => [u.key, S.stems.gain[i]])) }
    S.fx.mine = (S.fx.mine || []).concat(m); S.fx.preset = m.key; fxCat = 'mine'; $('fxMineName').value = ''
    save(); paintFx(true); notice('⭐ บันทึก "' + name + '" แล้ว', false)
  })
  $('fxMineDel').addEventListener('click', () => { S.fx.mine = (S.fx.mine || []).filter((m) => m.key !== S.fx.preset); S.fx.preset = 'custom'; save(); paintFx(true) })
  // หมวด + ค้นหา
  const cats = FX_CATS.concat([['mine', '⭐ ของฉัน']])
  for (const [k, lab] of cats) { const b = document.createElement('button'); b.className = 'chip'; b.dataset.k = k; b.textContent = lab; b.addEventListener('click', () => { fxCat = k; paintFx(true) }); $('fxCats').append(b) }
  $('fxQ').addEventListener('input', (e) => { fxQ = e.target.value; if (fxQ) fxCat = 'all'; paintFx(true) })
  // ลากบนกราฟ
  const cv = $('fxCanvas')
  const at = (ev) => {
    const r = cv.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * cv.width, y = (ev.clientY - r.top) / r.height * cv.height
    const i = Math.max(0, Math.min(30, Math.round(((x - 26) / (cv.width - 52)) * 30)))
    const top = 24, bot = cv.height - 44, v = ((top + bot) / 2 - y) / ((bot - top) / 24)
    return [i, Math.max(-12, Math.min(12, Math.round(v * 2) / 2))]
  }
  let drag = false
  cv.addEventListener('pointerdown', (ev) => { drag = true; cv.setPointerCapture(ev.pointerId); const [i, v] = at(ev); S.fx.eq31[i] = v; fxChanged() })
  cv.addEventListener('pointermove', (ev) => { if (!drag) return; const [i, v] = at(ev); if (S.fx.eq31[i] !== v) { S.fx.eq31[i] = v; fxChanged() } })
  cv.addEventListener('pointerup', () => { drag = false })
  cv.addEventListener('dblclick', (ev) => { const [i] = at(ev); S.fx.eq31[i] = 0; fxChanged() })
  new ResizeObserver(() => fxDraw()).observe(cv)
}

// ---------- ✨ เอฟเฟกต์เปิดระบบ: ภาพบนจอวิดีโอ + เสียงสังเคราะห์ (ไรเซอร์ → ตูม → ประกาย) · ปิดได้ในตั้งค่า ----------
function playIntro() {
  if (S.intro === false) return
  const acc = getComputedStyle(document.body).getPropertyValue('--teal').trim() || '#2dd4bf'
  toParent({ type: 'intro', color: acc, title: 'STEM STUDIO', sub: 'แยกเสียงด้วย AI · v' + (chrome.runtime && chrome.runtime.getManifest ? chrome.runtime.getManifest().version : '') })
  if (S.introSound === false || !ctx) return
  try {
    const t0 = ctx.currentTime + 0.05, out = ctx.createGain()
    out.gain.value = 0.22 * Math.max(0.2, (S.volume || 100) / 100)
    out.connect(ctx.destination)
    // ไรเซอร์: เสียงลมไล่ความถี่ขึ้น 1.4 วิ
    const len = Math.round(ctx.sampleRate * 1.5), nb = ctx.createBuffer(1, len, ctx.sampleRate), nd = nb.getChannelData(0)
    for (let i = 0; i < len; i++) nd[i] = (Math.random() * 2 - 1) * (i / len)
    const ns = ctx.createBufferSource(); ns.buffer = nb
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.5
    bp.frequency.setValueAtTime(300, t0); bp.frequency.exponentialRampToValueAtTime(6000, t0 + 1.4)
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, t0); ng.gain.exponentialRampToValueAtTime(0.7, t0 + 1.35); ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.5)
    ns.connect(bp); bp.connect(ng); ng.connect(out); ns.start(t0); ns.stop(t0 + 1.55)
    // ตูม: ซายน์ต่ำดิ่งลง
    const ti = t0 + 1.45
    const o = ctx.createOscillator(); o.type = 'sine'
    o.frequency.setValueAtTime(110, ti); o.frequency.exponentialRampToValueAtTime(38, ti + 0.9)
    const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, ti); og.gain.exponentialRampToValueAtTime(1, ti + 0.02); og.gain.exponentialRampToValueAtTime(0.0001, ti + 1.3)
    o.connect(og); og.connect(out); o.start(ti); o.stop(ti + 1.35)
    // ประกาย: คอร์ด 3 เสียงสูงจางๆ
    for (const [k, f] of [[0, 1318.5], [1, 1661.2], [2, 1975.5]]) {
      const s1 = ctx.createOscillator(); s1.type = 'triangle'; s1.frequency.value = f
      const g1 = ctx.createGain(), ts = ti + 0.05 + k * 0.07
      g1.gain.setValueAtTime(0.0001, ts); g1.gain.exponentialRampToValueAtTime(0.18, ts + 0.03); g1.gain.exponentialRampToValueAtTime(0.0001, ts + 1.6)
      s1.connect(g1); g1.connect(out); s1.start(ts); s1.stop(ts + 1.7)
    }
    setTimeout(() => { try { out.disconnect() } catch { /* ไม่เป็นไร */ } }, 3600)
  } catch { /* เสียงเปิดระบบไม่สำคัญ */ }
}

// ---------- 🎨 แต่งจอ: ตัวละครรูปเอง · ปิดหน้าคลิปใส่รูปแทน · สีคลื่นเพลง (รูปเก็บในเครื่อง IndexedDB) ----------
const CV_DEF = { on: false, dim: 25, fit: 'cover', icon: false }
const deco = { icon: false, cover: false }
async function readClipImage() {
  try {
    for (const it of await navigator.clipboard.read()) { const ty = it.types.find((x) => x.startsWith('image/')); if (ty) return await it.getType(ty) }
    notice('ยังไม่ได้คัดลอกรูป — คัดลอกรูปก่อนแล้วกดอีกครั้ง', true)
  } catch { notice('อ่านคลิปบอร์ดไม่ได้ — ลากรูปมาวาง หรือกด เลือกรูป… แทน', true) }
  return null
}
function imgOk(f) {
  if (!f || !String(f.type).startsWith('image/')) { notice('ต้องเป็นไฟล์รูป', true); return false }
  if (f.size > 15 * 1048576) { notice('รูปใหญ่เกิน 15 MB', true); return false }
  return true
}
/** ตัวละครของฉัน: ต้นฉบับ (__iconSrc: รูป หรือ text) → ตัดตามรูปทรง → __icon (PNG พื้นใส) */
const IC_DEF = { shape: 'circle', border: '#ffffff', bg: '#2dd4bf', fg: '#ffffff', bw: true }
let icSrcBmp = null, icSrcText = ''
async function icLoadSrc() {
  const v = await chordImgDb('get', '__iconSrc')
  if (icSrcBmp && icSrcBmp.close) icSrcBmp.close()
  icSrcBmp = null; icSrcText = ''
  if (v && v.blob) { try { icSrcBmp = await createImageBitmap(v.blob) } catch { icSrcBmp = null } }
  else if (v && v.text) icSrcText = v.text
  return !!(icSrcBmp || icSrcText)
}
function icOpts() { const o = S.ic; return { bmp: icSrcBmp, text: icSrcText, shape: o.shape, border: o.border, bg: o.bg, fg: o.fg, bw: o.bw ? 0.05 : 0 } }
function icPreview() { const cv = $('icPrevCv'); if (!cv) return; const c = cv.getContext('2d'); if (icSrcBmp || icSrcText) renderIcon(c, cv.width, icOpts()); else c.clearRect(0, 0, cv.width, cv.height) }
async function icRebuild() {
  if (!(await icLoadSrc())) { icPreview(); return }
  const cv = new OffscreenCanvas(256, 256)
  renderIcon(cv.getContext('2d'), 256, icOpts())
  const blob = await cv.convertToBlob({ type: 'image/png' })
  await chordImgDb('put', '__icon', { blob, at: Date.now() })
  icPreview()
  await decoIconLoad()
}
let icTimer = 0
const icLater = () => { clearTimeout(icTimer); icTimer = setTimeout(icRebuild, 150) }
function paintIcShapes() { document.querySelectorAll('#icShapes button').forEach((b) => b.classList.toggle('on', b.dataset.k === S.ic.shape)) }
function bindIconMaker() {
  S.ic = Object.assign({}, IC_DEF, S.ic || {})
  const box = $('icShapes')
  for (const [k, name] of SHAPES) {
    const b = document.createElement('button'); b.dataset.k = k; b.title = name
    const cv = document.createElement('canvas'); cv.width = cv.height = 48
    const c = cv.getContext('2d'); shapePath(c, k, 48); c.fillStyle = '#8c9ab3'; c.fill('nonzero')
    b.append(cv, name)
    b.addEventListener('click', () => { S.ic.shape = k; save(); paintIcShapes(); if (S.icon !== 'custom') { S.icon = 'custom'; save(); paintLook() } icLater() })
    box.append(b)
  }
  $('icBorder').value = S.ic.border; $('icBg').value = S.ic.bg; $('icFg').value = S.ic.fg; $('icBw').checked = !!S.ic.bw
  for (const [id, k] of [['icBorder', 'border'], ['icBg', 'bg'], ['icFg', 'fg']]) $(id).addEventListener('input', (e) => { S.ic[k] = e.target.value; save(); icLater() })
  $('icBw').addEventListener('change', (e) => { S.ic.bw = e.target.checked; save(); icLater() })
  const useText = async () => {
    const t = $('icText').value.trim()
    if (!t) { notice('พิมพ์ชื่อหรือข้อความก่อน', true); return }
    await chordImgDb('put', '__iconSrc', { text: t, at: Date.now() })
    S.icon = 'custom'; save(); paintLook(); await icRebuild()
    notice('✏ ใช้ "' + t + '" เป็นตัวละครแล้ว', false)
  }
  $('icUseText').addEventListener('click', useText)
  $('icText').addEventListener('keydown', (e) => { if (e.key === 'Enter') useText() })
  paintIcShapes()
  icLoadSrc().then((ok) => { if (ok) { if (icSrcText) $('icText').value = icSrcText; icPreview() } })
}
async function decoIconLoad() {
  const v = await chordImgDb('get', '__icon')
  deco.icon = !!(v && v.blob)
  // ตัวอย่างอยู่ใน icPrevCv (วาดจากต้นฉบับ) · รูปเก่าที่ไม่มีต้นฉบับ → วาดรูปสำเร็จลงตัวอย่างแทน
  const cv = $('icPrevCv')
  if (cv && deco.icon && !icSrcBmp && !icSrcText) createImageBitmap(v.blob).then((b) => { const c = cv.getContext('2d'); c.clearRect(0, 0, cv.width, cv.height); c.drawImage(b, 0, 0, cv.width, cv.height) }).catch(() => {})
  toParent({ type: 'icon', blob: deco.icon ? v.blob : null })
  lyrSig = ''
}
async function decoCoverLoad() {
  const v = await chordImgDb('get', '__cover')
  deco.cover = !!(v && v.blob)
  const pv = $('cvPrev')
  if (pv._url) URL.revokeObjectURL(pv._url)
  pv._url = deco.cover ? URL.createObjectURL(v.blob) : ''
  pv.style.backgroundImage = pv._url ? 'url("' + pv._url + '")' : ''
  pv.classList.toggle('has', deco.cover)
  toParent({ type: 'cover', blob: deco.cover ? v.blob : null, set: S.cover })
  lyrSig = ''
}
function decoPaint() {
  const c = S.cover
  $('cvOn').checked = !!c.on; $('cvDim').value = c.dim; $('cvDimTxt').textContent = c.dim + '%'; $('cvFit').value = c.fit; $('cvIcon').checked = c.icon !== false
  $('vizCol').value = S.vizCol || '#2dd4bf'
  $('vizColRainbow').classList.toggle('on', !S.vizCol)
}
function decoSend() { toParent({ type: 'cover', set: S.cover }); lyrSig = ''; save(); decoPaint() }
function bindDeco() {
  S.cover = Object.assign({}, CV_DEF, S.cover || {})
  if (!S.cover.icV) { S.cover.icon = false; S.cover.icV = 1 } // เจ้าของ 17 พ.ย.: ตัวละครกลางจอทับป้ายเนื้อเพลง → ปิดเป็นค่าเริ่มต้น
  // ตัวละครรูปเอง
  const setIcon = async (f) => { if (!imgOk(f)) return; await chordImgDb('put', '__iconSrc', { blob: f, at: Date.now() }); S.icon = 'custom'; save(); await icRebuild(); paintLook(); notice('🖼 ใช้รูปนี้เป็นตัวละครแล้ว — เลือกรูปทรงด้านล่างได้', false) }
  $('icPick').addEventListener('click', () => $('icFile').click())
  $('icFile').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) setIcon(f) })
  $('icPaste').addEventListener('click', async () => { const f = await readClipImage(); if (f) setIcon(f) })
  $('icClear').addEventListener('click', async () => { await chordImgDb('delete', '__icon'); await chordImgDb('delete', '__iconSrc'); if (S.icon === 'custom') { S.icon = 'cat'; save(); paintLook() } decoIconLoad(); icPreview() })
  bindIconMaker()
  // ปิดหน้าคลิป
  const setCover = async (f) => { if (!imgOk(f)) return; await chordImgDb('put', '__cover', { blob: f, at: Date.now() }); S.cover.on = true; save(); await decoCoverLoad(); decoPaint(); notice('🖼 ปิดหน้าคลิปด้วยรูปนี้แล้ว — เสียงยังเล่นตามปกติ', false) }
  $('cvOn').addEventListener('change', (e) => { S.cover.on = e.target.checked; decoSend(); notice(S.cover.on ? '🖼 ปิดหน้าคลิปแล้ว — เห็นรูป + คลื่นเพลงแทนวิดีโอ (ต้องเปิดเนื้อเพลง 🐱 ด้วย)' : 'เปิดหน้าคลิปกลับมาแล้ว', false) })
  $('cvPick').addEventListener('click', () => $('cvFile').click())
  $('cvFile').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) setCover(f) })
  $('cvPaste').addEventListener('click', async () => { const f = await readClipImage(); if (f) setCover(f) })
  $('cvUseTheme').addEventListener('click', async () => { const v = await chordImgDb('get', '__thbg'); if (v && v.blob) setCover(v.blob); else notice('ยังไม่มีรูปธีม — ใส่ใน 🖼 ธีมรูปของคุณ ก่อน', true) })
  $('cvClear').addEventListener('click', async () => { await chordImgDb('delete', '__cover'); decoCoverLoad() })
  $('cvDim').addEventListener('input', (e) => { S.cover.dim = Number(e.target.value); decoSend() })
  $('cvFit').addEventListener('change', (e) => { S.cover.fit = e.target.value; decoSend() })
  $('cvIcon').addEventListener('change', (e) => { S.cover.icon = e.target.checked; decoSend() })
  const pv = $('cvPrev')
  pv.addEventListener('click', () => $('cvFile').click())
  pv.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); pv.classList.add('drop') })
  pv.addEventListener('dragleave', () => pv.classList.remove('drop'))
  pv.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); pv.classList.remove('drop'); const f = [...(e.dataTransfer ? e.dataTransfer.files : [])].find((x) => x.type.startsWith('image/')); if (f) setCover(f) })
  // สีคลื่นเพลง
  $('vizCol').addEventListener('input', (e) => { S.vizCol = e.target.value; lyrSig = ''; save(); decoPaint() })
  $('vizColRainbow').addEventListener('click', () => { S.vizCol = ''; lyrSig = ''; save(); decoPaint() })
  // ✨ เอฟเฟกต์เปิดระบบ + 🔤 ตัวหนังสือ
  $('introOn').checked = S.intro !== false; $('introSnd').checked = S.introSound !== false
  $('introOn').addEventListener('change', (e) => { S.intro = e.target.checked; save() })
  $('introSnd').addEventListener('change', (e) => { S.introSound = e.target.checked; save() })
  $('introTry').addEventListener('click', () => { const was = S.intro; S.intro = true; ensureCtx().then(() => { playIntro(); S.intro = was }) })
  $('lyrFont').value = S.lyrFont || ''; $('lyrWeight').value = S.lyrWeight || '700'
  $('lyrFont').addEventListener('change', (e) => { S.lyrFont = e.target.value; lyrSig = ''; save() })
  $('lyrWeight').addEventListener('change', (e) => { S.lyrWeight = e.target.value; lyrSig = ''; save() })
  decoPaint()
  decoIconLoad()
  decoCoverLoad()
}

// ---------- 🖼 ธีมรูปของคุณ: รูปเป็นพื้นแผง + แต่งรูป (มืด/เบลอ/สว่าง/สีสด/ซูม/ตำแหน่ง) + ดึงสีหลักจากรูป ----------
const TH_DEF = { dark: 45, blur: 0, bright: 100, sat: 100, zoom: 100, pos: 'center', accent: true, toLyr: false }
const thImg = { url: '', has: false, accent: '' }
const thSliders = [['Dark', 'dark', (v) => v + '%'], ['Blur', 'blur', (v) => v + ' px'], ['Bright', 'bright', (v) => v + '%'], ['Sat', 'sat', (v) => v + '%'], ['Zoom', 'zoom', (v) => (v === 100 ? 'พอดี' : v + '%')]]
function thApply() {
  const t = S.th, b = document.body.style
  document.body.classList.toggle('th-img', thImg.has)
  b.setProperty('--thImg', thImg.has ? 'url("' + thImg.url + '")' : 'none')
  b.setProperty('--thOp', thImg.has ? String(1 - t.dark / 100) : '0')
  b.setProperty('--thBlur', t.blur + 'px')
  b.setProperty('--thBright', String(t.bright / 100))
  b.setProperty('--thSat', String(t.sat / 100))
  b.setProperty('--thZoom', t.zoom === 100 ? 'cover' : 'auto ' + t.zoom + '%')
  b.setProperty('--thPos', t.pos)
  const acc = thImg.has && t.accent && thImg.accent
  for (const [k, a] of [['--teal', ''], ['--acc55', '55'], ['--acc22', '22'], ['--acc14', '14']]) { if (acc) b.setProperty(k, thImg.accent + a); else b.removeProperty(k) }
  const pv = $('thPrev')
  if (pv) {
    pv.classList.toggle('has', thImg.has)
    pv.style.backgroundImage = thImg.has ? 'url("' + thImg.url + '")' : ''
    pv.style.filter = thImg.has ? 'blur(' + Math.min(4, t.blur / 3) + 'px) brightness(' + (t.bright / 100) * (1 - t.dark / 140) + ') saturate(' + t.sat / 100 + ')' : ''
    pv.style.backgroundPosition = t.pos
  }
  for (const [id, k, f] of thSliders) { $('th' + id).value = t[k]; $('th' + id + 'Txt').textContent = f(t[k]) }
  $('thPos').value = t.pos; $('thAccent').checked = !!t.accent; $('thToLyr').checked = !!t.toLyr
  $('thImgInfo').textContent = thImg.has ? 'ใช้รูปของคุณอยู่' + (acc ? ' · สี ' + thImg.accent : '') : 'ยังไม่มีรูป'
}
/** สีหลักของรูป: เฉลี่ยพิกเซลที่สีสด (ข้ามเทา/ขาว/ดำ) แล้วปรับให้สว่างพออ่านบนพื้นมืด */
async function thAccentOf(blob) {
  try {
    const bmp = await createImageBitmap(blob)
    const c = new OffscreenCanvas(40, 40), g = c.getContext('2d')
    g.drawImage(bmp, 0, 0, 40, 40); if (bmp.close) bmp.close()
    const d = g.getImageData(0, 0, 40, 40).data
    let r = 0, gg = 0, bb = 0, w = 0
    for (let i = 0; i < d.length; i += 4) {
      const R = d[i], G = d[i + 1], B = d[i + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B)
      const sat = mx ? (mx - mn) / mx : 0
      if (sat < 0.25 || mx < 40) continue
      const k = sat * sat; r += R * k; gg += G * k; bb += B * k; w += k
    }
    if (!w) return ''
    let R = r / w, G = gg / w, B = bb / w
    const mx = Math.max(R, G, B), f = mx < 200 ? 200 / mx : 1 // สว่างพอบนพื้นมืด
    R = Math.min(255, R * f); G = Math.min(255, G * f); B = Math.min(255, B * f)
    return '#' + [R, G, B].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')
  } catch { return '' }
}
async function thLoad() {
  const v = await chordImgDb('get', '__thbg')
  if (thImg.url) URL.revokeObjectURL(thImg.url)
  thImg.has = !!(v && v.blob)
  thImg.url = thImg.has ? URL.createObjectURL(v.blob) : ''
  thImg.accent = thImg.has ? (v.accent || (await thAccentOf(v.blob))) : ''
  thApply()
}
async function thImgSave(f) {
  if (!f || !String(f.type).startsWith('image/')) { notice('ต้องเป็นไฟล์รูป', true); return }
  if (f.size > 12 * 1048576) { notice('รูปใหญ่เกิน 12 MB', true); return }
  const accent = await thAccentOf(f)
  await chordImgDb('put', '__thbg', { blob: f, accent, at: Date.now() })
  await thLoad()
  if (S.th.toLyr) lyrBgLoad()
  notice('🖼 ใช้รูปนี้เป็นธีมแล้ว — แต่งรูปได้ด้านล่าง', false)
}
function bindImgTheme() {
  S.th = Object.assign({}, TH_DEF, S.th || {})
  $('thImgPick').addEventListener('click', () => $('thImgFile').click())
  $('thImgFile').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) thImgSave(f) })
  $('thImgPaste').addEventListener('click', async () => {
    try {
      const items = await navigator.clipboard.read()
      for (const it of items) { const ty = it.types.find((x) => x.startsWith('image/')); if (ty) { thImgSave(await it.getType(ty)); return } }
      notice('ยังไม่ได้คัดลอกรูป — คัดลอกรูปก่อน แล้วกดอีกครั้ง (หรือ Ctrl+V)', true)
    } catch { notice('อ่านคลิปบอร์ดไม่ได้ — กด Ctrl+V ในหน้าตั้งค่าแทน', true) }
  })
  $('thImgClear').addEventListener('click', async () => { await chordImgDb('delete', '__thbg'); await thLoad(); if (S.th.toLyr) lyrBgLoad() })
  for (const [id, k] of thSliders) $('th' + id).addEventListener('input', (e) => { S.th[k] = Number(e.target.value); thApply(); save() })
  $('thPos').addEventListener('change', (e) => { S.th.pos = e.target.value; thApply(); save() })
  $('thAccent').addEventListener('change', (e) => { S.th.accent = e.target.checked; thApply(); save() })
  $('thToLyr').addEventListener('change', (e) => { S.th.toLyr = e.target.checked; save(); lyrBgLoad() })
  $('thReset').addEventListener('click', () => { const keep = { accent: S.th.accent, toLyr: S.th.toLyr }; S.th = Object.assign({}, TH_DEF, keep); thApply(); save() })
  const pv = $('thPrev')
  pv.addEventListener('click', () => $('thImgFile').click())
  pv.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); pv.classList.add('drop') })
  pv.addEventListener('dragleave', () => pv.classList.remove('drop'))
  pv.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); pv.classList.remove('drop'); const f = [...(e.dataTransfer ? e.dataTransfer.files : [])].find((x) => x.type.startsWith('image/')); if (f) thImgSave(f) })
  thLoad()
}

// ---------- 🖼 รูปพื้นหลังเนื้อเพลง: เก็บใน IndexedDB · ส่งรูปให้หน้า YouTube ครั้งเดียว (หน้าเว็บทำลิงก์รูปเอง) ----------
const lyrBg = { has: false }
async function lyrBgLoad() {
  let v = await chordImgDb('get', '__lyrbg')
  if (!(v && v.blob) && S.th && S.th.toLyr) v = await chordImgDb('get', '__thbg') // ใช้รูปธีมเป็นพื้นหลังเนื้อเพลงด้วย
  lyrBg.has = !!(v && v.blob)
  $('lyrBgInfo').textContent = lyrBg.has ? 'ใช้รูปของคุณอยู่' : ''
  toParent({ type: 'lyrbg', blob: lyrBg.has ? v.blob : null })
  lyrSig = '' // ส่งป้ายเนื้อเพลงใหม่
}

// ---------- 📜 แผ่นคอร์ด ----------
let sheetSig = '', sheetItems = [], sheetNow = -2, sheetBuiltAt = 0
const sheetOpen = () => !$('sheetView').hidden
/** เนื้อเพลงทั้งเพลงที่มีเวลา: ของ AI ก่อน (ช่วงที่ฟังแล้ว) + คำบรรยาย YouTube ส่วนที่ AI ยังไม่ได้ฟัง */
function sheetLines(st) {
  const ai = aiLyr.vid === (st && st.vid) && aiLyr.rec && aiLyr.rec.lines ? aiLyr.rec.lines : []
  const yt = lyr.vid === (st && st.vid) && lyr.mode === 'full' ? lyr.lines.filter((x) => !(ai.length && covered(aiLyr.rec, x.t))) : []
  return ai.concat(yt).slice().sort((a, b) => a.t - b.t)
}
function sheetChordAt(t) {
  const c = stableAt(Math.floor(t / CH_STEP))
  return c ? transposeName(c, S.key + S.cents / 100 - (S.capo || 0)) : ''
}
function paintSheetHead() {
  $('shKey').textContent = 'คีย์ ' + (S.key > 0 ? '+' : '') + S.key
  $('shCapo').textContent = 'คาโป้ ' + (S.capo || 0)
  $('shViewH').classList.toggle('on', S.sheetView !== 'v')
  $('shViewV').classList.toggle('on', S.sheetView === 'v')
  $('shChords').checked = S.sheetChords !== false
  $('shFollow').checked = S.sheetFollow !== false
  $('shCompact').checked = !!S.sheetCompact
  const b = $('shBody')
  b.classList.toggle('h', S.sheetView !== 'v')
  b.classList.toggle('compact', !!S.sheetCompact)
  b.classList.toggle('nochord', S.sheetChords === false)
  b.style.setProperty('--shf', (S.sheetFont || 15) + 'px')
}
function openSheet() {
  closeStats()
  $('setView').hidden = true; $('btnSettings').classList.remove('on')
  $('sheetView').hidden = false
  $('btnSheet').classList.add('on')
  // ต้องมีเนื้อเพลง → เปิดน้องแมวเนื้อเพลงให้ด้วย (ขอคำบรรยาย/AI ฟังเนื้อเพลง)
  if (!S.lyrics && lyrReady(vstate)) { S.lyrics = true; save() }
  sheetSig = ''; sheetNow = -2
  paintSheetHead()
  if (vstate && vstate.vid) chordImgDb('get', vstate.vid).then(chordImgInfo)
  sheetTick(true)
}
function closeSheet() { $('sheetView').hidden = true; $('btnSheet').classList.remove('on') }
/** แผ่นคอร์ดจากรูปที่แคป: ไม่มีเวลากำกับ → เลื่อนตามสัดส่วนเวลาเพลง · คอร์ดเปลี่ยนคีย์ตามคีย์/คาโป้ */
/** เนื้อเพลงจากรูป + เวลา: จับคู่กับบรรทัดที่มีเวลา (AI ฟัง/คำบรรยาย/คำบรรยายสดที่จำไว้) · คำนวณใหม่เมื่อแหล่งเวลาเปลี่ยน */
let ocrAlign = { sig: '', items: [], matched: 0, lines: 0 }
function ocrTimed(st) {
  if (!st || sheetOcr.vid !== st.vid || !sheetOcr.items.length) return null
  if (st.ad || !(st.dur > 30)) return ocrAlign.items.length && ocrAlign.sig.startsWith(st.vid) ? ocrAlign : null // ระหว่างโฆษณา ความยาวเป็นของโฆษณา → ใช้ผลเดิม ไม่คำนวณใหม่
  // เวลาอ้างอิง: คำบรรยายของ YouTube (ถ้ามี) เท่านั้น — ไม่ใช้ AI ฟังเนื้อร้อง · ที่เหลือจับจากจังหวะเสียงร้องจริง
  const LR = lrcTimed(st)
  const AIL = aiLyr.vid === st.vid && aiLyr.rec && Array.isArray(aiLyr.rec.lines) && aiLyr.rec.lines.length >= 4 ? aiLyr.rec.lines : null
  const T = LR ? LR.lines : lyr.vid === st.vid && lyr.mode === 'full' ? lyr.lines : AIL || [] // ไม่มี LRC/คำบรรยาย → ใช้ที่ AI ฟังได้ (เทียบข้อความแบบยืดหยุ่น ≥ 0.2)
  const P = vox.vid === st.vid ? vox.phr : null
  const sig = (LR ? 'L' + lrcAl.sig : T === AIL && AIL ? 'A' : 'Y') + '|' + st.vid + '|' + sheetOcr.items.length + '|' + T.length + '|' + (T.length ? T[T.length - 1].t : 0) + '|' + Math.round(st.dur || 0) + '|' + (P ? P.length + ':' + vox.doneN : 0)
  if (sig !== ocrAlign.sig) {
    const r = alignLines(sheetOcr.items, T, st.dur, P, voxCovered(st))
    ocrAlign = { sig, items: r.items, matched: r.matched, byVoice: r.byVoice || 0, lines: r.items.filter((x) => x.type === 'line').length }
  }
  return ocrAlign
}
// ---------- 🕹 แก้เวลาเนื้อร้องเอง (จำต่อเพลง) ----------
// off = เลื่อนทั้งเพลง (บวก = เนื้อร้องขึ้นช้าลง) · anchors = จุดแก้ "บรรทัดนี้เริ่มตอนนี้": บรรทัดที่เวลาเดิม ≥ T0 เลื่อนเพิ่ม d
let sync = { vid: null, off: 0, anchors: [], loaded: false }
let lyrInfoNote = '' // ที่มาเนื้อเพลง + ความมั่นใจของเวลา (เดิมโชว์ใต้ซับบนวิดีโอ)
let lyrLast = { vid: null, L: null } // บรรทัดเนื้อร้องล่าสุดที่โชว์ (ก่อนแก้เวลา) ไว้หาว่ากด "ตรงนี้" ที่บรรทัดไหน
async function syncLoad(vid) {
  if (sync.vid === vid && sync.loaded) return
  sync = { vid, off: 0, anchors: [], loaded: false }
  try { const v = await chordImgDb('get', '__sync:' + vid); if (sync.vid === vid && v) { sync.off = v.off || 0; sync.anchors = v.anchors || [] } } catch { /* ไม่เป็นไร */ }
  if (sync.vid === vid) sync.loaded = true
}
function syncSave() { if (sync.vid) chordImgDb('put', '__sync:' + sync.vid, { off: sync.off, anchors: sync.anchors, at: Date.now() }) ; lyrSig = '' }
/** เวลาที่ต้องเลื่อนของบรรทัดที่เวลาเดิม t */
function syncShift(vid, t) {
  if (sync.vid !== vid) return 0
  let d = sync.off
  for (const a of sync.anchors) if (t >= a.t0 - 0.05) d = sync.off + a.d
  return d
}
function syncApply(vid, L) { return !L || sync.vid !== vid || (!sync.off && !sync.anchors.length) ? L : L.map((x) => Object.assign({}, x, { t: x.t + syncShift(vid, x.t) })) }
function syncNudge(d) {
  const st = vstate
  if (!st || !st.vid) return
  if (sync.vid !== st.vid) sync = { vid: st.vid, off: 0, anchors: [], loaded: true }
  sync.off = Math.round((sync.off + d) * 10) / 10
  syncSave()
  notice('🕹 เลื่อนเนื้อร้องทั้งเพลง ' + (sync.off > 0 ? '+' : '') + sync.off + ' วิ (' + (sync.off > 0 ? 'ขึ้นช้าลง' : sync.off < 0 ? 'ขึ้นเร็วขึ้น' : 'ตามเดิม') + ') · จำไว้กับเพลงนี้', false)
}
/** กดตอนได้ยินคำแรกของบรรทัด → บรรทัดที่ใกล้เวลานี้ที่สุดเริ่มตรงนี้ บรรทัดหลังจากนั้นเลื่อนตาม */
function syncHere() {
  const st = vstate
  if (!st || !st.vid || lyrLast.vid !== st.vid || !lyrLast.L || !lyrLast.L.length) { notice('🕹 ยังไม่มีเนื้อร้องให้แก้', false); return }
  if (sync.vid !== st.vid) sync = { vid: st.vid, off: 0, anchors: [], loaded: true }
  const now = mediaNow()
  let best = null
  for (const x of lyrLast.L) { const tt = x.t + syncShift(st.vid, x.t), dd = Math.abs(tt - now); if (dd <= 8 && (!best || dd < best.dd)) best = { x, tt, dd } }
  if (!best) { notice('🕹 ไม่มีบรรทัดที่ใกล้ตอนนี้ (±8 วิ)', false); return }
  const cur = syncShift(st.vid, best.x.t) - sync.off
  const d = Math.round((cur + (now - best.tt)) * 10) / 10
  sync.anchors = sync.anchors.filter((a) => Math.abs(a.t0 - best.x.t) > 0.05)
  sync.anchors.push({ t0: best.x.t, d })
  sync.anchors.sort((a, b) => a.t0 - b.t0)
  syncSave()
  notice('📍 "' + String(best.x.s || '').slice(0, 24) + '" เริ่มตอนนี้ · บรรทัดถัดไปเลื่อนตาม (' + (now - best.tt > 0 ? '+' : '') + (Math.round((now - best.tt) * 10) / 10) + ' วิ)', false)
}
function syncReset() { if (!vstate) return; sync = { vid: vstate.vid, off: 0, anchors: [], loaded: true }; syncSave(); notice('🕹 ล้างการแก้เวลา — กลับเป็นเวลาอัตโนมัติ', false) }

// ---------- 📄 นำเข้าเนื้อเพลง: LRC/SRT = มีเวลาแล้ว (ใช้แทน LRCLIB) · TXT = ทำเป็นแผ่นเนื้อเพลง ระบบจับเวลาจากเสียง/คำบรรยาย ----------
async function importLyricsText(text, from) {
  const st = vstate
  if (!st || !st.vid) { notice('เปิดเพลงก่อน แล้วค่อยนำเข้าเนื้อเพลง', true); return }
  const kind = lyricsKind(text)
  if (kind === 'lrc' || kind === 'srt') {
    const lines = (kind === 'lrc' ? parseLrc(text) : parseSrt(text)).filter((x) => cleanLyrics([x.s]).length)
    if (lines.length < 3) { notice('อ่านเวลาในไฟล์ไม่ได้ (' + kind.toUpperCase() + ')', true); return }
    const meta = { artist: 'นำเข้าเอง', track: from + ' (' + kind.toUpperCase() + ')', dur: 0, diff: 0 }
    lrc = { vid: st.vid, status: 'found', lines, meta, at: Date.now() }
    lrcAl = { sig: '', res: null }
    await chordImgDb('put', '__lrc:' + st.vid, { lines, meta, at: Date.now(), user: true })
    lyrSig = ''; sheetSig = ''
    notice('📄 นำเข้าเนื้อเพลงมีเวลา ' + lines.length + ' บรรทัด (' + kind.toUpperCase() + ') — ใช้เป็นเวลาหลักแล้ว', false)
    return
  }
  const lines = cleanLyrics(String(text).split(/\r?\n/))
  if (lines.length < 3) { notice('ข้อความสั้นเกินไป ไม่น่าใช่เนื้อเพลง', true); return }
  const items = lines.map((t) => /^(INTRO|INSTRU|SOLO|OUTRO|HOOK)\b/i.test(t) ? { type: 'inst', label: t.split(/\s/)[0].toUpperCase(), chords: [], times: 0 } : { type: 'line', text: t, chords: [] })
  const v = (await chordImgDb('get', st.vid)) || {}
  v.ocr = items; v.src = 'paste'; v.at = v.at || Date.now()
  await chordImgDb('put', st.vid, v)
  sheetOcr = { vid: st.vid, items }; sheetSig = ''; sheetOcrSrc = 'paste'; lyrSig = ''
  notice('📄 นำเข้าเนื้อเพลง ' + items.filter((x) => x.type === 'line').length + ' บรรทัด — ระบบจับเวลาจาก ' + (lrc.lines ? 'LRC' : 'คำบรรยาย/เสียงร้อง') + ' ให้', false)
}
/** 📏 วัดความแม่นจริง: เดาเวลาจากเสียง/คำบรรยาย (ไม่ใช้ LRC) แล้วเทียบกับเวลาจาก LRC ที่เลื่อนให้ตรงแล้ว → คลาดเฉลี่ยกี่วินาที */
let accMeas = { sig: '', res: null }
/** ตัวนับผลจริงต่อเพลง (ดูใน diag): บรรทัดที่โชว์ · ไล่สีตามเสียงได้ · คอร์ดในบรรทัด/ที่ขยับตามเสียง · นับถอยหลัง · คอร์ดท่อนดนตรี/ที่จับจากเสียงได้ */
let lastKara = null
let lastTr = ''
let lyrTr = { vid: null, lines: [] } // 🌐 ซับแปล (คำแปลอัตโนมัติของคำบรรยาย YouTube)
/** คำแปลของช่วงเวลา t (บรรทัดที่กำลังร้อง) */
let lyrTrLive = { vid: null, text: '' }
// ---- ตัวแปลในเบราว์เซอร์ (ไม่มีคำบรรยายของ YouTube) ----
const trApi = { state: 'unknown', tr: null, from: '', to: '', cache: new Map(), busy: false }
const looksThai = (x) => /[\u0E00-\u0E7F]/.test(x || '')
async function trApiLine(text) {
  const to = S.transLang || 'th'
  if (!text || S.transOn === false) return ''
  const from = looksThai(text) ? 'th' : 'en'
  if (from === to.split('-')[0]) return ''
  const key = to + '|' + text
  if (trApi.cache.has(key)) return trApi.cache.get(key)
  const T = self.Translator || (self.translation && self.translation.createTranslator ? self.translation : null)
  if (!T || trApi.state === 'none') { trApi.state = 'none'; return S.trNet !== false ? trNetLine(text, from, to) : '' } // Edge ไม่มีตัวแปลในเครื่อง → ตัวแปลออนไลน์ฟรี (เปิด/ปิดได้)
  if (trApi.busy) return ''
  trApi.busy = true
  try {
    if (!trApi.tr || trApi.from !== from || trApi.to !== to) {
      if (self.Translator) {
        const av = await self.Translator.availability({ sourceLanguage: from, targetLanguage: to })
        if (av === 'unavailable') { trApi.state = 'none'; return '' }
        trApi.tr = await self.Translator.create({ sourceLanguage: from, targetLanguage: to })
      } else trApi.tr = await self.translation.createTranslator({ sourceLanguage: from, targetLanguage: to })
      trApi.from = from; trApi.to = to; trApi.state = 'ready'
    }
    const out = String(await trApi.tr.translate(text) || '').trim()
    trApi.cache.set(key, out); if (trApi.cache.size > 3000) trApi.cache.delete(trApi.cache.keys().next().value)
    return out
  } catch (e) { trApi.state = 'error:' + String((e && e.message) || e).slice(0, 60); return '' } finally { trApi.busy = false }
}
/** 🌐 ตัวแปลออนไลน์ฟรี MyMemory (ไม่ต้องใช้คีย์ · วันละ ~5,000 ตัวอักษร) · แปลแล้วเก็บในเครื่อง ไม่แปลซ้ำ */
const trNet = { busy: 0, state: '', until: 0, loaded: false, saveT: 0, pend: new Set() }
async function trNetLoad() { if (trNet.loaded) return; trNet.loaded = true; try { const o = await chrome.storage.local.get('trNetCache'); const c = o && o.trNetCache; if (c) for (const k in c) if (!trApi.cache.has(k)) trApi.cache.set(k, c[k]) } catch { /* ไม่มีคลัง */ } }
function trNetSave() { clearTimeout(trNet.saveT); trNet.saveT = setTimeout(() => { const o = {}; for (const k of [...trApi.cache.keys()].slice(-3000)) o[k] = trApi.cache.get(k); chrome.storage.local.set({ trNetCache: o }).catch(() => {}) }, 3000) }
async function trNetLine(text, from, to) {
  const key = to + '|' + text
  await trNetLoad()
  if (trApi.cache.has(key)) return trApi.cache.get(key)
  if (Date.now() < trNet.until || trNet.busy >= 2 || trNet.pend.has(key)) return ''
  trNet.busy++; trNet.pend.add(key)
  try {
    const r = await fetch('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text.slice(0, 450)) + '&langpair=' + from + '|' + to.split('-')[0], { signal: AbortSignal.timeout(7000) })
    const j = await r.json()
    const out = String((j && j.responseData && j.responseData.translatedText) || '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim()
    if (Number(j && j.responseStatus) === 429 || /USED ALL AVAILABLE FREE|QUOTA/i.test(out)) { trNet.until = Date.now() + 3 * 3600e3; trNet.state = 'ใช้โควตาฟรีวันนี้ครบแล้ว'; return '' }
    if (!out || out.toLowerCase() === text.toLowerCase()) { trApi.cache.set(key, ''); return '' }
    trApi.cache.set(key, out); trNet.state = 'ok'; trNetSave()
    return out
  } catch (e) { trNet.state = 'ล้ม: ' + String((e && e.message) || e).slice(0, 40); trNet.until = Date.now() + 20000; return '' } finally { trNet.busy--; trNet.pend.delete(key) }
}
let trApiFor = ''
let lyrSrcNow = ''
function trAt(st, t) {
  if (S.transOn === false || !st) return ''
  // เนื้อเพลงมาจาก LRC/หน้าคอร์ด/AI → แปลบรรทัดที่โชว์เอง (ตรงบรรทัดแน่นอน) · ตัวแปลออนไลน์ใช้ไม่ได้ตอนนี้ → ใช้คำแปลซับ YouTube แบบเดิม
  if (lyrSrcNow && lyrSrcNow !== 'yt' && trApiFor && S.trNet !== false && Date.now() >= trNet.until) {
    const k = (S.transLang || 'th') + '|' + trApiFor
    if (trApi.cache.has(k)) return trApi.cache.get(k)
    trApiLine(trApiFor)
    return ''
  }
  if (lyrTrLive.vid === st.vid && lyrTrLive.text) return lyrTrLive.text // คำแปลจากจอของ YouTube
  // ไม่มีคำแปลของ YouTube → แปลบรรทัดที่โชว์อยู่ด้วยตัวแปลในเบราว์เซอร์
  if (!(lyrTr.vid === st.vid && lyrTr.lines.length)) {
    const cur = trApiFor
    if (cur) { const k = (S.transLang || 'th') + '|' + cur; if (trApi.cache.has(k)) return trApi.cache.get(k); trApiLine(cur) }
    return ''
  }
  if (lyrTr.vid !== st.vid || !lyrTr.lines.length) return ''
  let hit = ''
  for (const x of lyrTr.lines) { if (x.t > t) break; if (x.t + Math.max(x.d || 0, 3) > t) hit = x.s }
  return hit
}
let tst = { vid: null, lines: 0, kf: 0, ch: 0, chSnap: 0, cd: 0, inst: 0, instSnap: 0, kL: null, kC: null, kI: null }
function tstFor(vid) { if (tst.vid !== vid) tst = { vid, lines: 0, kf: 0, ch: 0, chSnap: 0, cd: 0, inst: 0, instSnap: 0, kL: null, kC: null, kI: null }; return tst }
function measureAccuracy(st) {
  const A = lrcAl.res
  if (!st || !A || !A.confident || sheetOcr.vid !== st.vid || !sheetOcr.items.length) return null
  const P = vox.vid === st.vid ? vox.phr : null
  const sig = st.vid + '|' + lrcAl.sig + '|' + sheetOcr.items.length
  if (sig === accMeas.sig) return accMeas.res
  const T = lyr.vid === st.vid && lyr.mode === 'full' ? lyr.lines : []
  const guess = alignLines(sheetOcr.items, T, st.dur, P, voxCovered(st)).items.filter((x) => x.type === 'line')
  const truth = alignLines(sheetOcr.items, A.lines, st.dur, null).items.filter((x) => x.type === 'line')
  const diffs = []
  for (let i = 0; i < Math.min(guess.length, truth.length); i++) if (truth[i].hit && guess[i].t != null) diffs.push(Math.abs(guess[i].t - truth[i].t))
  diffs.sort((a, b) => a - b)
  accMeas = { sig, res: diffs.length >= 5 ? { n: diffs.length, mean: diffs.reduce((a, b) => a + b, 0) / diffs.length, med: diffs[Math.floor(diffs.length / 2)], within1: diffs.filter((d) => d <= 1).length } : null }
  return accMeas.res
}

// ---------- 🎼 เนื้อเพลงมีเวลากำกับ (LRCLIB · คนทำเวลาไว้) ----------
// ค้นทันทีที่เปิดเพลง (ทำพร้อมการแยกเสียง) · จำไว้ต่อเพลงในเครื่อง · ไม่เจอก็จำไว้ 3 วัน ไม่ค้นซ้ำทุกครั้ง
const LRC_V = 2 // รุ่นตัวค้น (เปลี่ยนเมื่อตัวแยกชื่อเพลงดีขึ้น → ค้นเพลงที่เคยไม่เจอใหม่)
let lrc = { vid: null, status: '', lines: null, meta: null, at: 0 }
let lrcAl = { sig: '', res: null }
async function lrcTick() {
  const st = vstate
  if (!enabled || !st || !st.vid || st.ad || !(st.dur > 30) || !st.title) return
  if (lrc.vid === st.vid) return
  if (notMusic(st)) return // ไม่ใช่เพลง = ไม่ค้นเนื้อเพลงในเน็ต
  if (!titleOk(st)) return // ชื่อยังเป็นของเพลงก่อน → ค้นแล้วได้เนื้อเพลงเก่า
  lrc = { vid: st.vid, status: 'searching', lines: null, meta: null, at: Date.now() }
  lrcAl = { sig: '', res: null }
  const vid = st.vid
  try {
    const c = await chordImgDb('get', '__lrc:' + vid)
    // ของที่บันทึกไว้ต้องเป็นเพลงนี้ (เคยบันทึกเนื้อเพลงของเพลงก่อนไว้ผิดคลิป) — ไม่ตรง = ทิ้ง ค้นใหม่
    if (c && c.lines && c.meta && c.meta.track && !c.user && !songMatch(st.title, c.meta.track) && !songMatch(c.meta.track, st.title)) { await chordImgDb('delete', '__lrc:' + vid) }
    else if (c && (c.lines || (c.none && c.v === LRC_V && Date.now() - c.at < 3 * 86400000))) {
      if (lrc.vid !== vid) return
      lrc = { vid, status: c.lines ? 'found' : 'none', lines: c.lines || null, meta: c.meta || null, at: Date.now() }
      return
    }
    const { song, artist } = songParts(st.title)
    const ask = async (q) => {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000)
      try { const r = await fetch('https://lrclib.net/api/search?q=' + encodeURIComponent(q), { signal: ctl.signal }); return r.ok ? await r.json() : [] } finally { clearTimeout(tm) }
    }
    let pick = null
    for (const q of [song && artist ? song + ' ' + artist : '', song].filter(Boolean)) {
      pick = pickLrc(await ask(q), { song, artist, dur: st.dur, title: st.title })
      if (pick) break
    }
    if (lrc.vid !== vid) return
    if (pick) {
      const lines = parseLrc(pick.r.syncedLyrics)
      const meta = { artist: pick.r.artistName, track: pick.r.trackName, dur: pick.r.duration, diff: Math.round(pick.diff || 0) }
      lrc = { vid, status: lines.length >= 3 ? 'found' : 'none', lines: lines.length >= 3 ? lines : null, meta, at: Date.now() }
      await chordImgDb('put', '__lrc:' + vid, lrc.lines ? { lines, meta, at: Date.now() } : { none: true, v: LRC_V, at: Date.now() })
      if (lrc.lines) notice('🎼 เจอเนื้อเพลงมีเวลากำกับ: ' + meta.artist + ' – ' + meta.track + ' (' + lines.length + ' บรรทัด)', false)
    } else {
      lrc = { vid, status: 'none', lines: null, meta: null, at: Date.now() }
      await chordImgDb('put', '__lrc:' + vid, { none: true, v: LRC_V, at: Date.now() })
    }
  } catch { if (lrc.vid === vid) lrc.status = 'error' }
}
setInterval(() => profRun('ค้นเนื้อเพลงมีเวลา', lrcTick), 1000)
/** เนื้อเพลง LRC ที่เลื่อนให้ตรงวิดีโอแล้ว (คำนวณใหม่เมื่อวิเคราะห์เสียงร้องได้เพิ่ม) · null = ไม่มี */
/** LRC ที่เทียบเสียงไม่มั่นใจ: เลื่อนตามค่าที่ดีที่สุดที่หาได้ (ใช้เมื่อไม่มีเนื้อเพลงแหล่งอื่น) */
function lrcGuess(st) {
  if (!st || lrc.vid !== st.vid || !lrc.lines) return null
  const g = lrcAl.vid === st.vid && lrcAl.res ? lrcAl.res.guess || 0 : 0
  return lrc.lines.map((x) => Object.assign({}, x, { t: x.t + g, conf: 'guess' }))
}
function lrcTimed(st) {
  if (!st || lrc.vid !== st.vid || !lrc.lines) return null
  const P = vox.vid === st.vid ? vox.phr : null, cov = voxRange(st)
  const sig = st.vid + '|' + lrc.lines.length + '|' + (P ? P.length + ':' + vox.doneN : 0)
  if (sig !== lrcAl.sig) {
    // ช่วงค้นค่าเลื่อนตามความยาว: คลิปยาวกว่าเพลงต้นฉบับ D วิ → อินโทรเพิ่ม 0…D วิ (±3) · ไม่รู้ความยาว = ค้นกว้างเหมือนเดิม
    const D = lrc.meta && lrc.meta.dur > 0 && st.dur > 0 ? st.dur - lrc.meta.dur : null
    const range = D == null ? null : { min: Math.min(0, D) - 3, max: Math.max(0, D) + 3 }
    const nu = alignLrc(lrc.lines, P, cov, range), old = lrcAl.vid === st.vid ? lrcAl.res : null
    // ไม่มีเสียงร้องให้เทียบ (คลิปคาราโอเกะ = ดนตรีล้วน · วัดจริง 22 พ.ย. GMM Karaoke ทบ.2: เทียบได้ 2/55 บรรทัด ค่าเดาเดิม +5.6/+9.9 วิ → ซับขึ้นก่อนร้องจริง ~15 วิ)
    // คลิปยาวกว่าเพลงต้นฉบับ D วิ ส่วนใหญ่คืออินโทร/ป้ายชื่อเพลงที่เพิ่มด้านหน้า → ใช้ D แทนค่าเดาจากเสียงดนตรี
    // 🔎 ระบบตรวจเอง (เจ้าของ 22 พ.ย.: 'ให้ระบบมันรู้ ไม่ใช่นายรู้'):
    //   1) วัดเองว่าเพลงนี้มีเสียงร้องไหม จากเสียงร้องที่แยกได้ (สัดส่วนช่วงที่ดังเกินเกณฑ์) — ไม่ต้องพึ่งชื่อคลิป
    //   2) เทียบไม่มั่นใจ แต่มีเสียงร้อง → ค้นค่าเลื่อนกว้างขึ้นเอง (−30…+120 วิ) แล้วใช้ถ้ามั่นใจ
    //   3) ไม่มีเสียงร้อง (คาราโอเกะ/ดนตรีล้วน) → เลื่อนตามอินโทรที่เพิ่ม (ความยาวคลิป − ความยาวเพลงต้นฉบับ)
    const vDone = vox.vid === st.vid && vox.chunks ? vox.doneN / vox.chunks.length : 0
    const noVoc = vDone >= 0.6 && vox.pres != null && vox.pres < VOX_NOVOC
    nu.noVoc = noVoc
    if (!nu.confident && !noVoc && vDone >= 0.5 && P && P.length >= 6) {
      const wide = alignLrc(lrc.lines, P, cov, { min: -30, max: 120 })
      if (wide.confident) { Object.assign(nu, wide); nu.why = 'wide' }
    }
    if (!nu.confident && D != null && D > 3) {
      const kara = /คาราโอเกะ|karaoke|instrumental|ดนตรีล้วน/i.test(String(st.title || ''))
      if (noVoc || kara) { nu.guess = Math.round(D * 10) / 10; nu.why = noVoc ? 'novoc' : 'kara' }
    }
    let keep = false
    if (old && old.confident && !nu.confident) keep = true // ผลใหม่ไม่มั่นใจ (ค่าเลื่อน 0) → ไม่ถอยกลับ
    else if (old && old.confident && nu.confident && Math.abs(nu.offset - old.offset) > 0.3 && nu.hit <= old.hit) keep = true // ไม่ดีกว่าเดิม = ไม่สลับไปมา
    lrcAl = { sig, vid: st.vid, res: keep ? old : nu }
  }
  // เทียบกับเสียงร้องไม่มั่นใจ: ความยาวคลิปตรงกับเพลงต้นฉบับ (±3 วิ) = เวลาเดิมของ LRC ใช้ได้เลย
  // ไม่ตรง (MV มีอินโทร/ตัดต่อ) = ห้ามใช้เวลา LRC (เคยคลาด 12–18 วิ) → ให้แหล่งอื่น (คำบรรยาย/จังหวะร้องจริง) จับเวลาแทน
  const Dn = lrc.meta && lrc.meta.dur > 0 && st.dur > 0 ? Math.abs(st.dur - lrc.meta.dur) : Infinity
  if (lrcAl.res && !lrcAl.res.confident && Dn > 3) return null
  return lrcAl.res
}

/** จังหวะไล่สีของบรรทัด [t0, t0+d) จากพลังเสียงร้องที่แยกแล้ว: ช่วงที่ร้อง = เดินหน้า · ช่วงเงียบ/หายใจ = แทบหยุด
 *  คืน [[สัดส่วนเวลา, สัดส่วนที่ไล่แล้ว], ...] หรือ null ถ้ายังไม่มีข้อมูลเสียงช่วงนั้น */
function voiceKeyframes(st, t0, d) {
  if (!st || vox.vid !== st.vid || !vox.rms || !(d > 0.6) || !(vox.thr > 0)) return null
  const N = 16, a = Math.floor(t0 / VOX_STEP), b = Math.ceil((t0 + d) / VOX_STEP)
  if (a < 0 || b > vox.rms.length) return null
  const w = []
  for (let i = 0; i < N; i++) {
    const s0 = a + Math.floor(((b - a) * i) / N), s1 = a + Math.floor(((b - a) * (i + 1)) / N)
    let e = 0, c = 0
    for (let j = s0; j < Math.max(s0 + 1, s1); j++) { if (vox.rms[j] < 0) return null; e += vox.rms[j]; c++ }
    w.push(e / c > vox.thr ? 1 : 0.12)
  }
  const sum = w.reduce((x, y) => x + y, 0)
  if (sum < 2) return null
  const kf = [[0, 0]]
  let acc = 0
  for (let i = 0; i < N; i++) { acc += w[i]; kf.push([(i + 1) / N, acc / sum]) }
  return kf.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000])
}

// ---------- 🎙 จังหวะร้องจริง: วัดพลังเสียงร้องจากเสียงที่ตัวแยกเสียงของเราแยกไว้ (RAM/ดิสก์) → ช่วงที่ร้อง ----------
// ไม่ต้องใช้ AI เพิ่ม (คิดเลขเบาๆ) · หยุดวิดีโอ/รอใต้แมว = อ่านจากดิสก์ได้ · เล่นอยู่ = ใช้เฉพาะที่อยู่ใน RAM (ไม่อ่านดิสก์ให้ภาพกระตุก)
const VOX_STEP = 0.05, VOX_CHUNK = 10
const VOX_NOVOC = 8 / 100 // ช่วงที่มีเสียงร้องดังพอ < 8% ของเพลง = ไม่มีเสียงร้อง (ดนตรีล้วน/คาราโอเกะ) — ปรับตามที่วัดจริง
/** วิเคราะห์เสียงร้องต่อเนื่องจากต้นเพลงได้ถึงวินาทีที่เท่าไร (ช่วงที่ยังไม่ได้วิเคราะห์ ห้ามเดาว่าร้องตรงไหน) */
/** ช่วงต่อเนื่องที่วิเคราะห์เสียงร้องแล้วยาวที่สุด [เริ่ม, ถึง) วินาที — เปิดระบบกลางเพลงก็ใช้ได้ (ไม่ต้องเริ่มที่ 0) */
function voxRange(st) {
  if (!st || vox.vid !== st.vid || !vox.chunks) return [0, 0]
  let best = [0, 0], i = 0
  const C = vox.chunks
  while (i < C.length) {
    if (!C[i]) { i++; continue }
    let j = i; while (j < C.length && C[j]) j++
    if (j - i > (best[1] - best[0]) / VOX_CHUNK) best = [i * VOX_CHUNK, j >= C.length ? Infinity : j * VOX_CHUNK]
    i = j
  }
  return best
}
function voxCovered(st) {
  if (!st || vox.vid !== st.vid || !vox.chunks) return 0
  let n = 0
  while (n < vox.chunks.length && vox.chunks[n]) n++
  return n >= vox.chunks.length ? Infinity : n * VOX_CHUNK
}
let vox = { vid: null, rms: null, chunks: null, doneN: 0, phr: null, busy: false, at: 0 }
/** คำนวณช่วงร้อง + เกณฑ์เสียงร้อง จากความดังเสียงร้องที่วัดได้ */
function voxFinish(v) {
  v.phr = vocalPhrases(v.rms, VOX_STEP)
  const a = []
  for (let q = 0; q < v.rms.length; q += 4) if (v.rms[q] >= 0) a.push(v.rms[q])
  a.sort((x, y) => x - y)
  if (a.length > 20) { const p95 = a[Math.floor(a.length * 0.95)], fl = a[Math.floor(a.length * 0.2)]; v.thr = Math.max(fl * 2, fl + (p95 - fl) * 0.15); v.p95 = p95; v.p50 = a[a.length >> 1]; v.pres = a.filter((x) => x >= 0.03).length / a.length }
}
/** 🎙 จับจังหวะร้องย้อนหลังให้ทุกเพลงที่แยกไว้ (เจ้าของ 22 พ.ย.: ทำทุกเพลงให้เป็นมาตรฐาน) */
const voxAll = { list: null, i: 0, done: 0, had: 0, skip: 0, total: 0, busy: false, cur: null, at: 0, finished: false, startAt: performance.now() + 20000 }
async function voxAllTick() {
  if (voxAll.busy || voxAll.finished || performance.now() < voxAll.startAt) return
  // เครื่องต้องว่าง: ไม่ได้เตรียม/แยกเพลงอยู่ · ไม่ตึง · ภาพลื่น (หรือไม่ได้เล่นอะไร)
  const st = vstate
  const playing = st && !st.paused && !st.ad
  if (press.lv || (prep && !prep.soft) || (engine.inSep > 0) || playing) return // เล่นอยู่ = ไม่ทำ (เดิมทำตอนภาพ ≥55 FPS → CPU 97% ภาพตกเฟรม · สมุดบั๊ก 23 พ.ย. 21:29)
  voxAll.busy = true
  try {
    if (!voxAll.list) {
      const best = new Map() // vid → เพลงที่มีก้อนมากสุด (บางเพลงมีหลายระดับคุณภาพ)
      for (const m of await listSongs()) {
        const [vid, kind] = String(m.key || '').split('|')
        if (!vid || !(m.duration > 0) || !m.blocks) continue
        const need = Math.ceil(Math.max(1, m.duration - 2))
        if (m.blocks.length < need * 0.95) continue // แยกไม่ถึง 95% (เกณฑ์เดียวกับรายการ ✅) → ไว้แยกต่อตอนเปิดเพลง
        const o = best.get(vid)
        if (!o || m.blocks.length > o.blocks.length) best.set(vid, { key: m.key, vid, kind, dur: m.duration, ch: m.channels, blocks: m.blocks })
      }
      voxAll.list = [...best.values()]
      voxAll.total = voxAll.list.length
    }
    if (!voxAll.cur) {
      while (voxAll.i < voxAll.list.length) {
        const m = voxAll.list[voxAll.i++]
        if (vox.vid === m.vid) { voxAll.had++; continue } // เพลงที่เปิดอยู่ วัดเองอยู่แล้ว
        const c = await chordImgDb('get', '__vox:' + m.vid)
        if (c && c.v === 1 && c.chunks && c.chunks.every((x) => x)) { voxAll.had++; continue }
        voxAll.cur = { m, rms: new Float32Array(Math.ceil(m.dur / VOX_STEP)).fill(-1), chunks: new Uint8Array(Math.ceil(m.dur / VOX_CHUNK)), c: 0, have: new Set(m.blocks) }
        break
      }
      if (!voxAll.cur) {
        voxAll.finished = true
        if (voxAll.done) notice('🎙 จับจังหวะร้องครบทุกเพลงที่แยกไว้แล้ว (' + (voxAll.done + voxAll.had) + ' เพลง) — เปิดซ้ำซับตรงทันที ไม่ต้องจับใหม่', false)
        return
      }
    }
    const w = voxAll.cur, m = w.m, B = RATE
    const ch = m.kind === 'karaoke' ? [0, 1] : [6, 7]
    if (!(m.ch > ch[1])) { voxAll.skip++; voxAll.cur = null; return }
    const from = w.c * VOX_CHUNK, to = Math.min(m.dur, from + VOX_CHUNK)
    const idxs = []
    for (let i = Math.floor(from); i < Math.ceil(to); i++) if (w.have.has(i)) idxs.push(i)
    if (idxs.length) {
      const items = await getBlocks(m.key, m.ch, B, idxs)
      const total = Math.ceil(to * RATE), i0 = Math.floor(from)
      const a = new Float32Array(Math.max(0, total - i0 * B))
      for (const { idx, planes } of items) {
        const n = Math.min(B, total - idx * B), l = planes[ch[0]], r = planes[ch[1]]
        for (let k = 0; k < n; k++) a[(idx - i0) * B + k] = (l[k] + r[k]) / 65536
      }
      const W = Math.round(VOX_STEP * RATE), base = Math.round(from / VOX_STEP)
      for (let k = 0; k * W < a.length; k++) {
        let e = 0
        const end = Math.min(a.length, (k + 1) * W)
        for (let j = k * W; j < end; j++) e += a[j] * a[j]
        if (base + k < w.rms.length) w.rms[base + k] = Math.sqrt(e / Math.max(1, end - k * W))
      }
      if (items.length === idxs.length) w.chunks[w.c] = 1
    }
    w.c++
    if (w.c >= w.chunks.length) {
      await chordImgDb('put', '__vox:' + m.vid, { v: 1, dur: m.dur, rms: w.rms, chunks: w.chunks, at: Date.now(), bg: true })
      voxAll.done++
      voxAll.cur = null
    }
  } catch { voxAll.cur = null } finally { voxAll.busy = false }
}
setInterval(() => profRun('จังหวะร้องทุกเพลง', () => guardRun('จังหวะร้องทุกเพลง', voxAllTick)), 600)
/** 💾 บันทึกจังหวะร้องลงเครื่อง (ครบทั้งเพลง = บันทึกทันที · ยังไม่ครบ = ทุก 4 วิ) — เปิดซ้ำไม่ต้องจับใหม่ */
function voxSaveSoon(v) {
  clearTimeout(v.saveT)
  v.saveT = setTimeout(() => {
    if (vox !== v || !v.vid) return
    chordImgDb('put', '__vox:' + v.vid, { v: 1, dur: v.dur, rms: v.rms, chunks: v.chunks, at: Date.now() })
  }, v.doneN >= v.chunks.length ? 200 : 4000)
}
async function voxTick() {
  const st = vstate
  if (!enabled || S.light || !st || !st.vid || !(st.dur > 0) || st.ad) return
  if (!(sheetOcr.vid === st.vid && sheetOcr.items.length) && !S.lyrics) return // ไม่มีแผ่นคอร์ด/เนื้อเพลง = ไม่ต้องวัด
  if (vox.vid !== st.vid) {
    const nC = Math.ceil(st.dur / VOX_CHUNK)
    vox = { vid: st.vid, dur: st.dur, rms: new Float32Array(Math.ceil(st.dur / VOX_STEP)).fill(-1), chunks: new Uint8Array(nC), doneN: 0, phr: null, busy: false, at: 0, loading: true, fromDisk: false }
    const v = vox
    // 💾 เคยวัดไว้แล้ว → โหลดคืนทันที (ไม่ต้องจับจังหวะใหม่)
    chordImgDb('get', '__vox:' + v.vid).then((c) => {
      if (vox === v && c && c.v === 1 && Math.abs((c.dur || 0) - v.dur) < 1.5 && c.rms && c.chunks) {
        v.rms.set(c.rms.subarray(0, Math.min(c.rms.length, v.rms.length))); v.chunks.set(c.chunks.subarray(0, Math.min(c.chunks.length, v.chunks.length)))
        v.doneN = 0; for (let i = 0; i < v.chunks.length; i++) if (v.chunks[i]) v.doneN++
        voxFinish(v); v.fromDisk = true
      }
      v.loading = false
    }).catch(() => { v.loading = false })
  }
  if (vox.loading || vox.busy || vox.doneN >= vox.chunks.length) return
  const idle = st.paused || (prep && !prep.soft)
  const now = performance.now()
  if (now - vox.at < (idle ? 300 : 1200)) return // เล่นอยู่: ทุก 1.2 วิ (อ่านจาก RAM เบามาก · อ่านดิสก์ยังมีเงื่อนไขด้านล่าง)
  vox.at = now
  const B = engine.stems.block
  for (let c = 0; c < vox.chunks.length; c++) {
    if (vox.chunks[c]) continue
    const from = c * VOX_CHUNK, to = Math.min(st.dur, from + VOX_CHUNK)
    let ok = true, ram = true
    for (let i = Math.floor(from); i < Math.ceil(to); i++) {
      const n = Math.min(B, Math.ceil(st.dur * RATE) - i * B)
      if (n <= 0) break
      if (engine.stems.has(i * B, n)) continue
      ram = false
      if (!(disk.key && disk.saved.has(i))) { ok = false; break }
    }
    // เล่นอยู่: อ่านจากดิสก์ได้เฉพาะตอนภาพลื่น (≥ 50 FPS) และแยกล่วงหน้าพอ · ทีละ 10 วิ ทุก 2.5 วิ — ไม่งั้นเพลงที่แยกไว้แล้วไม่มีจังหวะร้อง คำร้องเลยไม่ตรง
    if (!ok || (!ram && !idle && !(lastPerf && lastPerf.fps >= 50 && press.lv === 0 && readyAhead(mediaNow(), 60) >= 20))) continue
    vox.busy = true
    const vid = st.vid
    try {
      const a = await readVocals(from, to)
      if (a && vox.vid === vid) {
        const W = Math.round(VOX_STEP * RATE), base = Math.round(from / VOX_STEP)
        for (let k = 0; k * W < a.length; k++) {
          let e = 0
          const m = Math.min(a.length, (k + 1) * W)
          for (let j = k * W; j < m; j++) e += a[j] * a[j]
          if (base + k < vox.rms.length) vox.rms[base + k] = Math.sqrt(e / Math.max(1, m - k * W))
        }
        vox.chunks[c] = 1; vox.doneN++
        voxFinish(vox)
        voxSaveSoon(vox)
      }
    } catch { /* อ่านไม่ได้ ลองใหม่รอบหน้า */ }
    vox.busy = false
    return // ทีละ 10 วิ ไม่แย่งเครื่อง
  }
}
setInterval(() => profRun('จังหวะร้อง', voxTick), 300)
/** 🎯 ตรงกับเสียงแค่ไหน: ป้ายในแผ่นคอร์ด + แจ้งเตือนเมื่อดีขึ้นชัดๆ */
let matchShown = { vid: null, pct: -1 }
function matchInfo(A) {
  const pct = A && A.lines ? Math.min(100, Math.round(((A.matched + (A.byVoice || 0) * 0.5) / A.lines) * 100)) : 0
  return { pct, cls: pct >= 70 ? 'good' : pct >= 40 ? 'mid' : 'low', text: pct >= 70 ? 'ตรงกับเสียงดีมาก' : pct >= 40 ? 'ตรงกับเสียงบางส่วน' : A && A.matched ? 'ตรงกับเสียงน้อย' : 'ยังไม่รู้เวลาที่ร้อง' }
}
function paintSyncBadge(st, A) {
  const el = $('shMatch')
  if (!A || !A.lines) { el.hidden = true; return }
  const m = matchInfo(A)
  el.hidden = false
  el.className = 'sh-match ' + m.cls
  const hint = m.pct >= 70 ? '' : aiLyr.busy ? ' · 🐱 น้องแมวกำลังฟังเพิ่ม ' + aiLyr.pct + '%' : ' · หยุดวิดีโอสักครู่ ให้น้องแมวฟังเพิ่ม จะตรงขึ้น'
  el.replaceChildren(mk('span', '', '🎯'), mk('b', '', m.pct + '%'), (() => { const b = mk('span', 'bar'); const i = mk('i'); i.style.width = m.pct + '%'; b.append(i); return b })(), mk('span', '', m.text + ' (' + A.matched + '/' + A.lines + ' บรรทัด)' + hint))
  // แจ้งเตือนเมื่อเปลี่ยนเพลง หรือดีขึ้นตั้งแต่ 10% ขึ้นไป
  if (matchShown.vid !== st.vid || m.pct >= matchShown.pct + 10) {
    if (matchShown.vid === st.vid || m.pct > 0) notice('🎯 เนื้อเพลงจากรูป ' + m.text + ' ' + m.pct + '% (' + A.matched + '/' + A.lines + ' บรรทัด)', false)
    matchShown = { vid: st.vid, pct: m.pct }
  }
}
/** แผ่นคอร์ดจากรูปที่แคป: คำ/คอร์ดถูกต้องตามรูป · เวลาจากการจับคู่ → ไฮไลต์บรรทัดที่ร้อง · คอร์ดเปลี่ยนตามคีย์/คาโป้ */
function sheetOcrTick(st) {
  const box = $('shBody')
  const shift = S.key - (S.capo || 0)
  const A = ocrTimed(st)
  const items = A.items
  paintSyncBadge(st, A)
  const sig = 'ocr|' + A.sig + '|' + shift
  if (sig !== sheetSig) {
    sheetSig = sig; sheetNow = -2
    const frag = document.createDocumentFragment()
    const timing = A.matched ? 'ไฮไลต์ตามเสียงร้อง' : 'เลื่อนตามเพลงคร่าวๆ — กด "🐱 ให้ AI ฟังเนื้อเพลง" ให้ตรงเสียง'
    frag.append(mk('div', 'sh-src', (sheetOcrSrc === 'web' ? '🌐 จากหน้าเว็บคอร์ด' : '📷 จากรูปที่แคปไว้') + (shift ? ' · เปลี่ยนคีย์ ' + (shift > 0 ? '+' : '') + shift : '') + ' · ' + timing))
    if (!A.matched) { const b = mk('button', 'sh-ai', '🐱 ให้ AI ฟังเนื้อเพลง (จับเวลาให้ตรงเสียง)'); b.id = 'shAiNow'; const w = mk('div', 'sh-src'); w.append(b); frag.append(w) }
    items.forEach((it, i) => {
      const row = mk('div', 'sh-it' + (it.type === 'inst' ? ' sh-inst' : ''))
      row.dataset.t = it.t
      row.dataset.i = i
      if (it.type === 'inst') row.append(mk('b', '', (it.label || 'ดนตรี') + ' :'), mk('span', '', it.chords.map((c) => transposeChord(c, shift)).join(' | ') + (it.times ? '  (' + it.times + ' รอบ)' : '')))
      else {
        const ln = mk('span', 'sh-ln' + (it.chords.length ? ' hc' : ''), it.text)
        for (const c of it.chords) { const ch = mk('span', 'sh-ch', transposeChord(c.name, shift)); ch.style.left = c.pos * 92 + '%'; ln.append(ch) }
        row.append(ln)
      }
      frag.append(row)
    })
    box.replaceChildren(frag)
  }
  // ไฮไลต์บรรทัดที่กำลังร้อง + เลื่อนตาม
  const k = sheetIndexAt(items, mediaNow() + 0.6) // ไฮไลต์ก่อนร้องนิดหน่อย
  if (k !== sheetNow) {
    const old = box.querySelector('.sh-it.now'); if (old) old.classList.remove('now')
    const cur = k >= 0 ? box.querySelector('.sh-it[data-i="' + k + '"]') : null
    if (cur) { cur.classList.add('now'); if (S.sheetFollow !== false) cur.scrollIntoView({ block: 'center', behavior: sheetNow === -2 ? 'auto' : 'smooth' }) }
    sheetNow = k
  }
}
/** สร้างแผ่นใหม่เมื่อเนื้อเพลง/คอร์ดเปลี่ยน (ไม่เกินทุก 2 วิ) · ไฮไลต์บรรทัดที่กำลังร้อง · เลื่อนตาม */
function sheetTick(force) {
  if (!sheetOpen()) return
  const st = vstate
  if (st && sheetOcr.vid === st.vid && sheetOcr.items.length) return sheetOcrTick(st)
  $('shMatch').hidden = true
  const now = performance.now()
  const L = sheetLines(st)
  const sig = (st && st.vid) + '|' + L.length + '|' + chordLine.size + '|' + S.key + '|' + (S.capo || 0) + (L.length ? '' : '|' + aiLyr.pct + aiLyr.busy + !!aiLyr.force)
  const box = $('shBody')
  if (sig !== sheetSig && (force || now - sheetBuiltAt > 2000)) {
    sheetSig = sig; sheetBuiltAt = now; sheetNow = -2
    if (!L.length) {
      const aiNow = aiLyr.force && st && aiLyr.vid === st.vid
      const msg = mk('div', 'sh-empty', aiNow
        ? '🐱 AI กำลังฟังเนื้อเพลงจากเสียงร้องที่แยกแล้ว ' + (aiLyr.busy ? aiLyr.pct + '%' : '…') + ' — เนื้อเพลงจะขึ้นที่นี่ทีละช่วง (หยุดวิดีโอไว้จะเร็วที่สุด)' + (aiLyr.err ? ' · ล้ม: ' + aiLyr.err.slice(0, 50) + ' จะลองใหม่' : '')
        : !st ? 'เปิดคลิปเพลงก่อน' : lyr.mode === 'loading' ? 'กำลังหาเนื้อเพลง…' : lyr.mode === 'live' ? 'คลิปนี้ YouTube มีแต่คำบรรยายสด (ไม่มีเวลากำกับ)' : 'ยังไม่มีเนื้อเพลงของคลิปนี้')
      if (st && !aiNow) { msg.append(document.createElement('br')); const b = mk('button', 'sh-ai', '🐱 ให้ AI ฟังเนื้อเพลงตอนนี้'); b.id = 'shAiNow'; msg.append(b) }
      box.replaceChildren(msg)
      sheetItems = []
      return
    }
    sheetItems = buildSheet(L, sheetChordAt, st && st.dur)
    const frag = document.createDocumentFragment()
    sheetItems.forEach((it, i) => {
      const row = mk('div', 'sh-it' + (it.type === 'inst' ? ' sh-inst' : ''))
      row.dataset.t = it.t
      row.dataset.i = i
      if (it.type === 'inst') {
        row.append(mk('b', '', it.label + ' :'), mk('span', '', it.chords.length ? it.chords.join(' | ') : '…'))
      } else {
        const ln = mk('span', 'sh-ln' + (it.chords.length ? ' hc' : ''), it.text)
        for (const c of it.chords) { const ch = mk('span', 'sh-ch', c.name); ch.style.left = c.pos * 92 + '%'; ln.append(ch) }
        row.append(ln)
      }
      frag.append(row)
    })
    box.replaceChildren(frag)
  }
  const k = sheetIndexAt(sheetItems, mediaNow() + 0.6) // ไฮไลต์ก่อนร้องนิดหน่อย
  if (k !== sheetNow) {
    const old = box.querySelector('.sh-it.now'); if (old) old.classList.remove('now')
    const cur = k >= 0 ? box.children[k] : null
    if (cur) {
      cur.classList.add('now')
      if (S.sheetFollow !== false) cur.scrollIntoView({ block: 'center', inline: 'center', behavior: sheetNow === -2 ? 'auto' : 'smooth' })
    }
    sheetNow = k
  }
}

// ---------- ⏱ ภาระของแต่ละฟีเจอร์ในแผง (มิลลิวินาทีที่ใช้ต่อวินาที วัดจริง) ----------
const prof = {}, profSince = performance.now()
/** งานตามจังหวะ: พังแล้วไม่ลามไปงานอื่น · จำข้อผิดพลาดล่าสุดไว้ส่งในตรวจอาการ */
let loopErr = null
function safeRun(name, fn) {
  try { profRun(name, fn) } catch (e) {
    const msg = name + ': ' + String((e && e.message) || e)
    const at = String((e && e.stack) || '').split('\n').slice(1, 3).map((x) => x.trim().replace(/^at /, '').replace(/chrome-extension:\/\/[^/]+\//, '')).join(' < ')
    if (!loopErr || loopErr.msg !== msg) loopErr = { msg, at, n: 0, first: Date.now() }
    loopErr.n++; loopErr.last = Date.now()
    if (loopErr.n === 1) console.error('[แยกเสียง] ' + msg, e)
  }
}
/** คำขอไปเครื่องยนต์บนเครื่อง: ตัดที่ 4 วิ — เบราว์เซอร์เปิดได้ 6 ช่องต่อเครื่อง ค้างสะสมแล้วคำขออื่นติดหมด (วัดจริง 20 พ.ย.) */
function engFetch(url, opt) {
  let sig
  try { sig = AbortSignal.timeout(4000) } catch { sig = undefined }
  return fetch(url, Object.assign({}, opt || {}, sig ? { signal: sig } : {}))
}
function profRun(name, fn, ...a) {
  const t0 = performance.now()
  try { return fn(...a) } finally {
    const p = prof[name] || (prof[name] = { ms: 0, n: 0, max: 0 })
    const dt = performance.now() - t0
    p.ms += dt; p.n++; if (dt > p.max) p.max = dt
  }
}

// ---------- 📊 สถิติการแยกเสียง ----------
// แหล่งข้อมูล: (1) เครื่องยนต์บนเครื่อง /api/stats (สรุปจากตัวเลขตรวจอาการจริงทั้งหมด) (2) ที่สะสมไว้ในส่วนเสริมเอง
// (3) คลังเพลงบนดิสก์ = เพลงที่แยกแล้ว + ชื่อเพลง + แยกไปกี่ %
let statLocal = null, statDirty = false, statSort = 'speed', statRows = [], statFilter = 'all'
const STAT_FILTERS = [['all', 'ทั้งหมด'], ['saved', '💾 แยกแล้ว'], ['full', '✅ ครบทั้งเพลง'], ['part', '◐ แยกบางส่วน'], ['fast', '⚡ เร็ว'], ['slow', '🐢 ช้า'], ['sheet', '📜 มีแผ่นคอร์ด'], ['stems', '🎛 6 แทรค'], ['karaoke', '🎤 คาราโอเกะ']]
try { chrome.storage.local.get('stemStats').then((r) => { statLocal = (r && r.stemStats) || {} }) } catch { statLocal = {} }
setInterval(() => {
  if (!statDirty || !statLocal) return
  statDirty = false
  const keep = Object.values(statLocal).sort((a, b) => b.at - a.at).slice(0, 300) // เก็บล่าสุด 300 เพลง
  statLocal = Object.fromEntries(keep.map((x) => [x.vid, x]))
  try { chrome.storage.local.set({ stemStats: statLocal }) } catch { /* หน้าจำลอง */ }
}, 15000)
function statLocalAdd(d) {
  if (!statLocal || !d.vid || !d.on || d.ad || !(d.inSep > 0) || !(d.speed > 0)) return
  const x = statLocal[d.vid] || (statLocal[d.vid] = { vid: d.vid, title: '', dur: 0, kind: '', n: 0, sum: 0, best: 0, ramMin: null, at: 0 })
  x.title = d.title || x.title
  x.dur = Math.round(d.dur || x.dur)
  x.kind = d.kind || x.kind
  x.n++; x.sum += d.speed; x.best = Math.max(x.best, d.speed)
  if (d.ram && d.ram.free) x.ramMin = x.ramMin == null ? d.ram.free : Math.min(x.ramMin, d.ram.free)
  x.at = d.at
  statDirty = true
}
/** ชื่อเพลงสะอาด: ชื่อแท็บ YouTube มีเลขแจ้งเตือน (598) นำหน้า และ ' - YouTube' ต่อท้าย */
const cleanTitle = (t) => String(t || '').replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube\s*$/, '').trim()
const stSec = (v) => (v == null ? '–' : v >= 60 ? Math.floor(v / 60) + ':' + String(Math.round(v % 60)).padStart(2, '0') : Math.round(v) + ' วิ')
function mk(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }
async function openStats() {
  closeSheet()
  $('setView').hidden = true; $('btnSettings').classList.remove('on')
  $('statsView').hidden = false
  $('btnStats').classList.add('on')
  $('stBody').replaceChildren(mk('div', 'st-empty', 'กำลังรวบรวมสถิติ…'))
  let eng = []
  try { const r = await engFetch('http://127.0.0.1:47800/api/stats', { cache: 'no-store' }); if (r.ok) eng = await r.json() } catch { /* ไม่ได้เปิดแอพ — ใช้ที่สะสมในส่วนเสริม */ }
  const lib = await listSongs()
  const rows = new Map()
  for (const x of Object.values(statLocal || {})) rows.set(x.vid, { vid: x.vid, title: x.title, dur: x.dur, kind: x.kind, speed: x.n ? +(x.sum / x.n).toFixed(2) : null, best: x.best || null, ramMin: x.ramMin, ramMid: null, wait: null, vh: null, at: x.at })
  for (const x of Array.isArray(eng) ? eng : []) rows.set(x.vid, Object.assign({}, rows.get(x.vid) || {}, x, { title: x.title || (rows.get(x.vid) || {}).title || '' }))
  // คลังเพลง: แยกแล้วกี่ % + ชื่อเพลง (ก้อนละ 1 วินาที)
  for (const m of lib) {
    const vid = String(m.key || '').split('|')[0]
    if (!vid) continue
    const done = m.duration > 0 ? Math.min(100, Math.round(((m.blocks ? m.blocks.length : 0) / m.duration) * 100)) : 0
    const r = rows.get(vid) || { vid, speed: null, dur: Math.round(m.duration || 0), at: m.usedAt || 0 }
    r.title = r.title || m.title || ''
    r.done = Math.max(r.done || 0, done)
    r.saved = true
    if (!r.kind) r.kind = String(m.key).split('|')[1] || ''
    r.q = String(m.key).split('|')[2] || '' // ความละเอียดที่แยก
    r.usedAt = Math.max(r.usedAt || 0, m.usedAt || 0) // เปิด/แยกล่าสุด
    rows.set(vid, r)
  }
  // แผ่นคอร์ด/รูปของแต่ละเพลง (🌐 จากเว็บ · 📷 จากรูป)
  for (const r of rows.values()) {
    const v = await chordImgDb('get', r.vid)
    r.sheet = v ? (v.src === 'web' ? '🌐' : v.ocr && v.ocr.length ? '📷' : v.blob ? '🖼' : '') : ''
  }
  statRows = [...rows.values()]
  renderStats()
  $('stBody').scrollTop = 0 // เปิดใหม่เริ่มที่สรุปด้านบนเสมอ
}
function closeStats() { $('statsView').hidden = true; $('btnStats').classList.remove('on') }
/** แบ่งกลุ่มความเร็วจากข้อมูลจริงของเครื่องนี้ (เทียบกันเอง ไม่ใช่ตัวเลขตายตัว) */
function speedBands(list) {
  const v = list.map((x) => x.speed).filter((x) => x > 0).sort((a, b) => a - b)
  const q = (f) => v[Math.min(v.length - 1, Math.floor(v.length * f))]
  return v.length ? { lo: q(0.25), hi: q(0.75) } : { lo: 0, hi: 0 }
}
function bandOf(x, b) { return !(x.speed > 0) ? null : x.speed >= b.hi ? 'fast' : x.speed <= b.lo ? 'slow' : 'mid' }
const BAND_ICON = { fast: '⚡', mid: '🐇', slow: '🐢' }
const avgOf = (a) => (a.length ? a.reduce((x, y) => x + y.speed, 0) / a.length : 0)
/** บทเรียนจากข้อมูล: เทียบความเร็วเฉลี่ยของแต่ละเงื่อนไข (มีข้อมูลพอเท่านั้น) */
function lessons(sp) {
  const out = []
  const cmp = (name, a, b, la, lb, tip) => {
    if (a.length < 2 || b.length < 2) return
    const A = avgOf(a), B = avgOf(b), diff = Math.round(((A - B) / B) * 100)
    if (Math.abs(diff) < 3) out.push([name + ': ' + la + ' กับ ' + lb + ' เร็วพอๆ กัน (' + A.toFixed(2) + '× / ' + B.toFixed(2) + '×) — ไม่ใช่ตัวทำให้ช้า', ''])
    else out.push([name + ': ' + (diff > 0 ? la : lb) + ' เร็วกว่า ' + Math.abs(diff) + '% (' + Math.max(A, B).toFixed(2) + '× เทียบ ' + Math.min(A, B).toFixed(2) + '×)', diff > 0 ? tip : ''])
  }
  cmp('แรมเครื่อง', sp.filter((x) => x.ramMid >= 700), sp.filter((x) => x.ramMid != null && x.ramMid < 700), 'แรมเหลือ ≥ 700 MB', 'แรมน้อย', 'ปิดแท็บ/แอพที่ไม่ใช้ก่อนเปิดเพลงใหม่')
  cmp('ความยาวเพลง', sp.filter((x) => x.dur > 0 && x.dur < 300), sp.filter((x) => x.dur >= 300), 'เพลงสั้น (< 5 นาที)', 'เพลงยาว', '')
  cmp('ภาพวิดีโอตอนรอ', sp.filter((x) => x.vh && x.vh <= 160), sp.filter((x) => x.vh && x.vh > 160), 'ภาพ 144p', 'ภาพ 360p ขึ้นไป', 'ระบบลดภาพเป็น 144p ตอนรอให้อัตโนมัติแล้ว')
  // ช่วงเวลา: เครื่องเร็วไม่เท่ากันแต่ละรอบ (ความร้อน/โหมดพลังงาน/โปรแกรมอื่น)
  const byDay = new Map()
  for (const x of sp) { if (!x.at) continue; const k = new Date(x.at).toLocaleDateString('th-TH') + (new Date(x.at).getHours() < 12 ? ' เช้า' : ' บ่าย'); (byDay.get(k) || byDay.set(k, []).get(k)).push(x) }
  const days = [...byDay.entries()].filter(([, a]) => a.length >= 2).map(([k, a]) => [k, avgOf(a)]).sort((a, b) => b[1] - a[1])
  if (days.length >= 2) out.push(['ช่วงเวลา: เร็วสุด ' + days[0][0] + ' (' + days[0][1].toFixed(2) + '×) · ช้าสุด ' + days[days.length - 1][0] + ' (' + days[days.length - 1][1].toFixed(2) + '×) — ความเร็วขึ้นกับสภาพเครื่องตอนนั้นมากกว่าตัวเพลง', 'เสียบสายชาร์จ + โหมดพลังงานประสิทธิภาพสูงสุด · ให้เครื่องระบายความร้อนดี'])
  return out
}
function renderStats() {
  const box = $('stBody')
  const rows = statRows.slice()
  if (!rows.length) { box.replaceChildren(mk('div', 'st-empty', 'ยังไม่มีสถิติ — เปิดเพลงแล้วกดเปิดแยกเสียงสักเพลง ระบบจะเริ่มเก็บให้เอง')); return }
  const sp = rows.filter((x) => x.speed > 0)
  const b = speedBands(sp)
  const name = (x) => cleanTitle(x.title) || x.vid
  const frag = document.createDocumentFragment()
  // สรุป
  const cards = mk('div', 'st-cards')
  const card = (lbl, big, sub, filter) => {
    const c = mk('div', 'st-card' + (filter ? ' click' : '') + (filter && statFilter === filter ? ' on' : ''))
    c.append(mk('small', '', lbl), mk('b', '', big))
    if (sub) { const s2 = mk('span', '', sub); s2.title = sub; c.append(s2) }
    if (filter) { c.title = 'กดเพื่อดูรายการ'; c.addEventListener('click', () => { statFilter = statFilter === filter ? 'all' : filter; renderStats(); const t = $('stTable'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }) }) }
    cards.append(c)
  }
  const saved = rows.filter((x) => x.saved), full = saved.filter((x) => x.done >= 99)
  card('เพลงที่แยกแล้ว', saved.length + ' เพลง', 'ครบทั้งเพลง ' + full.length + ' เพลง', 'saved')
  if (sp.length) {
    const fast = sp.slice().sort((x, y) => y.speed - x.speed)[0], slow = sp.slice().sort((x, y) => x.speed - y.speed)[0]
    card('⚡ เร็วที่สุด', fast.speed.toFixed(2) + '×', name(fast), 'fast')
    card('ความเร็วเฉลี่ย', avgOf(sp).toFixed(2) + '×', 'จาก ' + sp.length + ' เพลง · 1× = เวลาจริง')
    card('🐢 ช้าที่สุด', slow.speed.toFixed(2) + '×', name(slow), 'slow')
    const work = sp.filter((x) => x.dur > 0).reduce((a, x) => a + x.dur / x.speed, 0)
    const waitAll = sp.filter((x) => x.wait > 0).reduce((a, x) => a + x.wait, 0)
    card('⏱ เวลาที่ AI ใช้แยกทั้งหมด', Math.round(work / 60) + ' นาที', 'เฉลี่ยเพลงละ ' + stSec(work / sp.length) + ' · รอใต้แมวรวม ' + Math.round(waitAll / 60) + ' นาที')
    const w = sp.filter((x) => x.wait > 0 && x.dur > 0)
    if (w.length) card('รอใต้แมวเฉลี่ย', Math.round((w.reduce((a, x) => a + x.wait / x.dur, 0) / w.length) * 100) + '% ของเพลง', 'ไม่นับโฆษณา')
  }
  frag.append(cards)
  // กราฟความเร็ว
  if (sp.length) {
    const sec = mk('div', 'st-sec')
    sec.append(mk('h4', '', 'ความเร็วการแยกเสียงต่อเพลง'))
    const lg = mk('div', 'st-legend')
    lg.append(mk('span', '', '⚡ เร็ว (≥ ' + b.hi.toFixed(2) + '×)'), mk('span', '', '🐇 ปกติ'), mk('span', '', '🐢 ช้า (≤ ' + b.lo.toFixed(2) + '×)'), mk('span', '', '│ = เวลาจริง 1×'))
    sec.append(lg)
    const bars = mk('div', 'st-bars')
    const top = sp.slice().sort((x, y) => y.speed - x.speed).slice(0, 20)
    const max = Math.max(2.5, ...top.map((x) => x.speed))
    for (const x of top) {
      const band = bandOf(x, b)
      const r = mk('div', 'st-bar')
      const nm = mk('span', 'nm', name(x)); nm.title = name(x) + ' · ' + x.vid
      const tr = mk('span', 'tr'); const fl = mk('i', 'fl ' + band); fl.style.width = (x.speed / max) * 100 + '%'
      const rt = mk('i', 'rt'); rt.style.left = (1 / max) * 100 + '%'
      tr.append(fl, rt)
      r.append(mk('span', '', BAND_ICON[band]), nm, tr, mk('span', 'v', x.speed.toFixed(2) + '×'))
      bars.append(r)
    }
    sec.append(bars)
    frag.append(sec)
    // บทเรียน
    const ls = lessons(sp)
    if (ls.length) {
      const s3 = mk('div', 'st-sec')
      s3.append(mk('h4', '', '🧠 บทเรียนจากข้อมูลจริงของเครื่องนี้'))
      const ul = mk('ul', 'st-learn')
      for (const [t, tip] of ls) { const li = mk('li', '', t); if (tip) { li.append(' → '); li.append(mk('b', '', tip)) } ul.append(li) }
      s3.append(ul)
      frag.append(s3)
    }
  }
  // ภาระของฟีเจอร์ (วัดจริงตั้งแต่เปิดแผง)
  {
    const secs = Math.max(1, (performance.now() - profSince) / 1000)
    const list = Object.entries(prof).map(([k, v]) => [k, v.ms / secs, v.max]).sort((a, b) => b[1] - a[1])
    if (list.length) {
      const s5 = mk('div', 'st-sec')
      const tot = list.reduce((a, x) => a + x[1], 0)
      s5.append(mk('h4', '', '⏱ ฟีเจอร์เยอะแล้วหน่วงไหม — ภาระจริงของแผง (ใช้ ' + tot.toFixed(1) + ' ms ต่อวินาที = ' + (tot / 10).toFixed(2) + '% ของเวลา)'))
      const g = mk('div', 'st-prof')
      const mx = Math.max(1, ...list.map((x) => x[1]))
      for (const [k, v, m] of list) {
        const tr = mk('span', 'tr'); const i = mk('i'); i.style.width = (v / mx) * 100 + '%'; tr.append(i)
        const lab = mk('span', '', k); lab.title = 'นานสุดครั้งเดียว ' + m.toFixed(1) + ' ms'
        g.append(lab, tr, mk('span', 'v', v.toFixed(2) + ' ms/วิ'))
      }
      s5.append(g)
      s5.append(mk('div', 'st-legend', 'งาน AI หนักๆ (แยกเสียง ฟังเนื้อเพลง หาคอร์ด) อยู่ในเธรดแยก ไม่นับในนี้ · ฟีเจอร์ที่ปิดอยู่ไม่ทำงาน · ต่ำกว่า 50 ms/วิ (5%) = ไม่ทำให้หน่วง'))
      frag.append(s5)
    }
  }
  // ตาราง
  const pass = (x) => statFilter === 'all' ? true : statFilter === 'saved' ? !!x.saved : statFilter === 'full' ? x.done >= 99 : statFilter === 'part' ? x.saved && x.done < 99
    : statFilter === 'fast' ? bandOf(x, b) === 'fast' : statFilter === 'slow' ? bandOf(x, b) === 'slow' : statFilter === 'sheet' ? !!x.sheet : statFilter === 'stems' ? x.kind === 'stems' : statFilter === 'karaoke' ? x.kind === 'karaoke' : true
  const sorted = rows.filter(pass).sort(statSort === 'title' ? (x, y) => name(x).localeCompare(name(y), 'th') : statSort === 'at' ? (x, y) => (y.at || 0) - (x.at || 0) : (x, y) => (y.speed || 0) - (x.speed || 0))
  const s4 = mk('div', 'st-sec')
  s4.id = 'stTable'
  s4.append(mk('h4', '', '📚 คลังเพลง · บันทึกการแยก (' + sorted.length + '/' + rows.length + ') — ▶ เปิด · 🗑 ลบ'))
  const fbar = mk('div', 'st-filter')
  for (const [k, lab] of STAT_FILTERS) { const c = mk('button', 'chip' + (statFilter === k ? ' on' : ''), lab); c.addEventListener('click', () => { statFilter = k; renderStats(); $('stTable').scrollIntoView({ block: 'start' }) }); fbar.append(c) }
  s4.append(fbar)
  const wrap = mk('div', 'st-tbl-wrap'), tbl = mk('table', 'st-tbl')
  const hr = mk('tr'); for (const h of ['', 'ชื่อเพลง', 'ยาว', 'แยกแล้ว', 'แยกแบบ', 'เมื่อ', 'แผ่นคอร์ด', 'ความเร็ว', 'AI ใช้เวลา', 'รอ', 'หมายเหตุ', '']) hr.append(mk('th', '', h))
  const th = mk('thead'); th.append(hr); tbl.append(th)
  const tb = mk('tbody')
  for (const x of sorted) {
    const tr = mk('tr')
    const band = bandOf(x, b)
    const nm = mk('td', 'nm', name(x)); nm.title = name(x); nm.append(mk('small', '', x.vid))
    const dn = mk('td'); if (x.done != null) { const bar = mk('span', 'st-done'); const i = mk('i'); i.style.width = x.done + '%'; bar.append(i); dn.append(bar, x.done + '%') } else dn.textContent = '–'
    const note = mk('td')
    const tag = (t) => note.append(mk('span', 'st-tag', t))
    if (x.kind === 'stems') tag('🎛 6 แทรค'); else if (x.kind) tag('🎤 คาราโอเกะ')
    if (x.ramMid != null && x.ramMid < 600) tag('🧠 แรมน้อย')
    if (x.dur >= 400) tag('⏱ ยาว')
    if (x.done >= 99) tag('💾 ครบ')
    const act = mk('td')
    const go = mk('button', 'st-act', '▶'); go.title = 'เปิดเพลงนี้'; go.addEventListener('click', () => toParent({ type: 'goto', vid: x.vid }))
    const del = mk('button', 'st-act', '🗑'); del.title = 'ลบเสียงที่แยก + แผ่นคอร์ดของเพลงนี้ออกจากเครื่อง'
    del.addEventListener('click', async () => {
      if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = 'ลบ?'; setTimeout(() => { del.textContent = '🗑'; delete del.dataset.sure }, 3000); return }
      for (const q of ['fine', 'max', 'balanced', 'light', 'fast']) for (const k of ['stems', 'karaoke']) await removeSong(songKey(x.vid, k, q)).catch(() => {})
      await chordImgDb('delete', x.vid)
      statRows = statRows.filter((r) => r.vid !== x.vid); renderStats(); sendSavedVids()
    })
    act.append(go, del)
    tr.append(mk('td', '', band ? BAND_ICON[band] : '·'), nm, mk('td', '', stSec(x.dur)), dn, mk('td', '', (x.kind === 'stems' ? '🎛 6 แทรค' : x.kind === 'karaoke' ? '🎤 คาราโอเกะ' : '–') + (x.q ? ' · ' + ({ fine: 'ละเอียด', max: 'สูงสุด', balanced: 'สมดุล', light: 'เบา', fast: 'เร็ว' }[x.q] || x.q) : '')), mk('td', '', x.usedAt || x.at ? new Date(x.usedAt || x.at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–'), mk('td', '', x.sheet || '–'), mk('td', '', x.speed > 0 ? x.speed.toFixed(2) + '×' : '–'), mk('td', '', x.speed > 0 && x.dur > 0 ? stSec(x.dur / x.speed) : '–'), mk('td', '', stSec(x.wait)), note, act)
    tb.append(tr)
  }
  tbl.append(tb); wrap.append(tbl); s4.append(wrap)
  frag.append(s4)
  box.replaceChildren(frag)
}
// ---------- มิกซ์ด่วน 1-2-3 (ใช้ได้ทั้งโหมดคาราโอเกะและ 6 แทรค · ไม่เปลี่ยนโมเดล ไม่ต้องแยกใหม่) ----------
const MIX_NAME = { 1: 'เพลงเต็ม', 2: 'ดนตรีล้วน (ไม่มีเสียงร้อง)', 3: 'เสียงร้องอย่างเดียว' }
function applyMix(n) {
  if (!MIX_NAME[n]) return
  const voc = n === 2 ? 0 : 100, mus = n === 3 ? 0 : 100
  S.karaoke.vocals = voc; S.karaoke.music = mus; S.karaoke.preset = matchKaraoke()
  STEM_UI.forEach((u, i) => { S.stems.gain[i] = u.key === 'vocals' ? voc : mus; S.stems.mute[i] = false; S.stems.solo[i] = false })
  S.mix = n
  refresh()
  paintMix()
  notice('มิกซ์ ' + n + ' · ' + MIX_NAME[n], false)
}
function paintMix() {
  document.querySelectorAll('#mixChips [data-mix]').forEach((b) => b.classList.toggle('on', Number(b.dataset.mix) === S.mix))
}
/** จบการรอด้วยตัวกันค้าง (YouTube ไม่ส่งเสียง/ไม่ขยับ/ครบเวลา) แต่ 90 วิแรกแยกครบแล้ว → เข้าช่วงฟังเนื้อเพลงก่อน (เดิมข้ามไปเลย 3 ใน 5 เพลง) */
function enterListen(st, now) {
  if (!prep || prep.sepDone || !preListenOn(st) || aiLyr.err || engine.inSep > 0) return false
  const s0 = Math.ceil(prep.startPos || 0), need = Math.min(90, Math.max(0, st.dur - s0 - 2))
  if (nextGap(aiLyr.rec, s0) >= s0 + need) return false // ฟังเนื้อเพลงช่วงต้นไว้แล้ว
  if (readyAhead(s0, need) < need - 0.5) return false
  prep.sepDone = now
  return true
}
/** 🐱 ฟังเนื้อเพลงก่อนเล่น: เปิดเนื้อเพลงอยู่ + โหมดลื่นสุด (แยกครบก่อนเล่นอยู่แล้ว การ์ดจอว่างหลังแยกเสร็จ) */
const hasWebSheet = (st) => !!(st && sheetOcr.vid === st.vid && sheetOcr.items.length)
const hasLrc = (st) => !!(st && lrc.vid === st.vid && lrc.lines && lrc.lines.length >= 5) // มีเวลาร้องจาก LRC แล้ว ไม่ต้องให้ AI ฟังก่อน
const preListenOn = (st) => !!(S.lyrics && !hasWebSheet(st) && !hasLrc(st) && !(st && musicInfo(st).music === false) && S.lyrPre !== false && smoothFirst() && st && st.dur > 0 && st.dur < 900)
/** ↻ โหลดใหม่ในแผง: กลับต้นเพลง · ที่แยก/บันทึกไว้ใช้ต่อทุกก้อน · แมวคลุมเติมเฉพาะช่วงที่ขาด (ไม่เกิน 2 นาที) แล้วเล่นเอง */
let reloadAt = 0
function softReload() {
  const st = vstate
  if (!st || !st.vid || !(st.dur > 0)) { notice('↻ ยังไม่มีเพลงให้โหลดใหม่', false); return }
  if (!enabled) { notice('↻ เปิดระบบก่อน แล้วค่อยกดโหลดใหม่', false); return }
  reloadAt = performance.now()
  jobsAt = 0
  if (player) { player.underruns = 0; player.resyncs = 0; player.nudges = 0 } // นับเสียงขาดใหม่ตั้งแต่โหลดใหม่
  if (aiLyr.busy) { releaseAi(); aiLyr.busy = false }
  aiLyr.fpsHold = false
  sleeping = false
  pauseBoost = false
  const done = songAllDone(st.dur)
  toParent({ type: 'seek', t: 0, play: done }) // แยกครบแล้ว = เล่นจากต้นเพลงเลย · ยังขาด = แมวคลุมเติมก่อนแล้วเล่นเอง
  // AI ค้างที่ "กำลังโหลด" (วัดจริง 18 พ.ย.: กด ↻ แล้วไม่แยกต่อ) → ปิดแล้วเริ่มใหม่
  if (!done && engine.sep && !engine.ready && aiLoadSince && performance.now() - aiLoadSince > 40000) { try { engine.shutdown() } catch { /* ไม่เป็นไร */ } aiLoadSince = 0 }
  if (!done && !engine.sep && !engine.pendingBoot) { toParent({ type: 'hello' }); wantBoot() } // ขอไบต์เสียงคืน + โหลด AI กลับมาเติมช่วงที่ขาด
  startPrep()
  if (prep) prep.startPos = 0
  const gaps = gapList(st.dur)
  const miss = gaps.reduce((a, g) => a + g[1] - g[0], 0)
  notice(done ? '↻ โหลดใหม่ — แยกครบทั้งเพลงแล้ว เริ่มจากต้นเพลงเลย' : '↻ โหลดใหม่ — ใช้ที่แยกไว้ต่อ เติมช่วงที่ขาด ' + gaps.length + ' ช่วง (' + fmtSec(miss) + ') แล้วเล่นเอง', false)
  paintJobs()
}
/** 🔁 แยกเพลงนี้ใหม่ทั้งหมด: ลบเสียงที่บันทึกไว้ของเพลงนี้ (ทุกความละเอียด) แล้วเริ่มแยกจากต้นเพลง */
async function hardRedo() {
  const st = vstate
  if (!st || !st.vid || !(st.dur > 0)) { notice('🔁 ยังไม่มีเพลงให้แยกใหม่', false); return }
  if (!enabled) { notice('🔁 เปิดระบบก่อน แล้วค่อยกดแยกใหม่', false); return }
  notice('🔁 ลบเสียงที่แยกไว้ของเพลงนี้ แล้วแยกใหม่ทั้งเพลง…', false)
  for (const q of ['fine', 'max', 'balanced', 'light', 'fast']) await removeSong(songKey(st.vid, engine.kind, q)).catch(() => {})
  disk = { key: null, gen: -1, saved: new Set(), busy: false, lastSave: 0, hits: 0 } // ให้ระบบบันทึกเริ่มนับใหม่
  try { engine.resetStems() } catch { /* ไม่เป็นไร */ }
  if (vox.vid === st.vid) vox = { vid: null }
  chordImgDb('delete', '__vox:' + st.vid) // แยกใหม่ = จับจังหวะใหม่ด้วย
  softReload()
}
// ---------- 📥 คิวเตรียมเพลงล่วงหน้า (เจ้าของ 22 พ.ย.) ----------
// S.prepQ = [{ vid, title, st: 'wait' | 'doing' | 'done' | 'fail', why }] · S.prepOn = กำลังเดินคิว · S.prepMute = เงียบระหว่างเตรียม (ค่าเริ่มต้น เงียบ)
const prepRun = { vid: null, at: 0, gotoAt: 0, seekAt: 0, msg: '', powAt: performance.now() } // powAt = เวลาเปิดแผง: รอระบบเปิดเองตามที่จำไว้ก่อน (กันกดเปิดซ้อนจนกลายเป็นปิด)
function prepCur() { return S.prepOn && Array.isArray(S.prepQ) ? S.prepQ.find((x) => x.st === 'doing') || null : null }
function prepFor(st) { const c = prepCur(); return !!(c && st && st.vid === c.vid) }
function prepSilent() { return !!(S.prepOn && S.prepMute !== false && prepCur()) }
function volNow() { return prepSilent() ? 0 : S.volume }
function prepVid(x) { const m = String(x || '').match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/) || String(x || '').trim().match(/^([\w-]{11})$/); return m ? m[1] : null }
function prepAdd(items) {
  if (!Array.isArray(S.prepQ)) S.prepQ = []
  let n = 0
  for (const it of items) {
    const vid = prepVid(it.vid || it.url || it)
    if (!vid) continue
    const old = S.prepQ.find((x) => x.vid === vid && x.st !== 'done')
    if (old) { if (!old.title && it.title) old.title = String(it.title).slice(0, 90); if (!old.artist && it.artist) old.artist = String(it.artist).slice(0, 40); continue } // มีในคิวแล้ว: เติมชื่อ/ศิลปินที่ขาด
    S.prepQ.push({ vid, title: String(it.title || '').slice(0, 90), artist: String(it.artist || '').slice(0, 40), st: 'wait' }); n++
  }
  save(); prepRender()
  return n
}
/** เพลงนี้เตรียมครบหรือยัง: แยกครบ · จังหวะร้องครบ · AI ฟังเนื้อครบ (หรือ AI ใช้ไม่ได้) · ค้น LRC เสร็จ */
function prepState(st) {
  const sep = st.dur > 0 && songAllDone(st.dur)
  const vx = vox.vid === st.vid && vox.chunks ? vox.doneN >= vox.chunks.length : false
  const ai = aiLyr.vid === st.vid && (aiLyr.err ? !!aiLyr.failAt && performance.now() - prepRun.at > 60000 : aiLyr.rec ? nextGap(aiLyr.rec, 0) >= st.dur - 1 : false)
  const lr = !(lrc.vid === st.vid && lrc.status === 'searching')
  return { sep, vx, ai, lr, all: sep && vx && ai && lr }
}
function prepQTick() {
  if (!S.prepOn || !Array.isArray(S.prepQ)) return
  let c = prepCur()
  if (!c) {
    c = S.prepQ.find((x) => x.st === 'wait')
    if (!c) { S.prepOn = false; save(); prepRender(); notice('📥 เตรียมเพลงครบทั้งคิวแล้ว (' + S.prepQ.filter((x) => x.st === 'done').length + ' เพลง) — เปิดฟังได้ทันที ซับตรงตามที่ AI ฟังไว้', false); return }
    c.st = 'doing'; prepRun.vid = c.vid; prepRun.at = performance.now(); prepRun.gotoAt = 0; save()
  }
  if (prepRun.vid !== c.vid) { prepRun.vid = c.vid; prepRun.at = performance.now(); prepRun.gotoAt = 0; prepRun.staleSince = 0 }
  if (/[぀-ヿ㐀-鿿가-힯]/.test(c.title || '')) { prepGiveUp(c, 'ข้าม: ไม่ใช่เพลงไทย/อังกฤษ'); return }
  const st = vstate, now = performance.now()
  if (!enabled) { if (now - (prepRun.powAt || 0) > 30000) { prepRun.powAt = now; if (!enabled) togglePower() } prepRun.msg = '⏻ กำลังเปิดระบบแยกเสียงให้ (เดินคิวข้ามคืนได้เอง)'; prepRender(); return }
  if (st && st.ad) { prepRun.offSince = 0; prepRun.msg = '📺 โฆษณา (ปิดเสียง/กดข้ามให้) — รอเพลงเริ่ม'; prepRender(); return } // ระหว่างโฆษณา ความยาว/สถานะเป็นของโฆษณา → ไม่ตัดสินอะไร
  if (!st || st.vid !== c.vid) {
    if (!prepRun.offSince) prepRun.offSince = now
    // เคยเปิดเพลงในคิวได้แล้ว แต่ตอนนี้เป็นเพลงอื่นนานเกิน 8 วิ = คนเปลี่ยนเพลงเอง → หยุดคิว ไม่แย่งเครื่อง
    if (prepRun.reached === c.vid && st && st.vid && now - prepRun.offSince > 8000) { S.prepOn = false; c.st = 'wait'; save(); prepRender(); refresh(); notice('📥 มีการเปลี่ยนเพลงเอง — หยุดคิวเตรียมเพลงไว้ก่อน (กด ▶ เริ่มเตรียม เพื่อทำต่อ)', false); return }
    if (prepRun.reached !== c.vid && now - prepRun.offSince > 3000 && now - prepRun.gotoAt > 25000) {
      prepRun.gotoAt = now
      // ครั้งแรกเปิดทางหน้าเว็บ · ไม่ไปภายใน 50 วิ → เปิดผ่าน API แท็บ (นับครั้งไว้ในคิว รีโหลดแล้วไม่หาย) · ครบ 3 ครั้ง → ข้ามเพลงนี้
      if (now - prepRun.at < 50000) toParent({ type: 'goto', vid: c.vid })
      else { c.tries = (c.tries || 0) + 1; save(); if (c.tries > 3) { prepGiveUp(c, 'เปิดเพลงไม่ได้ (ลอง 3 ครั้ง)'); return } prepHardOpen(c.vid) }
    }
    prepRun.msg = '⏳ กำลังเปิดเพลง…'; prepRender(); return
  }
  prepRun.offSince = 0
  prepRun.reached = c.vid
  if (playState === 'stale') { if (!prepRun.staleSince) prepRun.staleSince = now; if (now - prepRun.staleSince > 45000) { prepRun.staleSince = 0; c.tries = (c.tries || 0) + 1; save(); if (c.tries > 3) { prepGiveUp(c, 'หน้า YouTube ค้างซ้ำ'); return } prepRun.msg = '♻️ หน้า YouTube ค้าง — เปิดเพลงใหม่'; prepHardOpen(c.vid); return } } else prepRun.staleSince = 0
  if (!c.title && st.title) c.title = String(st.title).slice(0, 90)
  if (st.dur > 30 && Math.abs((c.dur || 0) - st.dur) > 1) { c.dur = st.dur; save() } // จำความยาวเพลง (ไว้ให้ AI ฟังต่อระหว่างโฆษณา)
  const p = prepState(st)
  prepRun.msg = (p.sep ? '✓' : '…') + ' แยกเสียง · ' + (p.vx ? '✓' : '…') + ' จังหวะร้อง · ' + (p.ai ? '✓' : '…') + ' AI ฟังเนื้อ' + (aiLyr.busy ? ' ' + Math.round(aiLyr.pct || 0) + '%' : '') + ' · ' + (p.lr ? '✓' : '…') + ' เนื้อมีเวลา'
  if (p.all) { c.st = 'done'; c.at = Date.now(); save(); prepRender(); toParent({ type: 'rate1' }); return }
  // เพลงจบแล้วแต่ยังแยกไม่ครบ → กลับไปเล่นช่วงที่ขาด (ระบบแยกจากเสียงที่เล่นจริง)
  // เพลงจบแต่ยังแยกไม่ครบ: ถอยไปเล่นช่วงที่ขาด 1 ครั้ง · ยังไม่ได้ (ตัวเล่นโหลดช่วงนั้นไว้แล้ว ไม่ส่งเสียงให้อีก — วัดจริง 23 พ.ย. วนซ้ำไม่จบ) → เปิดหน้าใหม่ที่จุดนั้น ให้ YouTube โหลดเสียงช่วงนั้นมาใหม่ · 3 ครั้งไม่ได้ → ข้าม
  if (st.ended && !p.sep && now - prepRun.seekAt > 15000) {
    const g = gapList(st.dur)
    if (g.length) {
      prepRun.seekAt = now
      c.gapTries = (c.gapTries || 0) + 1; save()
      if (c.gapTries > 4) { prepGiveUp(c, 'แยกไม่ครบ: ช่วง ' + g.slice(0, 3).map((x) => x[0] + '–' + x[1]).join(',') + ' วิ ไม่ได้เสียงมา'); return }
      if (c.gapTries === 1) toParent({ type: 'seek', t: Math.max(0, g[0][0] - 1), play: true })
      else { prepRun.msg = '♻️ เปิดใหม่ที่ ' + g[0][0] + ' วิ เพื่อเก็บเสียงช่วงที่ขาด'; prepHardOpen(c.vid, Math.max(0, g[0][0] - 1)) }
    }
  }
  // เล่นจบ/หยุดอยู่ แต่แยกครบแล้ว = รอ AI ฟังเนื้อต่อ (วิดีโอหยุดได้ ไม่ต้องเล่นซ้ำ)
  if (!st.ended && st.paused && !st.ad && !p.sep && now - prepRun.seekAt > 15000) { prepRun.seekAt = now; toParent({ type: 'resume' }) }
  // กันค้าง: นานเกิน 3 เท่าของเพลง + 3 นาที → ข้าม
  if (now - prepRun.at > ((st.dur || 300) * 3 + 180) * 1000) { prepGiveUp(c, 'หมดเวลา: ' + (p.sep ? '' : 'แยกไม่ครบ (ขาด ' + gapList(st.dur).map((g) => g[0] + '–' + g[1]).slice(0, 3).join(',') + ' วิ) ') + (p.ai ? '' : 'AI ฟังไม่ครบ (ฟังถึง ' + Math.round(aiLyr.rec ? nextGap(aiLyr.rec, 0) : 0) + ' วิ' + (aiLyr.why ? ' · ' + aiLyr.why : '') + ')') + (p.vx ? '' : ' จังหวะร้องไม่ครบ')); return }
  else prepRender()
}
setInterval(() => profRun('คิวเตรียมเพลง', () => guardRun('คิวเตรียมเพลง', prepQTick)), 2000)
/** เปิดคลิปในแท็บนี้ผ่าน API ของเบราว์เซอร์ — ใช้ได้แม้หน้า YouTube ค้าง (วัดจริงคืน 22→23 พ.ย.: หน้าค้าง 'stale' ตั้งแต่ ~00:00 สั่งเปิดเพลงทางหน้าเว็บไม่ไป คิวค้างเพลงเดียว 16 ชม.) */
async function prepHardOpen(vid, at) {
  const url = 'https://www.youtube.com/watch?v=' + vid + (at > 0 ? '&t=' + Math.floor(at) + 's' : '')
  try {
    let t = await chrome.tabs.getCurrent()
    if (!t) { const ts = await chrome.tabs.query({ url: 'https://www.youtube.com/*' }); t = ts.find((x) => x.active) || ts[0] }
    if (t) { await chrome.tabs.update(t.id, { url }); return true }
  } catch { /* ใช้ทางหน้าเว็บแทน */ }
  toParent({ type: 'goto', vid })
  return false
}
function prepGiveUp(c, why) { c.st = 'fail'; c.at = Date.now(); c.why = why; save(); prepRender(); toParent({ type: 'rate1' }) }
function prepRender() {
  const box = $('prepList')
  if (!box) return
  const q = Array.isArray(S.prepQ) ? S.prepQ : []
  const done = q.filter((x) => x.st === 'done').length, wait = q.filter((x) => x.st === 'wait' || x.st === 'doing').length
  $('prepInfo').textContent = '(' + q.length + ' เพลง · เสร็จ ' + done + ' · รอ ' + wait + ')' + (S.prepOn ? ' · ▶ กำลังเตรียม' : '')
  $('prepGo').textContent = S.prepOn ? '⏹ หยุดเตรียม' : '▶ เริ่มเตรียมตอนนี้'
  { const by = {}; for (const x of q) { const a = x.artist || 'อื่นๆ'; const o = by[a] || (by[a] = { n: 0, d: 0, f: 0 }); o.n++; if (x.st === 'done') o.d++; else if (x.st === 'fail') o.f++ }
    const sigA = JSON.stringify(by); const el = $('prepArt'); if (el && el.dataset.sig !== sigA) { el.dataset.sig = sigA; el.innerHTML = ''; for (const [a, o] of Object.entries(by).sort((x, y) => y[1].d - x[1].d || x[0].localeCompare(y[0], 'th'))) { const ch = document.createElement('span'); ch.className = 'prep-chip' + (o.d >= o.n ? ' full' : o.d ? ' some' : ''); ch.textContent = a + ' ' + o.d + '/' + o.n + (o.f ? ' ⚠' + o.f : ''); ch.title = 'เตรียมครบ ' + o.d + ' · ไม่สำเร็จ ' + o.f + ' · ทั้งหมด ' + o.n; el.appendChild(ch) } } } // 🎤 คิวแบ่งหมวดตามศิลปิน: เสร็จ/ทั้งหมด
  $('prepGo').classList.toggle('on', !!S.prepOn)
  // คิวยาวหลายร้อยเพลง: วาดเฉพาะที่ทำอยู่ + ที่รอ 15 เพลงถัดไป + ที่เพิ่งเสร็จ 10 เพลง (เดิมวาดทุกแถวทุก 2 วิ = หนักเครื่อง)
  const doing = q.filter((x) => x.st === 'doing'), waitL = q.filter((x) => x.st === 'wait'), fin = q.filter((x) => x.st === 'done' || x.st === 'fail').sort((a, b) => (b.at || 0) - (a.at || 0))
  const show = doing.concat(waitL.slice(0, 15), fin.slice(0, 10))
  const sig = show.map((x) => x.vid + x.st + (x.title || '')).join('|') + prepRun.msg + S.prepOn + q.length
  if (box.dataset.sig === sig) return
  box.dataset.sig = sig
  box.innerHTML = ''
  if (waitL.length > 15) { const more = document.createElement('small'); more.className = 'hint'; more.textContent = '… รออีก ' + (waitL.length - 15) + ' เพลง (โชว์แค่ 15 เพลงถัดไป)'; box.appendChild(more) }
  const esc = (t) => String(t || '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]))
  for (const x of show) {
    const row = document.createElement('div')
    row.className = 'nb-row'
    const ic = x.st === 'done' ? '✅' : x.st === 'doing' ? '⚙️' : x.st === 'fail' ? '⚠️' : '⏳'
    row.innerHTML = '<span class="nb-k">' + ic + '</span>' + (x.artist ? '<small class="prep-art">' + esc(x.artist) + '</small>' : '') + '<b class="nb-t" title="' + esc(x.vid) + '">' + esc(x.title || x.vid) + '</b>' + (x.st === 'doing' ? '<small class="prep-msg">' + esc(prepRun.msg) + '</small>' : x.st === 'fail' ? '<small class="prep-msg">' + esc(x.why || 'ไม่สำเร็จ') + '</small>' : '') + '<button class="link prep-del" title="เอาออกจากคิว">✕</button>'
    row.querySelector('.prep-del').addEventListener('click', () => { S.prepQ = S.prepQ.filter((y) => y !== x); save(); prepRender() })
    box.appendChild(row)
  }
}
// ---------- 🩺 หมอประจำระบบ ----------
const doc = { log: [], peers: new Map(), id: Math.random().toString(36).slice(2), staleSince: 0, reopen: {}, aiOn: false, aiBan: new Set() }
function docNote(msg) {
  doc.log.unshift({ at: Date.now(), msg }); doc.log.length = Math.min(doc.log.length, 12)
  notice('🩺 ' + msg, false)
  engFetch('http://127.0.0.1:47800/api/diag', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ at: Date.now(), doctor: msg, vid: vstate && vstate.vid }) }).catch(() => {})
}
let docBc = null
try { docBc = new BroadcastChannel('stem-panel'); docBc.onmessage = (e) => { const m = e.data; if (m && m.id && m.id !== doc.id) doc.peers.set(m.id, Object.assign({ seen: Date.now() }, m)) } } catch { docBc = null }
/** ซับยังไม่น่าเชื่อ: เพลงมีเสียงร้อง แต่ไม่มี LRC ที่มั่นใจ และแผ่นเนื้อตรงเสียงน้อย */
function docSyncWeak(st) {
  if (!st || vox.vid !== st.vid || !(vox.pres >= VOX_NOVOC)) return false
  if (lrcAl.vid === st.vid && lrcAl.res && lrcAl.res.confident) return false
  if (aiLyr.vid === st.vid && aiLyr.rec && nextGap(aiLyr.rec, 0) >= st.dur - 1) return false // AI ฟังครบแล้ว
  const sh = ocrAlign && ocrAlign.lines && ocrAlign.sig.includes(st.vid) ? matchInfo(ocrAlign).pct : null
  return sh == null || sh < 60
}
function docAiOk(st) {
  const noLyr = !!st && !(lyrLast && lyrLast.vid === st.vid && lyrLast.L && lyrLast.L.length) && st.t > 30
  // 26 พ.ย. ตัวตรวจละเอียดจับได้: AI ฟังเนื้อกิน ~800 MB → RAM 5 MB → ลด 240p → YouTube โหลดวิดีโอใหม่ → วนทุก 20 วิ (แลค/สะดุด/รอดำ) · ต้องแยกครบ + RAM ≥ 1.6 GB + เพลงนี้ไม่เคยโดนพัก
  return S.autoSaver !== false && st && st.dur > 0 && !st.ad && songAllDone(st.dur) && !doc.aiBan.has(st.vid) && press.lv === 0 && ram.ok && ram.free >= 1600 && !!(lastPerf && lastPerf.fps >= 50) && (docSyncWeak(st) || noLyr)
}
function doctorTick() {
  const st = vstate, now = Date.now()
  // ประกาศตัว (ให้แผงอื่นรู้ว่ามีใครทำงานอยู่)
  if (docBc) try { docBc.postMessage({ id: doc.id, vis: !document.hidden, on: !!enabled, vid: st && st.vid }) } catch { /* ไม่เป็นไร */ }
  for (const [k, p] of doc.peers) if (now - p.seen > 8000) doc.peers.delete(k)
  // 1) แผงซ้อน: เราซ่อนอยู่ + มีแผงอื่นที่อยู่บนจอและเปิดระบบอยู่ → ปิดตัวเอง (ไม่เปลี่ยนค่าที่จำไว้ว่าเปิด)
  if (enabled && document.hidden && !S.prepOn && [...doc.peers.values()].some((p) => p.vis && p.on)) {
    if (!doc.dupSince) doc.dupSince = now
    if (now - doc.dupSince > 10000) { doc.dupSince = 0; togglePower().then(() => { S.wasOn = true; save() }); docNote('มีแผงแยกเสียงอีกแท็บทำงานอยู่ — ปิดแผงที่ซ่อนอยู่ให้ (กันแยก 2 เพลงพร้อมกันจนเครื่องค้าง)') }
  } else doc.dupSince = 0
  // 2) หน้า YouTube ค้าง (ไม่ใช่ตอนคิวเตรียมเพลง — คิวมีตัวกู้ของมันเอง)
  if (enabled && !S.prepOn && playState === 'stale' && st && st.vid && !st.ended) {
    if (!doc.staleSince) doc.staleSince = now
    const n = doc.reopen[st.vid] || 0
    if (now - doc.staleSince > 30000 && n < 2) { doc.staleSince = 0; doc.reopen[st.vid] = n + 1; docNote('หน้า YouTube ค้างเกิน 30 วิ — เปิดเพลงเดิมใหม่ที่ ' + fmtSec(st.t || 0) + ' ให้'); prepHardOpen(st.vid, st.t || 0) }
  } else doc.staleSince = 0
  // 3) ซับไม่ตรง → AI ฟังเนื้อเองตอนเครื่องว่าง (หยุดทันทีเมื่อเครื่องเริ่มตึง/ภาพตก)
  const want = enabled && !S.prepOn && docAiOk(st)
  if (want && !doc.aiOn) { doc.aiOn = true; aiLyr.doc = true; docNote('ซับเพลงนี้ยังไม่น่าเชื่อ — ให้ AI ฟังเนื้อตอนเครื่องว่าง แล้วจำไว้ (เปิดครั้งหน้าตรงเลย)') }
  if (doc.aiOn && !want) {
    const bad = press.lv > 0 || (ram.ok && ram.free < 600) || (lastPerf && lastPerf.fps > 0 && lastPerf.fps < 35)
    if (aiLyr.busy && bad) { releaseAi(); aiLyr.busy = false; aiLyr.pct = 0; if (st && st.vid) doc.aiBan.add(st.vid); docNote('เครื่องเริ่มตึง — พัก AI ฟังเนื้อ และไม่ลองซ้ำกับเพลงนี้ (กันวนโหลด-พัก)') }
    if (!aiLyr.busy) { doc.aiOn = false; aiLyr.doc = false }
  }
}
setInterval(() => profRun('หมอประจำระบบ', () => guardRun('หมอประจำระบบ', doctorTick)), 3000)
// ---------- 🐞 ตัวจับบั๊กอัตโนมัติ (ส่งเข้าสมุดบั๊ก logs/บันทึกบั๊ก.md · หน้า http://127.0.0.1:47800/bugs) ----------
const bug = { last: {}, prev: null, fpsLow: 0, lv2: 0, staleSince: 0, waitSince: 0, adSince: 0, flips: 0, ra: null }
function bugCtx(st) {
  try { return bugCtx0(st) } catch (e) { return { สถานะ: playState, ctxErr: String((e && e.message) || e).slice(0, 80) } }
}
function bugCtx0(st) {
  return { t: st ? Math.round(st.t || 0) : null, สถานะ: playState, fps: lastPerf && lastPerf.fps != null ? Math.round(lastPerf.fps) : null, RAMว่าง: ram.free || null, cpu: ram.cpu, ตึง: press.lv, นำหน้า: (() => { try { return engine.ready ? Math.round(readyAhead(mediaNow(), 60)) : null } catch { return null } })(), โหมด: S.startMode, คุณภาพ: S.quality, AI: aiLyr.busy ? 'ทำงาน' : '', ซ่อน: document.hidden ? 1 : 0 }
}
/** วิเคราะห์สาเหตุจากตัวเลขเครื่องตอนเกิดเรื่อง (กฎจากที่วัดจริงในรอบนี้) */
function bugCauses(c) {
  const out = []
  if (c.RAMว่าง && c.RAMว่าง < 300) out.push('RAM ทั้งเครื่องเหลือ ' + c.RAMว่าง + ' MB (เครื่องสลับหน่วยความจำลงดิสก์)')
  if (c.cpu >= 90) out.push('CPU ' + c.cpu + '%')
  if (c.fps != null && c.fps > 0 && c.fps < 20) out.push('ภาพเหลือ ' + c.fps + ' FPS (การ์ดจอ/CPU ไม่ทัน)')
  if (c.นำหน้า != null && c.นำหน้า < 2) out.push('ตัวแยกนำหน้าไม่ถึง 2 วิ (แยกไม่ทัน)')
  if (c.ซ่อน) out.push('แท็บถูกซ่อน (เบราว์เซอร์ลดความเร็วแท็บเบื้องหลัง)')
  if (c.AI) out.push('AI ฟังเนื้อทำงานพร้อมกัน')
  if (!out.length) out.push('ตัวเลขเครื่องปกติ — น่าจะเป็นบั๊กในโค้ด')
  return out
}
function bugReport(kind, level, title, hint, detail, every = 60000) {
  const st = vstate, now = Date.now(), key = kind + '|' + (st && st.vid)
  if (now - (bug.last[key] || 0) < every) return
  bug.last[key] = now
  const ctx = bugCtx(st)
  let causes = []
  try { causes = bugCauses(ctx) } catch { causes = [] }
  engFetch('http://127.0.0.1:47800/api/bug', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ at: now, kind, level, title, hint, detail: String(detail || '').slice(0, 400), vid: st && st.vid, song: st && st.title, ctx, causes }) }).catch(() => {})
}
/** ห่อตัวตรวจ: พังเมื่อไหร่ จดเป็น code-error พร้อมไฟล์/บรรทัด แล้วรอบหน้าทำต่อ (ไม่ตายเงียบ) */
function guardRun(name, fn) {
  try { fn() } catch (e) { const st = String((e && e.stack) || e); bugReport('code-' + name, 'high', 'ตัวตรวจ "' + name + '" พัง: ' + String((e && e.message) || e).slice(0, 80), (st.split('\n')[1] || '').trim().slice(0, 120), st.split('\n').slice(0, 3).join(' | '), 60000) }
}
/** งานในแผงที่กินเวลามากสุด 3 อันดับ (ตั้งแต่รายงานครั้งก่อน) */
function profTop() {
  const snap = bug.profSnap || {}, out = []
  for (const [k, p] of Object.entries(prof)) { const d = p.ms - ((snap[k] && snap[k].ms) || 0); if (d > 0) out.push([k, d, p.max]) }
  bug.profSnap = JSON.parse(JSON.stringify(prof))
  return out.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, d, mx]) => k + ' ' + Math.round(d) + 'ms (สูงสุด ' + Math.round(mx) + ')').join(', ') || '-'
}
/** 🔬 ตรวจละเอียด: วัดทุก 2 วิ เทียบกับรอบก่อน แล้วเขียนเหตุที่เห็นลงสมุดบั๊กเอง */
const deep = { hitch: [], cpuHi: 0, startVid: '', startAt: 0, startDone: false, lagHi: 0, dbl: 0, checks: 0, found: 0 }
function deepCheck(st, playing, now) {
  deep.checks++
  const p = bug.prev && bug.prev.vid === st.vid ? bug.prev : null
  const vis = !document.hidden
  // ภาพ/เวลาวิดีโอสะดุด: 2 วิจริง วิดีโอควรเดิน ~2 วิ (เดินน้อย/มากกว่า 0.6 วิ = สะดุดหรือกระโดด)
  if (p && p.at && playing && vis && !st.seeking && (st.rate || 1) === 1) {
    const dw = (now - p.at) / 1000, dv = st.t - p.t
    if (dw > 1.5 && dw < 3.5 && Math.abs(dv - dw) > 0.6 && Math.abs(dv - dw) < 5) deep.hitch.push(now)
  }
  deep.hitch = deep.hitch.filter((x) => now - x < 20000)
  if (deep.hitch.length >= 3) { deep.found++; bugReport('video-hitch', 'high', 'วิดีโอเดินไม่สม่ำเสมอ (สะดุด ' + deep.hitch.length + ' ครั้งใน 20 วิ)', 'เครื่องตึง/โหลด AI/งานแผงหนัก — ดูรายละเอียด RAM CPU สถานะ AI', 'RAM ' + (ram.free || '?') + ' MB · CPU ' + (ram.cpu ?? '?') + '% · AI ' + ((engine.load && engine.load.phase) || '-') + ' · ' + profTop()) }
  // RAM ร่วงฮวบใน 2 วิ (> 400 MB) — บอกว่าตอนนั้นระบบทำอะไรอยู่
  // นับเฉพาะตอนระบบเรามีงาน (โหลด AI/AI ฟังเนื้อ/กำลังเล่น/เพิ่งเปิดเพลง) — หยุดอยู่เฉยๆ แล้ว RAM ร่วง = แอพอื่นในเครื่อง ไม่ใช่บั๊กเรา
  const ours = (engine.load && /download|compile/.test(engine.load.phase)) || aiLyr.busy || playing || now - deep.startAt < 15000
  if (ours && p && p.free && ram.free && p.free - ram.free > 400) { deep.found++; bugReport('ram-drop', 'high', 'RAM ร่วงฮวบ ' + (p.free - ram.free) + ' MB ใน 2 วิ', 'ดูว่าตอนนั้นโหลด AI/AI ฟังเนื้อ/อ่านคอร์ด/เปิดเพลงใหม่อยู่ไหม', 'จาก ' + p.free + ' → ' + ram.free + ' MB · AI ' + ((engine.load && engine.load.phase) || '-') + (engine.bootWhy && Date.now() - (engine.bootAt || 0) < 30000 ? ' · โหลดโดย ' + engine.bootWhy : '') + ' · AI ฟังเนื้อ ' + (aiLyr.busy ? 'ทำงาน' : 'พัก') + ' · สถานะ ' + playState, 30000) }
  // CPU เต็มนาน (≥ 95% ติดกัน 10 วิ)
  deep.cpuHi = ram.cpu >= 95 ? deep.cpuHi + 1 : 0
  if (deep.cpuHi >= 5) { deep.found++; bugReport('cpu-full', 'high', 'CPU เต็ม ' + (deep.cpuHi * 2) + ' วิติด', 'งานที่กินเวลาที่สุดอยู่ในรายละเอียด · แอพอื่นในเครื่องก็กินได้', 'AI ' + ((engine.load && engine.load.phase) || '-') + ' · แยกอยู่ ' + engine.inSep + ' · ' + profTop(), 120000) }
  // เริ่มเพลงช้า / จอดำรอ: นับจากเห็นเพลงนี้ครั้งแรก (ไม่นับโฆษณา) ถึงเริ่มเล่นจริง
  if (deep.startVid !== st.vid) { deep.startVid = st.vid; deep.startAt = now; deep.startDone = false }
  if (!deep.startDone && playing && st.t > 0.5) { deep.startDone = true; const w = Math.round((now - deep.startAt) / 1000); if (w > 12) { deep.found++; bugReport('slow-start', 'mid', 'เริ่มเพลงช้า รอ ' + w + ' วิ (จอดำ/แมวคลุม)', 'prepTick/bootTick — รอโหลด AI หรือรอดิสก์', 'โหมด ' + S.startMode + ' · AI ' + ((engine.load && engine.load.phase) || '-') + ' · ดิสก์ ' + (disk.vid === st.vid ? disk.saved.size + ' วิ' : 'ยังไม่อ่าน')) } }
  // ผู้ใช้หยุดเอง/เพลงจบ/อยู่ท้ายเพลง ไม่ใช่ "เริ่มช้า" (แจ้งผิด 26 พ.ย.: เพลงจบแล้วรีโหลดแผง) → นับเฉพาะตอนระบบรอ/กำลังเตรียม
  if (!deep.startDone && (st.ended || (st.dur > 0 && st.t > st.dur - 3) || (st.paused && !waitPause && !prep))) deep.startAt = now
  if (!deep.startDone && !playing && now - deep.startAt > 25000) { deep.found++; bugReport('slow-start', 'high', 'ยังไม่เริ่มเล่นเกิน 25 วิ', 'prepTick/bootTick/waitPause', 'สถานะ ' + playState + ' · AI ' + ((engine.load && engine.load.phase) || '-') + ' · รอ ' + (waitPause ? 'ระบบหยุดรอ' : '-') + ' · ดิสก์ ' + (disk.vid === st.vid ? disk.saved.size + ' วิ' : 'ยังไม่อ่าน'), 120000) }
  // แผงค้างหนัก (> 1 วิ) ตอนแท็บเปิดอยู่
  deep.lagHi = vis && performance.now() - visBackAt > 4000 && panelLag > 1000 ? deep.lagHi + 1 : 0
  if (deep.lagHi >= 2) { deep.found++; bugReport('panel-freeze', 'high', 'แผงค้าง ' + Math.round(panelLag) + ' ms', 'งานหนักสุดในรายละเอียด', profTop() + ' · RAM ' + (ram.free || '?') + ' MB') }
  // เสียงซ้อน: เล่นเสียงแยกอยู่ แต่เสียงวิดีโอไม่ได้ปิด
  deep.dbl = playing && playState === 'playing' && muted === false ? deep.dbl + 1 : 0
  if (deep.dbl >= 2) { deep.found++; bugReport('double-audio', 'high', 'เสียงซ้อน: เสียงแยก + เสียงต้นฉบับดังพร้อมกัน', 'setMuted/alive (content.js orig.set)', 'สถานะ ' + playState) }
}
function bugTick() {
  const st = vstate, now = Date.now()
  if (engine.load && engine.load.phase === 'error') bugReport('engine-load', 'high', 'ตัวแยกเสียง AI โหลดไม่ขึ้น', 'lib/engine.js (โหลดโมเดล/การ์ดจอ)', engine.load.err || engine.load.msg || '', 300000)
  if (!enabled || !st || !st.vid || st.ad) { bug.prev = null; bug.staleSince = 0; bug.fpsLow = 0; if (st && st.ad) { if (!bug.adSince) bug.adSince = now; if (now - bug.adSince > 90000) bugReport('ad-long', 'low', 'โฆษณายาวเกิน 90 วิ ข้ามไม่ได้', 'content.js ตัวกดข้ามโฆษณา (SKIP_SEL)', 'กดข้ามไปแล้ว ' + (st.adSkips || 0) + ' ครั้ง', 600000) } else bug.adSince = 0; return }
  bug.adSince = 0
  const under = player ? player.underruns || 0 : 0
  const playing = !st.paused && /playing|lightfill/.test(playState)
  if (bug.prev && bug.prev.vid === st.vid && playing && under > bug.prev.under) bugReport('audio-dropout', 'high', 'เสียงขาด/กระตุกระหว่างเล่น', 'lib/player.js (ตัวเล่นเสียง) · ถ้าตัวแยกไม่ทัน: panel.js readyAhead/engine.holdUntil', 'ขาดเพิ่ม ' + (under - bug.prev.under) + ' ครั้ง (รวม ' + under + ')')
  // ภาพค้าง: < 15 FPS ติดกัน 6 วิ ระหว่างเล่น
  bug.fpsLow = playing && !document.hidden && lastPerf && lastPerf.fps > 0 && lastPerf.fps < 15 ? bug.fpsLow + 1 : 0
  if (bug.fpsLow >= 3) bugReport('video-freeze', 'mid', 'ภาพค้าง/กระตุก (ต่ำกว่า 15 FPS นานกว่า 6 วิ)', 'ตัวกันค้าง press (panel.js) · AI ฟังเนื้อ/ตัวแยกใช้การ์ดจอพร้อมกัน', 'FPS ' + Math.round(lastPerf.fps))
  // วิดีโอค้างทั้งที่ "เล่นอยู่" (เวลาไม่เดิน) — วัดจริง 26 พ.ย. LAZYLOXY ค้าง 0.4 วิ นาน 35 นาที ไม่มีใครรู้
  const adv = bug.prev && bug.prev.vid === st.vid ? st.t - bug.prev.t : 1
  if (playing && !st.ended && !st.seeking && st.dur > 0 && st.t < st.dur - 2 && Math.abs(adv) < 0.15) bug.stuckN = (bug.stuckN || 0) + 1; else bug.stuckN = 0
  if (bug.stuckN === 3) { toParent({ type: 'unstick' }); docNote('▶️ วิดีโอเวลาไม่เดิน 6 วิ (สภาพวิดีโอ ' + (st.rs ?? '?') + ') — สั่งเล่นซ้ำ') }
  if (bug.stuckN === 6) { toParent({ type: 'unstick', hard: true }); docNote('⏩ วิดีโอยังค้าง — เลื่อนไปข้างหน้า 0.25 วิ ให้โหลดใหม่') }
  if (bug.stuckN >= 6) bugReport('video-stuck', 'high', 'วิดีโอค้าง: บอกว่าเล่นอยู่แต่เวลาไม่เดิน', 'content.js state.rs (readyState) · YouTube รอข้อมูล/แท็บถูกพัก · ตัวซ่อม unstick', 'ค้างที่ ' + (Math.round(st.t * 10) / 10) + ' วิ · readyState ' + (st.rs ?? '?') + ' · networkState ' + (st.ns ?? '?') + (document.hidden ? ' · แท็บอยู่เบื้องหลัง' : ''))
  if (bug.stuckN === 15) { docNote('♻️ วิดีโอค้างเกิน 30 วิ — เปิดเพลงใหม่ตรงจุดเดิม'); prepHardOpen(st.vid, st.t) }
  // โหลด AI ทั้งที่เพลงแยกครบบนเครื่องแล้ว = เปลือง RAM ~1.5 GB เปล่าๆ (ต้นเหตุแลค/ค้าง/รอดำ 26 พ.ย.) → จดเอง + ปิดทิ้งทันที
  if (engine.load && /download|compile/.test(engine.load.phase) && !prep && disk.vid === st.vid && disk.key && !disk.busy && st.dur > 0 && songAllDone(st.dur)) {
    bugReport('ai-reload', 'high', 'โหลด AI ทั้งที่เพลงนี้แยกครบบนเครื่องแล้ว (กิน RAM จนภาพค้าง)', 'panel.js bootTick/wantBoot — ใครเรียกโหลดโดยไม่เช็คดิสก์', 'ช่วง ' + engine.load.phase + ' · RAM เหลือ ' + (ram.free || '?') + ' MB · สั่งโหลดโดย: ' + (engine.bootWhy || '?'))
    try { engine.release() } catch { /* ไม่เป็นไร */ }
    docNote('🧹 เพลงนี้แยกครบแล้วแต่ AI กำลังโหลด — ยกเลิกให้ (อ่านจากเครื่องแทน)')
  }
  deepCheck(st, playing, now)
  // หน้า YouTube ค้าง
  if (playState === 'stale') { if (!bug.staleSince) bug.staleSince = now; if (now - bug.staleSince > 15000) bugReport('page-stale', 'high', 'หน้า YouTube ค้าง (ไม่ส่งสถานะเกิน 15 วิ)', 'content.js ไม่ส่งสถานะ (แท็บถูกพัก/หน้าค้าง) · หมอประจำระบบจะเปิดใหม่ให้ที่ 30 วิ', '') } else bug.staleSince = 0
  // เพลงหยุดรอนานผิดปกติ (ระบบสั่งหยุดรอแยกเสียง)
  if (waitPause && st.paused && !st.ended) { if (!bug.waitSince) bug.waitSince = now; if (now - bug.waitSince > 90000) bugReport('stuck-wait', 'high', 'เพลงหยุดรอแยกเสียงนานเกิน 90 วิ', 'panel.js prepTick/waitPause (โหมด 🧊 รอโหลดก่อน)', 'โหมด ' + S.startMode) } else bug.waitSince = 0
  // เครื่องตึงหนักนาน
  bug.lv2 = press.lv >= 2 ? bug.lv2 + 1 : 0
  if (bug.lv2 >= 15) bugReport('mem-pressure', 'mid', 'เครื่องตึงหนักเกิน 30 วิ (RAM/CPU เต็ม)', 'ตัวกันค้าง press · ปิดแอพ/แท็บอื่น · ลดคุณภาพ', '', 300000)
  // ซับอาจไม่ตรง (เพลงมีเสียงร้อง แยกครบแล้ว เล่นเกิน 60 วิ แต่เทียบเวลาไม่มั่นใจ)
  if (S.lyrics && playing && st.t > 60 && st.dur > 0 && songAllDone(st.dur) && docSyncWeak(st)) {
    const a = lrcAl.vid === st.vid && lrcAl.res ? lrcAl.res : null
    bugReport('lyrics-sync', 'mid', 'ซับอาจไม่ตรงเสียงร้อง', 'lrcTimed/alignLrc (lib/lrc.js) · ocrTimed/alignLines (lib/chord-sheet.js) · AI ฟังเนื้อยังไม่ครบ', 'LRC ' + (a ? a.hit + '/' + a.n + (a.confident ? ' มั่นใจ' : ' ไม่มั่นใจ') : 'ไม่มี') + ' · แผ่นเนื้อตรงเสียง ' + (ocrAlign && ocrAlign.lines ? matchInfo(ocrAlign).pct + '%' : '-') + ' · มีเสียงร้อง ' + Math.round((vox.pres || 0) * 100) + '% · AI ฟัง ' + (aiLyr.rec && aiLyr.rec.lines ? aiLyr.rec.lines.length : 0) + ' บรรทัด', 600000)
  }
  if (aiLyr.vid === st.vid && aiLyr.err) bugReport('ai-error', 'mid', 'AI ฟังเนื้อล้ม', 'lib/lyrics-ai.js (Whisper)', aiLyr.err, 300000)
  // ---- เพิ่ม (เน้น แลค · ซับ · แยกเสียง · เสียงกระตุก) ----
  const resync = player ? player.resyncs || 0 : 0, nudge = player ? player.nudges || 0 : 0
  const P = bug.prev && bug.prev.vid === st.vid ? bug.prev : null
  // แผงหน่วง (ตัวจับเวลาของแผงช้า = ทุกอย่างช้าตาม)
  if (playing && !document.hidden && performance.now() - visBackAt > 4000 && panelLag > 250) bugReport('panel-lag', 'mid', 'แผงแยกเสียงหน่วง (ตอบช้ากว่า 250 ms)', 'งานที่กินเวลาที่สุดอยู่ในรายละเอียด (ชื่องานตรงกับ profRun ในโค้ด)', 'หน่วง ' + Math.round(panelLag) + ' ms · งานหนัก: ' + profTop())
  // ภาพตกเฟรม (วิดีโอทิ้งเฟรม = กระตุกที่ตามองเห็น)
  if (playing && !document.hidden && lastPerf && lastPerf.drop > 30) bugReport('frame-drop', 'mid', 'วิดีโอทิ้งเฟรมเยอะ (ภาพกระตุก)', 'การ์ดจอ/CPU เต็ม · ลดความคมชัดวิดีโอ (ตัวเลือก คุณภาพวิดีโอ) · ตัวแยก/AI ใช้การ์ดจอพร้อมกัน', 'ทิ้ง ' + lastPerf.drop + ' เฟรม/ช่วง')
  if (P && playing) {
    // ซิงค์ใหม่ถี่ = เสียงแยกกับวิดีโอหลุดจังหวะ ต้องกระโดดกลับ (ได้ยินเป็นเสียงสะดุด)
    if (resync - P.resync >= 2) bugReport('resync', 'high', 'เสียงหลุดจังหวะวิดีโอบ่อย (ซิงค์ใหม่ถี่)', 'lib/player.js (ตัวคุมซิงค์) · หน้า YouTube ส่งเวลามาช้า/กระตุก', 'ซิงค์ใหม่ ' + (resync - P.resync) + ' ครั้งใน 2 วิ (รวม ' + resync + ')')
    if (nudge - P.nudge >= 4) bugReport('nudge', 'mid', 'ตัวเล่นต้องขยับเสียงตามวิดีโอถี่ (เสียงเพี้ยนเล็กน้อย)', 'lib/player.js (nudge) · วิดีโอเล่นไม่สม่ำเสมอ', 'ขยับ ' + (nudge - P.nudge) + ' ครั้งใน 2 วิ')
    // สลับเสียง AI ↔ เสียงต้นฉบับไปมา (ได้ยินเสียงเปลี่ยนเป็นช่วงๆ)
    if (P.state && P.state !== playState && /playing|lightfill/.test(P.state) && /playing|lightfill/.test(playState)) { bug.flips = (bug.flips || 0) + 1; if (bug.flips >= 4) { bug.flips = 0; bugReport('src-flip', 'mid', 'สลับเสียงแยก ↔ เสียงต้นฉบับไปมา (ตัวแยกไม่ทัน)', 'panel.js xfadeToAi/xfadeToLight · ตัวแยกช้ากว่าเพลง', 'สลับ 4 ครั้ง') } }
  }
  // เสียงไม่ตรงภาพ (ปากไม่ตรงเสียง → ซับก็ดูไม่ตรง)
  const dr = player && player.driftAvg != null ? Math.abs(player.driftAvg * 1000) : 0
  bug.drift = playing && playState === 'playing' && dr > 150 ? (bug.drift || 0) + 1 : 0
  if (bug.drift >= 3) bugReport('av-drift', 'high', 'เสียงไม่ตรงภาพ (คลาดเกิน 150 ms)', 'lib/player.js driftAvg · ความหน่วงลำโพง/บลูทูธ (ตั้ง ⏱ ชดเชยเสียงออก)', 'คลาด ' + Math.round(dr) + ' ms')
  // แยกช้ากว่าเพลง (ระหว่างเล่น แยกนำหน้าลดลงเรื่อยๆ จนไม่ถึง 5 วิ)
  if (playing && engine.ready && engine.stems && st.dur > 0 && !songAllDone(st.dur)) { const ra = readyAhead(mediaNow(), 60); if (P && P.ra != null && ra < 5 && ra < P.ra) bugReport('sep-slow', 'high', 'แยกเสียงช้ากว่าเพลง (เสียงแยกจะหมดก่อน)', 'lib/engine.js ความเร็วตัวแยก · ระดับคุณภาพ (ละเอียด = ช้า) · เครื่องตึง', 'นำหน้าเหลือ ' + Math.round(ra) + ' วิ · ความเร็ว ' + (engine.speed ? Math.round(engine.speed() * 100) / 100 : '?') + 'x'); bug.ra = ra } else bug.ra = null
  // ไม่มีเนื้อเพลงเลย (เปิดน้องแมวเนื้อเพลงอยู่ เพลงมีเสียงร้อง เล่นเกิน 90 วิ)
  if (S.lyrics && playing && st.t > 90 && vox.vid === st.vid && vox.pres >= VOX_NOVOC && !(lyrLast && lyrLast.vid === st.vid && lyrLast.L && lyrLast.L.length)) bugReport('lyrics-missing', 'mid', 'ไม่มีเนื้อเพลงโชว์ (หาไม่เจอทุกแหล่ง)', 'lrcTick (LRCLIB) · หาหน้าคอร์ด/เนื้อเพลงจากเว็บ · AI ฟังเนื้อ (ถูกพักเพราะ RAM?)', 'LRC ' + (lrc.vid === st.vid ? lrc.status : '-') + ' · แผ่นเนื้อ ' + (sheetOcr.vid === st.vid ? sheetOcr.items.length : 0) + ' บรรทัด · AI ' + (aiLyr.rec && aiLyr.rec.lines ? aiLyr.rec.lines.length : 0), 600000)
  songCardTick(st, under, resync, nudge, playing)
  bug.prev = { vid: st.vid, under, t: st.t, resync, nudge, state: playState, ra: bug.ra, at: now, free: ram.free }
}
// ---------- 📊 ผลตรวจรายเพลง (คะแนน 4 ด้าน ทุกเพลง) ----------
const card = { vid: null }
function songCardTick(st, under, resync, nudge, playing) {
  if (card.vid !== st.vid) { songCardSend(); Object.assign(card, { vid: st.vid, title: st.title, dur: st.dur, t0: Date.now(), n: 0, fpsSum: 0, fpsMin: 999, fpsLow: 0, u0: under, r0: resync, g0: nudge, lagMax: 0, lv2: 0, sent: 0 }) }
  if (!playing) return
  card.n++
  const f = lastPerf && lastPerf.fps > 0 ? lastPerf.fps : null
  if (f != null) { card.fpsSum += f; card.fpsMin = Math.min(card.fpsMin, f); if (f < 25) card.fpsLow++ }
  card.lagMax = Math.max(card.lagMax, panelLag || 0)
  if (press.lv >= 2) card.lv2++
  card.under = under - card.u0; card.resync = resync - card.r0; card.nudge = nudge - card.g0
  card.sep = st.dur > 0 ? Math.round(sepPctNow(st)) : 0
  const a = lrcAl.vid === st.vid && lrcAl.res ? lrcAl.res : null
  card.lrc = a ? Math.round((a.hit / Math.max(1, a.n)) * 100) + (a.confident ? '✓' : '') : '-'
  card.sheet = ocrAlign && ocrAlign.lines && ocrAlign.sig.includes(st.vid) ? matchInfo(ocrAlign).pct : null
  card.src = lyrLast && lyrLast.vid === st.vid && lyrLast.L && lyrLast.L.length ? (lrcAl.res && lrcAl.res.confident ? 'LRC' : card.sheet != null ? 'เว็บ' : 'อื่น') : 'ไม่มี'
  card.ai = aiLyr.vid === st.vid && aiLyr.rec && aiLyr.rec.lines ? aiLyr.rec.lines.length : 0
  card.pres = vox.vid === st.vid && vox.pres != null ? Math.round(vox.pres * 100) : null
  if (card.n % 30 === 0) songCardSend(true) // ส่งระหว่างเพลงทุก ~1 นาที (เพลงไม่จบก็มีผล)
}
function sepPctNow(st) { if (!engine.stems) return 0; const B = engine.stems.block, n = Math.ceil(Math.max(1, st.dur - 2)); let have = 0; for (let i = 0; i < n; i++) if (engine.stems.has(i * B, B) || (disk.key && disk.saved.has(i))) have++; return (have / n) * 100 }
function songCardSend(mid) {
  if (!card.vid || !card.n) return
  // คะแนน 0–100 ต่อด้าน (เกณฑ์ตามที่เจ้าของเน้น)
  const fpsAvg = card.fpsSum / Math.max(1, card.n)
  const smooth = Math.max(0, Math.min(100, Math.round(100 - (card.fpsLow / card.n) * 150 - (card.lagMax > 250 ? 15 : 0) - (card.lv2 / card.n) * 30)))
  const audio = Math.max(0, 100 - card.under * 15 - card.resync * 8 - Math.min(20, card.nudge))
  const sepS = card.sep
  const subS = card.src === 'ไม่มี' ? 0 : card.lrc !== '-' && String(card.lrc).endsWith('✓') ? Math.min(100, 60 + parseInt(card.lrc) * 0.4) : card.sheet != null ? card.sheet : 40
  const out = { vid: card.vid, title: String(card.title || '').slice(0, 70), at: Date.now(), mid: !!mid, secs: card.n * 2, score: { ลื่น: smooth, เสียง: audio, แยก: sepS, ซับ: Math.round(subS) }, fpsAvg: Math.round(fpsAvg), fpsMin: card.fpsMin === 999 ? null : Math.round(card.fpsMin), under: card.under, resync: card.resync, nudge: card.nudge, lagMax: Math.round(card.lagMax), lrc: card.lrc, sheet: card.sheet, src: card.src, ai: card.ai, pres: card.pres }
  engFetch('http://127.0.0.1:47800/api/songcard', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(out) }).catch(() => {})
}
setInterval(() => profRun('ตัวจับบั๊ก', () => guardRun('ตัวจับบั๊ก', bugTick)), 2000)
// โค้ดแผงพังกลางทาง → จดพร้อมไฟล์/บรรทัด (ตัวที่ช่วยแก้ตรงจุดที่สุด)
window.addEventListener('error', (e) => /ResizeObserver loop/.test(String(e.message || '')) ? 0 : bugReport('code-error', 'high', 'โค้ดแผงพัง: ' + String(e.message || '').slice(0, 80), (e.filename || '').split('/').pop() + ':' + (e.lineno || '?'), (e.error && e.error.stack ? String(e.error.stack).split('\n').slice(0, 3).join(' | ') : ''), 30000))
window.addEventListener('unhandledrejection', (e) => { const r = e.reason; const msg = String((r && r.message) || r || ''); if (/Failed to fetch|NetworkError|aborted/i.test(msg)) return; bugReport('code-promise', 'mid', 'งานเบื้องหลังล้ม: ' + msg.slice(0, 80), r && r.stack ? String(r.stack).split('\n')[1] || '' : '', r && r.stack ? String(r.stack).split('\n').slice(0, 3).join(' | ') : '', 30000) })
// ---------- 📝 โน้ตบั๊ก (เจ้าของพิมพ์เอง) ----------
async function noteSave() {
  const ta = $('bugNoteTx'); const text = ta.value.trim(); if (!text) return
  const st = vstate
  try {
    const r = await engFetch('http://127.0.0.1:47800/api/notes', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ text, vid: st && st.vid, song: st && st.title, t: st ? st.t : null, ctx: bugCtx(st) }) })
    if (!r.ok) throw new Error('HTTP ' + r.status)
    badgeGive('note1')
    ta.value = ''; notice('📝 บันทึกโน้ตแล้ว (แนบเพลง/วินาที/สภาพเครื่องให้ด้วย)', false); noteRender()
  } catch { notice('📝 บันทึกไม่ได้ — ตัวแยกเสียง (Stem Studio) ต้องเปิดอยู่', true); return false }
}
// 🤖 สถานะ Claude: ไอคอนบนแถบบน (หมุนตอนกำลังอ่าน/แก้ · ❓ กะพริบตอนรอคุณตอบ · ✅ เสร็จ)
const CST = { got: ['📥', 'ได้รับแล้ว — รอ Claude อ่าน'], reading: ['⏳', 'Claude กำลังอ่านรายงาน'], asking: ['❓', 'Claude รอคุณตอบในแชท (เริ่มทำไหม)'], working: ['🔧', 'Claude กำลังแก้'], done: ['✅', 'Claude แก้เสร็จแล้ว — ให้ดาวได้ที่ 📝'] }
let cstLast = ''
async function claudeStatus() {
  const el = $('btnClaude'); if (!el) return
  try {
    const st = await engFetch('http://127.0.0.1:47800/api/claude', { cache: 'no-store' }).then((r) => r.json())
    const m = CST[st.state]
    const on = !!m && Date.now() - (st.at || 0) < 6 * 3600e3 && !(st.state === 'done' && Date.now() - st.at > 3600e3)
    el.hidden = !on
    if (!on) return
    el.textContent = m[0]
    el.className = 'icon cst ' + st.state
    el.title = m[1] + (st.text ? ' · ' + st.text : '') + ' · ' + new Date(st.at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
    const sig = st.state + st.at
    if (sig !== cstLast && cstLast) { fxShake(el); if (st.state === 'done') fxBurst(el, ['✅', '✨', '🎉', '⭐']) }
    if (sig !== cstLast) { if (cstLast) notice(m[0] + ' ' + m[1] + (st.text ? ' · ' + st.text : ''), false); cstLast = sig }
  } catch { el.hidden = true }
}
setInterval(claudeStatus, 3000); setTimeout(claudeStatus, 1500)
async function noteBadge() {
  try { const [bs, ns] = await Promise.all([engFetch('http://127.0.0.1:47800/api/bug', { cache: 'no-store' }).then((r) => r.json()), engFetch('http://127.0.0.1:47800/api/notes', { cache: 'no-store' }).then((r) => r.json())]); const n = ns.filter((x) => !x.done).length + bs.filter((x) => x.level === 'high').length; const el = $('btnNotesN'); el.hidden = !n; el.textContent = n > 9 ? '9+' : String(n) } catch { /* ตัวแยกเสียงยังไม่เปิด */ }
}
setInterval(noteBadge, 30000); setTimeout(noteBadge, 4000)
// ---------- 🧠 สมองระบบ: ดูการใช้งาน → ข้อเสนอ · 🏅 เหรียญ · 🎉 ฉลอง ----------
// S.use = { ปุ่ม: จำนวนครั้ง } (เล็กมาก เก็บในค่าตั้ง) · S.badges = { รหัสเหรียญ: เวลาที่ได้ } · S.days = วันที่ใช้ (ไว้นับต่อเนื่อง)
const brainSent = new Set()
document.addEventListener('click', (e) => {
  const btn = e.target && e.target.closest && e.target.closest('button[id], .chip[data-cat], input[id]')
  if (!btn) return
  const k = btn.id || ('tab:' + btn.dataset.cat)
  S.use = S.use || {}; S.use[k] = (S.use[k] || 0) + 1
  btn.closest('#setView') ? (S.useDeep = S.useDeep || {}, S.useDeep[k] = (S.useDeep[k] || 0) + 1) : 0
  clearTimeout(brainSaveT); brainSaveT = setTimeout(save, 3000)
}, true)
let brainSaveT = null
function brainSend(key, kind, text) { if (brainSent.has(key)) return; brainSent.add(key); engFetch('http://127.0.0.1:47800/api/brain', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ key, kind, text }) }).catch(() => {}) }
const BADGES = [
  ['sep5', '🥉 แยกครบ 5 เพลง'], ['sep20', '🥈 แยกครบ 20 เพลง'], ['sep50', '🥇 แยกครบ 50 เพลง'], ['edit1', '✏️ แก้ซับเพลงแรก'], ['star1', '⭐ ให้ดาวครั้งแรก'],
  ['note1', '📝 เขียนโน้ตแรก'], ['day3', '📅 ใช้ 3 วันติด'], ['day7', '🔥 ใช้ 7 วันติด'], ['clean', '🎧 ฟังทั้งเพลงไม่มีเสียงขาด'],
]
function badgeGive(id) {
  return // เจ้าของ 23 พ.ย.: 'น่ารัก ตื่นตา ไม่ต้องชนะหรืออะไร ขอเรียบง่าย' → ไม่มีเหรียญ/ระบบชนะ (เก็บโค้ดไว้เผื่อเปิดภายหลัง)
  S.badges = S.badges || {}
  if (S.badges[id]) return
  S.badges[id] = Date.now(); save()
  const b = BADGES.find((x) => x[0] === id)
  notice('🏅 ได้เหรียญใหม่: ' + (b ? b[1] : id) + ' 🎉', false)
  try { fxBurst($('btnNotes'), ['🏅', '🎉', '✨', '⭐']) } catch { /* ไม่เป็นไร */ }
  badgeRender()
}
function badgeRender() {
  return
  const el = $('badgeBox'); if (!el) return
  const got = S.badges || {}
  el.innerHTML = BADGES.map(([id, name]) => '<span class="badge-c' + (got[id] ? ' got' : '') + '" title="' + (got[id] ? 'ได้เมื่อ ' + new Date(got[id]).toLocaleDateString('th-TH') : 'ยังไม่ได้') + '">' + name + '</span>').join('')
}
let brainState = { full: null, under0: null, vid: null }
function brainTick() {
  const st = vstate
  // วันที่ใช้ → ต่อเนื่อง
  const day = new Date().toISOString().slice(0, 10)
  S.days = S.days || []
  if (!S.days.includes(day)) { S.days.push(day); S.days = S.days.slice(-30); save() }
  let streak = 1; for (let i = 1; i < 30; i++) { const d = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10); if (S.days.includes(d)) streak++; else break }
  if (streak >= 3) badgeGive('day3'); if (streak >= 7) badgeGive('day7')
  if (st && st.vid && st.dur > 0 && !st.ad) {
    if (brainState.vid !== st.vid) brainState = { vid: st.vid, full: null, under0: player ? player.underruns || 0 : 0 }
    // 🎉 แยกครบทั้งเพลง (ตอนนี้เพิ่งครบ ไม่ใช่เปิดมาก็ครบแล้ว)
    const full = songAllDone(st.dur)
    if (brainState.full === false && full) { notice('🎉 แยกครบทั้งเพลงแล้ว — เปิดครั้งหน้าเล่นได้ทันที', false); try { fxBurst($('jbSep') || $('btnNotes'), ['🎶', '🐱', '💜', '✨', '🌸']) } catch { /* ไม่เป็นไร */ } }
    brainState.full = full
    // 🎧 ฟังเกือบจบโดยไม่มีเสียงขาด
    if (st.t > st.dur - 8 && st.dur > 90 && player && (player.underruns || 0) === brainState.under0 && playState === 'playing') badgeGive('clean')
  }
  // ข้อเสนอจากการใช้งาน: ปุ่มที่ใช้บ่อยแต่อยู่ลึกในหน้าตั้งค่า
  for (const [k, n] of Object.entries(S.useDeep || {})) {
    if (n >= 5) { const el = document.getElementById(k); const name = el ? (el.textContent || el.title || k).replace(/\s+/g, ' ').trim().slice(0, 40) : k; brainSend('deep:' + k, 'move-button', 'ปุ่ม "' + name + '" ถูกกด ' + n + ' ครั้ง แต่อยู่ลึกในหน้าตั้งค่า — ย้ายมาไว้หน้าแรกให้กดง่ายขึ้นไหม') }
  }
  // ข้อความเตือนที่ขึ้นบ่อย = ระบบอธิบายไม่ชัด/มีปัญหาซ้ำ
  for (const [m, n] of Object.entries(brainNotices)) if (n >= 4) brainSend('notice:' + m.slice(0, 30).replace(/[^\w\u0E00-\u0E7F]/g, ''), 'notice', 'ข้อความ "' + m.slice(0, 60) + '" ขึ้นบ่อย (' + n + ' ครั้ง) — ทำให้ไม่ต้องขึ้น หรืออธิบายให้เข้าใจง่ายกว่านี้ไหม')
}
const brainNotices = {}
setInterval(() => guardRun('สมองระบบ', brainTick), 5000)
// 🔍 ตรวจฟีเจอร์หาย (เจ้าของ 26 พ.ย.: รายการชุดเสียงหายไปทั้งหมด — คลาส .fx-p ชนกับประกาย ✨ · 'ทำระบบแจ้งทุกอย่างว่าอันไหนหายไป')
// ตรวจทุก 10 วิ: องค์ประกอบสำคัญต้องมี + ต้องมองเห็นได้จริง (ไม่ถูกซ่อน/โปร่งใส/หลุดตำแหน่ง) เมื่อหน้าที่มันอยู่เปิดอยู่ · หาย = จดลงโน้ตพร้อมชื่อฟีเจอร์
const FEATURES = [
  ['⌨️ แชทคำสั่ง Numpad', '#npChat', 1],
  ['⌨️ ช่องพิมพ์คำสั่ง', '#npIn', 1],
  // [ชื่อ, ตัวเลือก, ขั้นต่ำ, หน้าที่ต้องเปิดอยู่ก่อนถึงจะตรวจ (null = หน้าแรก)]
  ['ปุ่มเปิด/ปิดแยกเสียง', '#power', 1, null], ['ปุ่ม 📝 โน้ต', '#btnNotes', 1, null], ['ปุ่ม ✏️ แก้ซับ', '#btnLyrEdit', 1, null], ['ปุ่ม ⚙ ตั้งค่า', '#btnSettings', 1, null], ['ปุ่ม 📜 แผ่นคอร์ด', '#btnSheet', 1, null],
  ['แถบงาน (แยกเสียง/ฟังเนื้อ/คอร์ด/ตรงเสียง)', '#jobBox .job', 4, null], ['ปุ่มเสียงเทียบภาพ', '#avEarlier', 1, null],
  ['รายการชุดเสียง (ปรับเสียงละเอียด)', '#fxGrid .fx-p', 10, '#fxView'], ['หมวดชุดเสียง', '#fxCats .chip', 5, '#fxView'], ['ปุ่มหมุนปรับเสียง', '#fxKnobs input', 3, '#fxView'],
  ['แท็บหน้าตั้งค่า', '#setTabs .chip', 5, '#setView'], ['ช่องพิมพ์โน้ต', '#bugNoteTx', 1, '#setView'],
  ['รายการบรรทัดซับ', '#leList .le-row', 1, '#lyrEditView'],
]
const featSeen = {}
function npAudit() {
  // ท่าดีเจ/เอฟเฟกต์ทำให้เสียงเงียบค้าง (เกต/ทางหลักไม่กลับ) → คืนเองแล้วจด
  const r = player && player.rack
  if (r && !r.djName && (r.gate.gain.value < 0.5 || r.dry.gain.value < 0.5)) { r.djCancel(); bugReport('np-stuck', 'high', 'ท่าดีเจค้าง: เสียงหลักไม่กลับ', 'lib/fxrack.js djCancel/later', 'gate ' + r.gate.gain.value.toFixed(2) + ' · dry ' + r.dry.gain.value.toFixed(2)) }
}
setInterval(() => guardRun('ตรวจจอควบคุม', npAudit), 3000)
function featureAudit() {
  // แท็บซ่อน/แผงย่อเล็ก = มองไม่เห็นโดยตั้งใจ ไม่ใช่ฟีเจอร์หาย (แจ้งผิด 26 พ.ย.: ปุ่มเปิด/ปิดแยกเสียง)
  if (document.hidden || innerHeight < 160 || innerWidth < 160) return
  for (const [name, sel, min, view] of FEATURES) {
    { const all = [...document.querySelectorAll(sel)]; if (all.length >= min && all.every((e) => e.closest("[hidden]"))) continue } // อยู่ในหน้าที่ถูกปิดไว้ (เปิดหน้าตั้งค่า/โน้ตอยู่) = ไม่ใช่หาย
    if (view) { const v = document.querySelector(view); if (!v || v.hidden) continue }
    if (view === '#lyrEditView' && !(le.lines && le.lines.length)) continue
    if (sel.startsWith('#leList') || sel.startsWith('#bugNoteTx')) { const tab = document.querySelector(sel.split(' ')[0]); if (!tab || !tab.offsetParent) continue }
    const els = [...document.querySelectorAll(sel)]
    const vis = els.filter((e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05 && cs.position !== 'fixed' || (e.id && (e.id === 'power' || e.id.startsWith('btn')) && r.width > 0 && Number(cs.opacity) > 0.05) })
    const ok = vis.length >= min
    if (!ok && !featSeen[name]) { featSeen[name] = Date.now(); bugReport('feature-missing', 'high', 'ฟีเจอร์หาย/มองไม่เห็น: ' + name, 'panel.html/panel.css ตัวเลือก ' + sel + ' — เช็คชื่อคลาส CSS ชนกัน (เคยเจอ .fx-p ชนกับประกาย) / ถูกซ่อน / ไม่ได้วาด', 'มี ' + els.length + ' ชิ้น มองเห็น ' + vis.length + ' (ต้องอย่างน้อย ' + min + ')', 600000); docNote('ฟีเจอร์ "' + name + '" หายหรือมองไม่เห็น — จดลงโน้ตแล้ว') }
    if (ok && featSeen[name]) delete featSeen[name]
  }
}
setInterval(() => guardRun('ตรวจฟีเจอร์หาย', featureAudit), 10000)
let waitStuckAt = 0
setInterval(() => guardRun('กันหยุดรอค้าง', () => { const st = vstate; if (enabled && waitPause && st && st.paused && !st.ad && !st.ended && !prep) { if (!waitStuckAt) waitStuckAt = performance.now(); if (performance.now() - waitStuckAt > 1e12) { waitStuckAt = 0; smoothWaited = st.vid; waitPause = false; toParent({ type: 'resume' }); docNote('เพลงหยุดรอแยกเสียงนานเกิน 20 วิ — เล่นต่อให้ด้วยเสียงต้นฉบับ (เสียงแยกพร้อมเมื่อไหร่จะเปลี่ยนเอง)') } } else waitStuckAt = 0 }), 2000)
// ---------- ✨ เอฟเฟกต์ให้ระบบมีชีวิตชีวา ----------
function fxOk() { return !(press && press.lv >= 2) && !(lastPerf && lastPerf.fps > 0 && lastPerf.fps < 25) } // เครื่องตึง = ไม่เล่นเอฟเฟกต์
function fxBurst(el, chars = ['✨', '💜', '🎶', '🌸', '⭐']) { // น่ารัก ตื่นตา เรียบง่าย
  if (!el || !fxOk()) return
  const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2
  for (let i = 0; i < 12; i++) {
    const p = document.createElement('span'); p.className = 'fxs-p'; p.textContent = chars[i % chars.length]
    const a = (Math.PI * 2 * i) / 12 + Math.random() * 0.4, d = 40 + Math.random() * 40
    p.style.left = cx + 'px'; p.style.top = cy + 'px'
    p.style.setProperty('--dx', Math.cos(a) * d + 'px'); p.style.setProperty('--dy', Math.sin(a) * d - 20 + 'px')
    document.body.appendChild(p); setTimeout(() => p.remove(), 1000)
  }
}
function fxFly(from, to) {
  if (!from || !fxOk()) return
  const a = from.getBoundingClientRect(), b = (to && !to.hidden ? to : $('btnNotes')).getBoundingClientRect()
  const p = document.createElement('span'); p.className = 'fx-fly'; p.textContent = '✈️'
  p.style.left = a.left + a.width / 2 + 'px'; p.style.top = a.top + 'px'
  p.style.setProperty('--tx', b.left + b.width / 2 - (a.left + a.width / 2) + 'px'); p.style.setProperty('--ty', b.top - a.top + 'px')
  document.body.appendChild(p); setTimeout(() => p.remove(), 1100)
}
function fxShake(el) { if (!el) return; el.classList.remove('fx-shake'); void el.offsetWidth; el.classList.add('fx-shake') }
/** ⏳ ปุ่มหมุนระหว่างทำงาน แล้วขึ้นว่าเรียบร้อย (เจ้าของ 23 พ.ย.: 'เวลาทำหมุนๆ ด้วย แล้วกำกับว่าส่งเรียบร้อยแล้ว') */
async function busyBtn(id, work, doneText) {
  const b = $(id); if (!b || b.disabled) return
  const old = b.textContent; b.disabled = true; b.classList.add('spin'); b.textContent = 'กำลังส่ง…'
  fxFly(b, $('btnClaude'))
  let ok = false
  try { ok = (await work()) !== false } catch { ok = false }
  b.classList.remove('spin'); b.textContent = ok ? '✓ ' + doneText : '⚠ ส่งไม่ได้ ลองใหม่'
  if (ok) { fxBurst(b); b.classList.add('fx-glow'); setTimeout(() => b.classList.remove('fx-glow'), 1200) } else fxShake(b)
  setTimeout(() => { b.textContent = old; b.disabled = false }, ok ? 6000 : 3000)
}
async function noteSend() {
  const st = vstate
  try {
    const r = await engFetch('http://127.0.0.1:47800/api/report', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ now: { vid: st && st.vid, song: st && st.title, t: st ? Math.round(st.t || 0) : null, ctx: bugCtx(st), checks: (() => { try { return [...document.querySelectorAll('#chkBox .ck')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).slice(0, 30) } catch { return [] } })(), lyrInfo: lyrInfoNote } }) })
    const j = await r.json()
    let copied = false
    try { await navigator.clipboard.writeText(j.text || ''); copied = true } catch { copied = false }
    { const b = $('bugNoteSend'); if (b) { b.textContent = '✓ ส่งแล้ว ' + new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }); setTimeout(() => { b.textContent = '📤 ส่งข้อมูลให้ Claude' }, 8000) } }
    notice('📤 ส่งเรียบร้อยแล้ว → ' + (j.file || 'logs/รายงานส่ง-Claude.md') + ' · บอก Claude ว่า "ดูรายงาน" แล้ว Claude จะสรุปและถามคุณก่อนเริ่มแก้' + (copied ? ' (คัดลอกไว้ให้วางในแชทแล้ว)' : ''), false)
  } catch { notice('📤 ส่งไม่ได้ — ตัวแยกเสียง (Stem Studio) ต้องเปิดอยู่', true); return false }
}
async function noteRender() {
  badgeRender()
  try { const bd = await engFetch('http://127.0.0.1:47800/api/board', { cache: 'no-store' }).then((r) => r.json()); const el = $('sentLine'); const f = (ms) => new Date(ms).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); if (el) el.textContent = bd.sentAt ? '📤 ส่งล่าสุด ' + f(bd.sentAt) + ' · 🧹 ของที่ส่งแล้วลบเองหลัง 2 วัน (เร็วสุด ' + f(bd.sentAt + bd.keep) + ')' : '📤 ยังไม่เคยส่ง · 🧹 ส่งแล้วระบบลบเองใน 2 วัน' } catch { /* ตัวแยกเสียงยังไม่เปิด */ }
  try { const td = await engFetch('http://127.0.0.1:47800/api/today', { cache: 'no-store' }).then((r) => r.json()); const el = $('todayBox'); if (el) el.textContent = td.n ? '📈 วันนี้ ฟัง ' + td.n + ' เพลง · แยกครบ ' + td.full + ' · คะแนนเฉลี่ย ลื่น ' + (td.ลื่น ?? '-') + ' · เสียง ' + (td.เสียง ?? '-') + ' · ซับ ' + (td.ซับ ?? '-') + (td.best ? ' · 🏆 ' + String(td.best).slice(0, 40) : '') : '📈 วันนี้ยังไม่มีเพลงที่ให้คะแนน' } catch { /* ตัวแยกเสียงยังไม่เปิด */ }
  const box = $('bugTop'); if (!box) return
  try {
    const [bs, ns] = await Promise.all([engFetch('http://127.0.0.1:47800/api/bug', { cache: 'no-store' }).then((r) => r.json()), engFetch('http://127.0.0.1:47800/api/notes', { cache: 'no-store' }).then((r) => r.json())])
    const open = ns.filter((n) => !n.done).length
    box.textContent = ''
    const h = document.createElement('small'); h.className = 'hint'; h.textContent = 'โน้ตของคุณที่ยังไม่แก้ ' + open + ' · ระบบเจอเอง ' + bs.length + ' เรื่อง'; box.appendChild(h)
    for (const b of bs.slice(0, 5)) { const d = document.createElement('div'); d.className = 'bug-row lv-' + b.level; d.textContent = (b.level === 'high' ? '🔴 ' : b.level === 'mid' ? '🟠 ' : '🟡 ') + b.title + ' · ' + b.n + ' ครั้ง'; box.appendChild(d) }
  } catch { box.innerHTML = '<small class="hint">ยังอ่านโน้ตไม่ได้ (ตัวแยกเสียงต้องเปิดอยู่)</small>' }
}
// ---------- 🔊 ตัวกันเงียบ: ระบบบอกว่า 'กำลังเล่นเสียงแยก' แต่เสียงที่ออกจริงเงียบเกิน 4 วิ ----------
// (วัดจริง 23 พ.ย. 21:40: สถานะ playing · วิดีโอปิดเสียง · เจ้าของไม่ได้ยินอะไรเลย หลังรีโหลดแผง)
const silentGuard = { n: 0, hold: 0, times: 0, vid: null }
setInterval(() => guardRun('ตัวกันเงียบ', () => {
  const st = vstate
  if (!player || !player.agcAn || !enabled || !st || st.paused || st.ad || playState !== 'playing' || !(S.volume > 0) || prepSilent() || st.t < 5 || (st.dur > 0 && st.t > st.dur - 15)) { silentGuard.n = 0; return } // ต้นเพลง/ท้ายเพลงเงียบเป็นปกติ (สมุดบั๊ก 26 พ.ย.: จับผิดตอนเพลงจบ t=270)
  player.agcAn.getFloatTimeDomainData(player.agcBuf)
  let e = 0
  for (let i = 0; i < player.agcBuf.length; i++) e += player.agcBuf[i] * player.agcBuf[i]
  const db = 10 * Math.log10(e / player.agcBuf.length + 1e-12)
  if (!Number.isFinite(db)) bugReport('audio-nan', 'high', 'ตัวเล่นส่งค่าเสียงเสีย (NaN) — เสียงเงียบ', 'worklets/stream.js (อ่านตำแหน่งมีเศษ) · ตัวกรองเสียงค้าง NaN', 'ระดับเสียงออก NaN · สถานะ ' + playState, 60000)
  silentGuard.n = !(db > -60) ? silentGuard.n + 1 : 0 // NaN นับเป็นเงียบด้วย (เดิม NaN < -60 = false → ไม่เคยจับได้)
  if (silentGuard.n < 4) return
  silentGuard.n = 0
  if (silentGuard.vid !== st.vid) { silentGuard.vid = st.vid; silentGuard.times = 0 }
  silentGuard.times++
  silentGuard.hold = performance.now() + (silentGuard.times >= 3 ? 36e5 : 20000) // 3 ครั้งในเพลงเดียว = ใช้เสียงต้นฉบับทั้งเพลงนี้
  bugReport('silent-playing', 'high', 'สถานะกำลังเล่นเสียงแยก แต่เสียงออกเงียบ (เจ้าของไม่ได้ยิน)', 'lib/player.js ทางออกเสียง master→agc→limiter · player.tick คืน playing แต่ไม่มีเสียงในช่วงนั้น (หลังรีโหลดแผงกลางเพลง?)', 'ระดับเสียงออก ' + Math.round(db) + ' dB · นำหน้า ' + Math.round(readyAhead(mediaNow(), 10)) + ' วิ · ครั้งที่ ' + silentGuard.times, 20000)
  docNote('เสียงแยกเงียบผิดปกติ — เปิดเสียงต้นฉบับให้ก่อน ไม่ให้เงียบ' + (silentGuard.times >= 3 ? ' (ทั้งเพลงนี้)' : ' (20 วิ แล้วลองใหม่)'))
}), 1000)
// ---------- ✏️ แก้ซับเพลงนี้ ----------
let usrLyr = { vid: null, lines: null, loaded: false }
function usrLoad(vid) {
  if (usrLyr.vid === vid) return
  usrLyr = { vid, lines: null, loaded: false }
  chordImgDb('get', '__usr:' + vid).then((v) => { if (usrLyr.vid === vid) { if (v && Array.isArray(v.lines) && v.lines.length) usrLyr.lines = v.lines; usrLyr.loaded = true; lyrSig = '' } }).catch(() => { if (usrLyr.vid === vid) usrLyr.loaded = true })
}
const LE_LEAD = 0.12 // คนเคาะช้ากว่าเสียงจริงเล็กน้อย
const le = { vid: null, lines: [], orig: [], src: '', hist: [], idx: 0, taps: 0, open: false }
const leFmt = (t) => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0')
function leOpen() {
  const st = vstate
  if (!st || !st.vid) { notice('✏️ เปิดเพลงก่อน แล้วค่อยแก้ซับ', false); return }
  const base = usrLyr.vid === st.vid && usrLyr.lines ? usrLyr.lines : lyrLast.vid === st.vid && lyrLast.L ? lyrLast.L : []
  le.vid = st.vid; le.src = usrLyr.vid === st.vid && usrLyr.lines ? 'user' : lyrSrcNow || '-'
  le.lines = base.map((x) => ({ t: Math.max(0, +x.t || 0), d: +x.d || 3, s: String(x.s || '') }))
  le.orig = le.lines.map((x) => ({ t: x.t, s: x.s }))
  le.hist = []; le.taps = 0
  const now = mediaNow(); le.idx = Math.max(0, le.lines.findIndex((x) => x.t >= now - 0.5)); if (le.idx < 0) le.idx = 0
  closeStats(); closeSheet(); $('setView').hidden = true; $('btnSettings').classList.remove('on')
  $('lyrEditView').hidden = false; le.open = true
  $('leTitle').textContent = String(st.title || '').slice(0, 60)
  if (!le.lines.length) $('leInfo').textContent = 'เพลงนี้ยังไม่มีเนื้อเพลง — กด ➕ เพิ่มบรรทัด หรือรอระบบหาเนื้อก่อน'
  leRender()
}
function leClose() { $('lyrEditView').hidden = true; le.open = false }
function lePush() { le.hist.push(JSON.stringify(le.lines)); if (le.hist.length > 50) le.hist.shift() }
/** หลังเคาะ: เลื่อนบรรทัดถัดไปตามระยะที่แก้ แล้วจัดเข้าจุดเริ่มร้องที่ใกล้สุด (±1.2 วิ) จากจังหวะร้องที่จับไว้ */
function leShiftSnap(from, delta) {
  const P = vox.vid === le.vid && vox.phr ? vox.phr.map((p) => p[0]) : []
  for (let i = from + 1; i < le.lines.length; i++) {
    let t = le.lines[i].t + delta
    if (P.length) { let best = null; for (const p of P) { const d = Math.abs(p - t); if (d <= 1.2 && (best == null || d < Math.abs(best - t))) best = p } if (best != null) t = best }
    le.lines[i].t = Math.max(t, le.lines[i - 1].t + 0.3)
  }
}
function leTap() {
  if (!le.open || !le.lines.length || le.vid !== (vstate && vstate.vid)) return
  lePush()
  const i = Math.min(le.idx, le.lines.length - 1)
  const nt = Math.max(0, mediaNow() - LE_LEAD), delta = nt - le.lines[i].t
  le.lines[i].t = nt
  leShiftSnap(i, delta)
  le.taps++; le.idx = Math.min(le.lines.length - 1, i + 1)
  leRender(); leApplyLive()
}
/** ระหว่างแก้: โชว์บนวิดีโอตามที่แก้ทันที (ยังไม่บันทึก) */
function leApplyLive() { usrLyr = { vid: le.vid, lines: le.lines.map((x, i, a) => ({ t: x.t, d: i + 1 < a.length ? Math.min(8, Math.max(0.4, a[i + 1].t - x.t)) : 4, s: x.s })), loaded: true, draft: true }; lyrSig = '' }
function leRender() {
  const box = $('leList'); if (!box) return
  box.textContent = ''
  le.lines.forEach((x, i) => {
    const r = document.createElement('div'); r.className = 'le-row' + (i === le.idx ? ' sel' : ''); r.dataset.i = i
    r.innerHTML = '<button class="le-t" title="เล่นตรงนี้">▶ ' + leFmt(x.t) + '</button><button class="le-n" data-d="-0.2" title="เร็วขึ้น 0.2 วิ">−</button><button class="le-n" data-d="0.2" title="ช้าลง 0.2 วิ">+</button><input class="le-s"><button class="le-x" title="ลบบรรทัด">✕</button>'
    const inp = r.querySelector('.le-s'); inp.value = x.s
    inp.addEventListener('change', () => { lePush(); x.s = inp.value; leApplyLive() })
    inp.addEventListener('focus', () => { le.idx = i; box.querySelectorAll('.le-row.sel').forEach((e) => e.classList.remove('sel')); r.classList.add('sel') })
    r.querySelector('.le-t').addEventListener('click', () => { le.idx = i; toParent({ type: 'seek', t: Math.max(0, x.t - 1.5), play: true }); leRender() })
    r.querySelectorAll('.le-n').forEach((b) => b.addEventListener('click', () => { lePush(); const d = Number(b.dataset.d); x.t = Math.max(0, x.t + d); leRender(); leApplyLive() }))
    r.querySelector('.le-x').addEventListener('click', () => { lePush(); le.lines.splice(i, 1); if (le.idx >= le.lines.length) le.idx = Math.max(0, le.lines.length - 1); leRender(); leApplyLive() })
    box.appendChild(r)
  })
  const sel = box.querySelector('.le-row.sel'); if (sel) sel.scrollIntoView({ block: 'center' })
  $('leInfo').textContent = le.lines.length ? le.lines.length + ' บรรทัด · เคาะแล้ว ' + le.taps + ' ครั้ง' + (le.hist.length ? ' · ยังไม่บันทึก' : '') : $('leInfo').textContent
}
setInterval(() => { // ไฮไลต์บรรทัดที่กำลังร้องตามเวลาที่แก้
  if (!le.open) return
  const now = mediaNow(), box = $('leList'); if (!box) return
  let k = -1; for (let i = 0; i < le.lines.length && le.lines[i].t <= now; i++) k = i
  box.querySelectorAll('.le-row').forEach((e) => e.classList.toggle('now', Number(e.dataset.i) === k))
}, 400)
async function leSave() {
  if (!le.vid || !le.lines.length) return
  const st = vstate
  const lines = le.lines.slice().sort((a, b) => a.t - b.t).map((x, i, a) => ({ t: Math.round(x.t * 100) / 100, d: i + 1 < a.length ? Math.min(8, Math.max(0.4, a[i + 1].t - x.t)) : 4, s: x.s.trim() })).filter((x) => x.s)
  await chordImgDb('put', '__usr:' + le.vid, { lines, at: Date.now(), taps: le.taps })
  usrLyr = { vid: le.vid, lines, loaded: true }; lyrSig = ''
  if (sync.vid === le.vid && (sync.off || sync.anchors.length)) { sync.off = 0; sync.anchors = []; syncSave() } // เวลาที่แก้เป็นค่าจริงแล้ว ไม่ต้องเลื่อนซ้ำ
  // สรุป: ระบบเดิมคลาดเท่าไร (เทียบบรรทัดที่ข้อความเดิม) · แก้คำกี่บรรทัด · เพิ่ม/ลดกี่บรรทัด
  const diffs = []; let words = 0
  const n = Math.min(le.orig.length, lines.length)
  for (let i = 0; i < n; i++) { if (le.orig[i].s.trim() === lines[i].s) diffs.push(Math.abs(lines[i].t - le.orig[i].t)); else words++ }
  const mean = diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : 0, max = diffs.length ? Math.max(...diffs) : 0
  const ok1 = diffs.filter((d) => d <= 1).length
  const srcName = { sheet: 'เนื้อจากเว็บ', lrc: 'LRC', ai: 'AI ฟังเนื้อ', yt: 'คำบรรยาย YouTube', guess: 'เดาเวลา', user: 'ที่เคยแก้ไว้' }[le.src] || le.src
  const text = '✏️ แก้ซับแล้ว: ' + String((st && st.title) || le.vid).slice(0, 60) + ' · เคาะ ' + le.taps + ' ครั้ง · แก้คำ ' + words + ' บรรทัด' + (lines.length !== le.orig.length ? ' · บรรทัด ' + le.orig.length + '→' + lines.length : '') + ' · ซับเดิม (' + srcName + ') คลาดเฉลี่ย ' + mean.toFixed(1) + ' วิ สูงสุด ' + max.toFixed(1) + ' วิ · ตรงภายใน 1 วิ ' + ok1 + '/' + diffs.length + ' บรรทัด'
  try { await engFetch('http://127.0.0.1:47800/api/notes', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ text, vid: le.vid, song: st && st.title, t: null, ctx: { แหล่งเดิม: srcName, คลาดเฉลี่ย: mean.toFixed(2), สูงสุด: max.toFixed(1), บรรทัด: lines.length } }) }) } catch { /* บันทึกโน้ตไม่ได้ ซับยังบันทึกแล้ว */ }
  if (mean > 0.5) bugReport('lyrics-user-fix', 'mid', 'เจ้าของต้องแก้ซับเอง (ระบบจับเวลาเดิมคลาด)', 'แหล่ง ' + srcName + ' — ใช้ตัวเลขนี้ปรับวิธีจับเวลา (lrcTimed/alignLrc · ocrTimed/alignLines)', 'คลาดเฉลี่ย ' + mean.toFixed(1) + ' วิ สูงสุด ' + max.toFixed(1) + ' · ตรง ≤1 วิ ' + ok1 + '/' + diffs.length, 0)
  le.hist = []; le.orig = lines.map((x) => ({ t: x.t, s: x.s })); le.taps = 0
  badgeGive('edit1')
  notice('💾 บันทึกซับแล้ว + เขียนโน้ตสรุปให้ (ดูได้ที่ 📝) · เปิดเพลงนี้ครั้งหน้าใช้ซับที่แก้ทันที', false)
  leRender()
}
async function leReset() {
  if (!le.vid) return
  await chordImgDb('delete', '__usr:' + le.vid)
  usrLyr = { vid: null, lines: null, loaded: false }; lyrSig = ''
  notice('↺ กลับไปใช้ซับที่ระบบจับให้แล้ว', false)
  setTimeout(() => leOpen(), 600)
}
/** ช่วงที่ยังไม่ได้แยกทั้งเพลง [จาก, ถึง) วินาที */
function gapList(dur) {
  const B = engine.stems.block, n = Math.ceil(Math.max(1, dur - 2)), out = []
  let s = -1
  for (let i = 0; i < n; i++) {
    const has = engine.stems.has(i * B, B) || (disk.key && disk.saved.has(i))
    if (!has && s < 0) s = i
    if (has && s >= 0) { out.push([s, i]); s = -1 }
  }
  if (s >= 0) out.push([s, n])
  return out
}
/** รายการสถานะทุกระบบ เรียงลงมา: ✓ ตรง/ปกติ · ⚠ พอใช้ · ✗ ไม่ตรง/มีปัญหา */
function paintChecks(st, sepPct, lyrPct, hasSheet, syncPct) {
  const box = $('chkBox')
  if (!box) return
  if (!enabled || !st || !(st.dur > 0)) { box.replaceChildren(); return }
  const rows = []
  const add = (lv, name, txt) => rows.push([lv, name, txt])
  if (doc.log.length) add('ok', '🩺 ระบบแก้เองล่าสุด', doc.log.slice(0, 2).map((x) => new Date(x.at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' ' + x.msg).join(' · '))
  add(engine.ready ? 'ok' : engine.sep ? 'warn' : songAllDone(st.dur) ? 'ok' : 'bad', '🧠 ตัวแยก AI', engine.ready ? (engine.inSep > 0 ? 'ทำงานอยู่' : 'พร้อม') : engine.sep ? 'กำลังโหลด' : songAllDone(st.dur) ? 'ไม่ต้องใช้ (แยกครบแล้ว)' : sleeping ? 'พักอยู่ — กด ↻' : 'ยังไม่โหลด')
  const gaps = gapList(st.dur)
  add(sepPct >= 99 ? 'ok' : sepPct >= 30 ? 'warn' : 'bad', '🎛 แยกเสียง', sepPct + '%' + (gaps.length ? ' · ขาด ' + gaps.length + ' ช่วง (' + gaps.slice(0, 3).map((g) => fmtSec(g[0]) + '–' + fmtSec(g[1])).join(', ') + (gaps.length > 3 ? ' …' : '') + ')' : ' · ครบ'))
  const ahead = readyAhead(mediaNow(), 600)
  const toEnd = Math.max(0, st.dur - mediaNow() - 2)
  add(ahead >= Math.min(30, toEnd) ? 'ok' : ahead >= 8 ? 'warn' : 'bad', '⏩ ล่วงหน้า', Math.floor(ahead) + ' วิ' + (ahead < Math.min(30, toEnd) ? ' — อาจขาดช่วง' : ''))
  const un = player ? player.underruns || 0 : 0
  add(un === 0 ? 'ok' : un < 10 ? 'warn' : 'bad', '🔊 เสียงขาด', un + ' ครั้ง' + (reloadAt ? ' (นับตั้งแต่ ↻)' : ''))
  const dr = player && player.driftAvg != null ? Math.round(player.driftAvg * 1000) : null
  add(dr == null ? 'warn' : Math.abs(dr) <= 50 ? 'ok' : Math.abs(dr) <= 150 ? 'warn' : 'bad', '⏱ ตรงกับวิดีโอ', dr == null ? 'ยังไม่เล่น' : (dr > 0 ? '+' : '') + dr + ' ms' + (player.resyncs ? ' · ซิงค์ใหม่ ' + player.resyncs : ''))
  add(!S.lyrics ? 'warn' : lyrPct >= 99 ? 'ok' : lyrPct > 0 ? 'warn' : 'bad', '🎤 เนื้อเพลง', !S.lyrics ? 'ปิดอยู่' : lyrPct + '%' + (aiLyr.busy ? ' · ฟังอยู่' : aiLyr.err ? ' · ' + aiLyr.err.slice(0, 40) : ''))
  if (S.lyrics && lyrInfoNote) add('ok', '🎼 ที่มาเนื้อเพลง/เวลา', lyrInfoNote) // ย้ายมาจากใต้ซับบนวิดีโอ
  add(hasSheet ? 'ok' : ocrBusy ? 'warn' : 'bad', '📜 แผ่นคอร์ด', hasSheet ? (sheetOcrSrc === 'web' ? 'จากเว็บ' : 'จากรูป') + ' ' + sheetOcr.items.length + ' บรรทัด' : ocrBusy ? 'กำลังอ่าน' : S.webAuto ? 'ยังไม่เจอ — กำลังหา' : 'ยังไม่มี (หาอัตโนมัติปิดอยู่)')
  if (hasSheet) add(syncPct >= 70 ? 'ok' : syncPct >= 40 ? 'warn' : 'bad', '🎯 คอร์ดตรงเนื้อ', ocrAlign.lines ? syncPct + '% · ตรงคำ ' + ocrAlign.matched + ' · ตรงจังหวะร้อง ' + (ocrAlign.byVoice || 0) + ' / ' + ocrAlign.lines + ' บรรทัด' : 'รอเนื้อเพลง')
  add(vox.vid === st.vid && vox.doneN ? (vox.doneN >= vox.chunks.length ? 'ok' : 'warn') : 'warn', '🎙 จังหวะร้อง', vox.vid === st.vid && vox.chunks ? Math.round((vox.doneN / vox.chunks.length) * 100) + '% ของเพลง · เจอ ' + (vox.phr ? vox.phr.length : 0) + ' ช่วงร้อง' : 'รอเสียงที่แยกแล้ว')
  if (lastPerf && lastPerf.fps) add(lastPerf.fps >= 50 ? 'ok' : lastPerf.fps >= 30 ? 'warn' : 'bad', '🎞 ความลื่นภาพ', Math.round(lastPerf.fps) + ' FPS')
  if (hasSheet && chShift.sig.includes('|' + st.vid + '|') && chShift.tot) { const n = (['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']); add(chShift.hit >= chShift.tot * 0.5 ? 'ok' : 'warn', '🎸 คอร์ดในแผ่นเทียบเสียงจริง', (chShift.s ? 'แผ่นต่ำกว่าเสียงจริง ' + chShift.s + ' ครึ่งเสียง (เช่น ' + 'C → ' + n[chShift.s] + ') · ' : 'คีย์ตรงกับแผ่น · ') + 'ตรงที่ได้ยิน ' + chShift.hit + '/' + chShift.tot + ' คอร์ด') }
  const acc = measureAccuracy(st)
  // ค่านี้เป็นแค่ผลทดสอบสมมติ (ถ้าไม่มี LRC จะเดาได้แม่นแค่ไหน) เพลงที่เปิดอยู่ใช้เวลาจริงแล้ว → ไม่ขึ้น ✗ แดงให้ดูเหมือนพัง (เจ้าของ 22 พ.ย.: 'บั๊กเต็มเลย')
  if (acc) add(acc.med <= 1 ? 'ok' : 'warn', '📏 ทดสอบการเดา (ไม่ได้ใช้จริง)', 'ถ้าไม่มี LRC: คลาดกลาง ' + acc.med.toFixed(1) + ' วิ · ไม่เกิน 1 วิ ' + acc.within1 + '/' + acc.n + ' บรรทัด (เทียบเวลาคนทำ)')
  if (sync.vid === st.vid && (sync.off || sync.anchors.length)) add('ok', '🕹 แก้เวลาเอง', 'เลื่อนทั้งเพลง ' + (sync.off > 0 ? '+' : '') + sync.off + ' วิ · จุดแก้ ' + sync.anchors.length + ' จุด (จำไว้กับเพลงนี้)')
  if (lrc.vid === st.vid) {
    const A = lrcAl.res
    add(lrc.lines ? 'ok' : lrc.status === 'searching' ? 'warn' : 'warn', '🎼 เนื้อเพลงมีเวลา', lrc.lines ? (lrc.meta ? lrc.meta.artist + ' – ' + lrc.meta.track : 'LRCLIB') + ' · ' + lrc.lines.length + ' บรรทัด' + (A && A.confident ? ' · เลื่อน ' + (A.offset > 0 ? '+' : '') + A.offset + ' วิ (ตรงจุดร้อง ' + A.hit + '/' + A.n + ')' : vox.phr ? ' · ยังเทียบกับเสียงไม่ได้' : ' · รอเสียงที่แยกแล้ว') : lrc.status === 'searching' ? 'กำลังค้น…' : lrc.status === 'error' ? 'ค้นไม่ได้ (อินเทอร์เน็ต?)' : 'ไม่มีใน LRCLIB — ใช้คำบรรยาย/จังหวะร้องแทน')
  }
  if (ram.ok) add(ram.free >= 1024 ? 'ok' : ram.free >= 400 ? 'warn' : 'bad', '💾 RAM ว่าง', ram.free.toLocaleString() + ' MB')
  const ic = { ok: '✓', warn: '⚠', bad: '✗' }
  // เจ้าของ 23 พ.ย.: รายการยาวรกตา → พับเก็บใต้แถบ 🎯 ตรงกับเสียง มีลูกศร ▼ กดดู · บนปุ่มโชว์แค่จำนวน ✓ ⚠ ✗
  { const n = { ok: 0, warn: 0, bad: 0 }; for (const [lv] of rows) n[lv]++; const open = !!S.chkOpen; box.hidden = !open; const tg = $('chkToggle'); if (tg) { tg.textContent = (open ? '▲ ซ่อนรายละเอียด' : '▼ รายละเอียด') + ' · ✓' + n.ok + (n.warn ? ' ⚠' + n.warn : '') + (n.bad ? ' ✗' + n.bad : ''); tg.classList.toggle('has-bad', n.bad > 0) } if (!open) return }
  box.replaceChildren(...rows.map(([lv, name, txt]) => {
    const r = document.createElement('div'); r.className = 'ck ' + lv
    const a = document.createElement('i'); a.textContent = ic[lv]
    const b = document.createElement('span'); b.textContent = name
    const c = document.createElement('b'); c.textContent = txt; c.title = txt
    r.append(a, b, c); return r
  }))
}
/** งานทั้งหมดของเพลงนี้: แยกเสียง % (RAM+ดิสก์ ทั้งเพลง) · ฟังเนื้อเพลง % · แผ่นคอร์ด · ตรงกับเสียง % */
let jobsAt = 0
function paintJobs() {
  const now = performance.now()
  if (now - jobsAt < 900) return // ไม่ต้องถี่ (เบา)
  jobsAt = now
  const st = vstate
  const set = (id, pct, txt, col) => { const b = $('jb' + id); b.style.width = Math.max(0, Math.min(100, pct)) + '%'; if (col) b.style.background = col; $('jt' + id).textContent = txt }
  if (!st || !(st.dur > 0)) { for (const k of ['Sep', 'Lyr', 'Sheet', 'Sync']) set(k, 0, '–'); return }
  const B = engine.stems.block, n = Math.ceil(st.dur)
  let got = 0
  for (let i = 0; i < n; i++) if (engine.stems.has(i * B, B) || (disk.key && disk.saved.has(i))) got++
  const sep = Math.round((got / n) * 100)
  set('Sep', sep, sep + '%', sep >= 99 ? '#22c55e' : '')
  let lyrPct = 0, lyrTxt = '–'
  if (aiLyr.vid === st.vid && aiLyr.rec && aiLyr.rec.cov) { const c = aiLyr.rec.cov.reduce((a, r) => a + Math.max(0, Math.min(st.dur, r[1]) - Math.max(0, r[0])), 0); lyrPct = Math.round((c / st.dur) * 100); lyrTxt = lyrPct + '%' + (aiLyr.busy ? ' ⚙' : '') }
  else if (lyr.vid === st.vid && lyr.mode === 'full') { lyrPct = 100; lyrTxt = 'คำบรรยาย' }
  else if (aiLyr.busy) lyrTxt = '⚙ ' + aiLyr.pct + '%'
  set('Lyr', lyrPct, lyrTxt, lyrPct >= 99 ? '#22c55e' : '')
  const hasSheet = sheetOcr.vid === st.vid && sheetOcr.items.length
  set('Sheet', hasSheet ? 100 : 0, hasSheet ? (sheetOcrSrc === 'web' ? '🌐 เว็บ' : '📷 รูป') : 'ยังไม่มี', hasSheet ? '#22c55e' : '')
  const A = hasSheet ? ocrAlign : null
  const sy = A && A.lines ? Math.min(100, Math.round(((A.matched + (A.byVoice || 0) * 0.5) / A.lines) * 100)) : 0
  set('Sync', sy, A && A.lines ? sy + '%' : '–', sy >= 70 ? '#22c55e' : sy >= 40 ? 'var(--amber)' : 'var(--rose)')
  paintChecks(st, sep, lyrPct, hasSheet, sy)
}
/** หัวหน้าทีม AI: เฝ้า FPS ตอน AI ฟังเนื้อเพลงทำงานระหว่างเล่น · โชว์สถานะทีมในแผง */
function paintTeam() {
  const st = vstate
  if (aiLyr.busy && st && !st.paused && lastPerf && lastPerf !== aiLyr.perfSeen && lastPerf.fps < 40) {
    aiLyr.perfSeen = lastPerf
    aiLyr.lowFps = (aiLyr.lowFps || 0) + 1
    if (aiLyr.lowFps >= 2 && !aiLyr.fpsHold) { aiLyr.fpsHold = true; notice('🐱 พัก AI ฟังเนื้อเพลงไว้ก่อน (ทำให้ภาพกระตุก) — หยุดวิดีโอเมื่อไหร่ จะฟังต่อให้', false) }
  } else if (!aiLyr.busy) aiLyr.lowFps = 0
  const el = $('aiTeam')
  if (!el) return
  if (!enabled || S.light) { el.textContent = ''; return }
  const sep = !engine.sep ? (st && st.dur > 0 && songAllDone(st.dur) ? '💤 ไม่ต้องใช้ (แยกครบทั้งเพลงแล้ว)' : sleeping ? '💤 พักอยู่ — กดเล่นหรือ ↻ แล้วกลับมาแยกต่อ' : '💤 ยังไม่โหลด') : !engine.ready ? '⏳ กำลังโหลด' : engine.inSep > 0 ? (performance.now() < (engine.holdUntil || 0) ? '⏸ พักให้ตัวอื่น' : '⚙ ทำงาน') : '✓ ว่าง'
  const lyrS = !S.lyrics ? 'ปิด' : aiLyr.busy ? '⚙ ฟังอยู่ ' + aiLyr.pct + '%' : aiLyr.fpsHold || (lyrNoRoom() && st && !st.paused) ? '⏸ รอหยุดวิดีโอ (ลื่นก่อน)' : aiLyr.rec && aiLyr.rec.cov && aiLyr.rec.cov.length ? '✓ ฟังแล้วบางส่วน' : '✓ พร้อม'
  const chordS = S.chords || S.lyrics ? (chordBusy ? '⚙ ทำงาน' : '✓') : 'ปิด'
  el.textContent = 'ทีม AI: แยกเสียง ' + sep + ' · ฟังเนื้อเพลง ' + lyrS + ' · คอร์ด ' + chordS + ' · จังหวะ ✓'
}
let prepAfterAd = false
let adSeenAt = -1e9, resumeKickAt = 0, adKickVid = null // กันวิดีโอค้างหยุดหลังโฆษณา (กดเล่นต่อให้ครั้งเดียวต่อเพลง)
let aiLoadSince = 0 // ตัวแยก AI เริ่มโหลดเมื่อไร (ค้างโหลดนาน = เริ่มใหม่ได้)
// ---------- โหลดตัว AI เมื่อจำเป็นเท่านั้น ----------
// วัดจากเครื่องจริง 14 พ.ย.: เพลงที่แยกเสร็จแล้วบนดิสก์ แต่ระบบโหลดโมเดล 6 แทรค (~18 วิ) พร้อมกับเริ่มเล่น
// → เสียงขาด 20 ครั้ง FPS เหลือ 7 ใน 4 วิแรก ทั้งที่เพลงนี้ไม่ต้องใช้ AI เลย
let bootWanted = false
let bootWantedAt = 0
let bootWait = { k: '', at: 0 }
const callerOf = (stk) => String(stk || '').split('\n').slice(2, 5).map((x) => (x.match(/at (\S+)/) || [])[1] || '').filter(Boolean).join(' ← ')
function wantBoot() { if (!bootWanted) bootWait = { k: '', at: 0 }; bootWanted = true; bootWantedAt = performance.now(); /* ขอใหม่ = เช็คดิสก์ใหม่ (เดิมจำผล "ยังไม่ครบ" ของรอบก่อน → sleepTick โหลด AI ทั้งที่เพลงแยกครบ) */ bootWantWhy = callerOf(new Error().stack) }
let bootWantWhy = ''
{ const _boot = engine.boot.bind(engine); engine.boot = (...a) => { engine.bootWhy = callerOf(new Error().stack) + (bootWantWhy ? ' (ขอโดย ' + bootWantWhy + ')' : ''); engine.bootAt = Date.now(); return _boot(...a) } }
/** เพลงที่เล่นอยู่มีเสียงที่แยกแล้วบนดิสก์ (ใช้ได้โดยไม่ต้องโหลด AI) */
const songOnDisk = () => !!(disk.key && vstate && disk.vid === vstate.vid && disk.saved.size > 0)
function bootTick(st) {
  if (!bootWanted || !enabled || S.light) return
  if (engine.sep || engine.pendingBoot) { bootWanted = false; return }
  if (!st || !st.vid || !(st.dur > 0)) return
  if (S.useCache) {
    // รอข้อมูลเพลงที่บันทึกไว้ก่อน (ไม่เกิน 4 วิ) — ถ้าแยกครบทั้งเพลงแล้ว ไม่ต้องโหลด AI
    // ต้องเป็นข้อมูลของ "สายเสียงเดียวกัน" (โฆษณา→เพลง = สายเสียงใหม่ รหัสคลิปเดิม) และนับเวลารอจากตอนเริ่มรอสายนี้จริง
    const ms = engine.ingest.activeMs, k = st.vid + '|' + ms
    const known = disk.vid === st.vid && disk.ms === ms && !disk.busy && !!disk.key
    if (!known) { if (bootWait.k !== k) bootWait = { k, at: performance.now() }; if (performance.now() - bootWait.at < 6000) return
      // ยังไม่รู้จากสายเสียง (เช่น เพิ่งรีโหลดแผง ยังไม่ได้ไบต์เสียง) → ถามที่บันทึกในเครื่องตรงๆ ก่อนโหลด AI (ตัวตรวจละเอียดจับได้ 26 พ.ย.: togglePower โหลด AI ทั้งที่เพลงแยกครบ)
      if (bootWait.meta === undefined) { bootWait.meta = null; const vid = st.vid, dur = st.dur; Promise.all(['fine', 'max', 'balanced', 'light', 'fast'].map((q) => songMeta(songKey(vid, engine.kind, q)).catch(() => null))).then((ms) => { const need = Math.ceil(Math.max(1, dur - 2) * RATE / engine.stems.block); bootWait.meta = ms.some((m) => m && Math.abs(m.duration - dur) <= 1.5 && m.blocks.length >= need) ? 'full' : 'part' }).catch(() => { bootWait.meta = 'part' }) }
      if (bootWait.meta !== 'part') return // ยังถามอยู่ หรือแยกครบแล้ว = ไม่โหลด AI
    }
    if (known && !songAllDone(st.dur) && bootWait.meta === undefined) { // ในหน่วยความจำว่ายังไม่ครบ → ยืนยันกับที่บันทึกในเครื่องก่อน (ครั้งเดียว)
      bootWait.meta = null; const vid = st.vid, dur = st.dur
      Promise.all(['fine', 'max', 'balanced', 'light', 'fast'].map((q) => songMeta(songKey(vid, engine.kind, q)).catch(() => null))).then((ms) => { const need = Math.ceil(Math.max(1, dur - 2) * RATE / engine.stems.block); bootWait.meta = ms.some((m) => m && Math.abs(m.duration - dur) <= 1.5 && m.blocks.length >= need) ? 'full' : 'part' }).catch(() => { bootWait.meta = 'part' })
    }
    if (known && !songAllDone(st.dur) && bootWait.meta !== 'part') return // ยังถาม หรือในเครื่องมีครบ = ไม่โหลด AI
    if (known && songAllDone(st.dur)) return // แยกครบแล้ว = อ่านจากเครื่อง ไม่โหลด AI (โหลดทีกิน RAM ~1.5 GB ภาพค้าง)
  }
  bootWanted = false
  engine.boot(S.backend)
}
let diagUnder = 0
let lastPerf = null
/** ช่วงที่ยังแยกไม่ได้ (รู) ตั้งแต่ตำแหน่งเล่นไปข้างหน้า 3 นาที — ไว้ดูว่า "อ่านล่วงหน้าขาดช่วง" ตรงไหน */
function diskGaps() {
  const st = vstate
  if (!st || !(st.dur > 0)) return null
  const B = engine.stems.block, t = Math.floor(mediaNow()), end = Math.min(Math.ceil(st.dur), t + 180)
  const out = []
  let s = -1
  for (let i = t; i < end; i++) {
    const has = engine.stems.has(i * B, Math.min(B, Math.ceil(st.dur * RATE) - i * B)) || (disk.key && disk.saved.has(i))
    if (!has && s < 0) s = i
    if (has && s >= 0) { out.push([s, i]); s = -1 }
  }
  if (s >= 0) out.push([s, end])
  return out.slice(0, 8)
}
function diagTick() {
  try {
    const st = vstate
    const t = mediaNow()
    const r = (x, n = 1) => (Number.isFinite(x) ? +x.toFixed(n) : x)
    const d = {
      at: Date.now(), ver: chrome.runtime && chrome.runtime.getManifest ? chrome.runtime.getManifest().version : '',
      on: enabled, light: S.light, kind: engine.kind, mode: S.mode, level: S.level, quality: S.quality, play: playState,
      vid: st && st.vid, title: st && st.title ? cleanTitle(st.title).slice(0, 80) : '', dur: st && r(st.dur), t: r(t), paused: st && st.paused, rate: st && st.rate, ad: st && st.ad,
      ready: engine.ready, load: engine.load && engine.load.phase, ahead: r(engine.aheadSec()), readyAhead: engine.ready ? r(readyAhead(t, 600)) : 0,
      speed: r(engine.speed(), 2), stage: engine.stage && Object.fromEntries(Object.entries(engine.stage).map(([k, v]) => [k, Math.round(v)])),
      inSep: engine.inSep, rest: engine.gpuRestMs, under: player ? player.underruns || 0 : 0, resync: player ? player.resyncs || 0 : 0, nudge: player ? player.nudges || 0 : 0,
      prep: prep ? { soft: !!prep.soft, sep: !!prep.sepDone, target: r(prep.target), start: r(prep.startPos), holding: !!prep.holding, waited: r((performance.now() - prep.startedAt) / 1000) } : null,
      disk: { vid: disk.vid, ms: disk.ms, key: disk.key, saved: disk.saved ? disk.saved.size : 0, busy: disk.busy },
      activeMs: engine.ingest.activeMs, ram: ram.ok ? { free: ram.free, total: ram.total, chrome: ram.mb } : null,
      acc: st && accMeas.sig.startsWith(st.vid + '|') ? accMeas.res : null,
      pz: { last: st && st.pz ? st.pz.by + '@' + st.pz.t + '/' + Math.round((Date.now() - st.pz.at) / 1000) + 's' : null, pbu: !!(st && st.pausedByUs), wait: waitPause, inter: !!inter.want, interP: !!inter.pausedByUs, lost: lostPause.n },
      opt: { lyrChords: S.lyrChords, lyrCount: S.lyrCount, lyrView: S.lyrView, chords: S.chords }, kara: lastKara ? { rows: lastKara.rows.length, ch: (lastKara.chords || []).map((c) => c.name + '@' + (+c.pos).toFixed(2)).join(' ') } : null,
      sync: st && sync.vid === st.vid ? { off: sync.off, n: sync.anchors.length } : null,
      tst: st && tst.vid === st.vid ? { lines: tst.lines, kf: tst.kf, ch: tst.ch, chSnap: tst.chSnap, cd: tst.cd, inst: tst.inst, instSnap: tst.instSnap, shift: chShift.s, shHit: chShift.hit + '/' + chShift.tot, sh0: chShift.h0 } : null,
      lrc: lrc.vid === (st && st.vid) ? { status: lrc.status, n: lrc.lines ? lrc.lines.length : 0, track: lrc.meta ? lrc.meta.track : '', off: lrcAl.res ? lrcAl.res.offset : null, hit: lrcAl.res ? lrcAl.res.hit + '/' + lrcAl.res.n : '', conf: !!(lrcAl.res && lrcAl.res.confident) } : null,
      sheet: { open: sheetOpen(), ocr: sheetOcr.items.length, ocrBusy, ocrMsg: ocrNote, matched: st && ocrAlign.sig.includes('|' + st.vid + '|') ? ocrAlign.matched : 0, lines: st && ocrAlign.sig.includes('|' + st.vid + '|') ? ocrAlign.lines : 0, src: sheetOcr.vid === (st && st.vid) ? sheetOcrSrc : '' },
      team: ($('aiTeam') || {}).textContent,
      ai: { status: aiLyr.status, busy: aiLyr.busy, fpsHold: !!aiLyr.fpsHold, pct: aiLyr.pct, err: aiLyr.err, cov: aiLyr.rec && aiLyr.rec.cov, lines: aiLyr.rec && aiLyr.rec.lines ? aiLyr.rec.lines.length : 0 },
      lyr: { trApi: trApi.state, trNet: trNet.state, src: lyrSrcNow, line: String(trApiFor || '').slice(0, 60), trShow: String(lastTr || '').slice(0, 60), mode: lyr.mode, n: lyr.lines.length, trN: lyrTr.vid === (st && st.vid) ? lyrTr.lines.length : 0, tr: lastTr }, notice: lastNotice,
      map: ($('mapDone') || {}).textContent,
      perf: lastPerf ? { fps: lastPerf.fps, drop: lastPerf.drop, gap: lastPerf.gap, vh: lastPerf.vh, panelLag: Math.round(panelLag) } : null,
      gaps: diskGaps(),
      loopErr: loopErr && Date.now() - loopErr.last < 60000 ? loopErr : null, stale: staleN, vrs: st ? st.rs : null, vns: st ? st.ns : null, stuckN: bug.stuckN || 0, np: { mode: np.mode, awake: np.awake, last: (np.log[np.log.length - 1] || {}).t || "", rack: player && player.rack ? player.rack.activeList() : null, dj: player && player.rack ? player.rack.djName : "", lp: player && player.rack ? Math.round(player.rack.lp.frequency.value) : null, hp: player && player.rack ? Math.round(player.rack.hp.frequency.value) : null, gate: player && player.rack ? Math.round(player.rack.gate.gain.value * 100) / 100 : null, vol: S.volume, mode2: S.mode, mute: S.stems.mute.map(Number).join(""), kv: S.karaoke.vocals, fxOn: S.fx.on !== false, preset: S.fx.preset }, deep: { n: deep.checks, found: deep.found, hitch: deep.hitch.length, cpuHi: deep.cpuHi, boot: engine.bootWhy || '' }, fpsHold: fpsHoldN, ctx: ctx ? ctx.state : 'none', muted, adSkips: st ? st.adSkips || 0 : 0, hidden: document.hidden, agc: Math.round(agcDbNow * 10) / 10, solo: hlS.solo, saver: S.autoSaver !== false, press: { lv: press.lv, cpu: ram.cpu, free: ram.free, hold: press.holdN }, vox: vox && vox.chunks ? { pct: Math.round((vox.doneN / vox.chunks.length) * 100), disk: !!vox.fromDisk, p50: Math.round((vox.p50 || 0) * 1000) / 1000, p95: Math.round((vox.p95 || 0) * 1000) / 1000, pres: Math.round((vox.pres || 0) * 100), phr: vox.phr ? vox.phr.length : 0 } : null, lrcAl: lrcAl && lrcAl.res && lrcAl.vid === (st && st.vid) ? { off: lrcAl.res.offset, g: lrcAl.res.guess, why: lrcAl.res.why, noVoc: !!lrcAl.res.noVoc, ok: !!lrcAl.res.confident, hit: lrcAl.res.hit, n: lrcAl.res.n, lrcDur: lrc.meta && lrc.meta.dur, vDur: st && st.dur } : null, sync: (() => { try { return { src: typeof lyrSrcNow === "function" ? lyrSrcNow() : null, sheet: ocrAlign && ocrAlign.lines ? matchInfo(ocrAlign).pct : null, lrc: lrcAl && lrcAl.res && lrcAl.res.n ? Math.round((lrcAl.res.hit / lrcAl.res.n) * 100) : null } } catch { return null } })(), prepQ: S.prepOn || (S.prepQ || []).length ? { on: !!S.prepOn, n: (S.prepQ || []).length, done: (S.prepQ || []).filter((x) => x.st === 'done').length, cur: (prepCur() || {}).vid || null, msg: prepRun.msg, ai: aiLyr.vid === (st && st.vid) ? { busy: !!aiLyr.busy, pct: Math.round(aiLyr.pct || 0), n: aiLyr.rec && aiLyr.rec.lines ? aiLyr.rec.lines.length : 0, err: (aiLyr.err || '').slice(0, 60), why: aiLyr.why || '' } : null } : null, doctor: { n: doc.log.length, last: doc.log[0] ? doc.log[0].msg.slice(0, 60) : '', peers: doc.peers.size, aiOn: doc.aiOn }, bugN: Object.keys(bug.last).length, outDbWhy: !player ? 'no-player' : !player.agcAn ? 'no-agcAn' : !player.agcBuf ? 'no-buf' : (player.ctx && player.ctx.state) || '', outDb: (() => { try { if (!player || !player.agcAn) return null; player.agcAn.getFloatTimeDomainData(player.agcBuf); let e = 0; for (let i = 0; i < player.agcBuf.length; i++) e += player.agcBuf[i] * player.agcBuf[i]; return Math.round(10 * Math.log10(e / player.agcBuf.length + 1e-12)) } catch (er) { return 'ERR ' + String((er && er.message) || er).slice(0, 60) } })(), vol: S.volume, silent: silentGuard.times, nans: player ? player.nans || 0 : 0, voxAll: { n: voxAll.total, done: voxAll.done, had: voxAll.had, i: voxAll.i, fin: voxAll.finished }, startMode: S.startMode, bandHid: bandAuto.hidden, inter: { pop: ttPop.st, ft: interSelfTestInfo, fold: folder.ok ? folder.files.length : -1, ff: !!inter.fromFolder, fidx: S.folderIdx || 0, pf: !!inter.preferFile, raw: !!inter.raw, nm: String(inter.name || '').slice(0, 40), slot: S.interSlot || 1, ttN: (S.ttLinks || []).length, ttOn: S.ttOn !== false, ttIdx: S.ttIdx, node: !!inter.node, tt: ttShown, manual: !!inter.manual, want: !!inter.want, ttp: st ? st.tt : null },
      music: st ? Object.assign({ genre: st.genre || '', ch: st.channel || '' }, musicInfo(st)) : null,
    }
    statLocalAdd(d)
    d.underNew = d.under - diagUnder
    diagUnder = d.under
    toParent({ type: 'diag', d })
    // ส่งเข้าแอพ Stem Studio บนเครื่อง (ถ้าเปิดอยู่) → บันทึกเป็นไฟล์ logs/diag.jsonl
    engFetch('http://127.0.0.1:47800/api/diag', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(d) }).catch(() => {})
    engFetch('http://127.0.0.1:47800/api/cmd' + (document.hidden ? '?h=1' : '')).then((r) => r.json()).then((list) => { for (const c of list || []) runCmd(c) }).catch(() => {}) // แท็บเบื้องหลังไม่รับคำสั่ง (เปิด YouTube หลายแท็บ = คำสั่งไม่ถูกแย่ง)
  } catch (e) {
    const d = { at: Date.now(), vid: vstate && vstate.vid, err: String(e && e.message || e) }
    toParent({ type: 'diag', d })
    engFetch('http://127.0.0.1:47800/api/diag', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(d) }).catch(() => {}) // ล้มก็ต้องรู้ ไม่เงียบหาย
  }
}

// ---------- บันทึก WAV ----------
function saveWav() {
  const play = Math.round(mediaNow() * RATE)
  const list = engine.stems.filled.list
  if (!list.length) return
  let iv = list.find(([a, b]) => a <= play && b > play) || list.reduce((x, y) => (y[1] - y[0] > x[1] - x[0] ? y : x))
  const [a, b] = iv
  const n = b - a
  const planes = engine.stems.read(a, n)
  const g = stemGains()
  const L = new Float32Array(n), R = new Float32Array(n)
  // เส้นเสียงตามโมเดล: 4 เส้น = ร้อง/ดนตรี · 12 เส้น = 6 แทร็ก
  const routes = planes.length === 4 ? [[3, 0], [2, 2]] : [0, 1, 2, 3, 4, 5].map((s) => [s, s * 2])
  for (const [s, p] of routes) {
    if (!g[s]) continue
    const l = planes[p], r = planes[p + 1]
    for (let i = 0; i < n; i++) { L[i] += l[i] * g[s]; R[i] += r[i] * g[s] }
  }
  const blob = wavBlob(L, R, RATE)
  const title = ((vstate && vstate.title) || 'เพลง').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60)
  const tag = S.mode === 'karaoke' ? (S.karaoke.preset === 'none' ? 'ไม่มีเสียงร้อง' : 'คาราโอเกะ') : 'แยกแทรค'
  const el = document.createElement('a')
  el.href = URL.createObjectURL(blob)
  el.download = `${title} (${tag} ${fmt(a / RATE)}-${fmt(b / RATE)}).wav`
  el.click()
  setTimeout(() => URL.revokeObjectURL(el.href), 10000)
}

const fmt = (s) => Math.floor(s / 60) + '.' + String(Math.floor(s % 60)).padStart(2, '0')

function wavBlob(L, R, rate) {
  const n = L.length
  const buf = new ArrayBuffer(44 + n * 4)
  const v = new DataView(buf)
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVE'); w(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true)
  w(36, 'data'); v.setUint32(40, n * 4, true)
  let o = 44
  for (let i = 0; i < n; i++) {
    v.setInt16(o, Math.max(-1, Math.min(1, L[i])) * 32767, true)
    v.setInt16(o + 2, Math.max(-1, Math.min(1, R[i])) * 32767, true)
    o += 4
  }
  return new Blob([buf], { type: 'audio/wav' })
}

// ---------- เริ่ม ----------
;(async () => {
  const saved = await store.load()
  if (saved) S = Object.assign(structuredClone(DEFAULTS), saved, {
    karaoke: Object.assign({}, DEFAULTS.karaoke, saved.karaoke),
    stems: Object.assign(structuredClone(DEFAULTS.stems), saved.stems),
    eq: Object.assign({}, DEFAULTS.eq, saved.eq),
  })
  if (!QUALITY[S.quality]) S.quality = S.quality === 'fast' ? 'balanced' : 'fine' // ค่าจากรุ่นแรก
  if (!saved || !saved.ramSaver) { S.videoQ = 'large'; S.ramSaver = 1 } // รุ่นลด RAM: ตั้งภาพ ≤480p ให้ครั้งเดียว (เปลี่ยนกลับได้)
  // รุ่นแรกลื่นกว่า → ปิดของที่เพิ่มทีหลังให้ครั้งเดียว (เปิดเองได้ใน ⚙)
  if (!saved || !saved.lowSpec2) { S.useCache = false; S.chords = false; S.prepWait = false; S.lowSpec2 = 1 }
  // ตั้งค่าเครื่องเบาให้ครั้งเดียว (ผู้ใช้เปลี่ยนกลับเองได้ใน ⚙ ตั้งค่าเพิ่มเติม)
  if (!saved || !saved.lowSpec) { S.quality = 'light'; S.karaokeModel = 'small'; S.videoQ = 'large'; S.keepAll = false; S.lowSpec = 1 }
  // โหมดผสม: AI ละเอียด + โหมดเบาคั่นตอนไม่ทัน (ตั้งให้ครั้งเดียว · ต้องอยู่หลังค่าเครื่องเบา)
  if (!saved || !saved.noAutoPause) { S.whenLate = 'light'; S.prepWait = false; S.interPause = false; S.noAutoPause = 1 } // เจ้าของสั่ง 13 พ.ย.: ห้ามหยุดวิดีโอเอง
  if (!saved || !saved.sync0) { S.sync = 0; S.sync0 = 1 } // เจ้าของสั่ง 13 พ.ย.: ชดเชยการซิงค์กลับเป็น 0 ms (เคยตั้งไว้ +300)
  if (!saved || !saved.gpuFullV) { S.gpuFull = true; S.gpuFullV = 1 }
  if (!saved || !saved.fullSongV) { S.fullSong = true; S.fullSongV = 1 }
  if (!saved || !saved.ttV) { S.ttLinks = [...new Set([...(S.ttLinks || []), '7698758074051333396'])]; S.ttOn = true; S.ttV = 1 } // คลิปที่เจ้าของส่งมา 20 พ.ย.
  { const m0 = (S.ttMeta || {})['7698758074051333396']; if (!m0 || !m0.title || m0.title === 'เพลงคั่น TikTok') S.ttMeta = Object.assign({}, S.ttMeta || {}, { '7698758074051333396': { title: 'DJ Remix เพลงไทย 🎧', author: '@gawngure' } }) } // ชื่อคลิปที่เจ้าของส่งมา
  if (!saved || !saved.ramGuard) { S.ramMax = 900; S.videoQ = 'medium'; S.ramGuard = 1 }
  if (!saved || !saved.v2) { S.level = S.light ? 'light' : 'auto'; S.v2 = 1 }
  if (S.autoLight) { S.light = false; S.autoLight = false } // ครั้งก่อนระบบพัก AI เพราะเครื่องหน่วง → รอบนี้ลองใหม่
  if (!saved || !saved.diskCache) { S.useCache = true; S.diskCache = 1 }
  if (!saved || !saved.halfWait) { S.prepWait = true; S.halfWait = 1 } // เจ้าของสั่ง 13 พ.ย.: รอแยกครึ่งเพลงก่อนเล่น // ระบบบันทึกลงดิสก์ทีละช่วง (เปิดให้ครั้งเดียว)
  if (!saved || !saved.gpuOnly) { S.backend = 'auto'; S.gpuOnly = 1 }
  if (!saved || !saved.maxFixV) S.maxFixV = 1
  if (saved && !saved.maxFixV && S.quality === 'max') { S.quality = 'fine'; setTimeout(() => notice('ปรับความละเอียด AI จาก "สูงสุด" กลับเป็น "ละเอียด" — สูงสุดรัน 2 รอบ ช้าลงเท่าตัวบนการ์ดจอนี้ (เลือกกลับได้ในตั้งค่า → 🧠 AI)', false), 3000) }
  if (!saved || !saved.webAutoV) { S.webAuto = true; S.webAutoV = 1 } // เจ้าของสั่ง: เปิดระบบแล้วหาคอร์ดให้เลย
  if (!saved || !saved.startModeV) { S.startMode = 'smooth'; S.startModeV = 2 } // เจ้าของ 15 พ.ย.: ไม่เอาเสียงค้าง/แลค → ลื่นสุดเป็นค่าเริ่มต้น (เริ่มเร็วเลือกเองได้)
  if (!saved || !saved.hybrid) { S.whenLate = 'light'; S.quality = 'fine'; S.hybrid = 1 }
  if (!saved || !saved.builtinOffV) { S.interBuiltin = false; S.builtinOffV = 1 } // เจ้าของ 21 พ.ย.: 'แก้เสียงแปลกๆ' = ดนตรีในตัวที่ระบบแต่งเอง (ดังตอนโฆษณา/ตอนหน้าต่างเพลงคั่นโหลด) → ปิดเป็นค่าเริ่มต้น เงียบแทน · เปิดเองได้ใน 🎵 เพลงคั่น
  if (!saved || !saved.djV) { const DJ = [/* ⚠ ตัดออก: ลิงก์ YouTube DJ Remix 10 รายการที่เจ้าของเลือกเอง — ใส่ลิงก์ของคุณเองรูปแบบ {id:'yt:<vid>', title, author} */]; S.ttLinks = [...new Set([...(S.ttLinks || []), ...DJ.map((x) => x.id)])]; S.ttMeta = Object.assign({}, S.ttMeta || {}, Object.fromEntries(DJ.map((x) => [x.id, { title: x.title, author: x.author }]))); S.notes = [...(Array.isArray(S.notes) ? S.notes : []), ...DJ.filter((x) => !(S.notes || []).some((n) => n.id === x.id)).map((x) => ({ id: x.id, url: 'https://youtu.be/' + x.id.slice(3), title: x.title, note: '#DJRemix เพลงคั่น', tags: ['DJRemix'], added: Date.now(), plays: 0 }))]; S.djV = 1 } // เจ้าของ 21 พ.ย.: เพลงคั่นสไตล์ DJ Remix ไทย
  if (!saved || !saved.dockV) { S.cw = Object.assign({}, S.cw || {}, { layout: 'dock' }); S.winLock = true; S.dockV = 1 } // เจ้าของ 21 พ.ย.: เรียงหน้าต่างข้างแผง + ล็อกตำแหน่ง
  if (!saved || !saved.noMuteV3) { S.startMode = 'fast'; S.noMuteV3 = 1; S.noMuteV2 = 1; S.noMuteV = 1 } // 22 พ.ย. 19:48 ถูกสลับเป็น 🧊 ระหว่างทดสอบ → กลับ ⚡ ตามที่เจ้าของสั่ง
  if (!saved || !saved.noMuteV2) { S.startMode = 'fast'; S.noMuteV = 1; S.noMuteV2 = 1 } // เจ้าของ 22 พ.ย. ย้ำ "เลิกปิดเสียงฉัน" (ชุดคุณภาพสูงเคยพาไป 🧊 รอเงียบ 100+ วิ)
  if (!saved || !saved.noMuteV) { S.startMode = 'fast'; S.noMuteV = 1 } // เจ้าของ 21 พ.ย.: "เลิกปิดเสียงเพลงฉัน" → ⚡ เล่นเลยมีเสียงตลอด (🧊 แบบรอเลือกเองได้)
  buildStems()
  buildEq()
  bind()
  refresh()
  paint()
  // จังหวะหลัก (ตัวคุมเล่น/เตรียมเพลง + ตัวเลขตรวจอาการ) มาจากเธรดแยก: หน้าต่างถูกบัง/ย่อ/สลับแท็บตอนรอ
  // (วิดีโอหยุด ไม่มีเสียง) เบราว์เซอร์ลดตัวจับเวลาของแผงเหลือ 1 ครั้ง/นาที → เคยทำให้การเตรียมเพลงหยุดเงียบ
  {
    let n = 0, fallback = false
    const useTimers = () => { if (fallback) return; fallback = true; setInterval(() => safeRun('ตัวคุมเล่น/เตรียมเพลง', loop), 50); setInterval(() => safeRun('ตัวเลขตรวจอาการ', diagTick), 2000) }
    try {
      const tk = new Worker(new URL('./worker/tick.worker.js', import.meta.url))
      let lastLoop = 0, lastDiag = 0
      tk.onmessage = () => {
        const now = performance.now()
        if (now - lastLoop < 35) return // จังหวะค้างสะสม (หลังเครื่องค้าง) → ข้าม ไม่วิ่งชดเชยเป็นชุด
        lastLoop = now
        safeRun('ตัวคุมเล่น/เตรียมเพลง', loop) // พังก็ไม่ข้ามตัวส่งตรวจอาการ (เคยเงียบไป 11 นาที)
        if (now - lastDiag >= 1950) { lastDiag = now; safeRun('ตัวเลขตรวจอาการ', diagTick) }
      }
      tk.onerror = () => { tk.terminate(); useTimers() }
      tk.postMessage({ ms: 50 })
    } catch { useTimers() }
  }
  let paintN = 0
  setInterval(() => { const covered = document.hidden || !$('setView').hidden || !$('lyrEditView').hidden || !$('sheetView').hidden; const tight = panelLag > 150 || (lastPerf && lastPerf.fps > 0 && lastPerf.fps < 40) || press.lv >= 1; paintN++; if ((!covered && (!tight || paintN % 2 === 0)) || paintN % 7 === 0) profRun('หน้าตาแผง', paint); profRun('แผ่นคอร์ด', sheetTick) }, 300) // หน้าแรกถูกบัง/แท็บซ่อน = วาดทุก ~2 วิ แทน 0.3 วิ (สมุดบั๊ก: หน้าตาแผง 359 ms → แผงหน่วง) // หน้าตาแผง: ช้าลงตอนถูกบังก็ไม่เป็นไร (ไม่มีใครเห็น)
  // ตัวเลขตรวจอาการ → หน้า YouTube (ช่องซ่อน) ไว้ตรวจหาสาเหตุบนเครื่องจริง (ส่งทุก 2 วิ จากจังหวะหลักด้านบน)
  setInterval(() => profRun('คลื่นเพลง', vizTick), 50) // คลื่นเพลงวงกลม (ทำงานเฉพาะตอนเปิดน้องแมวเนื้อเพลง)
  setInterval(() => profRun('ปรับดังอัตโนมัติ', () => { if (player) { player.limiter.threshold.value = Number(S.limCeil != null ? S.limCeil : -1.5) } if (player) agcDbNow = player.agcTick(S.agc !== false && playState === 'playing', S.agcTarget || -16) }), 200) // 🔊 ดังเท่ากันทุกเพลง
  setInterval(() => profRun('วงดนตรีคนก้าน', bandTick), 50)
  setInterval(() => profRun('ไฮไลต์อัตโนมัติ', highlightTick), 150) // ✨ โซโล่กีตาร์/กลอง/เปียโน ดันให้เด่น // 🎸 วงดนตรีเส้นแสง (เฉพาะตอนเปิดใช้ + กำลังเล่น)
  toParent({ type: 'hello' })
  setInterval(() => toParent({ type: 'alive', muted: !!muted }), 1000) // สัญญาณชีพ + ย้ำสถานะปิดเสียงวิดีโอทุกวิ (หน้า YouTube กับแผงเห็นตรงกันเสมอ → ไม่มีเสียงซ้อน/ไม่เงียบค้าง) // 🔊 สัญญาณชีพ: หน้า YouTube คืนเสียงเองถ้าแผงเงียบไปเกิน 3 วิ
  window.addEventListener('pagehide', () => { try { toParent({ type: 'mute', on: false }); if (waitPause) toParent({ type: 'resume' }) } catch { /* ไม่เป็นไร */ } }) // แผงกำลังปิด/รีโหลด → คืนเสียงทันที ไม่เงียบ
  // เคยเปิดอยู่ก่อนรีโหลด → เปิดกลับเองเมื่อคลิปพร้อม (ไม่เกิน 20 วิ)
  if (S.wasOn) { const t0 = Date.now(); const iv = setInterval(() => { if (enabled) { clearInterval(iv); return } if (vstate && vstate.has && vstate.vid) { clearInterval(iv); togglePower() } else if (Date.now() - t0 > 20000) clearInterval(iv) }, 700) }
  toParent({ type: 'ping' })
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist() } catch { /* ไม่เป็นไร */ } // คลังเพลงบนดิสก์: ไม่ให้เบราว์เซอร์ลบเองตอนพื้นที่น้อย
  // อุ่นโมเดลรอไว้ตั้งแต่เปิดแผง (ส่วนที่ช้าที่สุดคือคอมไพล์บนการ์ดจอ ~5–10 วิ) → กดเปิดแยกเสียงแล้วพร้อมทันที
  // (รอ 6 วิ: ถ้าเปิดแยกเสียงไปแล้ว ให้ตัวตัดสินใจโหลดตามจริงจัดการแทน — เพลงที่แยกไว้แล้วไม่ต้องโหลด AI)
  if (!S.light) {
    setTimeout(() => { if (!enabled && !S.light && !engine.sep) engine.boot(S.backend) }, 6000)
    releaseTimer = setTimeout(() => { if (!enabled) { engine.shutdown(); paint() } }, 180000)
  }
  // ไฟล์บนดิสก์เป็นรุ่นใหม่กว่าที่ Chrome โหลดไว้ (เช่น 2.0.0 แต่ Chrome ยังเป็น 1.1.0) → อัปเดตส่วนเสริมเอง ไม่ต้องกด ⟳
  try {
    const loaded = chrome.runtime.getManifest().version
    fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' }).then((r) => r.json()).then((m) => {
      if (m.version && m.version !== loaded) { notice('กำลังอัปเดตส่วนเสริมเป็นรุ่น ' + m.version + ' — หน้า YouTube จะรีโหลดเองหนึ่งครั้ง', false); autoReloadPage() }
    }).catch(() => {})
  } catch { /* หน้าจำลอง */ }
  // เปิดแผงแล้ว 3 วิ สคริปต์ในหน้ายังไม่บอกรุ่น = ตัวเก่าค้าง (ยังไม่ได้กด ⟳ ส่วนเสริม) → รีโหลดให้เอง
  setTimeout(() => { if (!pageVer) { notice('กำลังอัปเดตส่วนเสริมเป็นตัวใหม่ — หน้า YouTube จะรีโหลดเองหนึ่งครั้ง', false); autoReloadPage() } }, 3000)
  refreshCacheInfo()
  setInterval(() => profRun('หาคอร์ด', chordTick), 400) /* 27 พ.ย. ทีมวัด: หาคอร์ด 5.7 วิ/ชม. */ // เดิม 120 ms (สมุดบั๊ก: หาคอร์ด 578 ms ต่อรอบรายงาน = แผงหน่วง) // ส่งงานหาคอร์ดทีละช่อง (งานหนักอยู่ในเธรดคอร์ด)
  window.__stem = { engine, get player() { return player }, get state() { return vstate }, get playState() { return playState } } // ไว้ตรวจตอนทดสอบ
})()

// ---------- ตัววัดความลื่น (แถบบน) ----------
// แผงหน่วง = ตัวจับเวลาของแผงมาช้ากว่ากำหนดเท่าไร (เธรดหลักของแผงติดงาน/เครื่องหน่วง)
let panelLag = 0, visBackAt = 0
{
  let expect = performance.now() + 250
  // กลับมาที่แท็บ: ช่วงที่ซ่อนเบราว์เซอร์ชะลอตัวจับเวลาเอง ไม่ใช่แผงค้าง → ล้างค่าแล้วไม่นับ 4 วิ (ตัวตรวจจับ "แผงค้าง 19 วิ" ผิดตอนสลับกลับมา 26 พ.ย.)
  document.addEventListener("visibilitychange", () => { expect = performance.now() + 250; panelLag = 0; visBackAt = performance.now() })
  setInterval(() => {
    const now = performance.now()
    const late = Math.max(0, now - expect)
    panelLag = Math.max(late, panelLag * 0.8) // จำค่าสูงไว้สักพัก ไม่ให้กระพริบหาย
    expect = now + 250
  }, 250)
}
const lvl = (v, warn, err, higherIsBetter) => v == null ? '' : higherIsBetter ? (v >= warn ? 'ok' : v >= err ? 'warn' : 'err') : (v <= warn ? 'ok' : v <= err ? 'warn' : 'err')
function paintPerf(d) {
  const fpsL = lvl(d.fps, 50, 30, true)
  const dropL = lvl(d.drop, 2, 10, false)
  const lagL = lvl(panelLag, 40, 150, false)
  const set = (id, text, cls, title) => { const el = $(id); el.textContent = text; el.className = cls; if (title) el.title = title }
  set('pfFps', 'FPS ' + d.fps, fpsL, 'หน้า YouTube วาดได้ ' + d.fps + ' เฟรม/วิ · กระตุกนานสุด ' + d.gap + ' ms')
  set('pfDrop', d.drop == null ? 'ตก –' : 'ตก ' + d.drop.toFixed(0) + '%', dropL, d.vh ? 'วิดีโอ ' + d.vh + 'p' : '')
  set('pfLag', 'หน่วง ' + Math.round(panelLag), lagL, 'ตัวจับเวลาของแผงมาช้า ' + Math.round(panelLag) + ' ms')
  tuneTick(fpsL, dropL, lagL)
  const order = { '': 0, ok: 1, warn: 2, err: 3 }
  const worst = [fpsL, dropL, lagL].reduce((a, b) => (order[b] > order[a] ? b : a), '')
  const m = $('pfMini')
  m.textContent = (worst === 'err' ? 'แลค ' : worst === 'warn' ? 'หน่วง ' : 'ลื่น ') + d.fps + 'fps' + (matchNow != null ? ' · ตรง ' + matchNow + '%' : '') + (ram.ok && ram.total ? ' · ว่าง ' + (ram.free / 1024).toFixed(1) + 'G' : '')
  m.className = 'perf-mini ' + worst
}

/** หน้า YouTube ยังใช้สคริปต์ตัวเก่า → รีโหลดส่วนเสริมให้เอง (ไม่เกินครั้งละ 1 นาที กันรีโหลดวน) */
function autoReloadPage() {
  let last = 0
  try { last = Number(localStorage.getItem('stem-auto-reload') || 0) } catch { /* ไม่เป็นไร */ }
  if (Date.now() - last < 600000) return // รีโหลดตัวเองไม่เกิน 10 นาทีครั้ง (กันหน้า YouTube รีโหลดบ่อยจนจอกะพริบ)
  try { localStorage.setItem('stem-auto-reload', String(Date.now())) } catch { /* ไม่เป็นไร */ }
  // รีโหลดทั้งส่วนเสริม (เท่ากับกด ⟳ ให้เอง) → ตัวเบื้องหลังตัวใหม่รีโหลดแท็บ YouTube ต่อเอง
  // แผงอ่านไฟล์ใหม่จากดิสก์ทุกครั้งที่เปิด แต่สคริปต์ในหน้า/ตัวเบื้องหลังจะเป็นตัวใหม่ก็ต่อเมื่อรีโหลดส่วนเสริม
  try { chrome.runtime.reload() } catch { /* หน้าจำลอง */ }
}

// ---------- เสียงตรงกับเพลงต้นฉบับกี่ % (1–100) — ป้าย "ตรง" บนแถบบน ----------
// ทุกวินาทีที่วิดีโอเล่น ให้คะแนน 0–1: ได้เสียงจาก AI = ความละเอียด (ละเอียด 1 · สมดุล 0.95 · เบา 0.88) × ซิงค์ตรงเวลา
// (คลาด 0 ms = 100% · คลาด 150 ms ขึ้นไป = 0%) · แบบเบา/ช่วงคั่น = 0.6 (ตัดเฉพาะเสียงกลาง ดนตรีกลางหายบ้าง) · เสียงต้นฉบับ = 0
// แสดงค่าเฉลี่ย 30 วินาทีล่าสุด
const matchHist = []
let matchNow = null
const syncPct = () => {
  const ms = player && player.driftAvg != null ? Math.abs(player.driftAvg) * 1000 : 0
  return { pct: Math.max(0, Math.min(100, 100 - ms / 1.5)), ms: Math.round(ms) }
}
setInterval(() => {
  const st = vstate
  if (!enabled) { matchHist.length = 0; matchNow = null; paintMatch(); return }
  if (!st || st.paused || st.ended || st.ad || st.seeking) return paintMatch() // ไม่นับช่วงหยุด/โฆษณา
  const q = { fine: 1, balanced: 0.95, light: 0.88 }[S.quality] || 0.95
  let v = null, src = ''
  if (playState === 'playing') { v = q * syncPct().pct / 100; src = 'ai' }
  else if (playState === 'light' || playState === 'lightfill' || playState === 'nogpu') { v = 0.6; src = 'light' }
  else if (playState === 'original' || playState === 'rate') { v = 0; src = 'orig' }
  if (v == null) return paintMatch()
  matchHist.push({ v, src })
  if (matchHist.length > 30) matchHist.shift()
  paintMatch()
}, 1000)
function paintMatch() {
  const el = $('pfMatch')
  if (!matchHist.length) { matchNow = null; el.textContent = 'ตรง –'; el.className = ''; return }
  const avg = matchHist.reduce((a, x) => a + x.v, 0) / matchHist.length
  matchNow = Math.max(1, Math.min(100, Math.round(avg * 100)))
  el.textContent = 'ตรง ' + matchNow + '%'
  el.className = matchNow >= 85 ? 'ok' : matchNow >= 65 ? 'warn' : 'err'
  const ai = matchHist.filter((x) => x.src === 'ai').length / matchHist.length
  const sp = syncPct()
  el.title = 'เสียงตรงกับเพลงต้นฉบับ ' + matchNow + '% (30 วิล่าสุด)\n' +
    '· ได้เสียงจาก AI ' + Math.round(ai * 100) + '% ของเวลา (ที่เหลือเป็นแบบเบา/ต้นฉบับ)\n' +
    '· ซิงค์ตรงเวลา ' + Math.round(sp.pct) + '% (คลาด ' + sp.ms + ' ms)\n' +
    '· ความละเอียด AI: ' + ({ fine: 'ละเอียด', balanced: 'สมดุล', light: 'เบา' }[S.quality] || '-')
}

// ---------- แถบทั้งเพลง: นาทีไหนแยกแล้ว / YouTube โหลดถึงไหน / ตอนนี้อยู่ตรงไหน ----------
function paintSongMap(st) {
  const cv = $('songMap')
  if (!cv) return
  const g = cv.getContext('2d')
  const W = cv.width, H = cv.height
  g.clearRect(0, 0, W, H)
  const dur = st && st.dur > 0 && Number.isFinite(st.dur) ? st.dur : 0
  if (!enabled || !dur || S.light) { $('mapDone').textContent = 'ทั้งเพลง –'; $('mapLoad').textContent = ''; return }
  const css = getComputedStyle(document.body)
  const acc = css.getPropertyValue('--teal').trim() || '#2dd4bf'
  const B = engine.stems.block
  const t = mediaNow()
  const loaded = Math.min(dur, Math.max(st.buf || 0, t + Math.max(0, engine.ingest.reachSec(t) - t)))
  let doneSec = 0
  for (let x = 0; x < W; x++) {
    const sec = (x + 0.5) / W * dur
    const f = Math.floor(sec * RATE)
    const idx = Math.floor(f / B)
    const done = engine.stems.has(idx * B, Math.min(B, Math.ceil(dur * RATE) - idx * B)) || (disk.key && disk.saved.has(idx))
    if (done) { g.fillStyle = acc; g.globalAlpha = 1; doneSec += dur / W }
    else if (sec <= loaded) { g.fillStyle = acc; g.globalAlpha = 0.28 }
    else { g.globalAlpha = 0; }
    if (g.globalAlpha) g.fillRect(x, 0, 1, H)
  }
  g.globalAlpha = 1
  g.fillStyle = '#ffffff'
  g.fillRect(Math.round(t / dur * W) - 1, 0, 2, H)
  const fmt = (x) => Math.floor(x / 60) + ':' + String(Math.floor(x % 60)).padStart(2, '0')
  $('mapDone').textContent = 'แยกแล้ว ' + Math.round(Math.min(100, doneSec / dur * 100)) + '% ของเพลง (' + fmt(Math.min(dur, doneSec)) + ' / ' + fmt(dur) + ')'
  $('mapLoad').textContent = 'YouTube โหลดถึง ' + fmt(loaded)
  dlPaint(st, dur, loaded, Math.min(dur, doneSec), fmt)
}
/** 📥 ช่องแบบหน้าดาวน์โหลด: ความเร็ววัดจากที่เพิ่มขึ้นใน ~6 วิล่าสุด (วินาทีเพลงต่อวินาทีจริง = กี่เท่า) */
let dlHist = []
function dlPaint(st, dur, loaded, done, fmt) {
  const now = performance.now(), rx = engine.ingest.rxBytes || 0
  if (dlHist.length && dlHist[dlHist.length - 1].vid !== st.vid) dlHist = []
  dlHist.push({ at: now, vid: st.vid, loaded, done, rx })
  while (dlHist.length > 2 && now - dlHist[0].at > 6000) dlHist.shift()
  const h0 = dlHist[0], dt = (now - h0.at) / 1000
  const netX = dt > 1.5 ? Math.max(0, (loaded - h0.loaded) / dt) : 0
  const kbs = dt > 1.5 ? Math.max(0, (rx - h0.rx) / dt / 1024) : 0
  const sepX = dt > 1.5 ? Math.max(0, (done - h0.done) / dt) : 0
  const netDone = loaded >= dur - 1, sepDone = done >= dur - 1
  $('dlNetBar').style.width = Math.min(100, loaded / dur * 100) + '%'
  $('dlSepBar').style.width = Math.min(100, done / dur * 100) + '%'
  $('dlNet').textContent = fmt(loaded) + ' / ' + fmt(dur) + (netDone ? ' ✓' : netX > 0.05 ? ' · ' + netX.toFixed(1) + '× · ' + (kbs >= 1024 ? (kbs / 1024).toFixed(1) + ' MB/s' : Math.round(kbs) + ' KB/s') : ' · รอ YouTube')
  const sx = sepX > 0.05 ? sepX : engine.ready && engine.inSep ? engine.speed() : 0
  $('dlSep').textContent = fmt(done) + ' / ' + fmt(dur) + (sepDone ? ' ✓' : sx > 0.05 ? ' · ' + sx.toFixed(2) + '×' : engine.ready ? ' · พัก' : ' · โหลด AI')
  let eta = ''
  if (prep && !prep.soft && prep.target > 0) {
    const from = prep.startPos || 0, ready = readyAhead(from, prep.target), left = Math.max(0, prep.target - ready)
    const rate = Math.max(0.2, sx || engine.speed() || 1.2)
    eta = '⏱ เริ่มเล่นได้ในอีก ~' + Math.ceil(left / rate) + ' วิ (ต้องแยก ' + fmt(prep.target) + ' แรก · ได้แล้ว ' + fmt(ready) + ')'
  } else if (!sepDone && sx > 0.05) eta = 'แยกครบทั้งเพลงในอีก ~' + Math.ceil((dur - done) / sx) + ' วิ (ทำต่อระหว่างเล่น)'
  else if (sepDone) eta = '✓ แยกครบทั้งเพลงแล้ว เปิดซ้ำไม่ต้องรอ'
  $('dlEta').textContent = eta
}



// =====================================================================
// ⌨️ V5 จอควบคุมด้วย Numpad — แชทคำสั่ง (เฟส 1–2)
// ปุ่มตัวเลขด้านขวามาจากหน้า YouTube (content.js ส่ง npkey) หรือพิมพ์ในช่องแชท
// =====================================================================
const NP_MODES = [
  null,
  { name: 'เล่นเพลง', color: '#38bdf8', icon: '🔵' },
  { name: 'มิกซ์แทรค', color: '#fb923c', icon: '🟠' },
  { name: 'เอฟเฟกต์', color: '#a855f7', icon: '🟣' },
  { name: 'ดีเจง่าย', color: '#f43f5e', icon: '🔴' },
  { name: 'ปรับเสียง', color: '#22c55e', icon: '🟢' },
]
const NP_KEYS = { 3: ['Reverb ก้องห้อง', 'Echo เสียงสะท้อน', 'Delay สั้น', 'Chorus หนาขึ้น', 'Flanger หมุนวน', 'Phaser กวาดเสียง', 'Distortion แตกพร่า', 'Filter ใต้น้ำ', 'Bit Crusher เกมเก่า', 'ปิดเอฟเฟกต์ทั้งหมด'], 4: ['Echo Out (4 วิ)', 'Filter ลง (8 วิ)', 'Filter ขึ้น (8 วิ)', 'Drop (4 วิ)', 'Build-up (8 วิ)', 'Stutter (2 วิ)', 'ร้องเดี่ยว (8 วิ)', 'ดนตรีล้วน (8 วิ)', 'Loop Roll (2 วิ)', 'ยกเลิกท่าดีเจ'], 5: ['นุ่มนวล', 'สว่างสดใส', 'อบอุ่น', 'เบสแน่น', 'ห้องอัดสตูดิโอ', 'คอนเสิร์ตสด', 'เสียงร้องเด่น', 'ดนตรีบรรเลง', 'คาราโอเกะ', 'A/B เทียบก่อน-หลัง'], 1: ['ย้อน 10 วิ', 'เพิ่มเสียง', 'ลดเสียง', 'เพลงก่อน', 'เล่น/หยุด', 'เพลงถัดไป', 'เต็มจอ', 'ซับ', 'ข้าม 10 วิ', 'เล่นซ้ำ'], 2: ['ลดเสียงร้อง', 'ปิด/เปิดเสียงร้อง', 'เพิ่มเสียงร้อง', 'ลดกีตาร์', 'โซโลกีตาร์', 'เพิ่มกีตาร์', 'ลดกลอง', 'ดันกลอง', 'เพิ่มเบส', 'คืนค่าทุกแทรค'] }
// ลำดับปุ่ม 7 8 9 4 5 6 1 2 3 0 → ตำแหน่งในตาราง
const NP_POS = { 7: 0, 8: 1, 9: 2, 4: 3, 5: 4, 6: 5, 1: 6, 2: 7, 3: 8, 0: 9 }
const np = { on: false, mode: Number(S.npMode) || 1, awake: false, lastAt: 0, buf: '', bufAt: 0, timer: 0, hold: null, minus: [], volBefore: null, log: [] }
const NP_IDLE = 20000, NP_RUN = 700
function npColor() { return NP_MODES[np.mode].color }
function npPaint() {
  const box = $('npChat'); if (!box) return
  box.style.setProperty('--npc', npColor())
  box.classList.toggle('awake', np.awake)
  $('npMode').textContent = NP_MODES[np.mode].icon + ' ' + np.mode + ' · ' + NP_MODES[np.mode].name
  $('npLog').innerHTML = np.log.slice(-5).map((l) => '<div class="' + l.c + '">' + npEsc(l.t) + '</div>').join('')
  $('npLog').scrollTop = 1e6
}
function npEsc(t) { return String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])) }
// 📜 รายการคำสั่งเด้งลงมาให้เลือก (แบบช่องคำสั่งแอพเขียนแบบ) — พิมพ์/กดตัวเลขแล้วโชว์คำสั่งที่ขึ้นต้นตรงกัน
function npCatalog() {
  const L = [['00.', '✨ เริ่ม · โหมด 1'], ['---', 'โหมดถัดไป'], ['+', 'เสียงหลัก +5'], ['-', 'เสียงหลัก −5'], ['.', 'ปิดเสียงฉุกเฉิน / เปิดกลับ']]
  for (let m = 1; m <= 5; m++) L.push(['/0' + m, NP_MODES[m].icon + ' โหมด ' + m + ' · ' + NP_MODES[m].name])
  STEM_UI.forEach((u, i) => L.push(['-' + (i + 1), 'ปิด/เปิด ' + u.name]))
  if (NP_KEYS[np.mode]) [7, 8, 9, 4, 5, 6, 1, 2, 3, 0].forEach((n) => L.push([String(n), NP_KEYS[np.mode][NP_POS[n]] + ' (โหมด ' + np.mode + ')']))
  if (typeof NP_STARS !== 'undefined') NP_STARS.forEach((p, i) => L.push(['*' + (i + 1), p.name]))
  return L
}
let npSugIdx = 0, npSugList = []
function npSuggest(text) {
  const box = $('npSug'); if (!box) return
  const t = String(text || '').replace(/\s+/g, '').replace(/−/g, '-')
  npSugList = t ? npCatalog().filter(([c]) => c.startsWith(t) && c !== t || c === t).slice(0, 7) : []
  if (!npSugList.length) { box.hidden = true; return }
  npSugIdx = Math.min(npSugIdx, npSugList.length - 1)
  box.innerHTML = npSugList.map(([c, d], i) => '<button data-c="' + npEsc(c) + '" class="' + (i === npSugIdx ? 'on' : '') + '"><b>' + npEsc(c) + '</b>' + npEsc(d) + '</button>').join('')
  box.hidden = false
}
function npSugHide() { const b = $('npSug'); if (b) b.hidden = true; npSugIdx = 0 }
function npSay(t, c = '') { np.log.push({ t, c }); if (np.log.length > 30) np.log.shift(); npPaint(); npLight() }
const NP_ICONS = {
  1: ['⏪', '🔊', '🔉', '⏮', '⏯', '⏭', '🖥', '💬', '⏩', '🔁'],
  2: ['🎤', '🎤', '🎤', '🎸', '🎸', '🎸', '🥁', '🥁', '🎚', '↺'],
  3: ['🏛', '🔁', '⏱', '🌊', '🌀', '🪐', '🔥', '🌫', '👾', '✖'],
  4: ['🌬', '🔽', '🔼', '💥', '🚀', '⚡', '🎤', '🎸', '🔄', '✖'],
  5: ['☁️', '✨', '🔥', '🔊', '🎙', '🏟', '🌟', '🎼', '🎤', '🅰'],
}
const NP_TAB_ICON = ['', '▶️', '🎚', '🎛', '🎧', '🌈']
function npLight(pressed) {
  toParent({ type: 'nplight', show: np.on, color: npColor(), awake: np.awake, mode: np.mode, name: NP_MODES[np.mode].name })
  const r = player && player.rack
  const on = (n) => (np.mode === 3 && r && NP_FX[n] && r.isOn(NP_FX[n])) || (np.mode === 4 && r && NP_DJ[n] && r.djName === NP_DJ[n])
  toParent({ type: 'npui', show: np.on, awake: np.awake, mode: np.mode, color: npColor(), name: NP_MODES[np.mode].name, modes: NP_MODES.slice(1).map((m, i) => ({ n: i + 1, color: m.color, name: m.name, icon: NP_TAB_ICON[i + 1] })),
    keys: [7, 8, 9, 4, 5, 6, 1, 2, 3, 0].map((n) => ({ n, t: (NP_KEYS[np.mode] || [])[NP_POS[n]] || '', i: (NP_ICONS[np.mode] || [])[NP_POS[n]] || '', on: !!on(n) })),
    vol: S.volume, last: (np.log[np.log.length - 1] || {}).t || '', pressed: pressed || '', cat: npCatalog().concat([['off', '⏻ ปิดจอปุ่ม']]) })
}
function npWake() { np.awake = true; np.lastAt = performance.now(); npLight(); npPaint() }
setInterval(() => { if (np.awake && performance.now() - np.lastAt > NP_IDLE) { np.awake = false; npLight(); npPaint() } }, 1000)
function npSetMode(m, why) {
  if (!NP_MODES[m]) { npSay('ไม่มีโหมด ' + m + ' (มี 1–5)', 'err'); return }
  npDjRestore(); np.mode = m; S.npMode = m; save(); npWake()
  npSay(NP_MODES[m].icon + ' โหมด ' + m + ' · ' + NP_MODES[m].name + (why ? ' (' + why + ')' : '') + '')
}
// ---------- เสียงหลัก (ทุกโหมดเหมือนกันเสมอ) ----------
function npVol(d, quiet) {
  S.volume = Math.max(0, Math.min(100, Math.round((Number(S.volume) || 0) + d)))
  const v = $('volume'); if (v) { v.value = S.volume; const o = $('volumeOut'); if (o) o.textContent = S.volume }
  refresh(); save()
  if (!quiet) npSay('🔊 เสียงหลัก ' + S.volume)
}
function npHoldStart(sign) {
  npHoldStop()
  let step = 0
  const t0 = performance.now()
  const tick = () => { if (performance.now() - t0 > 6000) { npHoldStop(); return } step++; npVol(sign * (step < 6 ? 1 : step < 14 ? 2 : 3), true); np.hold.t = setTimeout(tick, step < 6 ? 110 : step < 14 ? 70 : 45) }
  np.hold = { sign, t: setTimeout(tick, 380) } // กดค้างเกิน 0.38 วิ = เพิ่ม/ลดต่อเนื่อง เร่งขึ้นเรื่อยๆ
}
function npHoldStop() { if (np.hold) { clearTimeout(np.hold.t); const was = np.hold; np.hold = null; npLight(); return was } return null }
for (const ev of ['blur', 'visibilitychange']) window.addEventListener(ev, () => npHoldStop())
// ---------- แทรค ----------
const npStemName = (i) => STEM_UI[i] ? STEM_UI[i].name : '?'
function npNeedStems() {
  if (S.mode === 'stems') return true
  npSay('ต้องเปิด "แยก 6 แทรค" ก่อน (ตอนนี้โหมดคาราโอเกะ) — ใช้ 8/7/9 ปรับเสียงร้องได้', 'err'); return false
}
function npStemGain(i, d) { if (!npNeedStems()) return; S.stems.mute[i] = false; S.stems.gain[i] = Math.max(0, Math.min(150, S.stems.gain[i] + d)); refresh(); save(); npSay(STEM_UI[i].name + ' ' + S.stems.gain[i] + '%') }
function npStemMute(i) {
  if (i === 0 && S.mode !== 'stems') { // คาราโอเกะ: เสียงร้อง = ตัวเลื่อนร้อง
    S.karaoke.vocals = S.karaoke.vocals > 0 ? 0 : 100; refresh(); save(); npSay(S.karaoke.vocals ? '🎤 เปิดเสียงร้อง' : '🔇 ปิดเสียงร้อง'); return
  }
  if (!npNeedStems()) return
  S.stems.mute[i] = !S.stems.mute[i]; refresh(); save(); npSay((S.stems.mute[i] ? '🔇 ปิด' : '🔈 เปิด') + npStemName(i))
}
function npKaraVocal(d) { S.karaoke.vocals = Math.max(0, Math.min(150, S.karaoke.vocals + d)); refresh(); save(); npSay('🎤 เสียงร้อง ' + S.karaoke.vocals + '%') }
let npSoloWas = null, npDrumWas = null
function npDigit(n) {
  const st = vstate
  if (np.mode === 1) {
    const t = st ? mediaNow() : 0
    if (n === 7) { toParent({ type: 'seek', t: Math.max(0, t - 10) }); npSay('⏪ ย้อน 10 วิ') }
    else if (n === 9) { toParent({ type: 'seek', t: t + 10 }); npSay('⏩ ข้าม 10 วิ') }
    else if (n === 8) npVol(5)
    else if (n === 4) { toParent({ type: 'npact', a: 'prev' }); npSay('⏮ เพลงก่อน') }
    else if (n === 5) { toParent({ type: 'npact', a: 'playpause' }); npSay('⏯ เล่น/หยุด') }
    else if (n === 6) { toParent({ type: 'npact', a: 'next' }); npSay('⏭ เพลงถัดไป') }
    else if (n === 1) { toParent({ type: 'npact', a: 'full' }); npSay('🖥 เต็มจอ') }
    else if (n === 2) { S.lyrics = !S.lyrics; save(); lyrSig = ''; npSay(S.lyrics ? '💬 เปิดซับ' : '💬 ปิดซับ') }
    else if (n === 3) npVol(-5)
    else if (n === 0) { toParent({ type: 'seek', t: 0, play: true }); npSay('🔁 เล่นซ้ำจากต้นเพลง') }
    return
  }
  if (np.mode === 2) {
    const kara = S.mode !== 'stems'
    if (n === 7) kara ? npKaraVocal(-10) : npStemGain(0, -10)
    else if (n === 9) kara ? npKaraVocal(10) : npStemGain(0, 10)
    else if (n === 8) npStemMute(0)
    else if (n === 4) npStemGain(2, -10)
    else if (n === 6) npStemGain(2, 10)
    else if (n === 1) npStemGain(1, -10)
    else if (n === 3) npStemGain(3, 10)
    else if (n === 5) { if (!npNeedStems()) return; if (npSoloWas) { S.stems.gain = npSoloWas; npSoloWas = null; npSay('🎸 ปิดโซโลกีตาร์ — คืนระดับเดิม') } else { npSoloWas = S.stems.gain.slice(); S.stems.gain = S.stems.gain.map((g, i) => i === 2 ? 150 : Math.round(g * 0.7)); npSay('🎸 โซโลกีตาร์: ดันกีตาร์ 150% ลดอื่น 30% (ไม่มีแทรคโซโลแยกจริง — เป็นการเน้น)') } refresh(); save() }
    else if (n === 2) { if (!npNeedStems()) return; if (npDrumWas != null) { S.stems.gain[1] = npDrumWas; npDrumWas = null; npSay('🥁 กลองกลับระดับเดิม') } else { npDrumWas = S.stems.gain[1]; S.stems.gain[1] = 135; S.stems.mute[1] = false; npSay('🥁 ดันกลอง 135%') } refresh(); save() }
    else if (n === 0) { if (!npNeedStems()) return; S.stems.gain = S.stems.gain.map(() => 100); S.stems.mute = S.stems.mute.map(() => false); S.stems.solo = S.stems.solo.map(() => false); npSoloWas = null; npDrumWas = null; refresh(); save(); npSay('↺ คืนค่าทุกแทรค 100%') }
    return
  }
  if (np.mode === 3) { npFxKey(n); return }
  if (np.mode === 4) { npDjKey(n); return }
  if (np.mode === 5) { npSoundKey(n); return }
}
// ---------- 🟣 โหมด 3 เอฟเฟกต์ (กด = เปิด/ปิด) ----------
const NP_FX = { 7: 'reverb', 8: 'echo', 9: 'delay', 4: 'chorus', 5: 'flanger', 6: 'phaser', 1: 'drive', 2: 'filter', 3: 'crush' }
function npRack() { if (player && player.rack) return player.rack; npSay('ยังไม่มีเสียงแยกเล่นอยู่ — เปิดแยกเสียงก่อน (เอฟเฟกต์ใช้กับเสียงที่ระบบเล่น)', 'err'); return null }
function npFxKey(n) {
  const r = npRack(); if (!r) return
  if (n === 0) { r.allOff(); npSay('✖ ปิดเอฟเฟกต์ทั้งหมด'); return }
  const k = NP_FX[n]; if (!k) return
  const on = r.toggle(k, 0.5)
  npSay((on ? '✅ เปิด ' : '⬜ ปิด ') + NP_KEYS[3][NP_POS[n]] + (r.activeList().length ? ' · ที่เปิดอยู่: ' + r.activeList().length + ' ตัว' : ''))
}
// ---------- 🔴 โหมด 4 ดีเจง่าย (กดครั้งเดียว ใช้เวลาตามป้าย กลับเองแบบเนียน) ----------
const NP_DJ = { 7: 'echoOut', 8: 'filterDown', 9: 'filterUp', 4: 'drop', 5: 'buildup', 6: 'stutter', 3: 'roll' }
let npDjStems = null, npDjT = 0
function npDjRestore() { clearTimeout(npDjT); if (!npDjStems) return; const w = npDjStems; npDjStems = null; if (w.kara != null) S.karaoke.vocals = w.kara; if (w.gain) { S.stems.gain = w.gain; S.stems.mute = w.mute } refresh(); save() }
function npDjKey(n) {
  const r = npRack(); if (!r) return
  if (n === 0) { r.djCancel(); npDjRestore(); npSay('✖ ยกเลิกท่าดีเจ — กลับเพลงปกติ'); return }
  if (n === 1 || n === 2) { // ร้องเดี่ยว / ดนตรีล้วน 8 วิ — ใช้แทรคที่แยกแล้ว แล้วคืนเอง
    npDjRestore(); r.djCancel()
    if (S.mode === 'stems') { npDjStems = { gain: S.stems.gain.slice(), mute: S.stems.mute.slice() }; S.stems.mute = S.stems.mute.map((m, i) => n === 1 ? i !== 0 : i === 0) }
    else { npDjStems = { kara: S.karaoke.vocals }; if (n === 2) S.karaoke.vocals = 0; else { npSay('ร้องเดี่ยวต้องเปิด "แยก 6 แทรค" — โหมดคาราโอเกะทำได้แค่ดนตรีล้วน', 'err'); npDjStems = null; return } }
    refresh(); npDjT = setTimeout(npDjRestore, 8000); npSay(n === 1 ? '🎤 ร้องเดี่ยว 8 วิ' : '🎸 ดนตรีล้วน 8 วิ'); return
  }
  const k = NP_DJ[n]; if (!k) return
  const sec = r.dj(k, 0.5)
  if (sec) setTimeout(() => npLight(), sec * 1000 + 200) // ท่าจบเอง → ไฟปุ่มดับ
  npSay('🎧 ' + NP_KEYS[4][NP_POS[n]] + ' — เริ่มแล้ว' + (sec ? ' กลับเองใน ' + sec + ' วิ' : ''))
}
// ---------- 🟢 โหมด 5 ปรับเสียง (ชุดเสียงสำเร็จรูปเดิม) + A/B ----------
const NP_SND = { 7: 'p32', 8: 'p34', 9: 'p33', 4: 'p26', 5: 'p41', 6: 'p6', 1: 'p27', 3: 'p9' }
function npPreset(key) { const pr = FX_PRESETS.find((p) => p.key === key); if (pr) fxApplyPreset(pr); return pr }
function npSoundKey(n) {
  if (n === 0) { S.fx.on = S.fx.on === false; refresh(); paintFx(true); save(); npSay(S.fx.on ? '🅱 B: เสียงที่ปรับแล้ว' : '🅰 A: เสียงเดิม (ไม่ปรับ) — กด 0 อีกครั้งเทียบ'); return }
  if (n === 2) { if (S.mode === 'stems') { const i = 0; S.stems.mute[i] = true } else S.karaoke.vocals = 0; refresh(); save(); npSay('🎸 ดนตรีบรรเลง (ปิดเสียงร้อง) · −1 เปิดกลับ'); return }
  const pr = npPreset(NP_SND[n]); if (pr) npSay(pr.icon + ' ' + pr.name)
}
// ---------- ⭐ *1–*9 โหมดเสียงสำเร็จรูปแบบผสม (เลือก → Enter/รอ → นับ 2 วิ แล้วเปลี่ยนเนียนๆ) ----------
const NP_STARS = [
  { name: '🎤 เสียงผู้ชายหล่อ (ทุ้ม อุ่น กลางอิ่ม)', preset: 'p31', stems: { vocals: 115, bass: 105 }, fx: ['chorus'] },
  { name: '🌟 นักร้องเด่น', preset: 'p27', stems: { vocals: 125, drums: 90, guitar: 90, other: 85 } },
  { name: '🎸 โซโลกีตาร์ (เน้น ไม่ใช่แยกโซโลจริง)', preset: 'p65', stems: { guitar: 150, vocals: 80, other: 80 } },
  { name: '🥁 กลองสด', preset: 'p6', stems: { drums: 135, bass: 110 } },
  { name: '🎹 อะคูสติกนุ่ม', preset: 'p32', stems: { piano: 125, guitar: 110, drums: 75 } },
  { name: '🏟 คอนเสิร์ต', preset: 'p4', stems: {}, fx: ['reverb'] },
  { name: '🌙 ฟังตอนดึก (เบา นุ่ม)', preset: 'p39', stems: { drums: 80, bass: 85 } },
  { name: '🚗 ในรถ (เบสแน่น)', preset: 'p14', stems: { bass: 125, drums: 110 } },
  { name: '🎤 คาราโอเกะ', preset: 'p9', stems: { vocals: 0 } },
]
function npStar(i) {
  const st = NP_STARS[i]; if (!st) { npSay('ไม่มี *' + (i + 1), 'err'); return }
  npSay('⭐ *' + (i + 1) + ' ' + st.name + ' — เริ่มใน 2 วิ…')
  setTimeout(() => {
    npPreset(st.preset)
    if (S.mode === 'stems') STEM_UI.forEach((u, k) => { S.stems.gain[k] = st.stems[u.key] ?? 100; S.stems.mute[k] = false; S.stems.solo[k] = false })
    else if (st.stems.vocals != null) S.karaoke.vocals = st.stems.vocals
    const r = player && player.rack
    if (r) { for (const k of ['reverb', 'chorus']) r.set(k, !!(st.fx && st.fx.includes(k)), 0.35) }
    refresh(); save(); npSay('✅ ' + st.name)
  }, 2000)
}
// ---------- ตัวแปลข้อความคำสั่ง ----------
function npRun(raw) {
  const t = String(raw || '').replace(/\s+/g, '').replace(/−/g, '-')
  npSugHide()
  if (!t) return
  np.log.push({ t: t, c: 'me' })
  if (t === 'off' || t === 'ปิด') { np.on = false; np.awake = false; npSay('⏻ ปิดจอปุ่ม Numpad แล้ว — พิมพ์ 00. เปิดใหม่'); return }
  if (!np.on && !/^0*0\.$/.test(t)) { npSay('พิมพ์ 00. ก่อน เพื่อเปิดจอปุ่ม Numpad', 'err'); return }
  if (/^0*0\.$/.test(t) || t === '00') { np.on = true; np.mode = 1; S.npMode = 1; save(); npWake(); npSay('✨ เริ่มแล้ว · ' + NP_MODES[1].icon + ' โหมด 1 · ' + NP_MODES[1].name + ' (ไม่กด 20 วิ ไฟจางเป็นสีใส)'); return }
  let m
  if ((m = t.match(/^\/0?([1-9])$/))) { npSetMode(Number(m[1])); return }
  if (/^-{3,}$/.test(t)) { npSetMode(np.mode % 5 + 1, '---'); return }
  if ((m = t.match(/^-([1-6])$/))) { npWake(); npStemMute(Number(m[1]) - 1); return }
  if ((m = t.match(/^\*([1-9])$/))) { npWake(); npStar(Number(m[1]) - 1); return }
  if (/^\++$/.test(t)) { npWake(); npVol(5 * t.length); return }
  if (/^-+$/.test(t)) { npWake(); npVol(-5 * t.length); return }
  if (/^\.$/.test(t)) { npWake(); S.volume = S.volume > 0 ? (npMuteWas = S.volume, 0) : (npMuteWas || 60); refresh(); save(); npSay(S.volume ? '🔊 เปิดเสียง' : '🔇 ปิดเสียงฉุกเฉิน'); return }
  if ((m = t.match(/^([0-9])$/))) { npWake(); npDigit(Number(m[1])); return }
  npSay('ไม่รู้จักคำสั่ง "' + t + '" — กด 📋 ดูตาราง', 'err')
}
let npMuteWas = 0
function npFlush() { clearTimeout(np.timer); const b = np.buf; np.buf = ''; if (b) npRun(b) }
// ปุ่มจริง: + − ทำทันที (และกดค้าง) · ที่เหลือสะสมเป็นคำสั่ง ทำงานเมื่อหยุดกด 0.7 วิ หรือ Enter
function npKey(k, down, repeat) {
  if (!k) return
  if (!np.on) { if (!down || repeat || !/[0.]/.test(k)) return; np.buf = (np.buf + k).slice(-3); if (/^00\.$/.test(np.buf)) { np.buf = ''; npRun('00.') } return } // ยังไม่เปิด: รับแค่ 00.
  if (down && !repeat) npLight(k) // ปุ่มบนจอเรืองแสงตามที่กด
  if (k === '+' || k === '-') {
    if (!down) { npHoldStop(); return }
    if (repeat) return
    const now = performance.now()
    if (k === '-') { np.minus = np.minus.filter((x) => now - x < 700); np.minus.push(now) }
    // − ตามด้วยเลข = คำสั่งแทรค · − 3 ครั้งเร็วๆ = เปลี่ยนโหมด → ลดเสียงไปแล้วคืนให้
    if (k === '-' && np.minus.length >= 3) { if (np.volBefore != null) { S.volume = np.volBefore; refresh(); save() } np.minus = []; np.volBefore = null; np.buf = ''; npHoldStop(); npRun('---'); return }
    if (np.buf && np.buf !== '-' && np.buf !== '+') { np.buf += k; clearTimeout(np.timer); np.timer = setTimeout(npFlush, NP_RUN); return } // อยู่กลางคำสั่ง เช่น */
    if (k === '-' && np.minus.length === 1) np.volBefore = S.volume
    if (k === '-' && np.minus.length === 2 && np.buf === '-') { npHoldStop() } // กดรัว = อาจเป็น --- อย่าเพิ่งไหลต่อเนื่อง
    npWake(); npVol(k === '+' ? 5 : -5); npHoldStart(k === '+' ? 1 : -1)
    np.buf = k; clearTimeout(np.timer); np.timer = setTimeout(() => { np.buf = ''; np.volBefore = null }, NP_RUN)
    return
  }
  if (!down || repeat) return
  if (k === 'Enter') { npFlush(); npWake(); return }
  // −เลข: เสียงที่ลดไปตอนกด − คืนให้ แล้วเป็นคำสั่งแทรคแทน
  if (np.buf === '-' && /[0-9]/.test(k)) { if (np.volBefore != null) { S.volume = np.volBefore; refresh(); save() } np.volBefore = null; npHoldStop() }
  if (np.buf === '+' && /[0-9]/.test(k)) np.buf = ''
  if (/^[1-9]$/.test(np.buf) && /[0-9]/.test(k)) npFlush() // เลขเดี่ยวค้างอยู่ + เลขใหม่ = ทำตัวเดิมก่อน
  np.buf += k; np.bufAt = performance.now()
  clearTimeout(np.timer)
  if (/^0*0\.$/.test(np.buf)) { npFlush(); return } // 00. ทำงานทันที
  npSuggest(np.buf)
  np.timer = setTimeout(npFlush, /^[*/]/.test(np.buf) || np.buf === '0' ? 1400 : NP_RUN) // คำสั่งขึ้นต้น * / รอนานขึ้น ให้เลือกจากรายการทัน
}
function npTable() {
  const row = (a, b) => '<tr><td><b>' + a + '</b></td><td>' + b + '</td></tr>'
  let html = '<table><tr><th>คำสั่ง</th><th>ทำอะไร</th></tr>' + row('00.', 'เริ่ม · ไฟสีโหมด 1 ทันที (ไม่กด 20 วิ จางเป็นสีใส)') + row('/01 – /05', 'ไปโหมด 1–5') + row('− − − (เร็วๆ)', 'โหมดถัดไป') + row('+  /  −', 'เสียงหลัก ±5 · กดค้าง = ต่อเนื่องเร่งขึ้น (ทุกโหมด)') + row('−1 … −6', 'ปิด/เปิด ร้อง · กลอง · กีตาร์ · เบส · เปียโน · อื่นๆ') + row('.', 'ปิดเสียงฉุกเฉิน / เปิดกลับ') + row('Enter', 'ยืนยันคำสั่งทันที') + '</table>'
  for (const m of [1, 2, 3, 4, 5]) html += '<table style="margin-top:6px"><tr><th colspan="2">' + NP_MODES[m].icon + ' โหมด ' + m + ' · ' + NP_MODES[m].name + '</th></tr>' + [7, 8, 9, 4, 5, 6, 1, 2, 3, 0].map((n) => row(n, NP_KEYS[m][NP_POS[n]])).join('') + '</table>'
  html += '<table style="margin-top:6px"><tr><th colspan="2">⭐ โหมดเสียงผสม (ทุกโหมด)</th></tr>' + NP_STARS.map((p, i) => row('*' + (i + 1), p.name)).join('') + '</table><small class="hint">ท่าดีเจเปลี่ยนเฉพาะเสียง ไม่เลื่อนวิดีโอ ภาพยังตรงเสมอ · เอฟเฟกต์ใช้กับเสียงที่ระบบแยกเล่น</small>'
  return html
}
try {
  $('npGo').addEventListener('click', () => { npRun($('npIn').value); $('npIn').value = '' })
  $('npIn').addEventListener('input', () => { npSugIdx = 0; npSuggest($('npIn').value) })
  $('npIn').addEventListener('keydown', (e) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && npSugList.length) { e.preventDefault(); npSugIdx = (npSugIdx + (e.key === 'ArrowDown' ? 1 : npSugList.length - 1)) % npSugList.length; npSuggest($('npIn').value); return }
    if (e.key === 'Tab' && npSugList.length) { e.preventDefault(); $('npIn').value = npSugList[npSugIdx][0]; npSuggest($('npIn').value); return }
    if (e.key === 'Escape') { npSugHide(); return }
    if (e.key === 'Enter') { e.preventDefault(); const pick = !$('npSug').hidden && npSugList[npSugIdx] && $('npIn').value.trim() !== npSugList[npSugIdx][0] && !/^[0-9.+\-]$/.test($('npIn').value.trim()) ? npSugList[npSugIdx][0] : $('npIn').value; npRun(pick); $('npIn').value = '' }
  })
  $('npSug').addEventListener('mousedown', (e) => { const b = e.target.closest('button[data-c]'); if (!b) return; e.preventDefault(); clearTimeout(np.timer); np.buf = ''; $('npIn').value = ''; npRun(b.dataset.c) })
  $('npHelpBtn').addEventListener('click', () => { const tb = $('npTable'); tb.hidden = !tb.hidden; if (!tb.hidden) tb.innerHTML = npTable() })
  // แผงโฟกัสอยู่ (ไม่ได้พิมพ์ในช่อง) ก็กดปุ่มตัวเลขด้านขวาได้
  const NPC = { Numpad0: '0', Numpad1: '1', Numpad2: '2', Numpad3: '3', Numpad4: '4', Numpad5: '5', Numpad6: '6', Numpad7: '7', Numpad8: '8', Numpad9: '9', NumpadDecimal: '.', NumpadAdd: '+', NumpadSubtract: '-', NumpadMultiply: '*', NumpadDivide: '/', NumpadEnter: 'Enter' }
  for (const ev of ['keydown', 'keyup']) window.addEventListener(ev, (e) => { const k = NPC[e.code]; if (!k || S.npOn === false) return; const tg = e.target; if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return; e.preventDefault(); npKey(k, ev === 'keydown', e.repeat) }, true)
  npPaint(); setTimeout(npLight, 1500)
} catch { /* แผงจำลอง */ }


// ---------- รุ่น iPad: ประหยัดหน่วยความจำ (ทดสอบ 15 ธ.ค.: iPad Pro 11 M1 เปิด AI ในหน้า YouTube แล้ว Safari ปิดหน้าเอง) ----------
function ipadClamp(v) {
  if (!v) return v
  // คาราโอเกะบน iPad ใช้โมเดล 6 แทรคช่วงสั้นแทน MDX (MDX ใช้การ์ดจอ ~1.3 GB → การ์ดจอรีเซ็ตในหน้า YouTube · 6 แทรคช่วงสั้น ~0.8 GB)
  v.karaokeModel = 'big'
  v.keepAll = false
  v.fullSong = false // ไม่เก็บเสียงที่แยกแล้วทั้งเพลงไว้ในหน่วยความจำ
  v.webAuto = false // ไม่เปิดหน้าคอร์ดเอง
  v.lyrics = false
  v.chords = false
  if (v.level === 'fine') v.level = 'auto'
  v.light = false; v.autoLight = false; v.startMode = 'smooth' // iPad: ไม่ใช้โหมดเบา · โหลดก่อนค่อยเล่น
  // iPad แยกได้ราว 1.6 เท่าเวลาจริงเท่านั้น (ภาพวิดีโอแย่งการ์ดจอ) → หยุดวิดีโอรอให้แยกล่วงหน้าก่อน แล้วค่อยเล่น · ไม่ทันก็หยุดรอ ไม่ตกไปโหมดเบา
  v.prepWait = true
  v.whenLate = 'wait'
  v.noAutoPause = 1
  v.lowSpec2 = 1
  if (v.quality === 'fine' || v.quality === 'max') v.quality = 'light'
  return v
}
// เปิดแยกเสียงอยู่ = ลดวิดีโอ YouTube เป็น 360p (ภาพใช้หน่วยความจำน้อยลง เสียงไม่เปลี่ยน) · ปิดแล้วคืนเป็นอัตโนมัติ
// 15 ธ.ค. (คลิปจาก iPad): หน้า YouTube ล้มตอน "อุ่นเครื่องการ์ดจอ" ทั้ง 2 รอบ แต่หน้าทดสอบเดี่ยวผ่าน → หน่วยความจำรวมไม่พอ
//   → ระหว่างเปิด AI ใช้วิดีโอ 144p · ช่วงโหลดโมเดล/อุ่นเครื่อง หยุดวิดีโอไว้ก่อน (ไม่ถอดภาพซ้อนกับงานการ์ดจอ) พร้อมแล้วเล่นต่อเอง
let ipadCap = false, ipadHold = false
setInterval(() => {
  try {
    if (enabled && !ipadCap) { ipadCap = true; toParent({ type: 'quality', q: 'tiny' }) }
    else if (!enabled && ipadCap) { ipadCap = false; toParent({ type: 'quality', q: 'restore' }) }
    if (S.level !== 'auto' || S.autoLight || S.light) { S.autoLight = false; try { setLevel('auto') } catch { S.level = 'auto' } ipadLog('🚫 ปิดโหมดเบา — ใช้ AI อย่างเดียว') }
    if (S.light || S.startMode !== 'smooth') { S.light = false; S.autoLight = false; S.startMode = 'smooth'; try { refresh() } catch { /* ไม่เป็นไร */ } }
    if (S.level === 'fine') { try { setLevel('auto') } catch { S.level = 'auto' } ipadLog('💎 ละเอียดหนักเกินสำหรับ iPad — ใช้อัตโนมัติ') }
    if (!S.prepWait || S.whenLate !== 'wait') { S.prepWait = true; S.whenLate = 'wait'; refresh() } // iPad: รอแยกล่วงหน้าเสมอ
    const warming = enabled && !S.light && !engine.ready
    if (warming && !ipadHold) { ipadHold = true; toParent({ type: 'pause' }) }
    else if (!warming && ipadHold) { ipadHold = false; if (enabled && !S.prepWait) toParent({ type: 'resume' }) } // รอแยกล่วงหน้า = ให้แผงสั่งเล่นเอง (เดิมสั่งเล่นทันทีจน AI แยกไม่ทัน)
    // กันล้มซ้ำ: เปิด 6 แทรคแล้วหน้าดับก่อนพร้อม → รอบหน้าไม่ให้เปิด 6 แทรคอีก 12 ชม. (กลับไปคาราโอเกะ)
    if (enabled && !S.light && engine.kind === 'stems') {
      if (!engine.ready) { if (!localStorage.getItem('ipad-stems-try2')) localStorage.setItem('ipad-stems-try2', String(Date.now())) }
      else localStorage.removeItem('ipad-stems-try2')
    }
    if (ipadNoStems && S.mode === 'stems') { S.mode = 'karaoke'; refresh(); notice('⚠ 6 แทรคทำให้หน้า YouTube บน iPad เครื่องนี้ดับ (หน่วยความจำไม่พอ) — ใช้คาราโอเกะแทน', false) }
  } catch { /* ยังไม่พร้อม */ }
}, 1000)
// กล่องดำ: จดขั้นล่าสุดทุกวิ — หน้าดับแล้วเปิดใหม่ จะบอกว่ารอบก่อนดับตอนไหน (ส่งภาพมาให้ดูได้)
const IPAD_BUILD = '0.02.23'
// 📜 บันทึกบนจอ (iPad ไม่มีหน้าต่างตรวจโค้ด): ข้อความระบบ + สถานะ AI ที่เปลี่ยน · เก็บข้ามการดับ · แคปจอส่งให้ดูได้
const ipadLogBuf = (() => { try { return JSON.parse(localStorage.getItem('ipad-log') || '[]') } catch { return [] } })()
if (ipadLogBuf.length) ipadLogBuf.push('──── เปิดแผงใหม่ ────')
const ipadLogEl = document.createElement('div')
ipadLogEl.style.cssText = 'position:fixed;left:4px;right:4px;bottom:4px;max-height:38%;overflow:auto;z-index:99999;background:rgba(0,0,0,.82);color:#9fe;font:11px/1.35 ui-monospace,Menlo,monospace;padding:6px;border-radius:8px;white-space:pre-wrap'
document.body.appendChild(ipadLogEl)
let ipadLast = '', ipadLastAt = 0
function ipadLog(m) {
  m = String(m)
  if (m === ipadLast && Date.now() - ipadLastAt < 60000) return // ข้อความเดิมซ้ำ = ไม่ต้องเขียนทับบันทึก
  ipadLast = m; ipadLastAt = Date.now()
  if (/การ์ดจอหลุด:/.test(m)) { try { localStorage.setItem('ipad-gpu-why', new Date().toLocaleTimeString() + ' ' + m) } catch { /* ไม่เป็นไร */ } }
  const d = new Date(), hh = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0')
  ipadLogBuf.push(hh + ' ' + String(m).slice(0, 320))
  while (ipadLogBuf.length > 60) ipadLogBuf.shift()
  try { localStorage.setItem('ipad-log', JSON.stringify(ipadLogBuf)) } catch { /* ไม่เป็นไร */ }
  ipadLogEl.textContent = (() => { let w = ''; try { w = localStorage.getItem('ipad-gpu-why') || '' } catch { /* ไม่เป็นไร */ } return (w ? '🔴 ' + w + '\n' : '') + ipadLogBuf.slice(-16).join('\n') })()
  ipadLogEl.scrollTop = 1e9
}
ipadLogEl.textContent = (() => { let w = ''; try { w = localStorage.getItem('ipad-gpu-why') || '' } catch { /* ไม่เป็นไร */ } return (w ? '🔴 ' + w + '\n' : '') + ipadLogBuf.slice(-16).join('\n') })()
{ const n0 = notice; notice = (m, e) => { ipadLog((e ? '⚠ ' : '· ') + m); return n0(m, e) } }
{ const d0 = docNote; docNote = (m) => { ipadLog('🩺 ' + m); return d0(m) } }
let ipadSnap = ''
setInterval(() => {
  try {
    const L = engine.load || {}
    const st = vstate || {}
    const snap = 'on=' + (enabled ? 1 : 0) + ' light=' + (S.light ? 1 : 0) + ' lv=' + S.level + ' auto=' + (S.autoLight ? 1 : 0) + ' kind=' + engine.kind + ' sep=' + (engine.sep ? 1 : 0) + ' ready=' + (engine.ready ? 1 : 0) + ' phase=' + (L.phase || '-') + ' play=' + playState + ' paused=' + (st.paused ? 1 : 0) + ' octx=' + st.octx + ' omute=' + st.omute + ' vmuted=' + st.vmuted + ' ogain=' + st.ogain + ' pctx=' + (ctx ? ctx.state : 'none')
    if (snap !== ipadSnap) { ipadSnap = snap; ipadLog('◆ ' + snap) }
  } catch (e) { ipadLog('log err ' + e.message) }
}, 1000)
ipadLog('📱 แผง iPad รุ่น ' + IPAD_BUILD)
// ตรวจ: ผลแยกเสียงถูกทิ้งไหม (ตั้งค่า/เพลงเปลี่ยนจนนับรอบใหม่) — บันทึกทุกครั้งที่เริ่มนับใหม่ และผลที่ทิ้ง/เขียน
{
  const r0 = engine.resetStems.bind(engine)
  engine.resetStems = () => {
    let who = ''
    try { who = (new Error().stack || '').split('\n').slice(2, 4).map((l) => l.replace(/^.*\/(\w+\.js):(\d+):\d+.*$/, '$1:$2').trim()).join(' < ') } catch { /* ไม่เป็นไร */ }
    ipadLog('🔄 เริ่มนับใหม่ gen ' + engine.gen + '→' + (engine.gen + 1) + ' จาก ' + who)
    return r0()
  }
  let drop = 0, wrote = 0, lastRep = 0
  const f0 = engine.fromIst.bind(engine)
  engine.fromIst = (m) => {
    const g = Number(String(m.id).split(':')[0])
    if (g !== engine.gen) drop++
    else wrote++
    const r = f0(m)
    if (Date.now() - lastRep > 4000) {
      lastRep = Date.now()
      let reach = -1
      try { reach = Math.round(engine.stems.reach(Math.round(engine.playSec * 44100)) / 44100 - engine.playSec) } catch { /* ไม่เป็นไร */ }
      ipadLog('📦 ผลแยก: เขียน ' + wrote + ' · ทิ้ง ' + drop + ' · gen ' + engine.gen + ' · ล่วงหน้า ' + reach + ' วิ · เล่นที่ ' + Math.round(engine.playSec) + ' วิ')
    }
    return r
  }
}

{ const st = document.createElement('style'); st.textContent = '[data-v=light],[data-v=fine],label:has(> input[value=fast]),#whenLate option[value=light]{display:none!important}'; document.head.appendChild(st) }
// ปุ่ม 🧪: ทดสอบตัว AI ในหน้า YouTube ตรงนี้เลย (ไม่ผ่านระบบแยกเสียง) — บอกได้ว่าการ์ดจอหลุดเพราะหน้า YouTube หรือเพราะระบบในแผง
const ipadTestBtn = document.createElement('button')
ipadTestBtn.textContent = '🧪 ทดสอบ AI ในหน้านี้'
ipadTestBtn.style.cssText = 'position:fixed;right:6px;bottom:40%;z-index:100000;font:600 13px system-ui;padding:8px 10px;border-radius:10px;border:0;background:#f59e0b;color:#000'
document.body.appendChild(ipadTestBtn)
ipadTestBtn.onclick = async () => {
  if (enabled) { try { await togglePower() } catch { /* ไม่เป็นไร */ } }
  try { await engine.stopWorkers() } catch { /* ไม่เป็นไร */ }
  ipadTestBtn.disabled = true
  const base = new URL('../', location.href).href
  const src = [
    "import * as ort from '" + base + "yt/vendor/ort.webgpu.min.mjs'",
    "ort.env.wasm.wasmPaths = '" + base + "yt/vendor/'",
    'ort.env.wasm.numThreads = 1',
    'self.onmessage = async (e) => {',
    '  const { file, opt, disp } = e.data, post = (m) => self.postMessage(m), L = 114660',
    '  try {',
    "    const sizes = (await (await fetch('" + base + "models/' + file + '.json', { cache: 'no-store' })).json()).sizes",
    '    const all = new Uint8Array(sizes.reduce((a, b) => a + b, 0)); let off = 0',
    '    for (let i = 0; i < sizes.length; i++) { const b = new Uint8Array(await (await fetch(\'' + base + "models/' + file + '.onnx.part' + i)).arrayBuffer()); all.set(b, off); off += b.length }",
    "    post({ s: 'โหลดแล้ว ' + Math.round(off / 1048576) + ' MB · เปิดบนการ์ดจอ' })",
    "    const o = { executionProviders: [{ name: 'webgpu', storageBufferCacheMode: 'lazyRelease', defaultBufferCacheMode: 'lazyRelease' }], graphOptimizationLevel: opt, enableCpuMemArena: false, enableMemPattern: false }",
    "    if (disp) o.extra = { 'ep.webgpuexecutionprovider.maxNumPendingDispatches': String(disp) }",
    '    const sess = await ort.InferenceSession.create(all, o)',
    "    try { const d = ort.env.webgpu.device; if (d && d.lost) d.lost.then((i) => post({ s: '🔴 การ์ดจอหลุด: ' + (i && i.message) })) } catch {}",
    '    const mix = new Float32Array(2 * L); for (let i = 0; i < 2 * L; i++) mix[i] = 0.3 * Math.sin(i * 0.031) + 0.05 * Math.sin(i * 0.7)',
    '    for (let k = 0; k < 10; k++) {',
    '      const t0 = performance.now()',
    "      const out = await sess.run({ mix: new ort.Tensor('float32', mix, [1, 2, L]) })",
    '      for (const t of Object.values(out)) { await t.getData(); t.dispose() }',
    "      post({ s: 'รอบ ' + (k + 1) + '/10: ' + Math.round(performance.now() - t0) + ' ms' })",
    '    }',
    '    post({ done: 1 })',
    "  } catch (err) { post({ s: '❌ ' + String(err && err.message || err).replace(/\\/mnt\\/[^ ]*onnxruntime\\//g, '').slice(-240), done: 1 }) }",
    '}',
  ].join('\n')
  const run = (cfg, name) => new Promise((res) => {
    ipadLog('🧪 ' + name + ' เริ่ม')
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), { type: 'module' })
    const end = () => { try { w.terminate() } catch { /* ไม่เป็นไร */ } res() }
    w.onerror = (e) => { ipadLog('🧪 ' + name + ' เธรดล้ม ' + (e.message || '')); end() }
    w.onmessage = (e) => { if (e.data.s) ipadLog('🧪 ' + name + ' ' + e.data.s); if (e.data.done) end() }
    w.postMessage(cfg)
  })
  await run({ file: 'htdemucs6s_114660', opt: 'all' }, 'A(32บิต)')
  await run({ file: 'htdemucs6s_114660h', opt: 'disabled', disp: 1 }, 'B(16บิต)')
  ipadLog('🧪 จบการทดสอบ')
  ipadTestBtn.disabled = false
}

// การ์ดจอหลุด/โหลดไม่สำเร็จ/แยกช่วงพัง → ปิดเธรด AI แล้วเปิดใหม่เอง (ได้การ์ดจอชุดใหม่) · ที่แยกไว้แล้วยังอยู่ แยกต่อจากเดิม
let ipadRunFail = 0, ipadRetryAt = 0, ipadRetries = []
{ const w0 = engine.onWarn; engine.onWarn = (m) => { if (/แยกเสียงช่วงหนึ่งไม่สำเร็จ/.test(String(m))) ipadRunFail++; return w0(m) } }
setInterval(async () => {
  try {
    if (!enabled) { ipadRunFail = 0; return }
    const bad = engine.noGpu ? 'การ์ดจอหลุด' : engine.load && engine.load.phase === 'error' ? 'โหลดโมเดลพัง' : ipadRunFail >= 2 ? 'แยกช่วงพัง ' + ipadRunFail + ' ครั้ง' : ''
    if (!bad || Date.now() - ipadRetryAt < 4000) return
    ipadRetries = ipadRetries.filter((t) => Date.now() - t < 10 * 60e3)
    if (ipadRetries.length >= 8) { if (ipadRetries.length === 8) { ipadRetries.push(Date.now()); ipadLog('⛔ ลอง AI ใหม่ครบ 8 ครั้งใน 10 นาทีแล้ว — หยุดก่อน (ปิด Safari แล้วเปิดใหม่)') } return }
    ipadRetryAt = Date.now(); ipadRetries.push(ipadRetryAt); ipadRunFail = 0
    ipadLog('🔁 ' + bad + ' → เปิด AI ใหม่ (ครั้งที่ ' + ipadRetries.length + ')')
    await engine.stopWorkers()
    engine.boot()
  } catch (e) { ipadLog('🔁 err ' + e.message) }
}, 1000)
// ทุก 5 วิ: ความเร็วต่อช่วง (ช้าตรงไหน) + แยกล่วงหน้ากี่วิ
setInterval(() => {
  try {
    if (!enabled || !engine.sep) return
    const s = engine.stage || {}, r = (x) => (x == null ? '-' : Math.round(x))
    const segMs = engine.kind === 'stems' ? 114660 / 44.1 : 0
    ipadLog('⏱ เตรียม ' + r(s.prep) + ' · การ์ดจอ ' + r(s.gpu) + ' · ประกอบ ' + r(s.ist != null ? s.ist : s.fin) + ' ms' + (segMs && s.gpu ? ' (ช่วงละ ' + Math.round(segMs) + ' ms → ' + (segMs / s.gpu).toFixed(2) + '×)' : '') + ' · ล่วงหน้า ' + r(engine.aheadSec()) + ' วิ · ค้าง ' + (engine.inSep || 0))
  } catch (e) { ipadLog('⏱ err ' + e.message) }
}, 5000)
try {
  const prev = JSON.parse(localStorage.getItem('ipad-box') || 'null')
  if (prev && prev.on && Date.now() - prev.at < 10 * 60e3) setTimeout(() => notice('🧯 รอบก่อนหน้าดับตอน: ' + prev.kind + ' · ' + prev.phase + ' ' + prev.pct + '%' + (prev.ready ? ' · แยกไปแล้ว ' + prev.ahead + ' วิ' : '') + ' (รุ่น ' + prev.b + ')', true), 3000)
} catch { /* ไม่เป็นไร */ }
setInterval(() => {
  try {
    const L = engine.load || {}
    localStorage.setItem('ipad-box', JSON.stringify({ at: Date.now(), b: IPAD_BUILD, on: !!enabled, kind: engine.kind, ready: !!engine.ready, phase: L.phase || '', pct: Math.round((L.got || 0) / Math.max(1, L.total || 1) * 100), ahead: Math.round(engine.aheadSec ? engine.aheadSec() : 0) }))
  } catch { /* ไม่เป็นไร */ }
}, 1000)
setTimeout(() => { try { notice('📱 แผง iPad รุ่น ' + IPAD_BUILD, false) } catch { /* ไม่เป็นไร */ } }, 1500)
const ipadNoStems = false && (() => { try { const t = Number(localStorage.getItem('ipad-stems-try2')) || 0; if (t && Date.now() - t > 12 * 3600e3) { localStorage.removeItem('ipad-stems-try2'); return false } return !!t } catch { return false } })()
