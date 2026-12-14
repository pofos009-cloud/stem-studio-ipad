// รุ่น iPad 1.0.0 — สร้างจาก app/app.js ด้วย tools/make-ipad.cjs (ห้ามแก้ตรงนี้)
// แอพ Stem Studio — เปิดไฟล์เพลงในเครื่อง แยกเสียงทั้งเพลงก่อน แล้วเล่นแบบลื่นยาว
// ใช้ตัวแยกเสียง/เครื่องเล่นชุดเดียวกับส่วนเสริม (../extension/lib) · เครื่องยนต์เสริม DirectML อยู่พอร์ตเดียวกับหน้านี้
import { StemEngine, RATE, QUALITY } from './lib/engine.js'
import { PcmStore } from './lib/pcm-store.js'
import { StemPlayer, EQ_BANDS } from './lib/player.js'
import { STEMS } from './lib/istft.js'
import { transposeName } from './lib/chords.js'
import { onsetEnvelope, detectBpm, nextBeat } from './lib/bpm.js'
import { songKey, loadSong, saveSong, listSongs, removeSong, hasSong } from './lib/cache.js'

const $ = (id) => document.getElementById(id)

const STEM_UI = [
  { idx: 3, name: 'เสียงร้อง', color: '#f472b6' },
  { idx: 0, name: 'กลอง', color: '#f59e0b' },
  { idx: 4, name: 'กีตาร์', color: '#f87171' },
  { idx: 1, name: 'เบส', color: '#34d399' },
  { idx: 5, name: 'เปียโน', color: '#60a5fa' },
  { idx: 2, name: 'อื่นๆ', color: '#a8a29e' },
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
const QUALITY_HINT = {
  light: 'แยกเร็วสุด รอยต่ออาจได้ยินเล็กน้อย',
  balanced: 'สมดุลระหว่างความเร็วกับความเนียน',
  fine: 'รอยต่อเนียนสุด (แนะนำ)',
  max: 'ละเอียดสูงสุด: รันโมเดลสองรอบแล้วเฉลี่ย ตัดเสียงรบกวน ใช้เวลาแยก 2 เท่า',
}
const DEFAULTS = {
  mode: 'karaoke',
  karaoke: { preset: 'none', vocals: 0, music: 100 },
  stems: { gain: [100, 100, 100, 100, 100, 100], mute: [false, false, false, false, false, false], solo: [false, false, false, false, false, false] },
  key: 0, cents: 0, volume: 100,
  eq: { preset: 'flat', db: [0, 0, 0, 0, 0] },
  quality: 'fine',
  autoPlay: true,
  autoNext: true, // จบเพลงแล้วเล่นเพลงถัดไปในคิวต่อเอง
  dj: false, // ต่อเพลงแบบดีเจ (ผสมเข้าเพลงถัดไปตามจังหวะ)
  djStyle: 'bass', // fade = ค่อยๆ ผสม · bass = สลับเบส · acapella = เสียงร้องลอย
  djBeats: 16, // ความยาวช่วงผสม (จังหวะ)
}
const START_AHEAD = 20 // แยกล่วงหน้าได้เท่านี้ (วิ) ค่อยเริ่มเล่น — ที่เหลือแยกต่อเร็วกว่าเพลงเล่น

let S = structuredClone(DEFAULTS)
try { const s = JSON.parse(localStorage.getItem('stem-app') || 'null'); if (s) S = Object.assign(S, s, { karaoke: { ...DEFAULTS.karaoke, ...s.karaoke }, stems: { ...structuredClone(DEFAULTS.stems), ...s.stems }, eq: { ...DEFAULTS.eq, ...s.eq } }) } catch { /* ใช้ค่าเริ่มต้น */ }
let saveT = null
const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem('stem-app', JSON.stringify(S)) } catch { /* ไม่เป็นไร */ } }, 300) }

// ---------- เสียง ----------
let ctx = null
let player = null
async function ensureAudio() {
  if (ctx) { if (ctx.state !== 'running') await ctx.resume(); return }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch { /* Safari รุ่นเก่า */ }
  ctx = new AudioContext({ sampleRate: RATE, latencyHint: 'playback' })
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx && ctx.state !== 'running') ctx.resume().catch(() => {}) })
  await ctx.audioWorklet.addModule(new URL('./worklets/pitch.js', import.meta.url))
  await ctx.audioWorklet.addModule(new URL('./worklets/stream.js', import.meta.url))
  const pitch = new AudioWorkletNode(ctx, 'stem-pitch', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] })
  const stream = new AudioWorkletNode(ctx, 'stem-stream', { numberOfInputs: 0, numberOfOutputs: 6, outputChannelCount: [2, 2, 2, 2, 2, 2] })
  player = new StemPlayer(ctx, pitch, stream)
  applyAudio()
}

const engine = new StemEngine({ onWarn: (m) => { $('diag').textContent = '⚠ ' + m } })
engine.keepAll = true // ไฟล์ในเครื่อง: แยกทั้งเพลง เก็บทั้งเพลง
engine.fullSpeed = true // ไม่มีวิดีโอ เสียงเล่นจาก RAM → แยกเต็มความเร็วการ์ดจอ (เพลงถัดไปพร้อมเร็วที่สุด)
engine.aheadHigh = 1e9

// ---------- เพลงที่เปิดอยู่ ----------
let song = null // { title, key, dur, fromCache }
let playing = false
let startCtx = 0
let startPos = 0
let waiting = false // กดเล่นแล้วแต่ยังแยกไม่พอ → เล่นเองเมื่อพร้อม
let savedKey = null

const pos = () => (playing && ctx ? startPos + (ctx.currentTime - startCtx) : startPos)
const total = () => (song ? Math.ceil(song.dur * RATE) : 0)
const kindNow = () => (S.mode === 'stems' ? 'stems' : 'karaoke')
/** ที่เก็บแทร็กของเพลงที่เล่นอยู่ (แยกจากตัวแยกเสียง — ตัวแยกเสียงไปทำเพลงถัดไปได้) */
const cur = () => (song && song.stems) || engine.stems

function setPos(sec) {
  cancelMix()
  startPos = Math.max(0, Math.min(song ? song.dur : 0, sec))
  if (ctx) startCtx = ctx.currentTime
  if (player) player.stopAll()
}

async function openFile(file) {
  await ensureAudio()
  cancelBg()
  stop()
  $('diag').textContent = ''
  $('song').hidden = false
  $('songTitle').textContent = file.name.replace(/\.[^.]+$/, '')
  showPrep('กำลังอ่านไฟล์…', 0, '')
  let buf
  try {
    buf = await ctx.decodeAudioData(await file.arrayBuffer()) // ได้ 44.1 kHz เลย (ตามอัตราของ AudioContext)
  } catch (e) {
    showPrep('', 0, '')
    $('diag').textContent = '⚠ เปิดไฟล์นี้ไม่ได้: ' + (e.message || e)
    return
  }
  const L = buf.getChannelData(0)
  const R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L
  const store = new PcmStore({ rate: RATE, channels: 2, int16: true })
  store.write(0, [L, R])
  song = { title: $('songTitle').textContent, id: 'file:' + file.name + ':' + file.size, dur: buf.duration, fromCache: false, pcm: store }
  startSong(store)
}

