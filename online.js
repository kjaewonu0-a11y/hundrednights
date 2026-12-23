/* 백 개의 밤 — 온라인 방: 공개 MQTT(웹소켓) 중계로 방장 ↔ 참가자를 잇는다.
   앱의 같은 와이파이 서버가 하던 일을 그대로 흉내 낸다.
   - 방장 쪽 소켓: 서버가 보내던 'J<id>|' 'L<id>|' 'M<id>|<json>' 를 만들어 주고,
     방장이 보내는 'T<id>|<json>' 'B|<json>' 'K<id>|' 'I|<json>' 를 중계로 보낸다.
   - 참가자 쪽 소켓: 보통 WebSocket 처럼 JSON 문자열을 주고받는다.
   방 코드에서 주제 이름과 암호 키를 만들고, 모든 메시지는 AES-GCM 으로 암호화한다. */
(function (root) {
  'use strict';

  var QS = (function () {
    var o = {};
    location.search.replace(/^\?/, '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      try { o[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1)); } catch (e) { /* ignore */ }
    });
    return o;
  })();
  var BROKERS = QS.broker ? QS.broker.split(',') : root.TN_BROKERS || [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt',
    'wss://mqtt.eclipseprojects.io/mqtt'   // 443 포트: 학교·회사 와이파이처럼 다른 포트를 막는 곳에서도 닿는다
  ];
  var CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var TENC = new TextEncoder(), TDEC = new TextDecoder();

  function rnd32() { var a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]; }
  function rid(n) { var s = ''; while (s.length < n) s += rnd32().toString(36); return s.slice(0, n); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function u8cat() {
    var n = 0, i, a = arguments;
    for (i = 0; i < a.length; i++) n += a[i].length;
    var o = new Uint8Array(n), p = 0;
    for (i = 0; i < a.length; i++) { o.set(a[i], p); p += a[i].length; }
    return o;
  }
  function mqStr(s) { var b = TENC.encode(s); return u8cat(new Uint8Array([b.length >> 8, b.length & 255]), b); }
  function mqPk(type, body) {
    var len = [], n = body.length;
    do { var d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; len.push(d); } while (n > 0);
    return u8cat(new Uint8Array([type].concat(len)), body);
  }
  var PINGREQ = new Uint8Array([0xC0, 0]);
  var LIVE = [];

  // ---------------------------------------------------------------- MQTT 연결 하나 (게임 파티 net.js 에서 가져옴)
  // 끊기면 스스로 다시 연결하고 구독도 복구한다. 앱으로 돌아오면 살아 있는지 확인한다.
  function MQ(url) {
    this.url = url; this.ws = null; this.buf = new Uint8Array(0); this.handlers = []; this.pid = 1; this.ka = null; this.open = false;
    this.subs = []; this.want = false; this.lastRx = 0; this.reviving = false; this.onstate = null; this.onup = null;
  }
  MQ.prototype.connect = function (timeout) {
    var self = this;
    this.want = true;
    return new Promise(function (res, rej) {
      var done = false, ws = null;
      function fail(e) {
        if (done) return; done = true; clearTimeout(t);
        if (ws) { ws.onclose = ws.onerror = ws.onmessage = null; try { ws.close(); } catch (x) { /* ignore */ } }
        if (self.ws === ws) self.ws = null;
        rej(e || new Error('fail'));
      }
      var t = setTimeout(function () { fail(new Error('timeout')); }, timeout || 7000);
      try { ws = new WebSocket(self.url, ['mqtt']); } catch (e) { return fail(e); }
      ws.binaryType = 'arraybuffer'; self.ws = ws; self.buf = new Uint8Array(0);
      ws.onopen = function () { ws.send(mqPk(0x10, u8cat(mqStr('MQTT'), new Uint8Array([4, 2, 0, 60]), mqStr('bn' + rid(14))))); };
      ws.onmessage = function (e) { if (self.ws !== ws) return; self.lastRx = Date.now(); self.feed(new Uint8Array(e.data)); };
      ws.onerror = function () { fail(new Error('ws')); };
      ws.onclose = function () { if (!done) return fail(new Error('closed')); if (self.ws === ws) self.lost(); };
      self.onConnack = function (rc) {
        if (done) return;
        if (rc !== 0) return fail(new Error('rc' + rc));
        done = true; clearTimeout(t); self.open = true; self.lastRx = Date.now();
        if (LIVE.indexOf(self) < 0) LIVE.push(self);
        self.subs.forEach(function (s) { self.subRaw(s); });
        clearInterval(self.ka); self.ka = setInterval(function () { self.beat(); }, 15000);
        res(self);
      };
    });
  };
  MQ.prototype.beat = function () { if (!this.open) return; this.send(PINGREQ); if (Date.now() - this.lastRx > 45000) this.kick(); };
  MQ.prototype.lost = function () { this.open = false; clearInterval(this.ka); if (this.want) this.revive(); };
  MQ.prototype.kick = function () {
    var ws = this.ws; this.ws = null; this.open = false; clearInterval(this.ka);
    if (ws) { ws.onclose = ws.onerror = ws.onmessage = null; try { ws.close(); } catch (e) { /* ignore */ } }
    this.revive();
  };
  MQ.prototype.revive = function () {
    var self = this;
    if (this.reviving || !this.want) return;
    this.reviving = true; if (this.onstate) this.onstate('down');
    (function loop(k) {
      if (!self.want) { self.reviving = false; return; }
      self.connect().then(function () {
        self.reviving = false;
        if (self.want && self.open) { if (self.onstate) self.onstate('up'); if (self.onup) self.onup(); }
      }, function () { setTimeout(function () { loop(k + 1); }, Math.min(6000, 700 * k)); });
    })(1);
  };
  MQ.prototype.check = function () {   // 화면으로 돌아왔을 때: 핑으로 확인하고 아니면 다시 연결
    var self = this;
    if (!this.want) return;
    if (!this.open) { this.revive(); return; }
    var t = Date.now(); this.send(PINGREQ);
    clearTimeout(this.ct); this.ct = setTimeout(function () { if (self.want && self.open && self.lastRx < t) self.kick(); }, 3500);
  };
  MQ.prototype.send = function (u8) { if (this.ws && this.ws.readyState === 1) { try { this.ws.send(u8); } catch (e) { /* ignore */ } } };
  MQ.prototype.subRaw = function (topic) { var id = (this.pid++ & 0xffff) || 1; this.send(mqPk(0x82, u8cat(new Uint8Array([id >> 8, id & 255]), mqStr(topic), new Uint8Array([0])))); };
  MQ.prototype.sub = function (topic) { if (this.subs.indexOf(topic) >= 0) return; this.subs.push(topic); if (this.open) this.subRaw(topic); };
  MQ.prototype.pubRaw = function (topic, bytes, retain) { if (this.open) this.send(mqPk(retain ? 0x31 : 0x30, u8cat(mqStr(topic), bytes))); };
  MQ.prototype.unretain = function (topic) { if (this.open) this.send(mqPk(0x31, mqStr(topic))); };
  MQ.prototype.feed = function (chunk) {
    this.buf = u8cat(this.buf, chunk);
    for (;;) {
      if (this.buf.length < 2) return;
      var mul = 1, len = 0, i = 1, b;
      do { if (i >= this.buf.length) return; b = this.buf[i++]; len += (b & 127) * mul; mul *= 128; } while (b & 128);
      if (this.buf.length < i + len) return;
      var type = this.buf[0], body = this.buf.slice(i, i + len);
      this.buf = this.buf.slice(i + len);
      this.handle(type, body);
    }
  };
  MQ.prototype.handle = function (type, body) {
    var t = type >> 4;
    if (t === 2) { if (this.onConnack) this.onConnack(body[1]); return; }
    if (t === 3) {
      var tl = (body[0] << 8) | body[1], topic = TDEC.decode(body.subarray(2, 2 + tl)), p = 2 + tl;
      if ((type >> 1) & 3) p += 2;
      if (p >= body.length) return;   // 빈 메시지 = 지워진 방 정보
      var payload = body.slice(p);
      this.handlers.forEach(function (h) { try { h(topic, payload); } catch (e) { report(e); } });
    }
  };
  MQ.prototype.close = function () {
    this.want = false; var k = LIVE.indexOf(this); if (k >= 0) LIVE.splice(k, 1);
    clearInterval(this.ka); clearTimeout(this.ct);
    var ws = this.ws; this.ws = null; this.open = false;
    if (ws) {
      try { if (ws.readyState === 1) ws.send(new Uint8Array([0xE0, 0])); } catch (e) { /* ignore */ }
      ws.onclose = ws.onerror = ws.onmessage = null; try { ws.close(); } catch (e) { /* ignore */ }
    }
  };
  function wake() { if (document.visibilityState !== 'hidden') LIVE.slice().forEach(function (m) { m.check(); }); }
  document.addEventListener('visibilitychange', wake);
  root.addEventListener('pageshow', wake); root.addEventListener('online', wake); root.addEventListener('focus', wake);

  // ---------------------------------------------------------------- 방 코드 → 주제 이름 · 암호 키
  function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
  function unb64(s) { var b = atob(s), o = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join(''); }
  function Room(code) {
    var self = this;
    this.code = code;
    this.ready = Promise.all([
      crypto.subtle.digest('SHA-256', TENC.encode('baekbam/topic/' + code)),
      crypto.subtle.digest('SHA-256', TENC.encode('baekbam/key/' + code))
    ]).then(function (r) {
      self.base = 'baekbam/v1/' + hex(r[0]).slice(0, 20);
      return crypto.subtle.importKey('raw', r[1], { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    }).then(function (k) { self.key = k; return self; });
    this.encQ = Promise.resolve();
  }
  Room.prototype.seal = function (obj) {   // 순서가 바뀌지 않게 하나씩 암호화
    var self = this;
    var p = this.encQ.then(function () {
      var iv = crypto.getRandomValues(new Uint8Array(12));
      return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, self.key, TENC.encode(JSON.stringify(obj))).then(function (ct) {
        return TENC.encode(b64(u8cat(iv, new Uint8Array(ct))));
      });
    });
    this.encQ = p.catch(function () { /* keep the queue alive */ });
    return p;
  };
  Room.prototype.open = function (payload) {
    var self = this;
    var raw;
    try { raw = unb64(TDEC.decode(payload)); } catch (e) { return Promise.resolve(null); }
    if (raw.length < 13) return Promise.resolve(null);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, self.key, raw.slice(12)).then(function (pt) {
      try { return JSON.parse(TDEC.decode(pt)); } catch (e) { return null; }
    }, function () { return null; });
  };
  // 받은 순서대로 풀어서 넘겨준다
  // 화면 쪽에서 난 오류를 삼키지 않는다: 다음 메시지는 계속 처리하되, 오류는 콘솔과 시험에 드러나게 한다
  function report(e) { setTimeout(function () { throw e; }, 0); }
  function orderedOpener(room, cb) {
    var q = Promise.resolve();
    return function (topic, payload) {
      var p = room.open(payload);
      q = q.then(function () { return p; }).then(function (m) { if (m) { try { cb(topic, m); } catch (e) { report(e); } } }, function () { /* 못 푸는 메시지는 버린다 */ });
    };
  }
  function pub(mq, room, topic, obj, retain) { pubAll([mq], room, topic, obj, retain); }
  function pubAll(mqs, room, topic, obj, retain) { room.seal(obj).then(function (b) { mqs.forEach(function (m) { m.pubRaw(topic, b, retain); }); }); }

  // ---------------------------------------------------------------- 방장 쪽 소켓
  // 방장은 닿는 중계 서버 모두에 붙어 있는다. 한 곳이 멈추거나, 참가자 쪽 인터넷에서 한 곳이 막혀 있어도 방이 이어진다.
  // 참가자는 한 곳만 쓰므로, 그 사람이 최근에 쓴 서버로만 답을 보낸다.
  var DROP_MS = 20000, VIA_MS = 12000;
  var HOST_ID = rid(12), HOST_T0 = Date.now();   // 같은 방을 두 창에서 열었을 때 나중에 연 창이 이어받는다
  function HostSocket(code) {
    var self = this;
    this.readyState = 0; this.onopen = this.onmessage = this.onclose = this.onerror = null;
    this.room = new Room(code); this.conns = {}; this.mqs = []; this.lastTick = Date.now(); this.lastInfo = null; this.infoAt = 0;
    this.up = false; this.lastB = 0; this.claimAt = 0;
    this.room.ready.then(function () {
      if (self.readyState === 3) return;
      var r = self.room;
      BROKERS.forEach(function (u) {
        var m = new MQ(u);
        self.mqs.push(m);
        m.handlers.push(orderedOpener(r, function (t, msg) { if (t === r.base + '/h') self.onPeer(msg, m); }));
        m.sub(r.base + '/h');
        m.onstate = function () { self.changed(); };
        m.onup = function () { self.opened(m); };
        m.connect().then(function () { self.opened(m); }, function () { if (self.readyState !== 3) m.revive(); });
      });
      self.timer = setInterval(function () { self.tick(); }, 3000);
    });
  }
  HostSocket.prototype.live = function () { return this.mqs.filter(function (m) { return m.open; }); };
  HostSocket.prototype.opened = function (m) {
    if (this.readyState === 3) { m.close(); return; }
    this.grace();
    this.claim([m]);
    if (this.readyState === 0) { this.readyState = 1; this.up = true; if (this.onopen) this.onopen({}); }
    this.announce(true, [m]);
    this.changed();
  };
  HostSocket.prototype.changed = function () {   // 하나라도 붙어 있으면 연결된 것
    var up = this.live().length > 0;
    if (up === this.up || this.readyState !== 1) return;
    this.up = up;
    if (root.TNOnline.onstate) root.TNOnline.onstate(up ? 'up' : 'down');
  };
  HostSocket.prototype.claim = function (mqs) { this.claimAt = Date.now(); pubAll(mqs, this.room, this.room.base + '/h', { k: 'H', h: HOST_ID, ts: HOST_T0 }); };
  HostSocket.prototype.emit = function (s) { if (this.onmessage) this.onmessage({ data: s }); };
  HostSocket.prototype.onPeer = function (m, mq) {
    if (this.readyState !== 1 || !m) return;
    if (m.k === 'H') {   // 같은 방을 연 다른 창
      if (m.h === HOST_ID || typeof m.ts !== 'number') return;
      if (m.ts > HOST_T0 || (m.ts === HOST_T0 && String(m.h) > HOST_ID)) { this.close(false); if (root.TNOnline.onstate) root.TNOnline.onstate('taken'); }
      else if (Date.now() - this.claimAt > 1500) this.claim(this.live());
      return;
    }
    if (typeof m.c !== 'string' || !m.c || m.c.length > 40 || /[|]/.test(m.c)) return;
    var c = m.c, now = Date.now(), known = this.conns[c];
    if (m.k === 'X') { if (known) { delete this.conns[c]; this.emit('L' + c + '|'); } return; }
    if (!known) known = this.conns[c] = { seen: now, via: [], hb: now };
    var fresh = !known.told; known.told = true;
    known.seen = now;
    known.via = known.via.filter(function (v) { return v.m !== mq && now - v.t < VIA_MS; }); known.via.unshift({ m: mq, t: now });
    if (fresh) { known.j = now; this.emit('J' + c + '|'); if (m.k === 'J' || m.k === 'P') return; }
    if (m.k === 'J') { if (now - (known.j || 0) > 700) { known.j = now; this.emit('J' + c + '|'); } }   // 중계 서버 여러 곳으로 한꺼번에 온 같은 인사는 한 번만
    else if (m.k === 'M' && typeof m.d === 'string') this.emit('M' + c + '|' + m.d);
    else if (m.k === 'P' && now - this.lastB > 6000 && now - known.hb > 3500) {
      // 방장 화면이 다른 창에 가려지면 브라우저가 타이머를 늦춘다. 그동안에도 참가자가 끊겼다고 여기지 않게 바로 답한다.
      known.hb = now;
      this.send('T' + c + '|{"t":"hb","now":' + now + '}');
    }
  };
  HostSocket.prototype.grace = function () { var now = Date.now(); for (var c in this.conns) this.conns[c].seen = now; };
  HostSocket.prototype.tick = function () {
    var now = Date.now(), gap = now - this.lastTick; this.lastTick = now;
    if (gap > 8000) { this.grace(); this.mqs.forEach(function (m) { m.check(); }); }   // 방장 화면이 멈췄다가 돌아옴: 참가자를 내보내지 않음
    else for (var c in this.conns) if (now - this.conns[c].seen > DROP_MS) { delete this.conns[c]; this.emit('L' + c + '|'); }
    if (now - this.infoAt > 60000) this.announce(true);
  };
  HostSocket.prototype.announce = function (force, only) {
    var to = only || this.live();
    if (!to.length || (!force && !this.lastInfo)) return;
    if (!only) this.infoAt = Date.now();
    pubAll(to, this.room, this.room.base + '/info', { k: 'I', d: this.lastInfo || '{}', ts: Date.now() }, true);
  };
  HostSocket.prototype.send = function (s) {
    if (this.readyState !== 1) return;
    var bar = s.indexOf('|'); if (bar < 0) return;
    var kind = s.charAt(0), id = s.slice(1, bar), rest = s.slice(bar + 1), r = this.room, live = this.live(), to = live, k = this.conns[id];
    if ((kind === 'T' || kind === 'K') && k) {
      var now = Date.now(), v = k.via.filter(function (x, i) { return x.m.open && (i === 0 || now - x.t < VIA_MS); }).map(function (x) { return x.m; });
      if (v.length) to = v;
    }
    if (kind === 'T') pubAll(to, r, r.base + '/c/' + id, { k: 'M', d: rest });
    else if (kind === 'B') { this.lastB = Date.now(); pubAll(live, r, r.base + '/b', { k: 'M', d: rest }); }
    else if (kind === 'K') { pubAll(to, r, r.base + '/c/' + id, { k: 'K' }); delete this.conns[id]; }
    else if (kind === 'I') { var changed = rest !== this.lastInfo; this.lastInfo = rest; if (changed) this.announce(true); }
  };
  HostSocket.prototype.close = function (closing) {
    var self = this;
    if (this.readyState === 3) return;
    this.readyState = 3; clearInterval(this.timer);
    var mqs = this.mqs, topic = this.room.base + '/info';
    if (closing) mqs.forEach(function (m) { m.unretain(topic); });
    setTimeout(function () { mqs.forEach(function (m) { m.close(); }); }, 400);
    setTimeout(function () { if (self.onclose) self.onclose({ code: 1000 }); }, 0);
  };

  // ---------------------------------------------------------------- 참가자 쪽 소켓
  var ROOM_FRESH = 5 * 60000;
  var CLIENT_ID = 'u' + rid(12);   // 페이지마다 하나: 다시 연결해도 같은 이름으로 들어간다
  function ClientSocket(code, opts) {
    var self = this;
    opts = opts || {};
    this.readyState = 0; this.onopen = this.onmessage = this.onclose = this.onerror = null;
    this.room = new Room(code); this.cid = CLIENT_ID; this.mq = null; this.info = null; this.dead = false;
    this.room.ready.then(function () { self.find(opts.wait || 90000); });
  }
  ClientSocket.prototype.find = function (wait) {
    var self = this, r = this.room, me = r.base + '/c/' + this.cid, conns = [], t0 = Date.now(), failed = 0, done = false;
    function join(m) { pub(m, r, r.base + '/h', { c: self.cid, k: 'J' }); }
    function finish(win, first) {
      if (done) return; done = true; clearInterval(tk);
      conns.forEach(function (m) { if (m !== win) m.close(); });
      if (self.dead) { if (win) win.close(); return; }
      if (!win) {
        self.readyState = 3;
        if (root.TNOnline.onfind) root.TNOnline.onfind(failed === conns.length ? 'net' : (self.info && Date.now() - self.info.ts < ROOM_FRESH ? 'away' : 'none'));
        if (self.onclose) self.onclose({ code: 1006 });
        return;
      }
      self.attach(win);
      self.readyState = 1;
      if (self.onopen) self.onopen({});
      if (first) self.deliver(first);
    }
    BROKERS.forEach(function (u) {
      var m = new MQ(u); conns.push(m);
      m.handlers.push(orderedOpener(r, function (t, msg) {
        if (done) return;
        if (t === r.base + '/info') { if (msg.k === 'I' && (!self.info || msg.ts > self.info.ts)) self.info = msg; }
        else if (t === me) finish(m, msg);
      }));
      m.sub(r.base + '/info'); m.sub(me);
      m.connect().then(function () { if (done) return m.close(); join(m); }, function () { failed++; });
    });
    var tk = setInterval(function () {
      if (self.dead) return finish(null);
      var el = Date.now() - t0, fresh = self.info && Date.now() - self.info.ts < ROOM_FRESH;
      conns.forEach(function (m) { if (m.open) join(m); });
      if (failed === conns.length) return finish(null);
      if (fresh && el > 4500 && root.TNOnline.onfind) root.TNOnline.onfind('waiting', Math.round((wait - el) / 1000));
      if ((!fresh && el > 10000) || el > wait) finish(null);
    }, 1500);
  };
  ClientSocket.prototype.attach = function (mq) {
    var self = this, r = this.room, me = r.base + '/c/' + this.cid;
    this.mq = mq;
    mq.handlers = [orderedOpener(r, function (t, m) { if (t === me || t === r.base + '/b') self.deliver(m); })];
    mq.sub(me); mq.sub(r.base + '/b');
    mq.onup = function () { clearTimeout(self.downT); pub(mq, r, r.base + '/h', { c: self.cid, k: 'J' }); };
    mq.onstate = function (st) {   // 5초 안에 다시 붙지 못하면 다른 중계 서버에서 방을 다시 찾는다
      clearTimeout(self.downT);
      if (st === 'down') self.downT = setTimeout(function () { if (self.readyState === 1 && !mq.open) self.fail(); }, 5000);
    };
    this.ping = setInterval(function () { if (self.readyState === 1) pub(mq, r, r.base + '/h', { c: self.cid, k: 'P' }); }, 4000);
  };
  ClientSocket.prototype.deliver = function (m) {
    if (this.readyState !== 1) return;
    if (m.k === 'K') { this.close(); return; }
    if (m.k === 'M' && typeof m.d === 'string' && this.onmessage) this.onmessage({ data: m.d });
  };
  ClientSocket.prototype.send = function (s) {
    if (this.readyState !== 1) return;
    pub(this.mq, this.room, this.room.base + '/h', { c: this.cid, k: 'M', d: String(s) });
  };
  ClientSocket.prototype.fail = function () {
    if (this.dead) return;
    this.dead = true; this.readyState = 3; clearInterval(this.ping); clearTimeout(this.downT);
    if (this.mq) this.mq.close();
    if (this.onclose) this.onclose({ code: 1006 });
  };
  ClientSocket.prototype.close = function () {
    var self = this;
    if (this.readyState === 3 && this.dead) return;
    var was = this.readyState;
    this.dead = true; this.readyState = 3; clearInterval(this.ping); clearTimeout(this.downT);
    if (this.mq) {
      var mq = this.mq, r = this.room;
      if (was === 1) pub(mq, r, r.base + '/h', { c: this.cid, k: 'X' });
      setTimeout(function () { mq.close(); }, 500);
    }
    setTimeout(function () { if (self.onclose) self.onclose({ code: 1000 }); }, 0);
  };

  // ---------------------------------------------------------------- 친구: 친구 코드마다 받은편지함
  // 친구 코드로 주제 이름과 키를 만든다('friend/' 접두어라 방 코드와 겹치지 않음).
  // 사람마다 붙는 중계 서버가 다를 수 있어서, 받을 때도 보낼 때도 모든 중계 서버를 쓴다.
  function friendRoom(code) { return new Room('friend/' + code); }
  function Inbox(code, cb) {
    var self = this;
    this.mqs = []; this.stopped = false; this.seen = {};
    var room = friendRoom(code);
    room.ready.then(function () {
      if (self.stopped) return;
      var topic = room.base + '/f';
      BROKERS.forEach(function (u) {
        var m = new MQ(u);
        self.mqs.push(m);
        m.handlers.push(orderedOpener(room, function (t, msg) {
          if (t !== topic || !msg || !msg.id || self.seen[msg.id]) return;
          self.seen[msg.id] = 1;
          try { cb(msg); } catch (e) { report(e); }
        }));
        m.sub(topic);
        m.connect().catch(function () { if (!self.stopped) m.revive(); });
      });
    });
  }
  Inbox.prototype.stop = function () { this.stopped = true; this.mqs.forEach(function (m) { m.close(); }); this.mqs = []; };
  // 남겨 두기(retain)로 보내면 친구가 몇 분 뒤에 앱을 열어도 받는다. 닿은 중계 서버 수를 돌려준다.
  function sendFriend(code, msg, retain) {
    // 먼저 받은 중계 서버 하나가 확인되면 바로 "보냄"으로 끝낸다. 나머지 서버에도 계속 보내 둔다.
    var room = friendRoom(code);
    return room.ready.then(function () {
      var topic = room.base + '/f';
      return new Promise(function (resolve) {
        var left = BROKERS.length, sent = false;
        function settle(ok) { left--; if (ok && !sent) { sent = true; resolve(1); } else if (!left && !sent) resolve(0); }
        BROKERS.forEach(function (u) {
          var m = new MQ(u);
          m.connect(6000).then(function () {
            return room.seal(msg).then(function (b) { m.pubRaw(topic, b, !!retain); settle(true); setTimeout(function () { m.close(); }, 600); });
          }).catch(function () { m.close(); settle(false); });
        });
      });
    }).catch(function () { return 0; });
  }

  // ---------------------------------------------------------------- 밖으로 내보내는 것
  root.TNOnline = {
    version: '2.0',
    brokers: BROKERS,
    _live: LIVE,   // 시험용
    newCode: function () { var a = new Uint32Array(6), s = ''; crypto.getRandomValues(a); for (var i = 0; i < 6; i++) s += CODE_ABC[a[i] % CODE_ABC.length]; return s; },
    cleanCode: function (s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); },
    isCode: function (s) { return /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/.test(s); },
    newFriendCode: function () { var a = new Uint32Array(8), s = ''; crypto.getRandomValues(a); for (var i = 0; i < 8; i++) s += CODE_ABC[a[i] % CODE_ABC.length]; return s; },
    isFriendCode: function (s) { return /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/.test(s); },
    inbox: function (code, cb) { return new Inbox(code, cb); },
    sendFriend: sendFriend,
    hostSocket: function (code) { return new HostSocket(code); },
    clientSocket: function (code, opts) { return new ClientSocket(code, opts); },
    onstate: null,   // 방장 연결 상태 알림('down'/'up'/'taken' = 다른 창이 이 방을 이어받음)
    onfind: null     // 참가자 방 찾기 결과('net'/'away'/'none'/'waiting')
  };
})(window);
