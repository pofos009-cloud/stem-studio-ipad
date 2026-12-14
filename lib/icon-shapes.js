// 🖼 ตัวละครของผู้ใช้: เอารูป (หรือชื่อ/ข้อความ) มาตัดเป็นรูปทรง 20 แบบ → ได้รูป PNG พื้นใส ใช้แทนแมว/หมีบนจอวิดีโอ
export const SHAPES = [
  ['circle', 'วงกลม'], ['rounded', 'สี่เหลี่ยมมน'], ['square', 'สี่เหลี่ยม'], ['squircle', 'มนกลม'], ['hexagon', 'หกเหลี่ยม'],
  ['octagon', 'แปดเหลี่ยม'], ['pentagon', 'ห้าเหลี่ยม'], ['triangle', 'สามเหลี่ยม'], ['diamond', 'ข้าวหลามตัด'], ['star', 'ดาว'],
  ['star6', 'ดาว 6 แฉก'], ['burst', 'ตราประทับ'], ['heart', 'หัวใจ'], ['flower', 'ดอกไม้'], ['shield', 'โล่'],
  ['drop', 'หยดน้ำ'], ['leaf', 'ใบไม้'], ['cross', 'กากบาท'], ['catear', 'หูแมว'], ['bubble', 'กล่องคำพูด'],
]

const poly = (c, n, r, cx, cy, rot = -Math.PI / 2) => { for (let i = 0; i < n; i++) { const a = rot + (i / n) * Math.PI * 2; i ? c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) } c.closePath() }
const starP = (c, n, r1, r2, cx, cy) => { for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + (i / (n * 2)) * Math.PI * 2, r = i % 2 ? r2 : r1; i ? c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) } c.closePath() }
const rrect = (c, x, y, w, h, r) => { c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath() }

/** วาดเส้นรอบรูปทรงขนาด S×S (ยังไม่ fill/clip) */
export function shapePath(c, kind, S) {
  const m = S * 0.04, cx = S / 2, cy = S / 2, R = S / 2 - m
  c.beginPath()
  switch (kind) {
    case 'rounded': rrect(c, m, m, S - 2 * m, S - 2 * m, S * 0.18); break
    case 'square': c.rect(m, m, S - 2 * m, S - 2 * m); break
    case 'squircle': rrect(c, m, m, S - 2 * m, S - 2 * m, S * 0.34); break
    case 'hexagon': poly(c, 6, R, cx, cy, 0); break
    case 'octagon': poly(c, 8, R, cx, cy, Math.PI / 8); break
    case 'pentagon': poly(c, 5, R, cx, cy * 1.06); break
    case 'triangle': poly(c, 3, R * 1.05, cx, cy * 1.18); break
    case 'diamond': poly(c, 4, R, cx, cy); break
    case 'star': starP(c, 5, R, R * 0.48, cx, cy * 1.05); break
    case 'star6': starP(c, 6, R, R * 0.62, cx, cy); break
    case 'burst': starP(c, 14, R, R * 0.84, cx, cy); break
    case 'heart': {
      const t = S * 0.3
      c.moveTo(cx, S - m * 2)
      c.bezierCurveTo(cx - S * 0.55, S * 0.6, cx - S * 0.45, t * 0.1, cx, t)
      c.bezierCurveTo(cx + S * 0.45, t * 0.1, cx + S * 0.55, S * 0.6, cx, S - m * 2)
      c.closePath(); break
    }
    case 'flower': for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; c.moveTo(cx + Math.cos(a) * R * 0.5 + R * 0.38, cy + Math.sin(a) * R * 0.5); c.arc(cx + Math.cos(a) * R * 0.5, cy + Math.sin(a) * R * 0.5, R * 0.38, 0, Math.PI * 2) } c.moveTo(cx + R * 0.5, cy); c.arc(cx, cy, R * 0.5, 0, Math.PI * 2); break
    case 'shield': c.moveTo(cx, m); c.lineTo(S - m, S * 0.18); c.bezierCurveTo(S - m, S * 0.62, cx + S * 0.2, S * 0.86, cx, S - m); c.bezierCurveTo(cx - S * 0.2, S * 0.86, m, S * 0.62, m, S * 0.18); c.closePath(); break
    case 'drop': c.moveTo(cx, m); c.bezierCurveTo(cx + S * 0.12, S * 0.25, S - m * 2, S * 0.45, S - m * 2, S * 0.64); c.arc(cx, S * 0.64, cx - m * 2, 0, Math.PI); c.bezierCurveTo(m * 2, S * 0.45, cx - S * 0.12, S * 0.25, cx, m); c.closePath(); break
    case 'leaf': c.moveTo(m, S - m); c.bezierCurveTo(m, S * 0.3, S * 0.3, m, S - m, m); c.bezierCurveTo(S - m, S * 0.7, S * 0.7, S - m, m, S - m); c.closePath(); break
    case 'cross': { const a = S * 0.3; c.moveTo(a, m); c.lineTo(S - a, m); c.lineTo(S - a, a); c.lineTo(S - m, a); c.lineTo(S - m, S - a); c.lineTo(S - a, S - a); c.lineTo(S - a, S - m); c.lineTo(a, S - m); c.lineTo(a, S - a); c.lineTo(m, S - a); c.lineTo(m, a); c.lineTo(a, a); c.closePath(); break }
    case 'catear': c.moveTo(m * 2, S * 0.42); c.lineTo(S * 0.16, m); c.lineTo(S * 0.4, S * 0.2); c.lineTo(S * 0.6, S * 0.2); c.lineTo(S * 0.84, m); c.lineTo(S - m * 2, S * 0.42); c.bezierCurveTo(S - m, S * 0.85, S * 0.75, S - m, cx, S - m); c.bezierCurveTo(S * 0.25, S - m, m, S * 0.85, m * 2, S * 0.42); c.closePath(); break
    case 'bubble': rrect(c, m, m, S - 2 * m, S * 0.74, S * 0.2); c.moveTo(S * 0.3, S * 0.74); c.lineTo(S * 0.22, S - m); c.lineTo(S * 0.5, S * 0.74); c.closePath(); break
    default: c.arc(cx, cy, R, 0, Math.PI * 2)
  }
}