/**
 * ลิงก์เพลง: YouTube → เปิดใน Chrome ที่มีส่วนเสริมแยกเสียง (ดาวน์โหลดเสียงจาก YouTube ผิดข้อตกลง แอพจึงไม่โหลดเอง)
 *            ลิงก์ไฟล์เพลงตรง (.mp3 .wav ฯลฯ) → เครื่องยนต์โหลดให้ แล้วแยกในแอพ
 */
const YT_LINK = /^https:\/\/((www|m|music)\.)?youtube\.com\/|^https:\/\/youtu\.be\//i
async function openLink(raw) {
  const url = String(raw || '').trim()
  const msg = (t) => { $('linkMsg').textContent = t }
  if (!url) return msg('วางลิงก์ก่อนครับ')
  if (!/^https?:\/\//i.test(url)) return msg('ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://')
  if (YT_LINK.test(url) || /^https:\/\/(open\.)?spotify\.com\//i.test(url)) return msg('📱 บน iPad แยกเสียงจาก YouTube / YouTube Music / Spotify ไม่ได้ — ผู้ให้บริการไม่อนุญาตให้ดึงเสียง (Spotify เข้ารหัส DRM) · ใช้ไฟล์เพลงในแอปไฟล์ / iCloud แทน หรือใช้ส่วนเสริมบนคอม')
  {
    await ensureAudio()
    msg('⏳ กำลังโหลดไฟล์เพลงจากลิงก์…')
    let r = null
    try { r = await fetch(url, { mode: 'cors' }) } catch { /* เว็บปลายทางไม่อนุญาต */ }
    if (!r || !r.ok) return msg('⚠ เว็บนี้ไม่ให้แอปโหลดไฟล์ตรง — ดาวน์โหลดลงแอปไฟล์ก่อน แล้วกด 📂 เลือกไฟล์เพลง')
    const blob = await r.blob()
    let name = 'เพลงจากลิงก์'
    try { name = decodeURIComponent(new URL(url).pathname.split('/').pop()) || name } catch { /* ใช้ชื่อกลาง */ }
    msg('')
    return openFile(new File([blob], name, { type: blob.type }))
  }
  const post = (path) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) })
  if (YT_LINK.test(url)) {
    const r = await post('/api/open-in-chrome')
    return msg(r.ok
      ? '▶ เปิดเพลงในหน้าต่างแอพแล้ว — กดปุ่ม 🎚 แยกเสียง บนวิดีโอ (เบื้องหลังเป็น Chrome ที่มีส่วนเสริมแยกเสียง · แอพดาวน์โหลดเสียงจาก YouTube เองไม่ได้ เพราะ YouTube ไม่อนุญาต)'
      : 'เปิด Chrome ไม่สำเร็จ: ' + ((await r.json().catch(() => ({}))).error || r.status))
  }
  await ensureAudio()
  msg('⏳ กำลังโหลดไฟล์เพลงจากลิงก์…')
  const r = await post('/api/fetch-audio')
  if (!r.ok) return msg('⚠ ' + ((await r.json().catch(() => ({}))).error || 'โหลดไม่ได้ (' + r.status + ')'))
  const blob = await r.blob()
  let name = 'เพลงจากลิงก์'
  try { name = decodeURIComponent(new URL(url).pathname.split('/').pop()) || name } catch { /* ใช้ชื่อกลาง */ }
  msg('')
  openFile(new File([blob], name, { type: blob.type }))
}

/** เปิดจากคลัง: เสียงร้อง + ดนตรี = ต้นฉบับครบ จึงเล่นได้โดยไม่ต้องมีไฟล์เดิม */
async function openCached(meta) {
  await ensureAudio()
  cancelBg()
  stop()
  $('song').hidden = false
  $('songTitle').textContent = meta.title
  const [id, kind] = meta.key.split('|')
  if (kind !== kindNow()) { S.mode = kind === 'stems' ? 'stems' : 'karaoke'; refresh() }
  song = { title: meta.title, id, dur: meta.duration, fromCache: true }
  engine.setKind(kindNow())
  engine.resetStems()
  const ok = await loadSong(meta.key, engine.stems, meta.duration)
  if (!ok) { $('diag').textContent = '⚠ เปิดเพลงจากคลังไม่ได้'; return }
  song.stems = engine.stems
  engine.ingest.store = new PcmStore({ rate: RATE, channels: 2, int16: true }) // ไม่มีต้นฉบับ (ไม่ต้องแยกอีก)
  engine.duration = meta.duration
  savedKey = meta.key
  setPos(0)
  if (S.autoPlay) play()
}

async function startSong(store) {
  engine.setKind(kindNow())
  engine.resetStems()
  song.stems = engine.stems
  engine.ingest.store = store
  engine.duration = song.dur
  engine.setPlayhead(0, song.dur)
  savedKey = null
  setPos(0)
  // เคยแยกเพลงนี้ไว้แล้ว → โหลดจากคลัง ไม่ต้องแยกใหม่
  const key = songKey(song.id, kindNow(), S.quality)
  if (await loadSong(key, engine.stems, song.dur)) { savedKey = key; song.fromCache = true }
  engine.enabled = true
  if (!song.fromCache) engine.boot('auto') // อยู่ในคลังแล้ว = ไม่ต้องโหลดโมเดล
  if (S.autoPlay) play()
}

function play() {
  if (!song || !ctx) return
  if (pos() >= song.dur - 0.3) setPos(0)
  if (aheadFrom(pos()) < Math.min(START_AHEAD, song.dur - pos() - 0.5) && !doneAll()) { waiting = true; return }
  waiting = false
  playing = true
  startCtx = ctx.currentTime
}
function pause() { cancelMix(); if (playing) startPos = pos(); playing = false; waiting = false; if (player) player.stopAll() }
function stop() { pause(); startPos = 0 }

const aheadFrom = (sec) => { const f = Math.round(sec * RATE); return Math.max(0, cur().reach(f) - f) / RATE }
const doneAll = () => song && cur().has(0, Math.max(1, total() - Math.round(0.6 * RATE)))

