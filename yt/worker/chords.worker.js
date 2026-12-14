// เธรดหาคอร์ด — แยกจากหน้าแผง (FFT 8192 หลายรอบต่อคอร์ด ทำในหน้าแผงจะสะดุด)
import { chordAt } from '../lib/chords.js'

self.onmessage = (e) => {
  const { k, data, center } = e.data // data = เสียงดนตรีโมโนรอบเวลานั้น · center = ตำแหน่งกึ่งกลางใน data
  const read = (start, n) => (start < 0 || start + n > data.length ? null : data.subarray(start, start + n))
  const c = chordAt(read, center, 0.3)
  self.postMessage({ k, chord: c ? { name: c.name, root: c.root, suffix: c.suffix } : null })
}

