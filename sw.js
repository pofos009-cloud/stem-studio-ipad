// เก็บแอป + โมเดลไว้ในเครื่อง iPad (Cache Storage) — โหลดครั้งแรกครั้งเดียว ครั้งต่อไปเปิดได้แม้ไม่มีเน็ต
const APP = 'stem-ipad-1.0.0-mxnjcyia'
const MODELS = 'stem-ipad-models-1'
const FILES = ["app.css","app.js","icons/128.png","icons/16.png","icons/180.png","icons/32.png","icons/48.png","icons/512.png","icons/logo.svg","index.html","ipad.css","lib/bpm.js","lib/builtin-interlude.js","lib/cache.js","lib/chord-ocr.js","lib/chord-sheet.js","lib/chords.js","lib/decoder.js","lib/engine-protocol.js","lib/engine.js","lib/fx-presets.js","lib/fxrack.js","lib/icon-shapes.js","lib/ingest.js","lib/istft.js","lib/lrc.js","lib/lyric-text.js","lib/lyrics-ai.js","lib/mdx.js","lib/music-detect.js","lib/pcm-store.js","lib/planner.js","lib/player.js","lib/webm.js","manifest.webmanifest","panel.css","vendor/ort-wasm-simd-threaded.asyncify.mjs","vendor/ort-wasm-simd-threaded.asyncify.wasm","vendor/ort.webgpu.min.mjs","worker/chords.worker.js","worker/istft.worker.js","worker/separator.worker.js","worklets/pitch.js","worklets/stream.js"]
self.addEventListener('install', (e) => { e.waitUntil(caches.open(APP).then((c) => Promise.all(FILES.map((f) => c.add(f).catch(() => {})))).then(() => self.skipWaiting())) })
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== APP && k !== MODELS).map((k) => caches.delete(k)))).then(() => self.clients.claim())) })
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET') return
  const model = /huggingface\.co$/.test(u.hostname) && /\.onnx$/.test(u.pathname)
  if (!model && u.origin !== location.origin) return
  e.respondWith((async () => {
    const hit = await caches.match(e.request.mode === 'navigate' && u.pathname.endsWith('/') ? new URL('index.html', u).href : e.request, { ignoreSearch: !model })
    if (hit) return hit
    const res = await fetch(e.request)
    if (res.ok && model) { const c = await caches.open(MODELS); c.put(e.request, res.clone()).catch(() => {}) }
    return res
  })())
})
