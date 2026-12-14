// ==UserScript==
// @name         Stem Studio · ตัวตรวจ iPad (probe v2)
// @description  ตรวจว่า iPad Safari ดักเสียง YouTube ไปแยกเสียงได้ไหม — แสดงผลเป็นกล่องเล็กมุมซ้ายล่าง ไม่แก้อะไรในหน้า
// @version      2
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @match        https://music.youtube.com/*
// @run-at       document-end
// @inject-into  content
// @noframes
// ==/UserScript==
// สคริปต์นี้อยู่ในโลกแยกของแอป Userscripts (content) แล้วลองหลายวิธีเพื่อวางตัวดักเสียงลงในหน้า YouTube จริง (page)
// แต่ละวิธีสำเร็จหรือไม่ จะเขียนลงกล่องผลตรวจ แล้วกด "คัดลอกผล" ส่งให้ Claude ได้
;(() => {
  try { document.title = '🐱 ' + document.title } catch {}
  window.addEventListener('error', (ev) => { try { const d = document.getElementById('stem-probe-err') || document.documentElement.appendChild(Object.assign(document.createElement('div'), { id: 'stem-probe-err' })); d.style.cssText = 'position:fixed;top:60px;left:8px;z-index:2147483647;background:#c00;color:#fff;font:12px sans-serif;padding:6px;border-radius:6px;max-width:90vw'; d.textContent = '🐱 error: ' + ev.message + ' @' + ev.lineno } catch {} })
  if (window.__stemProbe) return
  window.__stemProbe = true
  const R = { ver: 1, at: new Date().toISOString(), ua: navigator.userAgent, host: location.host, inject: {}, env: {}, hook: null, tapB: null }

  // ---------- 1) สภาพเครื่อง (มองจากโลกแยก) ----------
  async function env() {
    const e = R.env
    e.MediaSource = typeof MediaSource !== 'undefined'
    e.ManagedMediaSource = typeof ManagedMediaSource !== 'undefined'
    const MS = typeof MediaSource !== 'undefined' ? MediaSource : (typeof ManagedMediaSource !== 'undefined' ? ManagedMediaSource : null)
    if (MS) {
      e.webmOpus = MS.isTypeSupported('audio/webm; codecs="opus"')
      e.mp4Aac = MS.isTypeSupported('audio/mp4; codecs="mp4a.40.2"')
    }
    e.AudioDecoder = typeof AudioDecoder !== 'undefined'
    if (e.AudioDecoder) {
      try { e.decOpus = (await AudioDecoder.isConfigSupported({ codec: 'opus', sampleRate: 48000, numberOfChannels: 2 })).supported } catch (x) { e.decOpus = 'err ' + x }
      try { e.decAac = (await AudioDecoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 44100, numberOfChannels: 2, description: new Uint8Array([0x12, 0x10]) })).supported } catch (x) { e.decAac = 'err ' + x }
    }
    e.webgpu = !!navigator.gpu
    if (navigator.gpu) { try { const a = await navigator.gpu.requestAdapter(); e.gpuAdapter = !!a; if (a && a.info) e.gpu = (a.info.vendor || '') + ' ' + (a.info.architecture || '') } catch (x) { e.gpuAdapter = 'err ' + x } }
    e.trustedTypes = typeof trustedTypes !== 'undefined'
    e.mem = navigator.deviceMemory || null
    e.cores = navigator.hardwareConcurrency || null
    draw()
  }

  // ---------- 2) ตัวดักเสียงที่ต้องไปอยู่ในหน้าจริง (เหมือน extension/main-hook.js แต่นับอย่างเดียว) ----------
  const HOOK = `(() => {
    if (window.__stemHookProbe) return; window.__stemHookProbe = true
    const st = { via: document.currentScript ? document.currentScript.dataset.via : '?', mse: typeof MediaSource, mms: typeof ManagedMediaSource, sbs: [], bytes: 0, head: '' }
    const put = () => { try { document.documentElement.setAttribute('data-stem-hook', JSON.stringify(st)) } catch {} }
    const wrap = (MS) => {
      if (!MS || MS.prototype.__stemW) return; MS.prototype.__stemW = true
      const add = MS.prototype.addSourceBuffer
      MS.prototype.addSourceBuffer = function (mime) { const sb = add.apply(this, arguments); try { st.sbs.push((MS.name || 'MS') + ' ' + mime); if (/^audio\\//i.test(String(mime))) sb.__stemA = 1; put() } catch {} return sb }
    }
    try { wrap(window.MediaSource) } catch {}
    try { wrap(window.ManagedMediaSource) } catch {}
    const SBs = [window.SourceBuffer, window.ManagedSourceBuffer].filter(Boolean)
    for (const SB of SBs) {
      if (SB.prototype.__stemW) continue; SB.prototype.__stemW = true
      const app = SB.prototype.appendBuffer
      SB.prototype.appendBuffer = function (d) {
        if (this.__stemA) { try { const u = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d); st.bytes += u.byteLength; if (!st.head) st.head = Array.from(u.slice(4, 12)).map((x) => x >= 32 && x < 127 ? String.fromCharCode(x) : '.').join(''); put() } catch {} }
        return app.apply(this, arguments)
      }
    }
    put()
  })()`

  // ---------- 3) ลองหลายวิธีวางตัวดักลงหน้าจริง ----------
  function nonce() { const s = document.querySelector('script[nonce]'); return s ? (s.nonce || s.getAttribute('nonce') || '') : '' }
  function tryInject(name, fn) {
    try { fn(); R.inject[name] = R.inject[name] || 'ส่งแล้ว' } catch (x) { R.inject[name] = 'พัง: ' + String(x).slice(0, 90) }
    setTimeout(() => { if (hookState() && hookState().via === name) R.inject[name] = '✅ ใช้ได้' ; draw() }, 300)
  }
  function scriptEl(name) { const s = document.createElement('script'); s.dataset.via = name; return s }
  let policy = null
  function tt() { if (policy) return policy; if (typeof trustedTypes === 'undefined') return null; try { policy = trustedTypes.createPolicy('stem-probe', { createScript: (x) => x, createScriptURL: (x) => x }) } catch (x) { R.inject.ttPolicy = 'สร้างไม่ได้: ' + String(x).slice(0, 80) } return policy }

  function injectAll() {
    if (hookState()) return
    // A: วิธีที่แอป Userscripts ใช้ (@inject-into page) — ใส่ข้อความลงแท็ก script ตรงๆ
    tryInject('A-plain', () => { const s = scriptEl('A-plain'); s.textContent = HOOK; (document.head || document.documentElement).appendChild(s); s.remove() })
    if (hookState()) return
    // B: ยืมรหัส nonce ของ YouTube + นโยบาย Trusted Types ของเราเอง
    tryInject('B-nonce-tt', () => { const p = tt(); const s = scriptEl('B-nonce-tt'); const n = nonce(); if (!n) throw new Error('ยังไม่เจอ nonce'); s.nonce = n; s.textContent = p ? p.createScript(HOOK) : HOOK; (document.head || document.documentElement).appendChild(s); s.remove() })
    if (hookState()) return
    // C: nonce + ไฟล์ blob
    tryInject('C-nonce-blob', () => { const p = tt(); const s = scriptEl('C-nonce-blob'); const n = nonce(); if (!n) throw new Error('ยังไม่เจอ nonce'); s.nonce = n; const u = URL.createObjectURL(new Blob([HOOK], { type: 'text/javascript' })); s.src = p ? p.createScriptURL(u) : u; (document.head || document.documentElement).appendChild(s) })
    if (hookState()) return
    // D: ตัวจัดการหน้าที่ wrappedJSObject / unsafeWindow (บางรุ่นมี)
    tryInject('D-unsafeWindow', () => { const w = (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window.wrappedJSObject; if (!w || w === window) throw new Error('ไม่มี'); w.eval(HOOK) })
  }
  function hookState() { try { const a = document.documentElement.getAttribute('data-stem-hook'); return a ? JSON.parse(a) : null } catch { return null } }

  // ---------- 4) ทางสำรอง B: ดักเสียงจากวิดีโอตรงๆ (ไม่ต้องเข้าหน้าจริง แต่ได้ทีละวินาทีแบบสด ไม่มีเสียงล่วงหน้า) ----------
  let ac = null
  async function tapVideo() {
    const v = document.querySelector('#movie_player video') || document.querySelector('video')
    if (!v) { R.tapB = 'ไม่เจอวิดีโอ'; return draw() }
    try {
      ac = ac || new AudioContext()
      await ac.resume()
      const src = ac.createMediaElementSource(v)
      const an = ac.createAnalyser(); an.fftSize = 2048
      src.connect(an); src.connect(ac.destination)
      const buf = new Float32Array(an.fftSize)
      let peak = 0, n = 0
      const iv = setInterval(() => {
        an.getFloatTimeDomainData(buf); let m = 0; for (const x of buf) m = Math.max(m, Math.abs(x)); peak = Math.max(peak, m); n++
        R.tapB = (peak > 0.001 ? '✅ ได้ยินเสียง' : '⏳ ยังเงียบ (กดเล่นวิดีโอ)') + ' peak=' + peak.toFixed(3) + ' rate=' + ac.sampleRate
        draw(); if (n > 40) clearInterval(iv)
      }, 250)
    } catch (x) { R.tapB = 'พัง: ' + String(x).slice(0, 100); draw() }
  }

  // ---------- กล่องผลตรวจ (สร้างด้วย DOM ล้วน ไม่ใช้ innerHTML เพราะ YouTube บังคับ Trusted Types) ----------
  let box = null, pre = null
  function mk(tag, css, text) { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e }
  function ui() {
    if (box) return
    box = mk('div', 'position:fixed;left:8px;top:120px;z-index:2147483647;max-width:min(92vw,460px);max-height:55vh;overflow:auto;background:#111c;color:#fff;font:12px/1.35 -apple-system,system-ui,sans-serif;border:1px solid #f6a;border-radius:10px;padding:8px;backdrop-filter:blur(6px)')
    const bar = mk('div', 'display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap')
    const btn = (t, f) => { const b = mk('button', 'font:inherit;padding:4px 8px;border-radius:6px;border:0;background:#f6a;color:#000', t); b.addEventListener('click', f); bar.appendChild(b) }
    btn('📋 คัดลอกผล', async () => { const t = JSON.stringify(R, null, 1); try { await navigator.clipboard.writeText(t); flash('คัดลอกแล้ว') } catch { prompt('คัดลอกข้อความนี้', t) } })
    btn('🔊 ทดสอบทางสำรอง', tapVideo)
    btn('🔁 ลองใหม่', () => { injectAll(); env() })
    btn('✕', () => { box.remove(); box = null })
    pre = mk('pre', 'margin:0;white-space:pre-wrap;word-break:break-word')
    box.append(mk('b', '', '🐱 Stem Studio · ตัวตรวจ iPad'), bar, pre)
    (document.body || document.documentElement).appendChild(box)
  }
  function flash(t) { if (pre) { const o = pre.textContent; pre.textContent = t; setTimeout(() => { pre.textContent = o }, 900) } }
  function verdict() {
    const h = R.hook
    if (!h) return '❌ ยังวางตัวดักในหน้าไม่ได้ (ดูวิธี A–D ข้างล่าง) — ถ้าทุกวิธีพัง ให้กด 🔊 ทดสอบทางสำรอง'
    if (!h.bytes) return '⏳ วางตัวดักได้แล้ว (' + h.via + ') — เปิดคลิปใหม่/กดเล่น แล้วรอดูไบต์เสียง'
    const a = (h.sbs.find((s) => /audio/i.test(s)) || '')
    return '✅ ดักเสียงได้ ' + (h.bytes / 1048576).toFixed(1) + ' MB · ' + a + (/opus|webm/i.test(a) ? ' (ตัวถอด Opus เดิมใช้ได้)' : /mp4a|mp4/i.test(a) ? ' (ต้องใช้ตัวถอด AAC ใหม่ mp4aac_v1.js)' : '')
  }
  function draw() {
    R.hook = hookState()
    ui(); if (!pre) return
    const e = R.env, L = []
    L.push(verdict())
    L.push('— เครื่อง —')
    L.push('MSE ' + e.MediaSource + ' · MMS ' + e.ManagedMediaSource + ' · webm/opus ' + e.webmOpus + ' · mp4/aac ' + e.mp4Aac)
    L.push('ถอดเสียง WebCodecs ' + e.AudioDecoder + ' (opus ' + e.decOpus + ', aac ' + e.decAac + ')')
    L.push('WebGPU ' + e.webgpu + ' adapter ' + e.gpuAdapter + (e.gpu ? ' ' + e.gpu : ''))
    L.push('— วางตัวดัก —')
    for (const k of Object.keys(R.inject)) L.push(k + ': ' + R.inject[k])
    if (R.hook) L.push('ในหน้าจริง: MSE ' + R.hook.mse + ' · MMS ' + R.hook.mms + ' · ' + R.hook.sbs.join(' | ') + ' · หัวไฟล์ "' + R.hook.head + '"')
    if (R.tapB) L.push('ทางสำรอง: ' + R.tapB)
    pre.textContent = L.join('\n')
  }

  injectAll()
  env()
  // YouTube อาจยังไม่ใส่ nonce ตอนเริ่มหน้า → ลองซ้ำตอนหน้าโหลดเสร็จ
  document.addEventListener('DOMContentLoaded', () => { injectAll(); draw() })
  window.addEventListener('load', () => { injectAll(); draw() })
  setInterval(() => { try { draw() } catch (x) { try { document.title = '🐱ERR ' + x } catch {} } }, 1500)
  try { draw() } catch (x) { document.title = '🐱ERR ' + x }
})()
