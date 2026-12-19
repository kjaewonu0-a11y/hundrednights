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
  var DATA = decodeData(window.TN_DATA);
  var SC = DATA.scenarios;
  var ORDER = DATA.order;
  function scenariosFor(n) { return ORDER.filter(function (sid) { return SC[sid].players === n; }); }
  function playedMap() { return lsGet('tn.played') || {}; }
  var DEFAULT_PORT = 8730;
  var CLUE_PHASES = { intro: 1, inv1: 1, disc1: 1, event: 1, inv2: 1, disc2: 1 };
  var READY_LABEL = {
    lobby: '준비 완료', prologue: '다 읽었어요', select: '이 캐릭터로 확정', brief: '숙지 완료', intro: '소개 끝',
    inv1: '조사 끝', disc1: '토론 끝', event: '확인했어요', inv2: '조사 끝', disc2: '투표로 넘어가기', result: '진상 보기'
  };
  var READY_HINT = {
    lobby: '모두 모이면 각자 준비를 눌러요',
    prologue: '모두 읽으면 캐릭터를 고르러 가요',
    select: '모두 확정하면 각자 캐릭터 정보를 받아요',
    brief: '다른 사람에게 화면을 보여주지 마세요',
    intro: '모두 소개를 마치면 조사를 시작해요',
    inv1: '모든 조사 차례가 끝나면 토론해요', disc1: '모두 동의하면 다음으로', event: '모두 읽으면 2차 조사',
    inv2: '모든 조사 차례가 끝나면 최종 토론', disc2: '모두 준비되면 투표가 시작돼요', result: '모두 준비되면 진상이 공개돼요'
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
  function findText() {
    var f = S.find;
    if (!f) return '방장에게 연결하고 있어요.';
    if (f.st === 'net') return '중계 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요. 계속 다시 시도하고 있어요.';
    if (f.st === 'none') return '방 ' + JOIN_CODE + '을(를) 찾지 못했어요. 코드가 맞는지, 방장이 방 화면을 켜 두었는지 확인해 주세요. 계속 다시 시도하고 있어요.';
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
  function clock(t) { var d = new Date(t); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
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
    screen: null, view: null, tab: 'main', clueTab: 'mine', endTab: 'truth',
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
  // small square photo at the start of a clue row (rows without a photo look as before)
  function clueThumb(cid) {
    var src = imgSrc(viewSid(), 'clue', cid);
    return src ? '<img class="clue-thumb" src="' + esc(src) + '" alt="" loading="lazy" decoding="async" onerror="this.remove()">' : '';
  }
  function openPhoto(src, alt) {
    if (!src) return;
    var el = document.createElement('div');
    el.className = 'photo-zoom';
    el.innerHTML = '<img src="' + esc(src) + '" alt="' + esc(alt || '') + '"><button class="photo-x" aria-label="닫기">×</button>';
    el.onclick = function () { if (el.parentNode) el.parentNode.removeChild(el); };
    document.body.appendChild(el);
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
  function copyText(t) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).then(function () { toast('복사했어요.'); }, function () { copyOld(t); }); return; }
    } catch (e) {}
    copyOld(t);
  }
  function copyOld(t) {
    var ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('복사했어요.'); } catch (e) { toast('복사하지 못했어요.'); }
    document.body.removeChild(ta);
  }
  function readGame() {
    var v = S.view; if (!v) return;
    var tab = document.querySelector('#g-tabs .tab.on');
    openReader(PN[v.phase] + (tab ? ' · ' + plainText(tab) : ''), plainText(document.getElementById('g-main')));
  }
  function readModal() {
    var top = modals[modals.length - 1];
    if (!top) return;
    var paper = top.el.querySelector('.paper') || top.el.querySelector('.sheet-m');
    var h = top.el.querySelector('h3');
    openReader(h ? plainText(h) : '자세히 읽기', plainText(paper));
  }
  function imgTag(src, cls, alt) {
    return src ? '<img class="' + cls + '" src="' + esc(src) + '" alt="' + esc(alt || '') + '" loading="lazy" decoding="async" onerror="this.remove()">' : '';
  }
  function viewSid() { return S.view ? S.view.sid : ''; }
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
  function act(m) {
    if (IS_HOST) return hostAct('p0', m, null);
    if (!wsSend(m)) toast('연결 중이에요. 잠시 후 다시 눌러 주세요.');
  }

  // ================================================================= LAUNCHER (inside the app)
  function launcherBoot() {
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
    if (IN_APP && !NET) {
      var mine = lsGet('tn.host') && validCode(lsGet('tn.room'));
      return '<div class="launch">' +
        '<div class="launch-top">' + logoSvg() +
        '<h1 class="title serif">백 개의 밤</h1><div class="tagline">머더미스터리 사건집 · 3~5인 · 약 1시간</div></div>' +
        '<div class="launch-btns">' +
        (mine ? '<button class="btn primary big" data-act="host-online">진행 중인 인터넷 방으로 돌아가기</button>' : '') +
        '<button class="btn ' + (mine ? '' : 'primary ') + 'big" data-act="' + (mine ? 'host-online-new' : 'host-online') + '">인터넷으로 방 만들기</button>' +
        '<button class="btn big" data-act="host">같은 와이파이로 방 만들기</button>' +
        '<button class="btn big" data-act="join">방 참가하기</button>' +
        '<button class="btn big" data-act="friends">친구' + (friends().length ? ' · ' + friends().length + '명' : '') + '</button>' +
        '<button class="btn ghost big" data-act="rules">게임 방법</button></div>' +
        '<p class="launch-foot"><b>인터넷 방</b>: 방 코드나 초대 링크로 앱·브라우저 누구나 들어와요(아이폰 가능).<br>' +
        '<b>같은 와이파이 방</b>: 한자리에서 인터넷 없이 해요.</p>' +
        '</div>';
    }
    return '<div class="launch">' +
      '<div class="launch-top">' + logoSvg() +
      '<h1 class="title serif">백 개의 밤</h1><div class="tagline">머더미스터리 사건집 · 3~5인 · 약 1시간</div></div>' +
      '<div class="launch-btns">' +
      (WEB && lsGet('tn.host') && validCode(lsGet('tn.room')) ? '<button class="btn primary big" data-act="host">진행 중인 내 방으로 돌아가기</button>' : '') +
      (IN_APP || WEB ? '<button class="btn ' + (WEB && lsGet('tn.host') ? '' : 'primary ') + 'big" data-act="' + (WEB && lsGet('tn.host') ? 'host-new' : 'host') + '">방 만들기</button>' : '') +
      '<button class="btn big" data-act="join">방 참가하기</button>' +
      (WEB ? '<button class="btn big" data-act="friends">친구' + (friends().length ? ' · ' + friends().length + '명' : '') + '</button>' : '') +
      '<button class="btn ghost big" data-act="rules">게임 방법</button></div>' +
      (WEB ? '<p class="launch-foot">인터넷으로 함께해요. 방장이 방을 만들고 <b>초대 링크</b>나 <b>방 코드</b>를 보내 주면 돼요.<br>앱 없이 휴대폰 브라우저로 할 수 있어요(아이폰도 가능).</p>' +
        (/iPhone|iPad|iPod/i.test(navigator.userAgent) ? '' : '<a class="btn ghost sm app-dl" href="' + APK_URL + '" download>안드로이드 앱 받기 (APK)</a>')
        : '<p class="launch-foot">모두 <b>같은 와이파이</b>나 <b>한 사람의 핫스팟</b>에 연결해 주세요.<br>인터넷은 필요 없어요. 앱이 없는 사람은 방장 화면의 QR로 참가해요.</p>') +
      '</div>';
  }

  function screenJoin() {
    if (WEB) {
      return '<div class="page">' +
        '<div class="page-head"><button class="icon-btn" data-act="home" aria-label="뒤로">←</button><h2>방 참가하기</h2></div>' +
        '<form class="card" data-form="code"><h3>방 코드</h3><p class="muted small">방장에게 받은 6자리 코드를 입력하세요. 초대 링크를 눌렀다면 바로 들어가져요.</p>' +
        '<input id="rcode" class="code-in" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="예: K7P2QX">' +
        '<button class="btn primary big" type="submit">참가</button></form></div>';
    }
    var keys = Object.keys(S.rooms);
    var list = keys.map(function (k) {
      var r = S.rooms[k], i = r.info;
      var status = i.open ? '대기 중 · ' + i.have + '/' + i.need + '명' : '진행 중 · 이어하기만 가능';
      return '<button class="room" data-act="room" data-ip="' + esc(r.ip) + '" data-port="' + r.port + '">' +
        '<div class="room-t serif">' + esc(i.name) + '의 방</div>' +
        '<div class="room-s">' + esc(i.need) + '인용 「' + esc(i.title) + '」</div>' +
        '<div class="room-m">' + esc(status) + '</div></button>';
    }).join('');
    var state = S.discovery === 'searching' || S.discovery === 'started'
      ? '<div class="searching"><span class="spin"></span>같은 와이파이에 있는 방을 찾는 중…</div>'
      : S.discovery === 'failed' ? '<div class="muted">자동 찾기를 사용할 수 없어요. 아래에 주소를 입력해 주세요.</div>' : '';
    return '<div class="page">' +
      '<div class="page-head"><button class="icon-btn" data-act="home" aria-label="뒤로">←</button><h2>방 참가하기</h2></div>' +
      (IN_APP ? '<form class="card" data-form="code"><h3>인터넷 방 · 방 코드</h3><p class="muted small">방장에게 받은 6자리 코드를 입력하세요.</p>' +
        '<input id="rcode" class="code-in" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="예: K7P2QX">' +
        '<button class="btn primary big" type="submit">참가</button></form>' : '') +
      '<section class="card"><h3>' + (IN_APP ? '같은 와이파이의 방' : '근처의 방') + '</h3>' + state + (list || '') +
      (IN_APP ? '<button class="btn ghost sm" data-act="rescan">다시 찾기</button>' : '') + '</section>' +
      '<section class="card"><h3>주소로 참가</h3><p class="muted small">방이 안 보이면 방장 화면에 있는 주소를 입력하세요.</p>' +
      '<form class="row" data-form="manual"><input id="addr" inputmode="decimal" autocomplete="off" placeholder="예: 192.168.0.23:8730">' +
      '<button class="btn primary" type="submit" ' + (S.probing ? 'disabled' : '') + '>' + (S.probing ? '확인 중…' : '참가') + '</button></form></section>' +
      '<p class="hint">앱이 없는 친구는 방장 화면의 QR 코드를 카메라로 찍으면 브라우저로 참가할 수 있어요.</p>' +
      '</div>';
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
      '<div class="eyebrow">처음 하는 분을 위한 안내 ' + (i + 1) + ' / ' + TUT.length + '</div>' +
      '<h3 class="serif">' + esc(t[0]) + '</h3><p>' + fmt(t[1]) + '</p><div class="tut-dots">' + dots + '</div>' +
      '<div class="tut-btns">' + (i > 0 ? '<button class="btn ghost" data-act="tut" data-i="' + (i - 1) + '">이전</button>' : '<button class="btn ghost" data-act="modal-close">건너뛰기</button>') +
      (last ? '<button class="btn primary" data-act="modal-close">알겠어요</button>' : '<button class="btn primary" data-act="tut" data-i="' + (i + 1) + '">다음</button>') + '</div></div>';
  }
  function openTutorial() { lsSet('tn.tut', 1); openModal(tutHtml(0), 'tut-m'); }

  function rulesHtml() {
    return '<div class="rules">' +
      '<h3>준비</h3>' + ul([
        '방장 한 명만 앱이 있으면 돼요. 나머지는 앱으로 참가하거나, 방장 화면의 QR을 찍어 브라우저로 참가해요.',
        '모두 **같은 와이파이**나 **방장 폰의 핫스팟**에 연결해 주세요. 인터넷은 필요 없어요.',
        '방장은 게임이 끝날 때까지 앱을 켜 둔 채로 있어 주세요. 화면은 자동으로 꺼지지 않아요.'
      ]) +
      '<h3>진행</h3>' + ul([
        '사건의 시작 → 캐릭터 선택 → 캐릭터 숙지 → 자기소개 → 1차 조사 → 1차 토론 → 새로운 사실 → 2차 조사 → 최종 토론 → 투표 → 진상 공개',
        '다음 단계로는 **모두가 준비를 눌러야** 넘어가요. 타이머는 권장 시간이에요.',
        '연결이 끊긴 사람이 있으면 기다리거나, "기다리지 않기"로 넘어갈 수 있어요. 끊긴 사람은 다시 접속하면 그대로 이어져요.'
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
        '**조사 마치기**를 누르면 그 단계의 남은 차례를 건너뛰어요. 1차 조사에서 남긴 기회는 2차 조사로 넘어가요.',
        '**자기 방·소지품은 직접 조사할 수 없어요.** 다른 사람이 찾아낼 수 있어요.',
        '얻은 단서는 모두에게 **공개**하거나, 한 사람에게만 **보여주거나**, **건네줄** 수 있어요. 숨겨 둘 수도 있어요.',
        '누가 어디서 단서를 얻었는지는 기록에 남아요.'
      ]) +
      '<h3>투표와 점수</h3>' + ul([
        '범인이라고 생각하는 사람에게 투표하고, 추가 질문에 답해요.',
        '최다 득표자가 범인으로 지목돼요. 동률이면 결선 투표, 결선도 동률이면 아무도 지목되지 않아요(범인 승리).',
        '각자의 미션과 추가 질문 정답으로 점수를 얻어요.'
      ]) + '</div>';
  }

  function screenRules() {
    return '<div class="page"><div class="page-head"><button class="icon-btn" data-act="home" aria-label="뒤로">←</button><h2>게임 방법</h2></div>' +
      '<section class="card tut-card"><div><b>처음 해 보나요?</b><div class="muted small">그림으로 1분 만에 보는 안내예요.</div></div><button class="btn sm primary" data-act="tut-open">1분 안내 보기</button></section>' +
      '<section class="card rules-card">' + rulesHtml() + '</section>' +
      '<button class="btn ghost wide" data-act="read-page" data-sel=".rules-card" data-title="게임 방법">글로만 자세히 읽기</button></div>';
  }

  // ================================================================= CLIENT
  var ws = null, wsTimer = null, lastMsgAt = 0, backoff = 800;

  function clientBoot() {
    if (WEB) {
      S.find = null;
      window.TNOnline.onfind = function (st, sec) { S.find = { st: st, sec: sec }; if (S.screen === 'connecting') render(); };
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
  function hello() { wsSend({ t: 'hello', token: S.me.token, name: S.me.name || '' }); }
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
      case 'err': toast(m.msg || '할 수 없는 동작이에요.'); break;
      default: onPrivate(m);
    }
  }

  // ================================================================= HOST
  var H = null;

  function hostBoot() {
    if (WEB) {
      if (!ROOM_CODE) ROOM_CODE = window.TNOnline.newCode();
      lsSet('tn.room', ROOM_CODE);
      if (HASH.room !== ROOM_CODE) { try { history.replaceState(null, '', webUrl('host=online', 'room=' + ROOM_CODE)); } catch (e) { /* ignore */ } }
      window.TNOnline.onstate = function (st) { S.conn = st === 'down' ? 'connecting' : 'open'; renderConn(); };
    }
    S.me = lsGet('tn.me') || {};
    if (!S.me.token) { S.me.token = rid(16); lsSet('tn.me', S.me); }
    H = { engine: new E.Engine(SC), ws: null, c2p: {}, p2c: {}, ready: false, saveTimer: null };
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
      if (p) { bind(id, p.pid); eng.attach(p.pid); hostSync(); return; }
      if (eng.s.phase === 'lobby') {
        if (!m.name) { hostTo(id, { t: 'need_name' }); return; }
        var r = eng.join(m.name, token);
        if (r.err) { hostTo(id, r.err.indexOf('가득') >= 0 ? { t: 'reject', msg: r.err } : { t: 'need_name', err: r.err }); return; }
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
    hostAct(pid, m, id);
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
      else if (conn) hostTo(conn, { t: 'err', msg: r.err });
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
      if (c) hostTo(c, eng.viewFor(p.pid));
    });
    out.forEach(function (o) {
      if (o[0] === 'p0') return;
      var c = H.p2c[o[0]];
      if (c) hostTo(c, o[1]);
    });
    hostRaw('I|' + JSON.stringify(eng.roomInfo()));
    if (eng.s.phase === 'end') {
      var played = playedMap();
      if (!played[eng.s.sid]) { played[eng.s.sid] = Date.now(); lsSet('tn.played', played); }
    }
    onView(eng.viewFor('p0'));
    out.forEach(function (o) { if (o[0] === 'p0') onPrivate(o[1]); });
    hostSave();
  }
  function hostSave() {
    clearTimeout(H.saveTimer);
    H.saveTimer = setTimeout(hostSaveNow, 300);
  }
  function hostSaveNow() {
    if (H && H.engine.s) lsSet('tn.host', H.engine.s);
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

  function scenCard(sid, act, selected) {
    var sc = SC[sid], played = playedMap()[sid];
    return '<button class="scen ' + (selected ? 'on' : '') + '" data-act="' + act + '" data-sid="' + esc(sid) + '">' +
      (imgSrc(sid, 'cover') ? '<div class="scen-n has-img" style="background-image:url(\'' + imgSrc(sid, 'cover') + '\')"><span>' + sc.players + '<small>인</small></span></div>'
        : '<div class="scen-n">' + sc.players + '<small>인</small></div>') +
      '<div class="scen-b"><div class="scen-t serif">' + esc(sc.title) + '</div>' +
      (sc.genre ? '<div class="scen-g">' + esc(sc.genre) + '</div>' : '') +
      '<div class="muted small">약 ' + esc(sc.minutes) + '분 · 캐릭터 ' +
      sc.players + '명' + (played ? ' · <span class="played">플레이함</span>' : '') + '</div></div>' +
      '<div class="scen-c">' + (selected ? '✓' : '') + '</div></button>';
  }

  function screenSetup() {
    var n = S.setupCount || (S.setupSid && SC[S.setupSid] ? SC[S.setupSid].players : 3);
    var tabs = [3, 4, 5].map(function (c) {
      return '<button class="seg ' + (n === c ? 'on' : '') + '" data-act="setup-n" data-n="' + c + '">' + c + '인 <small>' + scenariosFor(c).length + '</small></button>';
    }).join('');
    var all = scenariosFor(n), played = playedMap();
    var left = all.filter(function (sid) { return !played[sid]; }).length;
    var list = S.setupFresh ? all.filter(function (sid) { return !played[sid] || sid === S.setupSid; }) : all;
    var tools = all.length > 3 ? '<div class="scen-tools"><button class="chip ' + (S.setupFresh ? 'on' : '') + '" data-act="setup-fresh">안 해본 사건만 (' + left + ')</button>' +
      '<button class="chip" data-act="setup-rand">무작위로 고르기</button></div>' : '';
    var cards = tools + (list.map(function (sid) { return scenCard(sid, 'setup-sid', S.setupSid === sid); }).join('') ||
      '<p class="empty-msg">' + (all.length ? '모든 ' + n + '인용 사건을 플레이했어요.' : n + '인용 사건이 아직 없어요.') + '</p>');
    var ok = S.setupSid && SC[S.setupSid] && SC[S.setupSid].players === n;
    return '<div class="page">' +
      '<div class="page-head">' + (IN_APP || WEB ? '<button class="icon-btn" data-act="go-home" aria-label="뒤로">←</button>' : '') + '<h2>방 만들기</h2></div>' +
      '<section class="card"><h3>몇 명이서 하나요?</h3><div class="segs">' + tabs + '</div>' +
      '<p class="muted small">줄거리는 게임을 시작해야 공개돼요.</p>' + cards + '</section>' +
      '<form class="card" data-form="create"><h3>내 이름</h3><input id="hname" maxlength="10" autocomplete="off" placeholder="다른 사람에게 보일 이름" value="' + esc(S.me.name || '') + '">' +
      '<button class="btn primary big" type="submit"' + (ok ? '' : ' disabled') + '>방 열기</button></form></div>';
  }

  function screenResume() {
    var s = H.engine.s, sc = SC[s.sid];
    return '<div class="page center">' + logoSvg() +
      '<section class="card"><h2>진행 중인 게임이 있어요</h2>' +
      '<p>' + esc(sc.players) + '인용 「' + esc(sc.title) + '」 · ' + esc(PN[s.phase]) + ' 단계</p>' +
      '<p class="muted small">이어하면 다른 사람들도 자동으로 다시 연결돼요.</p>' +
      '<button class="btn primary big" data-act="resume">이어하기</button>' +
      '<button class="btn ghost big" data-act="new-instead">새 게임 만들기</button></section></div>';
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
      prev = null;
    }
    if (!prev || prev.seq !== v.seq) onPhaseChange(prev, v);
    render();
    chatOnView(v);
    friendsOnView(v);
  }

  function onPhaseChange(prev, v) {
    if (prev && v.seq > prev.seq) {
      vibrate(200);
      interstitial(PN[v.phase]);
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
      openClue(m.c, { fresh: true, note: whoShort(m.from) + '이(가) 보여준 단서' });
    } else if (m.t === 'got') {
      vibrate(120);
      openClue(m.c, { fresh: true, note: m.from ? whoShort(m.from) + '이(가) 건네준 단서' : '새로 얻은 단서' });
    } else if (m.t === 'myturn') {
      vibrate(160);
      toast('내 차례예요. 조사할 장소를 골라 주세요.', 4000, function () { S.tab = 'main'; render(); });
    } else if (m.t === 'pubbed') {
      var c = curSc().clues[m.c];
      toast(whoShort(m.by) + ': 「' + (c ? c.title : '단서') + '」 공개 · 눌러서 보기', 5000, function () { openClue(m.c); });
    }
  }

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
      case 'connecting': mount(WEB ? screenMsg('방 ' + JOIN_CODE + ' 찾는 중…', findText(), true, homeBtn()) : screenMsg('연결 중…', '방장 폰에 연결하고 있어요.', true)); break;
      case 'wait': mount(screenMsg('잠시만요', '방장이 방을 준비하고 있어요. 준비되면 자동으로 들어가요.', true)); break;
      case 'name': mount(screenName()); break;
      case 'takeover': mount(screenTakeover()); break;
      case 'rejected': mount(screenMsg('참가할 수 없어요', S.err, false, '<button class="btn primary big" data-act="reload">다시 시도</button>')); break;
      case 'kicked': mount(screenMsg('방에서 나왔어요', '방장이 대기실에서 내보냈어요.', false, '<button class="btn big" data-act="reload">다시 참가하기</button>' + homeBtn())); break;
      case 'replaced': mount(screenMsg('다른 곳에서 접속했어요', '같은 자리로 다른 기기나 창에서 접속해서 이 화면은 연결을 끊었어요.', false, '<button class="btn big" data-act="reload">이 기기로 다시 접속</button>')); break;
      case 'closedRoom': mount(screenMsg('방이 닫혔어요', '방장이 방을 닫았어요. 함께해 줘서 고마워요!', false, homeBtn())); break;
      case 'game': renderGame(); break;
      default: break;
    }
    if (S.screen === 'game' && S.view && S.view.phase === 'lobby' && !S.tutAuto && !lsGet('tn.tut')) { S.tutAuto = true; openTutorial(); }
    friendsBoot();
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
      '<p class="muted small">다른 플레이어에게 보이는 이름이에요.</p>' +
      (S.err ? '<div class="alert red small">' + esc(S.err) + '</div>' : '') +
      '<input id="pname" maxlength="10" autocomplete="off" placeholder="예: 민지" value="' + esc(S.me.name || '') + '">' +
      '<button class="btn primary big" type="submit">입장하기</button></form></div>';
  }

  function screenTakeover() {
    var list = S.takeoverList || [];
    var items = list.map(function (p) {
      return '<button class="btn wide" data-act="takeover" data-pid="' + esc(p.pid) + '">' + esc(p.name) + '님의 자리 이어받기</button>';
    }).join('');
    return '<div class="page center">' + logoSvg() + '<section class="card"><h2>이미 게임이 진행 중이에요</h2>' +
      (list.length ? '<p>연결이 끊긴 사람의 자리를 이 기기로 이어받을 수 있어요. 본인 자리만 골라 주세요.</p>' + items
        : '<p>지금은 빈자리가 없어요. 이 방에서 플레이 중이었다면, 원래 쓰던 기기나 브라우저로 다시 접속해 주세요.</p>') +
      '<button class="btn ghost wide" data-act="reload">새로고침</button></section></div>';
  }

  function renderGame() {
    var v = S.view, app = $('#app');
    if (!v) return;
    if (!app.__game) {
      app.innerHTML = '<div class="game"><header class="bar" id="g-bar"></header><nav class="tabs" id="g-tabs"></nav>' +
        '<div class="banner" id="g-banner"></div><main class="main" id="g-main"></main><footer class="dock" id="g-dock"></footer></div>';
      app.__html = null;
      app.__game = true;
    }
    patch('#g-bar', headerHtml(v));
    patch('#g-tabs', tabsHtml(v));
    patch('#g-banner', bannerHtml(v));
    var main = $('#g-main'), key = S.tab + '|' + S.clueTab + '|' + S.endTab + '|' + v.phase + '|' + v.gid, html = mainHtml(v);
    if (main.__key !== key) {
      main.innerHTML = html;
      main.__html = html;
      main.__key = key;
      main.scrollTop = 0;
    } else {
      patch(main, html);
    }
    patch('#g-dock', dockHtml(v));
    tick();
  }

  function renderConn() {
    if (S.screen === 'game' && S.view) {
      patch('#g-banner', bannerHtml(S.view));
      patch('#g-bar', headerHtml(S.view));
    }
  }

  function headerHtml(v) {
    var sc = SC[v.sid];
    var sub = reached('prologue') ? sc.title : (sc.players + '인용 사건');
    return '<div class="bar-l"><div class="ph">' + esc(PN[v.phase]) + '</div><div class="ph-sub">' + esc(sub) + '</div></div>' +
      '<div class="bar-r"><span class="timer" id="timer"></span><span class="conn ' + esc(S.conn) + '" title="연결 상태"></span>' +
      chatBtnHtml(v) + '<button class="icon-btn read-btn" data-act="read" aria-label="자세히 읽기" title="자세히 읽기">가</button>' +
      '<button class="icon-btn" data-act="menu" aria-label="메뉴">⋯</button></div>';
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
      if (S.screen === 'game') toast(name + '님이 다른 방으로 초대했어요 · 눌러서 보기', 8000, function () { openModal(body); });
      else openModal(body);
    }
  }
  function screenFriends() {
    var mine = myFriendCode(true), list = friends();
    var head = '<div class="page-head"><button class="icon-btn" data-act="home" aria-label="뒤로">←</button><h2>친구</h2></div>';
    if (!frOK() || !mine) {
      return '<div class="page">' + head + '<section class="card"><p>이 폰의 웹 화면 구성요소가 오래돼서 친구 기능을 쓸 수 없어요. Play 스토어에서 "Android System WebView"와 Chrome을 업데이트해 주세요.</p></section></div>';
    }
    var rows = list.map(function (f) {
      return '<li><span class="pname">' + esc(f.name) + '</span><span class="muted small fr-code">' + esc(fmtCode(f.code)) + '</span><span class="grow"></span>' +
        '<button class="link" data-act="fr-del" data-code="' + esc(f.code) + '" data-name="' + esc(f.name) + '">삭제</button></li>';
    }).join('');
    return '<div class="page">' + head +
      '<section class="card"><h3>내 친구 코드</h3><div class="fcode serif">' + esc(fmtCode(mine)) + '</div>' +
      '<p class="muted small">친구에게 이 코드를 알려 주면 나를 친구로 추가할 수 있어요.</p>' +
      '<div class="row2"><button class="btn" data-act="fr-copy">복사</button><button class="btn" data-act="fr-share">보내기</button></div></section>' +
      '<form class="card" data-form="friend"><h3>친구 추가</h3>' +
      '<input id="fr-code" class="code-in" maxlength="10" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="친구 코드 8자리">' +
      '<input id="fr-name" maxlength="12" autocomplete="off" placeholder="이름 (선택)">' +
      '<button class="btn primary big" type="submit">추가</button></form>' +
      '<section class="card"><div class="row-between"><h3>친구 목록</h3><span class="badge">' + list.length + '</span></div>' +
      (list.length ? '<ul class="plist">' + rows + '</ul>' : '<p class="muted small">아직 친구가 없어요. 코드를 주고받거나, 게임 중 메뉴의 "함께하는 사람 친구 추가"로 한 번에 추가할 수 있어요.</p>') + '</section>' +
      '<p class="hint">친구 초대는 <b>인터넷 방</b>의 대기실에서 보낼 수 있어요. 친구가 앱이나 웹을 열어 두면 초대가 바로 뜨고, 30분 안에 열어도 받아요.</p></div>';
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
    return '<button class="icon-btn chat-btn" data-act="chat" aria-label="채팅' + (n ? ', 안 읽은 메시지 ' + n + '개' : '') + '">' + CHAT_ICON +
      (n ? '<span class="chat-badge">' + (n > 99 ? '99+' : n) + '</span>' : '') + '</button>';
  }
  function chatOpenEl() { return document.querySelector('.modal.chat-m .chat-list'); }
  function chatTime(t) { var d = new Date(t - (S.offset || 0)); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function chatItemsHtml(v) {
    var me = v.me.pid, list = chatList(v);
    if (!list.length) return '<p class="chat-empty">아직 메시지가 없어요. 토론하면서 떠오른 질문이나 메모를 남겨 보세요.<br>받는 사람을 고르면 그 사람에게만 보이는 귓속말이 돼요.</p>';
    return list.map(function (c) {
      var mine = c.f === me, wh = !!c.to;
      var head = mine ? (wh ? '→ ' + esc(who(c.to)) + '에게 귓속말' : '') : esc(who(c.f)) + (wh ? ' · 나에게 귓속말' : '');
      return '<div class="chat-msg' + (mine ? ' me' : '') + (wh ? ' wh' : '') + '">' + (head ? '<div class="chat-who">' + head + '</div>' : '') +
        '<div class="chat-bub">' + esc(c.x).replace(/\n/g, '<br>') + '</div><div class="chat-t">' + chatTime(c.t) + '</div></div>';
    }).join('');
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
    openModal('<div class="chat"><div class="chat-head"><h3>채팅</h3><button class="icon-btn" data-act="modal-close" aria-label="닫기">✕</button></div>' +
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
    act({ t: 'chat', x: x, to: S.chatTo || null });
    inp.value = '';
    inp.style.height = '';
    inp.focus();
  }
  // Called on every view: refresh an open chat, otherwise toast new messages from others.
  function chatOnView(v) {
    var list = chatList(v), last = list.length ? list[list.length - 1].i : 0;
    if (S.chatGid !== v.gid) {   // first view of this room: restore what was already read, no toasts for history
      S.chatGid = v.gid;
      var saved = lsGet('tn.chatread');
      S.chatRead = saved && saved.gid === v.gid ? saved.i : 0;
      S.chatToastI = last;
    }
    var l = chatOpenEl();
    if (l) {
      if (l.__n !== last) {
        var nearEnd = l.scrollHeight - l.scrollTop - l.clientHeight < 80;
        l.innerHTML = chatItemsHtml(v);
        l.__n = last;
        if (nearEnd) l.scrollTop = l.scrollHeight;
      }
      chatMarkRead(v);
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

  function tabsHtml(v) {
    if (!reached('brief')) return '';
    var t = [['main', '진행'], ['me', '내 캐릭터'], ['clues', '단서'], ['people', '인물'], ['log', '기록']];
    var badge = v.mine.length + v.seen.length;
    return t.map(function (x) {
      return '<button class="tab ' + (S.tab === x[0] ? 'on' : '') + '" data-act="tab" data-tab="' + x[0] + '">' + x[1] +
        (x[0] === 'clues' && badge ? '<span class="tab-n">' + badge + '</span>' : '') + '</button>';
    }).join('');
  }

  function bannerHtml(v) {
    var msgs = [];
    if (S.conn === 'closed' || S.conn === 'connecting') {
      msgs.push(IS_HOST ? '게임 서버에 다시 연결하는 중…' : '연결이 끊겼어요. 다시 연결하는 중…');
    }
    var off = v.players.filter(function (p) { return !p.on; });
    if (off.length && v.phase !== 'end') {
      msgs.push(off.map(function (p) { return p.name; }).join(', ') + '님 연결 끊김');
    }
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
      case 'brief': return '<div class="notice">다른 사람에게 화면을 보여주지 마세요. 이 내용은 나중에도 "내 캐릭터" 탭에서 다시 볼 수 있어요.</div>' + characterSheet(v.me.cid);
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
  function mainLobby(v) {
    var sc = SC[v.sid], have = v.players.length;
    var html = '<section class="card scen-card"><div class="eyebrow">' + sc.players + '인용 사건</div>' +
      '<h2 class="serif">' + esc(sc.title) + '</h2><div class="muted small">약 ' + sc.minutes + '분 · 캐릭터 ' + sc.players + '명</div>' +
      (v.me.host ? '<button class="btn ghost sm" data-act="scen">다른 사건으로 바꾸기</button>' : '') + '</section>';
    if (v.me.host) html += joinPanel();
    var rows = v.players.map(function (p) {
      return '<li><span class="dot ' + (p.on ? 'on' : 'off') + '"></span><span class="pname">' + esc(p.name) + '</span>' +
        (p.host ? '<span class="tag">방장</span>' : '') + (p.pid === v.me.pid ? '<span class="tag me">나</span>' : '') +
        '<span class="grow"></span>' + (p.ready ? '<span class="ok">준비 ✓</span>' : '') +
        (v.me.host && !p.host ? '<button class="link" data-act="kick" data-pid="' + p.pid + '">내보내기</button>' : '') + '</li>';
    }).join('');
    for (var i = have; i < sc.players; i++) rows += '<li class="empty"><span class="dot"></span><span class="pname">빈자리</span></li>';
    html += '<section class="card"><div class="row-between"><h3>참가자</h3><span class="badge">' + have + ' / ' + sc.players + '</span></div>' +
      '<ul class="plist">' + rows + '</ul>' + (!v.me.host ? '<button class="link" data-act="rename">이름 바꾸기</button>' : '') + '</section>';
    if (have < sc.players) html += '<p class="hint">' + (sc.players - have) + '명이 더 들어와야 시작할 수 있어요.</p>';
    if (roomCodeNow() && have < sc.players) html += '<section class="card tut-card"><div><b>친구 초대</b><div class="muted small">친구 목록에서 골라 이 방으로 불러요.</div></div><button class="btn sm primary" data-act="fr-invite">친구 초대</button></section>';
    if (v.players.some(function (p) { return p.pid !== v.me.pid && p.fc && !isFriend(p.fc); })) html += '<section class="card tut-card"><div><b>함께하는 사람</b><div class="muted small">같이 하는 사람을 친구로 추가해 두면 다음에 바로 초대할 수 있어요.</div></div><button class="btn sm" data-act="fr-room">친구 추가</button></section>';
    html += '<section class="card tut-card"><div><b>처음 해 보나요?</b><div class="muted small">1분이면 규칙을 알 수 있어요.</div></div><button class="btn sm" data-act="tut-open">1분 안내 보기</button></section>';
    return html;
  }

  function joinPanel() {
    if (WEB) {
      return '<section class="card join-card"><h3>초대하기</h3>' +
        '<div class="room-code"><small>방 코드</small><b>' + esc(ROOM_CODE) + '</b></div>' +
        '<div class="qr">' + qrSvg(inviteUrl()) + '</div>' +
        '<button class="btn primary wide" data-act="invite">초대 링크 보내기</button>' +
        '<button class="btn ghost wide" data-act="copy-code">코드만 복사</button>' +
        ul(['친구가 **링크를 누르면** 바로 들어와요. 앱 없이 휴대폰 브라우저로 돼요(아이폰 가능).', '**앱이 있으면** 앱 → **방 참가하기**에서 코드를 입력해요. 브라우저 사이트에서도 같은 코드로 들어와요.', '방장은 이 화면을 켜 두세요. 링크를 보내러 잠깐 다른 앱에 다녀와도 괜찮아요.'], 'steps') +
        '</section>';
    }
    var urls = hostUrls();
    if (IN_APP && !urls.length) {
      return '<section class="card join-card"><h3>참가 방법</h3><div class="alert red">와이파이나 핫스팟에 연결되어 있지 않아요. 와이파이에 연결하거나 이 폰의 핫스팟을 켠 뒤 다시 확인해 주세요.</div>' +
        '<button class="btn ghost sm" data-act="refresh">다시 확인</button></section>';
    }
    var url = urls[0];
    return '<section class="card join-card"><h3>참가 방법</h3>' +
      '<div class="qr">' + qrSvg(url) + '</div><div class="addr">' + esc(url.replace(/^http:\/\//, '').replace(/\/$/, '')) + '</div>' +
      ul(['모두 **같은 와이파이**(또는 이 폰의 핫스팟)에 연결', '**앱이 있으면** 앱에서 "방 참가하기"', '**앱이 없으면** 카메라로 QR을 찍어 브라우저로 참가 (아이폰도 가능)'], 'steps') +
      (urls.length > 1 ? '<div class="muted small">다른 주소: ' + urls.slice(1).map(function (u) { return esc(u.replace(/^http:\/\//, '').replace(/\/$/, '')); }).join(', ') + '</div>' : '') +
      '</section>';
  }

  function factCards(facts) {
    return arr(facts).map(function (f) {
      return '<div class="fact"><div class="fact-t serif">' + esc(f.title) + '</div>' + paras(f.text) + '</div>';
    }).join('');
  }

  function mainPrologue(v) {
    var sc = SC[v.sid];
    return imgTag(imgSrc(v.sid, 'cover'), 'hero-img', sc.title) +
      '<section class="title-card"><div class="eyebrow">' + esc(sc.genre) + '</div><h1 class="serif">' + esc(sc.title) + '</h1>' +
      '<div class="sub">' + esc(sc.place) + '</div></section>' +
      '<article class="prose">' + paras(sc.prologue) + '</article>' +
      '<h3 class="sec">모두가 알고 있는 사실</h3>' + factCards(sc.facts) +
      '<p class="hint">한 명이 소리 내어 읽어도 좋아요. 다 읽으면 캐릭터를 고르러 가요.</p>';
  }

  function mainSelect(v) {
    var sc = SC[v.sid];
    var cards = sc.chars.map(function (c) {
      var owner = plByChar(c.id), mine = owner && owner.pid === v.me.pid, taken = owner && !mine;
      return '<button class="char-card ' + (mine ? 'mine' : '') + (taken ? ' taken' : '') + '" data-act="pick" data-c="' + c.id + '"' + (taken ? ' disabled' : '') + '>' +
        (imgSrc(v.sid, 'char', c.id) ? '<div class="cc-row">' + imgTag(imgSrc(v.sid, 'char', c.id), 'portrait', c.name) + '<div class="cc-txt">' : '<div>') +
        '<div class="cc-top"><span class="cc-name serif">' + esc(c.name) + '</span><span class="cc-tag">' + esc(c.tag) + '</span></div>' +
        '<p>' + fmt(c.pub) + '</p>' + (imgSrc(v.sid, 'char', c.id) ? '</div></div>' : '</div>') +
        '<div class="cc-foot">' + (mine ? '✓ 내 캐릭터' : taken ? esc(owner.name) + ' 선택' : '이 캐릭터 고르기') + '</div></button>';
    }).join('');
    return '<section class="head-block"><h2 class="serif">누구를 연기할까요?</h2>' +
      '<p class="muted">공개 소개만 보고 골라요. 각자의 비밀은 다음 단계에서 혼자 확인해요.</p>' +
      '<button class="btn ghost sm" data-act="randpick">무작위로 고르기</button></section>' + cards;
  }

  function characterSheet(cid) {
    var c = chOf(cid), sc = curSc();
    if (!c) return '';
    var culprit = sc.culprit === c.id;
    var rel = (c.rel || []).map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd>' + fmt(r[1]) + '</dd>'; }).join('');
    var tl = (c.time || []).map(function (t) { return '<tr><th>' + esc(t[0]) + '</th><td>' + fmt(t[1]) + '</td></tr>'; }).join('');
    var ms = (c.missions || []).map(function (m) { return '<li><span class="pts">' + m.points + '점</span><span>' + fmt(m.text) + '</span></li>'; }).join('');
    var items = (c.start || []).map(function (k) {
      return '<button class="clue-row" data-act="clue" data-c="' + k + '">' + clueThumb(k) + '<span class="serif">' + esc(sc.clues[k].title) + '</span><span class="muted small">소지품</span></button>';
    }).join('');
    return '<section class="sheet">' +
      imgTag(imgSrc(viewSid(), 'char', c.id), 'sheet-portrait', c.name) +
      '<div class="sheet-head"><div><div class="eyebrow">나의 캐릭터</div><h2 class="serif">' + esc(c.name) + '</h2><div class="muted">' + esc(c.tag) + '</div></div>' +
      '<div class="seal ' + (culprit ? 'red' : '') + '">' + (culprit ? '범인' : '무고') + '</div></div>' +
      (culprit ? '<div class="alert red"><b>당신이 범인입니다.</b> 정체를 들키지 않는 것이 목표예요. 범인은 거짓말을 해도 돼요.</div>'
        : '<div class="alert">당신은 범인이 아니에요. 거짓말은 할 수 없지만, 숨기거나 대답을 피할 수는 있어요.</div>') +
      '<h3>공개 소개 <span class="muted small">모두가 아는 내용</span></h3><p>' + fmt(c.pub) + '</p>' +
      '<h3>나의 이야기</h3>' + paras(c.story) +
      (rel ? '<h3>다른 사람들과의 관계</h3><dl class="rel">' + rel + '</dl>' : '') +
      (tl ? '<h3>그날 밤 나의 행적</h3><table class="tl">' + tl + '</table>' : '') +
      (c.know && c.know.length ? '<h3>내가 보고 들은 것</h3>' + ul(c.know) : '') +
      (c.secret && c.secret.length ? '<h3 class="red">숨기고 싶은 것</h3>' + paras(c.secret) : '') +
      (items ? '<h3>시작 소지품</h3>' + items : '') +
      '<h3>미션</h3><ul class="missions">' + ms + '</ul>' +
      (c.tips && c.tips.length ? '<h3>플레이 요령</h3>' + ul(c.tips) : '') +
      '</section>';
  }

  function ruleBox() {
    return '<div class="rulebox">범인만 거짓말을 할 수 있어요. 나머지는 거짓말은 안 되지만, 숨기거나 대답을 피할 수는 있어요.</div>';
  }

  function mainIntro(v) {
    var list = v.players.map(function (p, i) {
      var c = chOf(p.cid);
      return '<div class="order"><span class="num">' + (i + 1) + '</span>' + imgTag(imgSrc(v.sid, 'char', c.id), 'avatar', c.name) + '<div><div class="serif strong">' + esc(c.name) +
        ' <span class="muted small">' + esc(p.name) + '</span></div><div class="muted small">' + esc(c.tag) + '</div><p class="small">' + fmt(c.pub) + '</p></div></div>';
    }).join('');
    return '<section class="card"><h2>자기소개</h2><p>아래 순서대로 한 명씩, 1분 안팎으로 자기 캐릭터를 소개하세요. 공개 소개를 바탕으로 원하는 만큼만 말하면 돼요.</p>' +
      ruleBox() + '</section>' + list;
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
      return mineDone ? '<div class="pcard back dim" aria-hidden="true"><span class="pc-q">?</span></div>'
        : '<button class="pcard back" data-act="draw" data-i="' + i + '" aria-label="카드 ' + (i + 1) + ' 뽑기"><span class="pc-q">?</span></button>';
    }).join('');
    var waiting = v.players.filter(function (p) { return !d.cards.some(function (c) { return c.by === p.pid; }); });
    return '<section class="card draw-card"><div class="eyebrow">' + invRound(v) + ' 조사 순서 정하기</div>' +
      '<h3>' + (mineDone ? '다른 사람이 뽑기를 기다려요' : '카드를 한 장 뽑으세요') + '</h3>' +
      '<p class="muted small">숫자가 작은 사람부터 한 명씩 장소를 골라 조사해요.</p>' +
      '<div class="deck">' + cards + '</div>' +
      (waiting.length ? '<div class="muted small">아직 안 뽑은 사람: ' + waiting.map(function (p) { return esc(whoShort(p.pid)); }).join(', ') + '</div>' : '') +
      '</section>';
  }

  function turnPanel(v) {
    var t = v.turn, mine = myTurn(v);
    var items = t.order.map(function (pid, i) {
      var stop = t.stop.indexOf(pid) >= 0, left = t.left[pid] || 0;
      var cls = (pid === t.cur ? 'cur' : '') + ((stop || !left) && pid !== t.cur ? ' off' : '') + (pid === v.me.pid ? ' me' : '');
      return '<li class="' + cls + '"><span class="tn">' + (i + 1) + '</span><span class="tname">' + esc(pid === v.me.pid ? '나' : whoShort(pid)) + '</span>' +
        '<span class="tl">' + (stop ? '마침' : left ? left + '회' : '끝') + '</span></li>';
    }).join('');
    var now = '', btns = '';
    if (t.done) {
      now = '<p class="turn-now">모든 조사 차례가 끝났어요. 단서를 살펴본 뒤 준비를 눌러 주세요.</p>';
    } else if (mine) {
      now = '<p class="turn-now mine">내 차례예요. 조사할 장소를 하나 고르세요.</p>';
      btns = '<button class="btn sm ghost" data-act="stopinv">조사 마치기</button>';
    } else {
      now = '<p class="turn-now">지금 차례: <b>' + esc(whoShort(t.cur)) + '</b></p>';
      if (!iStopped(v) && v.me.picks > 0) btns += '<button class="btn sm ghost" data-act="stopinv">조사 마치기</button>';
      if (turnIdle(v)) btns += '<button class="btn sm" data-act="tskip">' + esc(whoShort(t.cur)) + ' 차례 넘기기</button>';
    }
    return '<section class="card turn-card' + (mine ? ' my' : '') + '"><div class="eyebrow">' + invRound(v) + ' 조사 순서</div>' +
      '<ol class="torder">' + items + '</ol>' + now + (btns ? '<div class="turn-btns">' + btns + '</div>' : '') + '</section>';
  }

  function mainInv(v) {
    var sc = curSc(), me = v.me, dots = '', mine = myTurn(v);
    for (var i = 0; i < Math.min(me.picks, 8); i++) dots += '<i></i>';
    var html = '<section class="inv-head"><div><div class="eyebrow">' + invRound(v) + ' 조사</div>' +
      '<div class="picks">남은 조사 기회 <b>' + me.picks + '</b>회 <span class="pdots">' + dots + '</span></div></div></section>';
    if (v.turn) html += turnPanel(v);
    else if (v.draw) html += drawPanel(v);
    if (v.phase === 'inv2') html += '<p class="hint">새로운 단서가 나타난 장소가 있어요.</p>';
    html += sc.locs.map(function (l) {
      var st = null;
      for (var j = 0; j < v.locs.length; j++) if (v.locs[j].id === l.id) st = v.locs[j];
      var own = l.owner && l.owner === me.cid;
      var can = !own && st.left > 0 && me.picks > 0 && mine;
      var later = v.phase === 'inv1' && l.clues.some(function (k) { return (sc.clues[k].round || 1) > 1; });
      var meta = own ? '내 방·소지품이라 직접 조사할 수 없어요' : st.left > 0 ? '남은 단서 ' + st.left + '개'
        : (st.n === 0 && later) ? '2차 조사 때 살펴볼 수 있어요' : '더 찾을 것이 없어요';
      var limg = imgSrc(v.sid, 'loc', l.id);
      return '<div class="loc' + (own ? ' own' : '') + (st.left === 0 ? ' empty' : '') + (limg ? ' has-img' : '') + '">' + imgTag(limg, 'loc-img', l.name) + '<div class="loc-b">' +
        '<div class="loc-name serif">' + esc(l.name) + '</div><div class="loc-desc">' + fmt(l.desc) + '</div><div class="loc-meta">' + esc(meta) + '</div></div>' +
        '<button class="btn sm ' + (can ? 'primary' : '') + '" data-act="inv" data-l="' + l.id + '"' + (can ? '' : ' disabled') + '>조사</button></div>';
    }).join('');
    if (v.mine.length) {
      html += '<h3 class="sec">내가 가진 단서</h3>' + v.mine.map(function (x) { return clueRow(x.c, x.pub ? '공개함' : '비공개'); }).join('');
    }
    return html;
  }

  function clueRow(cid, meta) {
    var c = curSc().clues[cid];
    return '<button class="clue-row" data-act="clue" data-c="' + cid + '">' + clueThumb(cid) + '<span class="serif">' + esc(c.title) + '</span>' +
      '<span class="muted small">' + esc(meta || clueSource(cid)) + '</span></button>';
  }

  function questionsPreview() {
    var qs = curSc().questions || [];
    return '<ol class="qprev"><li>범인은 누구인가?</li>' + qs.map(function (q) { return '<li>' + fmt(q.text) + '</li>'; }).join('') + '</ol>';
  }

  function mainDisc(v) {
    var final = v.phase === 'disc2';
    return '<section class="card"><h2>' + (final ? '최종 토론' : '1차 토론') + '</h2>' +
      '<p>자유롭게 이야기하세요. 단서는 모두에게 공개하거나, 한 사람에게만 보여주거나, 건네줄 수 있어요.</p>' + ruleBox() +
      '<div class="stats"><button class="stat" data-act="tab" data-tab="clues" data-ct="pub"><b>' + v.pub.length + '</b><span>공개 단서</span></button>' +
      '<button class="stat" data-act="tab" data-tab="clues" data-ct="mine"><b>' + v.mine.length + '</b><span>내 단서</span></button>' +
      '<button class="stat" data-act="tab" data-tab="log"><b>' + v.log.filter(function (e) { return e.k === 'inv'; }).length + '</b><span>조사 기록</span></button></div></section>' +
      (final ? '<section class="card"><h3>곧 투표할 질문</h3>' + questionsPreview() + '<p class="muted small">범인 지목 말고도 추가 질문을 맞히면 점수를 얻어요.</p></section>' : '');
  }

  function mainEvent() {
    var ev = curSc().event;
    return '<section class="title-card small"><div class="eyebrow">새로운 사실</div><h2 class="serif">' + esc(ev.title) + '</h2></section>' +
      '<article class="prose">' + paras(ev.text) + '</article>' + (ev.facts ? factCards(ev.facts) : '');
  }

  function mainVote(v) {
    var sc = curSc(), run = v.phase === 'runoff', mine = v.vote.mine, me = v.me;
    var done = '<div class="vote-status">투표 완료 ' + v.vote.done.length + ' / ' + v.players.length + '</div>';
    if (mine && !S.voteEdit) {
      var cid = run ? mine : mine.c;
      var ans = !run ? (sc.questions || []).map(function (q) {
        return '<li>' + fmt(q.text) + '<br><b>' + esc(q.options[mine.a[q.id]]) + '</b></li>';
      }).join('') : '';
      return '<section class="card center-text"><div class="eyebrow">' + (run ? '결선 투표' : '최종 투표') + '</div><h2>투표했어요</h2>' +
        '<p>범인 지목: <b class="serif">' + esc(chOf(cid).name) + '</b></p>' + (ans ? '<ol class="qprev">' + ans + '</ol>' : '') +
        done + '<p class="muted small">모두 투표하면 결과가 공개돼요. 그 전까지는 바꿀 수 있어요.</p>' +
        '<button class="btn ghost" data-act="vote-edit">다시 고르기</button></section>';
    }
    var d = S.voteDraft || (S.voteDraft = { c: null, a: {} });
    var cands = run ? v.vote.cand : sc.chars.map(function (c) { return c.id; });
    var opts = cands.filter(function (c) { return c !== me.cid; }).map(function (c) {
      var ch = chOf(c), p = plByChar(c);
      return '<button class="vopt ' + (d.c === c ? 'on' : '') + '" data-act="vote-c" data-c="' + c + '"><span class="serif">' + esc(ch.name) + '</span>' +
        '<span class="muted small">' + esc(p ? p.name : '') + '</span></button>';
    }).join('');
    var html = '';
    if (run) {
      var fc = v.vote.first || {};
      html += '<section class="card"><div class="eyebrow">동률!</div><h2>결선 투표</h2><p>최다 득표가 같아요. 2분 정도 더 이야기한 뒤, 아래 후보 중에서 다시 투표하세요. 결선도 동률이면 아무도 지목되지 않아요.</p>' +
        '<div class="tally">' + Object.keys(fc).map(function (c) { return '<div>' + esc(chOf(c).name) + ' <b>' + fc[c] + '표</b></div>'; }).join('') + '</div></section>';
    }
    html += '<section class="card"><h3>범인은 누구인가?</h3><p class="muted small">자기 자신은 고를 수 없어요.</p><div class="vgrid">' + opts + '</div></section>';
    if (!run) {
      html += (sc.questions || []).map(function (q) {
        return '<section class="card"><h3>' + fmt(q.text) + '</h3><div class="qopts">' + q.options.map(function (o, i) {
          return '<button class="qopt ' + (d.a[q.id] === i ? 'on' : '') + '" data-act="vote-a" data-q="' + q.id + '" data-i="' + i + '">' + esc(o) + '</button>';
        }).join('') + '</div></section>';
      }).join('');
    }
    var ready = d.c && (run || (sc.questions || []).every(function (q) { return d.a[q.id] != null; }));
    html += '<button class="btn primary big wide" data-act="vote-submit"' + (ready ? '' : ' disabled') + '>' + (mine ? '다시 투표하기' : '투표하기') + '</button>' + done;
    return html;
  }

  function tallyHtml(counts, r) {
    var sc = curSc(), max = 0, k;
    for (k in counts) if (counts[k] > max) max = counts[k];
    return sc.chars.map(function (c) {
      var n = counts[c.id] || 0;
      return '<div class="bar-row' + (r.accused === c.id ? ' hit' : '') + '"><span class="serif">' + esc(c.name) + '</span>' +
        '<span class="bar-track"><span class="bar-fill" style="width:' + (max ? Math.round(n / max * 100) : 0) + '%"></span></span><b>' + n + '</b></div>';
    }).join('');
  }

  function mainResult(v) {
    var r = v.result, sc = curSc();
    var counts = r.runCounts || r.counts;
    var votes = r.rvotes || r.votes;
    var lines = Object.keys(votes).map(function (pid) { return '<li>' + esc(whoShort(pid)) + ' → <b>' + esc(chOf(votes[pid]).name) + '</b></li>'; }).join('');
    var accused = r.accused ? chOf(r.accused) : null, ap = r.accused ? plByChar(r.accused) : null;
    var culprit = chOf(r.culprit), cp = plByChar(r.culprit);
    var verdict = r.caught ? '<div class="verdict good">범인이 맞습니다!</div>'
      : accused ? '<div class="verdict bad">범인이 아닙니다…</div>' : '<div class="verdict bad">아무도 지목되지 않았습니다…</div>';
    return '<section class="card reveal r1"><div class="eyebrow">' + (r.runCounts ? '결선 투표 결과' : '투표 결과') + '</div>' + tallyHtml(counts, r) +
      '<ul class="votes">' + lines + '</ul></section>' +
      '<section class="card reveal r2 center-text"><div class="eyebrow">지목된 사람</div>' +
      (accused ? '<h1 class="serif">' + esc(accused.name) + '</h1><div class="muted">' + esc(ap ? ap.name : '') + '</div>' : '<h2>동률 — 지목 실패</h2>') + '</section>' +
      '<section class="card reveal r3 center-text">' + verdict +
      (!r.caught ? '<p>진범은 <b class="serif">' + esc(culprit.name) + '</b>(' + esc(cp ? cp.name : '') + ')였습니다.</p>' : '<p>' + esc(culprit.name) + '의 범행이 밝혀졌습니다.</p>') +
      '<p class="muted small">모두 준비를 누르면 사건의 진상과 점수가 공개돼요.</p></section>';
  }

  function mainEnd(v) {
    var sc = curSc(), r = v.result, t = S.endTab;
    var tabs = [['truth', '진상'], ['score', '점수'], ['epi', '에필로그'], ['ans', '정답']].map(function (x) {
      return '<button class="seg ' + (t === x[0] ? 'on' : '') + '" data-act="etab" data-t="' + x[0] + '">' + x[1] + '</button>';
    }).join('');
    var body = '';
    if (t === 'truth') {
      var tr = sc.truth;
      body = '<section class="title-card small"><div class="eyebrow">사건의 진상</div><h2 class="serif">' + esc(tr.title || sc.title) + '</h2></section>' +
        '<article class="prose">' + paras(tr.story) + '</article>' +
        (tr.timeline ? '<h3 class="sec">실제로 일어난 일</h3><table class="tl">' + tr.timeline.map(function (x) { return '<tr><th>' + esc(x[0]) + '</th><td>' + fmt(x[1]) + '</td></tr>'; }).join('') + '</table>' : '') +
        (tr.keys ? '<h3 class="sec">결정적 단서</h3>' + ul(tr.keys) : '') +
        (tr.herrings ? '<h3 class="sec">수상했지만 범인이 아니었던 이유</h3>' + ul(tr.herrings) : '');
    } else if (t === 'score') {
      var sorted = r.scores.slice().sort(function (a, b) { return b.total - a.total; });
      body = sorted.map(function (s, i) {
        var p = plOf(s.pid), c = chOf(p.cid);
        var ms = s.ms.map(function (m) {
          return '<li class="' + (m.ok ? 'ok' : 'no') + '"><span class="mk">' + (m.ok ? '✓' : '✗') + '</span><span>' + fmt(c.missions[m.i].text) + '</span><b>' + (m.ok ? '+' + m.pts : '0') + '</b></li>';
        }).join('');
        var qs = s.qs.map(function (q, qi) {
          return '<li class="' + (q.ok ? 'ok' : 'no') + '"><span class="mk">' + (q.ok ? '✓' : '✗') + '</span><span>추가 질문 ' + (qi + 1) + '</span><b>' + (q.ok ? '+' + q.pts : '0') + '</b></li>';
        }).join('');
        return '<section class="card score"><div class="row-between"><div><span class="rank">' + (i + 1) + '</span><span class="serif strong">' + esc(c.name) + '</span> <span class="muted small">' + esc(p.name) + '</span>' +
          (sc.culprit === c.id ? ' <span class="tag red">범인</span>' : '') + '</div><div class="total">' + s.total + '점</div></div><ul class="mres">' + ms + qs + '</ul></section>';
      }).join('');
    } else if (t === 'epi') {
      body = sc.chars.map(function (c) {
        var e = c.epi, text = typeof e === 'string' ? e : (r.caught ? e.caught : e.free);
        var p = plByChar(c.id);
        return '<section class="card"><div class="eyebrow">' + esc(p ? p.name : '') + '</div><h3 class="serif">' + esc(c.name) + '</h3>' + paras(text) + '</section>';
      }).join('');
    } else {
      body = '<section class="card"><h3>범인은 누구인가?</h3><p><b class="serif">' + esc(chOf(sc.culprit).name) + '</b></p></section>' +
        (sc.questions || []).map(function (q) {
          return '<section class="card"><h3>' + fmt(q.text) + '</h3><p><b>' + esc(q.options[q.answer]) + '</b></p>' + (q.why ? '<p class="muted small">' + fmt(q.why) + '</p>' : '') + '</section>';
        }).join('');
    }
    return '<div class="segs">' + tabs + '</div>' + body;
  }

  // ---------------------------------------------------------------- tabs
  function tabClues(v) {
    var t = S.clueTab, facts = publicFacts();
    var segs = [['mine', '내 단서', v.mine.length], ['seen', '본 단서', v.seen.length], ['pub', '공개', v.pub.length], ['facts', '기본 정보', facts.length]].map(function (x) {
      return '<button class="seg ' + (t === x[0] ? 'on' : '') + '" data-act="ctab" data-t="' + x[0] + '">' + x[1] + ' <small>' + x[2] + '</small></button>';
    }).join('');
    var body = '';
    if (t === 'mine') body = v.mine.length ? v.mine.map(function (x) { return clueRow(x.c, (x.pub ? '공개함 · ' : '비공개 · ') + clueSource(x.c)); }).join('') : '<p class="empty-msg">아직 가진 단서가 없어요.</p>';
    else if (t === 'seen') body = v.seen.length ? v.seen.map(function (x) { return clueRow(x.c, whoShort(x.o) + ' 소유'); }).join('') : '<p class="empty-msg">다른 사람이 보여준 단서가 여기에 모여요.</p>';
    else if (t === 'pub') body = v.pub.length ? v.pub.slice().reverse().map(function (x) { return clueRow(x.c, whoShort(x.by) + ' 공개 · ' + clueSource(x.c)); }).join('') : '<p class="empty-msg">아직 공개된 단서가 없어요.</p>';
    else body = factCards(facts);
    return '<div class="segs">' + segs + '</div>' + body;
  }

  function tabPeople(v) {
    var sc = curSc();
    return sc.chars.map(function (c) {
      var p = plByChar(c.id);
      return '<section class="card person">' + imgTag(imgSrc(viewSid(), 'char', c.id), 'avatar lg', c.name) + '<div class="row-between"><h3 class="serif">' + esc(c.name) + '</h3><span class="muted small">' + esc(p ? p.name + (p.pid === v.me.pid ? ' (나)' : '') : '') + '</span></div>' +
        '<div class="muted small">' + esc(c.tag) + '</div><p>' + fmt(c.pub) + '</p></section>';
    }).join('');
  }

  function logText(e) {
    switch (e.k) {
      case 'ph': return '<span class="log-ph">' + esc(PN[e.ph]) + '</span>';
      case 'join': return esc((plOf(e.p) || {}).name || '누군가') + '님 입장';
      case 'kick': return esc(e.name) + '님이 나갔어요';
      case 'inv': return '<b>' + esc(whoShort(e.p)) + '</b> — ' + esc((locOf(e.l) || {}).name || '') + ' 조사, 단서 1장 획득';
      case 'draw': return '<b>' + esc(whoShort(e.p)) + '</b> — 순서 카드 ' + e.v + '번';
      case 'order': return e.r + '차 조사 순서: ' + (e.order || []).map(function (p) { return esc(whoShort(p)); }).join(' → ');
      case 'stop': return '<b>' + esc(whoShort(e.p)) + '</b> — 조사 마침' + (e.left ? ' (남은 기회 ' + e.left + '회)' : '');
      case 'tskip': return '<b>' + esc(whoShort(e.p)) + '</b>의 차례를 넘김';
      case 'tdone': return e.r + '차 조사 차례 끝';
      case 'pub': return '<b>' + esc(whoShort(e.p)) + '</b> — 「' + esc(curSc().clues[e.c].title) + '」 공개';
      case 'show': return '<b>' + esc(whoShort(e.p)) + '</b> → ' + esc(whoShort(e.to)) + ': 단서 하나를 보여줌';
      case 'give': return '<b>' + esc(whoShort(e.p)) + '</b> → ' + esc(whoShort(e.to)) + ': 단서 하나를 건넴';
      default: return '';
    }
  }

  function tabLog(v) {
    var items = v.log.slice().reverse().map(function (e) {
      var t = logText(e);
      return t ? '<li class="' + (e.k === 'ph' ? 'ph' : '') + '"><span class="lt">' + clock(e.t) + '</span><span>' + t + '</span></li>' : '';
    }).join('');
    return '<section class="card"><h3>기록</h3><p class="muted small">누가 어디를 조사했는지, 누가 무엇을 공개했는지 남아요.</p><ul class="log">' + items + '</ul></section>';
  }

  // ---------------------------------------------------------------- dock
  function dockHtml(v) {
    var sc = SC[v.sid];
    var skip = (v.players.some(function (p) { return !p.on; }) && reached('brief') && v.phase !== 'end' && !v.skip)
      ? '<button class="link small" data-act="skip">연결 끊긴 사람 기다리지 않기</button>' : '';
    if (v.phase === 'vote' || v.phase === 'runoff') {
      return '<div class="dock-in"><div class="dock-note">투표 ' + v.vote.done.length + ' / ' + v.players.length + '명 완료</div>' + skip + '</div>';
    }
    if (v.phase === 'end') {
      return v.me.host ? '<div class="dock-in"><button class="btn ghost wide" data-act="restart">같은 멤버로 새 게임</button></div>' : '';
    }
    var n = v.players.filter(function (p) { return p.ready; }).length;
    var dis = (v.phase === 'lobby' && v.players.length < sc.players) || (v.phase === 'select' && !v.me.cid) ||
      ((v.phase === 'inv1' || v.phase === 'inv2') && !(v.turn && v.turn.done) && !v.me.ready);
    var label = v.me.ready ? '준비됨 · 취소' : READY_LABEL[v.phase];
    return '<div class="dock-in"><div class="ready-row">' +
      '<button class="ready-n" data-act="who-ready"><span class="rn"><b>' + n + '</b>/' + v.players.length + '</span><span class="rl">준비</span></button>' +
      '<button class="btn wide ' + (v.me.ready ? 'done' : 'primary') + '" data-act="ready"' + (dis ? ' disabled' : '') + '>' + esc(label) + '</button></div>' +
      '<div class="dock-note">' + esc(READY_HINT[v.phase] || '') + '</div>' + skip + '</div>';
  }

  // ---------------------------------------------------------------- overlays
  function openModal(html, cls) {
    var root = $('#modal-root');
    var wrap = document.createElement('div');
    wrap.className = 'modal ' + (cls || '');
    wrap.innerHTML = '<div class="modal-bg" data-act="modal-close"></div><div class="sheet-m" role="dialog">' + html + '</div>';
    root.appendChild(wrap);
    var m = { el: wrap, onOk: null, onTarget: null };
    modals.push(m);
    requestAnimationFrame(function () { wrap.classList.add('in'); });
    return m;
  }
  function closeModal() {
    var m = modals.pop();
    if (!m) return false;
    m.el.classList.remove('in');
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
  function chooseTarget(title, cb) {
    var v = S.view;
    var list = v.players.filter(function (p) { return p.pid !== v.me.pid; }).map(function (p) {
      return '<button class="btn wide" data-act="target" data-pid="' + p.pid + '"><span class="serif">' + esc(whoShort(p.pid)) + '</span> <span class="muted small">' + esc(p.name) + '</span></button>';
    }).join('');
    var m = openModal('<h3>' + esc(title) + '</h3><div class="targets">' + list + '</div><button class="btn ghost wide" data-act="modal-close">취소</button>');
    m.onTarget = cb;
  }

  function openClue(cid, opts) {
    opts = opts || {};
    var sc = curSc(), c = sc && sc.clues[cid], v = S.view;
    if (!c || !v) return;
    var owned = null, pubBy = null, i;
    for (i = 0; i < v.mine.length; i++) if (v.mine[i].c === cid) owned = v.mine[i];
    for (i = 0; i < v.pub.length; i++) if (v.pub[i].c === cid) pubBy = v.pub[i].by;
    var canAct = owned && CLUE_PHASES[v.phase];
    var status = pubBy ? '공개됨 · ' + whoShort(pubBy) : owned ? '내가 가진 단서 · 비공개' : '다른 사람의 단서';
    if (opts.fresh && owned && !pubBy) status = '내가 가진 단서 · 아직 나만 알아요';
    var actions = canAct ? '<div class="clue-actions">' +
      (!pubBy ? '<button class="btn primary" data-act="pub" data-c="' + cid + '">모두에게 공개</button><button class="btn" data-act="show" data-c="' + cid + '">한 사람에게만 보여주기</button>' : '') +
      '<button class="btn" data-act="give" data-c="' + cid + '">건네주기</button></div>' : '';
    openModal('<div class="paper' + (opts.fresh ? ' fresh' : '') + '">' +
      (opts.note ? '<div class="paper-note">' + esc(opts.note) + '</div>' : '') +
      '<div class="paper-src">' + esc(clueSource(cid)) + '</div>' +
      (imgSrc(v.sid, 'clue', cid) ? '<button class="clue-ph" data-act="photo" data-src="' + esc(imgSrc(v.sid, 'clue', cid)) + '" aria-label="사진 크게 보기">' + imgTag(imgSrc(v.sid, 'clue', cid), 'clue-photo', c.title) + '<span class="clue-ph-z">크게 보기</span></button>' : '') +
      '<h3 class="paper-t serif">' + esc(c.title) + '</h3>' +
      '<div class="paper-x serif">' + paras(c.text) + '</div><div class="paper-st">' + esc(status) + '</div></div>' +
      actions + '<div class="row2"><button class="btn ghost" data-act="read-modal">자세히 읽기</button><button class="btn ghost" data-act="modal-close">닫기</button></div>', 'clue-modal');
  }

  function interstitial(text) {
    var el = document.createElement('div');
    el.className = 'inter';
    el.innerHTML = '<div class="inter-in"><div class="inter-l"></div><div class="inter-t serif">' + esc(text) + '</div><div class="inter-l"></div></div>';
    document.body.appendChild(el);
    setTimeout(function () { el.classList.add('out'); }, 1250);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1800);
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
    var items = '<button class="btn wide" data-act="m-rules">게임 방법</button>';
    if (v && v.players.some(function (p) { return p.pid !== v.me.pid && p.fc; })) items += '<button class="btn wide" data-act="fr-room">함께하는 사람 친구 추가</button>';
    if (roomCodeNow()) items += '<button class="btn wide" data-act="fr-invite">친구 초대</button>';
    if (host) {
      items += '<button class="btn wide" data-act="m-joininfo">' + (WEB ? '초대 링크·QR 보기' : '참가 주소·QR 보기') + '</button>';
      items += '<button class="btn wide danger" data-act="m-close">방 닫기 (모두 종료)</button>';
      if (IN_APP) items += '<button class="btn ghost wide" data-act="m-home">잠시 처음 화면으로</button>';
    } else {
      if (IN_APP && !WEB) items += '<button class="btn ghost wide" data-act="m-leave">처음 화면으로 나가기</button>';
      else items += '<button class="btn ghost wide" data-act="reload">새로고침</button>';
      if (WEB) items += '<button class="btn ghost wide" data-act="m-webleave">처음 화면으로 나가기</button>';
    }
    openModal('<h3>메뉴</h3>' + (v ? '<p class="muted small">' + esc(SC[v.sid].players + '인용 「' + SC[v.sid].title + '」') + '</p>' : '') + items +
      '<button class="btn ghost wide" data-act="modal-close">닫기</button>');
  }

  // ---------------------------------------------------------------- events
  function onClick(e) {
    var el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el || el.disabled) return;
    var a = el.getAttribute('data-act'), d = el.dataset, v = S.view, top = modals[modals.length - 1];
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
      case 'copy-code': copyText(ROOM_CODE, '방 코드를 복사했어요: ' + ROOM_CODE); break;
      case 'm-webleave': closeModal(); confirmBox('처음 화면으로 나갈까요?', '같은 링크로 다시 들어오면 이어서 할 수 있어요.', '나가기', goWebHome); break;
      case 'rescan': S.rooms = {}; S.discovery = 'searching'; render(); if (IN_APP) window.Android.discover(true); break;
      case 'room': goRoom(d.ip, +d.port); break;
      case 'reload': location.reload(); break;
      case 'refresh': render(); break;
      case 'setup-sid': S.setupSid = d.sid; render(); break;
      case 'setup-fresh': S.setupFresh = !S.setupFresh; render(); break;
      case 'setup-rand': (function () {
        var n = S.setupCount || (S.setupSid && SC[S.setupSid] ? SC[S.setupSid].players : 3), pl = playedMap();
        var pool = scenariosFor(n).filter(function (sid) { return !pl[sid] && sid !== S.setupSid; });
        if (!pool.length) pool = scenariosFor(n).filter(function (sid) { return sid !== S.setupSid; });
        if (pool.length) { S.setupSid = pool[Math.floor(Math.random() * pool.length)]; render(); toast('사건을 골랐어요'); }
      })(); break;
      case 'setup-n': S.setupCount = +d.n; if (!S.setupSid || SC[S.setupSid].players !== +d.n) S.setupSid = firstUnplayed(+d.n); render(); break;
      case 'resume': hostResume(); break;
      case 'new-instead': confirmBox('새 게임을 만들까요?', '진행 중이던 게임 기록은 사라져요.', '새 게임', hostNewInstead, true); break;
      case 'takeover': wsSend({ t: 'takeover', pid: d.pid, token: S.me.token }); break;
      case 'tab': S.tab = d.tab; if (d.ct) S.clueTab = d.ct; render(); break;
      case 'ctab': S.clueTab = d.t; render(); break;
      case 'etab': S.endTab = d.t; render(); break;
      case 'ready': act({ t: 'ready', on: !v.me.ready }); break;
      case 'who-ready':
        openModal('<h3>준비 현황</h3><ul class="plist">' + v.players.map(function (p) {
          return '<li><span class="dot ' + (p.on ? 'on' : 'off') + '"></span><span class="pname">' + esc(p.name) + '</span><span class="grow"></span>' + (p.ready ? '<span class="ok">준비 ✓</span>' : '<span class="muted small">대기</span>') + '</li>';
        }).join('') + '</ul><button class="btn ghost wide" data-act="modal-close">닫기</button>');
        break;
      case 'skip':
        confirmBox('기다리지 않고 진행할까요?', '연결이 끊긴 사람은 준비된 것으로 치고 넘어가요. 그 사람이 다시 접속하면 그대로 이어서 할 수 있어요.', '진행', function () { act({ t: 'skip' }); });
        break;
      case 'pick': act({ t: 'pick', c: d.c }); break;
      case 'randpick': act({ t: 'randpick' }); break;
      case 'inv': act({ t: 'inv', l: d.l }); break;
      case 'draw': S.flipSlot = Number(d.i); S.flipUntil = Date.now() + 700; vibrate(40); act({ t: 'draw', i: Number(d.i) }); break;
      case 'stopinv': confirmStopInv(); break;
      case 'tskip': act({ t: 'tskip' }); break;
      case 'clue': openClue(d.c); break;
      case 'photo': openPhoto(d.src, ''); break;
      case 'read': readGame(); break;
      case 'read-modal': readModal(); break;
      case 'read-page': openReader(d.title || '자세히 읽기', plainText(document.querySelector(d.sel || '#app'))); break;
      case 'pub':
        confirmBox('모두에게 공개할까요?', '공개한 단서는 되돌릴 수 없어요.', '공개', function () { closeAllModals(); act({ t: 'pub', c: d.c }); });
        break;
      case 'show': chooseTarget('누구에게 보여줄까요?', function (pid) { closeAllModals(); act({ t: 'show', c: d.c, to: pid }); toast(whoShort(pid) + '에게 보여줬어요.'); }); break;
      case 'give': chooseTarget('누구에게 건네줄까요?', function (pid) {
        confirmBox(whoShort(pid) + '에게 건네줄까요?', '건네준 단서는 그 사람의 것이 돼요. 나는 내용을 계속 볼 수 있어요.', '건네주기', function () { closeAllModals(); act({ t: 'give', c: d.c, to: pid }); });
      }); break;
      case 'target': if (top && top.onTarget) top.onTarget(d.pid); break;
      case 'ok': if (top && top.onOk) { var cb = top.onOk; closeModal(); cb(); } break;
      case 'modal-close': closeModal(); break;
      case 'tut-open': openTutorial(); break;
      case 'tut': { var tm = modals[modals.length - 1]; if (tm) { var sh = tm.el.querySelector('.sheet-m'); if (sh) { sh.innerHTML = tutHtml(Math.max(0, Math.min(TUT.length - 1, +d.i || 0))); sh.scrollTop = 0; } } break; }
      case 'vote-c': S.voteDraft = S.voteDraft || { c: null, a: {} }; S.voteDraft.c = d.c; render(); break;
      case 'vote-a': S.voteDraft = S.voteDraft || { c: null, a: {} }; S.voteDraft.a[d.q] = +d.i; render(); break;
      case 'vote-edit': S.voteEdit = true; render(); break;
      case 'vote-submit':
        if (!S.voteDraft) break;
        act(v.phase === 'runoff' ? { t: 'vote', c: S.voteDraft.c } : { t: 'vote', c: S.voteDraft.c, a: S.voteDraft.a });
        S.voteEdit = false;
        break;
      case 'kick': confirmBox((plOf(d.pid) || {}).name + '님을 내보낼까요?', '', '내보내기', function () { act({ t: 'kick', pid: d.pid }); }, true); break;
      case 'rename': inputBox('새 이름', '다른 사람에게 보일 이름', S.me.name, '바꾸기', function (val) {
        S.me.name = E.cleanName(val); lsSet('tn.me', S.me); act({ t: 'name', name: val });
      }); break;
      case 'scen':
        openModal('<h3>사건 바꾸기</h3><p class="muted small">지금 들어온 사람 수보다 적은 인원의 사건은 고를 수 없어요.</p>' + [3, 4, 5].filter(function (c) { return c >= v.players.length; }).map(function (c) {
          var list = scenariosFor(c);
          return '<h3 class="sec">' + c + '인용</h3>' + (list.map(function (sid) { return scenCard(sid, 'scen-pick', sid === v.sid); }).join('') || '<p class="muted small">없음</p>');
        }).join('') + '<button class="btn ghost wide" data-act="modal-close">닫기</button>');
        break;
      case 'scen-pick': closeModal(); act({ t: 'scenario', sid: d.sid }); break;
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
        if (S.screen === 'game') confirmBox('지금 방에서 나가고 참가할까요?', '진행 중인 게임에서 나가게 돼요.', '참가', function () { closeAllModals(); joinWithCode(jc); });
        else { closeAllModals(); joinWithCode(jc); }
        break;
      }
      case 'chat-send': chatSend(); break;
      case 'm-rules': closeModal(); openModal('<h3>게임 방법</h3>' + rulesHtml() + '<button class="btn ghost wide" data-act="modal-close">닫기</button>'); break;
      case 'm-joininfo': closeModal(); openModal(joinPanel() + '<button class="btn ghost wide" data-act="modal-close">닫기</button>'); break;
      case 'm-close': closeModal(); confirmBox('방을 닫을까요?', '모든 사람의 게임이 끝나고, 진행 기록도 지워져요.', '방 닫기', hostCloseRoom, true); break;
      case 'm-home': closeModal(); confirmBox('처음 화면으로 갈까요?', WEB ? '처음 화면의 "진행 중인 인터넷 방으로 돌아가기"를 누르면 이어서 진행해요. 그동안 다른 사람들은 기다려야 해요.' : '방은 열린 채로 있어요. 다시 "방 만들기"를 누르면 이어서 진행해요. 그동안 다른 사람들은 기다려야 해요.', '이동', function () { hostSaveNow(); if (WEB) goWebHome(); else window.Android.goHome(); }); break;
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
      if (!wsSend({ t: 'hello', token: S.me.token, name: n })) ensureConnected();
    } else if (kind === 'modal-input') {
      var top = modals[modals.length - 1], val = ($('#m-input') || {}).value;
      if (top && top.onOk) { var cb = top.onOk; closeModal(); cb(val); }
    }
  }

  function onBack() {
    if (closeReader()) return true;
    var pz = document.querySelector('.photo-zoom');
    if (pz) { pz.parentNode.removeChild(pz); return true; }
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
    return false;
  }

  function tick() {
    watchdog();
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
  window.__tnResume = function () {
    if (!NET && S.screen === 'join' && IN_APP) window.Android.discover(true);
    ensureConnected();
  };
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', function (e) {
    if (e.target && e.target.id === 'chat-in' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); chatSend(); }
  });
  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'chat-in') { e.target.style.height = ''; e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px'; }
  });
  document.addEventListener('submit', onSubmit, true);
  setInterval(tick, 1000);
  if (!NET || (WEB && !IS_HOST && !JOIN_CODE)) launcherBoot();
  else if (IS_HOST) hostBoot();
  else clientBoot();

  // exposed for automated tests only
  window.__tnDebug = { S: S, get H() { return H; } };
})();
