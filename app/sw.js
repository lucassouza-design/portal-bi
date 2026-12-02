// Service worker do app: guarda só o "casco" (HTML, logos, ícones). Dados vêm sempre da rede.
const V = "mcpack-app-v1";
const CASCO = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "../logo_mcpack_horizontal_branco.png", "../simbolo_mcpack_branco.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(CASCO)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); } return res; }).catch(() => caches.match(r)));
});
