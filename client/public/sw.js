const CACHE_NAME = 'dreamchat-v11';
const CLOUDINARY_CACHE = 'dreamchat-cloudinary-v1';
const CLOUDINARY_METADATA_CACHE = 'dreamchat-cloudinary-metadata-v1';
const CLOUDINARY_CACHE_MAX_AGE = 24 * 60 * 60 * 1000;
const CLOUDINARY_CACHE_MAX_ENTRIES = 100;
const ACTIVE_CACHE_NAMES = new Set([
  CACHE_NAME,
  CLOUDINARY_CACHE,
  CLOUDINARY_METADATA_CACHE,
]);
const STATIC_ASSETS = ['/', '/index.html'];
const STATIC_FILE_PATTERN = /\.(?:css|ico|js|png|svg|ttf|webp|woff2?)$/i;

async function getCachedCloudinaryImage(request) {
  const [images, metadata] = await Promise.all([
    caches.open(CLOUDINARY_CACHE),
    caches.open(CLOUDINARY_METADATA_CACHE),
  ]);
  const [cached, timestampResponse] = await Promise.all([
    images.match(request),
    metadata.match(request),
  ]);
  if (!cached || !timestampResponse) return null;

  const timestamp = Number(await timestampResponse.text());
  if (!Number.isFinite(timestamp) || Date.now() - timestamp > CLOUDINARY_CACHE_MAX_AGE) {
    await Promise.all([images.delete(request), metadata.delete(request)]);
    return null;
  }

  await Promise.all([
    images.delete(request).then(() => images.put(request, cached.clone())),
    metadata.delete(request).then(() => metadata.put(request, new Response(String(timestamp)))),
  ]);
  return cached;
}

async function cacheCloudinaryImage(request, response) {
  if (!response.ok && response.type !== 'opaque') return;
  const [images, metadata] = await Promise.all([
    caches.open(CLOUDINARY_CACHE),
    caches.open(CLOUDINARY_METADATA_CACHE),
  ]);
  await Promise.all([
    images.put(request, response.clone()),
    metadata.put(request, new Response(String(Date.now()))),
  ]);
  const entries = await images.keys();
  while (entries.length > CLOUDINARY_CACHE_MAX_ENTRIES) {
    const oldest = entries.shift();
    await Promise.all([images.delete(oldest), metadata.delete(oldest)]);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(STATIC_ASSETS);
      await self.skipWaiting();
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('dreamchat-') && !ACTIVE_CACHE_NAMES.has(key))
          .map((key) => caches.delete(key)),
      ),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;
  if (url.hostname === 'res.cloudinary.com' &&
      url.pathname.includes('/image/upload/') &&
      request.destination === 'image') {
    event.respondWith((async () => {
      let cached;
      try {
        cached = await getCachedCloudinaryImage(request);
      } catch (error) {
        console.warn('Cloudinary image cache read failed:', error);
      }
      if (cached) return cached;
      const response = await fetch(request);
      try {
        await cacheCloudinaryImage(request, response);
      } catch (error) {
        console.warn('Cloudinary image cache write failed:', error);
      }
      return response;
    })());
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const responseToCache = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', responseToCache));
          }
          return response;
        })
        .catch(() => caches.match('/index.html')),
    );
    return;
  }

  if (!url.pathname.startsWith('/assets/') && !STATIC_FILE_PATTERN.test(url.pathname)) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;

      return fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const responseToCache = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(request, responseToCache));
        }
        return response;
      });
    }),
  );
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload;
  try {
    payload = event.data.json();
  } catch (error) {
    console.warn('Push notification payload is invalid:', error);
    return;
  }
  const notification = payload.notification || {};
  const rawUrl = payload.data?.url || '/';
  let url = '/';
  try {
    const parsed = new URL(rawUrl, self.location.origin);
    if (parsed.origin === self.location.origin) url = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch (error) {
    console.warn('Push notification URL is invalid:', error);
  }
  event.waitUntil(self.registration.showNotification(notification.title || 'ChatBox', {
    body: notification.body || 'You have a new message.',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin).toString();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
    for (const windowClient of windows) {
      if (new URL(windowClient.url).origin === self.location.origin) {
        await windowClient.navigate(target);
        return windowClient.focus();
      }
    }
    return self.clients.openWindow(target);
  }));
});
