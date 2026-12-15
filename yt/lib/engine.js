// หัวใจของการแยกเสียง: ดูตำแหน่งที่เล่น → เลือกช่วงถัดไป → ส่งให้โมเดล → iSTFT → เก็บแทร็กที่แยกแล้ว
import { Ingest } from './ingest.js'
import { PcmStore, readForResample } from './pcm-store.js'
import { ChunkPlanner } from './planner.js'
import { SEG } from './istft.js'
import { MDX } from './mdx.js'

export const RATE = 44100

/**
 * ชนิดโมเดล: ความยาวผลต่อช่วง (N), อินพุตเริ่มก่อนผลกี่เฟรม (inOffset), ยาวเท่าไร (inLen), จำนวนเส้นเสียงที่ได้ (parts)
 *   karaoke: MDX-Net — ผล 4 เส้น [ร้องซ้าย, ร้องขวา, ดนตรีซ้าย, ดนตรีขวา]
 *   stems:   HTDemucs — ผล 12 เส้น (6 แทร็ก × 2 ช่อง)
 */
export const KINDS = {
  karaoke: { N: MDX.GEN, inOffset: -MDX.TRIM, inLen: MDX.CHUNK, parts: 4 },
  stems: { N: SEG, inOffset: 0, inLen: SEG, parts: 12 },
}
// เก็บแทร็กที่แยกแล้วไว้ข้างหลังตำแหน่งที่เล่นกี่วินาที (ย้อนเพลงในช่วงนี้เล่นต่อได้ทันที ไม่ต้องแยกใหม่)
// คาราโอเกะ 4 เส้น 16 บิต ≈ 0.35 MB/วิ → เก็บทั้งเพลง (4–5 นาที ≈ 80–100 MB เป็น "แรมสำรอง" ของเพลงนี้ เปลี่ยนเพลงคืนทันที)
// 6 แทร็ก 12 เส้น ≈ 1 MB/วิ จึงเก็บสั้นกว่า
const KEEP_BEHIND = { karaoke: Infinity, stems: 25 }
const SONG_HOLD_MS = 1500 // เปลี่ยนเพลง: ให้ YouTube เริ่มวิดีโอใหม่ให้เสร็จก่อน ค่อยใช้การ์ดจอ (ไม่ชนกันจนเครื่องค้าง)
const SEEK_HOLD_MS = 700 // หลังเลื่อนเพลง รอให้ YouTube โหลดวิดีโอก่อน ค่อยเริ่มงานหนัก (ลากแถบซ้ำๆ = ทำครั้งเดียวตอนหยุด)
// แยกล่วงหน้าแค่พอดี: ถึงเพดานแล้วพักการ์ดจอ · เหลือต่ำกว่าครึ่งเพดานค่อยทำต่อ (วิดีโอ/เครื่องได้หายใจ)
// ตอน "เตรียมก่อนเล่น" แผงจะยกเพดานให้สูงขึ้น (aheadHigh) เพื่อแยกเผื่อไว้ยาวๆ ระหว่างวิดีโอหยุดรอ
const AHEAD_HIGH = 30

/** ระดับความละเอียด → สัดส่วนที่ช่วงซ้อนกัน (ซ้อนมาก = รอยต่อเนียนกว่า แต่ใช้การ์ดจอมากกว่า) */
// ละเอียด 0.15 (เดิม 0.25 · 20 พ.ย. ลดให้แยกเร็วขึ้น ~12% — รอยต่อยังไขว้กันนุ่ม) · สูงสุดคง 0.25 + denoise (รันสองรอบ)
export const QUALITY = { light: 0.03, balanced: 0.1, fine: 0.15, max: 0.25 }