// ---------- วงรอบหลัก ----------
function loop() {
  if (!song) return
  const t = pos()
  // ให้ตัวคุมแยกจากตำแหน่งที่เล่นก่อน · ข้างหน้าเสร็จหมดแล้ว → ไปแยกช่วงที่ยังขาด (เช่น ต้นเพลงที่ข้ามไป)
  // กำลังเตรียมโหมดใหม่ → ตัวแยกเสียงทำที่เก็บใหม่ · พอล่วงหน้าแล้วสลับไปฟังแบบใหม่ (ไม่หยุดเพลง)
  const work = song.next || cur()
  if (song.next) {
    const f = Math.round(t * RATE)
    const ready = Math.max(0, song.next.reach(f) - f) / RATE
    if (ready >= Math.min(START_AHEAD, song.dur - t - 0.7) || song.next.has(0, Math.max(1, total() - Math.round(0.6 * RATE)))) {
      song.stems = song.next
      song.next = null
      if (player) player.stopAll() // ตั้งจังหวะใหม่กับที่เก็บใหม่ (ต่อจากตำแหน่งเดิม)
    }
  }
  let scan = t
  if (work.reach(Math.round(t * RATE)) >= total() - RATE) {
    const gap = firstGap(work, total())
    if (gap != null) scan = gap
  }
  if (bg) bgTick()
  else engine.setPlayhead(scan, song.dur)
  if (waiting && (aheadFrom(t) >= Math.min(START_AHEAD, song.dur - t - 0.5) || doneAll())) play()
  if (!player) return
  // ท้ายเพลง ~0.6 วิสุดท้ายมักไม่มีเสียงที่แยก (ความยาวไฟล์ปัดเศษ) → นับว่าจบ ไม่ให้ตัวกันแยกไม่ทันพาย้อนไปต้นเพลง
  if (playing && t >= song.dur - 0.6) {
    if (mix) { player.tick(null, cur()); mixTick(); return } // เพลง A จบระหว่างผสม → เหลือเด็ค B
    pause(); startPos = 0
    if (S.autoNext && queue.length) playNext() // จบเพลง → เพลงถัดไปในคิว
    return
  }
  const r = player.tick(playing ? t : null, cur(), 1.5)
  if (playing && r === 'starved' && !mix) { pause(); waiting = true } // แยกไม่ทัน (เช่น เพิ่งข้ามไปไกล) → หยุดรอแล้วเล่นต่อเอง
  if (mix) mixTick()
  else if (S.dj && playing) djTick(t)
  if (!savedKey && !song.next && doneAll() && cur().channels === 4) {
    savedKey = songKey(song.id, kindNow(), S.quality)
    saveSong(savedKey, cur(), { title: song.title, duration: song.dur }).then(refreshLib).catch(() => {})
  }
  // เพลงนี้แยกครบแล้ว → ตัวแยกเสียงว่าง ไปแยกเพลงถัดไปในคิวไว้ล่วงหน้า
  if (!bg && !bgStarting && !song.next && doneAll()) {
    const next = queue.find((q) => q.status === 'wait')
    if (next && engine.ready) startBg(next)
    else if (next && !engine.sep) engine.boot('auto') // เพลงนี้เปิดจากคลัง (ยังไม่ได้โหลดโมเดล) → โหลดไว้แยกเพลงถัดไป
  }
}

function firstGap(st = cur(), tot = total()) {
  const list = st.filled.list
  if (!list.length || list[0][0] > 0) return 0
  const end = list[0][1]
  return end < tot - RATE ? end / RATE : null
}

// ---------- ดีเจ: ผสมเข้าเพลงถัดไปตามจังหวะ (เด็ค A = เพลงที่เล่นอยู่ · เด็ค B = เพลงแรกในคิวที่แยกเสร็จแล้ว) ----------
let player2 = null // เครื่องเล่นของเด็ค B (ใช้สลับกับ player ตอนผสมเสร็จ)
let mix = null // { item, b, t0, len, style, bPos0 }
let djPreparing = false
const bpmCache = new Map()

async function ensurePlayer2() {
  if (player2) return
  const pitch = new AudioWorkletNode(ctx, 'stem-pitch', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] })
  const stream = new AudioWorkletNode(ctx, 'stem-stream', { numberOfInputs: 0, numberOfOutputs: 6, outputChannelCount: [2, 2, 2, 2, 2, 2] })
  player2 = new StemPlayer(ctx, pitch, stream)
  player2.master.gain.value = 0
}

/** จังหวะของเพลง (จากดนตรีที่ไม่มีเสียงร้อง) — จำไว้ต่อเพลง ไม่คิดซ้ำ */
function bpmOf(st, dur, key) {
  if (key && bpmCache.has(key)) return bpmCache.get(key)
  const chans = st.channels === 4 ? [2, 3] : [0, 1, 2, 3, 4, 5, 8, 9, 10, 11] // ไม่เอาเสียงร้อง
  const r = detectBpm(onsetEnvelope((a, n) => st.read(a, n, chans), Math.ceil(dur * RATE), RATE))
  if (key) bpmCache.set(key, r)
  return r
}

/** เตรียมเด็ค B: อ่านเพลงถัดไปจากคลัง + หาจังหวะ (ทำก่อนถึงช่วงผสม) */
async function prepDeck(item) {
  djPreparing = true
  try {
    const meta = (await listSongs()).find((m) => m.key === item.key)
    if (!meta) return
    const st = new PcmStore({ rate: RATE, channels: meta.channels, int16: true })
    if (!(await loadSong(item.key, st, meta.duration))) return
    const b = bpmOf(st, meta.duration, item.key)
    item.deck = { stems: st, dur: meta.duration, bpm: b.bpm, phase: b.phase }
  } finally { djPreparing = false }
}

const mixLenOf = () => S.djBeats * 60 / ((song && song.bpm && song.bpm.bpm) || 120)

/** ระหว่างเล่น (ยังไม่ผสม): หาจังหวะเพลงนี้ · เตรียมเพลงถัดไป · ถึงเวลาแล้วเริ่มผสม */
function djTick(t) {
  if (song.bpm === undefined && doneAll()) song.bpm = bpmOf(cur(), song.dur, savedKey || song.id)
  const next = queue[0]
  if (!next || next.status !== 'ready') return
  if (!next.deck && !djPreparing && t >= song.dur - 75) prepDeck(next)
  if (next.deck && song.bpm !== undefined && t >= song.dur - 0.6 - mixLenOf() - 0.3) startMix(next)
}

async function startMix(item) {
  if (mix || !song || !item.deck) return
  await ensurePlayer2()
  const t = pos()
  const a = song.bpm || { bpm: 0, phase: 0 }
  const tStart = a.bpm ? nextBeat(t + 0.15, a.bpm, a.phase) : t + 0.15 // เริ่มตรงจังหวะของเพลง A
  const len = Math.max(2, Math.min(mixLenOf(), song.dur - 0.6 - tStart))
  const b = item.deck
  mix = { item, b, t0: ctx.currentTime + (tStart - t), len, style: S.djStyle, bPos0: b.bpm ? b.phase : 0 }
  player2.setPitch(Math.max(-12, Math.min(12, S.key + S.cents / 100)))
}

