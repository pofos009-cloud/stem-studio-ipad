// ตัวแกะไฟล์ WebM แบบไหลต่อเนื่อง — รับไบต์ทีละก้อนตามที่ YouTube ป้อนให้ตัวเล่น (ก้อนไม่ตรงขอบ element)
// แล้วคืนเฟรมเสียง Opus พร้อมเวลา (วินาที) ออกมาทีละเฟรม

const ID = {
  EBML: 0x1a45dfa3,
  SEGMENT: 0x18538067,
  INFO: 0x1549a966,
  TIMECODE_SCALE: 0x2ad7b1,
  TRACKS: 0x1654ae6b,
  TRACK_ENTRY: 0xae,
  TRACK_NUMBER: 0xd7,
  TRACK_TYPE: 0x83,
  CODEC_ID: 0x86,
  CODEC_PRIVATE: 0x63a2,
  CODEC_DELAY: 0x56aa,
  AUDIO: 0xe1,
  SAMPLING_FREQ: 0xb5,
  CHANNELS: 0x9f,
  CLUSTER: 0x1f43b675,
  TIMECODE: 0xe7,
  SIMPLE_BLOCK: 0xa3,
  BLOCK_GROUP: 0xa0,
  BLOCK: 0xa1,
}

// element ที่ "เดินเข้าไปข้างใน" ได้เลยโดยไม่ต้องรอให้ครบทั้งก้อน
const ENTER = new Set([ID.SEGMENT, ID.INFO, ID.TRACKS, ID.TRACK_ENTRY, ID.AUDIO, ID.CLUSTER, ID.BLOCK_GROUP])

/** อ่านเลขความยาวแปรผันของ EBML — คืน null ถ้าไบต์ยังมาไม่ครบ */
function readVint(buf, pos, keepMarker) {
  if (pos >= buf.length) return null
  const first = buf[pos]
  if (first === 0) return { bad: true }
  let len = 1
  while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++
  if (pos + len > buf.length) return null
  let value = keepMarker ? first : first & (0xff >> len)
  let allOnes = value === (0xff >> len)
  for (let i = 1; i < len; i++) {
    value = value * 256 + buf[pos + i]
    if (buf[pos + i] !== 0xff) allOnes = false
  }
  return { value, len, unknown: !keepMarker && allOnes }
}

function readUint(buf, pos, len) {
  let v = 0
  for (let i = 0; i < len; i++) v = v * 256 + buf[pos + i]
  return v
}

function readFloat(buf, pos, len) {
  const dv = new DataView(buf.buffer, buf.byteOffset + pos, len)
  return len === 4 ? dv.getFloat32(0) : dv.getFloat64(0)
}

export class WebmDemuxer {
  constructor() {
    this.buf = new Uint8Array(0)
    this.skip = 0
    this.scale = 1e6
    this.tracks = []
    this.cur = null
    this.clusterTc = null
    this.audioTrack = null
    this.configSent = false
  }

  /** ตัดไบต์ค้างทิ้ง (ตอน YouTube สั่ง abort/กระโดดเวลา) แต่จำข้อมูลแทร็กไว้ */
  resetBytes() {
    this.buf = new Uint8Array(0)
    this.skip = 0
    this.clusterTc = null
  }

