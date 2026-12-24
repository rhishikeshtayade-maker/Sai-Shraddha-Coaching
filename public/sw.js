/* Sai Shraddha Coaching — Minimal, Safe Service Worker
 *
 * Security rule:
 *   NEVER cache authenticated HTML pages, `/api/*`, Server Action POSTs,
 *   or any Supabase Auth / REST / Storage request.
 *   Only cache safe public static assets (icons & logo) for installability
 *   and fast loading, with a lightweight inline offline fallback for failed
 *   navigation requests.
 */

const CACHE_NAME = "sai-shraddha-static-v4";
const PRECACHE_ASSETS = [
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/sai-shraddha-logo.jpg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => undefined)
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Never intercept cross-origin requests (Supabase, Google Fonts, etc.)
  if (url.origin !== self.location.origin) return;

  // Never cache API routes, auth callbacks, login/auth pages, RSC fetches, or Next.js data/action endpoints
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/auth/") ||
    url.pathname === "/login" ||
    url.pathname === "/admin/login" ||
    url.pathname === "/teacher/login" ||
    url.pathname === "/student/login" ||
    url.pathname === "/signup" ||
    url.pathname === "/forgot-password" ||
    url.pathname === "/reset-password" ||
    url.searchParams.has("_rsc") ||
    request.headers.has("rsc") ||
    request.headers.has("next-action")
  ) {
    return;
  }

  // Only cache explicit safe static image assets
  if (
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/sai-shraddha-logo.jpg"
  ) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(request, copy))
                .catch(() => undefined);
            }
            return response;
          })
      )
    );
    return;
  }

  // Navigation requests: always go to network (no stale authenticated pages).
  // Provide a friendly inline offline message only when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(
            `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline — Sai Shraddha Coaching</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#faf9f6;color:#1a241f;font-family:system-ui,sans-serif;padding:24px;text-align:center}main{max-width:360px;background:#fff;border:1px solid #e2e5df;border-radius:16px;padding:28px}h1{color:#1b4332;font-size:20px;margin:0 0 8px}p{font-size:14px;color:#48544e;line-height:1.5;margin:0 0 18px}button{background:#1b4332;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-size:14px;font-weight:600;cursor:pointer}</style></head><body><main><h1>You are offline</h1><p>Please check your internet connection to access Sai Shraddha Coaching.</p><button type="button" onclick="location.reload()">Try Again</button></main></body></html>`,
            {
              status: 503,
              headers: {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "no-store",
              },
            }
          )
      )
    );
  }
});

// Web Push lock-screen notification handler
self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = {
    title: "Sai Shraddha Coaching",
    body: "You have a new update.",
    url: "/student/dashboard",
  };

  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === "object") {
      payload = {
        title:
          typeof parsed.title === "string" && parsed.title.trim()
            ? parsed.title
            : payload.title,
        body:
          typeof parsed.body === "string" && parsed.body.trim()
            ? parsed.body
            : typeof parsed.message === "string" && parsed.message.trim()
            ? parsed.message
            : payload.body,
        url:
          typeof parsed.url === "string" && parsed.url.startsWith("/student")
            ? parsed.url
            : payload.url,
      };
    }
  } catch {
    const text = event.data.text();
    if (text && text.trim()) {
      payload.body = text.trim();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: payload.url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = event.notification?.data?.url;
  const targetPath =
    typeof rawUrl === "string" && rawUrl.startsWith("/student")
      ? rawUrl
      : "/student/dashboard";
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            if ("navigate" in client) {
              return client.navigate(targetUrl).then((c) => (c ? c.focus() : undefined));
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