/** เส้นโค้งการผสม 0→1: ความดังเด็ค A/B · ลดเบส (dB) · เสียงร้อง/ดนตรีแยกกัน */
function mixCurve(x, style) {
  const cs = (u) => Math.cos(Math.min(1, Math.max(0, u)) * Math.PI / 2)
  const sn = (u) => Math.sin(Math.min(1, Math.max(0, u)) * Math.PI / 2)
  const step = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u) }
  if (style === 'bass') {
    // B ค่อยๆ ดังขึ้นแบบไม่มีเบส → กลางช่วงสลับเบส (A ตัดเบส B ได้เบส) → A ค่อยๆ หายไป
    const sw = step((x - 0.45) / 0.1)
    return { aVol: cs((x - 0.6) / 0.4), bVol: sn(x / 0.4), aLow: -30 * sw, bLow: -30 * (1 - sw), aVoc: 1, aMus: 1, bVoc: 1, bMus: 1 }
  }
  if (style === 'acapella') {
    // เสียงร้อง A ลอยอยู่บนดนตรีของ B แล้วท้ายช่วงเสียงร้อง B ค่อยเข้ามาแทน
    return { aVol: 1, bVol: 1, aLow: 0, bLow: 0, aVoc: cs((x - 0.8) / 0.2), aMus: cs(x / 0.6), bVoc: sn((x - 0.8) / 0.2), bMus: sn(x / 0.6) }
  }
  return { aVol: cs(x), bVol: sn(x), aLow: 0, bLow: 0, aVoc: 1, aMus: 1, bVoc: 1, bMus: 1 }
}

function deckGains(pl, vol, low, voc, mus) {
  const tc = 0.02, now = ctx.currentTime
  pl.master.gain.setTargetAtTime(vol * S.volume / 100, now, tc)
  pl.setStemGains(stemGains().map((v, i) => v * (STEMS[i] === 'vocals' ? voc : mus)))
  pl.setEq(S.eq.db.map((v, i) => (i === 0 ? v + low : v)))
}

function mixTick() {
  const now = ctx.currentTime
  const x = (now - mix.t0) / mix.len
  player2.tick(x < 0 ? null : mix.bPos0 + (now - mix.t0), mix.b.stems, 1.5)
  const c = mixCurve(Math.min(1, Math.max(0, x)), mix.style)
  deckGains(player, c.aVol, c.aLow, c.aVoc, c.aMus)
  deckGains(player2, x < 0 ? 0 : c.bVol, c.bLow, c.bVoc, c.bMus)
  if (x >= 1) finishMix()
}

/** ผสมเสร็จ → เด็ค B เป็นเพลงหลัก (สลับเครื่องเล่น) */
function finishMix() {
  const { item, b } = mix
  const posB = mix.bPos0 + (ctx.currentTime - mix.t0)
  mix = null
  player.stopAll()
  ;[player, player2] = [player2, player]
  player2.master.gain.setTargetAtTime(0, ctx.currentTime, 0.02)
  queue = queue.filter((q) => q !== item)
  song = { title: item.title, id: item.id, dur: b.dur, fromCache: true, stems: b.stems, bpm: { bpm: b.bpm, phase: b.phase } }
  savedKey = item.key
  $('songTitle').textContent = item.title
  startPos = posB
  startCtx = ctx.currentTime
  playing = true
  waiting = false
  applyAudio()
  renderQueue()
}

function cancelMix() {
  if (!mix) return
  mix = null
  if (player2) { player2.stopAll(); player2.master.gain.setTargetAtTime(0, ctx.currentTime, 0.02) }
  applyAudio()
}

function paintDj() {
  const nx = queue[0]
  let st = 'ปิดอยู่'
  if (mix) st = 'กำลังผสม ' + Math.round(Math.min(1, Math.max(0, (ctx.currentTime - mix.t0) / mix.len)) * 100) + '%'
  else if (S.dj && !nx) st = 'เพิ่มเพลงเข้าคิวก่อน'
  else if (S.dj && nx.status !== 'ready') st = 'รอเพลงถัดไปแยกเสร็จ'
  else if (S.dj && song) st = 'จะผสมในอีก ' + Math.max(0, Math.round(song.dur - 0.6 - mixLenOf() - pos())) + ' วิ'
  $('djState').textContent = st
  const a = song && song.bpm
  $('djA').textContent = song ? song.title : '–'
  $('djAbpm').textContent = a && a.bpm ? a.bpm.toFixed(1) + ' BPM' : song && !doneAll() ? 'รอแยกครบ' : '–'
  const b = mix ? mix.b : nx && nx.deck
  $('djB').textContent = mix ? mix.item.title : nx ? nx.title : '–'
  $('djBbpm').textContent = b && b.bpm ? b.bpm.toFixed(1) + ' BPM' : '–'
  const x = mix ? Math.min(1, Math.max(0, (ctx.currentTime - mix.t0) / mix.len)) : 0
  $('djFader').style.left = x * 100 + '%'
  $('btnMixNow').disabled = !!mix || !nx || nx.status !== 'ready' || !song
}

// ---------- คิวเพลงถัดไป: แยกล่วงหน้าเบื้องหลัง ----------
let queue = [] // { uid, id, file, title, dur, status: 'wait' | 'work' | 'ready' | 'error', pct, key, stems, pcm }
let bg = null // เพลงในคิวที่กำลังแยกเบื้องหลัง
let bgStarting = false
let uidN = 0

async function enqueue(files) {
  for (const file of files) {
    const id = 'file:' + file.name + ':' + file.size
    const item = { uid: ++uidN, id, file, title: file.name.replace(/\.[^.]+$/, ''), dur: 0, status: 'wait', pct: 0, key: null }
    const key = songKey(id, kindNow(), S.quality)
    if (await hasSong(key)) { item.status = 'ready'; item.key = key; item.pct = 100 }
    queue.push(item)
  }
  renderQueue()
}

async function startBg(item) {
  bgStarting = true
  try {
    await ensureAudio()
    const buf = await ctx.decodeAudioData(await item.file.arrayBuffer())
    if (!queue.includes(item) || !song || !doneAll()) return // ระหว่างอ่านไฟล์ผู้ใช้เปลี่ยนเพลง/ลบออกจากคิว
    const L = buf.getChannelData(0)
    const R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L
    const store = new PcmStore({ rate: RATE, channels: 2, int16: true })
    store.write(0, [L, R])
    item.dur = buf.duration
    item.pcm = store
    engine.resetStems() // ที่เก็บของเพลงที่เล่นอยู่ (song.stems) ยังอยู่ครบ — ตัวแยกเสียงได้ที่เก็บใหม่ไว้ทำเพลงถัดไป
    item.stems = engine.stems
    engine.ingest.store = store
    engine.duration = item.dur
    engine.setPlayhead(0, item.dur)
    engine.enabled = true
    item.status = 'work'
    bg = item
  } catch (e) {
    item.status = 'error'
    item.err = String(e && e.message || e)
  } finally {
    bgStarting = false
    renderQueue()
  }
}