  /**
   * ป้อนไบต์ก้อนใหม่ → คืนรายการเหตุการณ์
   *   { kind: 'config', codec, codecPrivate, sampleRate, channels, codecDelay }
   *   { kind: 'frame', ts, data }
   */
  push(chunk) {
    const out = []
    let data = chunk
    if (this.skip > 0) {
      const n = Math.min(this.skip, data.length)
      this.skip -= n
      data = data.subarray(n)
      if (!data.length) return out
    }
    if (this.buf.length) {
      const joined = new Uint8Array(this.buf.length + data.length)
      joined.set(this.buf, 0)
      joined.set(data, this.buf.length)
      data = joined
    }
    const buf = data
    let pos = 0
    while (pos < buf.length) {
      const id = readVint(buf, pos, true)
      if (!id) break
      if (id.bad) { pos++; continue }
      const size = readVint(buf, pos + id.len, false)
      if (!size) break
      if (size.bad) { pos++; continue }
      const hdr = id.len + size.len
      const eid = id.value

      if (ENTER.has(eid)) {
        pos += hdr
        if (eid === ID.CLUSTER) this.clusterTc = null
        else if (eid === ID.TRACK_ENTRY) { this.cur = {}; this.tracks.push(this.cur) }
        continue
      }
      if (eid === ID.EBML) {
        // ส่วนหัวไฟล์ใหม่ = สตรีมเริ่มใหม่ (เปลี่ยนคุณภาพเสียง) → ล้างข้อมูลแทร็กเดิม
        this.tracks = []
        this.cur = null
        this.audioTrack = null
        this.configSent = false
        this.scale = 1e6
      }
      if (size.unknown) { pos += hdr; continue }
      const end = pos + hdr + size.value
      if (end > buf.length) {
        // element ใหญ่ที่ไม่ต้องใช้ (Cues, Void ฯลฯ) → ข้ามไบต์ที่จะตามมาโดยไม่เก็บ
        if (!this.isLeafWeNeed(eid)) {
          this.skip = end - buf.length
          pos = buf.length
        }
        break
      }
      this.leaf(eid, buf, pos + hdr, size.value, out)
      pos = end
    }
    this.buf = pos < buf.length ? buf.slice(pos) : new Uint8Array(0)
    return out
  }

  isLeafWeNeed(eid) {
    return eid === ID.SIMPLE_BLOCK || eid === ID.BLOCK || eid === ID.CODEC_PRIVATE || eid === ID.TIMECODE ||
      eid === ID.EBML || eid === ID.TIMECODE_SCALE || eid === ID.CODEC_ID || eid === ID.SAMPLING_FREQ ||
      eid === ID.CHANNELS || eid === ID.TRACK_NUMBER || eid === ID.TRACK_TYPE || eid === ID.CODEC_DELAY
  }

  leaf(eid, buf, p, len, out) {
    const t = this.cur
    switch (eid) {
      case ID.TIMECODE_SCALE: this.scale = readUint(buf, p, len); break
      case ID.TRACK_NUMBER: if (t) t.number = readUint(buf, p, len); break
      case ID.TRACK_TYPE: if (t) t.type = readUint(buf, p, len); break
      case ID.CODEC_ID: if (t) t.codec = String.fromCharCode(...buf.subarray(p, p + len)).replace(/\0+$/, ''); break
      case ID.CODEC_PRIVATE: if (t) t.codecPrivate = buf.slice(p, p + len); break
      case ID.CODEC_DELAY: if (t) t.codecDelay = readUint(buf, p, len); break
      case ID.SAMPLING_FREQ: if (t) t.sampleRate = readFloat(buf, p, len); break
      case ID.CHANNELS: if (t) t.channels = readUint(buf, p, len); break
      case ID.TIMECODE: this.clusterTc = readUint(buf, p, len); break
      case ID.SIMPLE_BLOCK:
      case ID.BLOCK: this.block(buf, p, len, out); break
      default: break
    }
  }

  block(buf, p, len, out) {
    if (this.clusterTc == null) return
    const tn = readVint(buf, p, false)
    if (!tn || tn.bad) return
    const track = this.findAudioTrack()
    if (!track || tn.value !== track.number) return
    const q = p + tn.len
    const rel = (buf[q] << 24 >> 16) | buf[q + 1] // int16 มีเครื่องหมาย
    const flags = buf[q + 2]
    if ((flags >> 1) & 3) return // เฟรมแบบรวมหลายก้อน (lacing) — YouTube ไม่ใช้กับ Opus
    if (!this.configSent) {
      this.configSent = true
      out.push({
        kind: 'config',
        codec: track.codec,
        codecPrivate: track.codecPrivate || null,
        sampleRate: track.sampleRate || 48000,
        channels: track.channels || 2,
        codecDelay: track.codecDelay || 0,
      })
    }
    out.push({
      kind: 'frame',
      ts: ((this.clusterTc + rel) * this.scale) / 1e9,
      data: buf.slice(q + 3, p + len),
    })
  }

  findAudioTrack() {
    if (this.audioTrack) return this.audioTrack
    this.audioTrack = this.tracks.find((t) => t.type === 2 || /^A_/.test(t.codec || '')) || null
    return this.audioTrack
  }
}