export class StemEngine {
  constructor({ onStatus, onWarn }) {
    this.onStatus = onStatus || (() => {})
    this.onWarn = onWarn || (() => {})
    this.ingest = new Ingest({ onWarn: this.onWarn })
    this.kind = 'karaoke'
    this.overlap = QUALITY.fine
    this.prefer = 'auto'
    this.makeStores()
    this.gen = 0
    this.enabled = false
    this.keepAll = false
    this.ready = false
    this.resting = false // พักการ์ดจอเพราะแยกไว้ล่วงหน้าพอแล้ว
    this.aheadHigh = AHEAD_HIGH
    this.denoise = false // ละเอียดสูงสุด: คาราโอเกะรันโมเดลสองรอบ (ปกติ + กลับขั้ว) แล้วเฉลี่ย
    this.backend = ''
    this.gpu = null
    this.load = { got: 0, total: 1, phase: 'idle' }
    this.playSec = 0
    this.duration = Infinity
    this.runMs = [] // เวลาที่โมเดลใช้ต่อช่วง (ล่าสุด)
    this.inSep = 0
    this.sep = null
    this.ist = null
    this.timer = null
  }

  makeStores() {
    const K = KINDS[this.kind]
    this.stems = new PcmStore({ rate: RATE, channels: K.parts, int16: true })
    this.planner = new ChunkPlanner(K.N, Math.round(K.N * this.overlap), K.parts)
  }

  /** เปลี่ยนโมเดล (คาราโอเกะตัวเล็ก ↔ 6 แทร็กตัวใหญ่) — ปิดตัวเก่าคืนหน่วยความจำก่อนโหลดตัวใหม่ */
  setKind(kind) {
    if (!KINDS[kind] || kind === this.kind) return false
    const running = !!this.sep || this.pendingBoot
    this.kind = kind
    this.resetStems()
    if (running) {
      // ปิดตัวเก่าให้คืนหน่วยความจำเสร็จก่อน แล้วค่อยโหลดตัวใหม่ (ไม่ให้สองโมเดลค้างพร้อมกัน)
      this.pendingBoot = true
      this.load = { got: 0, total: 1, phase: 'download' }
      this.kindAt = performance.now()
      this.stopWorkers().then(() => this.bootWhenSettled())
      this.load = { got: 0, total: 1, phase: 'download' }
    }
    return true
  }

  /** กดสลับโหมดรัวๆ → รอให้เลือกนิ่ง 0.7 วิ ค่อยโหลดโมเดล (โหลดครั้งเดียว ไม่โหลดทุกครั้งที่กด จนเครื่องแลค) */
  bootWhenSettled() {
    clearTimeout(this.kindTimer)
    const wait = Math.max(0, 700 - (performance.now() - this.kindAt))
    this.kindTimer = setTimeout(() => { if (this.pendingBoot && !this.sep) { this.pendingBoot = false; this.boot(this.prefer) } }, wait)
  }

  /** เริ่มเธรดโมเดล (โหลดไฟล์จากในส่วนเสริมเอง ไม่ใช้อินเทอร์เน็ต) */
  boot(prefer) {
    if (this.sep) return
    if (prefer) this.prefer = prefer
    this.noGpu = null // ลองการ์ดจอใหม่ทุกครั้งที่เปิด
    this.ready = false
    this.load = { got: 0, total: 1, phase: 'download' }
    this.sep = new Worker(new URL('../worker/separator.worker.js', import.meta.url), { type: 'module' })
    // เธรดประกอบเสียง: 6 แทรค และคาราโอเกะ (คาราโอเกะย้ายงานประกอบเสียงมาทำคู่ขนานที่นี่)
    this.ist = new Worker(new URL('../worker/istft.worker.js', import.meta.url), { type: 'module' })
    this.ist.onmessage = (e) => this.fromIst(e.data)
    this.sep.onmessage = (e) => this.fromSep(e.data)
    this.sep.onerror = (e) => { this.load.phase = 'error'; this.onWarn('เธรดโมเดลล้ม: ' + (e.message || e)); this.status() }
    this.sep.postMessage({ type: 'init', prefer: this.prefer, kind: this.kind })
    this.timer = setInterval(() => this.pump(), 200)
    this.ingest.paused = false
    this.ingest.decodeRange(this.playSec - 10, this.playSec + 60) // เสียงที่เก็บไว้ก่อนเปิด — ถอดเฉพาะช่วงรอบตำแหน่งที่เล่น
  }

