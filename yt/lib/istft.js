// iSTFT ของ HTDemucs ทำใน JavaScript (เร็วกว่าให้ WebGPU ทำในโมเดลราว 10 เท่า)
// ตรงกับ torch.istft(n_fft=4096, hop=1024, window=hann, normalized=True, center=True)
// แล้วตัดช่วงตาม HTDemucs._ispec: pad = hop/2*3 = 1536

export const N_FFT = 4096
export const HOP = 1024
export const FREQS = 2049
export const SEG = 114660 // iPad: ช่วงสั้น 2.6 วิ // ความยาวช่วงที่โมเดลรับ (7.8 วิ ที่ 44.1 kHz)
export const STEMS = ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano']

/** FFT เชิงซ้อนขนาดคงที่ (ยกกำลังสอง) แบบวนซ้ำ — คำนวณตารางไว้ล่วงหน้า */
export class FFT {
  constructor(n) {
    this.n = n
    let bits = 0
    while ((1 << bits) < n) bits++
    this.rev = new Uint32Array(n)
    for (let i = 0; i < n; i++) {
      let r = 0
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b)
      this.rev[i] = r
    }
    // ตารางมุมหมุนเรียงต่อกันทีละชั้น (อ่านต่อเนื่อง เร็วกว่ากระโดดอ่านตารางเดียว)
    this.tcos = new Float64Array(n)
    this.tsin = new Float64Array(n)
    for (let size = 4, off = 0; size <= n; size <<= 1) {
      const half = size >> 1
      for (let k = 0; k < half; k++) {
        this.tcos[off + k] = Math.cos((2 * Math.PI * k) / size)
        this.tsin[off + k] = Math.sin((2 * Math.PI * k) / size)
      }
      off += half
    }
  }

  /** แปลงในที่ (in-place) · inverse = true ใช้ e^{+i} (ยังไม่หารด้วย n) */
  transform(re, im, inverse) {
    const n = this.n
    const rev = this.rev
    for (let i = 0; i < n; i++) {
      const j = rev[i]
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t
        t = im[i]; im[i] = im[j]; im[j] = t
      }
    }
    // ชั้นแรก (ขนาด 2) ไม่ต้องคูณมุมหมุน
    for (let a = 0; a < n; a += 2) {
      const xr = re[a + 1], xi = im[a + 1]
      re[a + 1] = re[a] - xr; im[a + 1] = im[a] - xi
      re[a] += xr; im[a] += xi
    }
    const sgn = inverse ? 1 : -1
    const tc = this.tcos, ts = this.tsin
    for (let size = 4, off = 0; size <= n; size <<= 1) {
      const half = size >> 1
      for (let start = 0; start < n; start += size) {
        for (let k = 0; k < half; k++) {
          const wr = tc[off + k]
          const wi = sgn * ts[off + k]
          const a = start + k
          const b = a + half
          const br = re[b], bi = im[b]
          const xr = br * wr - bi * wi
          const xi = br * wi + bi * wr
          re[b] = re[a] - xr
          im[b] = im[a] - xi
          re[a] += xr
          im[a] += xi
        }
      }
      off += half
    }
  }
}

let shared = null
function tables() {
  if (shared) return shared
  const win = new Float64Array(N_FFT)
  for (let i = 0; i < N_FFT; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N_FFT)
  shared = { fft: new FFT(N_FFT), win, bufs: null }
  return shared
}

/** บัฟเฟอร์ทำงานใช้ซ้ำทุกช่วง (ไม่จองหน่วยความจำใหม่ทุกครั้ง = ไม่กระตุกจากการเก็บขยะ) */
function buffers(T) {
  const sh = tables()
  if (sh.bufs && sh.bufs.T === T) return sh.bufs
  const olaLen = N_FFT + (T - 1) * HOP
  const env = new Float64Array(olaLen)
  for (let t = 0; t < T; t++) for (let i = 0; i < N_FFT; i++) env[t * HOP + i] += sh.win[i] * sh.win[i]
  const inv = new Float64Array(olaLen)
  for (let i = 0; i < olaLen; i++) inv[i] = env[i] > 1e-12 ? 1 / env[i] : 0
  sh.bufs = {
    T, olaLen, inv,
    ola0: new Float64Array(olaLen), ola1: new Float64Array(olaLen),
    re: new Float64Array(N_FFT), im: new Float64Array(N_FFT),
    // สเปกตรัมสลับแกนเป็น [t][f] ให้อ่านต่อเนื่องตอนประกอบแต่ละเฟรม
    tr: [0, 1, 2, 3].map(() => new Float32Array(T * FREQS)),
  }
  return sh.bufs
}

/**
 * รวมผลโมเดลเป็นเสียงแต่ละแทร็ก: stems = xt + istft(spec)
 * @param {Float32Array} spec  [stems, 2ch, 2(re/im), 2049, frames] (/Pad_2_output_0)
 * @param {Float32Array} xt    [stems, 2ch, length]                 (/Add_4_output_0) — ถูกบวกทับในที่แล้วคืนตัวเดิม
 */