/** แยกเพลงถัดไปเบื้องหลัง: ไล่ช่วงที่ยังขาด · ครบแล้วบันทึกลงคลัง แล้วปล่อยตัวแยกเสียงให้ว่าง */
function bgTick() {
  const tot = Math.ceil(bg.dur * RATE)
  const gap = firstGap(bg.stems, tot)
  let done = 0
  for (const [a, b] of bg.stems.filled.list) done += Math.max(0, Math.min(b, tot) - Math.max(0, a))
  bg.pct = tot ? Math.min(100, (done / tot) * 100) : 0
  if (gap != null) { engine.setPlayhead(gap, bg.dur); return }
  // ครบทั้งเพลง
  const item = bg
  bg = null
  item.key = songKey(item.id, kindNow(), S.quality)
  const stems = item.stems
  saveSong(item.key, stems, { title: item.title, duration: item.dur })
    .then(() => { item.status = 'ready'; item.pct = 100; item.stems = null; item.pcm = null; refreshLib(); renderQueue() })
    .catch((e) => { item.status = 'error'; item.err = String(e && e.message || e); renderQueue() })
  // ตัวแยกเสียงว่าง (ไม่มีงาน) จนกว่าจะมีเพลงถัดไป
  engine.resetStems()
  engine.enabled = false // ไม่มีงานค้าง — ไม่ให้ตัวแยกเสียงวิ่งหางาน
  renderQueue()
}

/** ยกเลิกงานเบื้องหลัง (เปลี่ยนเพลง/ตั้งค่า) — เพลงนั้นกลับไปรอคิว */
function cancelBg() {
  if (!bg) return
  bg.status = 'wait'; bg.pct = 0; bg.stems = null; bg.pcm = null
  bg = null
  engine.resetStems()
  if (song && song.pcm && !doneAll()) { engine.ingest.store = song.pcm; engine.duration = song.dur; engine.enabled = true }
  else engine.enabled = false
  renderQueue()
}

/** เล่นเพลงถัดไป (ตัวแรกในคิว หรือที่เลือก) */
async function playNext(item = queue[0]) {
  if (!item) return
  cancelMix()
  queue = queue.filter((q) => q !== item)
  renderQueue()
  await ensureAudio()
  if (item === bg) {
    // กำลังแยกเบื้องหลังอยู่ → เปลี่ยนเป็นเพลงหลัก แยกต่อจากที่ทำไว้
    bg = null
    stop()
    song = { title: item.title, id: item.id, dur: item.dur, fromCache: false, stems: item.stems, pcm: item.pcm }
    savedKey = null
    $('songTitle').textContent = item.title
    setPos(0)
    if (S.autoPlay) play()
    return
  }
  if (item.status === 'ready') {
    // แยกไว้แล้ว → อ่านจากคลังใส่ที่เก็บของตัวเอง เล่นได้ทันที (ไม่รบกวนงานเบื้องหลังของเพลงอื่น)
    stop()
    const st = new PcmStore({ rate: RATE, channels: kindNow() === 'stems' ? 12 : 4, int16: true })
    const meta = (await listSongs()).find((m) => m.key === item.key)
    if (meta && await loadSong(item.key, st, meta.duration)) {
      song = { title: item.title, id: item.id, dur: meta.duration, fromCache: true, stems: st }
      savedKey = item.key
      $('song').hidden = false
      $('songTitle').textContent = item.title
      setPos(0)
      play()
      return
    }
  }
  openFile(item.file) // ยังไม่ได้แยก → เปิดแบบปกติ
}

function renderQueue() {
  const box = $('queue')
  if (!box) return
  $('queueCount').textContent = queue.length ? queue.length + ' เพลง' : ''
  box.innerHTML = queue.length ? '' : '<div class="lib-empty">เพิ่มเพลงเข้าคิว — ระหว่างเพลงนี้เล่น ระบบจะแยกเสียงเพลงถัดไปไว้ให้ จบแล้วเล่นต่อทันที</div>'
  queue.forEach((q, i) => {
    const row = document.createElement('div')
    row.className = 'q-item ' + q.status
    const icon = q.status === 'ready' ? '✅' : q.status === 'work' ? '⚙' : q.status === 'error' ? '⚠' : '⏳'
    const sp = engine.speed()
    const eta = q.status === 'work' && sp && q.dur ? Math.max(1, Math.ceil(((100 - q.pct) / 100) * q.dur / sp)) : 0
    const txt = q.status === 'ready' ? 'พร้อมเล่นทันที' : q.status === 'work' ? 'กำลังแยก ' + Math.round(q.pct) + '%' + (eta ? ' · อีก ~' + eta + ' วิ · เร็ว ' + sp.toFixed(1) + '×' : '') : q.status === 'error' ? 'เปิดไม่ได้' : (i === 0 ? 'ถัดไป · ' : '') + 'รอคิว'
    row.innerHTML = '<div class="q-thumb"><span class="q-n"></span><span class="q-ico"></span><div class="q-bar"><i></i></div></div>' +
      '<div class="q-meta"><b></b><small></small></div><button title="เล่นเลย">▶</button><button title="เอาออกจากคิว">✕</button>'
    row.querySelector('.q-n').textContent = i + 1
    row.querySelector('.q-ico').textContent = icon
    row.querySelector('.q-bar i').style.width = (q.status === 'ready' ? 100 : q.pct) + '%'
    row.querySelector('b').textContent = q.title
    row.querySelector('small').textContent = txt + (q.dur ? ' · ' + fmt(q.dur) : '')
    const [bPlay, bDel] = row.querySelectorAll('button')
    bPlay.addEventListener('click', () => playNext(q))
    bDel.addEventListener('click', () => { if (q === bg) cancelBg(); queue = queue.filter((x) => x !== q); renderQueue() })
    box.appendChild(row)
  })
}

// ---------- หน้าจอ ----------
const fmt = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
function showPrep(title, pct, eta) {
  $('prep').hidden = !title
  if (!title) return
  $('prepTitle').textContent = title
  $('prepPct').textContent = Math.round(pct) + '%'
  $('prepBar').style.width = Math.min(100, pct) + '%'
  $('prepEta').textContent = eta
}

