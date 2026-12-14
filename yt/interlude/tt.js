// เพลงคั่นจาก TikTok: ตัวเล่นทางการของ TikTok (ฝังแบบที่เว็บทั่วไปใช้) — ไม่ดาวน์โหลดเสียง/คลิป
// อยู่ในช่องปกของการ์ดเรืองแสง · ส่งเวลาเล่น/สถานะเสียงให้การ์ด
// ⚠ ค่าตัวเล่นชุดนี้ = ชุดที่ใช้ได้จริง (วัด 20 พ.ย. 10:56 และ 21 พ.ย. 00:34: เล่น · มีเสียง · เวลาเดิน) — อย่าเปลี่ยนโดยไม่ทดสอบบนเครื่อง
// 21 พ.ย. วัดจริง: ตัวเล่น TikTok ล้มเป็นพักๆ (SERVER_ERROR 2001 / "Unable to load player — Please refresh") คลิปเดียวกันเล่นได้บ้างไม่ได้บ้าง
// → ล้มแล้วโหลดใหม่เอง สูงสุด 5 ครั้ง สลับแบบไม่ใช้คุกกี้ (เหมือนเบราว์เซอร์ใหม่) กับแบบปกติ · ครบแล้วยังล้มค่อยบอกการ์ดว่าเล่นไม่ได้
const id = (new URLSearchParams(location.search).get('id') || '').replace(/\D/g, '')
const Q = 'autoplay=1&muted=0&loop=1&controls=0&progress_bar=0&play_button=0&volume_control=0&fullscreen_button=0&timestamp=0&music_info=0&description=0&rel=0&native_context_menu=0&closed_caption=0'
const TRIES = 5, WAIT = [1500, 2500, 4000, 6000]
let f = null, attempt = 0, retryT = 0, quietT = 0, gotMsg = false
let msgs = 0, lastType = '', muted = null, unmutedOk = false, playing = false
const report = () => parent.postMessage({ stemTT: 'diag', msgs, lastType, muted }, '*')
function load() {
  if (!id) return
  if (f) { f.src = 'about:blank'; f.remove() }
  f = document.createElement('iframe')
  // ครั้งคู่ = ไม่ส่งคุกกี้/ล็อกอิน TikTok ของเจ้าของเครื่อง (ไม่ลบคุกกี้ของเจ้าของ) · ครั้งคี่ = แบบปกติ
  if (attempt % 2 === 0) { f.credentialless = true; f.setAttribute('credentialless', '') }
  f.src = 'https://www.tiktok.com/player/v1/' + id + '?' + Q + (attempt ? '&_r=' + attempt : '')
  f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'
  f.referrerPolicy = 'strict-origin-when-cross-origin'
  document.body.appendChild(f)
  // ตัวเล่นบางครั้งเงียบไปเลย ไม่ส่งทั้งพร้อมและล้ม (วัดจริง 21 พ.ย. 00:48: ค้างที่ 'ลองใหม่ 3/4' ตลอด) → 12 วิไม่มีข่าว = นับว่าล้ม
  gotMsg = false; clearTimeout(quietT)
  quietT = setTimeout(() => { if (!gotMsg && !playing) fail('ไม่ตอบ 12 วิ') }, 12000)
}
function fail(why) {
  clearTimeout(quietT)
  if (attempt + 1 < TRIES) {
    // ยังไม่ยอมแพ้: บอกการ์ดว่ากำลังลองใหม่ (ไม่มีคำว่า Error → แผงยังไม่ข้ามคลิป)
    lastType = 'ลองใหม่ ' + (attempt + 1) + '/' + (TRIES - 1) + ' (' + why + ')'; report()
    clearTimeout(retryT); retryT = setTimeout(() => { attempt++; load() }, WAIT[Math.min(attempt, WAIT.length - 1)])
    return
  }
  lastType = 'onPlayerError:' + why + ' · ลองแล้ว ' + TRIES + ' ครั้ง'; report()
}
window.addEventListener('message', (e) => {
  if (!f || e.source !== f.contentWindow) return
  let host = ''
  try { host = new URL(e.origin).hostname } catch { return }
  if (!/tiktok\.com$/.test(host)) return
  let m = e.data
  if (typeof m === 'string') { try { m = JSON.parse(m) } catch { return } }
  if (!m || !m['x-tiktok-player']) return
  msgs++; gotMsg = true
  const isErr = m.type === 'onError' || m.type === 'onPlayerError'
  if (isErr && !playing) { fail(JSON.stringify(m.value).slice(0, 60)); return }
  lastType = m.type + (attempt ? ' (โหลดครั้งที่ ' + (attempt + 1) + ')' : '')
  if (m.type === 'onCurrentTime' && m.value) { playing = true; parent.postMessage({ stemTT: 'time', t: Number(m.value.currentTime) || 0, d: Number(m.value.duration) || 0 }, '*') }
  if (m.type === 'onStateChange') parent.postMessage({ stemTT: 'state', v: m.value }, '*')
  if (m.type === 'onMute') { muted = !!m.value; if (!muted) unmutedOk = true; parent.postMessage({ stemTT: 'mute', v: muted }, '*') }
  if (m.type === 'onPlayerReady' || (m.type === 'onMute' && m.value)) kick()
  if (msgs % 10 === 1) report()
})
function kick() { if (f && f.contentWindow) for (const type of ['unMute', 'play']) f.contentWindow.postMessage({ type, value: null, 'x-tiktok-player': true }, '*') }
load()
// สั่งเปิดเสียง + เล่นทุก 1.5 วิ จนกว่าตัวเล่นยืนยันว่าเปิดเสียงแล้ว (ไม่เกิน 120 วิ เผื่อเวลาลองโหลดใหม่)
{
  const t0 = Date.now()
  const iv = setInterval(() => { if (unmutedOk || Date.now() - t0 > 120000) { clearInterval(iv); report(); return } kick() }, 1500)
  document.addEventListener('pointerdown', kick, true)
}