  stopWorkers() {
    const sep = this.sep
    let done = Promise.resolve()
    if (sep) {
      // ให้เธรดคืนหน่วยความจำการ์ดจอเองก่อน แล้วค่อยปิด (รอไม่เกิน 3 วิ)
      done = new Promise((resolve) => {
        const kill = () => { try { sep.terminate() } catch { /* ปิดไปแล้ว */ } resolve() }
        sep.onmessage = (e) => { if (e.data && e.data.type === 'disposed') kill() }
        sep.postMessage({ type: 'dispose' })
        setTimeout(kill, 3000)
      })
    }
    if (this.ist) this.ist.terminate()
    clearInterval(this.timer)
    this.sep = this.ist = this.timer = null
    this.ready = false
    this.inSep = 0
    this.runMs = []
    this.load = { got: 0, total: 1, phase: 'idle' }
    return done
  }

  /** ปิดเธรดโมเดลทั้งหมด → คืน RAM และหน่วยความจำการ์ดจอ · เปิดใหม่ต้องโหลดโมเดลอีกรอบ */
  /** ปิดเฉพาะเธรด AI (คืน RAM/การ์ดจอ) แต่เก็บเสียงที่แยกไว้ใน RAM ไว้เล่นต่อ — ใช้ตอนเพลงแยกครบแล้ว ไม่ให้เสียงเงียบแวบ */
  release() {
    this.pendingBoot = false
    this.stopWorkers()
    this.status()
  }

  shutdown() {
    this.pendingBoot = false
    this.stopWorkers()
    this.resetStems()
    this.ingest.paused = true
    this.ingest.dropPcm() // เก็บไว้แค่ไบต์ Opus (เล็กมาก) ถอดรหัสใหม่ตอนเปิด
    this.status()
  }