function paint() {
  const L = engine.load
  const chip = $('engineChip')
  chip.className = 'engine-chip ' + (engine.backend === 'directml' ? 'ok' : engine.backend ? 'warn' : '')
  if (!navigator.gpu || L.phase === 'nogpu') { chip.className = 'engine-chip warn'; chip.textContent = '⚠ ไม่มี WebGPU — ต้อง iPadOS 26 ขึ้นไป'; } else
  chip.textContent = engine.backend === 'directml' ? '⚡ เครื่องยนต์เสริม (DirectML)' : engine.backend === 'webgpu' ? '⚡ การ์ดจอ (WebGPU)' : engine.backend === 'wasm' ? 'CPU (ช้า)' : L.phase === 'download' || L.phase === 'compile' ? 'กำลังโหลดโมเดล…' : 'พร้อม'
  if (!song) return
  const t = pos()
  const tot = total()
  // ความคืบหน้าการแยก
  let done = 0
  for (const [a, b] of cur().filled.list) done += Math.max(0, Math.min(b, tot) - Math.max(0, a))
  const frac = tot ? Math.min(1, done / tot) : 0
  if (bg) renderQueue() // อัปเดต % / เวลาที่เหลือของเพลงที่แยกล่วงหน้า
  if (song.next) {
    const f = Math.round(t * RATE)
    const ready = Math.max(0, song.next.reach(f) - f) / RATE
    showPrep('⏳ กำลังเตรียมโหมดใหม่ — ฟังแบบเดิมไปก่อน ไม่ต้องหยุดเพลง', Math.min(100, (ready / START_AHEAD) * 100), !engine.ready ? (L.phase === 'compile' ? 'อุ่นการ์ดจอ…' : 'โหลดโมเดล…') : 'แยกแบบใหม่ล่วงหน้าแล้ว ' + Math.floor(ready) + ' วิ (ครบ ' + START_AHEAD + ' วิ สลับเอง)')
  } else if (frac >= 0.995 || song.fromCache && frac > 0.9) showPrep('', 0, '')
  else if (!engine.ready) showPrep('⏳ กำลังเตรียมโมเดล', 3, L.phase === 'compile' ? 'อุ่นการ์ดจอ…' : 'โหลดโมเดล…')
  else {
    const sp = engine.speed() || (kindNow() === 'karaoke' ? 2.5 : 1.5)
    const eta = ((1 - frac) * song.dur) / sp
    showPrep(waiting ? '⏳ กำลังแยกเสียง จะเล่นเองเมื่อพร้อม' : '⏳ กำลังแยกเสียงทั้งเพลง', frac * 100, 'แยกแล้ว ' + fmt(done / RATE) + ' / ' + fmt(song.dur) + ' · อีกประมาณ ' + Math.max(1, Math.ceil(eta)) + ' วิ · เร็ว ' + sp.toFixed(1) + '×')
  }
  $('seekDone').style.width = frac * 100 + '%'
  $('seekPos').style.width = (song.dur ? (t / song.dur) * 100 : 0) + '%'
  $('tNow').textContent = fmt(t)
  $('tDur').textContent = fmt(song.dur)
  $('tState').textContent = waiting ? 'รอแยกเสียง…' : playing ? 'กำลังเล่น' : 'หยุด'
  $('btnPlay').textContent = playing || waiting ? '⏸' : '▶'
  $('disc').classList.toggle('spin', playing)
  $('btnSaveMix').disabled = $('btnSaveVoc').disabled = !doneAll()
  paintChords()
  paintDj()
  if (player) $('diag').textContent = `ตรวจอาการ: ซิงค์ใหม่ ${player.resyncs || 0} · เสียงขาด ${player.underruns || 0}` + (engine.cacheMode ? ' · ' + engine.cacheMode : '')
}

// ---------- ปุ่มและแถบปรับ (เหมือนแผงส่วนเสริม) ----------
function paintRange(el) {
  const min = Number(el.min), max = Number(el.max), v = Number(el.value)
  el.style.setProperty('--p', ((v - min) / (max - min)) * 100 + '%')
}
function stemGains() {
  if (S.mode === 'karaoke') {
    const v = S.karaoke.vocals / 100, m = S.karaoke.music / 100
    return STEMS.map((name) => (name === 'vocals' ? v : m))
  }
  const g = new Array(6).fill(0)
  const anySolo = S.stems.solo.some(Boolean)
  STEM_UI.forEach((st, i) => { g[st.idx] = (anySolo ? S.stems.solo[i] : !S.stems.mute[i]) ? S.stems.gain[i] / 100 : 0 })
  return g
}
function applyAudio() {
  if (!player) return
  player.setStemGains(stemGains())
  player.setPitch(Math.max(-12, Math.min(12, S.key + S.cents / 100)))
  player.setEq(S.eq.db)
  player.master.gain.setTargetAtTime(S.volume / 100, ctx.currentTime, 0.03)
}

function buildUi() {
  const box = $('stemRows')
  STEM_UI.forEach((st, i) => {
    const row = document.createElement('div')
    row.className = 'row'
    row.innerHTML = `<span class="sw" style="--c:${st.color}"></span><label>${st.name}</label><input type="range" min="0" max="150" step="1" style="--c:${st.color}"><output></output><button class="ms m" title="ปิดแทรค">M</button><button class="ms s" title="ฟังแทรคเดียว">S</button>`
    const range = row.querySelector('input')
    range.addEventListener('input', () => { S.stems.gain[i] = Number(range.value); refresh() })
    row.querySelector('.m').addEventListener('click', () => { S.stems.mute[i] = !S.stems.mute[i]; refresh() })
    row.querySelector('.s').addEventListener('click', () => { S.stems.solo[i] = !S.stems.solo[i]; refresh() })
    row._ui = { range, out: row.querySelector('output'), bm: row.querySelector('.m'), bs: row.querySelector('.s') }
    box.appendChild(row)
  })
  EQ_PRESETS.forEach((p) => {
    const b = document.createElement('button')
    b.className = 'chip'
    b.dataset.k = p.key
    b.textContent = p.name
    b.addEventListener('click', () => { S.eq.preset = p.key; if (p.db) S.eq.db = p.db.slice(); refresh() })
    $('eqPresets').appendChild(b)
  })
  EQ_BANDS.forEach((band, i) => {
    const d = document.createElement('div')
    d.className = 'band'
    d.innerHTML = `<output></output><input type="range" min="-12" max="12" step="1"><label>${band.label}</label><small>${band.f >= 1000 ? band.f / 1000 + 'k' : band.f}</small>`
    d.querySelector('input').addEventListener('input', (e) => { S.eq.db[i] = Number(e.target.value); S.eq.preset = 'custom'; refresh() })
    $('eqBands').appendChild(d)
  })
}

