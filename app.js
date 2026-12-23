/* 백 개의 밤 — UI: launcher (in app), host page, player page. */
(function () {
  'use strict';

  var E = window.TNEngine;
  var PN = E.PHASE_NAME;
  var IN_APP = !!window.Android;
  var ON_HTTP = /^https?:$/.test(location.protocol);
  var QS = parseQuery(location.search);
  var HOST_TOKEN = QS.host || '';
  var HASH = parseQuery(location.hash.replace(/^#/, ''));
  // 웹판이 올라가 있는 주소: 앱에서 연 인터넷 방의 초대 링크도 여기로 보낸다.
  var PAGES_URL = 'https://kjaewonu0-a11y.github.io/hundrednights/';
  var APK_URL = PAGES_URL + 'hundrednights.apk';   // 늘 최신 앱
  // 앱 안의 인터넷 방: 앱 첫 화면(file://) 그대로, 해시(#net=online&...)로 방장/참가자를 구분한다.
  var APP_NET = IN_APP && !ON_HTTP && !!window.TNOnline && HASH.net === 'online' &&
    (HASH.host === '1' || window.TNOnline.isCode(window.TNOnline.cleanCode(HASH.join || '')));
  var NET = ON_HTTP || APP_NET;   // 방에 연결된 페이지 (앱 첫 화면이 아님)
  var IS_HOST = (ON_HTTP && !!HOST_TOKEN) || (APP_NET && HASH.host === '1');
  // 인터넷 방(공개 중계): 웹판(GitHub Pages 등)과 앱 안의 인터넷 방. 같은 와이파이 방식은 그대로.
  var WEB = !!window.TNOnline && ((ON_HTTP && !IN_APP && (location.protocol === 'https:' || QS.web === '1')) || APP_NET);
  var JOIN_CODE = WEB && !IS_HOST ? validCode(HASH.join) : '';
  var ROOM_CODE = WEB && IS_HOST ? (validCode(HASH.room) || validCode(lsGet('tn.room'))) : '';
  var APP_VER = '2.0', APP_CODE = 10;
  // 사건 글은 각자 기기에 든 것을 쓰므로, 방장과 판이 다르면 서로 다른 글이 보인다. 그래서 데이터의 지문을 주고받아 알려 준다.
  var DATA_VER = (function (t) { var h = 0x811c9dc5; for (var i = 0; i < t.length; i += 7) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36) + t.length.toString(36); })(window.TN_DATA || '');
  // 배포 직후에는 브라우저가 옛 파일과 새 파일을 섞어 받을 수 있다. 그럴 땐 한 번만 다시 연다.
  if (!IN_APP && (E.VERSION !== APP_VER || (window.TNOnline && window.TNOnline.version !== APP_VER))) {
    try { if (sessionStorage.getItem('tn.mix') !== APP_VER) { sessionStorage.setItem('tn.mix', APP_VER); location.reload(); return; } } catch (e) { /* ignore */ }
  }
  var DATA = decodeData(window.TN_DATA);
  var SC = DATA.scenarios;
  var ORDER = DATA.order;
  function scenariosFor(n) { return ORDER.filter(function (sid) { return SC[sid].players === n; }); }
  function playedMap() { return lsGet('tn.played') || {}; }
  var DEFAULT_PORT = 8730;
  var CLUE_PHASES = { intro: 1, inv1: 1, disc1: 1, event: 1, inv2: 1, disc2: 1 };
  var READY_LABEL = {
    lobby: '준비됐어요', prologue: '다 읽었어요', select: '이 캐릭터로 정할게요', brief: '다 읽었어요', intro: '소개를 마쳤어요',
    inv1: '조사를 마쳤어요', disc1: '토론을 마쳤어요', event: '확인했어요', inv2: '조사를 마쳤어요', disc2: '투표하러 가기', result: '사건의 진상 보기'
  };

  // ----------------------------------------------------------------- utils
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }
  function fmt(s) {
    return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
  }
  function arr(x) { return x == null ? [] : (Array.isArray(x) ? x : [x]); }
  function paras(x) { return arr(x).map(function (p) { return '<p>' + fmt(p) + '</p>'; }).join(''); }
  function ul(x, cls) { return '<ul class="' + (cls || 'bul') + '">' + arr(x).map(function (p) { return '<li>' + fmt(p) + '</li>'; }).join('') + '</ul>'; }
  function $(sel, el) { return (el || document).querySelector(sel); }
  function parseQuery(q) {
    var o = {};
    (q || '').replace(/^\?/, '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      try { o[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1)); } catch (e) { /* ignore */ }
    });
    return o;
  }
  function lsKey(k) { return (QS.slot ? 's' + QS.slot + ':' : '') + k; }   // ?slot= : 한 브라우저에서 여러 명 시험할 때만
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(lsKey(k))); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(lsKey(k), JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } }
  function lsDel(k) { try { localStorage.removeItem(lsKey(k)); } catch (e) { /* ignore */ } }
  function validCode(c) {
    if (!window.TNOnline) return '';
    c = window.TNOnline.cleanCode(c);
    return window.TNOnline.isCode(c) ? c : '';
  }
  function webUrl(query, hash, forInvite) {
    if (APP_NET || (IN_APP && !ON_HTTP)) {   // 앱 첫 화면(file://)은 ?쿼리를 못 쓰니 해시에 담는다
      var h = ['net=online'];
      if (query === 'host=online') h.push('host=1'); else if (query) h.push(query);
      if (hash) h.push(hash);
      return location.pathname + (query || hash ? '#' + h.join('&') : '#home');
    }
    var q = [];
    if (query) q.push(query);
    ['web', 'broker'].concat(forInvite ? [] : ['slot']).forEach(function (k) { if (QS[k] != null) q.push(k + '=' + encodeURIComponent(QS[k])); });
    return location.pathname + (q.length ? '?' + q.join('&') : '') + (hash ? '#' + hash : '');
  }
  function inviteUrl() {
    if (IN_APP || location.protocol === 'file:') return PAGES_URL + '#join=' + ROOM_CODE;
    return location.origin + webUrl('', 'join=' + ROOM_CODE, true);
  }
  // 앱 첫 화면(file://)에서 해시만 바꿔 다시 연다 (해시만 바뀌면 페이지가 새로 뜨지 않으니 reload)
  function appNav(url) {
    try { location.replace(url); } catch (e) { /* ignore */ }
    setTimeout(function () { location.reload(); }, 30);
  }
  function webGo(url) { if (IN_APP && !ON_HTTP) appNav(url); else location.href = url; }
  function goWebHome() {
    S.stopped = true;
    if (ws) { ws.__dead = true; try { ws.close(); } catch (e) { /* ignore */ } }
    webGo(webUrl('', ''));
  }
  function netReady() {
    if (window.crypto && window.crypto.subtle && window.TNOnline) return true;
    modalAlert('인터넷 방을 쓸 수 없어요', '이 폰의 웹 화면 구성요소가 오래됐어요. Play 스토어에서 "Android System WebView"와 Chrome을 업데이트하거나, 브라우저에서 ' + PAGES_URL + ' 로 열어 주세요.');
    return false;
  }
  function startOnline() {   // 앱에서 인터넷 방 만들기
    if (!netReady()) return;
    var saved = lsGet('tn.host') ? validCode(lsGet('tn.room')) : '';
    var code = saved || window.TNOnline.newCode();
    lsSet('tn.room', code);
    if (IN_APP) window.Android.discover(false);
    appNav(webUrl('host=online', 'room=' + code));
  }
  function copyText(t, okMsg) {
    function ok() { toast(okMsg || '복사했어요'); }
    function fallback() {
      var a = document.createElement('textarea');
      a.value = t; a.setAttribute('readonly', ''); a.style.position = 'fixed'; a.style.top = '0'; a.style.opacity = '0';
      document.body.appendChild(a); a.select();
      var done = false;
      try { a.setSelectionRange(0, t.length); done = document.execCommand('copy'); } catch (e) { /* ignore */ }
      a.remove();
      if (done) ok(); else toast('자동 복사가 안 돼요. 길게 눌러 복사해 주세요: ' + t, 5000);
    }
    try { if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(t).then(ok, fallback); return; } } catch (e) { /* ignore */ }
    fallback();
  }
  function shareInvite() {
    var url = inviteUrl(), text = '백 개의 밤 같이 해요! 방 코드 ' + ROOM_CODE;
    if (navigator.share) {
      navigator.share({ title: '백 개의 밤', text: text, url: url }).catch(function (e) {
        if (!e || e.name !== 'AbortError') copyText(text + '\n' + url, '초대 링크를 복사했어요. 카톡 등에 붙여 넣어 보내세요');
      });
      return;
    }
    copyText(text + '\n' + url, '초대 링크를 복사했어요. 카톡 등에 붙여 넣어 보내세요');
  }
  var NO_NET = '중계 서버에 닿지 않아요. 와이파이를 바꾸거나 모바일 데이터를 켜 보세요.';   // 학교·회사 와이파이가 막는 일이 잦다
  function hostNetText() {
    if (WEB && S.downAt && Date.now() - S.downAt > 10000) return NO_NET;
    return WEB && H && H.ws && H.ws.readyState === 0 ? '방을 인터넷에 여는 중이에요' : '게임 서버에 다시 연결하는 중이에요';
  }
  function findText() {
    var f = S.find;
    if (!f) return '방장에게 연결하고 있어요.';
    if (f.st === 'net') return NO_NET + ' 계속 다시 시도하고 있어요.';
    if (f.st === 'none') return '방 코드 ' + JOIN_CODE + '인 방을 찾지 못했어요. 코드가 맞는지, 방장이 방 화면을 켜 두었는지 확인해 주세요. 계속 다시 시도하고 있어요.';
    if (f.st === 'away' || f.st === 'waiting') return '방장이 잠시 자리를 비운 것 같아요. 방장이 돌아오면 자동으로 들어가요.';
    return '방장에게 연결하고 있어요.';
  }
  function rid(n) {
    var a = new Uint8Array(n), abc = 'abcdefghijkmnpqrstuvwxyz23456789', s = '';
    (window.crypto || window.msCrypto).getRandomValues(a);
    for (var i = 0; i < n; i++) s += abc[a[i] % abc.length];
    return s;
  }
  function vibrate(ms) {
    try {
      if (IN_APP && window.Android.vibrate) window.Android.vibrate(ms);
      else if (navigator.vibrate) navigator.vibrate(ms);
    } catch (e) { /* not supported */ }
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtTime(sec) { return pad2(Math.floor(sec / 60)) + ':' + pad2(sec % 60); }
  function clock(t) { var d = new Date(t - (S.offset || 0)); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function decodeData(b64) {
    var rawLen = 0;
    if (b64.slice(0, 3) === 'z1:') {
      var k = b64.indexOf(':', 3);
      rawLen = +b64.slice(3, k);
      b64 = b64.slice(k + 1);
    }
    var bin = atob(b64), out = new Uint8Array(bin.length), x = 0x2545F491;
    for (var i = 0; i < bin.length; i++) {
      x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
      out[i] = bin.charCodeAt(i) ^ (x & 255);
    }
    if (rawLen) {
      var raw = new Uint8Array(rawLen);
      window.TNInflate(out, raw);
      out = raw;
    }
    return JSON.parse(new TextDecoder('utf-8').decode(out));
  }

  // ----------------------------------------------------------------- state
  var S = {
    screen: null, view: null, tab: 'main', clueTab: 'all', endTab: 'truth',
    conn: 'idle', offset: 0, rooms: {}, discovery: '', me: null, err: '',
    takeoverList: null, stopped: false, timerDoneSeq: -1, voteDraft: null, voteEdit: false,
    probeId: null, probeAddr: null, probing: false, gid: null
  };
  var modals = [];

  // ----------------------------------------------------------------- data helpers
  function curSc() { return S.view ? SC[S.view.sid] : null; }

  // Optional photos (img/index.js → window.TN_IMG). Missing entries fall back to text-only layouts.
  var IMGX = (typeof window !== 'undefined' && window.TN_IMG) || {};
  function imgSrc(sid, kind, id) {
    var e = IMGX[sid];
    if (!e) return '';
    if (kind === 'cover') return e.cover ? 'img/' + sid + '/cover.' + (e.ext || 'webp') : '';
    var list = kind === 'char' ? e.chars : kind === 'clue' ? e.clues : e.locs;
    if (!list || list.indexOf(id) < 0) return '';
    return 'img/' + sid + '/' + (kind === 'char' ? 'c_' : kind === 'clue' ? 'k_' : 'l_') + id + '.' + (e.ext || 'webp');
  }
  // 전체 화면 사진: 두 손가락으로 벌리기, 두 번 누르기, 휠(Ctrl+스크롤 포함), +/− 단추로 확대하고 끌어서 움직인다.
  function openPhoto(src, alt) {
    if (!src) return;
    closePhoto();
    var el = document.createElement('div'), MAX = 6;
    el.className = 'pz';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', '사진 크게 보기');
    el.innerHTML = '<img class="pz-img" src="' + esc(src) + '" alt="' + esc(alt || '') + '" draggable="false">' +
      '<button class="pz-b pz-x" data-z="x" aria-label="닫기">' + ic('x', 28) + '</button>' +
      (alt ? '<div class="pz-t serif">' + esc(alt) + '</div>' : '') +
      '<div class="pz-bar"><button class="pz-b" data-z="-" aria-label="작게">' + ic('minus', 26) + '</button><span class="pz-n">1배</span><button class="pz-b" data-z="+" aria-label="크게">' + ic('plus', 26) + '</button></div>' +
      (lsGet('tn.pz') ? '' : '<div class="pz-hint">' + (window.matchMedia && matchMedia('(pointer: coarse)').matches ? '두 손가락으로 벌리거나 두 번 누르면 커져요' : 'Ctrl+스크롤이나 더블클릭으로 확대하고, 끌어서 움직여요') + '</div>');
    var img = el.querySelector('.pz-img'), num = el.querySelector('.pz-n'), hint = el.querySelector('.pz-hint');
    var s = 1, x = 0, y = 0, pts = {}, d0 = 0, s0 = 1, last = null, down = null, tapAt = 0, tapX = 0, tapY = 0;
    function ids() { return Object.keys(pts); }
    function mid(p) { var r = el.getBoundingClientRect(); return { x: p.x - r.left - r.width / 2, y: p.y - r.top - r.height / 2 }; }   // 화면 가운데 기준 좌표
    function show(anim) {
      var mx = Math.max(0, (img.offsetWidth * s - el.clientWidth) / 2), my = Math.max(0, (img.offsetHeight * s - el.clientHeight) / 2);
      x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y));
      img.style.transition = anim ? 'transform .2s ease' : 'none';
      img.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')';
      num.textContent = (Math.round(s * 10) / 10) + '배';
      el.classList.toggle('big', s > 1.01);
    }
    function zoom(to, p, anim) {   // p: 확대의 중심
      to = Math.max(1, Math.min(MAX, to));
      if (to > 1.01 && hint) { hint.remove(); hint = null; lsSet('tn.pz', 1); }
      x = p.x - (p.x - x) * to / s; y = p.y - (p.y - y) * to / s; s = to;
      show(anim);
    }
    function two() { var k = ids(), a = pts[k[0]], b = pts[k[1]]; return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), c: mid({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }) }; }
    el.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('.pz-b')) return;
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (x1) { /* 옛 브라우저 */ }
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (ids().length === 1) { down = { x: e.clientX, y: e.clientY, t: Date.now(), on: e.target === img || inImg(e) }; last = down; }
      else if (ids().length === 2) { var t = two(); d0 = t.d; s0 = s; last = t.c; down = null; }
    });
    function inImg(e) { var r = img.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; }
    el.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var n = ids().length;
      if (n === 2) { var t = two(); x += t.c.x - last.x; y += t.c.y - last.y; last = t.c; zoom(s0 * t.d / d0, t.c, false); }
      else if (n === 1 && last) { if (s > 1.01) { x += e.clientX - last.x; y += e.clientY - last.y; show(false); } last = { x: e.clientX, y: e.clientY }; }
    });
    function up(e) {
      if (!pts[e.pointerId]) return;
      delete pts[e.pointerId];
      var k = ids();
      if (k.length === 1) { last = pts[k[0]]; down = null; return; }
      if (k.length || !down || e.type === 'pointercancel') { down = null; return; }
      var dx = e.clientX - down.x, dy = e.clientY - down.y, d = down; down = null;
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {   // 톡 누름
        if (!d.on && s <= 1.01) { closePhoto(); return; }
        if (Date.now() - tapAt < 320 && Math.abs(e.clientX - tapX) < 40 && Math.abs(e.clientY - tapY) < 40) { tapAt = 0; zoom(s > 1.01 ? 1 : 2.5, mid({ x: e.clientX, y: e.clientY }), true); return; }
        tapAt = Date.now(); tapX = e.clientX; tapY = e.clientY;
      } else if (s <= 1.01 && dy > 90 && dy > Math.abs(dx) * 1.6) closePhoto();   // 아래로 쓸어내리면 닫힌다
    }
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', function (e) {
      e.preventDefault();
      var dy = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      zoom(s * Math.exp(-dy * (e.ctrlKey && Math.abs(dy) < 40 ? 0.01 : 0.0025)), mid({ x: e.clientX, y: e.clientY }), false);
    }, { passive: false });
    ['gesturestart', 'touchmove'].forEach(function (n) { el.addEventListener(n, function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false }); });   // 페이지 자체가 확대되지 않게
    el.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-z]') : null;
      if (!b) return;
      var z = b.getAttribute('data-z');
      if (z === 'x') closePhoto(); else zoom(z === '+' ? s * 1.5 : s / 1.5, { x: 0, y: 0 }, true);
    });
    document.body.appendChild(el);
    el.querySelector('.pz-x').focus();
  }

  // ---------------------------------------------------------------- READER ("자세히 읽기")
  // Shows any part of the screen as plain text in a full-screen view with adjustable letter size and copy.
  var READ_FS = [15, 17, 19, 22, 26];
  function readFs() { var v = lsGet('tn.readfs'), i = +v; return v == null || isNaN(i) || i < 0 || i >= READ_FS.length ? 2 : i; }
  function plainText(el) {
    if (!el) return '';
    var box = document.createElement('div');
    box.style.cssText = 'position:absolute;left:-10000px;top:0;width:640px;white-space:normal';
    var c = el.cloneNode(true);
    var drop = c.querySelectorAll('button, img, svg, input, textarea, select, .no-read, .clue-ph, .tab-n');
    for (var i = 0; i < drop.length; i++) drop[i].parentNode.removeChild(drop[i]);
    box.appendChild(c);
    document.body.appendChild(box);
    var t = box.innerText || box.textContent || '';
    document.body.removeChild(box);
    return t.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  function openReader(title, text) {
    if (!text) { toast('읽을 내용이 없어요.'); return; }
    closeReader();
    var el = document.createElement('div');
    el.className = 'reader';
    el.setAttribute('role', 'dialog');
    el.innerHTML = '<div class="reader-bar"><div class="reader-t">' + esc(title || '자세히 읽기') + '</div>' +
      '<button class="reader-b" data-rd="-" aria-label="글자 작게">가−</button><button class="reader-b" data-rd="+" aria-label="글자 크게">가+</button>' +
      '<button class="reader-b" data-rd="copy">복사</button><button class="reader-b x" data-rd="close" aria-label="닫기">×</button></div>' +
      '<div class="reader-body"></div>';
    var body = el.querySelector('.reader-body');
    body.textContent = text;
    body.style.fontSize = READ_FS[readFs()] + 'px';
    el.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-rd]') : null;
      if (!b) return;
      var a = b.getAttribute('data-rd'), i = readFs();
      if (a === 'close') closeReader();
      else if (a === '+' || a === '-') { i = Math.max(0, Math.min(READ_FS.length - 1, i + (a === '+' ? 1 : -1))); lsSet('tn.readfs', String(i)); body.style.fontSize = READ_FS[i] + 'px'; }
      else if (a === 'copy') copyText(text);
    });
    document.body.appendChild(el);
  }
  function closeReader() { var r = document.querySelector('.reader'); if (r) { r.parentNode.removeChild(r); return true; } return false; }
  function readGame() {
    var v = S.view; if (!v) return;
    var tab = document.querySelector('#g-tabs .tab.on');
    openReader(PN[v.phase] + (tab ? ' · ' + plainText(tab) : ''), plainText(document.getElementById('g-main')));
  }
  function readModal() {
    var top = modals[modals.length - 1];
    if (!top) return;
    var paper = top.el.querySelector('.paper') || top.el.querySelector('.sheet-m');
    var h = top.el.querySelector('.paper-t') || top.el.querySelector('h3');
    openReader(h ? plainText(h) : '자세히 읽기', plainText(paper));
  }
  function imgTag(src, cls, alt) {
    return src ? '<img class="' + cls + '" src="' + esc(src) + '" alt="' + esc(alt || '') + '" loading="lazy" decoding="async" onerror="this.remove()">' : '';
  }
  function viewSid() { return S.view ? S.view.sid : ''; }
  function clueOf(cid) {
    var sc = curSc(), c = sc && sc.clues[cid];
    return c || { title: '이 버전에 없는 단서', text: '방장과 버전이 달라서 내용을 볼 수 없어요. 앱을 업데이트하거나 페이지를 새로 열어 주세요.' };
  }
  function ig(name) { return E.josa(name, '이/가'); }
  function chOf(cid) {
    var sc = curSc();
    if (!sc) return null;
    for (var i = 0; i < sc.chars.length; i++) if (sc.chars[i].id === cid) return sc.chars[i];
    return null;
  }
  function plOf(pid) {
    if (!S.view) return null;
    for (var i = 0; i < S.view.players.length; i++) if (S.view.players[i].pid === pid) return S.view.players[i];
    return null;
  }
  function plByChar(cid) {
    if (!S.view) return null;
    for (var i = 0; i < S.view.players.length; i++) if (S.view.players[i].cid === cid) return S.view.players[i];
    return null;
  }
  function whoShort(pid) {
    var p = plOf(pid);
    if (!p) return '누군가';
    var c = chOf(p.cid);
    return c ? c.name : p.name;
  }
  function who(pid) {
    var p = plOf(pid);
    if (!p) return '누군가';
    var c = chOf(p.cid);
    return c ? c.name + '(' + p.name + ')' : p.name;
  }
  function locOf(lid) {
    var sc = curSc();
    for (var i = 0; i < sc.locs.length; i++) if (sc.locs[i].id === lid) return sc.locs[i];
    return null;
  }
  function clueSource(cid) {
    var sc = curSc();
    for (var i = 0; i < sc.locs.length; i++) if (sc.locs[i].clues.indexOf(cid) >= 0) return sc.locs[i].name;
    for (i = 0; i < sc.chars.length; i++) if ((sc.chars[i].start || []).indexOf(cid) >= 0) return sc.chars[i].name + '의 소지품';
    return '새로운 사실';
  }
  function phaseAt(ph) { return E.phaseIndex(ph); }
  function reached(ph) { return S.view && phaseAt(S.view.phase) >= phaseAt(ph); }
  function publicFacts() {
    var sc = curSc(), f = arr(sc.facts).slice();
    if (reached('event') && sc.event && sc.event.facts) f = f.concat(sc.event.facts);
    return f;
  }

  // ----------------------------------------------------------------- actions
  // 참가자의 동작은 방장 기기까지 갔다 와야 결과가 보인다(인터넷 방은 0.5~1초).
  // 그동안 누른 단추에 '보내는 중' 표시를 하고, 같은 동작이 두 번 가지 않게 한다. 방장은 처리한 번호(ack)를 돌려준다.
  var SENT_MS = 6000, actN = 0, sent = [], chatOut = [], chatLate = null, SRC_KEYS = ['c', 'l', 'i', 'pid'];
  function act(m) {   // 보냈으면 true
    if (S.view) { m.ph = S.view.phase; if (m.t === 'inv') m.pk = S.view.me.picks; }   // 누를 때 보고 있던 단계와 남은 기회
    if (IS_HOST) return !staleAct('p0', m) && hostAct('p0', m, null);
    var now = Date.now(), quiet = m.t === 'chat' || m.t === 'played' || m.t === 'fcode';
    var key = m.t + '|' + (m.t === 'pub' || m.t === 'show' || m.t === 'give' ? m.c + '|' + (m.to || '') : '');
    if (!quiet && sent.some(function (s) { return s.key === key && now - s.at < SENT_MS; })) return false;
    m.n = actN = Math.max(actN + 1, now);
    if (!wsSend(m)) { toast('연결 중이에요. 잠시 후 다시 눌러 주세요.'); return false; }
    if (!quiet) { sent.push({ key: key, n: m.n, at: now, src: S.src }); markSent(); setTimeout(sentLate, SENT_MS + 50); }
    return true;
  }
  function gotAck(n) {   // 예전 버전 방장은 번호를 주지 않으니, 화면이 새로 오면 답이 온 것으로 본다
    var a = typeof n === 'number' ? n : Infinity;
    if (sent.length) sent = sent.filter(function (s) { return s.n > a; });
  }
  function sentLate() {
    var now = Date.now(), n = sent.length;
    sent = sent.filter(function (s) { return now - s.at < SENT_MS; });
    if (sent.length === n) return;
    markSent();
    toast('방장 기기에서 답이 없어요. 한 번 더 눌러 주세요.');
  }
  function markSent() {
    var on = [], i, was = document.querySelectorAll('.sending');
    sent.forEach(function (s) {
      if (!s.src) return;
      var els = document.querySelectorAll('[data-act="' + s.src.act + '"]');
      for (i = 0; i < els.length; i++) if (SRC_KEYS.every(function (k) { return (els[i].getAttribute('data-' + k) || '') === s.src[k]; })) on.push(els[i]);
    });
    for (i = 0; i < was.length; i++) if (on.indexOf(was[i]) < 0) { was[i].classList.remove('sending'); was[i].removeAttribute('aria-busy'); }
    on.forEach(function (el) { el.classList.add('sending'); el.setAttribute('aria-busy', 'true'); });
  }

  // ================================================================= LAUNCHER (inside the app)
  function checkUpdate() {   // 앱은 저절로 바뀌지 않으니, 사이트에 새 버전이 있으면 처음 화면에서 알려 준다
    if (!IN_APP || NET || !window.fetch) return;
    fetch(PAGES_URL + 'version.json?t=' + Date.now()).then(function (r) { return r.json(); }).then(function (j) {
      if (j && +j.code > APP_CODE) { S.newVer = String(j.v || '').slice(0, 12); if (S.screen === 'home') render(); }
    }).catch(function () { /* 인터넷이 없으면 넘어간다 */ });
  }
  function launcherBoot() {
    checkUpdate();
    S.screen = 'home';
    if (WEB && HASH.join) setTimeout(function () { toast('초대 링크의 방 코드가 올바르지 않아요. 코드를 직접 입력해 주세요.', 4000); }, 300);
    if (location.hash === '#neterror') {
      setTimeout(function () {
        modalAlert('방에 연결하지 못했어요', '방장 폰과 같은 와이파이(또는 방장 핫스팟)에 연결되어 있는지 확인해 주세요. 방장이 앱을 닫았을 수도 있어요.');
      }, 200);
      try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
    }
    render();
  }

  function startHosting() {
    if (WEB) {
      var saved = lsGet('tn.host') ? validCode(lsGet('tn.room')) : '';
      var code = saved || window.TNOnline.newCode();
      lsSet('tn.room', code);
      location.href = webUrl('host=online', 'room=' + code);
      return;
    }
    if (!IN_APP) { toast('방 만들기는 앱에서만 할 수 있어요.'); return; }
    var r;
    try { r = JSON.parse(window.Android.startHost()); } catch (e) { r = { error: String(e) }; }
    if (!r || r.error) { modalAlert('방을 만들지 못했어요', (r && r.error) || '알 수 없는 오류'); return; }
    location.href = 'http://127.0.0.1:' + r.port + '/?host=' + encodeURIComponent(r.token);
  }

  function openJoin() {
    if (WEB) {
      S.screen = 'join';
      render();
      setTimeout(function () { var i = $('#rcode'); if (i) i.focus(); }, 60);
      return;
    }
    S.screen = 'join';
    S.rooms = {};
    S.discovery = IN_APP ? 'searching' : 'unsupported';
    render();
    if (IN_APP) window.Android.discover(true);
  }

  window.__tnRoom = function (ip, port, infoStr) {
    var info = null;
    try { info = JSON.parse(infoStr); } catch (e) { return; }
    if (!info || info.app !== 'threenights') return;
    S.rooms[ip + ':' + port] = { ip: ip, port: port, info: info };
    if (S.screen === 'join') render();
  };
  window.__tnDiscovery = function (state) {
    S.discovery = state;
    if (S.screen === 'join') render();
  };
  window.__tnProbe = function (id, infoStr) {
    if (id !== S.probeId) return;
    S.probing = false;
    var info = null;
    try { info = JSON.parse(infoStr); } catch (e) { info = null; }
    if (info && info.app === 'threenights') goRoom(S.probeAddr.ip, S.probeAddr.port);
    else {
      render();
      modalAlert('방을 찾지 못했어요', '주소가 맞는지, 방장 폰과 같은 와이파이(또는 핫스팟)에 연결되어 있는지 확인해 주세요.');
    }
  };

  function joinWithCode(code) {
    if (IN_APP && !NET) {
      if (!netReady()) return;
      window.Android.discover(false);
      appNav(webUrl('', 'join=' + code));
      return;
    }
    JOIN_CODE = code;
    try { history.replaceState(null, '', webUrl('', 'join=' + code)); } catch (e) { /* ignore */ }
    clientBoot();
  }

  function goRoom(ip, port) {
    if (IN_APP) window.Android.discover(false);
    location.href = 'http://' + ip + ':' + port + '/';
  }

  function manualJoin(addr) {
    var a = String(addr || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    var m = a.match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{2,5}))?$/);
    if (!m) { toast('주소 형식을 확인해 주세요. 예: 192.168.0.23:8730'); return false; }
    var ip = m[1], port = +(m[2] || DEFAULT_PORT);
    if (IN_APP) {
      S.probing = true;
      S.probeId = rid(6);
      S.probeAddr = { ip: ip, port: port };
      render();
      window.Android.probe(ip, port, S.probeId);
    } else {
      goRoom(ip, port);
    }
    return true;
  }

  function logoSvg() {
    return '<svg class="logo" viewBox="0 0 120 60" aria-hidden="true">' +
      '<defs><mask id="cres"><rect width="120" height="60" fill="#fff"/><circle cx="28" cy="31" r="10" fill="#000"/></mask>' +
      '<mask id="half"><rect width="120" height="60" fill="#fff"/><rect x="40" y="0" width="20" height="60" fill="#000"/></mask></defs>' +
      '<circle cx="22" cy="34" r="10" fill="currentColor" mask="url(#cres)"/>' +
      '<circle cx="22" cy="34" r="10" fill="none" stroke="currentColor" stroke-opacity=".25"/>' +
      '<circle cx="60" cy="27" r="10" fill="currentColor" mask="url(#half)"/>' +
      '<circle cx="60" cy="27" r="10" fill="none" stroke="currentColor" stroke-opacity=".25"/>' +
      '<circle cx="98" cy="34" r="10" fill="currentColor"/>' +
      '<line x1="24" y1="54" x2="96" y2="54" stroke="currentColor" stroke-opacity=".55" stroke-width="1.2"/>' +
      '<circle cx="60" cy="8" r="1.6" fill="currentColor"/></svg>';
  }

  function screenHome() {
    var head = '<div class="launch-bg"></div><div class="launch-top"><h1 class="title serif">백 개의 밤</h1><p class="tagline">3~5명이 모여 범인을 찾는 머더미스터리<br>한 판에 약 1시간</p></div>';
    var mine = (IN_APP || WEB) && lsGet('tn.host') && validCode(lsGet('tn.room'));
    if (IN_APP && !NET) {
      return '<div class="launch' + (mine || S.newVer ? ' many' : '') + '">' + head +
        (S.newVer ? '<button class="btn app-new" data-act="ver-help">새 버전 ' + esc(S.newVer) + '이 나왔어요. 눌러서 업데이트</button>' : '') +
        '<div class="launch-btns">' +
        (mine ? duo('host-online', 'home', '하던 방으로 돌아가기', '진행 중인 인터넷 방을 이어서 해요', 'primary') : '') +
        duo(mine ? 'host-online-new' : 'host-online', 'globe', '인터넷으로 방 만들기', '멀리 있는 친구도, 아이폰도 함께해요', mine ? '' : 'primary') +
        duo('host', 'wifi', '같은 와이파이로 방 만들기', '한자리에 모여 인터넷 없이 해요') +
        duo('join', 'door', '방 참가하기', '방 코드를 넣거나 근처 방을 찾아요') + '</div>' + homeTiles() + '</div>';
    }
    return '<div class="launch">' + head + '<div class="launch-btns">' +
      (WEB && mine ? duo('host', 'home', '하던 방으로 돌아가기', '진행 중인 내 방을 이어서 해요', 'primary') : '') +
      (IN_APP || WEB ? duo(WEB && mine ? 'host-new' : 'host', 'plus', '방 만들기', '사건을 고르고 친구를 초대해요', WEB && mine ? '' : 'primary') : '') +
      duo('join', 'door', '방 참가하기', WEB ? '받은 방 코드 6자리를 입력해요' : '같은 와이파이의 방을 찾아요') + '</div>' +
      (WEB ? homeTiles() : '<div class="tiles"><button class="tile" data-act="rules">' + ic('help', 26) + '<span>게임 방법</span></button><button class="tile" data-act="disp"><b class="ga">가</b><span>글자 크기</span></button></div>') +
      (WEB ? (/iPhone|iPad|iPod/i.test(navigator.userAgent) ? '' : '<a class="link app-dl" href="' + APK_URL + '" download>안드로이드 앱 받기</a>')
        : '<p class="launch-foot">모두 <b>같은 와이파이</b>나 <b>한 사람의 핫스팟</b>에 연결해 주세요. 앱이 없는 사람은 방장 화면의 QR로 참가해요.</p>') +
      '</div>';
  }

  function screenJoin() {
    if (WEB) return '<div class="page">' + pageHead('방 참가하기') + codeForm() + '<p class="hint">초대 링크를 받았다면 링크를 누르기만 하면 돼요.</p></div>';
    var keys = Object.keys(S.rooms);
    var list = keys.map(function (k) {
      var r = S.rooms[k], i = r.info;
      return '<button class="room" data-act="room" data-ip="' + esc(r.ip) + '" data-port="' + r.port + '"><b class="room-t serif">' + esc(i.name) + '의 방</b>' +
        '<span class="room-s">' + esc(i.need) + '명 사건 「' + esc(i.title) + '」</span><span class="room-m">' + (i.open ? '기다리는 중 ' + i.have + '/' + i.need + '명' : '진행 중, 이어하기만 돼요') + '</span></button>';
    }).join('');
    var state = S.discovery === 'searching' || S.discovery === 'started'
      ? '<div class="searching"><span class="spin"></span>같은 와이파이에 있는 방을 찾는 중</div>'
      : S.discovery === 'failed' ? '<p class="muted">자동으로 찾을 수 없어요. 아래에 주소를 입력해 주세요.</p>' : '';
    return '<div class="page">' + pageHead('방 참가하기') + (IN_APP ? codeForm() : '') +
      '<section class="card"><h3>' + (IN_APP ? '같은 와이파이의 방' : '근처의 방') + '</h3>' + state + (list || '') +
      (IN_APP ? '<button class="btn wide" data-act="rescan">다시 찾기</button>' : '') + '</section>' +
      '<section class="card"><h3>주소로 참가</h3><p class="muted">방이 안 보이면 방장 화면에 있는 주소를 입력하세요.</p>' +
      '<form class="row" data-form="manual"><input id="addr" inputmode="decimal" autocomplete="off" placeholder="192.168.0.23:8730" aria-label="방 주소">' +
      '<button class="btn primary" type="submit" ' + (S.probing ? 'disabled' : '') + '>' + (S.probing ? '확인 중' : '참가') + '</button></form></section>' +
      '<p class="hint">앱이 없는 친구는 방장 화면의 QR 코드를 카메라로 찍으면 브라우저로 참가할 수 있어요.</p></div>';
  }

  // ---- first-timer walkthrough (generic, no case content) ----
  var TUT = [
    ['머더미스터리가 뭐예요?', '모두가 사건 속 인물이 되어 **대화와 단서로 범인을 찾는** 게임이에요. 범인도 여러분 중 한 명이에요. 범인의 목표는 끝까지 들키지 않는 것이에요.',
      '<circle cx="32" cy="26" r="12"/><path d="M14 54c3-10 10-15 18-15s15 5 18 15"/><path d="M22 24h20" stroke-width="5" stroke-linecap="round"/>'],
    ['나만 보는 캐릭터 정보', '캐릭터를 고르면 **나만 보는 시트**가 나와요. 나의 이야기, 그날 밤 행적, 숨기고 싶은 것, 미션이 적혀 있어요. 다른 사람에게 화면을 보여주지 마세요.',
      '<rect x="14" y="8" width="36" height="48" rx="4"/><path d="M22 20h20M22 28h20M22 36h12"/><circle cx="44" cy="46" r="6"/>'],
    ['말하기 규칙은 하나', '**범인만 거짓말을 할 수 있어요.** 나머지는 거짓말 금지예요. 대신 숨기거나 대답을 피하는 건 괜찮아요. 시트에 없는 사실은 지어내지 마세요.',
      '<path d="M10 14h44v26H30l-10 10V40H10z"/><path d="M22 27h4M30 27h4M38 27h4" stroke-linecap="round"/>'],
    ['조사하고 단서 나누기', '조사 때마다 **카드를 한 장씩 뽑아 순서**를 정해요. 숫자가 작은 사람부터 한 명씩 장소를 골라 **단서 카드**를 얻어요. 기회는 정해져 있어요. 단서는 모두에게 공개하거나, 한 사람에게만 보여주거나, 건네주거나, 숨길 수 있어요. 내 방은 내가 조사할 수 없어요.',
      '<circle cx="27" cy="27" r="14"/><path d="M37 37l15 15" stroke-width="5" stroke-linecap="round"/>'],
    ['토론은 이렇게', '**시간표를 맞춰 보세요.** 누가 언제 어디 있었는지 차례로 물어보고, 단서와 어긋나는 말, 앞뒤가 바뀌는 말을 찾으세요. 자기 미션도 잊지 마세요. 오른쪽 위 말풍선으로 채팅과 귓속말도 할 수 있어요.',
      '<circle cx="32" cy="32" r="22"/><path d="M32 18v14l10 6" stroke-linecap="round"/>'],
    ['투표하고 진상 보기', '마지막에 **범인이라고 생각하는 사람에게 투표**하고 추가 질문에 답해요. 범인을 맞히면 범인 아닌 사람들이, 못 맞히면 범인이 이겨요. 미션과 정답으로 개인 점수도 나와요.',
      '<rect x="12" y="30" width="40" height="24" rx="3"/><path d="M22 30V14h20v16"/><path d="M26 22l5 5 9-9" stroke-linecap="round"/>']
  ];
  function tutHtml(i) {
    var t = TUT[i], last = i === TUT.length - 1;
    var dots = TUT.map(function (_, j) { return '<i class="' + (j === i ? 'on' : '') + '"></i>'; }).join('');
    return '<div class="tut"><svg class="tut-ic" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round">' + t[2] + '</svg>' +
      '<h3 class="serif">' + esc(t[0]) + '</h3><p>' + fmt(t[1]) + '</p><div class="tut-dots" aria-label="' + TUT.length + '장 가운데 ' + (i + 1) + '번째">' + dots + '</div>' +
      '<div class="tut-btns">' + (i > 0 ? '<button class="btn" data-act="tut" data-i="' + (i - 1) + '">이전</button>' : '<button class="btn" data-act="modal-close">건너뛰기</button>') +
      (last ? '<button class="btn primary" data-act="modal-close">알겠어요</button>' : '<button class="btn primary" data-act="tut" data-i="' + (i + 1) + '">다음</button>') + '</div></div>';
  }
  function openTutorial() { lsSet('tn.tut', 1); openModal(tutHtml(0), 'tut-m'); }

  function rulesHtml() {
    return '<div class="rules">' +
      '<h3>준비</h3>' + ul(IN_APP && !APP_NET ? [
        '**인터넷 방**: 방장이 방을 만들고 초대 링크나 방 코드를 보내요. 앱이나 브라우저 어느 쪽으로든 들어올 수 있어요(아이폰 가능).',
        '**같은 와이파이 방**: 모두 같은 와이파이나 방장 폰의 핫스팟에 연결해요. 인터넷은 필요 없고, 앱이 없는 사람은 QR을 찍어 브라우저로 참가해요.',
        '방장은 게임이 끝날 때까지 이 앱을 켜 둔 채로 있어 주세요. 방장 폰이 게임을 진행해요.'
      ] : WEB ? [
        '방장이 방을 만들고 **초대 링크**나 **방 코드 6자리**를 보내요. 받은 사람은 링크를 누르거나 코드를 입력하면 들어와요.',
        '앱이 있는 사람도, 브라우저로 하는 사람도 같은 방에서 함께할 수 있어요(아이폰 가능).',
        '멀리 떨어져 있으면 단체 통화를 켜 두고 하는 걸 추천해요. 채팅과 귓속말도 돼요.',
        '방장은 게임이 끝날 때까지 방 화면을 켜 두세요. 잠깐 다른 앱에 다녀오는 건 괜찮아요. 방장이 돌아오면 이어져요.'
      ] : [
        '방장 한 명만 앱이 있으면 돼요. 나머지는 앱으로 참가하거나, 방장 화면의 QR을 찍어 브라우저로 참가해요.',
        '모두 **같은 와이파이**나 **방장 폰의 핫스팟**에 연결해 주세요. 인터넷은 필요 없어요.',
        '방장은 게임이 끝날 때까지 앱을 켜 둔 채로 있어 주세요. 화면은 자동으로 꺼지지 않아요.'
      ]) +
      '<h3>진행</h3>' + ul([
        '사건의 시작 → 캐릭터 선택 → 캐릭터 숙지 → 자기소개 → 1차 조사 → 1차 토론 → 새로운 사실 → 2차 조사 → 최종 토론 → 투표 → 진상 공개',
        '다음 단계로는 **모두가 준비를 눌러야** 넘어가요. 타이머는 권장 시간이에요.',
        '지금 어느 단계인지는 화면 왼쪽 위의 달을 누르면 볼 수 있어요.',
        '연결이 끊긴 사람이 있으면 기다리거나, **연결 끊긴 사람 기다리지 않기**를 눌러 넘어갈 수 있어요. 끊긴 사람은 다시 접속하면 그대로 이어져요.'
      ]) +
      '<h3>규칙</h3>' + ul([
        '플레이어 중 **한 명이 범인**이에요. 범인은 캐릭터 숙지 단계에서 알게 돼요.',
        '**범인만 거짓말을 할 수 있어요.** 나머지는 거짓말은 안 되지만, 숨기거나 대답을 피할 수는 있어요.',
        '캐릭터 정보에 없는 사실은 지어내지 마세요.',
        '다른 사람의 화면을 들여다보지 마세요.'
      ]) +
      '<h3>조사와 단서</h3>' + ul([
        '조사 단계마다 먼저 **카드를 한 장씩 뽑아 순서**를 정해요. 1번부터 한 명씩 한 곳을 골라 조사하고, 기회가 남은 사람끼리 같은 순서로 다시 돌아요.',
        '장소를 골라 조사하면 단서를 한 장 얻어요. 조사 기회는 정해져 있어요.',
        '내 차례가 오면 알림이 와요. 한 사람이 1분 넘게 고르지 않으면 다른 사람이 **차례 넘기기**를 누를 수 있어요.',
        '**그만 조사하기**를 누르면 그 단계의 남은 차례를 건너뛰어요. 1차 조사에서 남긴 기회는 2차 조사로 넘어가요.',
        '**자기 방·소지품은 직접 조사할 수 없어요.** 다른 사람이 찾아낼 수 있어요.',
        '얻은 단서는 모두에게 **공개**하거나, 한 사람에게만 **보여주거나**, **건네줄** 수 있어요. 숨겨 둘 수도 있어요.',
        '누가 어디서 단서를 얻었는지는 **기록**에 남아요.'
      ]) +
      '<h3>편하게 보기</h3>' + ul([
        '**사진**을 누르면 화면 가득 커져요. 두 손가락으로 벌리거나 두 번 누르면 더 크게 볼 수 있고, 컴퓨터에서는 Ctrl+스크롤로 확대해요.',
        '단서를 열고 옆으로 밀면 다음 단서로 넘어가요.',
        '위쪽 **가** 단추로 글자 크기를 바꿀 수 있어요.',
        '**인물** 화면에서 사람마다 메모를 남길 수 있어요. 메모는 나만 보여요.'
      ]) +
      '<h3>투표와 점수</h3>' + ul([
        '범인이라고 생각하는 사람에게 투표하고, 추가 질문에 답해요.',
        '최다 득표자가 범인으로 지목돼요. 동률이면 결선 투표, 결선도 동률이면 아무도 지목되지 않아요(범인 승리).',
        '각자의 미션과 추가 질문 정답으로 점수를 얻어요.'
      ]) + '</div>';
  }

  function screenRules() {
    return '<div class="page">' + pageHead('게임 방법') +
      '<button class="btn primary big" data-act="tut-open">그림으로 1분 만에 보기</button>' +
      '<section class="card rules-card">' + rulesHtml() + '</section></div>';
  }

  // ================================================================= CLIENT
  var ws = null, wsTimer = null, lastMsgAt = 0, backoff = 800;

  function clientBoot() {
    if (WEB) {
      S.find = null;
      window.TNOnline.onfind = function (st, sec) { S.find = { st: st, sec: sec }; if (S.screen === 'connecting') render(); else renderConn(); };
    }
    S.me = lsGet('tn.me') || {};
    if (!S.me.token) { S.me.token = rid(16); lsSet('tn.me', S.me); }
    S.screen = 'connecting';
    render();
    connect();
    document.addEventListener('visibilitychange', function () { if (!document.hidden) ensureConnected(); });
  }

  function connect() {
    if (S.stopped) return;
    clearTimeout(wsTimer);
    if (ws) { ws.__dead = true; try { ws.close(); } catch (e) { /* ignore */ } }
    var sock;
    try { sock = WEB ? window.TNOnline.clientSocket(JOIN_CODE) : new WebSocket('ws://' + location.host + '/ws'); } catch (e) { scheduleReconnect(); return; }
    ws = sock;
    S.conn = 'connecting';
    renderConn();
    sock.onopen = function () {
      if (sock.__dead) return;
      S.conn = 'open';
      S.find = null;
      backoff = 800;
      lastMsgAt = Date.now();
      hello();
      renderConn();
    };
    sock.onmessage = function (e) {
      if (sock.__dead) return;
      lastMsgAt = Date.now();
      var m;
      try { m = JSON.parse(e.data); } catch (x) { return; }
      onServerMsg(m);
    };
    sock.onclose = function () {
      if (sock.__dead) return;
      sock.__dead = true;
      S.conn = 'closed';
      renderConn();
      scheduleReconnect();
    };
    sock.onerror = function () { /* onclose follows */ };
  }

  function scheduleReconnect() {
    if (S.stopped) return;
    clearTimeout(wsTimer);
    wsTimer = setTimeout(connect, backoff);
    backoff = Math.min(Math.round(backoff * 1.6), 5000);
  }
  function ensureConnected() {
    if (S.stopped || IS_HOST || !NET || (WEB && !JOIN_CODE)) return;
    if (!ws || ws.readyState > 1 || ws.__dead) { backoff = 300; connect(); }
  }
  function watchdog() {
    if (IS_HOST || !NET || S.stopped || !ws || ws.readyState !== 1 || (WEB && !JOIN_CODE)) return;
    if (Date.now() - lastMsgAt > 15000) {
      ws.__dead = true;
      try { ws.close(); } catch (e) { /* ignore */ }
      S.conn = 'closed';
      renderConn();
      scheduleReconnect();
    }
  }
  function hello() { wsSend({ t: 'hello', token: S.me.token, name: S.me.name || '', v: APP_VER, dv: DATA_VER }); }
  function wsSend(m) {
    if (ws && ws.readyState === 1 && !ws.__dead) { ws.send(JSON.stringify(m)); return true; }
    return false;
  }

  function onServerMsg(m) {
    switch (m.t) {
      case 'view': onView(m); break;
      case 'hb': if (typeof m.now === 'number') S.offset = m.now - Date.now(); break;
      case 'who': hello(); break;
      case 'wait': S.screen = 'wait'; render(); break;
      case 'need_name': S.screen = 'name'; S.err = m.err || ''; render(); break;
      case 'takeover': S.screen = 'takeover'; S.takeoverList = m.list || []; render(); break;
      case 'reject': S.screen = 'rejected'; S.err = m.msg || ''; S.stopped = true; render(); break;
      case 'kicked': S.screen = 'kicked'; S.stopped = true; render(); break;
      case 'replaced': S.screen = 'replaced'; S.stopped = true; render(); break;
      case 'closed': S.screen = 'closedRoom'; S.stopped = true; render(); break;
      case 'err': if (typeof m.n === 'number') { gotAck(m.n); markSent(); chatBack(m.n); } toast(m.msg || '할 수 없는 동작이에요.'); break;
      default: onPrivate(m);
    }
  }

  // ================================================================= HOST
  var H = null;

  function lsWorks() { try { localStorage.setItem('tn.t', '1'); localStorage.removeItem('tn.t'); return true; } catch (e) { return false; } }
  function hostBoot() {
    if (WEB) {
      var shared = validCode(HASH.room);
      if (shared && !IN_APP && lsWorks() && validCode(lsGet('tn.room')) !== shared) { location.replace(webUrl('', 'join=' + shared)); return; }
      if (!ROOM_CODE) ROOM_CODE = window.TNOnline.newCode();
      lsSet('tn.room', ROOM_CODE);
      if (HASH.room !== ROOM_CODE) { try { history.replaceState(null, '', webUrl('host=online', 'room=' + ROOM_CODE)); } catch (e) { /* ignore */ } }
      window.TNOnline.onstate = function (st) {
        if (st === 'taken') {   // 같은 방을 다른 창에서 다시 열었다: 두 창이 서로 다른 진행을 보내지 않게 이 창은 물러난다
          H.closing = true; H.ready = false; clearTimeout(H.saveTimer); S.stopped = true; S.conn = 'closed'; closeAllModals();
          S.screen = 'hostTaken'; render(); return;
        }
        S.conn = st === 'down' ? 'connecting' : 'open'; renderConn();
      };
    }
    S.me = lsGet('tn.me') || {};
    if (!S.me.token) { S.me.token = rid(16); lsSet('tn.me', S.me); }
    H = { engine: new E.Engine(SC), ws: null, c2p: {}, p2c: {}, ack: {}, ready: false, saveTimer: null };
    var saved = lsGet('tn.host');
    if (saved && H.engine.load(saved)) {
      H.engine.s.players.forEach(function (p) { if (!p.host) p.on = false; });
      S.screen = 'resume';
    } else {
      H.engine.s = null;
      S.screen = 'setup';
      S.setupSid = firstUnplayed(3);
    }
    hostConnect();
    render();
    setInterval(function () {
      if (H.ready) hostRaw('B|' + JSON.stringify({ t: 'hb', now: Date.now() }));
    }, 4000);
    window.addEventListener('pagehide', hostSaveNow);
  }

  function hostConnect() {
    var sock;
    try {
      sock = WEB ? window.TNOnline.hostSocket(ROOM_CODE) : new WebSocket('ws://' + location.host + '/ws?role=host&token=' + encodeURIComponent(HOST_TOKEN));
    } catch (e) { setTimeout(hostConnect, 1500); return; }
    H.ws = sock;
    S.conn = 'connecting';
    sock.onopen = function () {
      S.conn = 'open';
      H.c2p = {};
      H.p2c = {};
      if (H.engine.s) H.engine.s.players.forEach(function (p) { if (!p.host) p.on = false; });
      if (H.ready) hostSync();
      else renderConn();
    };
    sock.onmessage = function (e) { hostOnRaw(e.data); };
    sock.onclose = function () {
      if (H.closing) return;
      S.conn = 'closed';
      renderConn();
      setTimeout(hostConnect, 1200);
    };
    sock.onerror = function () { /* onclose follows */ };
  }

  function hostRaw(s) { if (H.ws && H.ws.readyState === 1) H.ws.send(s); }
  function hostTo(conn, m) { hostRaw('T' + conn + '|' + JSON.stringify(m)); }

  function hostOnRaw(data) {
    var bar = data.indexOf('|');
    if (bar < 0) return;
    var kind = data.charAt(0), id = data.slice(1, bar), rest = data.slice(bar + 1);
    if (kind === 'J') {
      hostTo(id, H.ready ? { t: 'who' } : { t: 'wait' });
    } else if (kind === 'L') {
      var pid = H.c2p[id];
      delete H.c2p[id];
      if (pid && H.p2c[pid] === id) {
        delete H.p2c[pid];
        H.engine.detach(pid);
        hostSync();
      }
    } else if (kind === 'M') {
      var m;
      try { m = JSON.parse(rest); } catch (e) { return; }
      if (m && typeof m === 'object') hostOnMsg(id, m);
    }
  }

  function offlineList() {
    return H.engine.offline().map(function (q) { return { pid: q.pid, name: q.name, cid: q.cid }; });
  }

  function hostOnMsg(id, m) {
    var eng = H.engine;
    if (!H.ready) { hostTo(id, { t: 'wait' }); return; }
    if (m.t === 'hello') {
      var token = String(m.token || '').slice(0, 40);
      if (!token) return;
      var p = eng.byToken(token);
      if (p && p.host) { hostTo(id, { t: 'reject', msg: '방장 기기와 같은 브라우저 정보로 접속했어요. 다른 기기로 참가해 주세요.' }); return; }
      if (p) { p.old = m.dv !== DATA_VER; bind(id, p.pid); eng.attach(p.pid); hostSync(); return; }
      if (eng.s.phase === 'lobby') {
        if (!m.name) { hostTo(id, { t: 'need_name' }); return; }
        var r = eng.join(m.name, token);
        if (r.err) { hostTo(id, r.err.indexOf('가득') >= 0 ? { t: 'reject', msg: r.err } : { t: 'need_name', err: r.err }); return; }
        eng.player(r.pid).old = m.dv !== DATA_VER;
        bind(id, r.pid);
        hostSync();
        return;
      }
      hostTo(id, { t: 'takeover', list: offlineList() });
      return;
    }
    if (m.t === 'takeover') {
      var tr = eng.takeover(m.pid, String(m.token || '').slice(0, 40));
      if (tr.err) { hostTo(id, { t: 'err', msg: tr.err }); hostTo(id, { t: 'takeover', list: offlineList() }); return; }
      bind(id, tr.pid);
      hostSync();
      return;
    }
    var pid = H.c2p[id];
    if (!pid) { hostTo(id, { t: 'who' }); return; }
    if (typeof m.n === 'number') H.ack[pid] = m.n;
    if (staleAct(pid, m)) { hostSync(); return; }
    hostAct(pid, m, id);
  }
  // 느린 인터넷에서 단계나 차례가 넘어간 뒤에 도착한 동작은 버린다 (두 번 누른 '준비'가 다음 단계까지 넘기지 않게)
  var PH_ACTS = ['ready', 'skip', 'pick', 'randpick', 'draw', 'inv', 'stopinv', 'tskip', 'vote'];
  function staleAct(pid, m) {
    var s = H.engine.s;
    if (typeof m.ph !== 'string' || PH_ACTS.indexOf(m.t) < 0) return false;
    return m.ph !== s.phase || (m.t === 'inv' && typeof m.pk === 'number' && m.pk !== (s.picks[pid] || 0));
  }

  function bind(conn, pid) {
    var old = H.p2c[pid];
    if (old && old !== conn) {
      hostTo(old, { t: 'replaced' });
      hostRaw('K' + old + '|');
      delete H.c2p[old];
    }
    H.c2p[conn] = pid;
    H.p2c[pid] = conn;
  }

  function hostAct(pid, m, conn) {
    var r = H.engine.act(pid, m) || {};
    if (r.err) {
      if (pid === 'p0') toast(r.err);
      else if (conn) hostTo(conn, { t: 'err', msg: r.err, n: m.n });
    }
    if (r.kicked) {
      var c = H.p2c[r.kicked];
      if (c) {
        hostTo(c, { t: 'kicked' });
        hostRaw('K' + c + '|');
        delete H.c2p[c];
        delete H.p2c[r.kicked];
      }
    }
    hostSync();
    return !r.err;
  }

  var syncQueued = false;
  function hostSync() {
    if (syncQueued) return;
    syncQueued = true;
    Promise.resolve().then(function () { syncQueued = false; hostSyncNow(); });
  }
  function hostSyncNow() {
    var eng = H.engine;
    if (!eng.s || !H.ready) return;
    var out = eng.takeOutbox();
    eng.s.players.forEach(function (p) {
      if (p.host) return;
      var c = H.p2c[p.pid];
      if (c) { var pv = eng.viewFor(p.pid); pv.hv = APP_VER; pv.hd = DATA_VER; pv.ack = H.ack[p.pid] || 0; hostTo(c, pv); }
    });
    out.forEach(function (o) {
      if (o[0] === 'p0') return;
      var c = H.p2c[o[0]];
      if (c) hostTo(c, o[1]);
    });
    hostRaw('I|' + JSON.stringify(eng.roomInfo()));
    onView(eng.viewFor('p0'));
    out.forEach(function (o) { if (o[0] === 'p0') onPrivate(o[1]); });
    hostSave();
  }
  function hostSave() {
    clearTimeout(H.saveTimer);
    H.saveTimer = setTimeout(hostSaveNow, 300);
  }
  function hostSaveNow() {
    if (H && H.ready && H.engine.s) lsSet('tn.host', H.engine.s);
  }

  function firstUnplayed(n) {
    var list = scenariosFor(n), played = playedMap();
    for (var i = 0; i < list.length; i++) if (!played[list[i]]) return list[i];
    return list[0] || null;
  }

  function hostCreate(sid, name) {
    if (!sid || !SC[sid]) { toast('사건을 골라 주세요.'); return; }
    var n = E.cleanName(name);
    if (!n) { toast('이름을 입력해 주세요.'); return; }
    S.me.name = n;
    lsSet('tn.me', S.me);
    H.engine.newGame(sid, n, S.me.token);
    H.ready = true;
    S.screen = 'game';
    hostRaw('B|' + JSON.stringify({ t: 'who' }));
    hostSync();
  }
  function hostResume() {
    H.ready = true;
    S.screen = 'game';
    hostRaw('B|' + JSON.stringify({ t: 'who' }));
    hostSync();
  }
  function hostNewInstead() {
    lsDel('tn.host');
    H.engine.s = null;
    S.screen = 'setup';
    S.setupCount = 3;
    S.setupSid = firstUnplayed(3);
    render();
  }
  function hostCloseRoom() {
    hostRaw('B|' + JSON.stringify({ t: 'closed' }));
    lsDel('tn.host');
    H.ready = false;
    setTimeout(function () {
      if (WEB) {
        H.closing = true;
        try { H.ws.close(true); } catch (e) { /* ignore */ }
        lsDel('tn.room');
        setTimeout(function () { webGo(webUrl('', '')); }, 600);
      } else if (IN_APP) { window.Android.stopHost(); window.Android.goHome(); }
      else location.reload();
    }, 400);
  }
  function hostRestart() {
    H.engine.restart();
    hostSync();
  }

  function hostUrls() {
    var ips = [];
    if (IN_APP) {
      try { ips = (JSON.parse(window.Android.hostInfo() || '{}').ips) || []; } catch (e) { ips = []; }
    } else if (location.hostname !== '127.0.0.1' && location.hostname !== 'localhost') {
      ips = [location.hostname];
    } else {
      ips = [location.hostname];
    }
    var port = location.port || '80';
    return ips.map(function (ip) { return 'http://' + ip + ':' + port + '/'; });
  }

  function qrSvg(text) {
    if (!window.qrcode) return '';
    var q = window.qrcode(0, 'M');
    q.addData(text);
    q.make();
    var n = q.getModuleCount(), m = 3, d = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + (c + m) + ' ' + (r + m) + 'h1v1h-1z';
    var s = n + m * 2;
    return '<svg viewBox="0 0 ' + s + ' ' + s + '" shape-rendering="crispEdges" role="img" aria-label="참가용 QR 코드">' +
      '<rect width="' + s + '" height="' + s + '" fill="#fff"/><path d="' + d + '" fill="#111"/></svg>';
  }

  // 방장: 이 사건을 해 본 참가자 이름 (나는 빼고)
  function knownBy(sid) {
    if (!IS_HOST || !H || !H.engine.s) return [];
    return H.engine.s.players.filter(function (p) { return H.engine.knows(p, sid) || (p.host && playedMap()[sid]); }).map(function (p) { return p.name; });
  }
  function verHelp() {
    openModal('<h3>같은 버전으로 맞추기</h3>' + ul([
      '**브라우저로 하는 사람**: 페이지를 새로 열면 최신 버전이 돼요.',
      '**앱으로 하는 사람**: 아래 주소를 크롬 같은 브라우저에 붙여 넣어 받은 뒤, 지금 앱 위에 그대로 설치해요. 기록은 남아 있어요.'
    ]) + '<div class="addr" style="font-size:14px;word-break:break-all">' + esc(APK_URL) + '</div>' +
      '<button class="btn primary wide" data-act="copy-apk">앱 주소 복사</button><button class="btn ghost wide" data-act="modal-close">닫기</button>');
  }

  // 사건 한 줄: 제목과 분위기를 왼쪽에, 표지를 오른쪽에
  function scenCard(sid, act, selected) {
    var sc = SC[sid], played = playedMap()[sid], kb = act === 'scen-pick' ? knownBy(sid) : [], img = imgSrc(sid, 'cover');
    return '<button type="button" class="case ' + (selected ? 'on' : '') + '" data-act="' + act + '" data-sid="' + esc(sid) + '" aria-pressed="' + !!selected + '">' +
      '<span class="case-b"><b class="case-t serif">' + esc(sc.title) + '</b>' + (sc.genre ? '<span class="case-g">' + esc(sc.genre) + '</span>' : '') +
      '<span class="case-m">약 ' + esc(sc.minutes) + '분' + (kb.length ? ' <em>' + esc(kb.join(', ')) + '님이 해 봤어요</em>' : played ? ' <em>해 본 사건</em>' : '') + '</span></span>' +
      '<span class="case-img"' + (img ? ' style="background-image:url(\'' + img + '\')"' : '') + '><i>' + ic('check', 26) + '</i></span></button>';
  }

  function screenSetup() {
    var n = setupN(), all = scenariosFor(n), played = playedMap();
    var tabs = [3, 4, 5].map(function (c) {
      return '<button type="button" class="seg ' + (n === c ? 'on' : '') + '" data-act="setup-n" data-n="' + c + '"><b>' + c + '명</b><span>사건 ' + scenariosFor(c).length + '개</span></button>';
    }).join('');
    var left = all.filter(function (sid) { return !played[sid]; }).length;
    var list = S.setupFresh ? all.filter(function (sid) { return !played[sid] || sid === S.setupSid; }) : all;
    return '<form class="page setup" data-form="create">' + pageHead('방 만들기').replace('data-act="home"', IN_APP || WEB ? 'data-act="go-home"' : 'hidden') +
      '<label class="lab" for="hname">내 이름</label><input id="hname" maxlength="10" autocomplete="off" placeholder="다른 사람에게 보일 이름" value="' + esc(S.nameDraft != null ? S.nameDraft : S.me.name || '') + '">' +
      '<div class="lab">몇 명이서 하나요?</div><div class="segs">' + tabs + '</div>' +
      '<div class="lab">어떤 사건을 할까요?</div>' +
      (all.length > 3 ? '<div class="row2 tight"><button type="button" class="btn sm" data-act="setup-rand">' + ic('dice', 22) + '무작위로 고르기</button>' +
        '<button type="button" class="btn sm ' + (S.setupFresh ? 'done' : '') + '" data-act="setup-fresh">안 해 본 것만 ' + left + '개</button></div>' : '') +
      '<div class="cases">' + (list.map(function (sid) { return scenCard(sid, 'setup-sid', S.setupSid === sid); }).join('') ||
        '<p class="empty-msg">' + (all.length ? '모든 ' + n + '명 사건을 해 봤어요.' : n + '명 사건이 아직 없어요.') + '</p>') + '</div>' +
      '<div class="foot-bar" id="setup-foot">' + setupFoot(n) + '</div></form>';
  }

  function screenResume() {
    var s = H.engine.s, sc = SC[s.sid];
    return '<div class="page center">' + logoSvg() +
      '<section class="card"><h2>하던 게임이 있어요</h2><p class="big-t serif">' + esc(sc.title) + '</p><p class="muted">' + esc(sc.players) + '명 사건, ' + esc(PN[s.phase]) + ' 단계까지 했어요. 이어서 하면 다른 사람들도 자동으로 다시 연결돼요.</p>' +
      '<button class="btn primary big" data-act="resume">이어서 하기</button>' +
      '<button class="btn big" data-act="new-instead">새 게임 만들기</button></section></div>';
  }

  // ================================================================= shared: views & events
  function onView(v) {
    var prev = S.view;
    S.view = v;
    if (typeof v.now === 'number') S.offset = v.now - Date.now();
    if (S.screen !== 'game') S.screen = 'game';
    if (S.gid !== v.gid) {
      S.gid = v.gid;
      S.voteDraft = null;
      S.voteEdit = false;
      S.tab = 'main';
      if (prev) closeAllModals();   // 새 판으로 바뀌면 지난 판의 창은 닫는다
      prev = null;
    }
    if (!prev || prev.seq !== v.seq) onPhaseChange(prev, v);
    gotAck(v.ack);
    if (S.flipWait && v.draw && v.draw.mine != null) { S.flipSlot = v.draw.mine; S.flipUntil = Date.now() + 700; S.flipWait = false; }
    if (v.phase === 'result' || v.phase === 'end') markPlayed(v.sid);   // 방장만이 아니라 함께한 모두의 기기에 남긴다
    render();
    chatOnView(v);
    friendsOnView(v);
    playedOnView(v);
    nudge(v);
    keepAwake();
  }

  // 다른 사람이 모두 준비했는데 나만 안 했으면 한 번 알려 준다
  function nudge(v) {
    if (S.tab === 'main' && !document.hidden && !modals.length && v.phase !== 'vote') return;   // 이미 단추가 보인다
    if (S.nudged === v.gid + v.seq || myTurn(v) || !waitingOnMe(v)) return;
    S.nudged = v.gid + v.seq;
    toast('모두 나를 기다리고 있어요. 다 됐으면 진행 화면의 단추를 눌러 주세요.', 4500, function () { closeAllModals(); S.tab = 'main'; render(); });
  }
  function markPlayed(sid) { var pl = playedMap(); if (!pl[sid]) { pl[sid] = Date.now(); lsSet('tn.played', pl); } }
  // 대기실에서 내가 해 본 사건 목록을 한 번 알려 준다. 방장이 모두 안 해 본 사건을 고를 수 있다.
  function playedOnView(v) {
    if (v.phase !== 'lobby' || !v.feat || v.feat.indexOf('played') < 0) return;
    var key = v.gid + '|' + v.me.pid;
    if (S.plSent === key) return;
    S.plSent = key;
    act({ t: 'played', l: Object.keys(playedMap()) });
  }
  function verMismatch(v) { return !IS_HOST && v && v.hd !== DATA_VER; }

  function onPhaseChange(prev, v) {
    if (prev && v.seq > prev.seq) {
      vibrate(200);
      var si = stepIdx(v.phase);
      interstitial(PN[v.phase], v.phase === 'runoff' ? '표가 같아서 한 번 더 투표해요.' : si < 0 ? '' : STEPS[si][1], (si + 1) / STEPS.length);
    }
    S.tab = 'main';
    S.voteDraft = null;
    S.voteEdit = false;
    if (v.phase === 'end') S.endTab = 'truth';
    var left = v.dur ? v.t0 + v.dur * 60000 - (Date.now() + S.offset) : 1;
    S.timerDoneSeq = (!prev && left < 0) ? v.seq : -1;
    var main = document.getElementById('g-main');
    if (main) main.scrollTop = 0;
  }

  function onPrivate(m) {
    if (!curSc()) return;
    if (m.t === 'found') {
      vibrate(120);
      openClue(m.c, { fresh: true, note: '새로 찾은 단서' });
    } else if (m.t === 'shown') {
      vibrate(120);
      openClue(m.c, { fresh: true, note: ig(whoShort(m.from)) + ' 보여준 단서' });
    } else if (m.t === 'got') {
      vibrate(120);
      openClue(m.c, { fresh: true, note: m.from ? ig(whoShort(m.from)) + ' 건네준 단서' : '새로 얻은 단서' });
    } else if (m.t === 'myturn') {
      vibrate(160);
      toast('내 차례예요. 조사할 장소를 골라 주세요.', 4000, function () { S.tab = 'main'; render(); });
    } else if (m.t === 'pubbed') {
      var c = clueOf(m.c);
      toast(ig(whoShort(m.by)) + ' 「' + c.title + '」 단서를 공개했어요. 눌러서 보기', 5000, function () { openClue(m.c); });
    }
  }

  // ---- 웹판: 게임 중에는 폰 화면이 저절로 꺼지지 않게 한다. 방장 화면이 꺼지면 방 전체가 멈추기 때문이다.
  var wake = null, wakeAsk = false;
  function wakeOK() { return IN_APP || !!(navigator.wakeLock && navigator.wakeLock.request); }
  function keepAwake() {
    if (IN_APP || wake || wakeAsk || document.hidden || !wakeOK() || S.stopped) return;
    if (S.screen !== 'game' && !IS_HOST) return;
    wakeAsk = true;
    navigator.wakeLock.request('screen').then(function (l) {
      wakeAsk = false; wake = l;
      l.addEventListener('release', function () { if (wake === l) wake = null; });
    }, function () { wakeAsk = false; });
  }
  document.addEventListener('visibilitychange', keepAwake);

  // ================================================================= rendering
  function patch(el, html) {
    if (typeof el === 'string') el = $(el);
    if (el && el.__html !== html) {
      el.innerHTML = html;
      el.__html = html;
    }
  }
  function mount(html) {
    var app = $('#app');
    app.__game = false;
    patch(app, html);
  }

  function render() {
    applyTheme();
    switch (S.screen) {
      case 'home': mount(screenHome()); break;
      case 'join': mount(screenJoin()); break;
      case 'rules': mount(screenRules()); break;
      case 'friends': mount(screenFriends()); break;
      case 'setup': mount(screenSetup()); break;
      case 'resume': mount(screenResume()); break;
      case 'connecting': mount(WEB ? screenMsg(S.conn === 'open' ? '방에 들어가는 중…' : '방 ' + JOIN_CODE + ' 찾는 중…', S.conn === 'open' ? '방장 기기에 연결했어요.' : findText(), true, homeBtn()) : screenMsg('연결 중…', '방장 폰에 연결하고 있어요.', true)); break;
      case 'wait': mount(screenMsg('잠시만요', '방장이 방을 준비하고 있어요. 준비되면 자동으로 들어가요.', true)); break;
      case 'name': mount(screenName()); break;
      case 'takeover': mount(screenTakeover()); break;
      case 'rejected': mount(screenMsg('참가할 수 없어요', S.err, false, '<button class="btn primary big" data-act="reload">다시 시도</button>')); break;
      case 'kicked': mount(screenMsg('방에서 나왔어요', '방장이 대기실에서 내보냈어요.', false, '<button class="btn big" data-act="reload">다시 참가하기</button>' + homeBtn())); break;
      case 'replaced': mount(screenMsg('다른 곳에서 접속했어요', '같은 자리로 다른 기기나 창에서 접속해서 이 화면은 연결을 끊었어요.', false, '<button class="btn big" data-act="reload">이 기기로 다시 접속</button>')); break;
      case 'hostTaken': mount(screenMsg('다른 창에서 이 방을 열었어요', '방장 화면은 한 곳에서만 진행할 수 있어요. 나중에 연 창에서 이어서 진행해 주세요.', false, '<button class="btn big" data-act="reload">이 창에서 진행하기</button>')); break;
      case 'closedRoom': mount(screenMsg('방이 닫혔어요', '방장이 방을 닫았어요. 함께해 줘서 고마워요!', false, homeBtn())); break;
      case 'game': renderGame(); break;
      default: break;
    }
    if (S.screen === 'game' && S.view && S.view.phase === 'lobby' && !S.tutAuto && !lsGet('tn.tut')) { S.tutAuto = true; openTutorial(); }
    friendsBoot();
    if (!IS_HOST) markSent();
  }

  function homeBtn() { return IN_APP || WEB ? '<button class="btn ghost big" data-act="go-home">처음 화면으로</button>' : ''; }

  function applyTheme() {
    var cls = 'theme-base';
    if (S.screen === 'game' && S.view && reached('prologue')) cls = 'theme-' + ((SC[S.view.sid] && SC[S.view.sid].theme) || S.view.sid);
    if (document.body.className !== cls) document.body.className = cls;
  }

  function screenMsg(title, body, spin, extra) {
    return '<div class="page center">' + logoSvg() + '<section class="card msg">' +
      (spin ? '<div class="spin big"></div>' : '') + '<h2>' + esc(title) + '</h2><p>' + esc(body) + '</p>' + (extra || '') + '</section></div>';
  }

  function screenName() {
    return '<div class="page center">' + logoSvg() + '<form class="card" data-form="name"><h2>이름을 알려 주세요</h2>' +
      '<p class="muted">함께하는 사람들에게 보이는 이름이에요.</p>' +
      (S.err ? '<div class="alert red">' + esc(S.err) + '</div>' : '') +
      '<input id="pname" maxlength="10" autocomplete="off" placeholder="민지" value="' + esc(S.me.name || '') + '" aria-label="내 이름">' +
      '<button class="btn primary big" type="submit">입장하기</button></form></div>';
  }

  function screenTakeover() {
    var list = S.takeoverList || [];
    var items = list.map(function (p) {
      return '<button class="btn wide" data-act="takeover" data-pid="' + esc(p.pid) + '">' + esc(p.name) + '님 자리로 들어가기</button>';
    }).join('');
    return '<div class="page center">' + logoSvg() + '<section class="card"><h2>이미 게임이 진행 중이에요</h2>' +
      (list.length ? '<p>연결이 끊긴 사람의 자리를 이 기기로 이어받을 수 있어요. 본인 자리만 골라 주세요.</p>' + items
        : '<p>지금은 빈자리가 없어요. 이 방에서 하고 있었다면, 원래 쓰던 기기나 브라우저로 다시 접속해 주세요.</p>') +
      '<button class="btn ghost wide" data-act="reload">새로고침</button></section></div>';
  }

  function renderGame() {
    var v = S.view, app = $('#app');
    if (!v) return;
    if (!app.__game) {
      app.innerHTML = '<div class="game"><header class="bar" id="g-bar"></header><div class="banner" id="g-banner"></div>' +
        '<main class="main" id="g-main"></main><footer class="dock" id="g-dock"></footer><nav class="tabs" id="g-tabs" aria-label="화면 고르기"></nav></div>';
      app.__html = null;
      app.__game = true;
    }
    patch('#g-bar', headerHtml(v));
    patch('#g-banner', bannerHtml(v));
    var main = $('#g-main'), key = S.tab + '|' + S.clueTab + '|' + S.endTab + '|' + v.phase + '|' + v.gid, html = mainHtml(v);
    var act0 = document.activeElement, typing = act0 && act0.hasAttribute && act0.hasAttribute('data-memo') && main.contains(act0);
    if (main.__key !== key) {
      main.innerHTML = html;
      main.__html = html;
      main.__key = key;
      main.scrollTop = 0;
      growMemos();
    } else if (!typing && main.__html !== html) {   // 메모를 쓰는 동안에는 다시 그리지 않는다
      patch(main, html);
      growMemos();
    }
    patch('#g-dock', dockHtml(v));
    patch('#g-tabs', tabsHtml(v));
    tick();
  }

  function renderConn() {
    if (S.screen === 'game' && S.view) {
      patch('#g-banner', bannerHtml(S.view));
      patch('#g-bar', headerHtml(S.view));
    }
  }

  function headerHtml(v) {
    var i = stepIdx(v.phase), next = STEPS[i + 1];
    var sub = v.phase === 'lobby' ? SC[v.sid].players + '명이 모이면 시작' : v.phase === 'end' ? SC[v.sid].title : next ? '다음은 ' + PN[next[0]] : '';   // 좁은 폰에서는 '다음'만 보인다
    return '<button class="hd" data-act="steps" aria-label="' + esc(PN[v.phase]) + ', 진행 순서 보기">' + moonSvg((i + 1) / STEPS.length) + '<span class="hd-t"><b>' + esc(PN[v.phase]) + '</b><small>' + esc(sub).replace(/^다음은/, '다음<i>은</i>') + '</small></span></button>' +
      '<span class="timer" id="timer"></span><div class="bar-r">' + chatBtnHtml(v) +
      '<button class="icon-btn ga-btn" data-act="disp" aria-label="글자 크기"><b class="ga">가</b></button>' +
      '<button class="icon-btn" data-act="menu" aria-label="메뉴">' + ic('menu', 26) + '</button></div>';
  }

  // ================================================================= FRIENDS (friend codes, adding, invites)
  // Each device gets an 8-letter friend code. Messages go through the same public relay as internet rooms,
  // encrypted with a key made from the receiver's code. Invites are kept on the relay for a while (retained),
  // so a friend who opens the app a few minutes later still sees one.
  var FR = { box: null, boxCode: '' };
  var INV_TTL = 30 * 60000, HI_TTL = 7 * 86400000;
  function frOK() { return !!(window.TNOnline && window.TNOnline.sendFriend && window.crypto && window.crypto.subtle); }
  function myFriendCode(create) {
    var c = lsGet('tn.fcode');
    if ((!c || !window.TNOnline || !window.TNOnline.isFriendCode(c)) && create && window.TNOnline && window.crypto) { c = window.TNOnline.newFriendCode(); lsSet('tn.fcode', c); }
    return c || '';
  }
  function myName() { var m = lsGet('tn.me') || {}; return m.name || (S.view && S.view.me && S.view.me.name) || '친구'; }
  function friends() { var f = lsGet('tn.friends'); return Array.isArray(f) ? f : []; }
  function isFriend(code) { return friends().some(function (x) { return x.code === code; }); }
  function fmtCode(c) { return c ? c.slice(0, 4) + ' ' + c.slice(4) : ''; }
  function cleanFriendCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function addFriend(code, name, quiet) {
    code = cleanFriendCode(code);
    if (!window.TNOnline || !window.TNOnline.isFriendCode(code)) { toast('친구 코드는 영문·숫자 8자리예요.'); return false; }
    if (code === myFriendCode(false)) { toast('내 코드예요. 친구의 코드를 입력해 주세요.'); return false; }
    name = E.cleanName(name || '') || '친구';
    var list = friends(), old = list.filter(function (x) { return x.code === code; })[0];
    if (old) { if (name !== '친구') { old.name = name; lsSet('tn.friends', list); } if (!quiet) toast(old.name + '님은 이미 친구예요.'); return true; }
    list.push({ code: code, name: name, at: Date.now() });
    lsSet('tn.friends', list);
    if (!quiet) toast(name + '님을 친구로 추가했어요.');
    var mine = myFriendCode(true);
    if (frOK() && mine) window.TNOnline.sendFriend(code, { id: rid(12), k: 'hi', from: { code: mine, name: myName() }, at: Date.now() }, true);
    friendsBoot();
    return true;
  }
  function removeFriend(code) { lsSet('tn.friends', friends().filter(function (x) { return x.code !== code; })); }
  function friendsBoot() {
    var code = myFriendCode(false);
    if (!code || !frOK()) return;
    if (S.screen === 'game' && !WEB) { if (FR.box) { FR.box.stop(); FR.box = null; FR.boxCode = ''; } return; }   // Wi-Fi room in play: stay offline
    if (FR.box && FR.boxCode === code) return;
    if (FR.box) FR.box.stop();
    FR.boxCode = code;
    FR.box = window.TNOnline.inbox(code, onFriendMsg);
  }
  function onFriendMsg(m) {
    if (!m || !m.from || !window.TNOnline.isFriendCode(m.from.code || '') || m.from.code === myFriendCode(false)) return;
    var age = Date.now() - (+m.at || 0), seen = lsGet('tn.fseen') || [];
    if (seen.indexOf(m.id) >= 0) return;
    var name = E.cleanName(m.from.name || '') || '친구';
    if (m.k === 'hi') {
      if (age > HI_TTL) return;
      lsSet('tn.fseen', seen.concat(m.id).slice(-200));
      if (isFriend(m.from.code)) return;
      toast(name + '님이 나를 친구로 추가했어요 · 눌러서 나도 추가', 7000, function () { addFriend(m.from.code, name); });
      return;
    }
    if (m.k === 'inv') {
      var room = validCode(m.room);
      if (!room || age > INV_TTL || age < -INV_TTL) return;
      lsSet('tn.fseen', seen.concat(m.id).slice(-200));
      vibrate(200);
      var title = String(m.title || '').slice(0, 60), n = +m.n || 0;
      var body = '<h3>친구 초대</h3><p><b>' + esc(name) + '</b>님이 인터넷 방에 초대했어요.</p>' +
        (title ? '<p class="muted">' + (n ? n + '인용 ' : '') + '「' + esc(title) + '」</p>' : '') +
        '<button class="btn primary wide" data-act="inv-join" data-code="' + esc(room) + '">참가하기</button>' +
        (!isFriend(m.from.code) ? '<button class="btn wide" data-act="fr-addinv" data-code="' + esc(m.from.code) + '" data-name="' + esc(name) + '">' + esc(name) + '님을 친구로 추가</button>' : '') +
        '<button class="btn ghost wide" data-act="modal-close">나중에</button>';
      if (S.screen === 'game') toast(name + '님이 다른 방으로 초대했어요. 눌러서 보기', 8000, function () { openModal(body); });
      else openModal(body);
    }
  }
  function screenFriends() {
    var mine = myFriendCode(true), list = friends(), head = pageHead('친구');
    if (!frOK() || !mine) {
      return '<div class="page">' + head + '<section class="card"><p>이 폰의 웹 화면 구성요소가 오래돼서 친구 기능을 쓸 수 없어요. Play 스토어에서 "Android System WebView"와 Chrome을 업데이트해 주세요.</p></section></div>';
    }
    var rows = list.map(function (f) {
      return '<li>' + face('', f.name) + '<span class="p-b"><b class="pname">' + esc(f.name) + '</b><small>' + esc(fmtCode(f.code)) + '</small></span>' +
        '<button class="btn sm ghost" data-act="fr-del" data-code="' + esc(f.code) + '" data-name="' + esc(f.name) + '">삭제</button></li>';
    }).join('');
    return '<div class="page">' + head +
      '<section class="card"><h3>내 친구 코드</h3><div class="fcode">' + esc(fmtCode(mine)) + '</div>' +
      '<p class="muted">친구에게 이 코드를 알려 주면 나를 추가할 수 있어요.</p>' +
      '<div class="row2"><button class="btn" data-act="fr-copy">복사</button><button class="btn" data-act="fr-share">보내기</button></div></section>' +
      '<form class="card" data-form="friend"><h3>친구 추가</h3>' +
      '<input id="fr-code" class="code-in" maxlength="10" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="코드 8자리" aria-label="친구 코드 8자리">' +
      '<input id="fr-name" maxlength="12" autocomplete="off" placeholder="이름 (안 써도 돼요)" aria-label="친구 이름">' +
      '<button class="btn primary big" type="submit">추가하기</button></form>' +
      '<section class="card"><h3>친구 ' + list.length + '명</h3>' +
      (list.length ? '<ul class="plist">' + rows + '</ul>' : '<p class="muted">아직 친구가 없어요. 코드를 주고받거나, 게임 중 메뉴의 "함께하는 사람 친구 추가"로 한 번에 추가할 수 있어요.</p>') + '</section>' +
      '<p class="hint">초대는 <b>인터넷 방</b> 대기실에서 보내요. 친구가 앱이나 웹을 열어 두면 바로 뜨고, 30분 안에 열어도 받아요.</p></div>';
  }
  function roomCodeNow() { return WEB ? (ROOM_CODE || JOIN_CODE) : ''; }
  function openInvitePicker() {
    var code = roomCodeNow(), list = friends();
    if (!code) { modalAlert('친구 초대', '친구 초대는 인터넷 방에서 할 수 있어요. 같은 와이파이 방은 친구 폰의 "방 참가하기"에 자동으로 떠요.'); return; }
    if (!frOK()) { netReady(); return; }
    var rows = list.map(function (f) {
      return '<li><span class="pname">' + esc(f.name) + '</span><span class="grow"></span><button class="btn sm" data-act="fr-send" data-code="' + esc(f.code) + '" data-name="' + esc(f.name) + '">초대</button></li>';
    }).join('');
    openModal('<h3>친구 초대</h3>' + (list.length ? '<ul class="plist fr-pick">' + rows + '</ul>' :
      '<p class="muted">아직 친구가 없어요. 처음 화면의 <b>친구</b>에서 코드로 추가하거나, 아래 초대 링크를 보내 주세요.</p>') +
      '<button class="btn wide" data-act="invite">초대 링크 보내기</button><button class="btn ghost wide" data-act="modal-close">닫기</button>');
  }
  function sendInvite(btn, code, name) {
    var v = S.view, sc = v && SC[v.sid], mine = myFriendCode(true);
    if (!sc || !mine) return;
    btn.disabled = true; btn.textContent = '보내는 중…';
    window.TNOnline.sendFriend(code, { id: rid(12), k: 'inv', from: { code: mine, name: myName() }, room: roomCodeNow(), title: sc.title, n: sc.players, at: Date.now() }, true).then(function (n) {
      if (n) { btn.textContent = '보냈어요 ✓'; toast(name + '님에게 초대를 보냈어요.'); }
      else { btn.disabled = false; btn.textContent = '다시 보내기'; toast('초대를 보내지 못했어요. 인터넷 연결을 확인해 주세요.'); }
    });
  }
  function openRoomFriends() {
    var v = S.view;
    if (!v) return;
    var others = v.players.filter(function (p) { return p.pid !== v.me.pid && p.fc; });
    var rows = others.map(function (p) {
      var f = isFriend(p.fc);
      return '<li><span class="pname">' + esc(who(p.pid)) + '</span><span class="grow"></span>' +
        (f ? '<span class="ok">친구 ✓</span>' : '<button class="btn sm" data-act="fr-addroom" data-code="' + esc(p.fc) + '" data-name="' + esc(p.name) + '">친구 추가</button>') + '</li>';
    }).join('');
    openModal('<h3>함께하는 사람 친구 추가</h3>' + (others.length ? '<ul class="plist fr-pick">' + rows + '</ul>' : '<p class="muted">친구로 추가할 수 있는 사람이 아직 없어요.</p>') +
      '<p class="muted small">친구가 되면 다음에 인터넷 방을 만들 때 바로 초대할 수 있어요.</p><button class="btn ghost wide" data-act="modal-close">닫기</button>');
  }
  function friendsOnView(v) {
    // a friend saved without a real name picks up the name they use in this room
    var list = friends(), changed = false;
    v.players.forEach(function (p) { list.forEach(function (f) { if (p.fc && f.code === p.fc && f.name === '친구' && p.name) { f.name = p.name; changed = true; } }); });
    if (changed) lsSet('tn.friends', list);
    if (v.feat && v.feat.indexOf('fc') >= 0 && S.fcSent !== v.gid + '|' + v.me.pid) {
      var mine = myFriendCode(true);
      if (mine) { S.fcSent = v.gid + '|' + v.me.pid; act({ t: 'fcode', code: mine }); }
    }
  }

  // ================================================================= CHAT (room chat + whispers)
  var CHAT_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 5h16v11H10l-5 4v-4H4z"/></svg>';
  function chatList(v) { return (v && v.chat) || []; }
  function chatUnread(v) {
    var me = v.me.pid, r = S.chatRead || 0;
    return chatList(v).filter(function (c) { return c.i > r && c.f !== me; }).length;
  }
  function chatBtnHtml(v) {
    if (!Array.isArray(v.chat)) return '';
    var n = chatUnread(v);
    return '<button class="icon-btn chat-btn" data-act="chat" aria-label="채팅' + (n ? ', 안 읽은 메시지 ' + n + '개' : '') + '">' + ic('chat', 26) +
      (n ? '<span class="chat-badge">' + (n > 99 ? '99+' : n) + '</span>' : '') + '</button>';
  }
  function chatOpenEl() { return document.querySelector('.modal.chat-m .chat-list'); }
  function chatTime(t) { var d = new Date(t - (S.offset || 0)); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function chatItemsHtml(v) {
    var me = v.me.pid, list = chatList(v);
    if (!list.length && !chatOut.length) return '<p class="chat-empty">아직 메시지가 없어요. 토론하면서 떠오른 질문이나 메모를 남겨 보세요.<br>받는 사람을 고르면 그 사람에게만 보이는 귓속말이 돼요.</p>';
    return list.map(function (c) {
      var mine = c.f === me, wh = !!c.to;
      var head = mine ? (wh ? '→ ' + esc(who(c.to)) + '에게 귓속말' : '') : esc(who(c.f)) + (wh ? ' · 나에게 귓속말' : '');
      return '<div class="chat-msg' + (mine ? ' me' : '') + (wh ? ' wh' : '') + '">' + (head ? '<div class="chat-who">' + head + '</div>' : '') +
        '<div class="chat-bub">' + esc(c.x).replace(/\n/g, '<br>') + '</div><div class="chat-t">' + chatTime(c.t) + '</div></div>';
    }).join('') + chatOut.map(function (c) {
      return '<div class="chat-msg me out' + (c.to ? ' wh' : '') + '">' + (c.to ? '<div class="chat-who">→ ' + esc(who(c.to)) + '에게 귓속말</div>' : '') +
        '<div class="chat-bub">' + esc(c.x).replace(/\n/g, '<br>') + '</div><div class="chat-t">보내는 중</div></div>';
    }).join('');
  }
  function chatDraw(v, down) {
    var l = chatOpenEl();
    if (!l) return;
    var near = down || l.scrollHeight - l.scrollTop - l.clientHeight < 80;
    l.innerHTML = chatItemsHtml(v);
    if (near) l.scrollTop = l.scrollHeight;
  }
  function chatBack(n) {   // 가지 못한 글은 입력 칸에 돌려놓는다
    var c = chatOut.filter(function (x) { return x.n === n; })[0], inp = document.getElementById('chat-in');
    if (!c) return false;
    chatOut = chatOut.filter(function (x) { return x !== c; });
    if (inp && !inp.value) inp.value = c.x;
    if (S.view) chatDraw(S.view);
    return true;
  }
  function chatToOptions(v) {
    var opts = '<option value="">모두에게</option>';
    v.players.forEach(function (p) { if (p.pid !== v.me.pid) opts += '<option value="' + esc(p.pid) + '"' + (S.chatTo === p.pid ? ' selected' : '') + '>' + esc(who(p.pid)) + '에게만 (귓속말)</option>'; });
    return opts;
  }
  function chatMarkRead(v) {
    var list = chatList(v);
    if (!list.length) return;
    var last = list[list.length - 1].i;
    if (last > (S.chatRead || 0)) { S.chatRead = last; lsSet('tn.chatread', { gid: v.gid, i: last }); }
  }
  function openChat() {
    var v = S.view;
    if (!v) return;
    if (S.chatTo && !v.players.some(function (p) { return p.pid === S.chatTo; })) S.chatTo = '';
    openModal('<div class="chat"><div class="chat-head"><h3>채팅</h3><button class="icon-btn" data-act="modal-close" aria-label="닫기">' + ic('x', 28) + '</button></div>' +
      '<div class="chat-list" id="chat-list">' + chatItemsHtml(v) + '</div>' +
      '<div class="chat-compose"><select id="chat-to" aria-label="받는 사람">' + chatToOptions(v) + '</select>' +
      '<div class="chat-row"><textarea id="chat-in" rows="1" maxlength="300" placeholder="메시지 입력" enterkeyhint="send"></textarea>' +
      '<button class="btn primary" data-act="chat-send">보내기</button></div></div></div>', 'chat-m');
    var l = chatOpenEl();
    if (l) { l.__n = chatList(v).length ? chatList(v)[chatList(v).length - 1].i : 0; l.scrollTop = l.scrollHeight; }
    chatMarkRead(v);
    patch('#g-bar', headerHtml(v));
  }
  function chatSend() {
    var inp = document.getElementById('chat-in'), sel = document.getElementById('chat-to');
    if (!inp) return;
    var x = inp.value.trim();
    if (!x) { inp.focus(); return; }
    S.chatTo = sel ? sel.value : '';
    var m = { t: 'chat', x: x, to: S.chatTo || null };
    if (!act(m)) return;   // 보내지 못했으면 쓴 글을 그대로 둔다
    if (!IS_HOST) {
      chatOut.push({ n: m.n, x: x, to: m.to });
      chatDraw(S.view, true);
      setTimeout(function () { if (chatBack(m.n)) { chatLate = { n: m.n, x: x }; toast('메시지를 보내지 못했어요. 다시 보내 주세요.'); } }, SENT_MS);
    }
    inp.value = '';
    inp.style.height = '';
    inp.focus();
  }
  // Called on every view: refresh an open chat, otherwise toast new messages from others.
  function chatOnView(v) {
    var list = chatList(v), last = list.length ? list[list.length - 1].i : 0, outN = chatOut.length;
    if (chatLate && v.ack >= chatLate.n) {   // 못 간 줄 알았던 글이 뒤늦게 도착했으면 입력 칸에 돌려놓은 글을 지운다
      var li = document.getElementById('chat-in');
      if (li && li.value === chatLate.x && list.some(function (x) { return x.f === v.me.pid && x.x === chatLate.x; })) li.value = '';
      chatLate = null;
    }
    if (outN) chatOut = chatOut.filter(function (c) { return typeof v.ack === 'number' ? c.n > v.ack : !list.some(function (x) { return x.f === v.me.pid && x.x === c.x; }); });
    if (S.chatGid !== v.gid) {   // first view of this room: restore what was already read, no toasts for history
      var cont = S.chatGid && (S.chatRead || 0) <= last && list.length && v.phase === 'lobby';   // 같은 방에서 새 판
      S.chatGid = v.gid;
      var saved = lsGet('tn.chatread');
      S.chatRead = saved && saved.gid === v.gid ? saved.i : cont ? S.chatRead || 0 : 0;
      S.chatToastI = last;
    }
    var l = chatOpenEl();
    if (l) {
      if (l.__n !== last || outN !== chatOut.length) { l.__n = last; chatDraw(v); }
      chatMarkRead(v);
      patch('#g-bar', headerHtml(v));   // 창을 열어 둔 채 받은 메시지는 읽은 것이니 숫자를 지운다
      var sel = document.getElementById('chat-to');
      if (sel && sel.__np !== v.players.length) { sel.innerHTML = chatToOptions(v); sel.__np = v.players.length; }
      S.chatToastI = last;
      return;
    }
    if (last > (S.chatToastI || 0)) {
      var fresh = list.filter(function (c) { return c.i > (S.chatToastI || 0) && c.f !== v.me.pid; });
      S.chatToastI = last;
      if (fresh.length) {
        var c = fresh[fresh.length - 1], tx = c.x.length > 40 ? c.x.slice(0, 40) + '…' : c.x;
        vibrate(60);
        toast((c.to ? '귓속말 · ' : '') + whoShort(c.f) + ': ' + tx + (fresh.length > 1 ? ' 외 ' + (fresh.length - 1) + '개' : ''), 4500, openChat);
      }
    }
  }

  // 아래쪽 이동 줄. 단서에는 아직 안 읽은 수를, 진행에는 나를 기다린다는 표시를 단다.
  function tabsHtml(v) {
    if (!reached('brief')) return '';
    var t = [['main', '진행'], ['me', '내 캐릭터'], ['clues', '단서'], ['people', '인물'], ['log', '기록']];
    var fresh = reached('result') ? 0 : unreadClues(v).length, wait = waitingOnMe(v);
    return t.map(function (x) {
      var on = S.tab === x[0];
      return '<button class="tab ' + (on ? 'on' : '') + '" data-act="tab" data-tab="' + x[0] + '"' + (on ? ' aria-current="page"' : '') + '><span class="tab-i">' + ic(x[0], 26) +
        (x[0] === 'clues' && fresh ? '<em class="tab-n" aria-label="새 단서 ' + fresh + '개">' + fresh + '</em>' : '') +
        (x[0] === 'main' && wait && !on ? '<em class="tab-n dot" aria-label="할 일이 있어요"></em>' : '') + '</span>' + x[1] + '</button>';
    }).join('');
  }

  function bannerHtml(v) {
    var msgs = [];
    if (S.conn === 'closed' || S.conn === 'connecting') {
      msgs.push(IS_HOST ? hostNetText() : WEB && S.find && S.find.st === 'net' ? NO_NET : WEB && S.find && (S.find.st === 'away' || S.find.st === 'waiting') ? '방장이 잠시 자리를 비웠어요. 돌아오면 이어져요.' : '연결이 끊겼어요. 다시 연결하는 중이에요.');
    }
    if (verMismatch(v) && v.phase !== 'end') msgs.push(v.hv ? '방장과 버전이 달라요(방장 ' + v.hv + ', 나 ' + APP_VER + '). 글이 다르게 보일 수 있어요.' : '방장이 예전 버전을 쓰고 있어요. 글이 다르게 보일 수 있어요.');
    var off = v.players.filter(function (p) { return !p.on; });
    if (off.length && v.phase !== 'end') msgs.push(off.map(function (p) { return p.name; }).join(', ') + '님의 연결이 끊겼어요');
    return msgs.map(function (m) { return '<div class="banner-i">' + esc(m) + '</div>'; }).join('');
  }

  function mainHtml(v) {
    if (S.tab === 'me' && v.me.cid) return characterSheet(v.me.cid);
    if (S.tab === 'clues') return tabClues(v);
    if (S.tab === 'people') return tabPeople(v);
    if (S.tab === 'log') return tabLog(v);
    switch (v.phase) {
      case 'lobby': return mainLobby(v);
      case 'prologue': return mainPrologue(v);
      case 'select': return mainSelect(v);
      case 'brief': return nowBox('내 캐릭터를 읽어 주세요', '나만 보는 내용이에요. 다른 사람에게 화면을 보여주지 마세요. 나중에도 아래 <b>내 캐릭터</b>에서 다시 볼 수 있어요.') + characterSheet(v.me.cid);
      case 'intro': return mainIntro(v);
      case 'inv1': case 'inv2': return mainInv(v);
      case 'disc1': case 'disc2': return mainDisc(v);
      case 'event': return mainEvent(v);
      case 'vote': case 'runoff': return mainVote(v);
      case 'result': return mainResult(v);
      case 'end': return mainEnd(v);
      default: return '';
    }
  }

  // ---------------------------------------------------------------- phases
  // 선 아이콘 (24×24, 색은 글자색을 따른다)
  var ICON = {
    main: '<path d="M6 21V4h12l-2.2 4L18 12H6"/>',
    me: '<rect x="4" y="3.5" width="16" height="17" rx="3"/><circle cx="12" cy="10" r="2.7"/><path d="M7.4 17.2c.8-2.3 2.4-3.4 4.6-3.4s3.8 1.1 4.6 3.4"/>',
    clues: '<circle cx="10.5" cy="10.5" r="6.2"/><path d="M15.2 15.2l5.3 5.3"/>',
    people: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.7-3.4 2.8-5.2 6-5.2s5.3 1.8 6 5.2"/><path d="M15.6 5.6a3.2 3.2 0 0 1 0 5.8M17.4 14.7c2 .7 3.2 2.3 3.6 4.8"/>',
    log: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    chat: '<path d="M4 5h16v11H10.5L6 19.8V16H4z"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    next: '<path d="M9 5l7 7-7 7"/>',
    zoom: '<circle cx="10.5" cy="10.5" r="6.2"/><path d="M15.2 15.2l5.3 5.3M10.5 8v5M8 10.5h5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.5 3.8 5.300 3.800 8.500S14.600 18 12 20.500C9.400 18 8.200 15.200 8.200 12S9.400 6 12 3.500z"/>',
    wifi: '<path d="M3.5 9.500c5-4.600 12-4.600 17 0M6.600 13c3.200-2.900 7.600-2.900 10.800 0M9.700 16.400c1.400-1.200 3.200-1.200 4.600 0"/><path d="M12 19.500h.01"/>',
    door: '<path d="M6 20.500V4.500h9.500v16M3.500 20.500h17M15.500 6.500H18v14"/><path d="M12.300 12.500h.01"/>',
    help: '<circle cx="12" cy="12" r="8.500"/><path d="M9.600 9.600c.2-1.500 1.200-2.300 2.500-2.300 1.400 0 2.400.9 2.400 2.100 0 1.800-2.500 2-2.500 3.900"/><path d="M12 16.600h.01"/>',
    link: '<path d="M10 14l4-4M8.500 11.500l-2.300 2.300a3.400 3.400 0 0 0 4.800 4.800l2.300-2.300M15.500 12.500l2.300-2.300A3.400 3.400 0 0 0 13 5.400l-2.300 2.300"/>',
    qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.500v2.500H14zM20 14v6h-6M20 20h.01"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3.500"/><path d="M8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01"/>',
    gift: '<path d="M4 12h12M12 7l5 5-5 5M20.500 5v14"/>',
    eye: '<path d="M2.500 12C5 7.700 8.200 5.500 12 5.500s7 2.200 9.500 6.500c-2.500 4.300-5.700 6.500-9.500 6.500S5 16.300 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
    reload: '<path d="M19.500 12a7.500 7.500 0 1 1-2.300-5.400M19.500 4v4h-4"/>',
    home: '<path d="M4 11l8-7 8 7v9h-5.500v-5.500h-5V20H4z"/>'
  };
  function ic(n, size) { return '<svg class="ic" viewBox="0 0 24 24" width="' + (size || 24) + '" height="' + (size || 24) + '" aria-hidden="true">' + ICON[n] + '</svg>'; }
  // 판이 어디까지 왔는지: 사건의 시작부터 진상까지. 진행한 만큼 달이 차오른다.
  var STEPS = [
    ['prologue', '사건이 어떻게 일어났는지 함께 읽어요.'],
    ['select', '공개 소개를 보고 연기할 인물을 골라요.'],
    ['brief', '나만 보는 이야기와 비밀, 미션을 읽어요.'],
    ['intro', '한 명씩 1분 안팎으로 내 인물을 소개해요.'],
    ['inv1', '카드로 순서를 정하고, 한 명씩 장소를 골라 단서를 얻어요.'],
    ['disc1', '그날 밤 행적과 단서를 맞춰 봐요.'],
    ['event', '새로 밝혀진 사실을 읽어요.'],
    ['inv2', '새로 나타난 단서까지 한 번 더 조사해요.'],
    ['disc2', '범인이 누구인지 마지막으로 이야기해요.'],
    ['vote', '범인을 지목하고 추가 질문에 답해요.'],
    ['result', '누가 지목됐는지 확인해요.'],
    ['end', '사건의 진상과 점수를 봐요.']
  ];
  function stepIdx(ph) {
    if (ph === 'runoff') ph = 'vote';
    for (var i = 0; i < STEPS.length; i++) if (STEPS[i][0] === ph) return i;
    return -1;
  }
  // k: 0 = 그믐, 1 = 보름
  function moonSvg(k, cls) {
    var a = (Math.abs(1 - 2 * k) * 10).toFixed(2);
    return '<svg class="moon ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true"><circle class="moon-d" cx="12" cy="12" r="10"/>' +
      (k <= 0 ? '' : k >= 1 ? '<circle class="moon-l" cx="12" cy="12" r="10"/>' : '<path class="moon-l" d="M12 2A10 10 0 0 1 12 22A' + a + ' 10 0 0 ' + (k < 0.5 ? 0 : 1) + ' 12 2Z"/>') + '</svg>';
  }
  function openSteps() {
    var v = S.view;
    if (!v) return;
    var cur = stepIdx(v.phase);
    openModal('<h3>진행 순서</h3><ol class="steps-l">' + STEPS.map(function (s, i) {
      return '<li class="' + (i < cur ? 'past' : i === cur ? 'cur' : '') + '">' + moonSvg((i + 1) / STEPS.length) + '<div><b>' + esc(i === cur ? PN[v.phase] : PN[s[0]]) + '</b>' + (i === cur ? '<span class="tag me">지금</span>' : '') +
        '<p>' + esc(s[1]) + '</p></div></li>';
    }).join('') + '</ol><button class="btn primary wide" data-act="modal-close">확인</button>');
    var el = document.querySelector('.steps-l .cur');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' });
  }
  // 글자 크기: 화면 전체에 적용되고 이 기기에 저장된다.
  var FS_NAME = ['작게', '보통', '크게', '아주 크게'];
  function fsNow() { var n = lsGet('tn.fs'); return n === 0 || n === 2 || n === 3 ? n : 1; }
  function applyFs() { document.documentElement.className = 'fs' + fsNow(); }
  function displayHtml() {
    var n = fsNow();
    return '<h3>글자 크기</h3><div class="segs fs-segs">' + FS_NAME.map(function (t, i) {
      return '<button class="seg ' + (n === i ? 'on' : '') + '" data-act="fs" data-n="' + i + '"><b style="font-size:' + [16, 20, 24, 29][i] + 'px">가</b><span>' + t + '</span></button>';
    }).join('') + '</div><p class="fs-sample">단서와 이야기, 목록이 모두 이 크기로 보여요.</p>' +
      (S.screen === 'game' ? '<button class="btn wide" data-act="read">지금 화면을 글로만 보기</button>' : '') +
      '<button class="btn primary wide" data-act="modal-close">확인</button>';
  }
  // 누르면 전체 화면으로 커지는 사진
  function photoBtn(src, cls, alt, big, y) {
    return src ? '<button type="button" class="ph-btn ' + cls + '" data-act="photo" data-src="' + esc(src) + '" data-alt="' + esc(alt || '') + '" aria-label="' + esc((alt ? alt + ' ' : '') + '사진 크게 보기') + '">' +
      '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async"' + (y != null ? ' style="object-position:50% ' + y + '%"' : '') + ' onerror="this.parentNode.remove()"><span class="ph-z">' + ic('zoom', big ? 22 : 18) + (big ? '크게 보기' : '') + '</span></button>' : '';
  }
  function closePhoto() { var p = document.querySelector('.pz'); if (p) { p.parentNode.removeChild(p); return true; } return false; }
  // 사람 얼굴 (사진이 없으면 이름 첫 글자)
  function face(cid, name, cls) {
    var src = cid ? imgSrc(viewSid(), 'char', cid) : '';
    return '<span class="face ' + (cls || '') + '">' + (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async" onerror="this.remove()">' : '') + '<i>' + esc(String(name || '?').slice(0, 1)) + '</i></span>';
  }
  function duo(act, icon, title, sub, cls, extra) {
    return '<button class="btn duo ' + (cls || '') + '" data-act="' + act + '"' + (extra || '') + '>' + ic(icon, 28) + '<span><b>' + title + '</b><small>' + sub + '</small></span></button>';
  }
  function homeTiles() {
    var n = friends().length;
    return '<div class="tiles"><button class="tile" data-act="friends">' + ic('people', 26) + '<span>친구' + (n ? ' ' + n + '명' : '') + '</span></button>' +
      '<button class="tile" data-act="rules">' + ic('help', 26) + '<span>게임 방법</span></button>' +
      '<button class="tile" data-act="disp"><b class="ga">가</b><span>글자 크기</span></button></div>';
  }
  function pageHead(t) { return '<div class="page-head"><button type="button" class="icon-btn" data-act="home" aria-label="뒤로">' + ic('back', 28) + '</button><h2>' + t + '</h2></div>'; }
  function codeForm() {
    return '<form class="card" data-form="code"><h3>' + (IN_APP && !NET ? '인터넷 방 코드' : '방 코드') + '</h3><p class="muted">방장에게 받은 6자리 코드를 입력하세요.</p>' +
      '<input id="rcode" class="code-in" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="K7P2QX" aria-label="방 코드">' +
      '<button class="btn primary big" type="submit">참가하기</button></form>';
  }
  function setupFoot(n) {
    var ok = S.setupSid && SC[S.setupSid] && SC[S.setupSid].players === n;
    return '<div class="foot-in"><p class="foot-t">' + (ok ? '고른 사건 <b class="serif">' + esc(SC[S.setupSid].title) + '</b>' : '사건을 골라 주세요') + '</p>' +
      '<button class="btn primary big" type="submit"' + (ok ? '' : ' disabled') + '>이 사건으로 방 열기</button></div>';
  }
  function setupN() { return S.setupCount || (S.setupSid && SC[S.setupSid] ? SC[S.setupSid].players : 3); }
  // 사건을 고를 때 목록 전체를 다시 그리지 않고 표시만 바꾼다 (보던 자리가 움직이지 않게)
  function pickSetup(sid, scroll) {
    S.setupSid = sid;
    var hit = null;
    Array.prototype.forEach.call(document.querySelectorAll('.setup .case'), function (b) {
      var on = b.getAttribute('data-sid') === sid;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
      if (on) hit = b;
    });
    var f = document.getElementById('setup-foot');
    if (!hit || !f) { render(); return; }
    f.innerHTML = setupFoot(setupN());
    $('#app').__html = null;
    if (scroll && hit.scrollIntoView) hit.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  // 다른 사람은 모두 마쳤고 나만 남았거나, 내가 조사할 차례
  function waitingOnMe(v) {
    if (v.phase === 'vote' || v.phase === 'runoff') return !v.vote.mine && v.vote.done.length > 0;
    if (myTurn(v)) return true;
    if (v.phase === 'end' || v.me.ready) return false;
    return v.players.length > 1 && v.players.every(function (p) { return p.pid === v.me.pid || p.ready || !p.on; }) && v.players.some(function (p) { return p.ready; });
  }
  // 화면 맨 위의 "지금 할 일"
  function nowBox(title, body, cls) { return '<section class="now ' + (cls || '') + '"><h2 class="serif">' + title + '</h2>' + (body ? '<p>' + body + '</p>' : '') + '</section>'; }
  function actionCard(title, body, btn) { return '<section class="card line-card"><div><b>' + title + '</b><p>' + body + '</p></div>' + btn + '</section>'; }
  // 지금 조사하는 사람 다음부터 세어, 내 앞에 몇 명이 남았는지
  function turnsAhead(v) {
    var t = v.turn, o = t.order, i = o.indexOf(t.cur), n = 0;
    for (var k = 0; k < o.length; k++) {
      var pid = o[(i + k) % o.length];
      if (pid === v.me.pid) return n;
      if (k === 0 || (t.stop.indexOf(pid) < 0 && (t.left[pid] || 0) > 0)) n++;
    }
    return n;
  }
  // 읽은 단서 표시 (이 기기에만 저장). 다른 사람이 공개했는데 아직 안 열어 본 단서를 놓치지 않게 한다.
  function readClues() { var r = lsGet('tn.cread'); return r && S.view && r.g === S.view.gid && Array.isArray(r.c) ? r.c : []; }
  function markClue(cid) {
    var c = readClues();
    if (!S.view || c.indexOf(cid) >= 0) return;
    lsSet('tn.cread', { g: S.view.gid, c: c.concat(cid) });
  }
  // 목록에 보이는 순서 그대로의 단서 번호들. 새로 얻은 것이 위로 온다.
  function clueIds(v, kind) {
    var id = function (x) { return x.c; }, mine = v.mine.map(id).reverse(), pub = v.pub.map(id).reverse(), seen = v.seen.map(id).reverse();
    var start = (chOf(v.me.cid) || {}).start || [];
    if (kind === 'mine') return mine;
    if (kind === 'pub') return pub;
    if (kind === 'seen') return seen;
    if (kind === 'start') return start.slice();
    if (kind === 'got') return mine.filter(function (c) { return start.indexOf(c) < 0; });
    return mine.concat(pub.filter(function (c) { return mine.indexOf(c) < 0; }), seen);
  }
  function unreadClues(v) { var r = readClues(); return clueIds(v, 'all').filter(function (c) { return r.indexOf(c) < 0; }); }
  // 이 단서를 지금 누가 알고 있는지
  function clueState(cid) {
    var v = S.view, i;
    for (i = 0; i < v.pub.length; i++) if (v.pub[i].c === cid) return ['pub', v.pub[i].by === v.me.pid ? '내가 공개' : whoShort(v.pub[i].by) + ' 공개', true];
    for (i = 0; i < v.mine.length; i++) if (v.mine[i].c === cid) return ['own', '공개 안 함', false];
    for (i = 0; i < v.seen.length; i++) if (v.seen[i].c === cid) return ['seen', whoShort(v.seen[i].o) + '의 단서', false];
    return ['pub', '', true];
  }
  function clueList(ids, list) { return '<div class="clues">' + ids.map(function (c) { return clueRow(c, list); }).join('') + '</div>'; }
  function topClue() { var m = modals[modals.length - 1]; return m && m.clue ? m : null; }
  function turnClue(d) {
    var m = topClue();
    if (!m || !m.clue.list) return;
    var i = m.clue.list.indexOf(m.clue.c) + d;
    if (i < 0 || i >= m.clue.list.length) return;
    m.clue.c = m.clue.list[i]; m.clue.note = ''; m.clue.fresh = false;
    drawClue(m, d);
  }
  function drawClue(m, dir) {
    var k = m.clue, cid = k.c, c = clueOf(cid), v = S.view, st = clueState(cid), src = clueSource(cid), img = imgSrc(v.sid, 'clue', cid);
    var owned = v.mine.some(function (x) { return x.c === cid; }), can = owned && CLUE_PHASES[v.phase], i = k.list ? k.list.indexOf(cid) : -1;
    var where = /의 소지품$/.test(src) || src === '새로운 사실' ? src : src + '에서 찾았어요';
    var stat = st[0] === 'pub' ? (st[1] ? st[1].replace(/ 공개$/, '') === '내가' ? '내가 모두에게 공개한 단서예요.' : ig(st[1].replace(/ 공개$/, '')) + ' 모두에게 공개한 단서예요.' : '')
      : owned ? (k.fresh ? '아직 나만 아는 단서예요.' : '아직 모두에게 공개하지 않은 단서예요.') : ig(st[1].replace(/의 단서$/, '')) + ' 가진 단서예요. 모두에게 공개되지는 않았어요.';
    markClue(cid);
    var box = m.el.querySelector('.sheet-m');
    box.innerHTML = '<div class="cp"><div class="cp-top"><button class="icon-btn" data-act="modal-close" aria-label="닫기">' + ic('x', 28) + '</button><span class="cp-n">' + (k.list ? '<b>' + (i + 1) + '</b> / ' + k.list.length : '단서') + '</span>' +
      '<button class="icon-btn ga-btn" data-act="disp" aria-label="글자 크기"><b class="ga">가</b></button></div>' +
      '<div class="cp-body"><article class="paper' + (k.fresh ? ' fresh' : '') + (dir ? dir > 0 ? ' in-r' : ' in-l' : '') + (img ? ' has-ph' : '') + '">' + photoBtn(img, 'clue-ph', c.title, true, (clueFocus(cid) || [])[3]) +
      '<div class="paper-in">' + (k.note ? '<div class="paper-note">' + esc(k.note) + '</div>' : '') + '<h2 class="paper-t serif">' + esc(c.title) + '</h2><p class="paper-src">' + esc(where) + '</p>' +
      '<div class="paper-x">' + paras(c.text) + '</div>' + (stat ? '<p class="paper-st">' + esc(stat) + '</p>' : '') + '</div></article></div>' +
      '<div class="cp-foot">' + (can ? '<div class="clue-actions' + (st[2] ? ' one' : '') + '">' + (st[2] ? '' : '<button class="btn primary big" data-act="pub" data-c="' + cid + '">모두에게 공개하기</button><button class="btn" data-act="show" data-c="' + cid + '">한 사람에게 보여주기</button>') +
        '<button class="btn" data-act="give" data-c="' + cid + '">건네주기</button></div>' : '') +
      (k.list ? '<div class="cp-nav"><button class="btn" data-act="cprev"' + (i <= 0 ? ' disabled' : '') + '>' + ic('back', 22) + '이전</button><button class="btn" data-act="cnext"' + (i >= k.list.length - 1 ? ' disabled' : '') + '>다음' + ic('next', 22) + '</button></div>'
        : '<button class="btn wide' + (can && !st[2] ? '' : ' primary') + '" data-act="modal-close">' + (can && !st[2] ? '나만 알고 있기' : '닫기') + '</button>') + '</div></div>';
    var b = box.querySelector('.cp-body');
    if (b) b.scrollTop = 0;
    if (S.view) { patch('#g-tabs', tabsHtml(S.view)); }
  }
  // ---- 인물과 메모 (메모는 이 기기에만 저장)
  function memoAll() { var m = lsGet('tn.memo'); return m && S.view && m.g === S.view.gid && m.m ? m.m : {}; }
  function memoSet(id, t) {
    if (!S.view) return;
    var m = memoAll();
    if (t.trim()) m[id] = t; else delete m[id];
    lsSet('tn.memo', { g: S.view.gid, m: m });
  }
  function memoBox(id, ph) { return '<textarea class="memo" data-memo="' + id + '" rows="1" maxlength="1000" placeholder="' + ph + '" aria-label="' + ph + '">' + esc(memoAll()[id] || '') + '</textarea>'; }
  function growMemos() { Array.prototype.forEach.call(document.querySelectorAll('.memo'), function (t) { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 400) + 'px'; }); }
  // ---- 기록: 단계별로 묶고 최근 것이 위로 온다. 실제 시각은 사건 속 시각과 헷갈려서 쓰지 않는다.
  function nameJ(pid, pair) { var n = whoShort(pid); return '<b>' + esc(n) + '</b>' + esc(E.josa(n, pair).slice(n.length)); }
  // 종이 사진은 글씨가 있는 자리를 보여 준다 (img/index.js의 f: 작은 그림 너비%, x%, y%, 큰 그림 y%)
  function clueFocus(cid) { var e = IMGX[viewSid()]; return (e && e.f && e.f[cid]) || null; }
  // 대기실에서 사건 바꾸기: 모인 사람 수보다 적은 인원의 사건은 고를 수 없다
  function scenModal(v) {
    var have = v.players.length, n = S.scenN || SC[v.sid].players;
    return '<h3>다른 사건 고르기</h3><div class="segs">' + [3, 4, 5].map(function (c) {
      return '<button class="seg ' + (n === c ? 'on' : '') + '" data-act="scen-n" data-n="' + c + '"' + (c < have ? ' disabled' : '') + '><b>' + c + '명</b><span>' + (c < have ? '인원이 넘쳐요' : '사건 ' + scenariosFor(c).length + '개') + '</span></button>';
    }).join('') + '</div><div class="cases">' + (scenariosFor(n).map(function (sid) { return scenCard(sid, 'scen-pick', sid === v.sid); }).join('') || '<p class="empty-msg">' + n + '명 사건이 아직 없어요.</p>') + '</div>';
  }
  // @new
  function mainLobby(v) {
    var sc = SC[v.sid], have = v.players.length, need = sc.players - have, cover = imgSrc(v.sid, 'cover');
    var caseCard = '<section class="lob-case">' + (cover ? photoBtn(cover, 'lob-img', '') : '') + '<div class="lob-b"><h2 class="serif">' + esc(sc.title) + '</h2><p>' + sc.players + '명이 함께하는 약 ' + sc.minutes + '분짜리 사건이에요.</p>' +
      (v.me.host ? '<button class="btn sm" data-act="scen">다른 사건 고르기</button>' : '') + '</div></section>', html = '', boss = v.me.host;
    var kn = v.players.filter(function (p) { return p.kn; }), old = v.players.filter(function (p) { return p.old; });
    if (kn.length) html += '<div class="alert red"><b>이미 아는 사건이에요.</b> ' + esc(kn.map(function (p) { return p.name; }).join(', ')) + '님이 이 사건을 해 봤어요. 범인을 알고 있으니 다른 사건을 추천해요.' +
      (v.me.host ? '<button class="btn primary wide" data-act="scen-fresh">아무도 안 해 본 사건으로 바꾸기</button>' : '') + '</div>';
    if (boss && need > 0) html += joinPanel();   // 방장은 친구 부르기가 먼저, 참가자는 어떤 사건인지가 먼저
    if (!boss) html = caseCard + html;
    var rows = v.players.map(function (p) {
      return '<li>' + face('', p.name, p.on ? 'on' : 'off') + '<span class="p-b"><b class="pname">' + esc(p.name) + '</b>' +
        '<small>' + [p.pid === v.me.pid ? '나' : '', p.host ? '방장' : '', p.kn ? '해 본 사건' : '', p.old ? '버전 다름' : '', p.on ? '' : '연결 끊김'].filter(Boolean).join(', ') + '</small></span>' +
        (p.ready ? '<span class="ok">' + ic('check', 22) + '준비</span>' : '') +
        (v.me.host && !p.host ? '<button class="btn sm ghost" data-act="kick" data-pid="' + p.pid + '">내보내기</button>' : '') +
        (p.pid === v.me.pid && !v.me.host ? '<button class="btn sm ghost" data-act="rename">이름 바꾸기</button>' : '') + '</li>';
    }).join('');
    for (var i = have; i < sc.players; i++) rows += '<li class="empty">' + '<span class="face none"><i></i></span><span class="p-b">빈자리</span></li>';
    html += '<section class="card"><h3>모인 사람 ' + have + '/' + sc.players + '</h3><ul class="plist">' + rows + '</ul></section>';
    if (boss) html += caseCard + (need <= 0 ? joinPanel(true) : '');
    if (old.length) html += '<div class="alert">' + esc(old.map(function (p) { return p.name; }).join(', ')) + '님은 다른 버전을 쓰고 있어요. 서로 다른 글이 보일 수 있으니 시작하기 전에 앱을 업데이트하거나 페이지를 새로 열어 주세요.' +
      (v.me.host ? '<button class="btn sm wide" data-act="ver-help">업데이트 방법 보기</button>' : '') + '</div>';
    if (v.me.host && WEB && !wakeOK()) html += '<div class="alert">이 브라우저는 화면 꺼짐을 막을 수 없어요. 방장 폰 화면이 꺼지면 모두 멈추니, 설정에서 화면 자동 꺼짐 시간을 길게 해 주세요.</div>';
    if (!v.me.host && roomCodeNow() && need > 0) html += actionCard('친구 부르기', '친구 목록에서 골라 이 방으로 불러요.', '<button class="btn sm" data-act="fr-invite">초대</button>');
    if (v.players.some(function (p) { return p.pid !== v.me.pid && p.fc && !isFriend(p.fc); })) html += actionCard('함께하는 사람과 친구 맺기', '다음에 바로 초대할 수 있어요.', '<button class="btn sm" data-act="fr-room">친구 추가</button>');
    html += actionCard('처음 해 보나요?', '그림으로 1분이면 규칙을 알 수 있어요.', '<button class="btn sm" data-act="tut-open">보기</button>');
    return html;
  }

  function joinPanel(small) {
    if (WEB) {
      var c = ROOM_CODE || '', qr = S.showQr;
      return '<section class="card join-card"><h3>친구 부르기</h3>' +
        '<button class="room-code" data-act="copy-code" aria-label="방 코드 복사"><small>방 코드</small><b>' + esc(c.slice(0, 3)) + '<i></i>' + esc(c.slice(3)) + '</b><span>눌러서 복사</span></button>' +
        '<button class="btn primary big" data-act="invite">' + ic('link', 24) + '초대 링크 보내기</button>' +
        '<div class="row2"><button class="btn" data-act="qr">' + ic('qr', 22) + (qr ? 'QR 접기' : 'QR 보기') + '</button><button class="btn" data-act="fr-invite">' + ic('people', 22) + '친구 목록</button></div>' +
        (qr ? '<div class="qr">' + qrSvg(inviteUrl()) + '</div>' : '') +
        (small ? '' : '<p class="muted">링크를 누르면 앱 없이 바로 들어와요. 앱에서는 <b>방 참가하기</b>에 코드를 넣어요. 게임이 끝날 때까지 방장은 이 화면을 켜 두세요.</p>') + '</section>';
    }
    var urls = hostUrls();
    if (IN_APP && !urls.length) {
      return '<section class="card join-card"><h3>친구 부르기</h3><div class="alert red">와이파이나 핫스팟에 연결되어 있지 않아요. 와이파이에 연결하거나 이 폰의 핫스팟을 켠 뒤 다시 확인해 주세요.</div>' +
        '<button class="btn wide" data-act="refresh">다시 확인</button></section>';
    }
    var url = urls[0];
    return '<section class="card join-card"><h3>친구 부르기</h3>' +
      '<div class="qr">' + qrSvg(url) + '</div><div class="addr">' + esc(url.replace(/^http:\/\//, '').replace(/\/$/, '')) + '</div>' +
      ul(['모두 **같은 와이파이**나 이 폰의 핫스팟에 연결해요.', '**앱이 있으면** 앱에서 "방 참가하기"를 눌러요.', '**앱이 없으면** 카메라로 QR을 찍어요. 아이폰도 돼요.'], 'bul') +
      (urls.length > 1 ? '<p class="muted">다른 주소: ' + urls.slice(1).map(function (u) { return esc(u.replace(/^http:\/\//, '').replace(/\/$/, '')); }).join(', ') + '</p>' : '') + '</section>';
  }

  function factCards(facts) {
    return '<div class="facts">' + arr(facts).map(function (f) {
      return '<section class="fact"><h4 class="serif">' + esc(f.title) + '</h4>' + paras(f.text) + '</section>';
    }).join('') + '</div>';
  }

  function mainPrologue(v) {
    var sc = SC[v.sid], cover = imgSrc(v.sid, 'cover');
    return (cover ? photoBtn(cover, 'hero', sc.title) : '') +
      '<section class="title-card"><h1 class="serif">' + esc(sc.title) + '</h1><p>' + esc(sc.place) + '</p></section>' +
      '<article class="prose">' + paras(sc.prologue) + '</article>' +
      '<h3 class="sec">모두가 알고 있는 사실</h3>' + factCards(sc.facts) +
      '<p class="hint">한 명이 소리 내어 읽어 주면 더 좋아요.</p>';
  }

  function mainSelect(v) {
    var sc = SC[v.sid];
    var cards = sc.chars.map(function (c) {
      var owner = plByChar(c.id), mine = owner && owner.pid === v.me.pid, taken = owner && !mine, img = imgSrc(v.sid, 'char', c.id);
      return '<section class="char-card ' + (mine ? 'mine' : '') + (taken ? ' taken' : '') + '"><div class="cc-row">' + photoBtn(img, 'portrait', c.name) +
        '<div class="cc-txt"><h3 class="cc-name serif">' + esc(c.name) + '</h3><p class="cc-tag">' + esc(c.tag) + '</p></div></div><p class="cc-pub">' + fmt(c.pub) + '</p>' +
        '<button class="btn wide ' + (mine ? 'done' : taken ? '' : 'primary') + '" data-act="pick" data-c="' + c.id + '"' + (taken ? ' disabled' : '') + '>' +
        (mine ? ic('check', 22) + '내 캐릭터' : taken ? esc(owner.name) + '님이 골랐어요' : '이 캐릭터 고르기') + '</button></section>';
    }).join('');
    return nowBox('누구를 연기할까요?', '공개 소개만 보고 골라요. 비밀은 다음 단계에서 혼자 확인해요.') +
      '<button class="btn wide rand" data-act="randpick">' + ic('dice', 22) + '무작위로 고르기</button>' + cards;
  }

  // 내 캐릭터: 위쪽 줄에서 원하는 부분으로 바로 뛰어갈 수 있다
  function characterSheet(cid) {
    var c = chOf(cid), sc = curSc(), v = S.view;
    if (!c) return '';
    var culprit = sc.culprit === c.id, blocks = [];
    function add(id, chip, title, body, cls) { if (body) blocks.push([id, chip, '<section class="blk ' + (cls || '') + '" id="s-' + id + '"><h3>' + title + '</h3>' + body + '</section>']); }
    var rel = (c.rel || []).map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd>' + fmt(r[1]) + '</dd>'; }).join('');
    var tl = (c.time || []).map(function (t) { return '<li><b>' + esc(t[0]) + '</b><span>' + fmt(t[1]) + '</span></li>'; }).join('');
    var ms = (c.missions || []).map(function (m) { return '<li><b class="pts">' + m.points + '점</b><span>' + fmt(m.text) + '</span></li>'; }).join('');
    add('story', '이야기', '나의 이야기', '<div class="prose">' + paras(c.story) + '</div>');
    add('time', '행적', '그날 밤 나의 행적', tl && '<ol class="tl">' + tl + '</ol>');
    add('know', '보고 들은 것', '내가 보고 들은 것', c.know && c.know.length ? ul(c.know) : '');
    add('secret', '비밀', '숨기고 싶은 것', c.secret && c.secret.length ? paras(c.secret) : '', 'secret');
    add('rel', '관계', '다른 사람들과의 관계', rel && '<dl class="rel">' + rel + '</dl>');
    add('items', '소지품', '처음부터 가진 단서', (c.start || []).length ? '<div class="clues">' + c.start.map(function (k) { return clueRow(k, 'start'); }).join('') + '</div>' : '');
    add('mission', '미션', '나의 미션', '<ul class="missions">' + ms + '</ul>');
    add('tips', '요령', '플레이 요령', c.tips && c.tips.length ? ul(c.tips) : '');
    var img = imgSrc(viewSid(), 'char', c.id);
    return '<section class="me-top">' + photoBtn(img, 'portrait lg', c.name) + '<div class="me-t"><h2 class="serif">' + esc(c.name) + '</h2><p>' + esc(c.tag) + '</p><div class="seal ' + (culprit ? 'red' : '') + '">' + (culprit ? '범인' : '무고') + '</div></div></section>' +
      (culprit ? '<div class="alert red"><b>당신이 범인입니다.</b> 정체를 들키지 않는 것이 목표예요. 범인은 거짓말을 해도 돼요.</div>'
        : '<div class="alert"><b>당신은 범인이 아니에요.</b> 거짓말은 할 수 없지만, 숨기거나 대답을 피할 수는 있어요.</div>') +
      '<nav class="jump" aria-label="바로 가기">' + blocks.map(function (b) { return '<button data-act="jump" data-to="s-' + b[0] + '">' + b[1] + '</button>'; }).join('') + '</nav>' +
      blocks.map(function (b) { return b[2]; }).join('') +
      '<section class="blk"><h3>공개 소개</h3><p class="muted">모두가 아는 내용이에요.</p><p>' + fmt(c.pub) + '</p></section>';
  }

  function ruleBox() {
    return '<div class="rulebox"><b>범인만 거짓말을 할 수 있어요.</b> 나머지는 거짓말은 안 되지만, 숨기거나 대답을 피할 수는 있어요.</div>';
  }

  function mainIntro(v) {
    var list = v.players.map(function (p, i) {
      var c = chOf(p.cid), me = p.pid === v.me.pid;
      return '<li class="order ' + (me ? 'me' : '') + '"><b class="num">' + (i + 1) + '</b>' + face(c.id, c.name, 'lg') + '<div><h3 class="serif">' + esc(c.name) + '</h3><p class="cc-tag">' + esc(c.tag) + (me ? ', <b>나</b>' : ', ' + esc(p.name)) + '</p><p>' + fmt(c.pub) + '</p></div></li>';
    }).join('');
    return nowBox('돌아가며 자기소개를 해요', '아래 순서대로 한 명씩, 1분 안팎으로 내 인물을 소개하세요. 공개 소개를 바탕으로 원하는 만큼만 말하면 돼요.') +
      '<ol class="orders">' + list + '</ol>' + ruleBox();
  }

  function invRound(v) { return v.phase === 'inv1' ? '1차' : '2차'; }
  function myTurn(v) { return !!(v.turn && v.turn.cur === v.me.pid); }
  function turnIdle(v) {
    var t = v.turn;
    return !!(t && t.cur && t.cur !== v.me.pid && (Date.now() + S.offset) - t.t0 >= t.idle);
  }
  function iStopped(v) { return !!(v.turn && v.turn.stop.indexOf(v.me.pid) >= 0); }

  // card draw that fixes the investigation order (1 goes first)
  function drawPanel(v) {
    var d = v.draw, mineDone = d.mine != null;
    var cards = d.cards.map(function (c, i) {
      if (c.by) {
        var me = c.by === v.me.pid;
        return '<div class="pcard up' + (me ? ' mine' : '') + (me && S.flipSlot === i && Date.now() < S.flipUntil ? ' flip' : '') + '"><b>' + c.v + '</b><small>' + esc(me ? '나' : whoShort(c.by)) + '</small></div>';
      }
      return mineDone ? '<div class="pcard back dim" aria-hidden="true">' + moonSvg(0.5) + '</div>'
        : '<button class="pcard back" data-act="draw" data-i="' + i + '" aria-label="카드 ' + (i + 1) + ' 뽑기">' + moonSvg(0.5) + '</button>';
    }).join('');
    var waiting = v.players.filter(function (p) { return !d.cards.some(function (c) { return c.by === p.pid; }); });
    var names = waiting.map(function (p) { return esc(whoShort(p.pid)); }).join(', ');
    return nowBox(mineDone ? (d.cards[d.mine] ? d.cards[d.mine].v + '번째로 조사해요' : '순서를 뽑았어요') : '카드를 한 장 뽑으세요',
      mineDone ? names + '님이 뽑기를 기다리고 있어요.' : '숫자가 작은 사람부터 한 명씩 장소를 골라 조사해요.', mineDone ? '' : 'my') +
      '<div class="deck n' + d.cards.length + '">' + cards + '</div>';
  }

  function turnPanel(v) {
    var t = v.turn, mine = myTurn(v), btns = '', now;
    var items = t.order.map(function (pid, i) {
      var stop = t.stop.indexOf(pid) >= 0, left = t.left[pid] || 0, p = plOf(pid), c = p && chOf(p.cid);
      var cls = (pid === t.cur ? 'cur' : '') + ((stop || !left) && pid !== t.cur ? ' off' : '') + (pid === v.me.pid ? ' me' : '');
      return '<li class="' + cls + '">' + face(c && c.id, whoShort(pid)) + '<b>' + esc(pid === v.me.pid ? '나' : whoShort(pid)) + '</b><small>' + (stop ? '마침' : left ? left + '번 남음' : '끝') + '</small></li>';
    }).join('');
    if (t.done) now = nowBox('조사가 모두 끝났어요', '얻은 단서를 살펴본 뒤 아래 단추를 눌러 주세요.');
    else if (mine) {
      now = nowBox('내 차례예요', '조사할 장소를 하나 골라 주세요. 기회가 <b>' + v.me.picks + '번</b> 남았어요.', 'my');
      btns = '<button class="link" data-act="stopinv">그만 조사하기</button>';
    } else {
      var n = turnsAhead(v), has = v.me.picks > 0 && !iStopped(v);
      now = nowBox(esc(ig(whoShort(t.cur))) + ' 조사하고 있어요', has ? (n <= 1 ? '<b>다음이 내 차례예요.</b>' : '내 앞에 <b>' + n + '명</b> 있어요.') + ' 내 기회는 ' + v.me.picks + '번 남았어요.' : '내 조사는 끝났어요. 얻은 단서를 살펴보세요.');
      if (turnIdle(v)) btns += '<button class="btn sm" data-act="tskip">' + esc(whoShort(t.cur)) + ' 차례 넘기기</button>';
      if (has) btns += '<button class="link" data-act="stopinv">그만 조사하기</button>';
    }
    return now + '<ol class="torder n' + t.order.length + '" aria-label="조사 순서">' + items + '</ol>' + (btns ? '<div class="turn-btns">' + btns + '</div>' : '');
  }

  function mainInv(v) {
    var sc = curSc(), me = v.me, mine = myTurn(v), open = [], shut = [];
    var html = v.turn ? turnPanel(v) : v.draw ? drawPanel(v) : '';
    sc.locs.forEach(function (l) {
      var st = null;
      for (var j = 0; j < v.locs.length; j++) if (v.locs[j].id === l.id) st = v.locs[j];
      if (!st) return;   // 방장 판에 없는 장소
      var own = l.owner && l.owner === me.cid, can = !own && st.left > 0 && me.picks > 0 && mine;
      var later = v.phase === 'inv1' && l.clues.some(function (k) { return (clueOf(k).round || 1) > 1; });
      var meta = own ? '내 방이라 내가 조사할 수 없어요' : st.left > 0 ? (st.few || l.owner ? '단서가 있어요' : '단서 ' + st.left + '개')
        : (st.n === 0 && later) ? '2차 조사 때 열려요' : '더 찾을 것이 없어요';
      (own || !st.left ? shut : open).push('<section class="loc' + (own || !st.left ? ' off' : '') + '"><div class="loc-b"><h4 class="serif">' + esc(l.name) + '</h4><p>' + fmt(l.desc) + '</p><span class="loc-m">' + esc(meta) + '</span></div>' +
        photoBtn(imgSrc(v.sid, 'loc', l.id), 'loc-img', l.name) + (can ? '<button class="btn primary wide" data-act="inv" data-l="' + l.id + '">여기 조사하기</button>' : '') + '</section>');
    });
    var got = v.mine.filter(function (x) { return (chOf(me.cid) || {}).start ? chOf(me.cid).start.indexOf(x.c) < 0 : true; });
    if (got.length && !mine) html += '<h3 class="sec">내가 얻은 단서</h3><div class="clues">' + got.slice().reverse().map(function (x) { return clueRow(x.c, 'got'); }).join('') + '</div>';
    if (open.length) html += '<h3 class="sec">' + (v.phase === 'inv2' ? '조사할 수 있는 장소 (새 단서가 나타났어요)' : '조사할 수 있는 장소') + '</h3>' + open.join('');
    if (shut.length) html += '<h3 class="sec">지금은 조사할 수 없는 곳</h3>' + shut.join('');
    return html;
  }

  // 단서 한 장: 제목, 내용 두 줄, 상태와 찾은 곳, 오른쪽에 사진
  function clueRow(cid, list) {
    var c = clueOf(cid), st = clueState(cid), img = imgSrc(viewSid(), 'clue', cid), f = clueFocus(cid), fresh = S.view && readClues().indexOf(cid) < 0;
    return '<button class="clue' + (fresh ? ' new' : '') + '" data-act="clue" data-c="' + cid + '" data-l="' + (list || '') + '"><span class="clue-b"><b class="clue-t serif">' + (fresh ? '<em>새 단서</em>' : '') + esc(c.title) + '</b>' +
      '<span class="clue-x">' + esc(arr(c.text).join(' ').replace(/\*\*/g, '')) + '</span><span class="clue-m">' + (st[1] ? '<em class="st ' + st[0] + '">' + esc(st[1]) + '</em>' : '') + '<span>' + esc(clueSource(cid)) + '</span></span></span>' +
      (img ? '<span class="clue-p" style="background-image:url(' + esc(img) + ')' + (f ? ';background-size:' + f[0] + '%;background-position:' + f[1] + '% ' + f[2] + '%' : '') + '"></span>' : '') + '</button>';
  }

  function questionsPreview() {
    var sc = curSc(), qs = sc.questions || [];
    // A question that names one of the characters ("why did A go there?") tells everybody that A is not the culprit,
    // so its text waits until the vote.
    var names = [];
    sc.chars.forEach(function (c) { var n = String(c.name).replace(/\s/g, ''); names.push(c.name, n); if (/^[가-힣]{3}$/.test(n)) names.push(n.slice(1)); });
    var hid = function (t) { return names.some(function (n) { return n.length > 1 && t.indexOf(n) >= 0; }); };
    return '<ol class="qprev"><li>범인은 누구인가?</li>' + qs.map(function (q) {
      return hid(q.text) ? '<li class="muted">이 질문은 투표할 때 보여 드려요.</li>' : '<li>' + fmt(q.text) + '</li>';
    }).join('') + '</ol>';
  }

  function mainDisc(v) {
    var final = v.phase === 'disc2', pubs = clueIds(v, 'pub');
    return nowBox(final ? '마지막으로 이야기해요' : '단서를 맞춰 보세요', final ? '범인이 누구인지 의견을 모아 보세요. 이 토론이 끝나면 바로 투표해요.' : '한 명씩 그날 밤 어디서 무엇을 했는지 말하고, 앞뒤가 안 맞는 시각을 찾아보세요.') + ruleBox() +
      '<div class="row2"><button class="btn" data-act="tab" data-tab="clues" data-ct="mine">' + ic('clues', 22) + '내 단서 ' + v.mine.length + '</button><button class="btn" data-act="tab" data-tab="people">' + ic('people', 22) + '인물과 메모</button></div>' +
      (final ? '<section class="card"><h3>곧 투표할 질문</h3>' + questionsPreview() + '<p class="muted">추가 질문을 맞혀도 점수를 얻어요.</p></section>' : '') +
      '<h3 class="sec">모두에게 공개된 단서 ' + pubs.length + '</h3>' + (pubs.length ? '<div class="clues">' + pubs.map(function (c) { return clueRow(c, 'pub'); }).join('') + '</div>' : '<p class="empty-msg">아직 공개된 단서가 없어요.<br>내 단서를 열어 <b>모두에게 공개</b>해 보세요.</p>');
  }

  function mainEvent() {
    var ev = curSc().event;
    return '<section class="title-card"><h1 class="serif">' + esc(ev.title) + '</h1><p>새로 밝혀진 사실이에요</p></section>' +
      '<article class="prose">' + paras(ev.text) + '</article>' + (ev.facts ? '<h3 class="sec">모두가 알게 된 사실</h3>' + factCards(ev.facts) : '');
  }

  // 범인을 정하고 추가 질문을 본 뒤에 새로고침해도 지목은 그대로다.
  function lockedDraft(v) {
    var l = v.phase === 'vote' && lsGet('tn.vlock');
    return l && l.k === v.gid + '|' + v.me.pid ? { c: l.c, a: {}, lock: true } : null;
  }

  // 투표: 범인을 먼저 정한 뒤에 추가 질문이 나온다. 질문이 범인을 알려 줄 수 있기 때문이다.
  function mainVote(v) {
    var sc = curSc(), run = v.phase === 'runoff', mine = v.vote.mine, me = v.me;
    if (mine && !S.voteEdit) {
      var cid = run ? mine : mine.c;
      var ans = !run ? (sc.questions || []).map(function (q) { return '<li>' + fmt(q.text) + '<b>' + esc(q.options[mine.a[q.id]]) + '</b></li>'; }).join('') : '';
      return nowBox('투표했어요', '모두 투표하면 결과가 공개돼요. 그 전까지는 ' + (run ? '바꿀 수 있어요.' : '추가 질문의 답을 바꿀 수 있어요.')) +
        '<section class="card picked">' + face(cid, chOf(cid).name, 'xl') + '<div><small>내가 지목한 사람</small><h3 class="serif">' + esc(chOf(cid).name) + '</h3></div></section>' +
        (ans ? '<section class="card"><h3>내가 고른 답</h3><ol class="qprev ans">' + ans + '</ol></section>' : '') +
        '<button class="btn wide" data-act="vote-edit">' + (run ? '다시 고르기' : '질문 답 바꾸기') + '</button>';
    }
    var d = S.voteDraft || (S.voteDraft = lockedDraft(v) || { c: null, a: {} });
    if (!run && !d.c && mine) d.c = mine.c;
    if (!run && mine) d.lock = true;
    var cands = run ? v.vote.cand : sc.chars.map(function (c) { return c.id; });
    var opts = cands.filter(function (c) { return c !== me.cid; }).map(function (c) {
      var ch = chOf(c), p = plByChar(c);
      return '<button class="vopt ' + (d.c === c ? 'on' : '') + '" data-act="vote-c" data-c="' + c + '" aria-pressed="' + (d.c === c) + '">' + face(c, ch.name, 'v') + '<b class="serif">' + esc(ch.name) + '</b><small>' + esc(p ? p.name : '') + '</small><i class="vk">' + ic('check', 24) + '</i></button>';
    }).join('');
    if (run) {
      var fc = v.vote.first || {};
      return nowBox('표가 같아요. 한 번 더 투표해요', '2분쯤 더 이야기한 뒤 아래 후보 중에서 골라 주세요. 이번에도 같으면 아무도 지목되지 않아요.') +
        '<p class="tally">' + Object.keys(fc).map(function (c) { return esc(chOf(c).name) + ' <b>' + fc[c] + '표</b>'; }).join(', ') + '</p><div class="vgrid">' + opts + '</div>';
    }
    if (!d.lock) return nowBox('범인은 누구일까요?', '정하고 나면 추가 질문이 나와요. 그 뒤에는 바꿀 수 없으니 신중하게 골라 주세요.') + '<div class="vgrid">' + opts + '</div>';
    return '<section class="card picked">' + face(d.c, chOf(d.c).name, 'xl') + '<div><small>내가 지목한 사람</small><h3 class="serif">' + esc(chOf(d.c).name) + '</h3></div></section>' +
      nowBox('추가 질문에 답해 주세요', '맞히면 점수를 더 얻어요.') +
      (sc.questions || []).map(function (q) {
        return '<section class="card"><h3>' + fmt(q.text) + '</h3><div class="qopts">' + q.options.map(function (o, i) {
          return '<button class="qopt ' + (d.a[q.id] === i ? 'on' : '') + '" data-act="vote-a" data-q="' + q.id + '" data-i="' + i + '" aria-pressed="' + (d.a[q.id] === i) + '"><i>' + ic('check', 20) + '</i><span>' + esc(o) + '</span></button>';
        }).join('') + '</div></section>';
      }).join('');
  }

  function tallyHtml(counts, r) {
    var sc = curSc(), max = 0, k;
    for (k in counts) if (counts[k] > max) max = counts[k];
    return sc.chars.slice().sort(function (a, b) { return (counts[b.id] || 0) - (counts[a.id] || 0); }).map(function (c) {
      var n = counts[c.id] || 0;
      return '<div class="bar-row' + (r.accused === c.id ? ' hit' : '') + '">' + face(c.id, c.name) + '<span class="serif">' + esc(c.name) + '</span>' +
        '<span class="bar-track"><span class="bar-fill" style="width:' + (max ? Math.round(n / max * 100) : 0) + '%"></span></span><b>' + n + '표</b></div>';
    }).join('');
  }

  function mainResult(v) {
    var r = v.result, counts = r.runCounts || r.counts, votes = r.rvotes || r.votes;
    var lines = Object.keys(votes).map(function (pid) { return '<li><b>' + esc(whoShort(pid)) + '</b>의 지목은 <b>' + esc(chOf(votes[pid]).name) + '</b></li>'; }).join('');
    var accused = r.accused ? chOf(r.accused) : null, ap = r.accused ? plByChar(r.accused) : null;
    var culprit = chOf(r.culprit), cp = plByChar(r.culprit);
    var verdict = r.caught ? '<h2 class="verdict good serif">범인이 맞습니다!</h2>'
      : accused ? '<h2 class="verdict bad serif">범인이 아닙니다</h2>' : '<h2 class="verdict bad serif">아무도 지목되지 않았습니다</h2>';
    return '<section class="card reveal r1"><h3>' + (r.runCounts ? '결선 투표 결과' : '투표 결과') + '</h3>' + tallyHtml(counts, r) + '<ul class="votes">' + lines + '</ul></section>' +
      '<section class="card reveal r2 center-text"><p class="muted">가장 많이 지목된 사람</p>' +
      (accused ? face(accused.id, accused.name, 'xxl') + '<h1 class="serif">' + esc(accused.name) + '</h1><p class="muted">' + esc(ap ? ap.name + '님' : '') + '</p>' : '<h2>표가 같아서 지목하지 못했어요</h2>') + '</section>' +
      '<section class="card reveal r3 center-text">' + verdict +
      (!r.caught ? face(culprit.id, culprit.name, 'xxl') + '<p>진범은 <b class="serif">' + esc(culprit.name) + '</b>, ' + esc(cp ? cp.name + '님' : '') + '이었어요.</p>' : '<p>' + esc(culprit.name) + '의 범행이 밝혀졌어요.</p>') + '</section>';
  }

  function mainEnd(v) {
    var sc = curSc(), r = v.result, t = S.endTab;
    var tabs = [['truth', '진상'], ['score', '점수'], ['epi', '뒷이야기'], ['ans', '정답']].map(function (x) {
      return '<button class="seg one ' + (t === x[0] ? 'on' : '') + '" data-act="etab" data-t="' + x[0] + '" aria-pressed="' + (t === x[0]) + '">' + x[1] + '</button>';
    }).join('');
    var body = '';
    if (t === 'truth') {
      var tr = sc.truth, cul = chOf(sc.culprit);
      body = '<section class="title-card"><h1 class="serif">' + esc(tr.title || sc.title) + '</h1></section>' +
        '<section class="card picked">' + face(cul.id, cul.name, 'xl') + '<div><small>범인</small><h3 class="serif">' + esc(cul.name) + '</h3></div></section>' +
        '<article class="prose">' + paras(tr.story) + '</article>' +
        (tr.timeline ? '<h3 class="sec">실제로 일어난 일</h3><ol class="tl">' + tr.timeline.map(function (x) { return '<li><b>' + esc(x[0]) + '</b><span>' + fmt(x[1]) + '</span></li>'; }).join('') + '</ol>' : '') +
        (tr.keys ? '<h3 class="sec">결정적 단서</h3>' + ul(tr.keys) : '') +
        (tr.herrings ? '<h3 class="sec">수상했지만 범인이 아니었던 이유</h3>' + ul(tr.herrings) : '');
    } else if (t === 'score') {
      var sorted = r.scores.slice().sort(function (a, b) { return b.total - a.total; });
      body = sorted.map(function (s) {
        var p = plOf(s.pid), c = chOf(p.cid), rank = 1 + sorted.filter(function (o) { return o.total > s.total; }).length;
        var line = function (ok, text, pts) { return '<li class="' + (ok ? 'ok' : 'no') + '"><span class="mk">' + ic(ok ? 'check' : 'x', 20) + '</span><span>' + text + '</span><b>' + (ok ? '+' + pts : '0') + '</b></li>'; };
        return '<section class="card score"><div class="score-h">' + face(c.id, c.name, 'lg') + '<div><h3 class="serif">' + esc(c.name) + '</h3><p>' + esc(p.name) + (sc.culprit === c.id ? ' <span class="tag red">범인</span>' : '') + '</p></div><div class="total"><small>' + rank + '등</small><b>' + s.total + '점</b></div></div>' +
          '<ul class="mres">' + s.ms.map(function (m) { return line(m.ok, fmt(c.missions[m.i].text), m.pts); }).join('') + s.qs.map(function (q, qi) { return line(q.ok, '추가 질문 ' + (qi + 1), q.pts); }).join('') + '</ul></section>';
      }).join('');
    } else if (t === 'epi') {
      body = sc.chars.map(function (c) {
        var e = c.epi, text = typeof e === 'string' ? e : (r.caught ? e.caught : e.free), p = plByChar(c.id);
        return '<section class="card"><div class="score-h">' + face(c.id, c.name, 'lg') + '<div><h3 class="serif">' + esc(c.name) + '</h3><p>' + esc(p ? p.name : '') + '</p></div></div>' + paras(text) + '</section>';
      }).join('');
    } else {
      body = '<section class="card"><h3>범인은 누구인가?</h3><p class="answer">' + esc(chOf(sc.culprit).name) + '</p></section>' +
        (sc.questions || []).map(function (q) {
          return '<section class="card"><h3>' + fmt(q.text) + '</h3><p class="answer">' + esc(q.options[q.answer]) + '</p>' + (q.why ? '<p>' + fmt(q.why) + '</p>' : '') + '</section>';
        }).join('');
    }
    return '<div class="segs">' + tabs + '</div>' + body;
  }

  // ---------------------------------------------------------------- tabs
  function tabClues(v) {
    var t = S.clueTab, facts = publicFacts(), all = clueIds(v, 'all'), mine = clueIds(v, 'mine'), pub = clueIds(v, 'pub'), seen = clueIds(v, 'seen');
    var others = pub.filter(function (c) { return mine.indexOf(c) < 0; });
    var segs = [['all', '전체', all.length], ['mine', '내 단서', mine.length], ['pub', '공개', pub.length], ['seen', '본 단서', seen.length], ['facts', '사건 정보', facts.length]].map(function (x) {
      return '<button class="seg ' + (t === x[0] ? 'on' : '') + '" data-act="ctab" data-t="' + x[0] + '" aria-pressed="' + (t === x[0]) + '"><b>' + x[2] + '</b><span>' + x[1] + '</span></button>';
    }).join('');
    var body, none = function (m) { return '<p class="empty-msg">' + m + '</p>'; };
    var part = function (title, ids) { return ids.length ? '<h3 class="sec">' + title + '</h3>' + clueList(ids, 'all') : ''; };
    if (t === 'mine') body = mine.length ? clueList(mine, 'mine') : none('아직 가진 단서가 없어요.<br>조사 차례에 장소를 고르면 단서를 얻어요.');
    else if (t === 'pub') body = pub.length ? clueList(pub, 'pub') : none('아직 공개된 단서가 없어요.');
    else if (t === 'seen') body = seen.length ? clueList(seen, 'seen') : none('다른 사람이 나에게 보여준 단서가 여기에 모여요.');
    else if (t === 'facts') body = factCards(facts);
    else body = all.length ? part('내 단서', mine) + part('다른 사람이 공개한 단서', others) + part('나에게 보여준 단서', seen) : none('아직 단서가 없어요.<br>조사 차례에 장소를 고르면 단서를 얻어요.');
    return '<div class="segs s5">' + segs + '</div>' + body;
  }

  function tabPeople(v) {
    var sc = curSc(), went = {}, gave = {};
    v.log.forEach(function (e) { if (e.k === 'inv') { var n = (locOf(e.l) || {}).name; went[e.p] = went[e.p] || []; if (n && went[e.p].indexOf(n) < 0) went[e.p].push(n); } });
    v.pub.forEach(function (x) { gave[x.by] = (gave[x.by] || 0) + 1; });
    return sc.chars.map(function (c) {
      var p = plByChar(c.id), me = p && p.pid === v.me.pid, w = p && went[p.pid], g = p && gave[p.pid];
      return '<section class="card person"><div class="cc-row">' + photoBtn(imgSrc(viewSid(), 'char', c.id), 'portrait', c.name) + '<div class="cc-txt"><h3 class="cc-name serif">' + esc(c.name) + '</h3><p class="cc-tag">' + esc(c.tag) + '</p>' +
        (p ? '<p class="cc-who">' + (me ? '<b>내 캐릭터</b>' : esc(p.name) + '님이 연기해요') + '</p>' : '') + '</div></div><p>' + fmt(c.pub) + '</p>' +
        (w && w.length ? '<p class="trace"><b>조사한 곳</b> ' + esc(w.join(', ')) + (g ? '<br><b>공개한 단서</b> ' + g + '개' : '') + '</p>' : '') + (me ? '' : memoBox(c.id, '이 사람에 대한 메모 (나만 보여요)')) + '</section>';
    }).join('') + '<section class="card person"><h3>그 밖의 메모</h3>' + memoBox('_', '떠오른 생각을 적어 두세요 (나만 보여요)') + '</section>';
  }

  function logText(e) {
    switch (e.k) {
      case 'join': return esc((plOf(e.p) || {}).name || '누군가') + '님이 들어왔어요';
      case 'kick': return esc(e.name) + '님이 나갔어요';
      case 'inv': return nameJ(e.p, '이/가') + ' ' + esc(E.josa((locOf(e.l) || {}).name || '장소', '을/를')) + ' 조사했어요';
      case 'draw': return nameJ(e.p, '이/가') + ' 순서 카드 ' + e.v + '번을 뽑았어요';
      case 'order': return '조사 순서: ' + (e.order || []).map(function (p) { return esc(whoShort(p)); }).join(', ');
      case 'stop': return nameJ(e.p, '이/가') + ' 조사를 마쳤어요' + (e.left ? ' (기회 ' + e.left + '번 남김)' : '');
      case 'tskip': return '<b>' + esc(whoShort(e.p)) + '</b>의 차례를 넘겼어요';
      case 'tdone': return '조사 차례가 모두 끝났어요';
      case 'pub': return nameJ(e.p, '이/가') + ' 단서를 공개했어요<button class="log-c serif" data-act="clue" data-c="' + esc(e.c) + '">' + esc(clueOf(e.c).title) + '</button>';
      case 'show': return nameJ(e.p, '이/가') + ' <b>' + esc(whoShort(e.to)) + '</b>에게 단서를 보여줬어요';
      case 'give': return nameJ(e.p, '이/가') + ' <b>' + esc(whoShort(e.to)) + '</b>에게 단서를 건네줬어요';
      default: return '';
    }
  }

  function tabLog(v) {
    var groups = [{ name: '대기실', l: [] }], where = {}, names = [];
    v.log.forEach(function (e) {
      if (e.k === 'ph') { groups.push({ name: PN[e.ph], l: [] }); return; }
      var t = logText(e), n = e.k === 'inv' && (locOf(e.l) || {}).name;
      if (t) groups[groups.length - 1].l.push('<li class="k-' + e.k + '">' + t + '</li>');
      if (n) { if (!where[n]) { where[n] = []; names.push(n); } where[n].push(whoShort(e.p)); }
    });
    return (names.length ? '<section class="card"><h3>누가 어디를 조사했나</h3><ul class="where">' + names.map(function (n) {
      return '<li><b>' + esc(n) + '</b><span>' + esc(where[n].filter(function (x, i, a) { return a.indexOf(x) === i; }).join(', ')) + '</span></li>';
    }).join('') + '</ul></section>' : '') +
      (groups.reverse().map(function (g) { return g.l.length ? '<h3 class="sec">' + esc(g.name) + '</h3><ul class="log">' + g.l.reverse().join('') + '</ul>' : ''; }).join('') || '<p class="empty-msg">아직 기록이 없어요.</p>');
  }

  // ---------------------------------------------------------------- dock
  // 맨 아래 단추 줄: 지금 누를 수 있는 것 하나, 또는 무엇을 기다리는지
  function dockHtml(v) {
    if (S.tab !== 'main' && reached('brief')) return '';
    var sc = SC[v.sid], n = v.players.length, out = '';
    var gone = v.players.some(function (p) { return !p.on; });
    var skip = (gone && reached('brief') && v.phase !== 'end' && !v.skip)
      ? '<button class="btn sm wide" data-act="skip">연결 끊긴 사람 기다리지 않기</button>'
      : gone && (v.phase === 'prologue' || v.phase === 'select') ? '<p class="dock-note">끊긴 사람이 돌아오면 이어져요. ' + (v.me.host ? '안 돌아오면 메뉴에서 대기실로 돌아가기를 눌러 주세요.' : '안 돌아오면 방장이 대기실로 되돌릴 수 있어요.') + '</p>' : '';
    var st = function (t) { return '<div class="dock-st">' + t + '</div>'; };
    if (v.phase === 'vote' || v.phase === 'runoff') {
      var d = S.voteDraft, run = v.phase === 'runoff', left = v.players.filter(function (p) { return v.vote.done.indexOf(p.pid) < 0; }).map(function (p) { return p.name; });
      if (v.vote.mine && !S.voteEdit) out = st('<b>' + v.vote.done.length + '/' + n + '명 투표</b>' + (left.length ? ' ' + esc(left.join(', ')) + '님을 기다려요' : ''));
      else if (!run && !(d && d.lock)) out = '<button class="btn primary big" data-act="vote-lock"' + (d && d.c ? '' : ' disabled') + '>' + (d && d.c ? esc(E.josa(chOf(d.c).name, '으로/로')) + ' 정하기' : '한 사람을 골라 주세요') + '</button>';
      else {
        var miss = run ? (d && d.c ? 0 : 1) : (sc.questions || []).filter(function (q) { return d.a[q.id] == null; }).length;
        out = '<button class="btn primary big" data-act="vote-submit"' + (miss ? ' disabled' : '') + '>' + (miss ? (run ? '한 사람을 골라 주세요' : '질문 ' + miss + '개가 남았어요') : v.vote.mine ? '다시 투표하기' : '투표하기') + '</button>';
      }
      return '<div class="dock-in">' + out + skip + '</div>';
    }
    if (v.phase === 'end') return v.me.host ? '<div class="dock-in"><button class="btn big" data-act="restart">같은 사람들과 새 게임</button></div>' : '';
    var ready = v.players.filter(function (p) { return p.ready; }).length, wait = v.players.filter(function (p) { return !p.ready; });
    var inv = (v.phase === 'inv1' || v.phase === 'inv2') && !(v.turn && v.turn.done) && !v.me.ready;
    if (inv || (v.phase === 'select' && !v.me.cid)) return skip ? '<div class="dock-in">' + skip + '</div>' : '';   // 할 일은 화면 위에 적혀 있다
    if (v.phase === 'lobby' && n < sc.players) return '<div class="dock-in">' + st((sc.players - n) + '명이 더 들어오면 시작해요') + '</div>';
    return '<div class="dock-in"><div class="ready-row"><button class="ready-n" data-act="who-ready" aria-label="준비한 사람 보기"><b>' + ready + '/' + n + '</b><small>준비</small></button>' +
      (v.me.ready ? '<button class="btn big done two" data-act="ready"><b>' + ic('check', 22) + '준비했어요</b><small>' + (wait.length ? esc(wait.map(function (p) { return p.name; }).join(', ')) + '님을 기다려요' : '곧 넘어가요') + '</small></button>'
        : '<button class="btn primary big" data-act="ready">' + esc(READY_LABEL[v.phase]) + '</button>') + '</div>' + skip + '</div>';
  }

  // ---------------------------------------------------------------- overlays
  function openModal(html, cls) {
    var root = $('#modal-root');
    var wrap = document.createElement('div');
    wrap.className = 'modal ' + (cls || '');
    // 긴 창도 바로 닫을 수 있게 오른쪽 위에 닫기를 붙인다 (예/아니요를 묻는 창은 빼고)
    var x = /^<(h3|section)/.test(html) && html.indexOf('data-act="ok"') < 0 ? '<button class="icon-btn m-x" data-act="modal-close" aria-label="닫기">' + ic('x', 26) + '</button>' : '';
    wrap.innerHTML = '<div class="modal-bg" data-act="modal-close"></div><div class="sheet-m" role="dialog">' + x + html + '</div>';
    root.appendChild(wrap);
    var m = { el: wrap, onOk: null, onTarget: null, at: Date.now() };
    modals.push(m);
    requestAnimationFrame(function () { wrap.classList.add('in'); });
    return m;
  }
  function closeModal() {
    var m = modals.pop();
    if (!m) return false;
    m.el.classList.remove('in');
    if (m.clue && S.screen === 'game') setTimeout(render, 0);   // 읽은 단서의 '새 단서' 표시를 지운다
    setTimeout(function () { if (m.el.parentNode) m.el.parentNode.removeChild(m.el); }, 180);
    return true;
  }
  function closeAllModals() { while (modals.length) closeModal(); }
  function modalAlert(title, body) {
    openModal('<h3>' + esc(title) + '</h3>' + (body ? '<p>' + fmt(body) + '</p>' : '') + '<button class="btn primary wide" data-act="modal-close">확인</button>');
  }
  function confirmStopInv() {
    var v = S.view;
    if (!v) return;
    var n = v.me.picks, r1 = v.phase === 'inv1';
    confirmBox('조사를 마칠까요?', n ? ('남은 조사 기회 ' + n + '회는 ' + (r1 ? '2차 조사로 넘어가요.' : '사라져요.')) : '이번 조사에서 남은 차례를 건너뛰어요.',
      '조사 마치기', function () { act({ t: 'stopinv' }); });
  }

  function confirmBox(title, body, ok, cb, danger) {
    var m = openModal('<h3>' + esc(title) + '</h3>' + (body ? '<p>' + fmt(body) + '</p>' : '') +
      '<div class="row"><button class="btn ghost" data-act="modal-close">취소</button><button class="btn ' + (danger ? 'danger' : 'primary') + '" data-act="ok">' + esc(ok) + '</button></div>');
    m.onOk = cb;
  }
  function inputBox(title, placeholder, value, ok, cb) {
    var m = openModal('<form data-form="modal-input"><h3>' + esc(title) + '</h3><input id="m-input" maxlength="10" autocomplete="off" placeholder="' + esc(placeholder) + '" value="' + esc(value || '') + '">' +
      '<div class="row"><button class="btn ghost" type="button" data-act="modal-close">취소</button><button class="btn primary" type="submit">' + esc(ok) + '</button></div></form>');
    m.onOk = cb;
    setTimeout(function () { var i = $('#m-input'); if (i) i.focus(); }, 50);
  }
  function chooseTarget(title, cb, sub) {
    var v = S.view;
    var list = v.players.filter(function (p) { return p.pid !== v.me.pid; }).map(function (p) {
      return '<button class="who" data-act="target" data-pid="' + p.pid + '">' + face(p.cid, whoShort(p.pid)) + '<span class="p-b"><b class="serif">' + esc(whoShort(p.pid)) + '</b><small>' + esc(p.name) + '</small></span>' + ic('next', 22) + '</button>';
    }).join('');
    var m = openModal('<h3>' + esc(title) + '</h3>' + (sub ? '<p class="muted">' + esc(sub) + '</p>' : '') + '<div class="targets">' + list + '</div><button class="btn ghost wide" data-act="modal-close">취소</button>');
    m.onTarget = cb;
  }

  // ---- 단서 보기: 화면 가득 크게. 목록에서 열면 앞뒤 단서로 바로 넘어간다.
  function openClue(cid, opts) {
    opts = opts || {};
    if (!curSc() || !S.view) return;
    var m = openModal('', 'clue-modal');
    m.clue = { c: cid, list: opts.list && opts.list.length > 1 ? opts.list : null, fresh: !!opts.fresh, note: opts.note || '' };
    var box = m.el.querySelector('.sheet-m'), t0 = null;
    box.addEventListener('touchstart', function (e) { t0 = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
    box.addEventListener('touchend', function (e) {
      if (!t0 || !m.clue.list || document.querySelector('.pz')) { t0 = null; return; }
      var p = e.changedTouches[0], dx = p.clientX - t0.x, dy = p.clientY - t0.y;
      t0 = null;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) turnClue(dx < 0 ? 1 : -1);
    }, { passive: true });
    drawClue(m, 0);
  }

  // 단계가 바뀔 때 잠깐 뜨는 안내. 누르면 바로 사라진다.
  function interstitial(text, line, k) {
    var old = document.querySelector('.inter');
    if (old) old.parentNode.removeChild(old);
    var el = document.createElement('div');
    el.className = 'inter';
    el.innerHTML = '<div class="inter-in">' + moonSvg(k == null ? 1 : k, 'xl') + '<div class="inter-t serif">' + esc(text) + '</div>' + (line ? '<p>' + esc(line) + '</p>' : '') + '</div>';
    document.body.appendChild(el);
    function gone() { if (el.parentNode) el.parentNode.removeChild(el); }
    el.onclick = gone;
    setTimeout(function () { el.classList.add('out'); }, 1900);
    setTimeout(gone, 2350);
  }

  function toast(msg, ms, onTap) {
    var root = $('#toast-root'), el = document.createElement('div');
    el.className = 'toast' + (onTap ? ' tap' : '');
    el.textContent = msg;
    if (onTap) el.onclick = function () { onTap(); if (el.parentNode) el.parentNode.removeChild(el); };
    root.appendChild(el);
    while (root.children.length > 3) root.removeChild(root.firstChild);
    setTimeout(function () { el.classList.add('out'); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 300); }, ms || 3000);
  }

  function menu() {
    var v = S.view, host = IS_HOST;
    var it = function (act, icon, label, cls) { return '<button class="mi ' + (cls || '') + '" data-act="' + act + '">' + ic(icon, 24) + '<span>' + label + '</span></button>'; };
    var items = it('steps', 'main', '진행 순서') + it('m-rules', 'help', '게임 방법') + it('disp', 'zoom', '글자 크기');
    if (v && v.players.some(function (p) { return p.pid !== v.me.pid && p.fc; })) items += it('fr-room', 'people', '함께하는 사람 친구 추가');
    if (roomCodeNow() && v && v.phase === 'lobby') items += it('fr-invite', 'people', '친구 초대');
    if (host) {
      items += it('m-joininfo', WEB ? 'link' : 'qr', WEB ? '초대 링크와 QR' : '참가 주소와 QR');
      if (v && v.phase !== 'lobby') items += it('m-lobby', 'reload', '이번 판 그만하고 대기실로');
      if (IN_APP) items += it('m-home', 'home', '잠시 처음 화면으로');
      items += it('m-close', 'x', '방 닫기 (모두 끝나요)', 'red');
    } else {
      items += it('reload', 'reload', '새로고침');
      if (WEB) items += it('m-webleave', 'door', '방에서 나가기');
      else if (IN_APP) items += it('m-leave', 'door', '방에서 나가기');
    }
    openModal('<h3>메뉴</h3>' + (v ? '<p class="muted">' + esc(SC[v.sid].players + '명 사건 「' + SC[v.sid].title + '」') + '</p>' : '') + '<div class="mlist">' + items + '</div><button class="btn wide" data-act="modal-close">닫기</button>');
  }

  // ---------------------------------------------------------------- events
  function onClick(e) {
    keepAwake();
    var el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el || el.disabled) return;
    var a = el.getAttribute('data-act'), d = el.dataset, v = S.view, top = modals[modals.length - 1];
    if (e.isTrusted && top && Date.now() - top.at < 300 && el.closest('.modal')) return;   // 창이 막 뜬 순간의 탭은 그 전에 있던 것을 누른 것이다 (두 번 누르기 포함)
    if (a !== 'ok' && a !== 'target' && a !== 'modal-close') { S.src = { act: a }; SRC_KEYS.forEach(function (k) { S.src[k] = el.getAttribute('data-' + k) || ''; }); }
    switch (a) {
      case 'host': startHosting(); break;
      case 'join': openJoin(); break;
      case 'rules': S.screen = 'rules'; render(); break;
      case 'home':
        if (IN_APP) window.Android.discover(false);
        S.screen = 'home'; render(); break;
      case 'go-home': if (WEB) goWebHome(); else if (IN_APP) window.Android.goHome(); else location.reload(); break;
      case 'host-online': startOnline(); break;
      case 'host-online-new': confirmBox('새 인터넷 방을 만들까요?', '진행 중이던 내 방의 기록은 지워져요.', '새 방', function () { lsDel('tn.host'); lsDel('tn.room'); startOnline(); }, true); break;
      case 'host-new': confirmBox('새 방을 만들까요?', '진행 중이던 내 방의 기록은 지워져요.', '새 방', function () { lsDel('tn.host'); lsDel('tn.room'); startHosting(); }, true); break;
      case 'invite': shareInvite(); break;
      case 'copy-apk': copyText(APK_URL, '주소를 복사했어요. 브라우저에 붙여 넣어 주세요'); break;
      case 'copy-code': copyText(ROOM_CODE, '방 코드를 복사했어요: ' + ROOM_CODE); break;
      case 'm-webleave': closeModal(); confirmBox('처음 화면으로 나갈까요?', '같은 링크로 다시 들어오면 이어서 할 수 있어요.', '나가기', goWebHome); break;
      case 'rescan': S.rooms = {}; S.discovery = 'searching'; render(); if (IN_APP) window.Android.discover(true); break;
      case 'room': goRoom(d.ip, +d.port); break;
      case 'reload': location.reload(); break;
      case 'refresh': render(); break;
      case 'setup-sid': pickSetup(d.sid); break;
      case 'setup-fresh': S.setupFresh = !S.setupFresh; render(); break;
      case 'setup-rand': (function () {
        var n = S.setupCount || (S.setupSid && SC[S.setupSid] ? SC[S.setupSid].players : 3), pl = playedMap();
        var pool = scenariosFor(n).filter(function (sid) { return !pl[sid] && sid !== S.setupSid; });
        if (!pool.length) pool = scenariosFor(n).filter(function (sid) { return sid !== S.setupSid; });
        if (pool.length) pickSetup(pool[Math.floor(Math.random() * pool.length)], true);
      })(); break;
      case 'setup-n': S.setupCount = +d.n; if (!S.setupSid || SC[S.setupSid].players !== +d.n) S.setupSid = firstUnplayed(+d.n); render(); break;
      case 'resume': hostResume(); break;
      case 'new-instead': confirmBox('새 게임을 만들까요?', '진행 중이던 게임 기록은 사라져요.', '새 게임', hostNewInstead, true); break;
      case 'takeover': if (wsSend({ t: 'takeover', pid: d.pid, token: S.me.token })) { S.screen = 'connecting'; render(); } else toast('연결 중이에요. 잠시 후 다시 눌러 주세요.'); break;
      case 'tab': S.tab = d.tab; if (d.ct) S.clueTab = d.ct; render(); break;
      case 'ctab': S.clueTab = d.t; render(); break;
      case 'etab': S.endTab = d.t; render(); break;
      case 'ready':
        if (v.me.ready && Date.now() - (S.readyAt || 0) < 700) break;   // 두 번 누른 것은 취소로 보지 않는다
        if (act({ t: 'ready', on: !v.me.ready }) && !v.me.ready) S.readyAt = Date.now();
        break;
      case 'who-ready':
        openModal('<h3>누가 준비했나요?</h3><ul class="plist">' + v.players.map(function (p) {
          return '<li>' + face(p.cid, p.name, p.on ? 'on' : 'off') + '<span class="p-b"><b class="pname">' + esc(p.name) + '</b><small>' + (p.on ? esc((chOf(p.cid) || {}).name || '') : '연결이 끊겼어요') + '</small></span>' + (p.ready ? '<span class="ok">' + ic('check', 22) + '준비</span>' : '<span class="muted">아직이에요</span>') + '</li>';
        }).join('') + '</ul><button class="btn wide" data-act="modal-close">닫기</button>');
        break;
      case 'skip':
        confirmBox('기다리지 않고 진행할까요?', '연결이 끊긴 사람은 준비된 것으로 치고 넘어가요. 그 사람이 다시 접속하면 그대로 이어서 할 수 있어요.', '진행', function () { act({ t: 'skip' }); });
        break;
      case 'pick': act({ t: 'pick', c: d.c }); break;
      case 'randpick': act({ t: 'randpick' }); break;
      case 'inv': act({ t: 'inv', l: d.l }); break;
      case 'draw': S.flipWait = true; vibrate(40); act({ t: 'draw', i: Number(d.i) }); break;
      case 'stopinv': confirmStopInv(); break;
      case 'tskip': act({ t: 'tskip' }); break;
      case 'clue': openClue(d.c, { list: d.l ? clueIds(v, d.l) : null }); break;
      case 'cprev': turnClue(-1); break;
      case 'cnext': turnClue(1); break;
      case 'photo': openPhoto(d.src, d.alt); break;
      case 'read': if (top) closeModal(); if (topClue()) readModal(); else readGame(); break;
      case 'steps': closeAllModals(); openSteps(); break;
      case 'disp': if (top && !top.clue) closeAllModals(); openModal(displayHtml(), 'disp-m'); break;
      case 'fs': lsSet('tn.fs', +d.n); applyFs(); if (top) top.el.querySelector('.sheet-m').innerHTML = displayHtml(); growMemos(); break;
      case 'jump': {
        var je = document.getElementById(d.to), jm = $('#g-main'), jb = jm && jm.querySelector('.jump');
        if (!je || !jm) break;
        var jy = jm.scrollTop + je.getBoundingClientRect().top - jm.getBoundingClientRect().top - (jb ? jb.offsetHeight : 0) - 10;
        try { jm.scrollTo({ top: jy, behavior: 'smooth' }); } catch (e3) { jm.scrollTop = jy; }
        break;
      }
      case 'qr': {
        var jc0 = el.closest('.join-card');
        S.showQr = !S.showQr;
        if (jc0 && el.closest('.modal')) jc0.outerHTML = joinPanel(true); else render();
        break;
      }
      case 'read-modal': readModal(); break;
      case 'read-page': openReader(d.title || '자세히 읽기', plainText(document.querySelector(d.sel || '#app'))); break;
      case 'pub':
        confirmBox('모두에게 공개할까요?', '모두가 이 단서를 볼 수 있게 돼요. 공개한 뒤에는 되돌릴 수 없어요.', '공개하기', function () { closeAllModals(); if (act({ t: 'pub', c: d.c })) toast('모두에게 공개했어요.'); });
        break;
      case 'show': chooseTarget('누구에게 보여줄까요?', function (pid) { closeAllModals(); if (act({ t: 'show', c: d.c, to: pid })) toast(whoShort(pid) + '에게 보여줬어요.'); }, '그 사람도 내용을 알게 돼요. 단서는 계속 내가 가져요.'); break;
      case 'give': chooseTarget('누구에게 건네줄까요?', function (pid) {
        confirmBox(whoShort(pid) + '에게 건네줄까요?', '건네준 단서는 그 사람의 것이 돼요. 나는 내용을 계속 볼 수 있어요.', '건네주기', function () { closeAllModals(); if (act({ t: 'give', c: d.c, to: pid })) toast(whoShort(pid) + '에게 건네줬어요.'); });
      }, '단서가 그 사람의 것이 돼요. 나는 내용을 계속 볼 수 있어요.'); break;
      case 'target': if (top && top.onTarget) top.onTarget(d.pid); break;
      case 'ok': if (top && top.onOk) { var cb = top.onOk; closeModal(); cb(); } break;
      case 'modal-close': closeModal(); break;
      case 'tut-open': openTutorial(); break;
      case 'tut': { var tm = modals[modals.length - 1]; if (tm) { var sh = tm.el.querySelector('.sheet-m'); if (sh) { sh.innerHTML = tutHtml(Math.max(0, Math.min(TUT.length - 1, +d.i || 0))); sh.scrollTop = 0; } } break; }
      case 'vote-c': S.voteDraft = S.voteDraft || { c: null, a: {} }; if (!S.voteDraft.lock) S.voteDraft.c = d.c; render(); break;
      case 'vote-a': S.voteDraft = S.voteDraft || { c: null, a: {} }; S.voteDraft.a[d.q] = +d.i; render(); break;
      case 'vote-lock': if (S.voteDraft && S.voteDraft.c) { S.voteDraft.lock = true; lsSet('tn.vlock', { k: v.gid + '|' + v.me.pid, c: S.voteDraft.c }); render(); if ($('#g-main')) $('#g-main').scrollTop = 0; } break;
      case 'vote-edit': S.voteEdit = true; render(); break;
      case 'vote-submit':
        if (!S.voteDraft) break;
        act(v.phase === 'runoff' ? { t: 'vote', c: S.voteDraft.c } : { t: 'vote', c: S.voteDraft.c, a: S.voteDraft.a });
        S.voteEdit = false;
        break;
      case 'kick': confirmBox((plOf(d.pid) || {}).name + '님을 내보낼까요?', '', '내보내기', function () { act({ t: 'kick', pid: d.pid }); }, true); break;
      case 'rename': inputBox('새 이름', '다른 사람에게 보일 이름', S.me.name, '바꾸기', function (val) {
        var nn = E.cleanName(val);
        if (!nn) { toast('이름을 입력해 주세요.'); return; }
        S.me.name = nn; lsSet('tn.me', S.me); act({ t: 'name', name: nn });
      }); break;
      case 'scen': S.scenN = 0; openModal(scenModal(v), 'scen-m'); break;
      case 'scen-n': S.scenN = +d.n; if (top) { var sm = top.el.querySelector('.sheet-m'); sm.innerHTML = '<button class="icon-btn m-x" data-act="modal-close" aria-label="닫기">' + ic('x', 26) + '</button>' + scenModal(v); sm.scrollTop = 0; } break;
      case 'scen-pick': closeModal(); act({ t: 'scenario', sid: d.sid }); break;
      case 'scen-fresh': {
        var fr0 = scenariosFor(SC[v.sid].players).filter(function (sid) { return !knownBy(sid).length; });
        if (!fr0.length) { toast('모두가 안 해 본 ' + SC[v.sid].players + '인용 사건이 더는 없어요.'); break; }
        act({ t: 'scenario', sid: fr0[Math.floor(Math.random() * fr0.length)] });
        toast('아무도 안 해 본 사건으로 바꿨어요');
        break;
      }
      case 'ver-help': verHelp(); break;
      case 'menu': menu(); break;
      case 'chat': openChat(); break;
      case 'friends': S.screen = 'friends'; render(); friendsBoot(); break;
      case 'fr-copy': copyText(myFriendCode(true), '친구 코드를 복사했어요'); break;
      case 'fr-share': {
        var ft = '「백 개의 밤」 친구 코드: ' + myFriendCode(true) + '\n앱의 친구 → 친구 추가에 입력해 주세요.';
        if (navigator.share) navigator.share({ text: ft }).catch(function () { /* cancelled */ }); else copyText(ft, '친구 코드를 복사했어요');
        break;
      }
      case 'fr-del': confirmBox(d.name + '님을 친구에서 삭제할까요?', '', '삭제', function () { closeAllModals(); removeFriend(d.code); render(); }, true); break;
      case 'fr-invite': closeAllModals(); openInvitePicker(); break;
      case 'fr-send': sendInvite(el, d.code, d.name); break;
      case 'fr-room': closeAllModals(); openRoomFriends(); break;
      case 'fr-addroom': if (addFriend(d.code, d.name, true)) { el.outerHTML = '<span class="ok">친구 ✓</span>'; toast(d.name + '님을 친구로 추가했어요.'); render(); } break;
      case 'fr-addinv': if (addFriend(d.code, d.name)) el.remove(); break;
      case 'inv-join': {
        var jc = validCode(d.code);
        if (!jc) break;
        if (S.screen === 'game' || IS_HOST) confirmBox('지금 방에서 나가고 참가할까요?', IS_HOST ? '내가 연 방은 멈춰요. 처음 화면에서 다시 이어서 진행할 수 있어요.' : '진행 중인 게임에서 나가게 돼요.', '참가', function () {
          closeAllModals();
          if (IS_HOST) hostSaveNow();
          S.stopped = true;
          if (ws) { ws.__dead = true; try { ws.close(); } catch (e2) { /* ignore */ } }
          setTimeout(function () { webGo(webUrl('', 'join=' + jc)); if (WEB && !IN_APP && !IS_HOST) location.reload(); }, 150);
        });
        else { closeAllModals(); joinWithCode(jc); }
        break;
      }
      case 'chat-send': chatSend(); break;
      case 'm-rules': closeModal(); openModal('<h3>게임 방법</h3>' + rulesHtml() + '<button class="btn ghost wide" data-act="modal-close">닫기</button>'); break;
      case 'm-joininfo': closeModal(); openModal(joinPanel() + '<button class="btn ghost wide" data-act="modal-close">닫기</button>'); break;
      case 'm-lobby': closeModal(); confirmBox('이번 판을 그만하고 대기실로 갈까요?', '지금까지의 진행은 지워져요. 모두 방에 남아 있고, 사건을 다시 고를 수 있어요.', '대기실로', hostRestart, true); break;
      case 'm-close': closeModal(); confirmBox('방을 닫을까요?', '모든 사람의 게임이 끝나고, 진행 기록도 지워져요.', '방 닫기', hostCloseRoom, true); break;
      case 'm-home': closeModal(); confirmBox('처음 화면으로 갈까요?', WEB ? '처음 화면에서 "하던 방으로 돌아가기"를 누르면 이어서 진행해요. 그동안 다른 사람들은 기다려야 해요.' : '방은 열린 채로 있어요. 다시 "같은 와이파이로 방 만들기"를 누르면 이어서 진행해요. 그동안 다른 사람들은 기다려야 해요.', '이동', function () { hostSaveNow(); if (WEB) goWebHome(); else window.Android.goHome(); }); break;
      case 'm-leave': closeModal(); confirmBox('처음 화면으로 나갈까요?', '다시 같은 방에 들어오면 이어서 할 수 있어요.', '나가기', function () { window.Android.goHome(); }); break;
      case 'restart': confirmBox('같은 멤버로 새 게임을 할까요?', '대기실로 돌아가서 사건을 다시 고를 수 있어요.', '새 게임', hostRestart); break;
      default: break;
    }
  }

  function onSubmit(e) {
    var f = e.target;
    var kind = f.getAttribute && f.getAttribute('data-form');
    if (!kind) return;
    e.preventDefault();
    if (kind === 'manual') manualJoin(($('#addr') || {}).value);
    else if (kind === 'friend') {
      if (addFriend(($('#fr-code') || {}).value, ($('#fr-name') || {}).value)) render();
    }
    else if (kind === 'code') {
      var code = validCode(($('#rcode') || {}).value);
      if (!code) { toast('코드는 영문·숫자 6자리예요. 예: K7P2QX'); return; }
      joinWithCode(code);
    }
    else if (kind === 'create') hostCreate(S.setupSid, ($('#hname') || {}).value);
    else if (kind === 'name') {
      var n = E.cleanName(($('#pname') || {}).value);
      if (!n) { toast('이름을 입력해 주세요.'); return; }
      S.me.name = n;
      lsSet('tn.me', S.me);
      S.screen = 'connecting';
      render();
      if (!wsSend({ t: 'hello', token: S.me.token, name: n, v: APP_VER, dv: DATA_VER })) ensureConnected();
    } else if (kind === 'modal-input') {
      var top = modals[modals.length - 1], val = ($('#m-input') || {}).value;
      if (top && top.onOk) { var cb = top.onOk; closeModal(); cb(val); }
    }
  }

  function onBack() {
    if (closePhoto()) return true;
    if (closeReader()) return true;
    if (modals.length) { closeModal(); return true; }
    if (!NET || (WEB && !IS_HOST && !JOIN_CODE)) {
      if (S.screen !== 'home') {
        if (IN_APP) window.Android.discover(false);
        S.screen = 'home';
        render();
        return true;
      }
      return false;
    }
    if (S.screen === 'game') { menu(); return true; }
    if (WEB && IN_APP) { goWebHome(); return true; }   // 앱의 인터넷 방: 연결 중·이름 입력에서 뒤로 = 처음 화면
    return false;
  }

  function tick() {
    watchdog();
    if (S.conn === 'open') S.downAt = 0; else if (!S.downAt) S.downAt = Date.now();
    if (IS_HOST && S.downAt) renderConn();
    var v = S.view, el = document.getElementById('timer');
    if (v && S.screen === 'game') {
      var idle = turnIdle(v);
      if (idle !== !!S.idleShown) { S.idleShown = idle; render(); }
    }
    if (!el || !v) return;
    if (!v.dur) { if (el.textContent) el.textContent = ''; el.className = 'timer'; return; }
    var left = Math.round((v.t0 + v.dur * 60000 - (Date.now() + S.offset)) / 1000);
    if (left >= 0) {
      el.textContent = fmtTime(left);
      el.className = 'timer' + (left <= 30 ? ' warn' : '');
    } else {
      el.textContent = '+' + fmtTime(-left);
      el.className = 'timer over';
      if (S.timerDoneSeq !== v.seq) {
        S.timerDoneSeq = v.seq;
        vibrate(450);
        toast('권장 시간이 지났어요. 준비되면 다음 단계로 넘어가세요.', 4000);
      }
    }
  }

  // ---------------------------------------------------------------- boot
  window.__tnBack = onBack;
  applyFs();
  if (WEB && !IN_APP && (IS_HOST || JOIN_CODE)) {
    var guard = function () { try { history.pushState({ tn: 1 }, ''); } catch (e) { /* ignore */ } };
    guard();
    window.addEventListener('popstate', function () {
      if (S.stopped || S.leaving) return;
      if (onBack()) guard(); else { S.leaving = true; history.back(); }
    });
  }
  window.__tnResume = function () {
    if (!NET && S.screen === 'join' && IN_APP) window.Android.discover(true);
    ensureConnected();
  };
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', function (e) {
    if (e.target && e.target.id === 'chat-in' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); chatSend(); }
  });
  document.addEventListener('input', function (e) {
    var memo = e.target && e.target.getAttribute && e.target.getAttribute('data-memo');
    if (memo) { memoSet(memo, e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight + 2, 400) + 'px'; }
    if (e.target && e.target.id === 'hname') S.nameDraft = e.target.value;
    if (e.target && e.target.id === 'chat-in') { e.target.style.height = ''; e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px'; }
  });
  document.addEventListener('focusout', function (e) { if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-memo') && S.screen === 'game') setTimeout(render, 0); });
  document.addEventListener('keydown', function (e) {   // 컴퓨터: Esc로 닫기, 화살표로 단서 넘기기
    var tag = e.target && e.target.tagName;
    if (e.key === 'Escape' && (document.querySelector('.pz, .reader') || modals.length)) { e.preventDefault(); onBack(); return; }
    var zb = /^[-+=_]$/.test(e.key) && !e.ctrlKey && !e.metaKey && document.querySelector('.pz [data-z="' + (e.key === '-' || e.key === '_' ? '-' : '+') + '"]');
    if (zb) { e.preventDefault(); zb.click(); return; }   // 사진: +와 -로 확대
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && topClue() && !document.querySelector('.pz, .reader') && tag !== 'INPUT' && tag !== 'TEXTAREA') turnClue(e.key === 'ArrowRight' ? 1 : -1);
  });
  document.addEventListener('submit', onSubmit, true);
  setInterval(tick, 1000);
  if (!NET || (WEB && !IS_HOST && !JOIN_CODE)) launcherBoot();
  else if (IS_HOST) hostBoot();
  else clientBoot();

  // exposed for automated tests only
  window.__tnDebug = { S: S, get H() { return H; } };
})();
