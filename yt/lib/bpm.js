// หาจังหวะเพลง (BPM) และตำแหน่งจังหวะแรก จากเสียงดนตรีที่แยกแล้ว — ใช้ต่อเพลงแบบดีเจให้จังหวะตรงกัน
// วิธี: ความดังเป็นช่วงสั้นๆ (100 ช่วง/วิ) → เอาเฉพาะจังหวะที่ดังขึ้น (onset) → หาระยะที่ซ้ำกันมากที่สุด (autocorrelation)

export const ENV_RATE = 100 // ช่วงวัดต่อวินาที

/**
 * เส้นจังหวะ (ความดังที่เพิ่มขึ้น) ของเพลง
 * @param {(start:number, n:number) => Float32Array[]} read อ่านเสียงหลายเส้น (float) จากเฟรม start ยาว n
 * @param {number} total จำนวนเฟรมทั้งเพลง
 * @param {number} rate อัตราสุ่มเสียง
 */
export function onsetEnvelope(read, total, rate) {
  const hop = Math.round(rate / ENV_RATE)
  const frames = Math.floor(total / hop)
  const energy = new Float32Array(frames)
  const CH = rate // อ่านทีละ 1 วิ
  for (let start = 0; start < frames * hop; start += CH) {
    const n = Math.min(CH, frames * hop - start)
    const planes = read(start, n)
    for (let h = 0; h * hop < n; h++) {
      const i0 = h * hop
      const i1 = Math.min(n, i0 + hop)
      let e = 0
      for (const p of planes) for (let i = i0; i < i1; i++) e += p[i] * p[i]
      const k = (start + i0) / hop
      if (k < frames) energy[k] = Math.log1p(e * 1000 / Math.max(1, i1 - i0))
    }
  }
  // ดังขึ้นเท่าไร (ไม่สนตอนเบาลง) แล้วหักค่าเฉลี่ยรอบๆ ออก เหลือแต่จังหวะเด่น
  const flux = new Float32Array(frames)
  for (let i = 1; i < frames; i++) flux[i] = Math.max(0, energy[i] - energy[i - 1])
  const W = 25
  const out = new Float32Array(frames)
  let sum = 0
  for (let i = 0; i < frames; i++) {
    sum += flux[i]
    if (i >= 2 * W + 1) sum -= flux[i - 2 * W - 1]
    const c = i - W
    if (c >= 0) out[c] = Math.max(0, flux[c] - sum / (2 * W + 1))
  }
  return out
}

/**
 * หา BPM + ตำแหน่งจังหวะ (วินาทีของจังหวะแรก ภายใน 1 จังหวะ)
 * @param {Float32Array} env เส้นจังหวะจาก onsetEnvelope
 * @returns {{ bpm: number, phase: number, conf: number }}
 */
export function detectBpm(env, { min = 70, max = 180 } = {}) {
  const n = env.length
  if (n < ENV_RATE * 8) return { bpm: 0, phase: 0, conf: 0 }
  const lagMin = Math.floor((60 * ENV_RATE) / max)
  const lagMax = Math.ceil((60 * ENV_RATE) / min)
  const ac = new Float32Array(lagMax * 2 + 2)
  for (let L = 1; L < ac.length; L++) {
    let s = 0
    for (let i = L; i < n; i++) s += env[i] * env[i - L]
    ac[L] = s / (n - L)
  }
  let zero = 0
  for (let i = 0; i < n; i++) zero += env[i] * env[i]
  zero /= n
  // คะแนน = ซ้ำที่ระยะ L + ครึ่งหนึ่งของที่ 2L (จังหวะจริงซ้ำทุกห้อง) · ชอบช่วง 85–165 BPM เล็กน้อย (เพลงทั่วไป)
  let best = 0, bestL = 0
  for (let L = lagMin; L <= lagMax; L++) {
    const bpm = (60 * ENV_RATE) / L
    const pref = bpm >= 85 && bpm <= 165 ? 1.1 : 1
    const sc = (ac[L] + 0.5 * ac[2 * L]) * pref
    if (sc > best) { best = sc; bestL = L }
  }
  if (!bestL) return { bpm: 0, phase: 0, conf: 0 }
  // ปรับละเอียด: ลองระยะจังหวะรอบๆ ทีละนิด (±1.5%) พร้อมเลื่อนตำแหน่ง เลือกตารางจังหวะที่ทับจุดดังมากที่สุดทั้งเพลง
  // (ถ้าเอาแค่ค่าจาก autocorrelation ระยะคลาดนิดเดียวจะสะสมจนตำแหน่งจังหวะเพี้ยนไปกลางเพลง)
  const sm = new Float32Array(n)
  for (let i = 0; i < n; i++) sm[i] = env[i] + 0.5 * ((env[i - 1] || 0) + (env[i + 1] || 0))
  let Lf = bestL, bestP = 0, bestS = -1
  for (let L = bestL * 0.985; L <= bestL * 1.015; L += 0.01) {
    for (let p = 0; p < L; p++) {
      let sc = 0
      for (let t = p; t < n; t += L) sc += sm[Math.round(t)] || 0
      if (sc > bestS) { bestS = sc; bestP = p; Lf = L }
    }
  }
  const bpm = (60 * ENV_RATE) / Lf
  return { bpm: Math.round(bpm * 10) / 10, phase: bestP / ENV_RATE, conf: zero ? Math.min(1, ac[bestL] / zero) : 0 }
}

/** เวลาของจังหวะถัดไปที่ ≥ t (วินาที) */
export function nextBeat(t, bpm, phase) {
  if (!bpm) return t
  const len = 60 / bpm
  return phase + Math.ceil((t - phase - 1e-6) / len) * len
}

