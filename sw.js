// Guarda os arquivos do app no celular para ele abrir mesmo sem internet.
// Ao mudar qualquer arquivo do app, aumente a VERSAO para o celular baixar a nova.
const VERSAO = "dividas-v5";
const ARQUIVOS = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "nuvem.js",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((nomes) => Promise.all(nomes.filter((n) => n !== VERSAO).map((n) => caches.delete(n))))
  );
  self.clients.claim();
});

// Tenta a internet primeiro (pega a versão mais nova); sem internet, usa a cópia guardada.
// Só cuida dos arquivos do app e da biblioteca do Firebase. O banco de dados e o login
// passam direto (o próprio Firebase cuida de funcionar sem internet).
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  const doApp = url.origin === self.location.origin && !url.pathname.startsWith("/__/");
  const bibliotecaFirebase = url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/");
  if (!doApp && !bibliotecaFirebase) return;

  e.respondWith(
    fetch(e.request)
      .then((resposta) => {
        if (resposta.ok) {
          const copia = resposta.clone();
          caches.open(VERSAO).then((c) => c.put(e.request, copia));
        }
        return resposta;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