/** สร้างรูปตัวละคร: รูป (bitmap) หรือข้อความ ตัดตามรูปทรง + ขอบ · คืน canvas ขนาด S×S พื้นใส */
export function renderIcon(c, S, { bmp = null, text = '', shape = 'circle', border = '#ffffff', bw = 0.05, bg = '#2dd4bf', fg = '#ffffff' }) {
  c.clearRect(0, 0, S, S)
  c.save()
  shapePath(c, shape, S)
  c.clip('nonzero')
  if (bmp) {
    const k = Math.max(S / bmp.width, S / bmp.height), w = bmp.width * k, h = bmp.height * k // เต็มรูปทรง (ตัดขอบ)
    c.drawImage(bmp, (S - w) / 2, (S - h) / 2, w, h)
  } else {
    c.fillStyle = bg; c.fillRect(0, 0, S, S)
    const t = String(text || '').trim() || '♪'
    const lines = t.length > 8 && t.includes(' ') ? [t.slice(0, t.lastIndexOf(' ', Math.ceil(t.length / 2)) + 1 || Math.ceil(t.length / 2)).trim(), t.slice(t.lastIndexOf(' ', Math.ceil(t.length / 2)) + 1 || Math.ceil(t.length / 2)).trim()] : [t]
    let fs = S * 0.5
    c.font = '800 ' + fs + 'px Sarabun, "Noto Sans Thai", "Leelawadee UI", system-ui, sans-serif'
    const maxW = S * 0.72
    const widest = () => Math.max(...lines.map((l) => c.measureText(l).width))
    while (fs > 10 && (widest() > maxW || fs * lines.length * 1.1 > S * 0.7)) { fs -= 2; c.font = '800 ' + fs + 'px Sarabun, "Noto Sans Thai", "Leelawadee UI", system-ui, sans-serif' }
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'
    lines.forEach((l, i) => c.fillText(l, S / 2, S / 2 + (i - (lines.length - 1) / 2) * fs * 1.1))
  }
  c.restore()
  if (bw > 0) { shapePath(c, shape, S); c.lineWidth = S * bw; c.strokeStyle = border; c.lineJoin = 'round'; c.stroke() }
  return c
}

