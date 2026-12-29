// オフライン用。起動のたびに新しい index.html を取りに行き、版（data-v）が変わっていれば
// 一式（#files の一覧）をまとめて保存してから新しい版を出す。途中で失敗したら前の版を丸ごと出すので、
// 新旧のファイルが混ざらない。このファイルは普段の更新では触らなくてよい。
const P = 'demolish-', META = P + 'meta';
const read = html => ({ v: (html.match(/data-v="([^"]+)"/) || [])[1], files: JSON.parse((html.match(/id="files">([^<]+)</) || [])[1] || '[]') });
const current = async () => { const r = await (await caches.open(META)).match('current'); return r ? r.text() : null; };
const timeout = (p, ms) => Promise.race([p, new Promise((_, n) => setTimeout(() => n(new Error('timeout')), ms))]);
let busy = null;
async function refresh() {
  const res = await timeout(fetch('./index.html', { cache: 'no-store' }), 5000); if (!res.ok) throw new Error('index');
  const html = await res.text(), { v, files } = read(html); if (!v) throw new Error('version');
  const old = await current(); if (old === v) return v;
  const c = await caches.open(P + v), prev = old ? await caches.open(P + old) : null;
  await Promise.all(files.map(async f => {
    if (prev && f.includes('/lib/')) { const h = await prev.match(f); if (h) return c.put(f, h); }   // 変わらない部品は使い回す
    const r = await fetch(new Request(f, { cache: 'reload' })); if (!r.ok) throw new Error(f); return c.put(f, r);
  }));
  await c.put('./index.html', new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  await (await caches.open(META)).put('current', new Response(v));
  for (const k of await caches.keys()) if (k.startsWith(P) && k !== META && k !== P + v) await caches.delete(k);
  return v;
}
const once = () => busy || (busy = refresh().finally(() => { busy = null; }));
self.addEventListener('install', e => e.waitUntil(once().then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), root = new URL(self.registration.scope).pathname;
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(root)) return;
  const p = './' + u.pathname.slice(root.length);
  if (p === './' || p === './index.html') return e.respondWith((async () => {
    try { await timeout(once(), 20000); } catch (_) { }
    const v = await current(), h = v && await (await caches.open(P + v)).match('./index.html'); return h || fetch(e.request);
  })());
  e.respondWith((async () => { const v = await current(), h = v && await (await caches.open(P + v)).match(p); return h || fetch(e.request); })());
});
