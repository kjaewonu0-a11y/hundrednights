// 백 개의 밤 웹판: 한 번 받은 파일은 다시 받지 않게 저장해 둔다.
// 코드(html·js·css)는 늘 새 것이 있는지 확인하고, 사진·글꼴은 저장해 둔 것을 먼저 쓴다.
var VER = 'bn-v9';       // 코드가 바뀔 때마다 올린다
var PIC = 'bn-pic-1';    // 사진·글꼴 저장소. 같은 이름의 사진을 다른 그림으로 바꿨을 때만 올린다 (코드 업데이트 때 사진을 다시 받지 않게)
// v2.0에서 그림을 바꾼 사진. 예전 저장분을 옮길 때 빼서 새로 받게 한다
var FRESH = 'p3-01/k_k15 p3-05/k_k1 p3-06/k_k19 p3-08/k_k10 p3-11/k_k3 p3-11/k_k8 p3-12/k_k5 p3-16/k_k3 p3-16/k_k9 p3-19/k_k22 p3-21/k_k1 p3-23/k_k24 p3-25/k_k1 p3-26/k_k1 p3-26/k_k6 p3-27/k_k3 p3-30/k_k10 p4-01/k_k1 p4-01/k_k17 p4-02/k_k17 p4-03/k_k9 p4-07/k_k2 p4-09/k_k2 p4-13/k_k8 p4-15/k_k6 p4-21/k_k3 p4-21/k_k6 p4-22/k_c07 p4-23/k_k1 p4-23/k_k2 p4-25/k_k17 p4-25/k_k27 p4-26/k_k6 p4-27/k_k10 p4-27/k_k3 p4-28/k_k11 p4-29/k_k20 p4-29/k_k4 p4-29/k_k7 p5-04/k_k18 p5-04/k_k2 p5-07/k_c3 p5-08/k_k17 p5-10/k_k16 p5-11/k_c21 p5-11/k_c26 p5-11/k_c3 p5-13/k_k17 p5-13/k_k22 p5-13/k_k7 p5-15/k_k3 p5-16/k_k25 p5-17/k_k8 p5-18/k_k3 p5-19/k_k16 p5-20/k_k16 p5-21/k_k2 p5-21/k_k4 p5-24/k_k8 p5-25/k_c22 p5-27/k_k18 p5-27/k_k25 p5-27/k_k8 p5-28/k_k11 p5-29/k_k1'.split(' ');
function fresh(path) { var m = path.match(/\/img\/(.+)\.webp$/); return !!m && FRESH.indexOf(m[1]) >= 0; }
var CORE = ['./', 'index.html', 'style.css', 'app.js', 'engine.js', 'online.js', 'data.js',
  'vendor/qrcode.js', 'vendor/inflate.js', 'img/index.js', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];
function heavy(path) { return /\/(img|fonts)\//.test(path) && !/index\.js$/.test(path); }

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VER).then(function (c) {
    return c.addAll(CORE.map(function (u) { return new Request(u, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

// 예전 저장소에 받아 둔 사진은 새 사진 저장소로 옮기고 지운다
function movePics(name) {
  return Promise.all([caches.open(name), caches.open(PIC)]).then(function (cs) {
    return cs[0].keys().then(function (reqs) {
      return Promise.all(reqs.filter(function (r) { var p = new URL(r.url).pathname; return heavy(p) && !fresh(p); }).map(function (r) {
        return cs[0].match(r).then(function (res) { return res && cs[1].put(r, res); });
      }));
    });
  }).catch(function () { /* 못 옮기면 다시 받으면 된다 */ }).then(function () { return caches.delete(name); });
}
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VER && k !== PIC && /^bn-/.test(k); }).map(function (k) { return /^bn-pic-/.test(k) ? caches.delete(k) : movePics(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (/\.apk$|version\.json$/.test(url.pathname)) return;   // 앱 설치 파일과 버전 표시는 저장해 두지 않는다
  if (heavy(url.pathname)) {
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || (fresh(url.pathname) ? fetch(req.url, { cache: 'no-cache' }) : fetch(req)).then(function (res) {   // 바뀐 사진은 브라우저가 들고 있던 옛 파일 말고 새로
        if (res.ok && res.status === 200) { var copy = res.clone(); caches.open(PIC).then(function (c) { return c.put(req, copy); }).catch(function () { /* 저장 공간 부족 */ }); }
        return res;
      });
    }));
    return;
  }
  // 'no-cache': 브라우저가 10분 동안 들고 있는 옛 파일 대신, 바뀌었는지 서버에 물어본다
  e.respondWith(fetch(req.mode === 'navigate' ? req.url : req, { cache: 'no-cache' }).then(function (res) {
    if (res.ok) { var copy = res.clone(); caches.open(VER).then(function (c) { return c.put(req, copy); }).catch(function () { /* ignore */ }); }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || caches.match('index.html'); });
  }));
});
