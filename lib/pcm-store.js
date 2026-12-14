// ที่เก็บเสียงตามเวลา — แบ่งเป็นก้อนละ 1 วินาที เขียน/อ่านตามตำแหน่งเฟรม และจำว่าช่วงไหนมีข้อมูลแล้ว

/** ชุดช่วงตัวเลข [a, b) ที่ไม่ซ้อนกัน เรียงจากน้อยไปมาก */
export class IntervalSet {
  constructor() { this.list = [] }

  add(a, b) {
    if (b <= a) return
    const res = []
    let placed = false
    for (const [x, y] of this.list) {
      if (y < a) res.push([x, y])
      else if (x > b) {
        if (!placed) { res.push([a, b]); placed = true }
        res.push([x, y])
      } else {
        a = Math.min(a, x)
        b = Math.max(b, y)
      }
    }
    if (!placed) res.push([a, b])
    this.list = res
  }

  /** ช่วง [a, b) มีข้อมูลครบทั้งหมดไหม */
  has(a, b) {
    for (const [x, y] of this.list) if (x <= a && y >= b) return true
    return false
  }

  /** มีข้อมูลต่อเนื่องจาก a ไปถึงไหน (คืน a ถ้า a ไม่มีข้อมูล) */
  reach(a) {
    for (const [x, y] of this.list) if (x <= a && y > a) return y
    return a
  }

  keep(a, b) {
    this.list = this.list
      .map(([x, y]) => [Math.max(x, a), Math.min(y, b)])
      .filter(([x, y]) => y > x)
  }

  /** เอาช่วง [a, b) ออก */
  remove(a, b) {
    if (b <= a) return
    const res = []
    for (const [x, y] of this.list) {
      if (y <= a || x >= b) { res.push([x, y]); continue }
      if (x < a) res.push([x, a])
      if (y > b) res.push([b, y])
    }
    this.list = res
  }

  clear() { this.list = [] }
}

export class PcmStore {
  /**
   * @param {{rate:number, channels:number, int16?:boolean}} opt
   *   int16 = เก็บแบบ 16 บิต (ใช้กับแทร็กที่แยกแล้ว ประหยัดหน่วยความจำครึ่งหนึ่ง)
   */
  constructor({ rate, channels, int16 = false }) {
    this.rate = rate
    this.channels = channels
    this.int16 = int16
    this.block = rate // ก้อนละ 1 วินาที
    this.blocks = new Map()
    this.filled = new IntervalSet()
  }

  getBlock(idx, create) {
    let b = this.blocks.get(idx)
    if (!b && create) {
      b = []
      for (let c = 0; c < this.channels; c++) b.push(this.int16 ? new Int16Array(this.block) : new Float32Array(this.block))
      this.blocks.set(idx, b)
    }
    return b
  }

  /** เขียน planes[c][i] ลงที่เฟรม start + i */
  write(start, planes, n = planes[0].length) {
    if (n <= 0) return
    const B = this.block
    let done = 0
    while (done < n) {
      const f = start + done
      const idx = Math.floor(f / B)
      const off = f - idx * B
      const len = Math.min(B - off, n - done)
      const blk = this.getBlock(idx, true)
      for (let c = 0; c < this.channels; c++) {
        const src = planes[c]
        const dst = blk[c]
        if (this.int16) {
          for (let i = 0; i < len; i++) {
            let v = src[done + i]
            v = v > 1 ? 1 : v < -1 ? -1 : v
            dst[off + i] = Math.round(v * 32767)
          }
        } else {
          dst.set(src.subarray(done, done + len), off)
        }
      }
      done += len
    }
    this.filled.add(start, start + n)
  }

  /** อ่านช่วง [start, start+n) — ช่วงที่ไม่มีข้อมูลได้ศูนย์ · chans = เลือกบางช่อง (ค่าเริ่มต้นทุกช่อง) */
  read(start, n, chans) {
    const list = chans || [...Array(this.channels).keys()]
    const out = list.map(() => new Float32Array(n))
    const B = this.block
    let done = 0
    while (done < n) {
      const f = start + done
      const idx = Math.floor(f / B)
      const off = f - idx * B
      const len = Math.min(B - off, n - done)
      const blk = this.getBlock(idx, false)
      if (blk) {
        list.forEach((c, k) => {
          const src = blk[c]
          const dst = out[k]
          if (this.int16) for (let i = 0; i < len; i++) dst[done + i] = src[off + i] / 32767
          else dst.set(src.subarray(off, off + len), done)
        })
      }
      done += len
    }
    return out
  }

  has(start, n) { return this.filled.has(start, start + n) }
  reach(start) { return this.filled.reach(start) }

  /** ทิ้งข้อมูลนอกช่วง [from, to) เพื่อคืนหน่วยความจำ */
  prune(from, to) {
    const B = this.block
    for (const idx of [...this.blocks.keys()]) {
      if ((idx + 1) * B <= from || idx * B >= to) this.blocks.delete(idx)
    }
    this.filled.keep(Math.floor(from / B) * B, Math.ceil(to / B) * B)
  }

