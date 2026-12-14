// เพลงคั่นในตัว: ดนตรีเบาๆ ที่ระบบแต่งเอง (ไม่ใช่เพลงของใคร) — ใช้ตอนผู้ใช้ยังไม่ได้เพิ่มไฟล์เพลงคั่น
// คอร์ด C – Am – F – G วนสองรอบ · แพดนุ่ม + อาร์เปจจิโอเบาๆ + เบสต่ำ · 80 BPM · ยาว 24 วิ เล่นวนต่อกันได้เนียน
// สร้างครั้งเดียวด้วย OfflineAudioContext (ไม่กินเครื่องตอนเล่น)

const BPM = 80
const BEAT = 60 / BPM // 0.75 วิ
const BAR = BEAT * 4 // 3 วิ ต่อคอร์ด
// โน้ตเป็น MIDI: [ราก, โน้ตในคอร์ด...]
const PROG = [
  [48, 60, 64, 67], // C
  [45, 57, 60, 64], // Am
  [41, 57, 60, 65], // F
  [43, 55, 59, 62], // G
]
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12)

/** @returns {Promise<AudioBuffer>} */
export async function makeBuiltinInterlude(sampleRate = 48000) {
  const len = BAR * PROG.length * 2 // 24 วิ
  const oc = new OfflineAudioContext(2, Math.ceil(len * sampleRate), sampleRate)
  const master = oc.createGain()
  master.gain.value = 0.22
  const lp = oc.createBiquadFilter()
  lp.type = 'lowpass'; lp.frequency.value = 2600
  lp.connect(master)
  master.connect(oc.destination)

  const note = (freq, t0, dur, { type = 'sine', vol = 0.2, attack = 0.02, release = 0.4, pan = 0 } = {}) => {
    const o = oc.createOscillator()
    o.type = type
    o.frequency.value = freq
    const g = oc.createGain()
    g.gain.setValueAtTime(0, t0)
    g.gain.linearRampToValueAtTime(vol, t0 + attack)
    g.gain.setTargetAtTime(0, t0 + Math.max(attack, dur - release), release / 3)
    const p = oc.createStereoPanner()
    p.pan.value = pan
    o.connect(g); g.connect(p); p.connect(lp)
    o.start(t0); o.stop(Math.min(len, t0 + dur + release))
  }

  for (let rep = 0; rep < 2; rep++) {
    PROG.forEach((ch, i) => {
      const t = (rep * PROG.length + i) * BAR
      // เบสต่ำ (โน้ตราก)
      note(hz(ch[0]), t, BAR, { type: 'sine', vol: 0.28, attack: 0.05, release: 0.6 })
      // แพดนุ่ม (เข้าช้า ออกช้า ซ้อนกันเนียน)
      ch.slice(1).forEach((m, k) => note(hz(m), t, BAR + 0.4, { type: 'triangle', vol: 0.07, attack: 0.6, release: 1.0, pan: (k - 1) * 0.35 }))
      // อาร์เปจจิโอเขบ็ตหนึ่งชั้น ขึ้น-ลง
      const arp = [ch[1], ch[2], ch[3], ch[2] + 12, ch[3], ch[2], ch[1] + 12, ch[3]]
      arp.forEach((m, k) => note(hz(m + 12), t + k * (BEAT / 2), BEAT * 0.9, { type: 'triangle', vol: 0.05, attack: 0.005, release: 0.35, pan: k % 2 ? 0.3 : -0.3 }))
    })
  }
  return oc.startRendering()
}