  fromSep(m) {
    if (m.type === 'progress') {
      this.load = { got: m.got, total: m.total, phase: m.phase === 'compile' ? 'compile' : 'download' }
      this.status()
    } else if (m.type === 'ready') {
      this.ready = true
      this.backend = m.backend
      this.gpu = m.gpu
      this.cacheMode = m.cacheMode
      this.load.phase = 'ready'
      this.status()
    } else if (m.type === 'gpulost') {
      // การ์ดจอรีเซ็ต (จอดำแวบ) → พัก AI ทั้งรอบนี้ ใช้แบบเบาแทน · ปิด/เปิดระบบใหม่ค่อยลองการ์ดจออีกครั้ง
      this.gpuLostAt = Date.now()
      try { this.onWarn('การ์ดจอหลุด: ' + (m.msg || '?')) } catch { /* ไม่เป็นไร */ }
      this.noGpu = 'การ์ดจอรีเซ็ต/จอดำแวบ — พัก AI ไว้ก่อนเพื่อไม่ให้จอดำซ้ำ'
      this.load.phase = 'nogpu'
      this.stopWorkers()
      this.status()
    } else if (m.type === 'nogpu') {
      // การ์ดจอใช้ไม่ได้ → ไม่ใช้ AI (แผงจะใช้โหมดเบาแทน) · ไม่ตกไป CPU
      this.noGpu = m.msg
      this.load.phase = 'nogpu'
      this.stopWorkers() // ปิดเธรดคืน RAM · เปิดระบบรอบหน้าจะลองการ์ดจอใหม่
      this.status()
    } else if (m.type === 'warn') {
      this.onWarn(m.msg)
    } else if (m.type === 'error') {
      this.load.phase = 'error'
      this.onWarn('โหลดโมเดลไม่สำเร็จ: ' + m.msg)
      this.status()
    } else if (m.type === 'done') {
      this.inSep--
      this.runMs.push(m.ms)
      if (this.runMs.length > 6) this.runMs.shift()
      if (m.st) this.stageAvg('prep', m.st.prep).stageAvg('gpu', m.st.gpu).stageAvg('fin', m.st.fin)
      if (m.stems) this.fromIst({ id: m.id, stems: m.stems }) // คาราโอเกะ: เธรดโมเดลประกอบเสียงมาเสร็จแล้ว
      else {
        const tr = [m.spec.buffer, m.mix.buffer]
        if (m.xt) tr.push(m.xt.buffer)
        this.ist.postMessage({ id: m.id, kind: m.kind, spec: m.spec, xt: m.xt, mix: m.mix }, tr)
      }
      // พักการ์ดจอสลับกับทำงาน: ใช้แค่เท่าที่ต้องให้ทันเพลง (เร็วกว่าเวลาจริง ~1.25 เท่า) ที่เหลือเว้นให้ Chrome วาดวิดีโอ
      // การ์ดจอเครื่องนี้ (GTX 1050) ใช้ร่วมกันทั้ง AI และภาพวิดีโอ — ปล่อย AI วิ่งเต็ม 100% ภาพจะกระตุก
      // ล่วงหน้าน้อย (< 5 วิ) เร่งขึ้นเป็น ~1.6 เท่าให้ตามทัน · ช่วงไม่ทันมีโหมดเบาคั่นอยู่แล้ว จึงไม่ต้องรีบเต็มที่
      const sp = this.speed()
      // วิดีโอหยุดอยู่ = ไม่มีภาพให้กระตุก → เร่งเต็มที่เก็บล่วงหน้า · เล่นอยู่ = ใช้การ์ดจอแค่เกินเวลาจริงนิดเดียว
      const ahead = this.aheadSec()
      // fullSpeed = แอพบนคอม (ไม่มีวิดีโอให้กระตุก เสียงเล่นจาก RAM) → ใช้การ์ดจอเต็มที่ ไม่พัก
      const target = this.videoPaused || this.fullSpeed ? Infinity : ahead < 4 ? 1.5 : ahead < 12 ? 1.2 : 1.08
      let rest = sp > target ? Math.min(3000, m.ms * (sp / target - 1)) : 0
      // ล่วงหน้าเกินพอแล้ว (≥ ระยะปลอดภัย) แต่ยังแยกต่อไปทั้งเพลง → ทำครึ่งพักครึ่ง ไม่แย่งการ์ดจอจนภาพกระตุก
      if (this.fullSong && !this.videoPaused && !this.fullSpeed && ahead >= this.aheadHigh) rest = Math.max(rest, Math.min(3000, m.ms))
      // นำหน้าพอแล้ว (นับรวมที่บันทึกบนดิสก์ · แผงส่งมาใน comfortSec) ระหว่างวิดีโอเล่น → พักการ์ดจอแม้ตั้ง "ใช้การ์ดจอเต็มที่"
      // วัดจากเครื่องจริง 14 พ.ย.: แยกต่อเต็มที่ทั้งที่นำหน้าเกินนาที ทำ FPS เหลือ 7–18 แผงหน่วง 1.7 วิ
      const comfy = Number.isFinite(this.comfortSec) ? this.comfortSec : ahead
      if (!this.videoPaused && comfy >= 45) rest = Math.max(rest, Math.min(3000, m.ms * (comfy >= 90 ? 2 : 1)))
      // การ์ดจอแรง (14 ธ.ค. RTX 5060 · 6 แทรค 15× เวลาจริง): ยังกระตุกเพราะทำงานเป็นช่วงยาวติดกัน → นำหน้า ≥ 15 วิ ระหว่างวิดีโอเล่น
      // ให้การ์ดจอทำงานไม่เกิน 1/3 ของเวลา (พัก 2 เท่าของเวลารัน) · เครื่องที่ช้ากว่าเวลาจริงไม่โดน (speed ต่ำ = นำหน้าไม่ถึง)
      if (!this.videoPaused && !this.fullSpeed && ahead >= 15 && sp >= 3) rest = Math.max(rest, Math.min(3000, m.ms * 2))
      this.gpuRestMs = Math.round(rest)
      if (rest > 30) this.holdUntil = Math.max(this.holdUntil || 0, performance.now() + rest)
      else this.pump() // ช้ากว่าเป้าอยู่แล้ว ส่งช่วงถัดไปทันที
    } else if (m.type === 'fail') {
      this.inSep--
      const [g, k] = m.id.split(':').map(Number)
      if (g === this.gen) this.planner.cancel(k)
      this.holdUntil = performance.now() + 1500 // เว้นจังหวะก่อนลองใหม่ ไม่ส่งรัว
      this.onWarn('แยกเสียงช่วงหนึ่งไม่สำเร็จ: ' + String(m.msg).replace(/\/mnt\/[^ ]*onnxruntime\//g, '').slice(-260))
    }
  }

  /** เวลาเฉลี่ยของแต่ละขั้น (ms ต่อ 1 ช่วง) — ไว้ดูว่าช้าตรงไหน */
  stageAvg(name, ms) {
    if (!Number.isFinite(ms)) return this
    this.stage = this.stage || {}
    this.stage[name] = this.stage[name] == null ? ms : this.stage[name] * 0.8 + ms * 0.2
    return this
  }

  fromIst({ id, stems, ms }) {
    if (Number.isFinite(ms)) this.stageAvg('ist', ms)
    const [g, k] = id.split(':').map(Number)
    if (g !== this.gen) return // ผลของคลิปเก่า/ตั้งค่าเก่า
    const total = this.totalFrames()
    const isFinal = (s) => this.segFinal(s, total)
    for (const w of this.planner.result(k, stems, total, isFinal)) this.stems.write(w.start, w.planes, w.n)
    this.status()
    this.pump()
  }

  /** ช่วงที่เริ่มที่เฟรม s เสร็จครบทุกก้อนหรือยัง (RAM หรือบันทึกบนดิสก์แล้ว) */
  segFinal(s, total) {
    const B = this.stems.block, S = this.planner.S
    const end = Math.min(s + S, Number.isFinite(total) ? total - Math.round(RATE * 0.5) : s + S)
    if (end <= s) return true
    for (let f = s; f < end;) {
      const n = Math.min((Math.floor(f / B) + 1) * B - f, end - f) // ไม่เกินขอบก้อน · เริ่มตรงเฟรม s (ไม่ย้อนไปช่วงก่อนหน้า)
      if (n <= 0) break
      if (!(this.stems.has(f, n) || (this.extDone ? this.extDone(f) : false))) return false
      f += n
    }
    return true
  }

  totalFrames() { return Number.isFinite(this.duration) && this.duration > 0 ? Math.ceil(this.duration * RATE) : Infinity }

  /** เปลี่ยนคลิป / ความละเอียด → เริ่มนับใหม่ (โมเดลยังโหลดค้างไว้) */
  resetStems() {
    this.gen++
    this.makeStores()
    this.resting = false
  }

  setOverlap(frac) {
    if (frac === this.overlap) return
    this.overlap = frac
    this.resetStems()
  }

  /** คืน true ถ้าเป็นเพลง/คลิปใหม่ */
  setActiveMs(ms) {
    if (!this.ingest.setActiveMs(ms)) return false
    this.resetStems() // คืนแรมของเพลงเก่าทันที (โมเดลยังค้างในการ์ดจอ ไม่ต้องโหลดใหม่)
    this.holdUntil = performance.now() + SONG_HOLD_MS
    return true
  }

  setPlayhead(sec, duration) {
    // กระโดดเกิน 2 วิ = ผู้ใช้เลื่อนเพลง → พักงานหนักสักครู่
    if (Math.abs(sec - this.playSec) > 2) this.holdUntil = performance.now() + SEEK_HOLD_MS
    this.playSec = sec
    if (duration && Number.isFinite(duration)) this.duration = duration
  }

  pump() {
    if (!this.enabled || !this.ready || !this.sep) return
    if (performance.now() < (this.holdUntil || 0)) return
    // (เดิมหยุดแยกทั้งหมดระหว่างอ่านดิสก์ → โหลดขาดช่วง · ไม่จำเป็น: ช่วงที่อยู่บนดิสก์ isFinal ข้ามให้อยู่แล้ว)
    const play = Math.round(this.playSec * RATE)
    const total = this.totalFrames()
    if (!this.keepAll) {
      // ไม่บันทึกเพลง → คาราโอเกะเก็บย้อนหลังแค่ 60 วิ (ย้อนเพลงไกลกว่านั้นแยกใหม่เฉพาะช่วง)
      // ย้อนหลังเกินนี้อ่านจากดิสก์ได้ (ระบบบันทึกลงเครื่อง) → RAM เก็บแค่ 15 วิ
      const behind = this.trimKaraoke ? 15 : KEEP_BEHIND[this.kind]
      const from = play - behind * RATE
      // แยกทั้งเพลง (fullSong): เก็บข้างหน้าไว้ทั้งหมดจนกว่าจะบันทึกลงดิสก์ (คาราโอเกะทั้งเพลง ≈ 85 MB · 6 แทรคจำกัด 120 วิ)
      // ระหว่างรอครึ่งเพลง (prepKeep): เก็บไว้จนกว่าจะบันทึกลงดิสก์ (ก้อนที่บันทึกแล้วและไกลเกิน 40 วิ ปล่อยจาก RAM ด้านล่าง)
      const aheadKeep = this.prepKeep ? 1e6 : this.fullSong ? (this.kind === 'karaoke' ? 1e6 : 60) : this.aheadHigh + 20
      const to = play + aheadKeep * RATE
      // ข้างหลัง: ถ้าบันทึกลงดิสก์อยู่ ทิ้งเฉพาะก้อนที่บันทึกแล้ว (ยังไม่ทันบันทึก = เก็บไว้ก่อน ไม่ให้เกิดช่องโหว่)
      // กันหน่วยความจำบาน: ค้างไม่บันทึกเกิน 90 ก้อน (ดิสก์มีปัญหา) → กลับไปทิ้งแบบเดิม
      const B = this.stems.block
      const fromIdx = Math.floor(from / B)
      let unsaved = 0
      if (this.saveOn && this.extDone) for (const idx of this.stems.blocks.keys()) if (idx < fromIdx && !this.extDone(idx * B)) unsaved++
      if (this.saveOn && this.extDone && unsaved <= 90) {
        this.stems.dropBlocks((idx) => idx < fromIdx && this.extDone(idx * B))
        this.stems.prune(0, to)
      } else this.stems.prune(from, to)
      this.planner.prune(from, to)
      if (this.fullSong && this.extDone) {
        // ข้างหน้าไกลเกิน 40 วิ ที่บันทึกบนดิสก์แล้ว → ปล่อยจาก RAM (เล่นถึงค่อยอ่านกลับจากดิสก์)
        const near = Math.floor((play + 40 * RATE) / this.stems.block)
        this.stems.dropBlocks((idx) => idx > near && this.extDone(idx * this.stems.block))
      }
      this.ingest.prune(this.playSec - 15, this.playSec + (this.fullSong ? 1e6 : 90)) // ไกลกว่านี้ถอดรหัสใหม่จากไบต์ Opus ได้ (เฉพาะช่วง)
    }
    const ahead = this.aheadSec()
    const toEnd = Number.isFinite(total) ? (total - play) / RATE : Infinity
    if (!this.keepAll && !this.fullSong) {
      if (ahead >= Math.min(this.aheadHigh, toEnd - 0.5)) this.resting = true
      else if (ahead < this.aheadHigh / 2) this.resting = false
      if (this.resting) return
    }
    // ส่งให้การ์ดจอทีละช่วง — ถ้าผู้ใช้เลื่อนเพลง ช่วงใหม่จะได้คิวถัดไปทันที ไม่ต้องรอช่วงเก่าที่ค้างคิว
    // ส่งล่วงหน้า 2 ช่วง: เธรดแยกเสียงทำเป็นสายพาน (เตรียมช่วงถัดไประหว่างการ์ดจอรันช่วงนี้)
    // วิดีโอเล่นอยู่และนำหน้าพอแล้ว (≥ 8 วิ) → ส่งทีละช่วง ไม่ซ้อน 2 ช่วงติดกัน (การ์ดจอว่างวาดภาพระหว่างช่วง)
    const maxIn = this.videoPaused || this.fullSpeed || ahead < 8 ? 2 : 1
    while (this.inSep < maxIn) {
      const limit = this.keepAll || this.fullSong ? Infinity : (this.aheadHigh + 8) * RATE
      // ช่วงที่บันทึกบนดิสก์แล้ว (extDone จากแผง) ไม่ต้องให้การ์ดจอแยกซ้ำ
      const isFinal = (s) => this.segFinal(s, total)
      const k = this.planner.next(play, isFinal, total, limit)
      if (k == null) return
      const K = KINDS[this.kind]
      const begin = k * this.planner.S + K.inOffset
      // เสียงจริงมักจบก่อนความยาววิดีโอเศษเสี้ยววินาที → ช่วง 0.5 วิสุดท้ายที่ไม่มีเสียง ถือเป็นความเงียบได้ (ไม่รอค้างท้ายเพลง)
      const srcRate = this.ingest.store.rate // YouTube = 48 kHz · ไฟล์ในแอพ = 44.1 kHz
      const lastSrc = Number.isFinite(total) ? Math.floor((this.duration - 0.5) * srcRate) : Infinity
      const src = readForResample(this.ingest.store, RATE, begin, K.inLen, lastSrc)
      if (!src) {
        // เสียงช่วงนี้ไม่มีใน PCM (เลื่อนไปช่วงที่ทิ้งไปแล้ว) → ถอดรหัสใหม่เฉพาะช่วง 10 วิก่อน ถึง 60 วิหลัง
        // ถ้าไบต์ช่วงนั้นยังไม่มา (YouTube ยังโหลดไม่ถึง) ก็ไม่มีอะไรให้ถอด รอรอบหน้า
        const sec = begin / RATE
        if (performance.now() - (this.decodedAt || 0) > 3000) {
          this.decodedAt = performance.now()
          this.ingest.decodeRange(sec - 10, sec + 60)
        }
        return
      }
      this.planner.start(k)
      this.inSep++
      this.sep.postMessage(
        { type: 'run', id: this.gen + ':' + k, src: src.planes, s0: src.s0, srcRate, dstStart: begin, denoise: this.denoise },
        src.planes.map((p) => p.buffer),
      )
    }
  }

  /** แยกล่วงหน้าไว้แล้วกี่วินาทีจากตำแหน่งที่เล่น */
  aheadSec() {
    const play = Math.round(this.playSec * RATE)
    return Math.max(0, this.stems.reach(play) - play) / RATE
  }

  /** ความเร็วเทียบเวลาจริง (>1 = แยกทันเล่น) */
  speed() {
    if (!this.runMs.length) return 0
    const avg = this.runMs.reduce((a, b) => a + b, 0) / this.runMs.length
    return (this.planner.S / RATE) / (avg / 1000)
  }

  status() {
    this.onStatus({
      ready: this.ready,
      load: this.load,
      backend: this.backend,
      gpu: this.gpu,
      ahead: this.aheadSec(),
      speed: this.speed(),
      unsupported: this.ingest.unsupported,
      inputAhead: Math.max(0, this.ingest.reachSec(this.playSec) - this.playSec),
    })
  }
}