function refresh() {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.mode === S.mode))
  $('paneKaraoke').hidden = S.mode !== 'karaoke'
  $('paneStems').hidden = S.mode !== 'stems'
  document.querySelectorAll('#karaokePresets .chip').forEach((c) => c.classList.toggle('on', c.dataset.k === S.karaoke.preset))
  for (const [id, k] of [['kVocals', 'vocals'], ['kMusic', 'music']]) { $(id).value = S.karaoke[k]; $(id + 'Out').textContent = S.karaoke[k] + '%'; paintRange($(id)) }
  $('kVocals').style.setProperty('--c', '#f472b6')
  const anySolo = S.stems.solo.some(Boolean)
  ;[...$('stemRows').children].forEach((row, i) => {
    const u = row._ui
    u.range.value = S.stems.gain[i]; u.out.textContent = S.stems.gain[i] + '%'; paintRange(u.range)
    u.bm.classList.toggle('on', S.stems.mute[i]); u.bs.classList.toggle('on', S.stems.solo[i])
    row.classList.toggle('off', anySolo ? !S.stems.solo[i] : S.stems.mute[i])
  })
  $('keyVal').textContent = (S.key > 0 ? '+' : '') + S.key + (S.cents ? (S.cents > 0 ? ' +' : ' ') + S.cents + '¢' : '')
  $('keyHint').textContent = !S.key && !S.cents ? 'คีย์เดิม' : (S.key + S.cents / 100 > 0 ? 'สูงขึ้น ' : 'ต่ำลง ') + Math.abs(S.key + S.cents / 100).toFixed(2) + ' ครึ่งเสียง'
  for (const [id, v, txt] of [['volume', S.volume, String(S.volume)], ['cents', S.cents, (S.cents > 0 ? '+' : '') + S.cents + ' เซนต์']]) { $(id).value = v; $(id + 'Out').textContent = txt; paintRange($(id)) }
  document.querySelectorAll('#eqPresets .chip').forEach((c) => c.classList.toggle('on', c.dataset.k === S.eq.preset))
  $('eqName').textContent = EQ_PRESETS.find((p) => p.key === S.eq.preset)?.name || ''
  ;[...$('eqBands').children].forEach((d, i) => { const r = d.querySelector('input'); r.value = S.eq.db[i]; paintRange(r); d.querySelector('output').textContent = (S.eq.db[i] > 0 ? '+' : '') + S.eq.db[i] })
  document.querySelectorAll('#qualitySeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === S.quality))
  $('qualityHint').textContent = QUALITY_HINT[S.quality] || ''
  $('autoPlay').checked = S.autoPlay
  // เปลี่ยนโมเดล/ความละเอียด → แยกเพลงที่เปิดอยู่ใหม่ (ถ้าไม่มีในคลัง)
  const kindChanged = engine.kind !== kindNow()
  const qChanged = engine.overlap !== (QUALITY[S.quality] ?? QUALITY.fine) || engine.denoise !== (S.quality === 'max')
  if (kindChanged || qChanged) { cancelBg(); cancelMix() }
  engine.denoise = S.quality === 'max'
  engine.setOverlap(QUALITY[S.quality] ?? QUALITY.fine)
  if (kindChanged) engine.setKind(kindNow())
  if ((kindChanged || qChanged) && song && song.pcm) {
    // สลับโหมด/ความละเอียดแบบไม่สะดุด: เล่นแทรคแบบเดิมต่อไป ระหว่างนั้นแยกแบบใหม่ใส่ที่เก็บใหม่ (song.next)
    // แยกล่วงหน้าพอแล้วค่อยสลับไปฟังแบบใหม่ · กดสลับรัวๆ = ตัวแยกเสียงรอให้นิ่งก่อนค่อยโหลดโมเดล
    if (!kindChanged || engine.stems === song.stems) engine.resetStems()
    engine.ingest.store = song.pcm
    engine.duration = song.dur
    engine.enabled = true
    song.next = engine.stems
    savedKey = null
    const key = songKey(song.id, kindNow(), S.quality)
    const target = song.next
    loadSong(key, target, song.dur).then((ok) => {
      if (!ok || !song || song.next !== target) return
      savedKey = key
      // แบบนี้เคยแยกไว้แล้ว (อยู่ในคลัง) → ไม่ต้องโหลดโมเดลเลย ประหยัดการ์ดจอ/RAM (เว้นมีเพลงในคิวรอแยก)
      if (!queue.some((q) => q.status === 'wait') && !engine.sep) { engine.pendingBoot = false; engine.load = { got: 0, total: 1, phase: 'idle' } }
    })
    // เพลงนี้เปิดจากคลัง (ยังไม่ได้โหลดโมเดล) → โหลดหลังเลือกนิ่ง 0.7 วิ (กดสลับรัวๆ ไม่โหลดทุกครั้ง)
    if (!engine.sep) { engine.prefer = engine.prefer || 'auto'; engine.pendingBoot = true; engine.kindAt = performance.now(); engine.bootWhenSettled() }
  }
  $('autoNext').checked = S.autoNext
  $('djOn').checked = S.dj
  document.querySelectorAll('#djStyle button').forEach((b) => b.classList.toggle('on', b.dataset.v === S.djStyle))
  document.querySelectorAll('#djBeats button').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === S.djBeats))
  applyAudio()
  save()
}

function bind() {
  $('btnOpen').addEventListener('click', () => $('file').click())
  $('btnLink').addEventListener('click', () => openLink($('link').value))
  $('link').addEventListener('keydown', (e) => { if (e.key === 'Enter') openLink($('link').value) })
  $('file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) openFile(f); e.target.value = '' })
  const drop = $('drop')
  for (const ev of ['dragenter', 'dragover']) document.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over') })
  for (const ev of ['dragleave', 'drop']) document.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over') })
  document.addEventListener('drop', (e) => {
    const files = [...e.dataTransfer.files].filter((f) => /^audio\//.test(f.type) || /\.(mp3|wav|m4a|flac|ogg|aac)$/i.test(f.name))
    if (!files.length) return
    // ยังไม่มีเพลง → เปิดไฟล์แรก ที่เหลือเข้าคิว · มีเพลงอยู่แล้ว → เข้าคิวทั้งหมด
    if (!song) { openFile(files[0]); enqueue(files.slice(1)) } else enqueue(files)
  })
  $('btnQueue').addEventListener('click', () => $('qfile').click())
  $('qfile').addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; if (!song && fs.length) { openFile(fs[0]); enqueue(fs.slice(1)) } else enqueue(fs) })
  $('btnNext').addEventListener('click', () => playNext())
  $('autoNext').addEventListener('change', (e) => { S.autoNext = e.target.checked; save() })
  $('djOn').addEventListener('change', (e) => { S.dj = e.target.checked; if (!S.dj) cancelMix(); refresh() })
  document.querySelectorAll('#djStyle button').forEach((b) => b.addEventListener('click', () => { S.djStyle = b.dataset.v; refresh() }))
  document.querySelectorAll('#djBeats button').forEach((b) => b.addEventListener('click', () => { S.djBeats = Number(b.dataset.v); refresh() }))
  $('btnMixNow').addEventListener('click', async () => {
    const nx = queue[0]
    if (!nx || nx.status !== 'ready' || !song) return
    if (!playing) { await ensureAudio(); play() }
    if (song.bpm === undefined && doneAll()) song.bpm = bpmOf(cur(), song.dur, savedKey || song.id)
    if (!nx.deck) await prepDeck(nx)
    startMix(nx)
  })
  $('btnPlay').addEventListener('click', async () => { await ensureAudio(); playing || waiting ? pause() : play() })
  $('btnBack').addEventListener('click', () => { const was = playing; setPos(pos() - 10); if (was) { playing = false; play() } })
  $('btnFwd').addEventListener('click', () => { const was = playing; setPos(pos() + 10); if (was) { playing = false; play() } })
  $('seek').addEventListener('click', (e) => {
    if (!song) return
    const r = e.currentTarget.getBoundingClientRect()
    const was = playing || waiting
    setPos(((e.clientX - r.left) / r.width) * song.dur)
    if (was) { playing = false; play() }
  })
  document.addEventListener('keydown', (e) => { if (e.code === 'Space' && e.target.tagName !== 'INPUT') { e.preventDefault(); $('btnPlay').click() } })
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => { S.mode = t.dataset.mode; refresh() }))
  document.querySelectorAll('#karaokePresets .chip').forEach((c) => c.addEventListener('click', () => { S.karaoke.preset = c.dataset.k; [S.karaoke.vocals, S.karaoke.music] = KARAOKE[c.dataset.k]; refresh() }))
  const matchK = () => Object.entries(KARAOKE).find(([, [v, m]]) => v === S.karaoke.vocals && m === S.karaoke.music)?.[0] || 'custom'
  $('kVocals').addEventListener('input', (e) => { S.karaoke.vocals = Number(e.target.value); S.karaoke.preset = matchK(); refresh() })
  $('kMusic').addEventListener('input', (e) => { S.karaoke.music = Number(e.target.value); S.karaoke.preset = matchK(); refresh() })
  $('keyDown').addEventListener('click', () => { S.key = Math.max(-12, S.key - 1); refresh() })
  $('keyUp').addEventListener('click', () => { S.key = Math.min(12, S.key + 1); refresh() })
  $('keyReset').addEventListener('click', () => { S.key = 0; S.cents = 0; refresh() })
  $('volume').addEventListener('input', (e) => { S.volume = Number(e.target.value); refresh() })
  $('cents').addEventListener('input', (e) => { S.cents = Number(e.target.value); refresh() })
  document.querySelectorAll('#qualitySeg button').forEach((b) => b.addEventListener('click', () => { S.quality = b.dataset.v; refresh() }))
  $('autoPlay').addEventListener('change', (e) => { S.autoPlay = e.target.checked; save() })
  $('btnSaveMix').addEventListener('click', () => saveWav(stemGains(), 'ตามที่ปรับ'))
  $('btnSaveVoc').addEventListener('click', () => saveWav(STEMS.map((n) => (n === 'vocals' ? 1 : 0)), 'เสียงร้อง'))
}

