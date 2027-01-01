// Cache offline não mantém o app executando nem agenda notificações push.
// Aviso enviado pelo servidor de alertas (push/worker.js), com o site fechado ou aberto.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data.json(); } catch { /* sem conteúdo legível */ }
  event.waitUntil((async () => {
    // Se a página aberta já avisou deste boss, atualiza sem tocar de novo.
    const shown = data.tag ? await self.registration.getNotifications({ tag: data.tag }) : [];
    await self.registration.showNotification(data.title || "Boss Watch", {
      body: data.body || "Um boss está chegando.", tag: data.tag, renotify: Boolean(data.tag) && !shown.length, icon: "/icons/portal-192.png"
    });
  })());
});
// Clique numa notificação de boss: volta para o Boss Watch aberto, ou abre um.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    const open = windows.find((client) => new URL(client.url).pathname.startsWith("/watch"));
    return open ? open.focus() : self.clients.openWindow("/watch/");
  }));
});
const PREFIX = "boss-watch-local-";
// <gerado> por ferramentas/gerar-sw.mjs: não edite à mão; rode `npm run paginas`.
const CACHE_NAME = PREFIX + "7d2af7c8d664";
const APP_SHELL = [
  "./",
  "./alerts-tick.js",
  "./alerts.js",
  "./anuncio.js",
  "./app.js",
  "./backup-core.js",
  "./backup.js",
  "./boss-core.js",
  "./bosses.js",
  "./calculadora/",
  "./calculadora/boss.js",
  "./calculadora/calc-core.js",
  "./calculadora/calc.css",
  "./calculadora/calc.js",
  "./calculadora/data.js",
  "./calculadora/importar-core.js",
  "./calculadora/importar-guia.js",
  "./calculadora/importar.js",
  "./calculadora/index.html",
  "./calculadora/salvo.js",
  "./ferramentas.css",
  "./foco.js",
  "./forja/",
  "./forja/data.js",
  "./forja/forja-core.js",
  "./forja/forja.css",
  "./forja/forja.js",
  "./forja/index.html",
  "./home.css",
  "./home.js",
  "./icons/portal-192.png",
  "./icons/portal-512.png",
  "./icons/portal.svg",
  "./index.html",
  "./manifest.webmanifest",
  "./pets/",
  "./pets/index.html",
  "./pets/pets-core.js",
  "./pets/pets.css",
  "./pets/pets.js",
  "./pontos/",
  "./pontos/index.html",
  "./pontos/pontos-core.js",
  "./pontos/pontos.css",
  "./pontos/pontos.js",
  "./registrar-sw.js",
  "./styles.css",
  "./watch/",
  "./watch/agenda-core.js",
  "./watch/index.html",
  "./watch/share-core.js",
  "./watch/watch-core.js",
  "./watch/watch.css"
];
// </gerado>
const allowed = new Set(APP_SHELL.map(path => new URL(path, self.registration.scope).href));

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (new URL(event.request.url).pathname === "/api/time") {
    return;
  }
  // O "#" não vai ao servidor: "/#backup" é a mesma página que "/", então compara sem ele.
  if (event.request.method !== "GET" || !allowed.has(event.request.url.split("#")[0])) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        // Rede primeiro facilita estudar: basta salvar e recarregar.
        const response = await fetch(event.request);
        if (response.ok && response.type === "basic") {
          await cache.put(event.request, response.clone());
          return response;
        }
        return (await cache.match(event.request)) || response;
      } catch {
        return (await cache.match(event.request)) || new Response("Indisponível offline.", { status: 503 });
      }
    })()
  );
});
