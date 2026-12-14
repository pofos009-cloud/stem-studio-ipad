// เธรด iSTFT — ทำงานคู่ขนานกับการ์ดจอ: ระหว่างโมเดลรันช่วงถัดไป เธรดนี้ประกอบเสียงของช่วงก่อนหน้า
import { addIstft, SEG } from '../lib/istft.js'
import { MDX, mdxVocals } from '../lib/mdx.js'

const OTHER = 2 // ลำดับแทร็ก HTDemucs: drums, bass, other, vocals, guitar, piano

self.onmessage = (e) => {
  const { id, kind, spec, xt, mix } = e.data
  const t0 = performance.now()
  let stems
  if (kind === 'karaoke') {
    // ผลเป็น 4 เส้น: [ร้องซ้าย, ร้องขวา, ดนตรีซ้าย, ดนตรีขวา] · ดนตรี = ต้นฉบับ − เสียงร้อง (ไม่มีอะไรหาย)
    const G = MDX.GEN
    const [vL, vR] = mdxVocals(spec)
    stems = new Float32Array(4 * G)
    stems.set(vL, 0)
    stems.set(vR, G)
    for (let i = 0; i < G; i++) {
      stems[2 * G + i] = mix[i] - vL[i]
      stems[3 * G + i] = mix[G + i] - vR[i]
    }
  } else {
    stems = addIstft(spec, xt)
    if (mix) {
      // เศษเสียง = ต้นฉบับ − ผลรวมทุกแทร็ก → ใส่ไว้ใน "อื่นๆ"
      // ผลคือรวมทุกแทร็กได้ต้นฉบับเป๊ะ และ "ดนตรี" ตอนตัดเสียงร้อง = ต้นฉบับ − เสียงร้อง
      for (let c = 0; c < 2; c++) {
        const m = c * SEG
        const o = (OTHER * 2 + c) * SEG
        for (let i = 0; i < SEG; i++) {
          let sum = 0
          for (let s = 0; s < 6; s++) sum += stems[(s * 2 + c) * SEG + i]
          stems[o + i] += mix[m + i] - sum
        }
      }
    }
  }
  self.postMessage({ id, stems, ms: performance.now() - t0 }, [stems.buffer])
}