// ---------- คอร์ด (คำนวณในเธรดแยก) ----------
const CH_STEP = 0.5
let chordLine = new Map()
let chordGen = -1
let chordWorker = null
let chordBusy = false
function musicMono(start, n) {
  const st = cur()
  if (!st.has(start, n)) return null
  const planes = st.read(start, n, st.channels === 4 ? [2, 3] : [2, 3, 4, 5, 8, 9, 10, 11])
  const out = new Float32Array(n)
  for (const p of planes) for (let i = 0; i < n; i++) out[i] += p[i]
  return out
}
function chordTick() {
  if (!song || chordBusy) return
  if (chordGen !== engine.gen) { chordLine = new Map(); chordGen = engine.gen }
  if (!chordWorker) {
    chordWorker = new Worker(new URL('./worker/chords.worker.js', import.meta.url), { type: 'module' })
    chordWorker.onmessage = (e) => { chordBusy = false; chordLine.set(e.data.k, e.data.chord) }
  }
  const t = pos()
  for (let k = Math.floor(t / CH_STEP); k < Math.floor((t + 12) / CH_STEP); k++) {
    if (chordLine.has(k)) continue
    const half = Math.round(0.3 * RATE) + 8192
    const data = musicMono(Math.round(k * CH_STEP * RATE) - half, 2 * half)
    if (!data) return
    chordBusy = true
    chordWorker.postMessage({ k, data, center: half }, [data.buffer])
    return
  }
}
const basic = (c) => (c ? { root: c.root, suffix: /^m(?!aj)/.test(c.suffix) ? 'm' : '' } : null)
const same = (a, b) => !!a && !!b && a.root === b.root && a.suffix === b.suffix
function stableAt(k) {
  const v = [chordLine.get(k - 1), chordLine.get(k), chordLine.get(k + 1)].map(basic)
  if (same(v[0], v[1]) || same(v[1], v[2])) return v[1]
  if (same(v[0], v[2])) return v[0]
  return v[1]
}
function paintChords() {
  $('chordCard').hidden = !song
  const t = pos()
  const k0 = Math.floor(t / CH_STEP)
  const now = stableAt(k0)
  let next = null, inSec = 0
  for (let k = k0 + 1; k < k0 + 24; k++) {
    if (chordLine.get(k + 1) === undefined) break
    const a = basic(chordLine.get(k)), b = basic(chordLine.get(k + 1))
    if (a && same(a, b) && !same(a, now)) { next = a; inSec = k * CH_STEP - t; break }
  }
  const shift = S.key + S.cents / 100
  $('chordNow').textContent = now ? transposeName(now, shift) : '–'
  $('chordNext').textContent = next ? transposeName(next, shift) : '–'
  $('chordIn').textContent = next ? 'อีก ' + Math.max(0, inSec).toFixed(1) + ' วิ' : ''
}

// ---------- บันทึก WAV ทั้งเพลง ----------
function saveWav(g, tag) {
  if (!song) return
  const n = total()
  const planes = cur().read(0, n)
  const routes = planes.length === 4 ? [[3, 0], [2, 2]] : [0, 1, 2, 3, 4, 5].map((s) => [s, s * 2])
  const L = new Float32Array(n), R = new Float32Array(n)
  for (const [s, p] of routes) {
    if (!g[s]) continue
    const l = planes[p], r = planes[p + 1]
    for (let i = 0; i < n; i++) { L[i] += l[i] * g[s]; R[i] += r[i] * g[s] }
  }
  const buf = new ArrayBuffer(44 + n * 4)
  const v = new DataView(buf)
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVE'); w(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true)
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true)
  w(36, 'data'); v.setUint32(40, n * 4, true)
  let o = 44
  for (let i = 0; i < n; i++) {
    v.setInt16(o, Math.max(-1, Math.min(1, L[i])) * 32767, true)
    v.setInt16(o + 2, Math.max(-1, Math.min(1, R[i])) * 32767, true)
    o += 4
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))
  a.download = song.title.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60) + ' (' + tag + ').wav'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

// ---------- คลังเพลง ----------
async function refreshLib() {
  const all = await listSongs()
  $('libCount').textContent = all.length ? all.length + ' เพลง' : ''
  const box = $('lib')
  box.innerHTML = all.length ? '' : '<div class="lib-empty">แยกเพลงครบทั้งเพลงแล้วจะบันทึกมาไว้ตรงนี้ เปิดซ้ำได้ทันที</div>'
  for (const m of all) {
    const row = document.createElement('div')
    row.className = 'lib-item'
    row.innerHTML = `<b></b><small>${fmt(m.duration)}</small><button title="เล่น">▶</button><button title="ลบจากคลัง">✕</button>`
    row.querySelector('b').textContent = m.title
    const [bPlay, bDel] = row.querySelectorAll('button')
    bPlay.addEventListener('click', () => openCached(m))
    bDel.addEventListener('click', async () => { await removeSong(m.key); refreshLib() })
    box.appendChild(row)
  }
}

buildUi()
bind()
refresh()
refreshLib()
renderQueue()
setInterval(loop, 50)
setInterval(paint, 250)
setInterval(chordTick, 120)
window.__app = { engine, get player() { return player }, get song() { return song }, get queue() { return queue }, get bg() { return bg }, get mix() { return mix }, get player2() { return player2 }, pos, play, pause, openFile, enqueue, playNext } // ไว้ตรวจตอนทดสอบ

