// วางแผนว่าจะแยกเสียงช่วงไหนก่อน และประกอบผลแต่ละช่วง (ซ้อนกันเล็กน้อย) ให้ต่อกันเนียน
//
// ช่วงที่ k ครอบคลุมเฟรม [k·S, k·S + N) ที่ 44.1 kHz โดย S = N − ov (ซ้อนกัน ov เฟรม)
// "ส่วนที่ k" = [k·S, (k+1)·S) — ใช้หัวของช่วง k ไล่ระดับผสมกับหางของช่วง k−1 (ถ้ามี) ที่เหลือใช้ช่วง k ตรงๆ

export class ChunkPlanner {
  /** @param {number} N ความยาวช่วง · @param {number} ov จำนวนเฟรมที่ซ้อน · @param {number} parts จำนวนเส้นเสียงต่อผล (6 แทร็ก × 2 ช่อง) */
  constructor(N, ov, parts = 12) {
    this.N = N
    this.ov = ov
    this.S = N - ov
    this.parts = parts
    this.done = new Map()
    this.inflight = new Set()
  }

  /**
   * เลือกช่วงถัดไปที่ควรแยก
   * @param {number} play เฟรมที่กำลังเล่น
   * @param {(start:number)=>boolean} isFinal ส่วนที่เริ่มที่ start ประกอบเสร็จแล้วหรือยัง
   * @param {number} total จำนวนเฟรมทั้งเพลง (Infinity ถ้าไม่รู้)
   * @param {number} ahead แยกล่วงหน้าได้ไกลสุดกี่เฟรม
   */
  next(play, isFinal, total, ahead) {
    const S = this.S
    for (let k = Math.max(0, Math.floor(play / S)); k * S < play + ahead && k * S < total; k++) {
      if (this.inflight.has(k)) continue
      if (isFinal(k * S)) continue
      // ช่วงที่เคยทำแล้วแต่ยังมีรู (ผลถูกทิ้ง/ถูกปล่อยจาก RAM ก่อนบันทึก) → ทำใหม่
      if (this.done.has(k)) this.done.delete(k)
      return k
    }
    return null
  }

  start(k) { this.inflight.add(k) }
  cancel(k) { this.inflight.delete(k) }

  /**
   * รับผลของช่วง k ([parts][N] เรียงต่อกัน) → คืนรายการที่ต้องเขียนลงที่เก็บ: { start, planes, n }
   * @param {(start:number)=>boolean} isFinal
   */
  result(k, res, total, isFinal) {
    const { N, ov, S, parts } = this
    this.inflight.delete(k)
    this.done.set(k, res)
    const writes = []
    const begin = k * S
    if (begin >= total || isFinal(begin)) return writes
    // ช่วงสุดท้ายของเพลง → เขียนยาวไปจนจบ ไม่ต้องรอช่วงถัดไป
    const last = (k + 1) * S >= total
    const end = Math.min(last ? begin + N : begin + S, total)
    const n = end - begin
    const prev = this.done.get(k - 1)
    const planes = []
    for (let p = 0; p < parts; p++) {
      const cur = res.subarray(p * N, p * N + n)
      if (!prev) { planes.push(cur); continue }
      const out = new Float32Array(n)
      out.set(cur)
      const pt = prev.subarray(p * N + S, p * N + N) // หางของช่วงก่อนหน้า
      const m = Math.min(ov, n)
      for (let i = 0; i < m; i++) {
        const w = (i + 0.5) / ov
        out[i] = cur[i] * w + pt[i] * (1 - w)
      }
      planes.push(out)
    }
    writes.push({ start: begin, planes, n })
    for (const key of this.done.keys()) if (key < k - 1) this.done.delete(key)
    return writes
  }

  /** ทิ้งผลที่อยู่นอกหน้าต่างหน่วยความจำ */
  prune(from, to) {
    for (const key of [...this.done.keys()]) {
      if ((key + 1) * this.S + this.ov < from || key * this.S > to) this.done.delete(key)
    }
  }

  reset() {
    this.done.clear()
    this.inflight.clear()
  }
}

