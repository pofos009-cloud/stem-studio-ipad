// โมเดลคาราโอเกะตัวเล็ก (MDX-Net — Kim_Vocal_2, 67 MB) แยกแค่ "เสียงร้อง / ดนตรี" ใช้หน่วยความจำน้อยกว่า HTDemucs มาก
// โมเดลรับสเปกโตรแกรม [1, 4, 3072, 256] (ช่อง0 จริง/จินตภาพ, ช่อง1 จริง/จินตภาพ × ความถี่ × เฟรม)
// STFT/iSTFT ทำเองใน JS ให้ตรงกับ torch.stft(n_fft=7680, hop=1024, hann, center=True) แบบที่ UVR ใช้

export const MDX = {
  N_FFT: 7680,
  HOP: 1024,
  DIM_F: 3072,
  DIM_T: 256,
  BINS: 3841, // n_fft/2 + 1
  CHUNK: 1024 * 255, // ความยาวหน้าต่างที่ป้อนโมเดล = 261120 (5.92 วิ)
  TRIM: 3840, // n_fft/2 ตัดหัวท้ายทิ้ง (ขอบไม่แม่น)
  COMPENSATE: 1.009, // ค่าชดเชยระดับเสียงของ Kim_Vocal_2 (ตาม UVR)
}
MDX.GEN = MDX.CHUNK - 2 * MDX.TRIM // ช่วงที่ได้ผลจริงต่อรอบ = 253440 (5.75 วิ)

/** FFT เชิงซ้อนขนาดใดก็ได้ที่แยกตัวประกอบเป็น 2, 3, 4, 5 (7680 = 4⁴·2·3·5) แบบแบ่งย่อยเวียนเกิด */
export class MixedFFT {
  constructor(n) {
    this.n = n
    const f = []
    let m = n
    for (const p of [4, 2, 3, 5]) while (m % p === 0) { f.push(p); m /= p }
    if (m !== 1) throw new Error('ขนาด FFT ' + n + ' แยกตัวประกอบเป็น 2/3/5 ไม่ได้')
    this.factors = f
    this.cos = new Float64Array(n)
    this.sin = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n)
      this.sin[i] = Math.sin((2 * Math.PI * i) / n)
    }
    this.tr = new Float64Array(5)
    this.ti = new Float64Array(5)
  }

  /** src → dst (แยกอาร์เรย์กัน) · inverse = ใช้ e^{+i} ยังไม่หารด้วย n */
  transform(srcRe, srcIm, dstRe, dstIm, inverse) {
    this.sgn = inverse ? 1 : -1
    this.rec(this.n, 0, srcRe, srcIm, 0, 1, dstRe, dstIm, 0)
  }

  rec(n, fi, sr, si, sOff, stride, dr, di, dOff) {
    if (n === 1) { dr[dOff] = sr[sOff]; di[dOff] = si[sOff]; return }
    const p = this.factors[fi]
    const m = n / p
    for (let r = 0; r < p; r++) this.rec(m, fi + 1, sr, si, sOff + r * stride, stride * p, dr, di, dOff + r * m)
    const N = this.n
    const step = N / n // W_n^e = W_N^(e·step)
    const pstep = N / p
    const cs = this.cos, sn = this.sin, sgn = this.sgn
    const tr = this.tr, ti = this.ti
    for (let k = 0; k < m; k++) {
      // คูณมุมหมุน W_n^(r·k) ให้แต่ละส่วนย่อย
      tr[0] = dr[dOff + k]; ti[0] = di[dOff + k]
      for (let r = 1; r < p; r++) {
        const e = (r * k * step) % N
        const wr = cs[e], wi = sgn * sn[e]
        const xr = dr[dOff + r * m + k], xi = di[dOff + r * m + k]
        tr[r] = xr * wr - xi * wi
        ti[r] = xr * wi + xi * wr
      }
      // DFT ขนาด p ของ t[] → เขียนกลับตำแหน่ง k + s·m (ชุดตำแหน่งเดียวกับที่อ่าน จึงทำในที่ได้)
      if (p === 2) {
        dr[dOff + k] = tr[0] + tr[1]; di[dOff + k] = ti[0] + ti[1]
        dr[dOff + k + m] = tr[0] - tr[1]; di[dOff + k + m] = ti[0] - ti[1]
      } else if (p === 4) {
        const ar = tr[0] + tr[2], ai = ti[0] + ti[2], br = tr[0] - tr[2], bi = ti[0] - ti[2]
        const cr = tr[1] + tr[3], ci = ti[1] + ti[3], er = tr[1] - tr[3], ei = ti[1] - ti[3]
        // คูณ (e) ด้วย ∓i ตามทิศ
        const jr = -sgn * ei, ji = sgn * er
        dr[dOff + k] = ar + cr; di[dOff + k] = ai + ci
        dr[dOff + k + m] = br + jr; di[dOff + k + m] = bi + ji
        dr[dOff + k + 2 * m] = ar - cr; di[dOff + k + 2 * m] = ai - ci
        dr[dOff + k + 3 * m] = br - jr; di[dOff + k + 3 * m] = bi - ji
      } else {
        for (let s = 0; s < p; s++) {
          let ar = 0, ai = 0
          for (let r = 0; r < p; r++) {
            const e = ((r * s) % p) * pstep
            const wr = cs[e], wi = sgn * sn[e]
            ar += tr[r] * wr - ti[r] * wi
            ai += tr[r] * wi + ti[r] * wr
          }
          dr[dOff + k + s * m] = ar
          di[dOff + k + s * m] = ai
        }
      }
    }
  }
}