export function addIstft(spec, xt, nStems = 6, length = SEG) {
  const { fft, win } = tables()
  const T = spec.length / (nStems * 2 * 2 * FREQS)
  if (!Number.isInteger(T)) throw new Error('ขนาด spec ไม่ตรง: ' + spec.length)
  const B = buffers(T)
  const start = N_FFT / 2 + (HOP / 2) * 3 // ตัด center (2048) + pad ของ HTDemucs (1536)
  if (start + length > B.olaLen) throw new Error('ความยาวเกินช่วงที่ iSTFT ให้ได้')

  const { re, im, ola0, ola1, inv, tr } = B
  const scale = Math.sqrt(N_FFT) / N_FFT // normalized=True คูณ √n แล้ว irfft หาร n
  const plane = FREQS * T
  const wsc = new Float64Array(N_FFT)
  for (let i = 0; i < N_FFT; i++) wsc[i] = win[i] * scale
  const NYQ = FREQS - 1

  for (let s = 0; s < nStems; s++) {
    // สลับแกน [f][t] → [t][f] ของทั้ง 4 ระนาบ (ช่อง 0/1 × จริง/จินตภาพ) — อ่านต้นทางต่อเนื่อง
    for (let q = 0; q < 4; q++) {
      const base = (s * 4 + q) * plane // [s][c][ri] → (s*2+c)*2+ri = s*4+q
      const dst = tr[q]
      for (let f = 0; f < FREQS; f++) {
        const row = base + f * T
        for (let t = 0; t < T; t++) dst[t * FREQS + f] = spec[row + t]
      }
    }
    const [t0r, t0i, t1r, t1i] = tr
    ola0.fill(0)
    ola1.fill(0)
    for (let t = 0; t < T; t++) {
      const k0 = t * FREQS
      // เฟรมที่เป็นศูนย์ทั้งเฟรม (HTDemucs เติมหัวท้ายไว้ 2 เฟรม) ข้ามได้
      if (t0r[k0 + 1] === 0 && t1r[k0 + 1] === 0 && t0r[k0 + 100] === 0 && t0i[k0 + 100] === 0 && t1r[k0 + 100] === 0) {
        let zero = true
        for (let f = 0; f < FREQS && zero; f++) if (t0r[k0 + f] || t0i[k0 + f] || t1r[k0 + f] || t1i[k0 + f]) zero = false
        if (zero) continue
      }
      // อัดสองช่องเสียงลงการแปลงเดียว: X = Z0 + i·Z1 (สัญญาณออกเป็นจำนวนจริงทั้งคู่)
      re[0] = t0r[k0] // irfft ไม่สนส่วนจินตภาพที่ DC/Nyquist
      im[0] = t1r[k0]
      re[NYQ] = t0r[k0 + NYQ]
      im[NYQ] = t1r[k0 + NYQ]
      for (let f = 1; f < NYQ; f++) {
        const z0r = t0r[k0 + f], z0i = t0i[k0 + f], z1r = t1r[k0 + f], z1i = t1i[k0 + f]
        re[f] = z0r - z1i
        im[f] = z0i + z1r
        // ครึ่งหลังของสเปกตรัม = สังยุคของครึ่งแรก
        re[N_FFT - f] = z0r + z1i
        im[N_FFT - f] = z1r - z0i
      }
      fft.transform(re, im, true)
      const o = t * HOP
      for (let i = 0; i < N_FFT; i++) {
        const w = wsc[i]
        ola0[o + i] += re[i] * w
        ola1[o + i] += im[i] * w
      }
    }
    const x0 = (s * 2 + 0) * length
    const x1 = (s * 2 + 1) * length
    for (let n = 0; n < length; n++) {
      const e = inv[start + n]
      xt[x0 + n] += ola0[start + n] * e
      xt[x1 + n] += ola1[start + n] * e
    }
  }
  return xt
}

/** STFT แบบเดียวกับ torch.stft(normalized=True, center=True, pad_mode='reflect') — ใช้ทดสอบเท่านั้น */
export function stftForTest(x, frames) {
  const { fft, win } = tables()
  const pad = N_FFT / 2
  const at = (i) => {
    // reflect padding
    let j = i - pad
    if (j < 0) j = -j
    if (j >= x.length) j = 2 * (x.length - 1) - j
    return x[j]
  }
  const T = frames ?? Math.floor(x.length / HOP) + 1
  const out = { re: new Float64Array(FREQS * T), im: new Float64Array(FREQS * T), T }
  const re = new Float64Array(N_FFT)
  const im = new Float64Array(N_FFT)
  const norm = 1 / Math.sqrt(N_FFT)
  for (let t = 0; t < T; t++) {
    for (let i = 0; i < N_FFT; i++) { re[i] = at(t * HOP + i) * win[i]; im[i] = 0 }
    fft.transform(re, im, false)
    for (let f = 0; f < FREQS; f++) {
      out.re[f * T + t] = re[f] * norm
      out.im[f * T + t] = im[f] * norm
    }
  }
  return out
}

