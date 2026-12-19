// 백 개의 밤 웹판: 한 번 받은 파일은 다시 받지 않게 저장해 둔다.
// 코드(html·js·css)는 새 판이 있으면 새 것을 쓰고, 사진·글꼴은 저장해 둔 것을 먼저 쓴다.
var VER = 'bn-v6';
var CORE = ['./', 'index.html', 'style.css', 'app.js', 'engine.js', 'online.js', 'data.js',
  'vendor/qrcode.js', 'vendor/inflate.js', 'img/index.js', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VER).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VER; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (/\.apk$/.test(url.pathname)) return;   // 앱 설치 파일은 저장해 두지 않는다
  var heavy = /\/(img|fonts)\//.test(url.pathname) && !/index\.js$/.test(url.pathname);
  if (heavy) {
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        if (res.ok) { var copy = res.clone(); caches.open(VER).then(function (c) { c.put(req, copy); }); }
        return res;
      });
    }));
    return;
  }
  e.respondWith(fetch(req).then(function (res) {
    if (res.ok) { var copy = res.clone(); caches.open(VER).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || caches.match('index.html'); });
  }));
});
