const C='cronista-v5', T='cronista-tiles-v1', FILES=['./','index.html','style.css','leaflet.css','leaflet.js','map.js','app.js','sync.js','manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable-512.png','images/layers.png','images/layers-2x.png'];
const isTile = r => r.destination === 'image' && /\/\d+\/\d+\/\d+\.(png|jpe?g|webp)(\?|$)/.test(r.url);
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C&&k!==T).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
async function tile(e){
  const c = await caches.open(T), hit = await c.match(e.request.url);
  if (hit) return hit;
  try { const r = await fetch(e.request.url, {mode:'cors'}); if (r.ok) e.waitUntil(c.put(e.request.url, r.clone())); return r; }
  catch { try { return await fetch(e.request); } catch { return Response.error(); } }
}
async function app(e){
  const r = e.request, cache = await caches.open(C);
  const net = fetch(r).then(x => { if (x.ok) cache.put(r, x.clone()); return x; });
  const timeout = new Promise((_, no) => setTimeout(no, 4000));
  try { return await Promise.race([net, timeout]); }
  catch {
    net.catch(() => {});
    return (await cache.match(r, {ignoreSearch:true})) || (r.mode === 'navigate' ? await cache.match('index.html') : null) || Response.error();
  }
}
self.addEventListener('fetch',e=>{
  const r = e.request; if (r.method !== 'GET') return;
  if (isTile(r)) return e.respondWith(tile(e));
  if (new URL(r.url).origin !== location.origin) return;
  e.respondWith(app(e));
});