  /** ทิ้งก้อนที่ idx ตามเงื่อนไข (เช่น บันทึกลงดิสก์แล้ว) */
  dropBlocks(test) {
    const B = this.block
    for (const idx of [...this.blocks.keys()]) {
      if (test(idx)) { this.blocks.delete(idx); this.filled.remove(idx * B, (idx + 1) * B) }
    }
  }

  clear() {
    this.blocks.clear()
    this.filled.clear()
  }
}

// ---------- แปลงอัตราสุ่มคุณภาพสูง (windowed sinc แบบหลายเฟส) ----------
// 48000 → 44100 = ×147/160 พอดี จึงคำนวณสัมประสิทธิ์ไว้ครบทุกเฟส (147 เฟส × 32 แท็ป) ครั้งเดียว
const TAPS = 16 // ข้างละ 16 จุด
const sincCache = new Map()

function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a }

function sincTable(srcRate, dstRate) {
  const key = srcRate + ':' + dstRate
  if (sincCache.has(key)) return sincCache.get(key)
  const g = gcd(srcRate, dstRate)
  const L = dstRate / g // จำนวนเฟส
  const M = srcRate / g
  if (L > 4096) return null
  const fc = Math.min(1, dstRate / srcRate) * 0.94 // ตัดความถี่ก่อน Nyquist ปลายทางเล็กน้อย กันเสียงสะท้อนกลับ (aliasing)
  const coef = new Float32Array(L * 2 * TAPS)
  for (let ph = 0; ph < L; ph++) {
    const frac = ph / L
    let sum = 0
    for (let j = 0; j < 2 * TAPS; j++) {
      const x = j - (TAPS - 1) - frac // ระยะจากจุดต้นทาง (k - TAPS + 1 + j) ถึงตำแหน่งที่ต้องการ
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * fc * x) / (Math.PI * fc * x)
      const u = (x + TAPS) / (2 * TAPS) // หน้าต่าง Blackman
      const w = u <= 0 || u >= 1 ? 0 : 0.42 - 0.5 * Math.cos(2 * Math.PI * u) + 0.08 * Math.cos(4 * Math.PI * u)
      coef[ph * 2 * TAPS + j] = sinc * w
      sum += sinc * w
    }
    for (let j = 0; j < 2 * TAPS; j++) coef[ph * 2 * TAPS + j] /= sum
  }
  const t = { L, M, coef }
  sincCache.set(key, t)
  return t
}

/**
 * แปลงอัตราสุ่มจาก store (เช่น 48000) เป็น dstRate (44100) ช่วง [dstStart, dstStart+n)
 * คืน null ถ้าต้นทางยังมีข้อมูลไม่ครบ · allowMissingAfter = เฟรมต้นทางที่เลยจากนี้ไปถือว่าเป็นความเงียบได้ (ท้ายเพลง)
 */
export function resampleFrom(store, dstRate, dstStart, n, allowMissingAfter = Infinity) {
  const src = readForResample(store, dstRate, dstStart, n, allowMissingAfter)
  if (!src) return null
  return resampleArrays(src.planes, src.s0, store.rate, dstRate, dstStart, n)
}

/** อ่านเสียงต้นทางที่ต้องใช้แปลงช่วง [dstStart, dstStart+n) — คืน null ถ้ายังไม่ครบ (เบา ทำในหน้าหลักได้) */
export function readForResample(store, dstRate, dstStart, n, allowMissingAfter = Infinity) {
  const r = store.rate / dstRate
  const s0 = Math.floor(dstStart * r) - TAPS - 1
  const s1 = Math.ceil((dstStart + n) * r) + TAPS + 2
  const need0 = Math.max(0, s0 + TAPS)
  const need1 = Math.min(s1 - TAPS, allowMissingAfter)
  if (need1 > need0 && !store.has(need0, need1 - need0)) return null
  return { planes: store.read(s0, s1 - s0), s0 }
}

/** แปลงอัตราสุ่มจากอาร์เรย์ที่อ่านมาแล้ว (ส่วนที่หนัก — ทำในเธรดเบื้องหลัง) */
export function resampleArrays(src, s0, srcRate, dstRate, dstStart, n) {
  const tab = sincTable(srcRate, dstRate)
  const out = src.map(() => new Float32Array(n))
  if (!tab) return out
  const { L, M, coef } = tab
  const W = 2 * TAPS
  for (let c = 0; c < src.length; c++) {
    const x = src[c]
    const y = out[c]
    for (let i = 0; i < n; i++) {
      const num = (dstStart + i) * M // ตำแหน่งต้นทาง = num / L (เลขจำนวนเต็มแม่นยำ)
      const k = Math.floor(num / L)
      const ph = num - k * L
      const base = k - s0 - (TAPS - 1)
      const cb = ph * W
      let acc = 0
      for (let j = 0; j < W; j++) acc += x[base + j] * coef[cb + j]
      y[i] = acc
    }
  }
  return out
}

