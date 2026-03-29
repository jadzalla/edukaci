var CACHE = "edukaci-v1";
var PRECACHE = ["/", "/index.html"];
var SIM_RE = /\/api\/tp\/[^/]+\/sim$/;
var PHET_RE = /phet\.colorado\.edu/;

self.addEventListener("install", function(e) {
  e.waitUntil(caches.open(CACHE).then(function(c) { return c.addAll(PRECACHE); }));
  self.skipWaiting();
});

self.addEventListener("activate", function(e) {
  e.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(keys.filter(function(k) { return k !== CACHE; }).map(function(k) { return caches.delete(k); }));
    })
  );
  self.clients.claim();
});

self.addEventListener("fetch", function(e) {
  var url = e.request.url;

  if (SIM_RE.test(url) || PHET_RE.test(url)) {
    e.respondWith(
      caches.open(CACHE).then(function(c) {
        return c.match(e.request).then(function(cached) {
          if (cached) return cached;
          return fetch(e.request).then(function(res) {
            if (res.ok) c.put(e.request, res.clone());
            return res;
          }).catch(function() {
            return new Response("Simulation non disponible hors ligne.", { status: 503 });
          });
        });
      })
    );
    return;
  }

  if (url.includes("/api/")) {
    e.respondWith(
      fetch(e.request).catch(function() {
        return new Response(JSON.stringify({ error: "Pas de connexion." }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        });
      })
    );
    return;
  }

  e.respondWith(fetch(e.request).catch(function() { return caches.match(e.request); }));
});
