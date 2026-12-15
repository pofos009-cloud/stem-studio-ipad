// ==UserScript==
// @name         Stem Studio · แยกเสียง YouTube (iPad)
// @description  แยกเสียงร้อง กลอง กีตาร์ เบส เปียโน ในคลิป YouTube ด้วย AI ในเครื่อง — ตัวเดียวกับส่วนเสริมในคอม (แผงโหลดจาก GitHub Pages)
// @version      1.0.14
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @match        https://music.youtube.com/*
// @run-at       document-start
// @inject-into  content
// @noframes
// ==/UserScript==
// สร้างด้วย tools/make-ipad-yt.cjs จาก extension/main-hook.js + extension/content.js (ห้ามแก้ตรงนี้)
;(() => {
  if (window.__stemUS) return
  window.__stemUS = true
  const STEM_BASE = "https://pofos009-cloud.github.io/stem-studio-ipad/yt/"

  // YouTube บังคับ Trusted Types → แผงของเราใส่ HTML ผ่านนโยบายของเราเอง (ใช้เฉพาะข้อความที่สคริปต์นี้สร้าง)
  let pol = null
  try { if (window.trustedTypes && trustedTypes.createPolicy) pol = trustedTypes.createPolicy('stem-ui', { createHTML: (s) => s, createScript: (s) => s }) } catch { /* มีชื่อนี้แล้ว */ }
  if (pol) {
    const d = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML')
    Object.defineProperty(Element.prototype, 'innerHTML', { configurable: true, enumerable: d.enumerable, get() { return d.get.call(this) }, set(v) { d.set.call(this, typeof v === 'string' ? pol.createHTML(v) : v) } })
  }

  // วางตัวดักเสียงลงในหน้า YouTube จริง: ยืม nonce ของหน้า + นโยบาย Trusted Types (วิธีปกติของแอป Userscripts โดนบล็อก)
  const HOOK = "// รันในหน้า YouTube เอง (world: MAIN) ก่อนสคริปต์ของ YouTube — ดักไบต์เสียงที่ตัวเล่นป้อนให้ MediaSource\n// ทำให้ได้เสียงล่วงหน้าตามที่ YouTube โหลดไว้ (ปกติ 30–120 วิ) ไปแยกก่อนถึงตำแหน่งที่เล่นจริง\n// ไม่แก้ไขข้อมูลที่ส่งให้ตัวเล่น — แค่สำเนาออกมา\n(() => {\n  if (window.__stemHook) return\n  if (/[?&]stem_inter=1(&|$)/.test(location.search)) return // หน้าต่างเพลงคั่น ไม่ต้องดักเสียง\n  window.__stemHook = true\n  const MSx = window.MediaSource || window.ManagedMediaSource // iPad: MSE หรือ ManagedMediaSource\n  const SBx = window.SourceBuffer || window.ManagedSourceBuffer\n  if (!MSx || !SBx) return\n  document.documentElement.setAttribute('data-stem-hook', '1')\n\n  let nextMs = 1\n  let nextSb = 1\n  const msIds = new WeakMap()\n  const post = (msg, transfer) => {\n    try { window.postMessage(Object.assign({ __stem: 1 }, msg), location.origin, transfer || []) } catch { /* ไม่เป็นไร */ }\n  }\n  const idOf = (ms) => {\n    let id = msIds.get(ms)\n    if (!id) { id = nextMs++; msIds.set(ms, id) }\n    return id\n  }\n\n  const origUrl = URL.createObjectURL\n  URL.createObjectURL = function (obj) {\n    const url = origUrl.apply(this, arguments)\n    try { if (obj instanceof MSx) post({ type: 'ms-url', ms: idOf(obj), url }) } catch { /* ไม่เป็นไร */ }\n    return url\n  }\n\n  const origAdd = MSx.prototype.addSourceBuffer\n  MSx.prototype.addSourceBuffer = function (mime) {\n    const sb = origAdd.apply(this, arguments)\n    try {\n      if (/^audio\\//i.test(String(mime))) {\n        sb.__stem = { id: nextSb++, ms: idOf(this) }\n        post({ type: 'sb-add', sb: sb.__stem.id, ms: sb.__stem.ms, mime: String(mime) })\n      }\n    } catch { /* ไม่เป็นไร */ }\n    return sb\n  }\n\n  const origAppend = SBx.prototype.appendBuffer\n  SBx.prototype.appendBuffer = function (data) {\n    const tag = this.__stem\n    if (tag) {\n      try {\n        const u8 = ArrayBuffer.isView(data)\n          ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)\n          : new Uint8Array(data)\n        const copy = u8.slice()\n        post({ type: 'sb-data', sb: tag.id, ms: tag.ms, off: this.timestampOffset || 0, data: copy.buffer }, [copy.buffer])\n      } catch { /* ไม่เป็นไร */ }\n    }\n    return origAppend.apply(this, arguments)\n  }\n\n  // คำสั่งจากแผง: ลดความละเอียดภาพระหว่างแยกเสียง (การ์ดจอเหลือแรงให้ AI) แล้วคืนเป็นอัตโนมัติเมื่อปิด\n  const RANK = ['tiny', 'small', 'medium', 'large', 'hd720', 'hd1080', 'hd1440', 'hd2160', 'highres']\n  let capped = false\n  window.addEventListener('message', (e) => {\n    const d = e.data\n    if (e.source !== window || !d || !d.__stemq) return\n    const p = document.getElementById('movie_player')\n    if (!p || typeof p.setPlaybackQualityRange !== 'function') return\n    try {\n      if (d.q === 'rate1') { if (typeof p.setPlaybackRate === 'function' && p.getPlaybackRate && p.getPlaybackRate() !== 1) p.setPlaybackRate(1); return } // คืนความเร็วปกติให้ตัวเล่น YouTube\n      if (d.q === 'rateN') { const ad = p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting'); if (!ad && typeof p.setPlaybackRate === 'function' && d.rate >= 1 && d.rate <= 2 && p.getPlaybackRate() !== d.rate) p.setPlaybackRate(d.rate); return } // 📥 เตรียมเพลง: ตั้งความเร็วผ่านตัวเล่น YouTube (ตั้งที่วิดีโอตรงๆ ตัวเล่นตั้งกลับเป็น 1) · โฆษณาไม่เร่ง\n      if (d.q === 'next') { if (typeof p.nextVideo === 'function') p.nextVideo(); return } // ⏭ เพลงถัดไป\n      if (d.q === 'restore') {\n        if (capped) p.setPlaybackQualityRange('auto', 'auto')\n        capped = false\n        return\n      }\n      const levels = (p.getAvailableQualityLevels && p.getAvailableQualityLevels()) || []\n      const cur = p.getPlaybackQuality && p.getPlaybackQuality()\n      const want = RANK.indexOf(d.q)\n      if (want < 0 || (cur && RANK.indexOf(cur) >= 0 && RANK.indexOf(cur) <= want && capped)) return\n      // เลือกระดับสูงสุดที่ไม่เกินที่ต้องการ\n      const pick = levels.filter((q) => RANK.indexOf(q) >= 0 && RANK.indexOf(q) <= want).sort((a, b) => RANK.indexOf(b) - RANK.indexOf(a))[0]\n      if (pick) { p.setPlaybackQualityRange(pick, pick); capped = true }\n    } catch { /* ตัวเล่นยังไม่พร้อม */ }\n  })\n\n  // ---------- เนื้อเพลงจากคำบรรยายของคลิป (น้องแมวเนื้อเพลง) ----------\n  let liveTimer = null, liveStyle = null, liveOpened = false\n  function liveOff() {\n    if (liveTimer) clearInterval(liveTimer)\n    liveTimer = null\n    if (liveStyle) liveStyle.remove()\n    liveStyle = null\n    if (liveOpened) { try { document.getElementById('movie_player').unloadModule('captions') } catch { /* ไม่เป็นไร */ } }\n    liveOpened = false\n  }\n  function liveOn(pl, lang, tlang = '') {\n    liveOff()\n    // 🌐 ซับแปล: YouTube ไม่ให้ดึงไฟล์คำบรรยายตรงแล้ว (20 พ.ย.) → สั่งตัวเล่นแสดงคำบรรยายแบบแปล แล้วอ่านจากจอ\n    const tx = !!(tlang && !String(lang || '').toLowerCase().startsWith(tlang.toLowerCase().split('-')[0]))\n    try { pl.loadModule('captions'); pl.setOption('captions', 'track', tx ? { languageCode: lang, translationLanguage: { languageCode: tlang } } : { languageCode: lang }); liveOpened = true } catch { /* ไม่เป็นไร */ }\n    liveStyle = document.createElement('style')\n    liveStyle.textContent = '.ytp-caption-window-container{opacity:0!important}' // ซ่อนคำบรรยายตัวเล็กของ YouTube (เราโชว์ตัวใหญ่แทน)\n    document.head.appendChild(liveStyle)\n    let last = null\n    liveTimer = setInterval(() => {\n      const t = Array.from(document.querySelectorAll('.ytp-caption-segment')).map((e) => e.textContent).join(' ').replace(/\\s+/g, ' ').trim()\n      if (t !== last) { last = t; post({ type: 'lyr-live', text: t, tr: tx }) }\n    }, 250)\n  }\n  let wantTl = '' // ภาษาคำแปลที่แผงอยากได้ (จากคำสั่ง get ล่าสุด)\n  async function getLyrics(want, tries = 0, tlang = '') {\n    wantTl = tlang || ''\n    // หน้าจำลอง (ทดสอบ) ใส่เนื้อเพลงตัวอย่างไว้ที่ window.__simLyrics\n    if (Array.isArray(window.__simLyrics)) return post({ type: 'lyrics', vid: 'sim', lang: 'th', mode: 'full', lines: window.__simLyrics })\n    const pl = document.getElementById('movie_player')\n    let pr = null\n    try { pr = pl && pl.getPlayerResponse ? pl.getPlayerResponse() : null } catch { /* ยังไม่พร้อม */ }\n    const vid = pr && pr.videoDetails ? pr.videoDetails.videoId : null\n    // เปลี่ยนเพลงแล้วแต่ตัวเล่นยังเป็นคลิปเก่า → รอแล้วลองใหม่ (ไม่ส่งเนื้อเพลงเพลงเก่ามาโชว์กับเพลงใหม่)\n    if (want && vid !== want) {\n      if (tries < 8) setTimeout(() => getLyrics(want, tries + 1, tlang), 1000)\n      else post({ type: 'lyrics', vid: want, mode: 'none', lines: [] })\n      return\n    }\n    const tracks = (pr && pr.captions && pr.captions.playerCaptionsTracklistRenderer && pr.captions.playerCaptionsTracklistRenderer.captionTracks) || []\n    if (!tracks.length) return post({ type: 'lyrics', vid, mode: 'none', lines: [] })\n    // เลือก: คำบรรยายที่คนพิมพ์ > อัตโนมัติ · ไทย > อังกฤษ > อื่นๆ\n    const score = (t) => (t.kind === 'asr' ? 0 : 10) + (/^th/.test(t.languageCode) ? 5 : /^en/.test(t.languageCode) ? 1 : 0)\n    const tr = tracks.slice().sort((a, b) => score(b) - score(a))[0]\n    const lang = tr.languageCode\n    try {\n      const r = await fetch(tr.baseUrl + (/[?&]fmt=/.test(tr.baseUrl) ? '' : '&fmt=json3'), { credentials: 'include' })\n      const txt = await r.text()\n      if (txt) {\n        const j = JSON.parse(txt)\n        const lines = (j.events || [])\n          .filter((e) => e.segs && !e.aAppend)\n          .map((e) => ({ t: (e.tStartMs || 0) / 1000, d: (e.dDurationMs || 0) / 1000, s: e.segs.map((x) => x.utf8 || '').join('').replace(/\\s+/g, ' ').trim() }))\n          .filter((l) => l.s && !/^\\[[^\\]]*\\]$/.test(l.s)) // ตัด [Music] [เพลง]\n        if (lines.length) {\n          liveOff(); post({ type: 'lyrics', vid, lang, mode: 'full', asr: tr.kind === 'asr', lines })\n          // 🌐 ซับแปล: ภาษาไม่ตรงกับที่อยากอ่าน → ขอคำแปลอัตโนมัติของ YouTube (คำบรรยายชุดเดียวกัน เวลาเดียวกัน)\n          if (tlang && !String(lang || '').toLowerCase().startsWith(tlang.toLowerCase().split('-')[0]) && tr.isTranslatable !== false) {\n            try {\n              const r2 = await fetch(tr.baseUrl.replace(/([?&])fmt=[^&]*/, '$1fmt=json3') + (/[?&]fmt=/.test(tr.baseUrl) ? '' : '&fmt=json3') + '&tlang=' + encodeURIComponent(tlang), { credentials: 'include' })\n              const j2 = JSON.parse(await r2.text() || '{}')\n              const tl = (j2.events || []).filter((e) => e.segs && !e.aAppend).map((e) => ({ t: (e.tStartMs || 0) / 1000, d: (e.dDurationMs || 0) / 1000, s: e.segs.map((x) => x.utf8 || '').join('').replace(/\\s+/g, ' ').trim() })).filter((l) => l.s && !/^\\[[^\\]]*\\]$/.test(l.s))\n              if (tl.length) post({ type: 'lyrics-tr', vid, lang: tlang, from: lang, lines: tl })\n              else liveOn(pl, lang, tlang) // ไฟล์คำแปลว่าง → ให้ตัวเล่นแสดงคำบรรยายแบบแปล แล้วอ่านจากจอ (แถวคำแปล)\n            } catch { liveOn(pl, lang, tlang) /* ขอไฟล์คำแปลไม่ได้ → อ่านคำแปลจากจอแทน */ }\n          }\n          return\n        }\n      }\n    } catch { /* ขอไฟล์ไม่ได้ → อ่านจากจอแทน */ }\n    liveOn(pl, lang, tlang)\n    post({ type: 'lyrics', vid, lang, mode: 'live', asr: tr.kind === 'asr', lines: [] })\n  }\n  // ---- ดักคำบรรยายที่ตัวเล่นโหลดเอง ----\n  const capLines = (txt) => { try { const j = JSON.parse(txt); return (j.events || []).filter((e) => e.segs && !e.aAppend).map((e) => ({ t: (e.tStartMs || 0) / 1000, d: (e.dDurationMs || 0) / 1000, s: e.segs.map((x) => x.utf8 || '').join('').replace(/\\s+/g, ' ').trim() })).filter((l) => l.s && !/^\\[[^\\]]*\\]$/.test(l.s)) } catch { return [] } }\n  const capSeen = new Set()\n  const ofetch = window.fetch\n  async function capFetch(url) { try { const r = await ofetch.call(window, url, { credentials: 'include' }); return capLines(await r.text()) } catch { return [] } }\n  async function onCaption(url, txt) {\n    try {\n      const u = new URL(url, location.href), vid = u.searchParams.get('v')\n      if (!vid) return\n      if (!/[?&]fmt=json3/.test(u.search)) { u.searchParams.set('fmt', 'json3'); txt = '' } // ไม่ใช่ json3 → ขอใหม่แบบ json3 (URL เดิมมีรหัสยืนยัน)\n      const tl = u.searchParams.get('tlang') || '', lang = u.searchParams.get('lang') || '', asr = u.searchParams.get('kind') === 'asr'\n      const key = vid + '|' + lang + '|' + tl\n      if (capSeen.has(key)) return\n      capSeen.add(key)\n      const lines = txt ? capLines(txt) : await capFetch(u.toString())\n      if (!lines.length) { capSeen.delete(key); return }\n      if (tl) {\n        post({ type: 'lyrics-tr', vid, lang: tl, from: lang, lines })\n        const o = new URL(u.toString()); o.searchParams.delete('tlang') // ได้แต่คำแปล → ขอภาษาเดิมด้วย\n        const k0 = vid + '|' + lang + '|'\n        if (!capSeen.has(k0)) { const L0 = await capFetch(o.toString()); if (L0.length) { capSeen.add(k0); post({ type: 'lyrics', vid, lang, mode: 'full', asr, lines: L0, via: 'player' }) } }\n      } else {\n        post({ type: 'lyrics', vid, lang, mode: 'full', asr, lines, via: 'player' })\n        if (wantTl && !lang.toLowerCase().startsWith(wantTl.toLowerCase().split('-')[0])) { // อยากได้คำแปล → ขอไฟล์คำแปลด้วย URL เดียวกัน\n          const t2 = new URL(u.toString()); t2.searchParams.set('tlang', wantTl)\n          const k2 = vid + '|' + lang + '|' + wantTl\n          if (!capSeen.has(k2)) { const L2 = await capFetch(t2.toString()); if (L2.length) { capSeen.add(k2); post({ type: 'lyrics-tr', vid, lang: wantTl, from: lang, lines: L2 }) } }\n        }\n      }\n    } catch { /* ไม่เป็นไร */ }\n  }\n  window.fetch = function (input) {\n    const p = ofetch.apply(this, arguments)\n    try { const url = typeof input === 'string' ? input : input && input.url; if (url && url.includes('/api/timedtext')) p.then((r) => r.clone().text().then((t) => onCaption(url, t))).catch(() => {}) } catch { /* ไม่เป็นไร */ }\n    return p\n  }\n  const xOpen = XMLHttpRequest.prototype.open, xSend = XMLHttpRequest.prototype.send\n  XMLHttpRequest.prototype.open = function (m, url) { try { this.__stemCap = String(url || '').includes('/api/timedtext') ? String(url) : '' } catch { /* ไม่เป็นไร */ } return xOpen.apply(this, arguments) }\n  XMLHttpRequest.prototype.send = function () { if (this.__stemCap) { const url = this.__stemCap; this.addEventListener('load', () => { let t = ''; try { t = this.responseType === '' || this.responseType === 'text' ? this.responseText : '' } catch { /* ไม่เป็นไร */ } onCaption(url, t) }) } return xSend.apply(this, arguments) }\n  window.addEventListener('message', (e) => {\n    const d = e.data\n    if (e.source !== window || !d || !d.__stemlyr) return\n    if (d.cmd === 'get') getLyrics(d.vid || null, 0, d.tlang || '')\n    else if (d.cmd === 'off') liveOff()\n  })\n\n  const origAbort = SBx.prototype.abort\n  SBx.prototype.abort = function () {\n    if (this.__stem) post({ type: 'sb-abort', sb: this.__stem.id, ms: this.__stem.ms })\n    return origAbort.apply(this, arguments)\n  }\n})()\n\n\n;(() => {\n  try {\n    const v = document.querySelector('#movie_player video') || document.querySelector('video')\n    if (!v || !/^blob:/.test(v.currentSrc || v.src || '')) return\n    const p = document.getElementById('movie_player')\n    const vd = p && p.getVideoData && p.getVideoData()\n    if (!vd || !vd.video_id || !p.loadVideoById) return\n    const t = p.getCurrentTime ? p.getCurrentTime() : 0\n    const paused = v.paused\n    p.loadVideoById({ videoId: vd.video_id, startSeconds: t })\n    if (paused) setTimeout(() => { try { p.pauseVideo() } catch { /* ไม่เป็นไร */ } }, 800)\n  } catch { /* ไม่เป็นไร */ }\n})()\n"
  const hooked = () => document.documentElement && document.documentElement.getAttribute('data-stem-hook') === '1'
  function inject() {
    if (hooked()) return true
    const ns = document.querySelector('script[nonce]')
    const n = ns ? (ns.nonce || ns.getAttribute('nonce') || '') : ''
    try {
      const s = document.createElement('script')
      if (n) s.nonce = n
      s.textContent = pol ? pol.createScript(HOOK) : HOOK
      ;(document.head || document.documentElement).appendChild(s)
      s.remove()
    } catch { /* ยังวางไม่ได้ */ }
    return hooked()
  }
  if (!inject()) {
    const mo = new MutationObserver(() => { if (inject()) mo.disconnect() })
    mo.observe(document, { childList: true, subtree: true })
    setTimeout(() => mo.disconnect(), 20000)
  }
  window.__stemHookOk = hooked;

// สคริปต์ในหน้า YouTube (โลกแยกของส่วนเสริม): ส่งต่อไบต์เสียงที่ดักได้ให้แผง · บอกสถานะวิดีโอ ·
// ทำตามคำสั่งแผง (ปิดเสียงต้นฉบับ หยุด/เล่นวิดีโอ) · วางแผงไว้มุมขวาบนของวิดีโอ
(() => {
  if (window.top !== window || window.__stemContent) return
  if (/[?&]stem_inter=1(&|$)/.test(location.search)) return // หน้าต่าง YouTube เพลงคั่นที่แผงเปิด — ไม่ใช่หน้าหลัก ไม่ต้องทำงาน
  window.__stemContent = true

  const api = null // iPad: ไม่ใช่ส่วนเสริม (ถ้าใช้ chrome.runtime ของแอป Userscripts จะได้ที่อยู่ผิด)
  const PANEL_URL = api ? api.runtime.getURL('panel.html') : (STEM_BASE + 'panel.html')
  const PANEL_ORIGIN = new URL(PANEL_URL, location.href).origin
  const W = 340
  const PAGE_VER = 11 // รุ่นสคริปต์ในหน้า — แผงใช้แยกว่าหน้ายังเป็นตัวเก่าไหม
  const MAX_MS = 3 // จำ MediaSource ล่าสุดไว้กี่ตัว (คลิปหลัก + โฆษณา)

  const streams = new Map() // sb → { ms, mime, items: [{data, off} | {abort}] }
  const msUrls = new Map()
  const msOrder = []
  let frame = null
  function rateReset() {
    try { sessionStorage.removeItem('stem-held-rate') } catch { /* ไม่เป็นไร */ }
    if (video && video.playbackRate !== 1) video.playbackRate = 1
    window.postMessage({ __stemq: 1, q: 'rate1' }, location.origin)
  }
  let launcher = null
  let ready = false
  let shown = false
  let minimized = false
  let height = 600
  let video = null
  let pausedByUs = false
  let pzLast = null, userActAt = 0

  // ---------- จากตัวดักในหน้า ----------
  window.addEventListener('message', (e) => {
    const d = e.data
    if (e.source === window && d && d.__stem) return fromHook(d)
    if (frame && e.source === frame.contentWindow && d && d.__stemp) return fromPanel(d)
  })

  function touchMs(ms) {
    const i = msOrder.indexOf(ms)
    if (i >= 0) msOrder.splice(i, 1)
    msOrder.push(ms)
    while (msOrder.length > MAX_MS) {
      const old = msOrder.shift()
      for (const [sb, s] of streams) if (s.ms === old) streams.delete(sb)
    }
  }

  function fromHook(d) {
    if (d.type === 'ms-url') {
      msUrls.set(d.url, d.ms)
    } else if (d.type === 'sb-add') {
      touchMs(d.ms)
      streams.set(d.sb, { ms: d.ms, mime: d.mime, items: [] })
      toPanel({ type: 'sb-add', sb: d.sb, ms: d.ms, mime: d.mime })
    } else if (d.type === 'sb-data') {
      const s = streams.get(d.sb)
      if (!s) return
      s.items.push({ data: d.data, off: d.off })
      s.bytes = (s.bytes || 0) + d.data.byteLength
      // คลิปยาว: เก็บไว้ส่งซ้ำแค่ก้อนแรก (หัวไฟล์) + ล่าสุดไม่เกิน 16 MB (ไม่ให้หน้า YouTube กิน RAM เพิ่มเรื่อยๆ)
      while (s.bytes > 6 * 1048576 && s.items.length > 2) {
        const old = s.items.splice(1, 1)[0]
        if (old.data) s.bytes -= old.data.byteLength
      }
      sendData(d.sb, s.ms, d.data, d.off)
    } else if (d.type === 'lyrics' || d.type === 'lyr-live' || d.type === 'lyrics-tr') {
      toPanel(d) // เนื้อเพลงจากตัวเล่น YouTube → แผง
    } else if (d.type === 'sb-abort') {
      const s = streams.get(d.sb)
      if (!s) return
      s.items.push({ abort: true })
      toPanel({ type: 'sb-abort', sb: d.sb, ms: s.ms })
    }
  }

  function toPanel(msg, transfer) {
    if (!ready || !frame) return
    frame.contentWindow.postMessage(Object.assign({ __stemc: 1 }, msg), PANEL_ORIGIN, transfer || [])
  }

  function sendData(sb, ms, data, off) {
    if (!ready) return
    const copy = data.slice(0) // เก็บต้นฉบับไว้ เผื่อแผงเปิดใหม่
    toPanel({ type: 'sb-data', sb, ms, data: copy, off }, [copy])
  }

  function replayAll() {
    for (const [sb, s] of streams) {
      toPanel({ type: 'sb-add', sb, ms: s.ms, mime: s.mime })
      for (const it of s.items) {
        if (it.abort) toPanel({ type: 'sb-abort', sb, ms: s.ms })
        else sendData(sb, s.ms, it.data, it.off)
      }
    }
  }

  // ---------- วิดีโอ ----------
  function findVideo() {
    return document.querySelector('#movie_player video.html5-main-video') || document.querySelector('#movie_player video') || document.querySelector('video')
  }

  // ปุ่ม × ในหน้าต่างเพลงคั่น → ปิด + บอกแผง (ไม่เปิดซ้ำในเพลงนี้)
  // ข่าวจากหน้าเพลงคั่น (เวลาเล่นของคลิป TikTok)
  window.addEventListener('message', (e) => {
    if (!bandS.tt || !bandS.ttFrame || e.source !== bandS.ttFrame.contentWindow) return
    let m = e.data
    if (typeof m === 'string') { try { m = JSON.parse(m) } catch { return } }
    if (m && m.event && /^yt:/.test(bandS.tt.id || '') && /^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) m = ytMsg(m) // ข่าวจากตัวเล่น YouTube
    if (m && m['x-tiktok-player']) { // ข่าวจากตัวเล่น TikTok โดยตรง → แปลงเป็นรูปแบบเดิม
      bandS.tt.msgs = (bandS.tt.msgs || 0) + 1; bandS.tt.lastType = m.type + (m.type === 'onError' ? ':' + JSON.stringify(m.value).slice(0, 60) : '')
      if (m.type === 'onCurrentTime' && m.value) m = { stemTT: 'time', t: Number(m.value.currentTime) || 0, d: Number(m.value.duration) || 0 }
      else if (m.type === 'onStateChange') m = { stemTT: 'state', v: m.value }
      else if (m.type === 'onMute') { if (!m.value) bandS.tt.unmutedOk = true; else ttKick(); m = { stemTT: 'mute', v: !!m.value } }
      else { if (m.type === 'onPlayerReady') ttKick(); m = { stemTT: 'diag', msgs: bandS.tt.msgs, lastType: bandS.tt.lastType } }
    }
    if (!m || !m.stemTT) return
    if (m.stemTT === 'time') { bandS.tt.t = m.t; bandS.tt.d = m.d; bandS.tt.at = performance.now() }
    if (m.stemTT === 'mute') bandS.tt.muted = m.v
    if (m.stemTT === 'diag') { bandS.tt.msgs = m.msgs; bandS.tt.lastType = m.lastType; if (m.muted != null) bandS.tt.muted = m.muted }
    if (m.stemTT === 'state') bandS.tt.state = m.v
    window.__stemTT = { id: bandS.tt.id, t: Math.round(bandS.tt.t), live: !!bandS.tt.at && performance.now() - bandS.tt.at < 3000, muted: bandS.tt.muted, state: bandS.tt.state, msgs: bandS.tt.msgs || 0, last: bandS.tt.lastType || '' }
  })
  function isAd() {
    const p = document.querySelector('#movie_player')
    return !!(p && (p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting')))
  }
  // ⏭ ข้ามโฆษณา: ปุ่มข้ามโผล่แล้วกดให้เลย (เจ้าของอนุมัติ) · ปุ่มมีหลายรุ่นตามที่ YouTube เปลี่ยน
  let adSkips = 0, adSkipAt = 0, adTryKey = '', adTries = 0, adSkipOn = true
  const SKIP_SEL = '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button-slot button, button[id^="skip-button"]'
  // ⏩ เลิกเร่งความเร็วโฆษณาแล้ว (เจ้าของ 21 พ.ย.: "YouTube แจ้งเตือน อย่าไปเร่งเวลาคลิปโฆษณา ให้ระบบกดข้ามเฉยๆ")
  // เหลือ: ปิดเสียงโฆษณา (แผงสั่ง) + กดปุ่มข้ามเมื่อปุ่มขึ้น · กันค้าง 16 เท่าจากรุ่นก่อน: นอกโฆษณาเจอ 16 เท่า = คืนความเร็วปกติ
  // โฆษณาห้ามเร่งเด็ดขาด: ความเร็วที่ตั้งให้คลิปเพลงติดไปถึงโฆษณา (ตัวเล่นเดียวกัน) → คืน 1 เท่าทันทีที่เป็นโฆษณา
  setInterval(() => { if (video && isAd() && video.playbackRate !== 1) { try { video.playbackRate = 1 } catch { /* ไม่เป็นไร */ } } }, 250)
  setInterval(() => { if (video && (video.playbackRate >= 8 || (video.playbackRate === 2 && (() => { try { return sessionStorage.getItem('stem-held-rate') === '1' } catch { return false } })()))) { try { video.playbackRate = 1 } catch { /* ไม่เป็นไร */ } } }, 1000)
  setInterval(() => {
    if (!adSkipOn || !isAd() || performance.now() - adSkipAt < 1200) return
    const b = [...document.querySelectorAll(SKIP_SEL)].find((x) => x.offsetParent !== null && getComputedStyle(x).visibility !== 'hidden' && getComputedStyle(x).opacity !== '0')
    if (!b) return
    // วัดจริง 20 พ.ย. 09:20: b.click() อย่างเดียว YouTube ไม่รับ (กด 57 ครั้งไม่ข้าม) → ส่งจังหวะกดลง-ปล่อยครบชุดที่กลางปุ่ม · ไม่เกิน 3 ครั้งต่อโฆษณา
    const key = (document.querySelector('.ytp-ad-text, .ytp-ad-preview-text, .ytp-ad-simple-ad-badge') || {}).textContent + '|' + (video ? Math.round(video.duration || 0) : 0)
    if (adTryKey !== key) { adTryKey = key; adTries = 0 }
    if (adTries >= 3) return
    adTries++; adSkipAt = performance.now()
    try {
      const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
      const o = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true }
      for (const t of ['pointerover', 'pointerenter', 'mouseover', 'pointerdown', 'mousedown']) b.dispatchEvent(t.startsWith('pointer') ? new PointerEvent(t, o) : new MouseEvent(t, o))
      for (const t of ['pointerup', 'mouseup']) b.dispatchEvent(t.startsWith('pointer') ? new PointerEvent(t, Object.assign({}, o, { buttons: 0 })) : new MouseEvent(t, Object.assign({}, o, { buttons: 0 })))
      b.click()
      adSkips++
    } catch { /* ปุ่มหายไปแล้ว */ }
  }, 400)

  // หมวดคลิป (genre) + ชื่อช่อง จากหน้า YouTube — ไว้ตัดสินว่าเป็นเพลงไหม (ไม่ใช่เพลง = แผงไม่เปิดเว็บหาคอร์ด)
  let metaFor = null, metaAt = 0, metaVal = { genre: '', channel: '' }
  function pageMeta(vid) {
    if (metaFor === vid && Date.now() - metaAt < 2000) return metaVal
    metaFor = vid; metaAt = Date.now()
    try {
      const idEl = document.querySelector('meta[itemprop="identifier"]'), gEl = document.querySelector('meta[itemprop="genre"]')
      const ch = document.querySelector('ytd-watch-metadata ytd-channel-name a, #owner #channel-name a, ytd-video-owner-renderer #channel-name a')
      metaVal = { genre: gEl && (!idEl || idEl.content === vid) ? gEl.content || '' : '', channel: ch ? ch.textContent.trim() : '' }
    } catch { metaVal = { genre: '', channel: '' } }
    return metaVal
  }
  function state() {
    const v = video
    let vid = null
    try { vid = new URL(location.href).searchParams.get('v') } catch { /* ไม่เป็นไร */ }
    return {
      type: 'state',
      has: !!v,
      t: v ? v.currentTime : 0,
      // เวลานาฬิกาจริงตอนอ่าน currentTime — แผงคำนวณตำแหน่งตอนนี้ได้แม่น แม้ข้อความมาถึงช้า (เครื่องหน่วง)
      wall: performance.timeOrigin + performance.now(),
      paused: v ? v.paused : true,
      seeking: v ? v.seeking : false,
      rs: v ? v.readyState : 0, ns: v ? v.networkState : 0, // ตรวจอาการ: วิดีโอค้างทั้งที่ 'เล่นอยู่' (readyState < 3 = รอข้อมูล)
      ended: v ? v.ended : false,
      rate: v ? v.playbackRate : 1,
      dur: v ? v.duration : 0,
      buf: (() => { try { if (!v || !v.buffered.length) return 0; for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 0.5 && v.buffered.end(i) >= v.currentTime) return v.buffered.end(i); return 0 } catch { return 0 } })(), // YouTube โหลดถึงวินาทีไหน
      ms: v ? (msUrls.get(v.src) ?? null) : null,
      ad: isAd(),
      adSkips,
      tt: window.__stemTT || null, // ตรวจอาการ: ตัวเล่น TikTok เวลา/เสียง
      vid,
      title: (document.title || '').replace(/ - YouTube$/, ''),
      genre: vid ? pageMeta(vid).genre : '',
      channel: vid ? pageMeta(vid).channel : '',
      pausedByUs,
      octx: orig.ctx ? orig.ctx.state : 'none', omute: orig.wantMute ? 1 : 0, vmuted: v ? (v.muted ? 1 : 0) : -1, ogain: orig.gain ? 1 : 0,
      pz: pzLast, // ใครหยุดวิดีโอครั้งล่าสุด (us/user/other) + เมื่อไร
    }
  }

  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, (e) => {
    if (!e.isTrusted) return
    userActAt = Date.now()
    // ผู้ใช้แตะหน้า = เบราว์เซอร์อนุญาตเสียงแล้ว → ลดเสียงต้นฉบับจากเบื้องหลัง (ไม่ต้องกดปุ่มลำโพงของ YouTube) (เจ้าของ 20 พ.ย.: "อย่าปิดเสียงฉัน")
    try { if (!orig.ctx || orig.ctx.state !== 'running' || orig.srcEl !== orig.el) orig.activate() } catch { /* ยังไม่พร้อม */ }
  }, true)
  const sendState = () => toPanel(state())
  // timeupdate: วิดีโอเดินทีไรส่งตำแหน่งทันที — หน้าต่างย่อ/ถูกบัง เบราว์เซอร์ลดตัวจับเวลาของหน้าเหลือนาทีละครั้ง (วิดีโอเราปิดเสียง = ถูกนับว่าเงียบ)
  // แต่เหตุการณ์ของวิดีโอยังมาตามปกติ (วัดจริง 20 พ.ย. 08:56: ย่อหน้าต่างแล้วแผงคิดว่าหน้าค้าง 75 ครั้ง หยุดเสียงจนไม่ได้ฟัง)
  const EVENTS = ['play', 'playing', 'pause', 'seeking', 'seeked', 'ratechange', 'waiting', 'ended', 'loadedmetadata', 'emptied', 'timeupdate', 'volumechange']
  let tuAt = 0

  function watchVideo() {
    const v = findVideo()
    if (v === video) return
    if (video) EVENTS.forEach((ev) => video.removeEventListener(ev, onVideoEvent))
    video = v
    if (video) EVENTS.forEach((ev) => video.addEventListener(ev, onVideoEvent))
    orig.attach(video)
  }

  function onVideoEvent(e) {
    if (e.type === 'volumechange' && video && !video.muted && orig.usedMutedProp && Date.now() - userActAt < 2000) { orig.userUnmuted = video; orig.usedMutedProp = false } // ผู้ใช้กดเปิดเสียงเอง
    if (e.type === 'timeupdate') { const n = performance.now(); if (n - tuAt < 200) return; tuAt = n; if (ready && shown) sendState(); return }
    if (e.type === 'pause') pzLast = { by: pausedByUs ? 'us' : Date.now() - userActAt < 1500 ? 'user' : 'other', at: Date.now(), t: video ? Math.round(video.currentTime * 10) / 10 : null }
    if (e.type === 'play' && pausedByUs) pausedByUs = false
    if (e.type === 'pause' && !pausedByUs) { /* ผู้ใช้กดหยุดเอง */ }
    sendState()
  }

  // ---------- เสียงต้นฉบับ: เบาลงด้วย Web Audio (ไม่แตะปุ่มเสียงของ YouTube) ถ้าไม่ได้ค่อยใช้ muted ----------
  const orig = {
    ctx: null, src: null, gain: null, el: null, wantMute: false, usedMutedProp: false, userUnmuted: null,
    attach(el) {
      if (this.el && this.el !== el && this.usedMutedProp) { this.el.muted = false; this.usedMutedProp = false }
      this.el = el
      if (this.ctx && el && this.srcEl !== el) this.connect()
      this.apply()
    },
    async activate() {
      if (!this.ctx) {
        try { this.ctx = new AudioContext() } catch { this.ctx = null }
      }
      // Chrome ไม่ให้เปิดเสียงก่อนคลิกบนหน้า: resume() จะค้างรอ (ไม่ตอบ) → รอแค่ 0.4 วิ แล้วทำงานต่อ
      if (this.ctx && this.ctx.state !== 'running') {
        try { await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 400))]) } catch { /* ไม่ได้รับอนุญาต */ }
      }
      if (this.ctx && this.ctx.state === 'running') this.connect()
      this.apply()
    },
    connect() {
      if (!this.el || this.srcEl === this.el || !this.ctx || this.ctx.state !== 'running') return
      try {
        this.src = this.ctx.createMediaElementSource(this.el)
        this.gain = this.ctx.createGain()
        this.gain.connect(this.ctx.destination)
        this.srcEl = this.el
        light.route()
      } catch { this.src = null; this.gain = null }
    },
    // ฟังเสียง AI อยู่ = ถอดสายโหมดเบาออกไม่ให้ประมวลผลเปล่าๆ · เปิดเสียงหน้า = ต่อสายก่อนแล้วค่อยดัง · ปิด = เบาลงจนสุดก่อนค่อยถอด (เสียงร้องไม่โผล่)
    set(mute) {
      const ch = this.wantMute !== mute
      this.wantMute = mute
      if (ch && !mute) light.route()
      this.apply()
      if (ch && mute) setTimeout(() => { if (this.wantMute) light.route() }, 150)
    },
    apply() {
      const ok = this.gain && this.srcEl === this.el && this.ctx && this.ctx.state === 'running'
      if (ok) {
        this.gain.gain.setTargetAtTime(this.wantMute ? 0 : 1, this.ctx.currentTime, 0.015)
        if (this.usedMutedProp && this.el) { this.el.muted = false; this.usedMutedProp = false }
      } else if (this.el) {
        // ผู้ใช้กดเปิดเสียงเองแล้ว = ห้ามกดปิดกลับ (วิดีโอนี้)
        if (this.wantMute && !this.el.muted && this.userUnmuted !== this.el) { this.el.muted = true; this.usedMutedProp = true }
        else if (!this.wantMute && this.usedMutedProp) { this.el.muted = false; this.usedMutedProp = false }
      }
    },
  }
  // ส่วนเสริมถูกรีโหลด → สคริปต์นี้กลายเป็นตัวเก่า แต่ยังถือสายเสียงของวิดีโอ (ตั้งดัง 0) ไว้ ตัวใหม่แย่งไม่ได้ = เงียบทั้งคู่
  // (เจ้าของ 20 พ.ย. 08:57 "ไม่มีเสียงเพลง") → ตัวเก่าคืนเสียงเดิมทันที แล้วเลิกยุ่ง
  const orphanIv = setInterval(() => {
    let alive = false
    alive = true
    if (alive) return
    clearInterval(orphanIv)
    try { orig.wantMute = false; if (orig.gain && orig.ctx) orig.gain.gain.value = 1; if (orig.el && orig.usedMutedProp) { orig.el.muted = false; orig.usedMutedProp = false } } catch { /* ไม่เป็นไร */ }
    // เก็บของบนจอของตัวเก่าออก (วง/การ์ด/ป้ายเนื้อเพลง/แมว/ปก/คลื่น) — เดิมค้างซ้อนกับของตัวใหม่ ดูเหมือน "ไม่มีอะไรเปลี่ยน" (20 พ.ย.)
    try { if (bandS.raf) cancelAnimationFrame(bandS.raf); bandS.at = 0; bandS.tt = null; if (bandS.ttFrame) bandS.ttFrame.src = 'about:blank' } catch { /* ไม่เป็นไร */ }
    for (const el of (() => { try { return [bandS.stage, lyEl, ovEl, cvEl, vzEl] } catch { return [] } })()) { try { if (el) el.remove() } catch { /* ไม่เป็นไร */ } }
  }, 1000)

  // ---------- โหมดเบาพิเศษ (ไม่ใช้ AI) ----------
  // ตัดเสียงร้องด้วยการหักล้างเสียงกลาง: เสียงร้องส่วนใหญ่อยู่กึ่งกลาง (ซ้าย = ขวา) → ซ้าย−ขวา หายไป
  // เสียงเบส/กลองที่อยู่กลางเหมือนกันจะหายด้วย จึงเติมความถี่ต่ำ (< 150 Hz) จากเสียงกลางกลับเข้าไป
  // ทำในสายเสียงของหน้า YouTube ตรงๆ — ไม่โหลดโมเดล ไม่ใช้การ์ดจอ ไม่กิน RAM เพิ่ม ไม่ต้องรอ
  const light = {
    on: false, n: null, cfg: null, pitchTried: false,
    async ensure() {
      const ctx = orig.ctx
      if (!ctx || this.n) return
      if (!this.pitchTried) {
        this.pitchTried = true
        // หน้า YouTube มีกฎความปลอดภัย (CSP) ที่อาจไม่ยอมโหลดตัวปรับคีย์ หรือค้างไม่ตอบ → รอไม่เกิน 3 วิ แล้วตัดเสียงร้องต่อโดยไม่มีปรับคีย์
        const url = api ? api.runtime.getURL('worklets/pitch.js') : STEM_BASE + 'worklets/pitch.js'
        const timeout = new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 3000))
        try { await Promise.race([ctx.audioWorklet.addModule(url), timeout]); this.pitchOk = true } catch { this.pitchOk = false }
      }
      const g = (v = 1) => { const x = ctx.createGain(); x.gain.value = v; return x }
      const input = g()
      // บังคับสองช่องแบบลำโพง: คลิปโมโนจะถูกขยายเป็นซ้าย = ขวา (ไม่งั้นตัวแยกช่องใส่เสียงไว้ซ้ายอย่างเดียว)
      input.channelCount = 2; input.channelCountMode = 'explicit'; input.channelInterpretation = 'speakers'
      const split = ctx.createChannelSplitter(2)
      input.connect(split)
      // ซ้าย − ขวา ออกทั้งสองข้างเฟสเดียวกัน — ลำโพงตัวเดียว/บลูทูธที่รวมเป็นโมโนจะไม่หักล้างจนเงียบ
      const side = g(0.75), invR = g(-1)
      split.connect(side, 0); split.connect(invR, 1); invR.connect(side)
      const sideL = side, sideR = side
      const mid = g(0.5)
      split.connect(mid, 0); split.connect(mid, 1)
      const lp1 = ctx.createBiquadFilter(); lp1.type = 'lowpass'; lp1.frequency.value = 150
      const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 150
      mid.connect(lp1).connect(lp2)
      const merge = ctx.createChannelMerger(2)
      sideL.connect(merge, 0, 0); sideR.connect(merge, 0, 1)
      const bassG = g(1) // เติมเบสกลับ (ดนตรีคั่นตอนโหลด = ปิด เหลือแต่ดนตรีไม่มีเบส)
      lp2.connect(bassG)
      bassG.connect(merge, 0, 0); bassG.connect(merge, 0, 1)
      const kar = g(1), dry = g(0)
      merge.connect(kar)
      input.connect(dry)
      const bus = g()
      kar.connect(bus); dry.connect(bus)
      let pitch = null
      if (this.pitchOk) {
        try { pitch = new AudioWorkletNode(ctx, 'stem-pitch', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }); } catch { pitch = null }
      }
      const post = g() // หลังตัวปรับคีย์ → EQ (คีย์เดิมต่อ bus เข้าตรงนี้เลย)
      let node = post
      const bands = [[80, 'lowshelf'], [250, 'peaking'], [1000, 'peaking'], [3500, 'peaking'], [10000, 'highshelf']]
      const eq = bands.map(([f, type]) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = type === 'peaking' ? 1 : 0.7; return b })
      for (const b of eq) { node.connect(b); node = b }
      const master = g()
      node.connect(master)
      this.n = { input, kar, dry, bus, pitch, post, eq, master, bassG, pitchIn: null }
    },
    /** ต่อสาย: โหมดเบาเปิด = วิดีโอ → สายตัดเสียงร้อง → ลำโพง · ปิด = วิดีโอ → ลำโพงตรงๆ */
    route() {
      if (!orig.src || !orig.gain) return
      try { orig.src.disconnect() } catch { /* ยังไม่ได้ต่อ */ }
      if (this.n) { try { this.n.master.disconnect() } catch { /* ยังไม่ได้ต่อ */ } }
      // ระหว่างฟังเสียงจาก AI (เสียงหน้าปิดอยู่) ไม่ต้องผ่านสายโหมดเบา — ประหยัด CPU
      if (this.on && this.n && !orig.wantMute) { orig.src.connect(this.n.input); this.n.master.connect(orig.gain) }
      else orig.src.connect(orig.gain)
    },
    /** บอกแผงว่าโหมดเบาใช้ได้จริงไหม (ไม่ได้ = ต้องคลิกบนหน้า YouTube หนึ่งครั้ง) */
    report() {
      const ok = !this.cfg || !this.cfg.on || (!!orig.src && !!this.n && this.on && orig.ctx && orig.ctx.state === 'running')
      let reason = ''
      if (!ok) {
        if (!orig.ctx) reason = 'nocontext'
        else if (orig.ctx.state !== 'running') reason = 'needclick'
        else if (!orig.src) reason = 'nosource'
        else reason = 'nograph'
      }
      toPanel({ type: 'lightStatus', ok, reason, pitch: this.n ? !!this.n.pitch : null })
    },
    /** Chrome ยังไม่เปิดระบบเสียงของหน้า → คลิกครั้งถัดไปบนหน้า YouTube จะเปิดให้แล้วต่อสายเอง */
    waitClick() {
      if (this.waiting) return
      this.waiting = true
      const go = async () => {
        document.removeEventListener('pointerdown', go, true)
        document.removeEventListener('keydown', go, true)
        this.waiting = false
        await orig.activate()
        if (this.cfg) await this.set(this.cfg)
      }
      document.addEventListener('pointerdown', go, true)
      document.addEventListener('keydown', go, true)
    },
    async set(cfg) {
      this.cfg = cfg
      if (cfg.on) await this.ensure()
      this.on = !!cfg.on && !!this.n
      this.route()
      if (cfg.on && (!orig.src || !orig.ctx || orig.ctx.state !== 'running')) this.waitClick()
      this.report()
      if (!this.n) return
      const t = orig.ctx.currentTime
      const m = (cfg.music ?? 100) / 100
      const v = Math.min(1, (cfg.vocals ?? 0) / 100)
      this.n.kar.gain.setTargetAtTime(m * (1 - v), t, 0.03)
      this.n.dry.gain.setTargetAtTime(m * v, t, 0.03)
      ;(cfg.eq || []).forEach((db, i) => this.n.eq[i] && this.n.eq[i].gain.setTargetAtTime(db, t, 0.03))
      this.n.master.gain.setTargetAtTime((cfg.volume ?? 100) / 100, t, 0.03)
      this.n.bassG.gain.setTargetAtTime(cfg.bass === false ? 0 : 1, t, 0.05)
      const semi = Math.max(-12, Math.min(12, cfg.key || 0))
      const usePitch = !!this.n.pitch && Math.abs(semi) > 0.001
      if (usePitch !== this.n.pitchIn) {
        try { this.n.bus.disconnect() } catch { /* ยังไม่ได้ต่อ */ }
        if (this.n.pitch) { try { this.n.pitch.disconnect() } catch { /* ยังไม่ได้ต่อ */ } }
        if (usePitch) { this.n.bus.connect(this.n.pitch); this.n.pitch.connect(this.n.post) } else this.n.bus.connect(this.n.post)
        this.n.pitchIn = usePitch
      }
      if (this.n.pitch) this.n.pitch.parameters.get('semi').value = semi
    },
  }

  // ---------- แผง ----------
  function ensureFrame() {
    if (frame) return
    frame = document.createElement('iframe')
    frame.src = PANEL_URL
    frame.allow = 'autoplay; webgpu'
    frame.setAttribute('title', 'แผงแยกเสียง')
    Object.assign(frame.style, {
      position: 'fixed', zIndex: '2147483000', border: '0', borderRadius: '16px',
      width: W + 'px', height: height + 'px', top: '80px', right: '16px',
      boxShadow: '0 12px 40px rgba(0,0,0,.45)', colorScheme: 'normal', background: 'transparent',
    })
    document.documentElement.appendChild(frame)
  }

  function ensureLauncher() {
    if (launcher) return
    launcher = document.createElement('button')
    launcher.type = 'button'
    launcher.textContent = ''
    if (api) { const ic = document.createElement('img'); ic.src = api.runtime.getURL('icons/logo.svg'); Object.assign(ic.style, { width: '18px', height: '18px', verticalAlign: '-4px', marginRight: '6px' }); launcher.appendChild(ic) }
    launcher.appendChild(document.createTextNode(api ? 'แยกเสียง' : '🎚 แยกเสียง'))
    launcher.title = 'เปิดแผงแยกเสียง'
    Object.assign(launcher.style, {
      position: 'fixed', zIndex: '2147483000', top: '80px', right: '16px', display: 'none',
      padding: '8px 14px', borderRadius: '999px', border: '1px solid rgba(45,212,191,.6)',
      background: 'rgba(12,20,32,.88)', color: '#e6fffb', font: '600 13px system-ui, sans-serif',
      cursor: 'pointer', boxShadow: '0 6px 20px rgba(0,0,0,.35)',
    })
    launcher.addEventListener('click', () => show(true))
    document.documentElement.appendChild(launcher)
  }

  function show(on) {
    shown = on
    if (on) ensureFrame()
    if (frame) frame.style.display = on ? 'block' : 'none'
    place()
  }

  // ตำแหน่ง/ขนาดแผงที่ผู้ใช้ลาก/ยืดไว้ (จำไว้ในที่เก็บของส่วนเสริม) · custom = false → เกาะมุมขวาบนของวิดีโอแบบเดิม
  const geom = { custom: false, x: 0, y: 0, w: W, h: 600 }
  try { api && api.storage.local.get('stemGeom').then((r) => { if (r && r.stemGeom) { Object.assign(geom, r.stemGeom); place() } }) } catch { /* ไม่มีที่เก็บ */ }
  // โหลดหน้าใหม่หลังรีโหลดส่วนเสริม → เปิดแผงกลับมาเอง (ไม่ต้องกดปุ่มแยกเสียง)
  const saveGeom = () => { try { api && api.storage.local.set({ stemGeom: geom }) } catch { /* ไม่เป็นไร */ } }
  let dragFrom = null
  let rzFrom = null
  const RZ_MINW = 260, RZ_MAXW = 1600, RZ_MINH = 200 // ขนาดแผงที่ยืดหดได้

  /** ตำแหน่งแผงบนจอจริง (พิกัดจอ) → แผงใช้วางหน้าต่างคอร์ด/เพลงคั่นเรียงข้างแผง */
  let lastPanelRect = ''
  function sendPanelRect() {
    if (!frame || frame.style.display === 'none') return
    // ค่าดิบ: screenX/outer = หน่วยจอ (ไม่ขึ้นกับซูม) · inner/กรอบแผง = CSS px (ขึ้นกับซูม) → แผงแปลงเอง
    const fr = frame.getBoundingClientRect()
    const pr = { sx: window.screenX, sy: window.screenY, ow: window.outerWidth, oh: window.outerHeight, iw: window.innerWidth, ih: window.innerHeight, l: fr.left, t: fr.top, w: fr.width, h: fr.height }
    const sig = [pr.sx, pr.sy, pr.ow, pr.oh, pr.iw, pr.ih, Math.round(pr.l), Math.round(pr.t), Math.round(pr.w), Math.round(pr.h)].join(',')
    // แผงยังไม่พร้อม = ข้อความหาย → จำว่าส่งแล้วเฉพาะตอนแผงพร้อม · ส่งซ้ำทุก 10 วิ (แผงโหลดใหม่จะได้รู้ตำแหน่ง)
    if (!ready) return
    if (sig !== lastPanelRect || performance.now() - (sendPanelRect.at || 0) > 10000) { lastPanelRect = sig; sendPanelRect.at = performance.now(); toPanel({ type: 'panelrect', r: pr }) }
  }
  setInterval(sendPanelRect, 2000)
  function place() {
    const onWatch = !!video && (/\/watch|\/shorts\//.test(location.pathname) || !!document.querySelector('#movie_player'))
    const p = document.querySelector('#movie_player')
    const r = p ? p.getBoundingClientRect() : null
    const vw = window.innerWidth
    const vh = window.innerHeight
    let top = 80
    let right = 16
    if (r && r.width > 200 && r.bottom > 0) {
      top = Math.max(8, r.top + 10)
      right = Math.max(8, vw - r.right + 10)
    }
    const w = minimized ? 300 : Math.min(geom.w, vw - 16) // แผงย่อกว้าง 300 ให้ปุ่มขยายไม่หลุดขอบ
    if (frame) {
      if (geom.custom) {
        const left = Math.max(0, Math.min(geom.x, vw - Math.min(w, 120)))
        const tp = Math.max(0, Math.min(geom.y, vh - 56))
        const h = minimized ? 56 : Math.min(geom.h, vh - tp - 4)
        Object.assign(frame.style, { left: left + 'px', top: tp + 'px', right: 'auto', width: w + 'px', height: Math.max(56, h) + 'px' })
      } else {
        const h = minimized ? 56 : Math.min(geom.h, vh - top - 8)
        Object.assign(frame.style, { left: 'auto', top: top + 'px', right: right + 'px', width: w + 'px', height: Math.max(56, h) + 'px' })
      }
    }
    sendPanelRect()
    if (launcher) {
      launcher.style.top = top + 'px'
      launcher.style.right = right + 'px'
      launcher.style.display = !shown && onWatch ? 'block' : 'none'
    }
  }

  // 🔊 ห้ามปล่อยเจ้าของอยู่ในความเงียบ (เจ้าของ 23 พ.ย.: 'ตอนนายทำงาน ทำไมต้องปิดเสียงฉัน'): แผงหายไป/รีโหลด/ค้าง เกิน 3 วิ → คืนเสียงต้นฉบับของ YouTube + เล่นต่อถ้าเราหยุดไว้
  let panelAliveAt = performance.now()
  // แก้ 23 พ.ย. 22:30 (เจ้าของ: 'ระบบไปแก้หน้างาน ทำให้เสียงซ้อนทับ'): แท็บถูกซ่อน → เบราว์เซอร์ชะลอแผง สัญญาณชีพช้าเกิน 3 วิ ทั้งที่เสียงแยกยังเล่นอยู่ → เปิดเสียงต้นฉบับซ้อน
  // ตอนนี้: คืนเสียงเฉพาะเมื่อแผงหายไปจริง (กรอบแผงไม่อยู่บนหน้า) หรือเงียบเกิน 20 วิ ขณะหน้านี้อยู่บนจอ · แท็บซ่อน = ไม่แตะเลย (ตอนแผงรีโหลด แผงคืนเสียงเองก่อนปิดอยู่แล้ว)
  setInterval(() => {
    const gone = !frame || !frame.isConnected
    if (!gone && (document.hidden || performance.now() - panelAliveAt < 20000)) return
    if (!gone && performance.now() - panelAliveAt < 20000) return
    try { if (orig.wantMute) orig.set(false) } catch { /* ไม่เป็นไร */ }
    if (video && video.paused && pausedByUs && !isAd()) { pausedByUs = false; video.play().catch(() => {}) }
  }, 1000)
  function fromPanel(d) {
    panelAliveAt = performance.now()
    switch (d.type) {
      case 'alive': if (typeof d.muted === 'boolean' && orig.wantMute !== d.muted) orig.set(d.muted); break // ซ่อมเองถ้าสถานะเพี้ยน (เคยเปิดเสียงต้นฉบับซ้อนเสียงแยก)
      case 'hello':
        ready = true
        replayAll()
        sendState()
        break
      case 'ping':
        toPanel({ type: 'pong', v: PAGE_VER })
        break
      case 'activate':
        orig.activate().then(sendState)
        break
      case 'light':
        // โหมดเบาพิเศษ: ต้องมีสายเสียงของหน้าก่อน (activate) แล้วค่อยตั้งค่า
        orig.activate().then(() => light.set(d.cfg || { on: false }))
          .catch((e) => toPanel({ type: 'lightStatus', ok: false, reason: 'ผิดพลาด: ' + (e && e.message || e) }))
        break
      case 'adskip': adSkipOn = d.on !== false; break
      case 'ttshow': ttCard(d); break // 🎧 เสียงคลิป TikTok ในการ์ดใต้วงดนตรี
      case 'tthide': ttCard(null); break
      case 'mute':
        orig.set(!!d.on)
        break
      case 'pause':
        if (video && !video.paused) { pausedByUs = true; video.pause() }
        break
      case 'resume':
        if (video && video.paused && pausedByUs) { pausedByUs = false; video.play().catch(() => {}) }
        break
      case 'rate1':
        rateReset()
        break
      case 'prepspeed':
        // 📥 เตรียมเพลงล่วงหน้า: เร่งเฉพาะคลิปเพลง (เจ้าของ 22 พ.ย. 'เพลงปกติเร่งได้ โฆษณาห้ามเร่ง') · เสียงที่แยกมาจากไฟล์ที่ YouTube โหลด ไม่ใช่เสียงที่เล่น จึงไม่เพี้ยน
        if (video && !isAd() && Number.isFinite(d.rate) && d.rate >= 1 && d.rate <= 2) { try { sessionStorage.removeItem('stem-held-rate'); sessionStorage.setItem('stem-prep-rate', String(d.rate)) } catch { /* ไม่เป็นไร */ } window.postMessage({ __stemq: 1, q: 'rateN', rate: d.rate }, location.origin); video.playbackRate = d.rate }
        break
      case 'holdplay':
        // ระหว่างรอแยกเสียง: เล่นวิดีโอข้างใต้แมวแบบเร็ว (เสียงปิดอยู่แล้ว) ให้ YouTube โหลดเสียงต่อ · off = ความเร็วปกติ
        if (video) {
          if (d.on) { video.playbackRate = 1; /* ไม่เร่งความเร็ว YouTube เด็ดขาด (เจ้าของ 21 พ.ย.) */ pausedByUs = false; try { sessionStorage.setItem('stem-held-rate', '1') } catch { /* ไม่เป็นไร */ } if (video.paused && !video.ended) video.play().catch(() => {}) }
          else rateReset()
        }
        break
      case 'unstick':
        // วิดีโอค้างทั้งที่เล่นอยู่: ขั้น 1 สั่งเล่นซ้ำ · ขั้น 2 เลื่อนไปข้างหน้านิดเดียว (บังคับโหลดข้อมูลใหม่) — ไม่แตะความเร็ว/เสียงต้นฉบับ
        if (video && !isAd() && !video.ended) { try { if (d.hard) video.currentTime = video.currentTime + 0.25; video.play().catch(() => {}) } catch { /* ไม่เป็นไร */ } }
        break
      case 'seek':
        if (video && Number.isFinite(d.t)) { video.currentTime = Math.max(0, d.t); if (d.play && video.paused) video.play().catch(() => {}) }
        break
      case 'overlay':
        showOverlay(d)
        break
      case 'goto':
        // ไปคลิปอื่นในแท็บเดิม (ใช้ตอนทดสอบหลายเพลงต่อกัน · รับเฉพาะรหัสคลิป YouTube 11 ตัว)
        if (/^[\w-]{11}$/.test(String(d.vid || ''))) {
          try { sessionStorage.setItem('stem-open-panel', String(Date.now())); sessionStorage.removeItem('stem-open-panel-n') } catch { /* ไม่เป็นไร */ } // หน้าใหม่เปิดแผงให้เอง
          location.assign('https://www.youtube.com/watch?v=' + d.vid)
        }
        break
      case 'diag': {
        // ช่องซ่อน: ตัวเลขตรวจอาการล่าสุด + ประวัติ 150 ครั้ง (5 นาที) ไว้ตรวจหาสาเหตุ
        let el = document.getElementById('stem-diag')
        if (!el) { el = document.createElement('div'); el.id = 'stem-diag'; el.hidden = true; document.documentElement.appendChild(el) }
        diagLog.push(d.d)
        if (diagLog.length > 150) diagLog.shift()
        el.dataset.last = JSON.stringify(d.d)
        el.dataset.log = JSON.stringify(diagLog)
        break
      }
      case 'lyrics':
        window.postMessage({ __stemlyr: 1, cmd: d.cmd, vid: d.vid, tlang: d.tlang || '' }, location.origin)
        break
      case 'lyrview':
        showLyrics(d)
        break
      case 'next':
        // ⏭ เพลงถัดไปของ YouTube (ตัวเล่นอยู่ในโลกของหน้า → ส่งต่อให้ main-hook.js)
        window.postMessage({ __stemq: 1, q: 'next' }, location.origin)
        break
      case 'intro':
        showIntro(d)
        break
      case 'reloadpage': // รีโหลดส่วนเสริมแล้ว → โหลดหน้าเดิมใหม่ (สคริปต์ใหม่ทำงาน แผงเปิดเอง)
        try { sessionStorage.setItem('stem-open-panel', String(Date.now())); sessionStorage.removeItem('stem-open-panel-n') } catch { /* ไม่เป็นไร */ } // ใช้ทางเดียวกับคำสั่งไปคลิปอื่น: รอวิดีโอพร้อมแล้วค่อยเปิดแผง
        // โหลดหน้าใหม่ "หลัง" ส่วนเสริมรีโหลดเสร็จจริงเท่านั้น (สคริปต์นี้กลายเป็นตัวเก่า = รีโหลดเสร็จแล้ว)
        // เดิมโหลดหน้าที่ 0.3 วิ ก่อนส่วนเสริมรีโหลด (0.5 วิ) → เครื่อง RAM ตึง หน้าใหม่ได้สคริปต์ตัวเก่า เปิดแผงแล้วโดนรีโหลดทับ = แผงหาย (วัดจริง 19 พ.ย. 2 ใน 3 ครั้ง)
        {
          const t0 = Date.now()
          const iv = setInterval(() => {
            const gone = !(api && api.runtime && api.runtime.id)
            if (gone || Date.now() - t0 > 12000) { clearInterval(iv); setTimeout(() => location.reload(), gone ? 600 : 0) }
          }, 200)
        }
        break
      case 'savedVids':
        savedMap = d.map || {}
        try { api && api.storage.local.set({ stemSavedVids: savedMap }) } catch { /* ไม่เป็นไร */ } // จำไว้ → ปิดแผงแล้วจุดยังขึ้น
        markSaved(true)
        break
      case 'icon':
        if (customIconUrl) URL.revokeObjectURL(customIconUrl)
        customIconUrl = d.blob ? URL.createObjectURL(d.blob) : ''
        break
      case 'cover':
        if (d.set && d.set.on === false) setTimeout(placeUi, 0)
        if ('blob' in d) { if (coverUrl) URL.revokeObjectURL(coverUrl); coverUrl = d.blob ? URL.createObjectURL(d.blob) : '' }
        if (d.set) coverSet = Object.assign({}, coverSet, d.set)
        if (!coverSet.on && cvEl) { cvEl._on = false; cvEl.style.opacity = '0' }
        break
      case 'lyrbg':
        if (lyrBgUrl) URL.revokeObjectURL(lyrBgUrl)
        lyrBgUrl = d.blob ? URL.createObjectURL(d.blob) : ''
        break
      case 'chordimg':
        showChordImg(d)
        break
      case 'popout':
        openPopout()
        break
      case 'layout':
        // โหมดจัดหน้าจอ / ชุดจัดวาง / คืนค่า
        if (d.preset && LAYOUT_PRESETS[d.preset]) { layout = JSON.parse(JSON.stringify(LAYOUT_PRESETS[d.preset])); placeUi(); saveLayout(); if (lastLy) showLyrics(lastLy) }
        if (typeof d.edit === 'boolean') setLayoutEdit(d.edit)
        break
      case 'band':
        bandData(d)
        break
      case 'viz':
        vizData(d)
        break
      case 'nplight': npLight(d); break
      case 'npui': npUi(d); break
      case 'npact':
        // ⌨️ ปุ่มโหมดเล่นเพลง: ใช้ปุ่มของตัวเล่น YouTube เอง
        try {
          if (d.a === 'playpause' && video) { if (video.paused) { pausedByUs = false; video.play().catch(() => {}) } else video.pause() }
          else if (d.a === 'next') { const b = document.querySelector('.ytp-next-button'); if (b) b.click() }
          else if (d.a === 'prev') { const b = document.querySelector('.ytp-prev-button'); if (b && b.offsetParent && getComputedStyle(b).display !== 'none') b.click(); else history.back() }
          else if (d.a === 'full') { const b = document.querySelector('.ytp-fullscreen-button'); if (b) b.click() }
        } catch { /* ไม่เป็นไร */ }
        break
      case 'toast':
        showToast(d.text, d.on)
        break
      case 'quality':
        // ส่งต่อให้ main-hook.js (อยู่ในโลกของหน้า เรียกฟังก์ชันของตัวเล่น YouTube ได้)
        window.postMessage({ __stemq: 1, q: d.q }, location.origin)
        break
      case 'size':
        minimized = !!d.minimized
        place()
        break
      case 'drag': {
        // ลากหัวแผงย้ายที่ (แผงส่งระยะที่เลื่อนจากจุดเริ่ม)
        if (!frame) break
        if (d.phase === 'start') { const r = frame.getBoundingClientRect(); dragFrom = { x: r.left, y: r.top } }
        if (!dragFrom) break
        geom.custom = true
        geom.x = Math.round(dragFrom.x + d.dx)
        geom.y = Math.round(dragFrom.y + d.dy)
        place()
        if (d.phase === 'end') { dragFrom = null; saveGeom() }
        break
      }
      case 'resize':
        // ยืดหด/สลับแนวนอน-แนวตั้ง (กว้าง 300–1000 · สูง 260–ความสูงจอ)
        geom.w = Math.max(RZ_MINW, Math.min(Math.min(RZ_MAXW, window.innerWidth - 8), Math.round(d.w)))
        geom.h = Math.max(RZ_MINH, Math.min(window.innerHeight - 8, Math.round(d.h)))
        place()
        if (d.save !== false) saveGeom()
        break
      case 'resize2': {
        // ยืดหดจากขอบไหนก็ได้ (n/s/e/w และมุม) · ขอบซ้าย/บน: ย้ายแผงตามให้ขอบฝั่งตรงข้ามอยู่กับที่
        if (!frame) break
        if (d.phase === 'start') { const r = frame.getBoundingClientRect(); rzFrom = { x: r.left, y: r.top, w: r.width, h: r.height }; break }
        if (!rzFrom) break
        const e = String(d.edge || '')
        const vw = window.innerWidth, vh = window.innerHeight
        let w = rzFrom.w, h = rzFrom.h
        if (e.includes('e')) w = rzFrom.w + d.dx
        if (e.includes('w')) w = rzFrom.w - d.dx
        if (e.includes('s')) h = rzFrom.h + d.dy
        if (e.includes('n')) h = rzFrom.h - d.dy
        w = Math.max(RZ_MINW, Math.min(Math.min(RZ_MAXW, vw - 8), w))
        h = Math.max(RZ_MINH, Math.min(vh - 4, h))
        const x = e.includes('w') ? rzFrom.x + rzFrom.w - w : rzFrom.x
        const y = e.includes('n') ? rzFrom.y + rzFrom.h - h : rzFrom.y
        geom.custom = true
        geom.x = Math.round(x); geom.y = Math.round(y); geom.w = Math.round(w); geom.h = Math.round(h)
        place()
        if (d.phase === 'end') { rzFrom = null; saveGeom() }
        break
      }
      case 'dock':
        // ดับเบิลคลิกหัวแผง = กลับไปเกาะมุมวิดีโอ
        geom.custom = false
        place()
        saveGeom()
        break
      case 'close':
        try { if (npEl) npEl.style.display = 'none'; if (npBars) for (const b of npBars) b.style.display = 'none'; npShow = false } catch { /* ไม่เป็นไร */ }
        orig.set(false)
        window.postMessage({ __stemq: 1, q: 'restore' }, location.origin)
        if (pausedByUs && video) { pausedByUs = false; video.play().catch(() => {}) }
        show(false)
        // ปิดแผง = ถอดแผงทิ้งทั้งอัน → หน่วยความจำของแผง (AI/เสียงที่แยก/เธรดต่างๆ) คืนเครื่องหมด · เปิดใหม่ค่อยสร้างใหม่
        // (ค่าตั้งอยู่ในที่เก็บของส่วนเสริม · เสียงที่แยกแล้วอยู่บนดิสก์ ไม่หาย)
        setTimeout(() => { if (!shown && frame) { frame.remove(); frame = null; ready = false } }, 300)
        break
    }
  }

  if (api && api.runtime.onMessage) {
    api.runtime.onMessage.addListener((m) => { if (m && m.type === 'toggle-panel') show(!shown) })
  }

  // ---------- ป้ายแจ้งเล็กๆ กลางบนหน้า (เปิด/ปิดแยกเสียง + ชื่อเพลง) — หายเองใน 3.5 วิ ไม่กินเครื่อง ----------
  let toastEl = null, toastTimer = 0
  // ⌨️ ปุ่มตัวเลขด้านขวา (Numpad) → แผง · ไม่แย่งตอนพิมพ์ในช่องค้นหา/คอมเมนต์ · ปุ่มเลขแถวบนยังเป็นปุ่มลัด YouTube ตามเดิม
  const NPC = { Numpad0: '0', Numpad1: '1', Numpad2: '2', Numpad3: '3', Numpad4: '4', Numpad5: '5', Numpad6: '6', Numpad7: '7', Numpad8: '8', Numpad9: '9', NumpadDecimal: '.', NumpadAdd: '+', NumpadSubtract: '-', NumpadMultiply: '*', NumpadDivide: '/', NumpadEnter: 'Enter' }
  for (const ev of ['keydown', 'keyup']) window.addEventListener(ev, (e) => {
    const k = NPC[e.code]; if (!k || !ready || !frame) return
    if (e.ctrlKey || e.altKey || e.metaKey) return // Ctrl+Numpad0 รีเซ็ตซูม ฯลฯ ปล่อยให้เบราว์เซอร์
    if (!npShow && k !== '0' && k !== '.') return
    const tg = e.target; if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return
    e.preventDefault(); e.stopPropagation()
    toPanel({ type: 'npkey', k, down: ev === 'keydown', repeat: e.repeat })
  }, true)
  // 🌈 ไฟข้างจอ 2 ข้าง ตามสีโหมด · ตื่น = สว่างเรืองแสง · ไม่กด 20 วิ = จางเป็นสีใส
  let npBars = null
  function npLight(d) {
    if (!npBars) {
      npBars = ['left', 'right'].map((side) => { const el = document.createElement('div'); Object.assign(el.style, { position: 'fixed', top: '0', bottom: '0', [side]: '0', width: '7px', zIndex: '2147483000', pointerEvents: 'none', transition: 'background .35s, box-shadow .35s, opacity .6s', borderRadius: '0 6px 6px 0' }); if (side === 'right') el.style.borderRadius = '6px 0 0 6px'; document.documentElement.appendChild(el); return el })
    }
    const c = d.color || '#38bdf8'
    for (const el of npBars) el.style.display = d.show ? '' : 'none'
    for (const el of npBars) {
      el.style.background = 'linear-gradient(180deg, transparent, ' + c + ' 18%, ' + c + ' 82%, transparent)'
      el.style.boxShadow = d.awake ? '0 0 18px 4px ' + c + ', 0 0 42px 8px ' + c + '66' : 'none'
      el.style.opacity = d.awake ? '1' : '0.18'
    }
  }
  // ⌨️ จอปุ่ม Numpad บนหน้า YouTube (แบบรูปที่เจ้าของส่ง) — แถบ 5 โหมด · ปุ่ม 3×4 · เรืองแสงตามที่กด · คลิกแทนกดได้
  let npEl = null, npMin = false, npIdleT = 0
  let npShow = false, npCat = []
  function npUi(d) {
    npShow = !!d.show
    if (!d.show) { if (npEl) npEl.style.display = 'none'; return }
    if (!npEl) {
      const st = document.createElement('style')
      st.textContent = '#stem-np{position:fixed;left:18px;bottom:18px;z-index:2147483001;width:268px;box-sizing:border-box;padding:12px;border-radius:18px;background:rgba(10,12,24,.86);backdrop-filter:blur(10px);border:1px solid var(--c);box-shadow:0 0 22px -4px var(--c),inset 0 0 18px -10px var(--c);font:600 12px "Sarabun","Noto Sans Thai","Leelawadee UI",system-ui,sans-serif;color:#fff;transition:opacity .4s,transform .3s;user-select:none}' +
        '#stem-np .hd{display:flex;align-items:center;gap:6px;margin-bottom:7px;cursor:grab;touch-action:none}#stem-np .hd b{flex:1;font-size:13px;text-shadow:0 0 8px var(--c)}#stem-np .hd i{font-style:normal;font-size:11px;opacity:.75}#stem-np .x{cursor:pointer;padding:0 6px;border-radius:8px;background:rgba(255,255,255,.08);color:#fff;border:0;font-size:14px}' +
        '#stem-np .tabs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px;margin-bottom:8px}#stem-np .tab{cursor:pointer;padding:4px 0;border-radius:9px;text-align:center;background:rgba(255,255,255,.05);border:1px solid transparent;font-size:15px;color:#fff}#stem-np .tab.on{background:var(--tc);border-color:#fff8;box-shadow:0 0 12px var(--tc)}' +
        '#stem-np .vol{display:flex;align-items:center;gap:6px;margin-bottom:7px}#stem-np .vol button{cursor:pointer;width:30px;height:24px;border-radius:8px;border:1px solid #fff3;background:rgba(255,255,255,.08);color:#fff;font-size:15px}#stem-np .vol .bar{flex:1;height:6px;border-radius:4px;background:rgba(255,255,255,.12);overflow:hidden}#stem-np .vol .bar span{display:block;height:100%;background:var(--c);box-shadow:0 0 8px var(--c)}#stem-np .vol em{font-style:normal;min-width:26px;text-align:right}' +
        '#stem-np .grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}#stem-np .k{cursor:pointer;position:relative;min-width:0;min-height:68px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:6px 3px 5px;box-sizing:border-box;border-radius:12px;text-align:center;background:linear-gradient(180deg,rgba(255,255,255,.08),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.12);color:#fff;transition:box-shadow .15s,border-color .15s,transform .1s}' +
        '#stem-np .k .n{display:block;font-size:20px;line-height:1.1;font-weight:800;color:var(--c);text-shadow:0 0 6px var(--c)}#stem-np .k .ic{display:block;font-size:15px;line-height:1.2}#stem-np .k .t{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;max-width:100%;font-size:10px;line-height:1.2;opacity:.92;overflow:hidden;word-break:break-word}' +
        '#stem-np .k.on{border-color:var(--c);box-shadow:0 0 10px -2px var(--c)}#stem-np .k.hit{border-color:#fff;box-shadow:0 0 16px 2px var(--c);transform:scale(.95)}#stem-np .k.z{grid-column:span 1}#stem-np .k.ent{background:linear-gradient(180deg,#7c3aed,#4c1d95)}' +
        '#stem-np .last{margin-top:7px;max-width:100%;box-sizing:border-box;padding:4px 8px;border-radius:9px;background:rgba(255,255,255,.06);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
        '#stem-np .rz{position:absolute;right:2px;bottom:2px;width:18px;height:18px;cursor:nwse-resize;touch-action:none;border-radius:0 0 14px 0;background:linear-gradient(135deg,transparent 50%,var(--c) 50%);opacity:.75}#stem-np .rz:hover{opacity:1}#stem-np.min .rz{display:none}' +
        '#stem-np.min{width:auto;padding:5px 10px;cursor:pointer}#stem-np.min .body>*:not(.hd),#stem-np.min .cmd{display:none}#stem-np.min .hd{margin:0}#stem-np.min .x{display:none}' +
        '#stem-np .cmd{margin-top:7px;position:relative}#stem-np .cmd input{width:100%;box-sizing:border-box;padding:6px 9px;border-radius:10px;border:1px solid var(--c);background:rgba(0,0,0,.45);color:#fff;font:700 12px ui-monospace,Consolas,monospace;outline:none;box-shadow:0 0 8px -3px var(--c)}#stem-np .cmd input::placeholder{color:#fff8;font-weight:500}' +
        '#stem-np .sug{position:absolute;left:0;right:0;bottom:100%;margin-bottom:4px;border-radius:10px;overflow:hidden;background:rgba(8,10,20,.97);border:1px solid var(--c)}#stem-np .sug div{display:flex;gap:8px;padding:4px 8px;font-size:11px;cursor:pointer}#stem-np .sug div b{min-width:40px;color:var(--c);font-family:ui-monospace,Consolas,monospace}#stem-np .sug div.on,#stem-np .sug div:hover{background:rgba(255,255,255,.1)}'
      document.documentElement.appendChild(st)
      npEl = document.createElement('div'); npEl.id = 'stem-np'
      npEl.innerHTML = '<div class="body"></div><div class="cmd"><div class="sug" hidden></div><input placeholder="⌨️ พิมพ์คำสั่ง เช่น /03  7  -1  *2" autocomplete="off" spellcheck="false"></div>'
      const inp = npEl.querySelector('.cmd input'), sug = npEl.querySelector('.sug')
      // ↘ ยืด/หดทั้งจอ: ลากมุมขวาล่าง (0.7–1.8 เท่า) · ดับเบิลคลิกมุม = ขนาดเดิม · จำไว้
      const rz = document.createElement('div'); rz.className = 'rz'; rz.title = 'ลากเพื่อยืด/หด · ดับเบิลคลิก = ขนาดเดิม'; npEl.appendChild(rz)
      let zoom = 1; try { zoom = Math.max(0.7, Math.min(1.8, Number(localStorage.getItem('stem-np-zoom')) || 1)) } catch { /* ไม่เป็นไร */ }
      npEl.style.zoom = String(zoom)
      let rzD = null
      rz.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); rzD = { x: e.clientX, y: e.clientY, z: zoom }; rz.setPointerCapture(e.pointerId) })
      rz.addEventListener('pointermove', (e) => { if (!rzD) return; const d = ((e.clientX - rzD.x) + (e.clientY - rzD.y)) / 2; zoom = Math.max(0.7, Math.min(1.8, rzD.z + d / 260)); npEl.style.zoom = String(Math.round(zoom * 100) / 100) })
      const rzEnd = () => { if (!rzD) return; rzD = null; try { localStorage.setItem('stem-np-zoom', String(Math.round(zoom * 100) / 100)) } catch { /* ไม่เป็นไร */ } }
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) rz.addEventListener(ev, rzEnd)
      rz.addEventListener('dblclick', (e) => { e.stopPropagation(); zoom = 1; npEl.style.zoom = '1'; try { localStorage.setItem('stem-np-zoom', '1') } catch { /* ไม่เป็นไร */ } })
      let sIdx = 0, sList = []
      const paintSug = () => {
        const t = inp.value.replace(/\s+/g, '').replace(/−/g, '-')
        sList = t ? (npCat || []).filter(([cd]) => cd.startsWith(t)).slice(0, 7) : []
        if (!sList.length) { sug.hidden = true; return }
        sIdx = Math.min(sIdx, sList.length - 1)
        sug.innerHTML = sList.map(([cd, ds], i) => '<div data-c="' + cd.replace(/"/g, '') + '" class="' + (i === sIdx ? 'on' : '') + '"><b>' + cd.replace(/[<>&]/g, '') + '</b>' + String(ds).replace(/[<>&]/g, '') + '</div>').join('')
        sug.hidden = false
      }
      const send = (txt) => { const t = String(txt || '').trim(); if (t) toPanel({ type: 'npclick', text: t }); inp.value = ''; sug.hidden = true; sIdx = 0 }
      inp.addEventListener('input', () => { sIdx = 0; paintSug() })
      inp.addEventListener('keydown', (e) => {
        e.stopPropagation()
        if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && sList.length) { e.preventDefault(); sIdx = (sIdx + (e.key === 'ArrowDown' ? 1 : sList.length - 1)) % sList.length; paintSug(); return }
        if (e.key === 'Tab' && sList.length) { e.preventDefault(); inp.value = sList[sIdx][0]; paintSug(); return }
        if (e.key === 'Escape') { sug.hidden = true; inp.blur(); return }
        if (e.key === 'Enter') { e.preventDefault(); const v = inp.value.trim(); const exact = sList.some(([cd]) => cd === v); send(!exact && sList[sIdx] && !sug.hidden ? sList[sIdx][0] : v) }
      })
      for (const ev of ['keyup', 'keypress']) inp.addEventListener(ev, (e) => e.stopPropagation())
      sug.addEventListener('mousedown', (e) => { const d = e.target.closest('[data-c]'); if (d) { e.preventDefault(); send(d.dataset.c) } })
      for (const ev of ['click', 'dblclick', 'mousedown', 'pointerdown', 'keydown']) npEl.addEventListener(ev, (e) => e.stopPropagation())
      npEl.addEventListener('click', (e) => {
        if (npEl.dataset.dragged) return // เพิ่งลาก ไม่นับเป็นคลิก
        if (npEl.classList.contains('min')) { npMin = false; npEl.classList.remove('min'); return }
        if (e.target.closest('.cmd')) return
        const b = e.target.closest('[data-k],[data-run],.x'); if (!b) return
        if (b.classList.contains('x') && !b.dataset.run) { npMin = true; npEl.classList.add('min'); return }
        if (b.dataset.run) toPanel({ type: 'npclick', text: b.dataset.run }); else toPanel({ type: 'npclick', k: b.dataset.k })
      })
      // ลากหัวจอไปวางตรงไหนก็ได้ · จำตำแหน่งไว้
      try { const p = JSON.parse(localStorage.getItem('stem-np-pos') || 'null'); if (p) Object.assign(npEl.style, { left: p.x + 'px', top: p.y + 'px', bottom: 'auto' }) } catch { /* ไม่เป็นไร */ }
      let drag = null
      npEl.addEventListener('pointerdown', (e) => { if (!e.target.closest('.hd') || e.target.closest('.x') || e.target.closest('.rz')) return; const r = npEl.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false }; npEl.setPointerCapture(e.pointerId) })
      npEl.addEventListener('pointermove', (e) => { if (!drag) return; drag.moved = true; const x = Math.max(0, Math.min(innerWidth - 60, e.clientX - drag.dx)), y = Math.max(0, Math.min(innerHeight - 40, e.clientY - drag.dy)); Object.assign(npEl.style, { left: x + 'px', top: y + 'px', bottom: 'auto' }) })
      for (const ev of ['pointercancel', 'lostpointercapture']) npEl.addEventListener(ev, () => { drag = null })
      npEl.addEventListener('pointerup', () => { if (!drag) return; if (drag.moved) { npEl.dataset.dragged = '1'; setTimeout(() => { delete npEl.dataset.dragged }, 50); try { const r = npEl.getBoundingClientRect(); localStorage.setItem('stem-np-pos', JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top) })) } catch { /* ไม่เป็นไร */ } } drag = null })
      document.documentElement.appendChild(npEl)
    }
    npEl.style.display = ''
    npEl.style.setProperty('--c', d.color || '#38bdf8')
    const key = (k) => '<div class="k' + (k.on ? ' on' : '') + (d.pressed === String(k.n) ? ' hit' : '') + '" data-k="' + k.n + '"><span class="n">' + k.n + '</span><span class="ic">' + k.i + '</span><span class="t">' + k.t.replace(/[<>&]/g, '') + '</span></div>'
    const ks = d.keys || []
    npCat = d.cat || npCat
    npEl.querySelector('.body').innerHTML = '<div class="hd"><span>⌨️</span><b>' + (d.mode || 1) + ' · ' + String(d.name || '').replace(/[<>&]/g, '') + '</b><i>' + (d.awake ? 'พร้อมสั่ง' : 'กด 00. เริ่ม') + '</i><button class="x" title="ย่อ">−</button><button class="x off" data-run="off" title="ปิดจอปุ่ม (พิมพ์ 00. เปิดใหม่)">✕</button></div>' +
      '<div class="tabs">' + (d.modes || []).map((m) => '<div class="tab' + (m.n === d.mode ? ' on' : '') + '" style="--tc:' + m.color + '" data-run="/0' + m.n + '" title="/0' + m.n + ' ' + m.name + '">' + m.icon + '</div>').join('') + '</div>' +
      '<div class="vol"><button data-k="-">−</button><div class="bar"><span style="width:' + Math.max(0, Math.min(100, d.vol || 0)) + '%"></span></div><em>' + (d.vol ?? '') + '</em><button data-k="+">+</button></div>' +
      '<div class="grid">' + ks.slice(0, 9).map(key).join('') + (ks[9] ? key(ks[9]) : '') +
      '<div class="k' + (d.pressed === '.' ? ' hit' : '') + '" data-k="."><span class="n">Del</span><span class="ic">🔇</span><span class="t">ปิดเสียง</span></div>' +
      '<div class="k ent' + (d.pressed === 'Enter' ? ' hit' : '') + '" data-k="Enter"><span class="n" style="color:#fff">Enter</span><span class="ic">✔</span><span class="t">ยืนยัน</span></div></div>' +
      (d.last ? '<div class="last">' + String(d.last).replace(/[<>&]/g, '') + '</div>' : '')
    if (npMin) npEl.classList.add('min')
    npEl.style.opacity = d.awake || npMin ? '1' : '0.55'
    if (d.pressed) setTimeout(() => { const h = npEl.querySelector('.hit'); if (h) h.classList.remove('hit') }, 260)
    // ไม่ได้สั่ง 20 วิ (แผงส่ง awake=false) → ย่อเหลือป้ายเล็ก · สั่งใหม่ → ขยายเอง
    clearTimeout(npIdleT)
    if (!d.awake && !npMin) npIdleT = setTimeout(() => { if (npEl) npEl.classList.add('min') }, 400)
    else if (d.awake && !npMin) npEl.classList.remove('min')
  }
  function showToast(text, on) {
    if (!toastEl) {
      toastEl = document.createElement('div')
      Object.assign(toastEl.style, {
        position: 'fixed', zIndex: '2147483001', top: '18px', left: '50%', transform: 'translateX(-50%) translateY(-8px)',
        maxWidth: 'min(560px, 90vw)', padding: '10px 16px', borderRadius: '12px', font: '600 14px system-ui, sans-serif',
        color: '#e8eef9', background: 'rgba(12,20,32,.92)', boxShadow: '0 8px 30px rgba(0,0,0,.45)', pointerEvents: 'none',
        opacity: '0', transition: 'opacity .25s, transform .25s', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      })
      document.documentElement.appendChild(toastEl)
    }
    toastEl.textContent = text
    toastEl.style.border = '1px solid ' + (on ? 'rgba(45,212,191,.7)' : 'rgba(148,163,184,.5)')
    requestAnimationFrame(() => { toastEl.style.opacity = '1'; toastEl.style.transform = 'translateX(-50%) translateY(0)' })
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { toastEl.style.opacity = '0'; toastEl.style.transform = 'translateX(-50%) translateY(-8px)' }, 3500)
  }

  // ---------- ป้ายกลางวิดีโอ: แมวน่ารัก + ชื่อเพลง + กำลังทำอะไร (ไม่บังการคลิก ไม่กินเครื่อง) ----------
  // ---------- น้องแมวเนื้อเพลง: เนื้อเพลง + คอร์ด ตัวใหญ่บนจอวิดีโอ (ไม่บังการคลิก) ----------
  // ---------- ป้ายบนวิดีโอ: กันซ้อน/ค้าง ----------
  // ทุกป้ายติดชื่อ data-stem-ui · สร้างใหม่ = ลบอันเก่าที่ค้างทิ้ง (เช่น YouTube สร้างตัวเล่นใหม่ หรือส่วนเสริมอัปเดตตัวเองแล้วตัวเก่าทิ้งป้ายไว้)
  // แผงส่งสถานะซ้ำทุก 2 วิ → ไม่ได้ข่าวจากแผงเกิน 5 วิ (แผงปิด/ค้าง) ป้ายหายเอง ไม่ค้างคลุมจอ
  const uiSeen = { ov: 0, ly: 0 }
  const diagLog = []
  function newUi(kind) {
    document.querySelectorAll('[data-stem-ui="' + kind + '"]').forEach((e) => e.remove())
    const el = document.createElement('div')
    el.dataset.stemUi = kind
    return el
  }
  function hideUi(kind) {
    document.querySelectorAll('[data-stem-ui="' + kind + '"]').forEach((e) => { e.style.opacity = '0' })
    if (pip) pip.host.querySelectorAll('[data-stem-ui="' + kind + '"]').forEach((e) => { e.style.opacity = '0' })
    if (kind === 'ly') { const h = document.querySelector('#movie_player'); if (h) h.classList.remove('stem-lyr') }
  }
  document.querySelectorAll('[data-stem-ui]').forEach((e) => e.remove()) // ป้ายที่ตัวเก่าทิ้งไว้ก่อนส่วนเสริมโหลดใหม่
  setInterval(() => {
    const now = performance.now()
    if (uiSeen.ov && now - uiSeen.ov > 5000) { uiSeen.ov = 0; hideUi('ov') }
    if (uiSeen.ly && now - uiSeen.ly > 5000) { uiSeen.ly = 0; hideUi('ly'); hideViz() }
  }, 1000)

  // ---------- ธีม/ตัวละครของป้ายบนวิดีโอ (ตั้งในแผง ⚙ → ส่งมากับข้อความ style) ----------
  const OV_THEMES = {
    night: { bg: 'rgba(8,12,22,.62)', text: '#ffffff', sub: '#a5b4c8', accent: '#2dd4bf', chordText: '#062a26', qBg: 'rgba(255,255,255,.92)', qText: '#3b2a20', hue: 170, ring0: 'rgba(255,240,246,.95)', ring1: '247,168,184', shadow: '0 2px 8px rgba(0,0,0,.6)' },
    pastel: { bg: 'rgba(255,240,246,.88)', text: '#4a2b3f', sub: '#8b6b80', accent: '#f472b6', chordText: '#ffffff', qBg: 'rgba(255,255,255,.95)', qText: '#4a2b3f', hue: 290, ring0: 'rgba(255,255,255,.95)', ring1: '244,114,182', shadow: 'none' },
    mint: { bg: 'rgba(6,40,38,.70)', text: '#e6fffb', sub: '#99f6e4', accent: '#5eead4', chordText: '#042f2e', qBg: 'rgba(236,253,245,.95)', qText: '#064e3b', hue: 140, ring0: 'rgba(236,253,245,.95)', ring1: '94,234,212', shadow: '0 2px 8px rgba(0,0,0,.5)' },
    ocean: { bg: 'rgba(8,24,48,.70)', text: '#e0f2fe', sub: '#7dd3fc', accent: '#38bdf8', chordText: '#082f49', qBg: 'rgba(224,242,254,.95)', qText: '#0c4a6e', hue: 190, ring0: 'rgba(224,242,254,.95)', ring1: '56,189,248', shadow: '0 2px 8px rgba(0,0,0,.5)' },
    sunset: { bg: 'rgba(40,16,8,.70)', text: '#fff7ed', sub: '#fdba74', accent: '#fb923c', chordText: '#431407', qBg: 'rgba(255,247,237,.95)', qText: '#7c2d12', hue: 10, ring0: 'rgba(255,247,237,.95)', ring1: '251,146,60', shadow: '0 2px 8px rgba(0,0,0,.5)' },
    vcd: { bg: 'transparent', text: '#ffffff', sub: '#dbeafe', accent: '#1d4ed8', chordText: '#ffffff', qBg: 'rgba(255,255,255,.92)', qText: '#1e3a8a', hue: 220, ring0: 'rgba(219,234,254,.95)', ring1: '59,130,246', shadow: '-2px 0px 0 #1e3a8a, 2px 0px 0 #1e3a8a, 0px -2px 0 #1e3a8a, 0px 2px 0 #1e3a8a, -2px -2px 0 #1e3a8a, 2px -2px 0 #1e3a8a, -2px 2px 0 #1e3a8a, 2px 2px 0 #1e3a8a, 0 3px 10px rgba(0,0,0,.6)', hiShadow: '-2px 0px 0 #ffffff, 2px 0px 0 #ffffff, 0px -2px 0 #ffffff, 0px 2px 0 #ffffff, -2px -2px 0 #ffffff, 2px -2px 0 #ffffff, -2px 2px 0 #ffffff, 2px 2px 0 #ffffff, 0 3px 10px rgba(0,0,0,.5)', weight: '900' },
    clear: { bg: 'transparent', text: '#ffffff', sub: '#f1f5f9', accent: '#facc15', chordText: '#1c1917', qBg: 'rgba(0,0,0,.55)', qText: '#ffffff', hue: 40, ring0: 'rgba(255,255,255,.85)', ring1: '250,204,21', shadow: '0 0 4px #000, 0 2px 10px rgba(0,0,0,.9)' },
  }
  const ICONS = { cat: 'icons/cat.svg', 'cat-black': 'icons/cat-black.svg', bunny: 'icons/bunny.svg', bear: 'icons/bear.svg' }
  let customIconUrl = '' // ตัวละครรูปของผู้ใช้เอง
  const iconUrl = (k) => { if (k === 'custom' && customIconUrl) return customIconUrl; const f = ICONS[k] || ICONS.cat; return api ? api.runtime.getURL(f) : STEM_BASE + f }
  const themeOf = (st) => OV_THEMES[(st && st.theme) || 'night'] || OV_THEMES.night
  let vzStyle = { theme: 'night', icon: 'cat', viz: 'ring' }

  // ---------- โหมดจัดหน้าจอ: ตำแหน่ง/ขนาดป้าย (เปอร์เซ็นต์ของจอวิดีโอ · จำไว้ในที่เก็บของส่วนเสริม) ----------
  const LAYOUT_PRESETS = {
    karaoke: { ly: { x: 50, y: 52, s: 1 }, vz: { x: 2.5, y: 5, s: 1 } },
    bottom: { ly: { x: 50, y: 80, s: 0.85 }, vz: { x: 2.5, y: 5, s: 0.85 } },
    top: { ly: { x: 50, y: 22, s: 0.9 }, vz: { x: 2.5, y: 70, s: 0.85 } },
    minimal: { ly: { x: 50, y: 86, s: 0.7 }, vz: { x: 2.5, y: 5, s: 0.6 } },
  }
  let layout = JSON.parse(JSON.stringify(LAYOUT_PRESETS.karaoke))
  let layoutEdit = false
  try { api && api.storage.local.get('stemLayout').then((r) => { if (r && r.stemLayout && r.stemLayout.ly) layout = r.stemLayout }) } catch { /* ไม่มีที่เก็บ */ }
  const saveLayout = () => { try { api && api.storage.local.set({ stemLayout: layout }) } catch { /* ไม่เป็นไร */ } }
  /** วางป้ายตามตำแหน่งที่จำไว้ (ly = จุดกึ่งกลาง · vz = มุมซ้ายบน) */
  function placeUi() {
    if (pip) {
      if (lyEl) { lyEl.style.left = '50%'; lyEl.style.top = '60%' }
      if (vzEl) { vzEl.style.left = '3%'; vzEl.style.top = '4%' }
      return
    }
    // ปิดหน้าคลิป: วงคลื่นอยู่ครึ่งบน → ป้ายเนื้อเพลงลงไปช่วงล่าง ไม่ทับวง (เจ้าของ 17 พ.ย.: ทับซ้อนกัน)
    const cov = cvEl && cvEl._on
    if (lyEl) {
      const yPct = cov ? Math.max(layout.ly.y, 79) : layout.ly.y
      lyEl.style.left = (cov ? 50 : layout.ly.x) + '%'
      let top = yPct + '%'
      const mp = lyEl.parentElement
      if (mp && !layoutEdit && mp.id === 'movie_player' && !mp.classList.contains('ytp-autohide')) {
        const H = mp.clientHeight, half = lyEl.offsetHeight / 2
        const maxC = H - 64 - half // จุดกึ่งกลางสูงสุดที่ไม่ทับแถบปุ่ม
        if (H > 0 && (yPct / 100) * H > maxC) top = Math.max(half, maxC) + 'px'
      }
      if (lyEl.style.top !== top) lyEl.style.top = top
    }
    if (vzEl) { vzEl.style.left = layout.vz.x + '%'; vzEl.style.top = layout.vz.y + '%' }
  }
  /** เปิด/ปิดโหมดจัดหน้าจอ: ป้ายรับเมาส์ ลากย้ายได้ · มุมขวาล่างลากยืดหด */
  function setLayoutEdit(on) {
    layoutEdit = !!on
    for (const [el, key] of [[lyEl, 'ly'], [vzEl, 'vz']]) {
      if (!el) continue
      el.style.pointerEvents = layoutEdit ? 'auto' : 'none'
      el.style.outline = layoutEdit ? '2px dashed rgba(94,234,212,.9)' : 'none'
      el.style.cursor = layoutEdit ? 'move' : ''
      let h = el.querySelector('.stem-rz')
      if (layoutEdit && !h) {
        h = document.createElement('div')
        h.className = 'stem-rz'
        Object.assign(h.style, { position: 'absolute', right: '-8px', bottom: '-8px', width: '18px', height: '18px', borderRadius: '50%', background: '#5eead4', border: '2px solid #042f2e', cursor: 'nwse-resize' })
        el.appendChild(h)
        h.addEventListener('pointerdown', (e) => startDrag(e, key, true))
        el.addEventListener('pointerdown', (e) => { if (e.target !== h) startDrag(e, key, false) })
      }
      if (h) h.style.display = layoutEdit ? '' : 'none'
    }
  }
  function startDrag(e, key, resize) {
    if (!layoutEdit) return
    e.preventDefault(); e.stopPropagation()
    const host = uiHost()
    const r = host.getBoundingClientRect()
    const x0 = e.clientX, y0 = e.clientY
    const start = Object.assign({}, layout[key])
    const move = (ev) => {
      const dx = ((ev.clientX - x0) / r.width) * 100, dy = ((ev.clientY - y0) / r.height) * 100
      if (resize) layout[key].s = Math.max(0.4, Math.min(2.2, start.s * (1 + (ev.clientX - x0 + ev.clientY - y0) / 300)))
      else { layout[key].x = Math.max(0, Math.min(100, start.x + dx)); layout[key].y = Math.max(0, Math.min(100, start.y + dy)) }
      placeUi()
      if (resize) { lastLy && showLyrics(lastLy) }
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); saveLayout() }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  let lastLy = null

  // ---------- หน้าต่างลอย (แยกออกจาก Chrome มาอยู่บนจอ Windows) ----------
  let pip = null // { win, host }
  const uiHost = () => (pip && pip.host) || document.querySelector('#movie_player') || document.body
  async function openPopout() {
    const dp = window.documentPictureInPicture
    if (!dp) { toPanel({ type: 'popoutState', on: false, err: 'Chrome รุ่นนี้ยังไม่รองรับหน้าต่างลอย (ต้อง Chrome 116 ขึ้นไป)' }); return }
    if (pip) { try { pip.win.focus() } catch { /* ไม่เป็นไร */ } return }
    let win
    try { win = await dp.requestWindow({ width: 560, height: 340 }) } catch (e) {
      toPanel({ type: 'popoutState', on: false, err: 'เปิดหน้าต่างลอยไม่ได้ — กดปุ่มอีกครั้ง (' + String(e && e.message || e).slice(0, 60) + ')' })
      return
    }
    const d = win.document
    d.title = 'น้องแมวเนื้อเพลง'
    const st = d.createElement('style')
    st.textContent = 'html,body{margin:0;height:100%;background:#0b1220;overflow:hidden;font-family:"Sarabun","Noto Sans Thai","Leelawadee UI",system-ui,sans-serif}' +
      '#stage{position:absolute;inset:0 0 44px 0}' +
      '#bar{position:absolute;left:0;right:0;bottom:0;height:44px;display:flex;gap:6px;align-items:center;justify-content:center;background:#111a2e;border-top:1px solid #23304d}' +
      '#bar button{height:32px;min-width:44px;padding:0 10px;border-radius:9px;border:1px solid #2b3a5c;background:#17223a;color:#e8eef9;font:600 14px inherit;cursor:pointer}' +
      '#bar button:hover{background:#1f2d4b}' +
      '@keyframes stemLyrIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}.stem-ly-line.in{animation:stemLyrIn .28s ease-out}'
    d.head.appendChild(st)
    const stage = d.createElement('div')
    stage.id = 'stage'
    const bar = d.createElement('div')
    bar.id = 'bar'
    for (const [cmd, label, title] of [['play', '⏯', 'เล่น/หยุด'], ['mix1', '1', 'มิกซ์ 1 · เพลงเต็ม'], ['mix2', '2', 'มิกซ์ 2 · ดนตรีล้วน'], ['mix3', '3', 'มิกซ์ 3 · เสียงร้องอย่างเดียว'], ['key-', '♭', 'ลดคีย์'], ['key+', '♯', 'เพิ่มคีย์'], ['back', '⏪5', 'ย้อน 5 วิ'], ['fwd', '5⏩', 'ข้าม 5 วิ'], ['next', '⏭', 'เพลงถัดไป']]) {
      const b = d.createElement('button')
      b.textContent = label
      b.title = title
      b.addEventListener('click', () => {
        if (cmd === 'play') { if (video) { if (video.paused) video.play().catch(() => {}); else video.pause() } }
        else if (cmd === 'back' && video) video.currentTime = Math.max(0, video.currentTime - 5)
        else if (cmd === 'fwd' && video) video.currentTime = video.currentTime + 5
        else toPanel({ type: 'pipcmd', cmd })
      })
      bar.appendChild(b)
    }
    d.body.append(stage, bar)
    // ย้ายป้ายเดิมออกจากวิดีโอ แล้วสร้างใหม่ในหน้าต่างลอย
    for (const el of [lyEl, vzEl]) if (el) el.remove()
    lyEl = null; vzEl = null; vz.on = false; cancelAnimationFrame(vzRaf)
    pip = { win, host: stage }
    const mp = document.querySelector('#movie_player'); if (mp) mp.classList.remove('stem-lyr')
    win.addEventListener('pagehide', () => {
      // ปิดหน้าต่างลอย → ป้ายกลับไปอยู่บนวิดีโอ
      pip = null
      lyEl = null; vzEl = null; vz.on = false; cancelAnimationFrame(vzRaf)
      toPanel({ type: 'popoutState', on: false })
      if (lastLy) showLyrics(lastLy)
    })
    toPanel({ type: 'popoutState', on: true })
    if (lastLy) showLyrics(lastLy)
  }

  let lyEl = null
  function lyStyle() {
    if (document.getElementById('stemLyrStyle')) return
    const st = document.createElement('style')
    st.id = 'stemLyrStyle'
    st.textContent = '#movie_player.stem-lyr .ytp-caption-window-container{display:none!important}' +
      '@keyframes stemLyrIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}' +
      '.stem-ly-line.in{animation:stemLyrIn .28s ease-out}'
    document.head.appendChild(st)
  }
  // ---------- คาราโอเกะ: ทั้งบรรทัด ไล่สีตามเวลาร้อง (Web Animations · ไม่มีงานทุกเฟรมในสคริปต์) ----------
  // แต่ละแถวไล่สีตามสัดส่วนความยาวตัวอักษร · คอร์ดวางเหนือคำตามเวลาที่เปลี่ยน · หยุดวิดีโอ = หยุดไล่สี
  const segTh = (() => { try { return new Intl.Segmenter('th', { granularity: 'grapheme' }) } catch { return null } })()
  const glen = (t) => { if (!segTh) return String(t).length; let n = 0; for (const _ of segTh.segment(String(t))) n++; return n }
  function karaDraw(box, d, base, th) {
    const k = d.kara
    const lineKey = k.rows.join('/') + '|' + (k.chords || []).map((c) => c.name).join(',') + '|' + th.accent + '|' + Math.round(base)
    // บรรทัดเดิม: ล็อกเวลาไว้ ไม่สร้างใหม่ (เดิม เวลาขยับนิดเดียว = เริ่มไล่ใหม่ เห็นกระตุกย้อน) · คลาดเกิน 0.6 วิ = แก้จริง
    // จังหวะจากเสียงร้องเพิ่งมาถึง: เปลี่ยนได้เฉพาะก่อนบรรทัดเริ่มไล่
    const elNow = video ? video.currentTime + 0.15 - (box._kt != null ? box._kt : k.t) : 0
    const same = box.dataset.kline === lineKey && box._kt != null && Math.abs(k.t - box._kt) < 0.6 && Math.abs(k.d - box._kd) < 0.6
    const kfLate = same && !box._kf && k.kf && k.kf.length > 2 && elNow < 0.1
    if (!same || kfLate) {
      box.dataset.kline = lineKey; box._kt = k.t; box._kd = k.d; box._kf = !!(k.kf && k.kf.length > 2)
      box.dataset.kara = lineKey
      box.textContent = ''
      box.style.whiteSpace = 'normal'
      const total = k.rows.reduce((a, r) => a + glen(r), 0) || 1
      let acc = 0
      box._anims = []
      for (const row of k.rows) {
        const from = acc / total, to = (acc + glen(row)) / total
        acc += glen(row)
        const wrap = document.createElement('div')
        Object.assign(wrap.style, { position: 'relative', display: 'inline-block', maxWidth: '100%', paddingTop: (k.chords && k.chords.length ? Math.round(base * 0.78) : 0) + 'px' })
        // คอร์ดที่ตกอยู่ในแถวนี้ (ตำแหน่งตามเวลา → ตามความยาวแถว)
        for (const c of k.chords || []) {
          if (c.pos < from - 1e-6 || c.pos >= to - 1e-6) continue
          const ch = document.createElement('span')
          ch.textContent = c.name
          Object.assign(ch.style, { position: 'absolute', top: '0', left: (((c.pos - from) / Math.max(1e-6, to - from)) * 92) + '%', fontSize: Math.round(base * 0.62) + 'px', fontWeight: '800', color: th.accent, letterSpacing: '.5px', whiteSpace: 'nowrap' })
          wrap.appendChild(ch)
        }
        // ไล่สีแบบเลื่อนภาพด้วยการ์ดจอ (transform) ไม่ต้องวาดตัวหนังสือใหม่ทุกเฟรม
        // วัดจริง 16 พ.ย.: แบบ background-clip:text วาดใหม่ทุกเฟรม → วิดีโอเหลือ 40 FPS ทั้งที่ AI ไม่ได้ทำงาน
        const base = document.createElement('span')
        base.textContent = row
        Object.assign(base.style, { color: th.text, textShadow: th.shadow, whiteSpace: 'nowrap', display: 'inline-block', fontWeight: th.weight || '' })
        const clip = document.createElement('span')
        Object.assign(clip.style, { position: 'absolute', left: '0', bottom: '0', width: '100%', overflow: 'hidden', whiteSpace: 'nowrap', willChange: 'transform', pointerEvents: 'none' })
        const hi = document.createElement('span')
        hi.textContent = row
        Object.assign(hi.style, { display: 'inline-block', color: th.accent, textShadow: th.hiShadow || th.shadow, whiteSpace: 'nowrap', willChange: 'transform' })
        if (th.weight) hi.style.fontWeight = th.weight
        clip.appendChild(hi)
        wrap.append(base, clip)
        box.appendChild(wrap)
        if (k.kf && k.kf.length > 2) {
          const span = Math.max(1e-6, to - from)
          const fr = k.kf.map(([tf, pr]) => [Math.max(0, Math.min(1, tf)), Math.max(0, Math.min(1, (pr - from) / span))])
          const tmK = { duration: Math.max(200, k.d * 1000), delay: 0, fill: 'both', easing: 'linear' }
          box._anims.push(clip.animate(fr.map(([o, v]) => ({ offset: o, transform: 'translateX(' + (-100 + v * 100) + '%)' })), tmK))
          box._anims.push(hi.animate(fr.map(([o, v]) => ({ offset: o, transform: 'translateX(' + (100 - v * 100) + '%)' })), tmK))
        } else {
          const tm = { duration: Math.max(200, k.d * (to - from) * 1000), delay: k.d * from * 1000, fill: 'both', easing: 'linear' }
          box._anims.push(clip.animate([{ transform: 'translateX(-100%)' }, { transform: 'translateX(0)' }], tm))
          box._anims.push(hi.animate([{ transform: 'translateX(100%)' }, { transform: 'translateX(0)' }], tm))
        }
      }
      box.classList.remove('in'); void box.offsetWidth; box.classList.add('in')
    }
    // ซิงค์กับเวลาวิดีโอทุกครั้งที่แผงส่งมา · วิดีโอหยุด = หยุดไล่สี
    // ไล่ตามหลัง > 0.25 วิ = กระโดดไปข้างหน้า · ล้ำหน้าเล็กน้อย (≤ 0.6 วิ) = ไล่ช้าลงให้เสียงตามทัน ไม่กระชากถอยหลัง
    const el = video ? video.currentTime + 0.15 - box._kt : 0
    for (const a of box._anims || []) {
      const diff = (a.currentTime || 0) - el * 1000
      if (diff < -120 || diff > 600) { a.currentTime = Math.max(0, el * 1000); a.playbackRate = 1 } // ร้องเร็ว: ตามหลัง > 0.12 วิ กระโดดไปทันที
      else a.playbackRate = diff > 60 ? 0.75 : diff < -40 ? 1.5 : 1
      if (video && video.paused) a.pause(); else a.play()
    }
    box.style.fontSize = Math.round(base) + 'px'
  }
  // ---------- ● จุดหลังชื่อเพลง = แยกเสียงแล้ว (เบา: ทุก 2.5 วิ ทำเฉพาะชื่อที่ยังไม่ได้ตรวจ) ----------
  let savedMap = {}
  let lyrBgUrl = '' // รูปพื้นหลังเนื้อเพลงของผู้ใช้
  function markSaved(all) {
    // หน้า YouTube แบบใหม่ (พ.ย. 2569): ชื่อเพลงอยู่ใน span.ytAttributedStringHost ข้างในลิงก์ watch?v=
    // + หน้าตาแบบ lockup (แถบข้าง/หน้าแรก ปลาย 2569): ชื่ออยู่ใน a[class*=title] หรือ h3 ข้างในลิงก์
    const titles = document.querySelectorAll('a#video-title, #video-title-link, yt-formatted-string#video-title, a[href*="watch?v="] > span.ytAttributedStringHost, a.yt-lockup-metadata-view-model__title, a[class*="metadata"][class*="title"][href*="watch?v="], h3 a[href*="watch?v="]')
    for (const t of titles) {
      const a = t.closest('a[href*="watch?v="]') || t.querySelector('a[href*="watch?v="]') || (t.tagName === 'A' ? t : t.parentElement && t.parentElement.closest('a'))
      const href = a && a.getAttribute('href')
      const m = href && /[?&]v=([\w-]{11})/.exec(href)
      if (!m) continue
      const key = m[1] + '|' + (savedMap[m[1]] || 0)
      if (!all && t.dataset.stemMark === key) continue
      t.dataset.stemMark = key
      let dot = t.querySelector('.stem-saved-dot')
      if (!dot && a.querySelector('.stem-saved-dot')) continue // ชื่อเดียวกันมีจุดแล้ว (ตัวเลือกหลายแบบจับซ้อนกัน)
      const pct = savedMap[m[1]] || 0
      if (!pct) { if (dot) dot.remove(); continue }
      if (!dot) { dot = document.createElement('span'); dot.className = 'stem-saved-dot'; t.appendChild(dot) }
      Object.assign(dot.style, { display: 'inline-block', width: '9px', height: '9px', borderRadius: '50%', marginLeft: '6px', verticalAlign: 'middle', background: pct >= 99 ? '#22c55e' : '#fbbf24', boxShadow: '0 0 0 2px rgba(0,0,0,.35)' })
      dot.title = pct >= 99 ? 'แยกเสียงแล้วทั้งเพลง — เปิดแล้วเล่นได้ทันที' : 'แยกเสียงไปแล้ว ' + pct + '%'
    }
  }
  try { api && api.storage.local.get('stemSavedVids').then((r) => { if (r && r.stemSavedVids) { savedMap = r.stemSavedVids; markSaved(true) } }) } catch { /* ไม่มีที่เก็บ */ }
  setInterval(() => markSaved(false), 2500)

  // ---------- 🖼 รูปคอร์ดที่ผู้ใช้แคปไว้ — โชว์ขวาของวิดีโอ · ลากหัวย้าย · −/+ ซูม · เลื่อนตามเพลง ----------
  let ciEl = null, ciUrl = '', ciFollow = true, ciTimer = 0
  const ciPos = { x: 62, y: 3, w: 36, h: 90 } // เปอร์เซ็นต์ของจอวิดีโอ
  try { api && api.storage.local.get('stemChordImgPos').then((r) => { if (r && r.stemChordImgPos) Object.assign(ciPos, r.stemChordImgPos) }) } catch { /* ไม่มีที่เก็บ */ }
  function ciPlace() { if (ciEl) Object.assign(ciEl.style, { left: ciPos.x + '%', top: ciPos.y + '%', width: ciPos.w + '%', height: ciPos.h + '%' }) }
  function showChordImg(d) {
    const host = document.querySelector('#movie_player') || document.body
    if (!d.blob) { if (ciEl) { ciEl.remove(); ciEl = null } if (ciUrl) { URL.revokeObjectURL(ciUrl); ciUrl = '' } clearInterval(ciTimer); return }
    if (!ciEl || !host.contains(ciEl)) {
      ciEl = newUi('ci')
      Object.assign(ciEl.style, { position: 'absolute', zIndex: '61', display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,.97)', borderRadius: '12px', boxShadow: '0 8px 28px rgba(0,0,0,.45)', overflow: 'hidden', font: '600 13px "Sarabun","Noto Sans Thai",system-ui,sans-serif' })
      const bar = document.createElement('div')
      Object.assign(bar.style, { display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 8px', background: '#0f172a', color: '#e2e8f0', cursor: 'move', flex: 'none', userSelect: 'none' })
      const mkb = (t, title, fn) => { const b = document.createElement('button'); b.textContent = t; b.title = title; Object.assign(b.style, { border: '0', borderRadius: '6px', padding: '2px 8px', background: '#1e293b', color: '#e2e8f0', cursor: 'pointer', font: 'inherit' }); b.addEventListener('click', (e) => { e.stopPropagation(); fn(b) }); return b }
      const ttl = document.createElement('span'); ttl.textContent = '🖼 คอร์ด'; ttl.style.flex = '1'
      const sc = document.createElement('div')
      Object.assign(sc.style, { flex: '1', overflow: 'auto', background: '#fff' })
      const img = document.createElement('img')
      Object.assign(img.style, { display: 'block', width: '100%' })
      sc.appendChild(img)
      bar.append(ttl,
        mkb('−', 'ย่อรูป', () => { ciPos.w = Math.max(18, ciPos.w - 6); ciPlace(); ciSave() }),
        mkb('+', 'ขยายรูป', () => { ciPos.w = Math.min(98, ciPos.w + 6); ciPos.x = Math.min(ciPos.x, 100 - ciPos.w); ciPlace(); ciSave() }),
        mkb('⇕ เลื่อนตาม', 'เลื่อนรูปตามเวลาเพลง (กดอีกครั้ง = เลื่อนเอง)', (b) => { ciFollow = !ciFollow; b.style.background = ciFollow ? '#0d9488' : '#1e293b' }),
        mkb('✕', 'ซ่อนรูป (เปิดใหม่ได้ในแผง → 📜 แผ่นคอร์ด → โชว์บนวิดีโอ)', () => { toPanel({ type: 'chordimg-hide' }); ciEl.remove(); ciEl = null }))
      ciEl.append(bar, sc)
      // คลิก/เลื่อนในรูปไม่ให้ไปหยุด/เล่นวิดีโอ
      for (const ev of ['click', 'dblclick', 'mousedown', 'pointerdown', 'keydown']) ciEl.addEventListener(ev, (e) => e.stopPropagation())
      sc.addEventListener('wheel', () => { ciFollow = false; const fb = bar.children[3]; if (fb) fb.style.background = '#1e293b' }, { passive: true })
      bar.addEventListener('pointerdown', (e) => {
        if (e.target.tagName === 'BUTTON') return
        const r = host.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, s0 = { x: ciPos.x, y: ciPos.y }
        const mv = (ev) => { ciPos.x = Math.max(0, Math.min(100 - ciPos.w, s0.x + ((ev.clientX - x0) / r.width) * 100)); ciPos.y = Math.max(0, Math.min(95, s0.y + ((ev.clientY - y0) / r.height) * 100)); ciPlace() }
        const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); ciSave() }
        window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up)
      })
      bar.children[3].style.background = '#0d9488'
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative'
      host.appendChild(ciEl)
      ciEl._img = img; ciEl._sc = sc
      clearInterval(ciTimer)
      // เลื่อนตามเพลง: ตำแหน่งในรูป ≈ สัดส่วนเวลาเพลง (ครึ่งจอบนเป็นบรรทัดที่กำลังร้อง)
      ciTimer = setInterval(() => {
        if (!ciEl || !ciFollow || !video || video.paused || !(video.duration > 0)) return
        const max = ciEl._sc.scrollHeight - ciEl._sc.clientHeight
        if (max > 0) ciEl._sc.scrollTo({ top: Math.max(0, (video.currentTime / video.duration) * ciEl._sc.scrollHeight - ciEl._sc.clientHeight * 0.35), behavior: 'smooth' })
      }, 1000)
    }
    if (ciUrl) URL.revokeObjectURL(ciUrl)
    ciUrl = URL.createObjectURL(d.blob)
    ciEl._img.src = ciUrl
    ciPlace()
  }
  const ciSave = () => { try { api && api.storage.local.set({ stemChordImgPos: ciPos }) } catch { /* ไม่เป็นไร */ } }
  function showLyrics(d) {
    const host = uiHost()
    uiSeen.ly = performance.now()
    if (!d.show) {
      hideUi('ly')
      hideUi('ctl')
      host.classList.remove('stem-lyr')
      hideViz()
      return
    }
    lyStyle()
    if (!lyEl || !host.contains(lyEl)) {
      lyEl = newUi('ly')
      Object.assign(lyEl.style, {
        position: 'absolute', zIndex: '59', left: '50%', top: '52%', transform: 'translate(-50%,-50%)', width: 'min(94%, 1200px)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', padding: '12px 22px 14px', borderRadius: '20px',
        background: 'rgba(8,12,22,.62)', color: '#fff', textAlign: 'center', pointerEvents: 'none',
        font: '700 20px "Sarabun","Noto Sans Thai","Leelawadee UI",system-ui,sans-serif', boxShadow: '0 8px 30px rgba(0,0,0,.45)',
        transition: 'opacity .3s', opacity: '0',
      })
      lyEl.innerHTML = '<div class="stem-ly-top" style="display:flex;align-items:center;gap:10px;justify-content:center">' +
        '<img alt="" style="flex:none"><span class="stem-ly-chord"></span><span class="stem-ly-cnext" style="color:#94a3b8;font-weight:600"></span></div>' +
        '<div class="stem-ly-line" style="line-height:1.25;text-shadow:0 2px 8px rgba(0,0,0,.6);max-width:100%"></div>' +
        '<div class="stem-ly-tr" style="color:#67e8f9;font-weight:600;font-size:.72em;line-height:1.3;max-width:100%;text-shadow:0 0 8px rgba(56,189,248,.55);display:none"></div>' +
        '<div class="stem-ly-next" style="color:#a5b4c8;font-weight:600;line-height:1.25;max-width:100%"></div>' +
        '<small class="stem-ly-note" style="color:#94a3b8;font-weight:500"></small>'
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative'
      host.appendChild(lyEl)
    }
    // ธีม/ตัวละคร/ขนาดตัวอักษร ตามที่ตั้งไว้ในแผง
    const sty = d.style || {}
    const th = Object.assign({}, themeOf(sty))
    if (sty.color) th.text = sty.color // สีตัวหนังสือที่ผู้ใช้เลือกเอง
    if (sty.hi) th.accent = sty.hi // สีไล่ตามเพลงที่เลือกเอง
    lyrOnly = !!sty.only
    vzStyle = { theme: sty.theme || 'night', icon: sty.icon || 'cat', viz: lyrOnly ? 'off' : sty.viz || 'ring', col: sty.vcol || '' }
    // รูปพื้นหลังของผู้ใช้ (มืดลงนิดให้อ่านง่าย) หรือสีตามธีม
    lyEl.style.background = sty.bg && lyrBgUrl ? 'linear-gradient(rgba(0,0,0,.45),rgba(0,0,0,.45)), url(' + lyrBgUrl + ') center/cover' : th.bg
    lyEl.style.boxShadow = th.bg === 'transparent' || lyrOnly ? 'none' : '0 8px 30px rgba(0,0,0,.45)'
    if (lyrOnly) lyEl.style.background = 'transparent' // เหลือแค่ตัวหนังสือ
    lyEl.style.color = th.text
    lyEl.style.fontFamily = sty.font ? sty.font + ', "Sarabun","Noto Sans Thai","Leelawadee UI",system-ui,sans-serif' : '"Sarabun","Noto Sans Thai","Leelawadee UI",system-ui,sans-serif'
    lyEl.style.fontWeight = sty.weight || '700'
    const ic = lyEl.querySelector('img')
    const icSrc = iconUrl(sty.icon)
    if (ic.getAttribute('src') !== icSrc) ic.setAttribute('src', icSrc)
    ic.style.display = lyrOnly || sty.icon === 'none' || (cvEl && cvEl._on) ? 'none' : '' // เอาตัวละครออกได้ · ปิดหน้าคลิป = วงคลื่นแทนตัวละคร (ไม่ซ้อนกัน)
    ic.style.objectFit = 'contain'
    host.classList.add('stem-lyr')
    lastLy = d
    placeUi()
    if (layoutEdit && lyEl.style.pointerEvents !== 'auto') setLayoutEdit(true)
    // ขนาดตัวหนังสือตามความกว้างวิดีโอ (จอเล็กก็ยังอ่านได้ · เต็มจอก็ไม่ใหญ่เกิน)
    const W = host.clientWidth || 640
    const scale = Math.max(0.6, Math.min(1.8, Number(sty.scale) || 1))
    const base = Math.max(14, Math.min(110, W * 0.052 * scale * (layout.ly.s || 1))) // ใหญ่ อ่านชัดจากระยะไกล · ปรับขนาดได้ในแผง/ลากยืดหด
    const img = lyEl.querySelector('img')
    img.style.width = Math.round(base * 1.5) + 'px'
    img.style.height = Math.round(base * (sty.icon === 'custom' ? 1.5 : 1.38)) + 'px'
    const ch = lyEl.querySelector('.stem-ly-chord')
    ch.textContent = d.chord || ''
    ch.style.cssText = d.chord ? 'font-size:' + Math.round(base * 1.05) + 'px;padding:2px 14px;border-radius:12px;background:' + th.accent + ';color:' + th.chordText + ';font-weight:800;letter-spacing:.5px' : 'display:none'
    const cn = lyEl.querySelector('.stem-ly-cnext')
    cn.textContent = d.chordNext ? '→ ' + d.chordNext + (d.chordIn ? '  ' + d.chordIn : '') : ''
    cn.style.fontSize = Math.round(base * 0.62) + 'px'
    cn.style.color = th.sub
    const line = lyEl.querySelector('.stem-ly-line')
    if (d.kara && d.kara.rows && d.kara.rows.length) { karaDraw(line, d, base, th); line.style.display = '' }
    else if (line.dataset.kara) { delete line.dataset.kara; delete line.dataset.kline; line._kt = null; line.textContent = '' }
    if (d.kara && d.kara.rows && d.kara.rows.length) { /* วาดแล้วด้านบน */ } else if (line.textContent !== (d.line || '')) {
      line.textContent = d.line || ''
      line.classList.remove('in'); void line.offsetWidth; line.classList.add('in')
    }
    line.style.fontSize = Math.round(base) + 'px'
    line.style.color = th.text
    line.style.textShadow = th.shadow
    line.style.display = d.line || (d.kara && d.kara.rows && d.kara.rows.length) ? '' : 'none'
    { const trEl = lyEl.querySelector('.stem-ly-tr'); if (trEl) { const v = d.tr ? '🌐 ' + d.tr : ''; if (trEl.textContent !== v) trEl.textContent = v; trEl.style.display = v ? '' : 'none' } } // 🌐 ซับแปล
    const nx = lyEl.querySelector('.stem-ly-next')
    nx.textContent = d.next || ''
    nx.style.fontSize = Math.round(base * 0.66) + 'px'
    nx.style.color = th.sub
    nx.style.textShadow = th.shadow === 'none' ? 'none' : '0 1px 4px rgba(0,0,0,.6)'
    nx.style.display = d.next ? '' : 'none'
    const note = lyEl.querySelector('.stem-ly-note')
    note.textContent = d.note || ''
    note.style.fontSize = Math.round(Math.max(12, base * 0.42)) + 'px'
    note.style.display = d.note ? '' : 'none'
    setTimeout(() => { if (lyEl) lyEl.style.opacity = '1' }, 20)
    showCtl(host)
    showViz(host, d.quote || '')
  }

  // ---------- วงกลมคลื่นเพลงน่ารัก (มุมบนซ้าย) เต้นตามจังหวะ + คำคมข้างๆ ----------
  let vzEl = null, vzCv = null, vzCat = null, vzQ = null, vzRaf = 0
  const vz = { bands: new Float32Array(24), target: new Float32Array(24), bass: 0, avg: 0.2, pulse: 0, on: false }
  // ---------- 🎸 วงดนตรีคนก้านเส้นแสงนีออน (ไม่มีหน้า) ----------
  const BAND_LIGHTS = { party: ['#f472b6', '#facc15', '#38bdf8', '#a78bfa'], warm: ['#fb923c', '#f472b6', '#facc15', '#f87171'], cool: ['#38bdf8', '#818cf8', '#22d3ee', '#c084fc'], neon: ['#4ade80', '#22d3ee', '#a3e635', '#2dd4bf'] }
  const bandS = { stage: null, card: null, wave: null, ttFrame: null, tt: null, now: null, cv: null, g: null, lv: [0, 0, 0, 0, 0, 0], sm: [0, 0, 0, 0, 0, 0], st: null, at: 0, raf: 0, last: 0, ph: [0, 0, 0, 0], hit: 0, hand: 0, prevDrum: 0 }
  function bandData(d) {
    if (d.off) { bandS.at = 0; stageShow(); return }
    bandS.solo = d.solo != null ? d.solo : -1
    bandS.lv = d.lv || bandS.lv; bandS.st = d.st || bandS.st; bandS.now = d.now || bandS.now; bandS.at = performance.now()
    stageEnsure()
    const sc = Math.max(0.6, Math.min(1.6, (bandS.st && bandS.st.scale) || 1)), w = Math.round(320 * sc * 0.75), p = (bandS.st && bandS.st.pos) || 'bl'
    Object.assign(bandS.cv.style, { width: w + 'px', height: Math.round(w * 130 / 320) + 'px' })
    bandS.card.style.width = Math.max(220, w) + 'px'
    if (!bandS.tt) Object.assign(bandS.stage.style, { left: p === 'bl' ? '14px' : p === 'bc' ? 'calc(50% - ' + Math.max(220, w) / 2 + 'px)' : '', right: p === 'br' || p === 'tr' ? '14px' : '', bottom: p === 'tr' ? '' : '62px', top: p === 'tr' ? '14px' : '' })
    stageShow()
  }
  /** สร้างเวที (วง + การ์ด) ในจอวิดีโอ ครั้งเดียว */
  function stageEnsure() {
    const host = uiHost()
    if (bandS.stage && host.contains(bandS.stage)) return
    if (!document.getElementById('stem-card-style')) {
      const css = document.createElement('style'); css.id = 'stem-card-style'
      css.textContent = '#stem-stage{position:absolute;z-index:58;pointer-events:none;display:flex;flex-direction:column;align-items:center;gap:4px}' +
        '.stem-card{box-sizing:border-box;display:flex;align-items:center;gap:8px;padding:6px 10px 6px 6px;border-radius:14px;background:linear-gradient(135deg,rgba(18,14,40,.78),rgba(8,10,24,.82));border:1px solid rgba(196,181,253,.85);box-shadow:0 0 12px rgba(168,85,247,.75),0 0 22px rgba(56,189,248,.35),inset 0 0 10px rgba(56,189,248,.25);font-family:"Sarabun","Noto Sans Thai","Leelawadee UI",system-ui,sans-serif}' +
        '.stem-card .art{flex:none;width:34px;height:48px;pointer-events:auto;cursor:pointer;border-radius:8px;overflow:hidden;background:radial-gradient(circle,#312e81,#0b0b18);box-shadow:0 0 8px rgba(139,92,246,.8);position:relative}' +
        '.stem-card .art iframe{position:absolute;inset:0;width:100%;height:100%;border:0}' +
        '#stem-stage.tt .stem-card .art{width:72px;height:128px}' + '#stem-stage.tt.yt .stem-card .art{width:160px;height:90px}' +
        '.stem-card .art .disc{position:absolute;inset:6px 3px;border-radius:50%;border:2px solid rgba(165,243,252,.8);animation:stemspin 2.4s linear infinite}' +
        '@keyframes stemspin{to{transform:rotate(360deg)}}' +
        '.stem-card .mid{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}' +
        '.stem-card .ttl{color:#fff;font-size:12px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 0 6px #c084fc,0 0 12px #38bdf8;letter-spacing:.3px}' +
        '.stem-card canvas{width:100%;height:16px;display:block}' +
        '.stem-card .tm{display:flex;justify-content:space-between;gap:6px;color:#a5b4fc;font-size:9.5px;font-weight:700;text-shadow:0 0 5px #6366f1}' +
        '.stem-card .tm .nx{flex:1;min-width:0;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#f0abfc}'
      document.head.appendChild(css)
    }
    bandS.stage = document.createElement('div'); bandS.stage.id = 'stem-stage'
    bandS.cv = document.createElement('canvas'); bandS.cv.width = 320; bandS.cv.height = 130; bandS.cv.style.borderRadius = '14px'
    bandS.g = bandS.cv.getContext('2d')
    bandS.card = document.createElement('div'); bandS.card.className = 'stem-card'
    bandS.card.innerHTML = '<div class="art"><i class="disc"></i></div><div class="mid"><div class="ttl"></div><canvas width="240" height="32"></canvas><div class="tm"><span class="a">0:00</span><span class="nx"></span><span class="b">0:00</span></div></div>'
    bandS.wave = bandS.card.querySelector('canvas')
    bandS.stage.append(bandS.cv, bandS.card)
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative'
    host.appendChild(bandS.stage)
  }
  /** โชว์/ซ่อนเวที: วงโชว์เมื่อมีข้อมูลเสียง · การ์ดโชว์เมื่อวงโชว์ หรือกำลังเล่นเพลงคั่น TikTok */
  /** วางเวที: เพลงคั่น = กลางจอ ขยาย 1.6 เท่า + ซ่อนแมว/ป้ายกลางจอ · ปกติ = มุมตามตั้งค่า */
  function stagePlace() {
    if (!bandS.stage) return
    const tt = !!bandS.tt
    bandS.stage.classList.toggle('tt', tt)
    bandS.stage.classList.toggle('yt', false) // วิดีโอ YouTube แนวนอน
    if (tt) Object.assign(bandS.stage.style, { left: (bandS.tt.cx || 50) + '%', top: '50%', right: '', bottom: '', transform: 'translate(-50%,-50%)' })
    else if (bandS.stage.style.transform) { bandS.stage.style.transform = ''; bandS.stage.style.top = ''; bandS.stage.dataset.placed = '' }
    for (const el of [lyEl, ovEl]) if (el) el.style.visibility = tt ? 'hidden' : ''
  }
  function stageShow() {
    if (!bandS.stage) return
    stagePlace()
    const live = !!bandS.at && performance.now() - bandS.at < 1500
    bandS.cv.style.display = live || bandS.tt ? '' : 'none'
    bandS.card.style.display = bandS.tt || (live && !(bandS.st && bandS.st.card === false)) ? '' : 'none'
    bandS.stage.style.display = live || bandS.tt ? '' : 'none'
    if ((live || bandS.tt) && !bandS.raf) bandS.raf = requestAnimationFrame(bandDraw)
  }
  /** เพลงคั่น TikTok: d = { id, title, author } · null = เลิก */
  function ttKick() { const f = bandS.ttFrame; if (f && f.contentWindow) for (const type of ['unMute', 'play']) { try { f.contentWindow.postMessage({ type, value: null, 'x-tiktok-player': true }, '*') } catch { /* ยังโหลดไม่เสร็จ */ } } }
  /** ▶ ตัวเล่น YouTube ในการ์ด: สั่งผ่าน IFrame API (postMessage) */
  function ytCmd(func, args) { const f = bandS.ttFrame; if (f && f.contentWindow) { try { f.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args: args || [] }), bandS.ytHost || 'https://www.youtube.com') } catch { /* ยังโหลดไม่เสร็จ */ } } }
  function ytKick() { ytCmd('unMute'); ytCmd('setVolume', [100]); ytCmd('playVideo') }
  function ytMsg(m) {
    const tt = bandS.tt
    tt.msgs = (tt.msgs || 0) + 1
    if (m.event === 'onReady') { tt.lastType = 'onReady'; ytKick(); return { stemTT: 'diag', msgs: tt.msgs, lastType: tt.lastType } }
    // ล้มรอบแรก → ลองตัวเล่น youtube-nocookie.com ของ YouTube อีกครั้งก่อนบอกแผง (ไม่มีคำว่า Error = แผงยังไม่ข้าม)
    if (m.event === 'onError' && !bandS.ytRetried && bandS.ytLoad) { bandS.ytRetried = true; tt.lastType = 'ลองใหม่ nocookie (รหัส ' + m.info + ')'; bandS.ytLoad('https://www.youtube-nocookie.com'); return { stemTT: 'diag', msgs: tt.msgs, lastType: tt.lastType } }
    if (m.event === 'onError') { tt.lastType = 'onError:' + m.info + (m.info === 101 || m.info === 150 ? ' (ค่ายไม่ให้เล่นนอก YouTube)' : ''); return { stemTT: 'diag', msgs: tt.msgs, lastType: tt.lastType } }
    if (m.event === 'onStateChange') { tt.lastType = 'state:' + m.info; return { stemTT: 'state', v: m.info } }
    if ((m.event === 'infoDelivery' || m.event === 'initialDelivery') && m.info) {
      const i = m.info
      if ('muted' in i) { tt.muted = !!i.muted; if (!i.muted) tt.unmutedOk = true; else ytKick() }
      if ('volume' in i && i.volume === 0) ytCmd('setVolume', [100])
      if ('playerState' in i) { tt.state = i.playerState; if (i.playerState === 1 && tt.muted == null) tt.muted = false } // เล่นอยู่ + ไม่เคยบอกว่าปิดเสียง = มีเสียง (สั่งเปิดเสียงไปแล้ว)
      if ('duration' in i) tt.d = Number(i.duration) || tt.d
      if ('currentTime' in i) { tt.lastType = 'เล่น'; return { stemTT: 'time', t: Number(i.currentTime) || 0, d: tt.d || 0 } }
    }
    return { stemTT: 'diag', msgs: tt.msgs, lastType: tt.lastType }
  }
  function ttCard(d) {
    if (!d || !d.id || !api) {
      bandS.tt = null; window.__stemTT = null
      if (bandS.ttFrame) { bandS.ttFrame.src = 'about:blank'; bandS.ttFrame.remove(); bandS.ttFrame = null }
      if (bandS.card) { const art = bandS.card.querySelector('.art'); if (art && !art.querySelector('.disc')) art.innerHTML = '<i class="disc"></i>' }
      stageShow(); return
    }
    stageEnsure()
    const keep = bandS.tt && bandS.tt.id === d.id ? bandS.tt : null
    let cx = d.cx || 50
    if (d.cwLeft != null) { const r = uiHost().getBoundingClientRect(), pl = window.screenX + r.left, pr = window.screenX + r.right, vr = Math.min(pr, d.cwLeft); if (vr - pl > 220 && vr < pr) cx = Math.max(24, ((pl + vr) / 2 - pl) / r.width * 100) } // กลางส่วนที่หน้าต่างคอร์ดไม่บัง
    // คลิปเดิม = แค่อัปเดตชื่อ → เก็บสถานะเสียง/เวลา/ข่าวไว้ (เดิมลืม muted → แผงคิดว่าเงียบ → เปิดเพลงในตัวทับ)
    bandS.tt = Object.assign({ t: 0, d: 0, at: 0, shownAt: performance.now() }, keep || {}, { cx, id: d.id, title: d.title || 'เพลงคั่น', author: d.author || '', next: d.next || '' })
    if (keep && bandS.ttFrame) { stageShow(); return } // แค่อัปเดตชื่อ ไม่ต้องโหลดคลิปใหม่
    bandS.card.style.width = bandS.card.style.width || '240px'
    window.__stemTT = null // คลิปใหม่ = ยังไม่รู้ว่ามีเสียง
    const art = bandS.card.querySelector('.art')
    art.innerHTML = ''
    clearInterval(bandS.ytIv)
    if (d.id) { art.innerHTML = '<i class="disc"></i>'; if (bandS.ttFrame) { bandS.ttFrame.src = 'about:blank'; bandS.ttFrame.remove() } bandS.ttFrame = null; stageShow(); return } // YouTube/TikTok เล่นในหน้าต่างเล็ก (แผงคุม) → ปกเป็นแผ่นเสียงหมุน
    const f = document.createElement('iframe'); f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'
    if (/^yt:/.test(d.id)) {
      // ▶ ตัวเล่นทางการของ YouTube (ฝังในหน้า YouTube เอง) · วนเพลง · ไม่มีปุ่ม
      const v = d.id.slice(3).replace(/[^\w-]/g, '')
      f.referrerPolicy = 'strict-origin-when-cross-origin' // YouTube ต้องรู้ว่าฝังจากเว็บไหน (ไม่ส่ง = รหัส 153)
      bandS.ytRetried = false
      bandS.ytLoad = (host) => { bandS.ytHost = host; f.src = host + '/embed/' + v + '?autoplay=1&enablejsapi=1&controls=0&loop=1&playlist=' + v + '&rel=0&iv_load_policy=3&playsinline=1&disablekb=1&origin=' + encodeURIComponent(location.origin) }
      bandS.ytLoad('https://www.youtube.com')
      f.addEventListener('load', () => { try { f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), bandS.ytHost) } catch { /* ไม่เป็นไร */ } ytKick() })
      const t0 = performance.now()
      bandS.ytIv = setInterval(() => { // สั่งเปิดเสียง + เล่น จนกว่าจะเล่นมีเสียง (ไม่เกิน 60 วิ)
        const tt = bandS.tt
        if (!tt || bandS.ttFrame !== f || (tt.state === 1 && tt.muted === false) || performance.now() - t0 > 60000) { clearInterval(bandS.ytIv); return }
        try { f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), bandS.ytHost) } catch { /* ไม่เป็นไร */ }
        ytKick()
      }, 1500)
    } else f.src = STEM_BASE + 'interlude/tt.html' + '?id=' + encodeURIComponent(d.id) // TikTok: ฝังผ่านหน้าคั่น (แบบที่ใช้ได้จริง 20 พ.ย. 10:56)
    art.appendChild(f); bandS.ttFrame = f
    stageShow()
  }
  const fmtT = (x) => { x = Math.max(0, Math.floor(x || 0)); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0') }
  /** การ์ด: ชื่อเรืองแสง + คลื่นเสียงขาวเรืองฟ้า + เวลาซ้าย/ขวา */
  function cardDraw(now, energy) {
    const c = bandS.card; if (!c || c.style.display === 'none') return
    const tt = bandS.tt, nw = bandS.now
    const title = tt ? '🎵 ' + tt.title + (tt.author ? ' · ' + tt.author : '') : nw ? '🎶 ' + nw.title : ''
    const ttl = c.querySelector('.ttl'); if (ttl.textContent !== title) ttl.textContent = title
    let t = 0, d = 0
    if (tt) { t = tt.at ? tt.t + (now - tt.at) / 1000 : (now - tt.shownAt) / 1000; d = tt.d } else if (nw) { t = (video ? video.currentTime : nw.t) || 0; d = nw.d || 0 }
    { const nx = c.querySelector('.nx'), v = tt && tt.next ? 'ถัดไป ' + tt.next : ''; if (nx.textContent !== v) nx.textContent = v }
    c.querySelector('.a').textContent = fmtT(t); c.querySelector('.b').textContent = d ? '-' + fmtT(Math.max(0, d - t)) : ''
    const g = bandS.wave.getContext('2d'), W = 240, H = 32, mid = H / 2
    g.clearRect(0, 0, W, H)
    const e = tt ? 0.45 + 0.35 * Math.abs(Math.sin(now / 430)) : Math.min(1, energy) // คลื่นของคลิป TikTok วัดเสียงข้ามเว็บไม่ได้ = จังหวะเลียนแบบ
    const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, 'rgba(255,255,255,.15)'); gr.addColorStop(0.5, '#ffffff'); gr.addColorStop(0.8, '#67e8f9'); gr.addColorStop(1, 'rgba(56,189,248,.2)')
    g.strokeStyle = gr; g.lineWidth = 1.6; g.shadowColor = '#38bdf8'; g.shadowBlur = 6; g.beginPath()
    for (let x = 0; x <= W; x += 3) {
      const env = Math.sin((x / W) * Math.PI) // กลางสูง ขอบเรียบ
      const y = mid + Math.sin(x * 0.21 + now / 120) * Math.sin(x * 0.053 - now / 340) * env * (2 + e * (mid - 3))
      if (x) g.lineTo(x, y); else g.moveTo(x, y)
    }
    g.stroke(); g.shadowBlur = 0
  }
  function bandDraw(now) {
    bandS.raf = 0
    const live = !!bandS.at && now - bandS.at < 1500
    if ((!live && !bandS.tt) || document.hidden) { stageShow(); return } // ไม่มีอะไรให้วาด/ซ่อนแท็บ = หยุด
    bandS.raf = requestAnimationFrame(bandDraw)
    if (now - bandS.last < 33) return // ไม่เกิน 30 ภาพ/วิ
    // ช่วงเพลงคั่น TikTok: วัดเสียงข้ามเว็บไม่ได้ → วงเต้นตามจังหวะสมมติ ~120 BPM (เจ้าของ: เอาตัวก้านไว้ด้านบนการ์ดด้วย)
    if (!live) { const b = (now / 500) % 1; bandS.lv = [b < 0.12 ? 0.85 : 0.18, 0.45 + 0.3 * Math.sin(now / 250), 0.3, 0.45 + 0.35 * Math.sin(now / 640), 0.4 + 0.35 * Math.sin(now / 190), 0.08] }
    if (bandS.cv.style.display === 'none') stageShow()
    const dt = Math.min(0.1, (now - (bandS.last || now)) / 1000); bandS.last = now
    const L = bandS.lv, M = bandS.sm
    for (let i = 0; i < 6; i++) M[i] += (L[i] - M[i]) * (L[i] > M[i] ? 0.6 : 0.15) // ขึ้นไว ลงนุ่ม
    const drum = M[0], bass = M[1], voc = M[3], gtr = Math.max(M[4], M[2] * 0.85), keys = M[5]
    if (L[0] > 0.25 && L[0] > bandS.prevDrum * 1.25 && now - bandS.hit > 120) { bandS.hit = now; bandS.hand ^= 1 } // กลองกระแทก → สลับมือตี
    bandS.prevDrum = L[0]
    const ph = bandS.ph
    ph[0] += dt * (2 + voc * 6); ph[1] += dt * (3 + gtr * 10); ph[2] += dt * (2 + bass * 6); ph[3] += dt * (2 + drum * 8)
    const g = bandS.g, W = 320, H = 130, floor = 118
    g.clearRect(0, 0, W, H)
    // พื้นเวทีเรืองแสงจางๆ
    const st = bandS.st || {}, cols = st.light === 'custom' ? [st.color, st.color, st.color, st.color] : BAND_LIGHTS[st.light] || BAND_LIGHTS.party
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, 'rgba(8,10,24,0)'); bg.addColorStop(1, 'rgba(8,10,24,.55)')
    g.fillStyle = bg; g.fillRect(0, 0, W, H)
    // ไฟเวที: กรวยแสง 4 ดวง สว่างตามเสียงของแต่ละตัว + กระพริบตามกลอง
    const flash = Math.max(0, 1 - (now - bandS.hit) / 220)
    const xs = [58, 132, 206, 272], en = [voc, gtr, bass, drum]
    g.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 4; i++) {
      const a = 0.08 + en[i] * 0.32 + flash * 0.12, sw = 10 * Math.sin(now / 900 + i * 1.7)
      const gr = g.createLinearGradient(0, 0, 0, floor); gr.addColorStop(0, hexA(cols[i], a)); gr.addColorStop(1, hexA(cols[i], 0))
      g.fillStyle = gr; g.beginPath(); g.moveTo(xs[i] - 4 + sw, 0); g.lineTo(xs[i] + 4 + sw, 0); g.lineTo(xs[i] + 34, floor); g.lineTo(xs[i] - 34, floor); g.closePath(); g.fill()
      g.fillStyle = hexA(cols[i], 0.25 + en[i] * 0.5); g.beginPath(); g.ellipse(xs[i], floor + 3, 26, 4, 0, 0, Math.PI * 2); g.fill() // วงแสงที่พื้น
    }
    g.globalCompositeOperation = 'source-over'
    // ตัวก้านเส้นแสง (หัวเป็นวงแสง ไม่มีหน้า)
    const ink = st.light === 'custom' ? st.color : '#ffffff'
    g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = ink; g.shadowBlur = 9
    const P = (x, y) => [x, y]
    const line = (pts, c) => { g.shadowColor = c; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.stroke() }
    const head = (x, y, c) => { g.shadowColor = c; g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.stroke() }
    const limb = (x, y, len, ang) => [x + Math.sin(ang) * len, y + Math.cos(ang) * len]
    // 1) นักร้อง: ขาตั้งไมค์ · มือหนึ่งถือไมค์ · อีกมือยกตามเสียงร้อง · โยกตัว
    { const c = cols[0], x = 58, bob = Math.sin(ph[0] * 2) * 2 * (0.3 + voc), hip = floor - 26 + bob, neck = hip - 26
      line([P(x + 16, floor), P(x + 16, neck - 4)], c); g.shadowColor = c; g.beginPath(); g.arc(x + 16, neck - 7, 3, 0, Math.PI * 2); g.stroke()
      head(x, neck - 10, c); line([P(x, neck), P(x, hip)], c)
      line([P(x, hip), limb(x, hip, 26, 0.35)], c); line([P(x, hip), limb(x, hip, 26, -0.35)], c)
      line([P(x, neck + 4), P(x + 10, neck + 2), P(x + 15, neck - 6)], c)
      const up = 0.6 + voc * 2.2 + Math.sin(ph[0]) * 0.3; line([P(x, neck + 4), limb(x, neck + 4, 22, -Math.PI + up)], c) }
    // 2) มือกีตาร์: กีตาร์เฉียง · มือดีดขึ้นลงตามเสียงกีตาร์ · พยักหัว
    { const c = cols[1], x = 132, nod = Math.sin(ph[1]) * 3 * (0.2 + gtr), hip = floor - 26, neck = hip - 26
      head(x + nod * 0.4, neck - 10 + Math.abs(nod) * 0.5, c); line([P(x, neck), P(x, hip)], c)
      line([P(x, hip), limb(x, hip, 26, 0.3 + Math.sin(ph[1]) * 0.06 * gtr)], c); line([P(x, hip), limb(x, hip, 26, -0.3)], c)
      line([P(x - 14, hip + 6), P(x + 22, neck + 8)], c); g.beginPath(); g.ellipse(x - 6, hip + 2, 9, 6, -0.5, 0, Math.PI * 2); g.stroke() // ตัวกีตาร์
      line([P(x, neck + 4), P(x + 12, neck + 8), P(x + 20, neck + 8)], c) // มือจับคอ
      const st2 = Math.sin(ph[1] * 2) * 0.7 * (0.2 + gtr); line([P(x, neck + 4), limb(x, neck + 4, 18, 0.9 + st2)], c) } // มือดีด
    // 3) มือเบส: คอเบสยาว · โยกช้าตามเสียงเบส
    { const c = cols[2], x = 206, sway = Math.sin(ph[2]) * 3 * (0.2 + bass), hip = floor - 26, neck = hip - 26
      head(x + sway, neck - 10, c); line([P(x, neck), P(x, hip)], c)
      line([P(x, hip), limb(x, hip, 26, 0.35)], c); line([P(x, hip), limb(x, hip, 26, -0.25)], c)
      line([P(x + 14, hip + 6), P(x - 26, neck + 4)], c); g.beginPath(); g.ellipse(x + 7, hip + 2, 9, 6, 0.5, 0, Math.PI * 2); g.stroke()
      line([P(x, neck + 4), P(x - 12, neck + 8), P(x - 20, neck + 6)], c)
      line([P(x, neck + 4), limb(x, neck + 4, 17, -0.8 - Math.sin(ph[2] * 2) * 0.5 * (0.2 + bass))], c) }
    // 4) มือกลอง: นั่งหลังชุดกลอง · ไม้กลองสลับมือตามเสียงกระแทก · ฉาบกระพริบ
    { const c = cols[3], x = 272, hip = floor - 20, neck = hip - 24, hitL = bandS.hand ? flash : 0, hitR = bandS.hand ? 0 : flash
      head(x, neck - 10 + flash * 1.5, c); line([P(x, neck), P(x, hip)], c)
      line([P(x, hip), P(x - 10, hip + 2), P(x - 12, floor)], c); line([P(x, hip), P(x + 10, hip + 2), P(x + 12, floor)], c)
      line([P(x, neck + 4), limb(x, neck + 4, 15, -1.0 + hitL * 0.9), limb(limb(x, neck + 4, 15, -1.0 + hitL * 0.9)[0], limb(x, neck + 4, 15, -1.0 + hitL * 0.9)[1], 14, -1.9 + hitL * 1.1)], c)
      line([P(x, neck + 4), limb(x, neck + 4, 15, 1.0 - hitR * 0.9), limb(limb(x, neck + 4, 15, 1.0 - hitR * 0.9)[0], limb(x, neck + 4, 15, 1.0 - hitR * 0.9)[1], 14, 1.9 - hitR * 1.1)], c)
      g.shadowColor = c; g.beginPath(); g.ellipse(x, floor - 8, 15, 9, 0, 0, Math.PI * 2); g.stroke() // กลองใหญ่
      g.beginPath(); g.ellipse(x - 22, hip + 2, 9, 3, 0, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.ellipse(x + 22, hip + 2, 9, 3, 0, 0, Math.PI * 2); g.stroke() // กลองแสนร์/ทอม
      g.strokeStyle = flash > 0.3 ? cols[0] : ink; line([P(x + 26, neck - 2 - flash * 2), P(x + 42, neck - 5 + flash * 2)], c); line([P(x + 34, neck - 3), P(x + 34, floor)], c); g.strokeStyle = ink } // ฉาบ
    if (keys > 0.15) { const c = cols[2]; g.shadowColor = c; g.strokeRect(150, floor - 12, 36, 6) } // เปียโนดังพอ = โผล่คีย์บอร์ดเล็กๆ
    // ป้ายชื่อใต้แต่ละตัว · ตัวที่โซโล่ (ไฮไลต์อัตโนมัติ) = ป้ายสว่าง + ★
    if (!(st && st.labels === false)) {
      const names = [['ร้อง', 58, 3], ['กีตาร์', 132, 4], ['เบส', 206, 1], ['กลอง', 272, 0]]
      if (keys > 0.15) names.push(['คีย์บอร์ด', 168, 5])
      g.font = '700 10px "Sarabun","Noto Sans Thai","Leelawadee UI",sans-serif'; g.textAlign = 'center'
      names.forEach(([n, x, tr], k) => {
        const hot = bandS.solo === tr, c = cols[[0, 1, 2, 3, 2][k]]
        g.shadowColor = c; g.shadowBlur = hot ? 12 : 5; g.fillStyle = hot ? '#ffffff' : hexA(c, 0.9)
        g.fillText((hot ? '★ ' : '') + n, x, floor + 11 > 129 ? 128 : floor + 11)
      })
    }
    g.shadowBlur = 0
    cardDraw(now, (drum + bass + voc + gtr) / 2.2)
  }
  function hexA(hex, a) { const h = String(hex || '#ffffff').replace('#', ''); const n = parseInt(h.length === 3 ? h.replace(/./g, '  function vizData(d) {  function vizData(d) {') : h, 16) || 0xffffff; return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')' }
  function vizData(d) {
    if (!d.b) return
    for (let i = 0; i < vz.target.length; i++) vz.target[i] = (d.b[i] || 0) / 100
    const bass = (d.bass || 0) / 100
    vz.avg = vz.avg * 0.92 + bass * 0.08
    if (bass > vz.avg * 1.18 && bass > 0.25) vz.pulse = Math.min(1, vz.pulse + (bass - vz.avg) * 2.2) // จังหวะกลอง/เบส → เด้ง
    vz.bass = bass
  }
  function showViz(host, quote) {
    if (!vzEl || !host.contains(vzEl)) {
      vzEl = newUi('vz')
      Object.assign(vzEl.style, { position: 'absolute', zIndex: '59', left: '2.5%', top: '5%', display: 'flex', alignItems: 'center', gap: '10px', pointerEvents: 'none', transition: 'opacity .3s', opacity: '0' })
      const ring = document.createElement('div')
      Object.assign(ring.style, { position: 'relative', flex: 'none' })
      vzCv = document.createElement('canvas')
      vzCat = document.createElement('img')
      vzCat.src = api ? api.runtime.getURL('icons/cat.svg') : STEM_BASE + 'icons/cat.svg'
      Object.assign(vzCat.style, { position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)' })
      ring.append(vzCv, vzCat)
      vzQ = document.createElement('div')
      Object.assign(vzQ.style, {
        maxWidth: '34vw', padding: '8px 14px', borderRadius: '16px 16px 16px 4px', background: 'rgba(255,255,255,.92)', color: '#3b2a20',
        font: '700 15px "Sarabun","Noto Sans Thai","Leelawadee UI",system-ui,sans-serif', boxShadow: '0 6px 20px rgba(0,0,0,.3)', transition: 'opacity .4s',
      })
      vzEl.append(ring, vzQ)
      host.appendChild(vzEl)
    }
    if (vzStyle.viz === 'off' && !coverSet.on && !lyrOnly) { hideViz(); return }
    const th = themeOf(vzStyle)
    const vSrc = iconUrl(vzStyle.icon)
    if (vzCat.getAttribute('src') !== vSrc) vzCat.setAttribute('src', vSrc)
    vzCat.style.display = VZ_SQUARE[vzStyle.viz] && vzStyle.icon !== 'none' ? '' : 'none'
    vzCat.style.objectFit = 'contain'
    vzQ.style.background = th.qBg
    vzQ.style.color = th.qText
    const W = host.clientWidth || 640
    const size = Math.round(Math.max(54, Math.min(260, W * 0.13 * (layout.vz.s || 1))))
    placeUi()
    if (vzCv.width !== size * 2) { vzCv.width = vzCv.height = size * 2; vzCv.style.width = vzCv.style.height = size + 'px' }
    vzCat.style.width = Math.round(size * 0.5) + 'px'
    vzCat.style.height = Math.round(size * 0.46) + 'px'
    vzQ.style.fontSize = Math.round(Math.max(13, Math.min(24, W * 0.017))) + 'px'
    if (vzQ.textContent !== quote) {
      vzQ.style.opacity = '0'
      setTimeout(() => { vzQ.textContent = quote; vzQ.style.display = quote ? '' : 'none'; vzQ.style.opacity = '1' }, quote && vzQ.textContent ? 350 : 0)
    }
    vzEl.style.opacity = vzStyle.viz === 'off' ? '0' : '1'
    showCover(host)
    showCtl(host)
    if (!vz.on) { vz.on = true; vzRaf = requestAnimationFrame(vizDraw) }
  }
  // ---------- แถบปุ่มบนวิดีโอ (เปิด/ปิดหน้าธีม · เรียกการ์ดกลับ) ----------
  let ctlEl = null
  let lyrOnly = false // 📝 เหลือแค่เนื้อเพลง
  function showCtl(host) {
    if (!ctlEl || !host.contains(ctlEl)) {
      ctlEl = newUi('ctl')
      Object.assign(ctlEl.style, { position: 'absolute', zIndex: '62', left: '50%', top: '10px', transform: 'translateX(-50%)', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '6px', maxWidth: '92%', pointerEvents: 'auto', opacity: '.55', transition: 'opacity .2s' }) // กลางขอบบน: ไม่ทับเนื้อร้องล่างจอ
      ctlEl.addEventListener('mouseenter', () => { ctlEl.style.opacity = '1' })
      ctlEl.addEventListener('mouseleave', () => { ctlEl.style.opacity = '.55' })
      const mk = (txt, title, fn) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.title = title
        Object.assign(b.style, { padding: '5px 10px', borderRadius: '999px', border: '1px solid rgba(255,255,255,.3)', background: 'rgba(8,12,22,.75)', color: '#e8eef9', font: '600 12px "Sarabun","Noto Sans Thai",system-ui,sans-serif', cursor: 'pointer' })
        b.addEventListener('click', (e) => { e.stopPropagation(); fn() })
        ctlEl.appendChild(b); return b
      }
      ctlEl._cv = mk('', 'เปิด/ปิดหน้าธีม (รูป + คลื่นเพลงใหญ่แทนวิดีโอ)', () => { toPanel({ type: 'coverToggle' }) })
      ctlEl._only = mk('', 'เอาแสง/วงคลื่น/หน้าธีมออก เหลือแค่เนื้อเพลง', () => { toPanel({ type: 'lyrOnlyToggle' }) })
      ctlEl._s1 = mk('⏪ เนื้อช้าไป', 'เนื้อร้องขึ้นช้ากว่าเสียง → เลื่อนให้เร็วขึ้น 0.2 วิ (ทั้งเพลง)', () => toPanel({ type: 'syncNudge', d: -0.2 }))
      ctlEl._s2 = mk('เนื้อเร็วไป ⏩', 'เนื้อร้องขึ้นก่อนเสียงมากไป → เลื่อนให้ช้าลง 0.2 วิ (ทั้งเพลง)', () => toPanel({ type: 'syncNudge', d: 0.2 }))
      ctlEl._s3 = mk('📍 ตรงนี้', 'กดตอนได้ยินคำแรกของบรรทัด → บรรทัดนั้นเริ่มตรงนี้ บรรทัดถัดไปเลื่อนตาม', () => toPanel({ type: 'syncHere' }))
      ctlEl._s4 = mk('↺', 'ล้างการแก้เวลา กลับเป็นอัตโนมัติ', () => toPanel({ type: 'syncReset' }))
      ctlEl._ov = mk('🐱 การ์ด', 'เรียกการ์ดสถานะที่กดปิดไปกลับมา', () => { ovClosedFor = ''; ctlEl._ov.style.display = 'none' })
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative'
      host.appendChild(ctlEl)
    }
    ctlEl._cv.textContent = coverSet.on ? '🖼 ปิดหน้าธีม' : '🖼 เปิดหน้าธีม'
    ctlEl._cv.style.display = lyrOnly ? 'none' : ''
    ctlEl._only.textContent = lyrOnly ? '✨ เปิดแสงธีม' : '📝 เหลือแค่เนื้อเพลง'
    ctlEl._ov.style.display = ovClosedFor ? '' : 'none'
    ctlEl.style.opacity = ctlEl.matches(':hover') ? '1' : '.55'
  }
  function hideViz() {
    hideUi('vz')
    if (cvEl) { cvEl._on = false; cvEl.style.opacity = '0' }
    vz.on = false
    cancelAnimationFrame(vzRaf)
  }
  // ---------- 🌈 คลื่นเพลงหลายแบบ (ขับด้วยเสียงที่ AI แยกแล้ว — วัดจากเสียงที่ระบบเล่นจริง) ----------
  // ring วงกลม+ตัวละคร · bars แท่ง · wave คลื่นเส้น · neon วงนีออน · mirror แท่งสะท้อนกลาง · dots ไฟ LED · spectrum ภูเขาเสียง · burst ดาวกระจาย
  let vzLast = 0
  const VZ_SQUARE = { ring: 1, neon: 1, burst: 1 }
  /** ค่าคลื่นที่ตำแหน่ง t (0..1) ระหว่าง 24 ย่าน (เกลี่ยให้เนียน) */
  function vzAt(t) {
    const n = vz.bands.length, x = Math.max(0, Math.min(n - 1, t * (n - 1))), i = Math.floor(x), f = x - i
    const a = vz.bands[i], b = vz.bands[Math.min(n - 1, i + 1)]
    return Math.min(1, (a + (b - a) * f) * 1.2)
  }
  /** สีของแท่งที่ตำแหน่ง t: รุ้งตามธีม หรือสีที่ผู้ใช้เลือก (ไล่สว่างตามความดัง) */
  function vzCol(th, t, v, alpha = 1) {
    const c = vzStyle.col
    if (c && /^#[0-9a-f]{6}$/i.test(c)) {
      const r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), b = parseInt(c.slice(5, 7), 16), k = 0.75 + v * 0.35
      return 'rgba(' + Math.min(255, Math.round(r * k)) + ',' + Math.min(255, Math.round(g * k)) + ',' + Math.min(255, Math.round(b * k)) + ',' + alpha + ')'
    }
    return 'hsla(' + Math.round(th.hue + t * 200) + ',90%,' + Math.round(66 - v * 10) + '%,' + alpha + ')'
  }
  function vzStep() {
    const n = vz.bands.length
    for (let i = 0; i < n; i++) { vz.bands[i] += (vz.target[i] - vz.bands[i]) * 0.35; vz.target[i] *= 0.96 } // นุ่มๆ ค่อยๆ ลง
    vz.pulse *= 0.88
  }
  /** วาดคลื่นแบบที่เลือกลงผืนผ้าใบขนาด W×H (ใช้ทั้งป้ายเล็กมุมจอ และจอใหญ่ตอนปิดหน้าคลิป) */
  function drawViz(c, W, H, kind, th) {
    c.clearRect(0, 0, W, H)
    const now = performance.now(), P = vz.pulse
    const cx = W / 2, cy = H / 2, R = Math.min(W, H)
    c.lineCap = 'round'
    if (kind === 'ring') {
      const r0 = R * 0.27 * (1 + P * 0.12)
      const g = c.createRadialGradient(cx, cy, r0 * 0.2, cx, cy, r0 * 1.15)
      g.addColorStop(0, th.ring0)
      g.addColorStop(1, 'rgba(' + th.ring1 + ',' + (0.55 + P * 0.35).toFixed(2) + ')')
      c.fillStyle = g
      c.beginPath(); c.arc(cx, cy, r0 * 1.12, 0, Math.PI * 2); c.fill()
      const bars = 48
      c.lineWidth = Math.max(3, R * 0.028)
      for (let k = 0; k < bars; k++) {
        const t = k < bars / 2 ? k / (bars / 2) : (bars - k) / (bars / 2), v = vzAt(t)
        const a = (k / bars) * Math.PI * 2 - Math.PI / 2, r1 = r0 * 1.22, r2 = r1 + R * 0.035 + v * R * 0.17
        c.strokeStyle = vzCol(th, k / bars, v)
        c.beginPath(); c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); c.stroke()
      }
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = Math.max(2, R * 0.012)
      c.beginPath(); c.arc(cx, cy, r0 * 1.12, 0, Math.PI * 2); c.stroke()
    } else if (kind === 'neon' || kind === 'burst') {
      // วงนีออน: แท่งบางรอบวงหมุนช้าๆ + วงแหวนเรือง · ดาวกระจาย: เส้นยาวรอบทิศ + จุดปลายเส้น
      const rot = now / 9000, r0 = R * (kind === 'neon' ? 0.3 : 0.22) * (1 + P * 0.08)
      const bars = kind === 'neon' ? 96 : 72
      c.globalCompositeOperation = 'lighter'
      for (let pass = 0; pass < 2; pass++) { // ชั้นนอกหนาจาง = แสงเรือง (เบากว่า shadowBlur)
        c.lineWidth = pass ? Math.max(1.5, R * 0.006) : Math.max(4, R * 0.02)
        for (let k = 0; k < bars; k++) {
          const t = k < bars / 2 ? k / (bars / 2) : (bars - k) / (bars / 2), v = vzAt(t)
          const a = (k / bars) * Math.PI * 2 + rot, r1 = r0 * 1.05, r2 = r1 + R * 0.02 + v * R * (kind === 'neon' ? 0.16 : 0.26)
          c.strokeStyle = vzCol(th, k / bars, v, pass ? 0.95 : 0.18)
          c.beginPath(); c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); c.stroke()
          if (kind === 'burst' && pass && v > 0.35) { c.fillStyle = vzCol(th, k / bars, v, 0.9); c.beginPath(); c.arc(cx + Math.cos(a) * (r2 + R * 0.015), cy + Math.sin(a) * (r2 + R * 0.015), Math.max(1.5, R * 0.006), 0, Math.PI * 2); c.fill() }
        }
      }
      c.lineWidth = Math.max(2, R * 0.01)
      c.strokeStyle = vzCol(th, 0.5, P, 0.9)
      c.beginPath(); c.arc(cx, cy, r0, 0, Math.PI * 2); c.stroke()
      c.globalCompositeOperation = 'source-over'
    } else if (kind === 'mirror') {
      // แท่งสะท้อนจากเส้นกลาง (บน-ล่าง) และซ้าย-ขวา เบสอยู่กลาง
      const m = 48, w = W / m
      for (let k = 0; k < m; k++) {
        const t = Math.abs(k - (m - 1) / 2) / ((m - 1) / 2), v = vzAt(t)
        const h = Math.max(2, v * H * 0.46)
        c.fillStyle = vzCol(th, t, v)
        c.fillRect(k * w + w * 0.22, cy - h, w * 0.56, h * 2)
      }
    } else if (kind === 'dots') {
      // ไฟ LED: คอลัมน์จุดสี่เหลี่ยม ติดตามความดัง ยอดสุดสว่าง
      const cols = 32, rows = 14, cw = W / cols, rh = H / rows, s = Math.min(cw, rh) * 0.62
      for (let k = 0; k < cols; k++) {
        const v = vzAt(k / (cols - 1)), lit = Math.round(v * rows)
        for (let r = 0; r < rows; r++) {
          const on = r < lit
          c.fillStyle = on ? vzCol(th, k / cols, r / rows, r === lit - 1 ? 1 : 0.85) : 'rgba(255,255,255,.06)'
          c.fillRect(k * cw + (cw - s) / 2, H - (r + 1) * rh + (rh - s) / 2, s, s)
        }
      }
    } else if (kind === 'spectrum') {
      // ภูเขาเสียง: เส้นโค้งเติมสีไล่ระดับ สะท้อนซ้าย-ขวา
      const m = 64, base = H * 0.92
      const g = c.createLinearGradient(0, 0, W, 0)
      for (let i = 0; i <= 4; i++) g.addColorStop(i / 4, vzCol(th, i / 4, 0.6, 0.85))
      c.beginPath(); c.moveTo(0, base)
      for (let k = 0; k <= m; k++) { const t = Math.abs(k - m / 2) / (m / 2), v = vzAt(1 - t); c.lineTo((k / m) * W, base - v * H * 0.8) }
      c.lineTo(W, base); c.closePath()
      c.fillStyle = g; c.globalAlpha = 0.55; c.fill(); c.globalAlpha = 1
      c.strokeStyle = g; c.lineWidth = Math.max(2, H * 0.015); c.stroke()
    } else if (kind === 'bars') {
      const m = 32, w = W / m, Hh = H * 0.8, top = (H - Hh) / 2
      for (let k = 0; k < m; k++) {
        const v = vzAt(k / (m - 1)), h = Math.max(3, v * Hh)
        c.fillStyle = vzCol(th, k / m, v)
        c.beginPath()
        if (c.roundRect) c.roundRect(k * w + w * 0.15, top + Hh - h, w * 0.7, h, w * 0.3); else c.rect(k * w + w * 0.15, top + Hh - h, w * 0.7, h)
        c.fill()
      }
    } else { // wave: คลื่นเส้น 3 เส้นซ้อน
      for (let L = 0; L < 3; L++) {
        c.lineWidth = Math.max(2, H * (L ? 0.012 : 0.025))
        c.strokeStyle = vzCol(th, L / 3, 0.5, L ? 0.5 : 1)
        c.beginPath()
        for (let k = 0; k <= 48; k++) {
          const t = k / 48, v = vzAt(t), y = cy + Math.sin(t * 9 + now / (260 + L * 90) + L) * v * H * (0.4 - L * 0.1)
          if (k === 0) c.moveTo(t * W, y); else c.lineTo(t * W, y)
        }
        c.stroke()
      }
    }
  }
  function vizDraw(now) {
    if (!vz.on || !vzCv) return
    // ไม่เกิน 30 ภาพ/วิ (คลื่นเพลงไม่ต้องลื่นเท่าวิดีโอ — เหลือแรงการ์ดจอให้วิดีโอ)
    if (now && now - vzLast < 32) { vzRaf = requestAnimationFrame(vizDraw); return }
    vzLast = now || performance.now()
    vzStep()
    const th = themeOf(vzStyle)
    const kind = vzStyle.viz
    if (cvEl && cvEl._on) {
      // ปิดหน้าคลิป: คลื่นใหญ่กลางจอ (ป้ายเล็กมุมจอซ่อน)
      // วางคลื่นให้พ้นป้ายเนื้อเพลง (กลางจอ): วงกลมอยู่ช่วงบน · แบบแนวนอนอยู่ขอบล่าง · โปร่งนิดให้อ่านเนื้อเพลงง่าย
      const cv = cvEl._cv, k2 = kind, c2 = cv.getContext('2d'), W2 = cv.width, H2 = cv.height
      c2.clearRect(0, 0, W2, H2); c2.save(); c2.globalAlpha = 0.8
      if (k2 === 'off') { c2.restore(); vzRaf = requestAnimationFrame(vizDraw); return } // เลือก 'ปิด' = มีแต่รูป ไม่วาดคลื่น
      if (VZ_SQUARE[k2]) { const S2 = H2 * 0.62; c2.translate((W2 - S2) / 2, H2 * 0.35 - S2 / 2); drawViz(c2, S2, S2, k2, th) }
      else { c2.translate(0, H2 * 0.66); drawViz(c2, W2, H2 * 0.32, k2, th) }
      c2.restore()
      if (cvEl._ic) cvEl._ic.style.transform = 'translate(-50%,-50%) scale(' + (1 + vz.pulse * 0.12).toFixed(3) + ')'
    } else {
      const S = vzCv.width
      if (VZ_SQUARE[kind]) drawViz(vzCv.getContext('2d'), S, S, kind, th)
      else { const c = vzCv.getContext('2d'); c.clearRect(0, 0, S, S); c.save(); c.translate(0, S * 0.22); drawViz(c, S, S * 0.56, kind, th); c.restore() }
      vzCat.style.transform = 'translate(-50%,-50%) scale(' + (1 + vz.pulse * 0.16).toFixed(3) + ') rotate(' + (Math.sin(performance.now() / 600) * 6).toFixed(1) + 'deg)'
    }
    vzRaf = requestAnimationFrame(vizDraw)
  }

  // ---------- 🖼 ปิดหน้าคลิป: เอารูปของผู้ใช้ (หรือพื้นธีม/สีดำ) ทับวิดีโอ + คลื่นเพลงใหญ่กลางจอ · เนื้อเพลงยังอยู่ด้านบน ----------
  let cvEl = null, coverUrl = '', coverSet = { on: false, fit: 'cover', dim: 25, icon: true }
  function showCover(host) {
    // ไม่มีรูปของผู้ใช้ = ไม่ต้องคลุม (เดิมเป็นแสงไล่สีตามธีมทับวิดีโอ เจ้าของ 18 พ.ย.: เอาแสงธีมออก)
    const want = coverSet.on && !lyrOnly && !!coverUrl
    if (!want) { if (cvEl) { cvEl._on = false; cvEl.style.opacity = '0' } return }
    if (!cvEl || !host.contains(cvEl)) {
      cvEl = newUi('cover')
      Object.assign(cvEl.style, { position: 'absolute', inset: '0', zIndex: '58', pointerEvents: 'none', transition: 'opacity .4s', opacity: '0', overflow: 'hidden' })
      const bg = document.createElement('div'), cv = document.createElement('canvas'), ic = document.createElement('img')
      Object.assign(bg.style, { position: 'absolute', inset: '0' })
      Object.assign(cv.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' })
      Object.assign(ic.style, { position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', pointerEvents: 'none' })
      cvEl.append(bg, cv, ic); cvEl._bg = bg; cvEl._cv = cv; cvEl._ic = ic
      host.appendChild(cvEl)
    }
    const th = themeOf(vzStyle)
    const dim = Math.max(0, Math.min(90, coverSet.dim || 0)) / 100
    cvEl._bg.style.background = coverUrl
      ? 'linear-gradient(rgba(0,0,0,' + dim + '),rgba(0,0,0,' + dim + ')), url("' + coverUrl + '") center/' + (coverSet.fit === 'contain' ? 'contain' : 'cover') + ' no-repeat #000'
      : 'radial-gradient(circle at 50% 45%, rgba(' + th.ring1 + ',.35), #05070d 70%)'
    // ความละเอียดครึ่งหนึ่งของจอ (เบาการ์ดจอ · คลื่นไม่ต้องคมเท่าวิดีโอ)
    const w = Math.max(320, Math.round((host.clientWidth || 960) * 0.5)), h = Math.max(180, Math.round((host.clientHeight || 540) * 0.5))
    if (cvEl._cv.width !== w || cvEl._cv.height !== h) { cvEl._cv.width = w; cvEl._cv.height = h }
    const showIc = coverSet.icon === true && vzStyle.icon !== 'none' && VZ_SQUARE[vzStyle.viz]
    const icSrc = iconUrl(vzStyle.icon)
    if (cvEl._ic.getAttribute('src') !== icSrc) cvEl._ic.setAttribute('src', icSrc)
    const ics = Math.round(Math.min(host.clientWidth || 960, host.clientHeight || 540) * 0.16)
    Object.assign(cvEl._ic.style, { display: showIc ? '' : 'none', width: ics + 'px', height: ics + 'px', objectFit: 'contain', top: '35%' })
    const was = cvEl._on
    cvEl._on = true
    cvEl.style.opacity = '1'
    if (!was) placeUi()
    if (vzEl) vzEl.style.opacity = '0' // คลื่นใหญ่แทนป้ายเล็ก
  }

  // ---------- ✨ เอฟเฟกต์เปิดระบบ ----------
  function showIntro(d) {
    const host = document.querySelector('#movie_player') || document.body
    document.querySelectorAll('[data-stem-ui="intro"]').forEach((e) => e.remove())
    const acc = d.color || '#2dd4bf', name = d.title || 'STEM STUDIO', sub = d.sub || 'แยกเสียงด้วย AI · ในเครื่องของคุณ'
    const el = newUi('intro')
    Object.assign(el.style, { position: 'absolute', inset: '0', zIndex: '70', pointerEvents: 'none', overflow: 'hidden', display: 'grid', placeItems: 'center', fontFamily: '"Sarabun","Noto Sans Thai","Leelawadee UI",system-ui,sans-serif' })
    const css = '@keyframes stIBg{0%{opacity:0}12%{opacity:1}82%{opacity:1}100%{opacity:0}}' +
      '@keyframes stIRing{0%{transform:scale(.2);opacity:0}25%{opacity:.9}100%{transform:scale(2.6);opacity:0}}' +
      '@keyframes stIBar{0%,100%{transform:scaleY(.12)}50%{transform:scaleY(1)}}' +
      '@keyframes stITitle{0%{opacity:0;letter-spacing:.9em;filter:blur(8px)}35%{opacity:1;letter-spacing:.32em;filter:blur(0)}85%{opacity:1}100%{opacity:0;letter-spacing:.5em}}' +
      '@keyframes stISub{0%,30%{opacity:0;transform:translateY(8px)}45%{opacity:.9;transform:none}85%{opacity:.9}100%{opacity:0}}' +
      '@keyframes stISweep{0%{transform:translateX(-120%)}100%{transform:translateX(120%)}}'
    const bars = Array.from({ length: 28 }, (_, i) => '<i style="display:block;width:6px;height:64px;border-radius:3px;background:' + acc + ';opacity:.9;transform-origin:50% 100%;animation:stIBar ' + (0.5 + (i % 5) * 0.09).toFixed(2) + 's ease-in-out ' + (i * 0.03).toFixed(2) + 's 6"></i>').join('')
    el.innerHTML = '<style>' + css + '</style>' +
      '<div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,' + acc + '33,rgba(3,6,14,.92) 62%);animation:stIBg 4.6s ease forwards"></div>' +
      [0, 0.45, 0.9, 1.35].map((t) => '<div style="position:absolute;width:30vmin;height:30vmin;border-radius:50%;border:2px solid ' + acc + ';box-shadow:0 0 24px ' + acc + ';animation:stIRing 2.2s ease-out ' + t + 's 2 both"></div>').join('') +
      '<div style="position:relative;display:grid;justify-items:center;gap:14px;animation:stIBg 4.6s ease forwards">' +
      '<div style="display:flex;align-items:flex-end;gap:4px;height:64px">' + bars + '</div>' +
      '<div style="position:relative;overflow:hidden;color:#fff;font-weight:800;font-size:clamp(22px,4.6vw,58px);text-shadow:0 0 18px ' + acc + ';animation:stITitle 4.4s ease forwards;white-space:nowrap">' + name.replace(/[<>&]/g, '') +
      '<span style="position:absolute;inset:0;background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent);animation:stISweep 1.4s ease-in-out .9s 2"></span></div>' +
      '<div style="color:#e2e8f0;font-size:clamp(12px,1.6vw,20px);font-weight:600;animation:stISub 4.4s ease forwards">' + sub.replace(/[<>&]/g, '') + '</div></div>'
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative'
    host.appendChild(el)
    setTimeout(() => el.remove(), 4800)
  }

  let ovEl = null
  let ovClosedFor = '' // กดปิดการ์ด 'กำลังประมวลผล' ของเพลงไหนไว้
  function showOverlay(d) {
    const host = document.querySelector('#movie_player') || document.body
    uiSeen.ov = performance.now()
    if (!d.show) { hideUi('ov'); return }
    const vidNow = (/[?&]v=([\w-]{11})/.exec(location.search) || [])[1] || location.pathname
    if (ovClosedFor === vidNow) { hideUi('ov'); return } // ผู้ใช้กดปิดการ์ดของเพลงนี้แล้ว (เพลงใหม่ขึ้นใหม่)
    if (!ovEl || !host.contains(ovEl)) {
      ovEl = newUi('ov')
      Object.assign(ovEl.style, {
        position: 'absolute', zIndex: '60', left: '50%', top: '50%', transform: 'translate(-50%,-50%)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', padding: '18px 24px', borderRadius: '18px',
        background: 'rgba(10,16,28,.82)', color: '#e8eef9', font: '600 15px system-ui, sans-serif', textAlign: 'center',
        boxShadow: '0 10px 40px rgba(0,0,0,.5)', pointerEvents: 'none', transition: 'opacity .3s', opacity: '0', maxWidth: '80%',
      })
      const img = document.createElement('img')
      img.src = api ? api.runtime.getURL('icons/cat.svg') : STEM_BASE + 'icons/cat.svg'
      Object.assign(img.style, { width: '96px', height: '88px', animation: 'stemBob 1.6s ease-in-out infinite' })
      const st = document.createElement('style')
      st.textContent = '@keyframes stemBob{0%,100%{transform:translateY(0) rotate(-3deg)}50%{transform:translateY(-6px) rotate(3deg)}}'
      const x = document.createElement('button')
      x.type = 'button'; x.textContent = '✕'; x.title = 'ปิดการ์ดนี้ (ระบบยังทำงานต่อข้างหลัง)'
      Object.assign(x.style, { position: 'absolute', top: '8px', right: '10px', width: '28px', height: '28px', borderRadius: '50%', border: '1px solid rgba(255,255,255,.25)', background: 'rgba(255,255,255,.08)', color: '#e8eef9', font: '700 14px system-ui', cursor: 'pointer', pointerEvents: 'auto', zIndex: '1' })
      x.addEventListener('click', (e) => { e.stopPropagation(); ovClosedFor = (/[?&]v=([\w-]{11})/.exec(location.search) || [])[1] || location.pathname; hideUi('ov'); if (ctlEl) ctlEl._ov.style.display = '' })
      ovEl.append(st, img, document.createElement('b'), document.createElement('div'), document.createElement('small'), x)
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative'
      host.appendChild(ovEl)
    }
    // cover = คลุมทั้งจอวิดีโอ (ระหว่างรอแยกเสียง คลิปยังไม่ขยับ) · ไม่งั้นเป็นการ์ดเล็กกลางจอ
    Object.assign(ovEl.style, d.cover
      ? { left: '0', top: '0', right: '0', bottom: '0', transform: 'none', borderRadius: '0', justifyContent: 'center', maxWidth: 'none', background: 'rgba(8,12,22,.94)', boxShadow: 'none' }
      : { left: '50%', top: '50%', right: 'auto', bottom: 'auto', transform: 'translate(-50%,-50%)', borderRadius: '18px', justifyContent: 'flex-start', maxWidth: '80%', background: 'rgba(10,16,28,.82)', boxShadow: '0 10px 40px rgba(0,0,0,.5)' })
    const im = ovEl.children[1]
    im.style.width = d.cover ? '150px' : '96px'
    im.style.height = d.cover ? '138px' : '88px'
    const ovIc = ovEl.children[1]
    const ovSrc = iconUrl(d.icon)
    if (ovIc && ovIc.getAttribute('src') !== ovSrc) ovIc.setAttribute('src', ovSrc)
    const [, , b, line, small] = ovEl.children
    b.textContent = d.title || ''
    b.style.cssText = 'font-size:16px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'
    line.textContent = d.line || ''
    line.style.cssText = 'font-size:14px;color:' + (d.kind === 'ad' ? '#fbbf24' : '#5eead4')
    small.textContent = d.detail || ''
    small.style.cssText = 'font-size:12.5px;color:#94a3b8'
    setTimeout(() => { if (ovEl) ovEl.style.opacity = '1' }, 20) // (rAF ไม่ทำงานตอนแท็บไม่ได้แสดง)
  }

  window.__stemOrig = orig // ไว้ตรวจตอนทดสอบ (อยู่ในโลกแยกของส่วนเสริม หน้าเว็บมองไม่เห็น)
  window.__stemLight = light
  ensureLauncher()
  // มาจากคำสั่ง "ไปคลิปอื่น" (ทดสอบหลายเพลง) → เปิดแผงให้เองเมื่อหน้าพร้อม
  try {
    const flag = sessionStorage.getItem('stem-open-panel')
    const ts = flag === '1' ? Date.now() : Number(flag)
    if (flag && Date.now() - ts < 30000) {
      const t0 = Date.now()
      const iv = setInterval(() => {
        if (!(api && api.runtime && api.runtime.id)) {
          // ส่วนเสริมถูกรีโหลด (สคริปต์นี้เป็นตัวเก่า เปิดแผงไม่ได้) → ปล่อยป้ายไว้ แล้วโหลดหน้าใหม่เองอีกครั้ง (ไม่เกิน 2 ครั้ง กันวน)
          // ถ้า background สั่งรีโหลดแท็บอยู่แล้ว หน้านี้จะถูกโหลดทับก่อนถึงเวลา
          clearInterval(iv)
          let n = 0
          try { n = Number(sessionStorage.getItem('stem-open-panel-n') || 0); sessionStorage.setItem('stem-open-panel-n', String(n + 1)) } catch { /* ไม่เป็นไร */ }
          if (n < 2) setTimeout(() => location.reload(), 1200)
          return
        }
        if (Date.now() - t0 < 800) return // เผื่อหน้านี้ถูกโหลดทับอีกรอบ (background รีโหลดแท็บหลังส่วนเสริมรีโหลด)
        // ลบป้ายเมื่อหน้านี้อยู่รอดครบ 5 วิหลังเปิดแผง (background อาจรีโหลดแท็บทับอีกรอบช้าๆ — ป้ายต้องยังอยู่ให้หน้าถัดไป)
        if (video || Date.now() - t0 > 15000) { clearInterval(iv); show(true); setTimeout(() => { try { sessionStorage.removeItem('stem-open-panel'); sessionStorage.removeItem('stem-open-panel-n') } catch { /* ไม่เป็นไร */ } }, 5000) }
      }, 500)
    } else if (flag) { sessionStorage.removeItem('stem-open-panel'); sessionStorage.removeItem('stem-open-panel-n') }
  } catch { /* ไม่เป็นไร */ }
  // 📥 คิวเตรียมเพลงเดินอยู่ (เช่น คอมรีสตาร์ต/เบราว์เซอร์เปิดหน้าเดิมคืน) → เปิดแผงให้เอง คิวจะได้เดินต่อโดยไม่ต้องมีคนกด
  try { if (/[?&]v=/.test(location.search) && !/stem_inter=1/.test(location.search) && api && api.storage && api.storage.local) api.storage.local.get('settings').then((r) => { const s = r && r.settings; if (!s || !s.prepOn) return; const t0 = Date.now(); const iv = setInterval(() => { if (video || Date.now() - t0 > 15000) { clearInterval(iv); try { show(true) } catch { /* ไม่เป็นไร */ } } }, 700) }).catch(() => {}) } catch { /* ไม่เป็นไร */ }
  // ---------- วัดความลื่นของหน้า (เฉพาะตอนแผงเปิดอยู่) ----------
  // FPS = จำนวนเฟรมที่หน้าวาดได้ต่อวินาที · ภาพตก = เฟรมวิดีโอที่ Chrome ทิ้งไปเพราะวาดไม่ทัน · เฟรมนานสุด = กระตุกครั้งใหญ่สุดในวินาทีนั้น
  const perf = { frames: 0, maxGap: 0, last: 0, since: 0, q: null, running: false }
  function perfFrame(now) {
    if (!(ready && shown) || document.hidden) { perf.running = false; return }
    if (perf.last) perf.maxGap = Math.max(perf.maxGap, now - perf.last)
    perf.last = now
    perf.frames++
    if (now - perf.since >= 1000) {
      const fps = (perf.frames * 1000) / (now - perf.since)
      let drop = null
      const vq = video && video.getVideoPlaybackQuality ? video.getVideoPlaybackQuality() : null
      if (vq && perf.q && video && !video.paused) {
        const total = vq.totalVideoFrames - perf.q.total
        const dropped = vq.droppedVideoFrames - perf.q.dropped
        drop = total > 0 ? (dropped / total) * 100 : 0
      }
      perf.q = vq ? { total: vq.totalVideoFrames, dropped: vq.droppedVideoFrames } : null
      toPanel({ type: 'perf', fps: Math.round(fps), drop, gap: Math.round(perf.maxGap), vh: video ? video.videoHeight : 0 })
      perf.frames = 0
      perf.maxGap = 0
      perf.since = now
    }
    requestAnimationFrame(perfFrame)
  }
  function perfStart() {
    if (perf.running || !(ready && shown) || document.hidden) return
    perf.running = true
    perf.frames = 0; perf.maxGap = 0; perf.last = 0; perf.since = performance.now(); perf.q = null
    requestAnimationFrame(perfFrame)
  }

  setInterval(() => {
    watchVideo()
    place()
    if (ready && shown) sendState()
    perfStart()
  }, 250)
  window.addEventListener('resize', place)
  document.addEventListener('scroll', place, { passive: true })
})()


})()
