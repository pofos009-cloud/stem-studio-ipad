// รูปแบบข้อความระหว่างส่วนเสริมกับเครื่องยนต์เสริม (ใช้ร่วมกันทั้งสองฝั่ง)
// ข้อความเดียว = [ความยาวหัว 4 ไบต์][หัว JSON (UTF-8)][ข้อมูล Float32 ต่อกันตามลำดับใน head.tensors]
// head.tensors = [{ name, dims, bytes }]

export function pack(head, tensors = []) {
  const meta = { ...head, tensors: tensors.map((t) => ({ name: t.name, dims: t.dims, bytes: t.data.byteLength })) }
  const json = new TextEncoder().encode(JSON.stringify(meta))
  let total = 4 + json.length
  for (const t of tensors) total += t.data.byteLength
  // ข้อมูล Float32 ต้องเริ่มที่ตำแหน่งหาร 4 ลงตัว → เติมช่องว่างหลังหัว
  const pad = (4 - ((4 + json.length) % 4)) % 4
  total += pad
  const buf = new Uint8Array(total)
  new DataView(buf.buffer).setUint32(0, json.length + pad, true)
  buf.set(json, 4)
  buf.fill(32, 4 + json.length, 4 + json.length + pad) // ช่องว่าง (เว้นวรรค) ต่อท้าย JSON ยังอ่านได้
  let o = 4 + json.length + pad
  for (const t of tensors) {
    buf.set(new Uint8Array(t.data.buffer, t.data.byteOffset, t.data.byteLength), o)
    o += t.data.byteLength
  }
  return buf
}

export function unpack(data) {
  const u8 = data instanceof Uint8Array ? data : new Uint8Array(data)
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
  const hl = dv.getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl)))
  let o = 4 + hl
  const tensors = {}
  for (const t of head.tensors || []) {
    // ก๊อปออกมาเป็น ArrayBuffer ของตัวเอง (ตำแหน่งเริ่มอาจไม่ตรงขอบ 4 ไบต์ในบัฟเฟอร์รับ)
    const copy = new Float32Array(t.bytes / 4)
    new Uint8Array(copy.buffer).set(u8.subarray(o, o + t.bytes))
    tensors[t.name] = { data: copy, dims: t.dims }
    o += t.bytes
  }
  return { head, tensors }
}