let T = null
function tables() {
  if (T) return T
  const { N_FFT, HOP, DIM_T } = MDX
  const win = new Float64Array(N_FFT)
  for (let i = 0; i < N_FFT; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N_FFT)
  const olaLen = N_FFT + (DIM_T - 1) * HOP
  const env = new Float64Array(olaLen)
  for (let t = 0; t < DIM_T; t++) for (let i = 0; i < N_FFT; i++) env[t * HOP + i] += win[i] * win[i]
  T = {
    fft: new MixedFFT(N_FFT), win, olaLen, env,
    ar: new Float64Array(N_FFT), ai: new Float64Array(N_FFT),
    br: new Float64Array(N_FFT), bi: new Float64Array(N_FFT),
    ola0: new Float64Array(olaLen), ola1: new Float64Array(olaLen),
  }
  return T
}

/**
 * สร้างอินพุตโมเดลจากเสียงสเตอริโอยาว CHUNK (261120) → Float32Array [4][3072][256]
 * เท่ากับ torch.stft(center=True, pad_mode='reflect', normalized=False) ตัดเหลือ 3072 ความถี่แรก
 */
export function mdxSpec(L, R) {
  const { N_FFT, HOP, DIM_F, DIM_T, CHUNK } = MDX
  const { fft, win, ar, ai, br, bi } = tables()
  const out = new Float32Array(4 * DIM_F * DIM_T)
  const pad = N_FFT / 2
  const at = (x, i) => {
    let j = i - pad
    if (j < 0) j = -j
    if (j >= CHUNK) j = 2 * (CHUNK - 1) - j
    return x[j]
  }
  const P = DIM_F * DIM_T
  for (let t = 0; t < DIM_T; t++) {
    const o = t * HOP
    // อัดสองช่อง: z = ซ้าย + i·ขวา → แปลงครั้งเดียวแล้วแยกกลับ
    if (o >= pad && o + N_FFT - pad <= CHUNK) {
      for (let i = 0; i < N_FFT; i++) { ar[i] = L[o + i - pad] * win[i]; ai[i] = R[o + i - pad] * win[i] }
    } else {
      for (let i = 0; i < N_FFT; i++) { ar[i] = at(L, o + i) * win[i]; ai[i] = at(R, o + i) * win[i] }
    }
    fft.transform(ar, ai, br, bi, false)
    for (let f = 0; f < DIM_F; f++) {
      const g = f === 0 ? 0 : N_FFT - f
      const zr = br[f], zi = bi[f], cr = br[g], ci = bi[g]
      // X_L = (Z[f] + conj Z[N−f]) / 2 · X_R = (Z[f] − conj Z[N−f]) / 2i
      const k = f * DIM_T + t
      out[k] = 0.5 * (zr + cr)
      out[P + k] = 0.5 * (zi - ci)
      out[2 * P + k] = 0.5 * (zi + ci)
      out[3 * P + k] = -0.5 * (zr - cr)
    }
  }
  return out
}

/**
 * ผลโมเดล [4][3072][256] → เสียงร้องสเตอริโอ ช่วงกลาง GEN ตัวอย่าง (ตัด TRIM หัวท้าย) คูณค่าชดเชยแล้ว
 * เท่ากับ torch.istft(center=True, length=CHUNK)[TRIM : TRIM+GEN]
 */
export function mdxVocals(spec) {
  const { N_FFT, HOP, DIM_F, DIM_T, TRIM, GEN, COMPENSATE } = MDX
  const { fft, win, env, ar, ai, br, bi, ola0, ola1 } = tables()
  const P = DIM_F * DIM_T
  ola0.fill(0)
  ola1.fill(0)
  const scale = 1 / N_FFT
  const NYQ = N_FFT / 2
  // สลับแกนเป็น [t][f] ก่อน อ่านต่อเนื่องเร็วกว่า
  const tp = new Float32Array(4 * P)
  for (let q = 0; q < 4; q++) {
    for (let f = 0; f < DIM_F; f++) {
      const row = q * P + f * DIM_T
      const base = q * P + f
      for (let t = 0; t < DIM_T; t++) tp[base + t * DIM_F] = spec[row + t]
    }
  }
  for (let t = 0; t < DIM_T; t++) {
    ar.fill(0)
    ai.fill(0)
    const k0 = t * DIM_F
    for (let f = 0; f < DIM_F; f++) {
      const z0r = tp[k0 + f], z0i = f === 0 ? 0 : tp[P + k0 + f]
      const z1r = tp[2 * P + k0 + f], z1i = f === 0 ? 0 : tp[3 * P + k0 + f]
      ar[f] = z0r - z1i
      ai[f] = z0i + z1r
      if (f > 0) {
        ar[N_FFT - f] = z0r + z1i
        ai[N_FFT - f] = z1r - z0i
      }
    }
    // ความถี่ 3072..3840 (สูงกว่า ~17.6 kHz) โมเดลไม่ได้ทำนาย = ศูนย์ (เหมือน UVR)
    void NYQ
    fft.transform(ar, ai, br, bi, true)
    const o = t * HOP
    for (let i = 0; i < N_FFT; i++) {
      const w = win[i] * scale
      ola0[o + i] += br[i] * w
      ola1[o + i] += bi[i] * w
    }
  }
  const start = N_FFT / 2 + TRIM // ตัด center แล้วตัด TRIM
  const L = new Float32Array(GEN), R = new Float32Array(GEN)
  for (let n = 0; n < GEN; n++) {
    const e = env[start + n]
    L[n] = (ola0[start + n] / e) * COMPENSATE
    R[n] = (ola1[start + n] / e) * COMPENSATE
  }
  return [L, R]
}

