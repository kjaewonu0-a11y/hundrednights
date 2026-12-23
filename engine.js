/* 백 개의 밤 — game engine (runs only on the host page; pure logic, no DOM). */
(function (root, factory) {
  var E = factory();
  if (typeof module === 'object' && module.exports) module.exports = E;
  else root.TNEngine = E;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PHASES = ['lobby', 'prologue', 'select', 'brief', 'intro', 'inv1', 'disc1', 'event', 'inv2', 'disc2',
    'vote', 'runoff', 'result', 'end'];
  var PHASE_NAME = {
    lobby: '대기실', select: '캐릭터 선택', prologue: '사건의 시작', brief: '캐릭터 숙지', intro: '자기소개',
    inv1: '1차 조사', disc1: '1차 토론', event: '새로운 사실', inv2: '2차 조사', disc2: '최종 토론',
    vote: '최종 투표', runoff: '결선 투표', result: '투표 결과', end: '진상'
  };
  var DEFAULT_MIN = { prologue: 3, brief: 8, intro: 5, inv1: 6, disc1: 10, event: 2, inv2: 6, disc2: 10, vote: 3, runoff: 3 };
  var NEXT = { lobby: 'prologue', prologue: 'select', select: 'brief', brief: 'intro', intro: 'inv1', inv1: 'disc1',
    disc1: 'event', event: 'inv2', inv2: 'disc2', disc2: 'vote', result: 'end' };
  var READY_PHASES = { lobby: 1, select: 1, prologue: 1, brief: 1, intro: 1, inv1: 1, disc1: 1, event: 1, inv2: 1, disc2: 1, result: 1 };
  var CLUE_PHASES = { intro: 1, inv1: 1, disc1: 1, event: 1, inv2: 1, disc2: 1 };
  var MAX_LOG = 400;
  var MAX_CHAT = 300, CHAT_LEN = 300, CHAT_VIEW = 80, CHAT_GAP = 400;
  var TURN_IDLE = 60000; // after this long on one turn, others may pass that turn on
  var INV_PHASES = { inv1: 1, inv2: 1 };

  function phaseIndex(ph) { return PHASES.indexOf(ph); }

  function randId(n, rand) {
    var abc = 'abcdefghijkmnpqrstuvwxyz23456789', s = '';
    for (var i = 0; i < n; i++) s += abc[Math.floor(rand() * abc.length)];
    return s;
  }

  function cleanName(n) {
    if (typeof n !== 'string') return '';
    return n.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 10);
  }

  /** Korean particle helper: josa('지안', '이/가') -> '지안이' */
  function josa(word, pair) {
    var parts = pair.split('/'), withB = parts[0], without = parts[1];
    var w = String(word || '');
    var ch = w.charCodeAt(w.length - 1);
    var has = null, rieul = false;
    if (ch >= 0xAC00 && ch <= 0xD7A3) {
      var jong = (ch - 0xAC00) % 28;
      has = jong !== 0;
      rieul = jong === 8;
    } else if (/[0-9]$/.test(w)) {
      has = '0136781'.indexOf(w[w.length - 1]) >= 0;
      rieul = '178'.indexOf(w[w.length - 1]) >= 0;
    }
    if (has === null) return w + withB + '(' + without + ')';
    if (withB === '으로') return w + (has && !rieul ? '으로' : '로');
    return w + (has ? withB : without);
  }

  function Engine(scenarios, opts) {
    opts = opts || {};
    this.all = scenarios;
    this.now = opts.now || function () { return Date.now(); };
    this.rand = opts.rand || Math.random;
    this.s = null;
    this.outbox = [];
  }

  Engine.prototype = {
    get sc() { return this.all[this.s.sid]; },

    newGame: function (sid, hostName, hostToken) {
      if (!this.all[sid]) throw new Error('unknown scenario ' + sid);
      this.s = {
        v: 1, gid: randId(8, this.rand), sid: sid, phase: 'lobby', seq: 0, t0: this.now(),
        players: [{ pid: 'p0', token: hostToken, name: cleanName(hostName) || '방장', cid: null, ready: false, host: true, on: true }],
        nextPid: 1, clues: {}, picks: {}, log: [], votes: {}, rvotes: {}, runoff: null, result: null, skip: false
      };
      return this.s;
    },

    load: function (state) {
      if (!state || !state.sid || !this.all[state.sid] || !Array.isArray(state.players)) return false;
      this.s = state;
      // 순서 카드가 없던 예전 판에서 조사 중에 저장된 게임: 카드 뽑기부터 다시 시작한다
      if (INV_PHASES[state.phase] && !state.draw) this.startDraw(this.round());
      return true;
    },

    player: function (pid) {
      for (var i = 0; i < this.s.players.length; i++) if (this.s.players[i].pid === pid) return this.s.players[i];
      return null;
    },
    byToken: function (token) {
      if (!token) return null;
      for (var i = 0; i < this.s.players.length; i++) if (this.s.players[i].token === token) return this.s.players[i];
      return null;
    },
    char: function (cid) {
      var cs = this.sc.chars;
      for (var i = 0; i < cs.length; i++) if (cs[i].id === cid) return cs[i];
      return null;
    },
    loc: function (lid) {
      var ls = this.sc.locs;
      for (var i = 0; i < ls.length; i++) if (ls[i].id === lid) return ls[i];
      return null;
    },
    offline: function () {
      return this.s.players.filter(function (p) { return !p.on && !p.host; });
    },
    durationMin: function (ph) {
      var d = this.sc.dur && this.sc.dur[ph];
      return d != null ? d : (DEFAULT_MIN[ph] || 0);
    },

    log: function (e) {
      e.t = this.now();
      this.s.log.push(e);
      if (this.s.log.length > MAX_LOG) this.s.log.splice(0, this.s.log.length - MAX_LOG);
    },
    send: function (pid, msg) { this.outbox.push([pid, msg]); },
    takeOutbox: function () { var o = this.outbox; this.outbox = []; return o; },

    // ------------------------------------------------------------ players
    join: function (name, token) {
      var s = this.s;
      if (s.phase !== 'lobby') return { err: '이미 게임이 시작됐어요.' };
      var n = cleanName(name);
      if (!n) return { err: '이름을 입력해 주세요.' };
      if (s.players.length >= this.sc.players) return { err: '방이 가득 찼어요.' };
      if (s.players.some(function (p) { return p.name === n; })) return { err: '같은 이름이 이미 있어요. 다른 이름을 써 주세요.' };
      var p = { pid: 'p' + (s.nextPid++), token: token, name: n, cid: null, ready: false, host: false, on: true };
      s.players.push(p);
      this.log({ k: 'join', p: p.pid });
      return { ok: true, pid: p.pid };
    },
    attach: function (pid) { var p = this.player(pid); if (p) p.on = true; },
    detach: function (pid) {
      var p = this.player(pid);
      if (p && !p.host) p.on = false;
      if (this.s && INV_PHASES[this.s.phase]) this.refreshTurn();
    },
    takeover: function (pid, token) {
      var p = this.player(pid);
      if (!p || p.host || p.on) return { err: '그 자리는 이어받을 수 없어요.' };
      p.token = token;
      p.on = true;
      return { ok: true, pid: pid };
    },

    // ------------------------------------------------------------ actions
    act: function (pid, m) {
      var p = this.player(pid);
      if (!p || !m || typeof m.t !== 'string') return { err: '잘못된 요청이에요.' };
      switch (m.t) {
        case 'ready': return this.setReady(p, !!m.on);
        case 'skip': return this.setSkip(p);
        case 'name': return this.rename(p, m.name);
        case 'scenario': return this.setScenario(p, m.sid);
        case 'kick': return this.kick(p, m.pid);
        case 'pick': return this.pick(p, m.c);
        case 'randpick': return this.randomPick(p);
        case 'inv': return this.investigate(p, m.l);
        case 'draw': return this.drawCard(p, m.i);
        case 'stopinv': return this.stopInv(p);
        case 'tskip': return this.turnSkip(p);
        case 'pub': return this.publish(p, m.c);
        case 'show': return this.show(p, m.c, m.to);
        case 'give': return this.give(p, m.c, m.to);
        case 'vote': return this.vote(p, m);
        case 'chat': return this.chat(p, m.x, m.to);
        case 'fcode': return this.setFriendCode(p, m.code);
        case 'played': return this.setPlayed(p, m.l);
        default: return { err: '알 수 없는 요청이에요.' };
      }
    },

    // Room chat: everyone, or a whisper to one player. Kept with the game state so it survives a host resume.
    chat: function (p, x, to) {
      var s = this.s;
      if (!s.chat) { s.chat = []; s.chatN = 0; }
      var text = String(x == null ? '' : x).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
      if (!text) return { err: '보낼 내용을 입력해 주세요.' };
      if (text.length > CHAT_LEN) text = text.slice(0, CHAT_LEN);
      var target = null;
      if (to) {
        target = this.player(to);
        if (!target || target === p) return { err: '귓속말 상대를 다시 골라 주세요.' };
      }
      var now = this.now();
      if (p.lastChat && now - p.lastChat < CHAT_GAP) return { err: '조금 천천히 보내 주세요.' };
      p.lastChat = now;
      s.chatN = (s.chatN || 0) + 1;
      s.chat.push({ i: s.chatN, t: now, f: p.pid, to: target ? target.pid : null, x: text });
      if (s.chat.length > MAX_CHAT) s.chat.splice(0, s.chat.length - MAX_CHAT);
      return { ok: true };
    },
    // Friend code shared with the room so players can add each other as friends.
    setFriendCode: function (p, code) {
      code = String(code || '').toUpperCase();
      if (!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/.test(code)) return { err: '친구 코드가 올바르지 않아요.' };
      p.fc = code;
      return { ok: true };
    },
    // Which cases this player already knows (from their own device), so the room can avoid repeating one.
    setPlayed: function (p, list) {
      var all = this.all;
      p.pl = (Array.isArray(list) ? list : []).filter(function (x) { return typeof x === 'string' && all.hasOwnProperty(x); }).slice(0, 300);
      return { ok: true };
    },
    knows: function (p, sid) { return !!(p.pl && p.pl.indexOf(sid) >= 0); },
    chatFor: function (pid) {
      var list = (this.s.chat || []).filter(function (c) { return !c.to || c.to === pid || c.f === pid; });
      return list.slice(-CHAT_VIEW);
    },

    rename: function (p, name) {
      if (this.s.phase !== 'lobby') return { err: '이름은 대기실에서만 바꿀 수 있어요.' };
      var n = cleanName(name);
      if (!n) return { err: '이름을 입력해 주세요.' };
      if (this.s.players.some(function (q) { return q !== p && q.name === n; })) return { err: '같은 이름이 이미 있어요.' };
      p.name = n;
      return { ok: true };
    },

    setScenario: function (p, sid) {
      var s = this.s;
      if (!p.host) return { err: '방장만 사건을 바꿀 수 있어요.' };
      if (s.phase !== 'lobby') return { err: '게임이 시작된 뒤에는 바꿀 수 없어요.' };
      if (!this.all[sid]) return { err: '없는 사건이에요.' };
      if (s.players.length > this.all[sid].players) return { err: '참가자가 너무 많아요. 먼저 인원을 줄여 주세요.' };
      s.sid = sid;
      s.players.forEach(function (q) { q.ready = false; });
      return { ok: true };
    },

    kick: function (p, target) {
      var s = this.s;
      if (!p.host) return { err: '방장만 내보낼 수 있어요.' };
      if (s.phase !== 'lobby') return { err: '게임이 시작된 뒤에는 내보낼 수 없어요.' };
      var t = this.player(target);
      if (!t || t.host) return { err: '내보낼 수 없는 사람이에요.' };
      s.players = s.players.filter(function (q) { return q !== t; });
      this.log({ k: 'kick', name: t.name });
      return { ok: true, kicked: t.pid };
    },

    setReady: function (p, on) {
      var s = this.s;
      if (!READY_PHASES[s.phase]) return { err: '지금은 준비 단계가 아니에요.' };
      if (on && s.phase === 'select' && !p.cid) return { err: '먼저 캐릭터를 골라 주세요.' };
      if (on && INV_PHASES[s.phase] && !this.turnsDone()) return { err: '모든 조사 차례가 끝나면 준비할 수 있어요.' };
      p.ready = on;
      this.checkAdvance();
      return { ok: true };
    },

    setSkip: function (p) {
      var s = this.s;
      if (!p.on) return { err: '연결된 사람만 할 수 있어요.' };
      if (!this.offline().length) return { err: '연결이 끊긴 사람이 없어요.' };
      if (s.phase === 'lobby' || s.phase === 'prologue' || s.phase === 'select') return { err: '캐릭터를 정하기 전에는 모두 연결되어 있어야 해요.' };
      s.skip = true;
      if (INV_PHASES[s.phase]) this.refreshTurn();
      if (s.phase === 'vote' || s.phase === 'runoff') this.checkVotes();
      else this.checkAdvance();
      return { ok: true };
    },

    counted: function () {
      var s = this.s;
      return s.players.filter(function (p) { return !(s.skip && !p.on); });
    },

    canAdvance: function () {
      var s = this.s, sc = this.sc;
      if (s.phase === 'lobby') {
        return s.players.length === sc.players && s.players.every(function (p) { return p.on; });
      }
      if (s.phase === 'select') return s.players.every(function (p) { return !!p.cid; });
      if (INV_PHASES[s.phase]) return this.turnsDone();
      return !!NEXT[s.phase];
    },

    checkAdvance: function () {
      if (!this.canAdvance()) return;
      var everyone = this.counted();
      if (everyone.length && everyone.every(function (p) { return p.ready; })) this.setPhase(NEXT[this.s.phase]);
    },

    setPhase: function (ph) {
      var s = this.s, sc = this.sc, self = this;
      s.phase = ph;
      s.seq++;
      s.t0 = this.now();
      s.skip = false;
      s.players.forEach(function (p) { p.ready = false; });
      this.log({ k: 'ph', ph: ph });
      if (ph === 'brief') {
        s.players.forEach(function (p) {
          var c = self.char(p.cid);
          (c.start || []).forEach(function (cid) { self.grant(p.pid, cid, 0); });
        });
      } else if (ph === 'inv1') {
        s.players.forEach(function (p) { s.picks[p.pid] = sc.picks[0]; });
        this.startDraw(1);
      } else if (ph === 'inv2') {
        s.players.forEach(function (p) { s.picks[p.pid] = (s.picks[p.pid] || 0) + sc.picks[1]; });
        this.startDraw(2);
      } else if (ph === 'event') {
        var give = (sc.event && sc.event.give) || {};
        s.players.forEach(function (p) {
          [].concat(give[p.cid] || []).forEach(function (cid) {
            self.grant(p.pid, cid, 2);
            self.send(p.pid, { t: 'got', c: cid, from: null });
          });
        });
      }
      if (!INV_PHASES[ph]) { s.draw = null; s.turn = null; }
      if (ph === 'vote') {
        s.votes = {};
        s.rvotes = {};
        s.runoff = null;
      }
    },

    grant: function (pid, cid, round) {
      if (!this.sc.clues[cid] || this.s.clues[cid]) return;
      this.s.clues[cid] = { o: pid, pub: false, pb: null, seen: [pid], f: pid, r: round };
    },

    // ------------------------------------------------------------ select
    pick: function (p, cid) {
      var s = this.s;
      if (s.phase !== 'select') return { err: '지금은 캐릭터를 고를 수 없어요.' };
      if (cid == null) { p.cid = null; p.ready = false; return { ok: true }; }
      if (!this.char(cid)) return { err: '없는 캐릭터예요.' };
      if (s.players.some(function (q) { return q !== p && q.cid === cid; })) return { err: '이미 다른 사람이 고른 캐릭터예요.' };
      p.cid = cid;
      p.ready = false;
      return { ok: true };
    },

    randomPick: function (p) {
      var s = this.s;
      if (s.phase !== 'select') return { err: '지금은 캐릭터를 고를 수 없어요.' };
      var taken = s.players.filter(function (q) { return q !== p && q.cid; }).map(function (q) { return q.cid; });
      var free = this.sc.chars.filter(function (c) { return taken.indexOf(c.id) < 0 && c.id !== p.cid; });
      if (!free.length) free = this.sc.chars.filter(function (c) { return taken.indexOf(c.id) < 0; });
      if (!free.length) return { err: '남은 캐릭터가 없어요.' };
      p.cid = free[Math.floor(this.rand() * free.length)].id;
      p.ready = false;
      return { ok: true };
    },

    // ------------------------------------------------------------ clues
    round: function () {
      var i = phaseIndex(this.s.phase);
      return i >= phaseIndex('event') ? 2 : 1;
    },

    investigate: function (p, lid) {
      var s = this.s, sc = this.sc;
      if (s.phase !== 'inv1' && s.phase !== 'inv2') return { err: '지금은 조사 시간이 아니에요.' };
      if ((s.picks[p.pid] || 0) <= 0) return { err: '조사 기회를 모두 썼어요.' };
      if (!s.turn) return { err: '먼저 카드를 뽑아 조사 순서를 정해요.' };
      if (this.turnPid() !== p.pid) return { err: '지금은 내 차례가 아니에요.' };
      var l = this.loc(lid);
      if (!l) return { err: '없는 장소예요.' };
      if (l.owner && l.owner === p.cid) return { err: '자기 소지품·방은 직접 조사할 수 없어요.' };
      var round = this.round(), cid = null;
      for (var i = 0; i < l.clues.length; i++) {
        var c = l.clues[i];
        if (!s.clues[c] && (sc.clues[c].round || 1) <= round) { cid = c; break; }
      }
      if (!cid) return { err: '이곳에서는 더 찾을 단서가 없어요.' };
      this.grant(p.pid, cid, round);
      s.picks[p.pid]--;
      this.log({ k: 'inv', p: p.pid, l: lid });
      this.send(p.pid, { t: 'found', c: cid });
      this.nextTurn();
      return { ok: true, c: cid };
    },

    // ------------------------------------------------------------ investigation turns
    // Each investigation round starts with a card draw: everyone takes one face-down card,
    // and the numbers (1 = first) fix the order. Then players investigate one place per turn,
    // going round in that order until nobody has a pick left (or everyone has stopped).
    startDraw: function (round) {
      var s = this.s, n = s.players.length, deck = [], i;
      for (i = 1; i <= n; i++) deck.push(i);
      for (i = deck.length - 1; i > 0; i--) { var j = Math.floor(this.rand() * (i + 1)), x = deck[i]; deck[i] = deck[j]; deck[j] = x; }
      s.draw = { r: round, deck: deck, took: {} };
      s.turn = null;
      this.refreshTurn();
    },

    drawCard: function (p, slot) {
      var s = this.s, d = s.draw;
      if (!INV_PHASES[s.phase] || !d) return { err: '지금은 카드를 뽑을 때가 아니에요.' };
      if (s.turn) return { err: '조사 순서가 이미 정해졌어요.' };
      if (d.took[p.pid] != null) return { err: '이미 카드를 뽑았어요.' };
      slot = Number(slot);
      if (slot % 1 !== 0 || slot < 0 || slot >= d.deck.length) return { err: '카드를 다시 골라 주세요.' };
      for (var k in d.took) if (d.took[k] === slot) return { err: '다른 사람이 먼저 뽑은 카드예요.' };
      d.took[p.pid] = slot;
      this.log({ k: 'draw', p: p.pid, v: d.deck[slot] });
      this.refreshTurn();
      return { ok: true, v: d.deck[slot] };
    },

    // Fills in cards for players we no longer wait for, starts the turns once everyone drew,
    // and moves past a turn that belongs to someone we no longer wait for.
    refreshTurn: function () {
      var s = this.s, d = s.draw, self = this;
      if (!INV_PHASES[s.phase] || !d) return;
      if (!s.turn) {
        var waiting = s.players.filter(function (p) { return d.took[p.pid] == null; });
        if (waiting.some(function (p) { return !self.gone(p); })) return;
        waiting.forEach(function (p) {
          for (var i = 0; i < d.deck.length; i++) {
            var used = false;
            for (var k in d.took) if (d.took[k] === i) used = true;
            if (!used) { d.took[p.pid] = i; break; }
          }
        });
        var order = s.players.slice().sort(function (a, b) { return d.deck[d.took[a.pid]] - d.deck[d.took[b.pid]]; })
          .map(function (p) { return p.pid; });
        s.turn = { order: order, i: -1, stop: {}, done: false, t0: this.now() };
        this.log({ k: 'order', r: d.r, order: order });
        this.nextTurn();
        return;
      }
      var cur = this.turnPid();
      if (cur && !this.canTakeTurn(this.player(cur))) this.nextTurn();
    },

    gone: function (p) { return this.s.skip && !p.on; },

    hasTarget: function (p) {
      var s = this.s, sc = this.sc, round = this.round();
      return sc.locs.some(function (l) {
        if (l.owner && l.owner === p.cid) return false;
        return l.clues.some(function (c) { return !s.clues[c] && (sc.clues[c].round || 1) <= round; });
      });
    },

    canTakeTurn: function (p) {
      var t = this.s.turn;
      return !!p && !t.stop[p.pid] && (this.s.picks[p.pid] || 0) > 0 && !this.gone(p) && this.hasTarget(p);
    },

    turnPid: function () {
      var t = this.s.turn;
      return t && !t.done && t.i >= 0 ? t.order[t.i] : null;
    },

    turnsDone: function () { return !!(this.s.turn && this.s.turn.done); },

    nextTurn: function () {
      var s = this.s, t = s.turn;
      if (!t || t.done) return;
      for (var step = 1; step <= t.order.length; step++) {
        var i = (t.i + step) % t.order.length;
        if (this.canTakeTurn(this.player(t.order[i]))) {
          t.i = i;
          t.t0 = this.now();
          this.send(t.order[i], { t: 'myturn' });
          return;
        }
      }
      t.i = -1;
      t.done = true;
      this.log({ k: 'tdone', r: s.draw ? s.draw.r : this.round() });
      this.checkAdvance();
    },

    stopInv: function (p) {
      var s = this.s, t = s.turn;
      if (!INV_PHASES[s.phase]) return { err: '지금은 조사 시간이 아니에요.' };
      if (!t) return { err: '먼저 카드를 뽑아 조사 순서를 정해요.' };
      if (t.done || t.stop[p.pid]) return { ok: true };
      t.stop[p.pid] = 1;
      this.log({ k: 'stop', p: p.pid, left: s.picks[p.pid] || 0 });
      if (this.turnPid() === p.pid) this.nextTurn();
      return { ok: true };
    },

    turnSkip: function (p) {
      var s = this.s, t = s.turn, cur = this.turnPid();
      if (!INV_PHASES[s.phase] || !cur) return { err: '넘길 차례가 없어요.' };
      if (cur === p.pid) return { err: '내 차례는 "조사 마치기"로 끝낼 수 있어요.' };
      if (this.now() - t.t0 < TURN_IDLE) return { err: '조금 더 기다려 주세요.' };
      this.log({ k: 'tskip', p: cur, by: p.pid });
      this.nextTurn();
      return { ok: true };
    },

    ownedClue: function (p, cid) {
      var st = this.s.clues[cid];
      if (!CLUE_PHASES[this.s.phase]) return { err: '지금은 단서를 다룰 수 없어요.' };
      if (!st || st.o !== p.pid) return { err: '내가 가진 단서가 아니에요.' };
      return { st: st };
    },

    publish: function (p, cid) {
      var r = this.ownedClue(p, cid);
      if (r.err) return r;
      if (r.st.pub) return { err: '이미 공개된 단서예요.' };
      r.st.pub = true;
      r.st.pb = p.pid;
      this.log({ k: 'pub', p: p.pid, c: cid });
      var self = this;
      this.s.players.forEach(function (q) { if (q !== p) self.send(q.pid, { t: 'pubbed', c: cid, by: p.pid }); });
      return { ok: true };
    },

    show: function (p, cid, to) {
      var r = this.ownedClue(p, cid);
      if (r.err) return r;
      var t = this.player(to);
      if (!t || t === p) return { err: '보여줄 사람을 골라 주세요.' };
      if (r.st.pub) return { err: '이미 모두에게 공개된 단서예요.' };
      if (r.st.seen.indexOf(t.pid) < 0) r.st.seen.push(t.pid);
      this.log({ k: 'show', p: p.pid, to: t.pid });
      this.send(t.pid, { t: 'shown', c: cid, from: p.pid });
      return { ok: true };
    },

    give: function (p, cid, to) {
      var r = this.ownedClue(p, cid);
      if (r.err) return r;
      var t = this.player(to);
      if (!t || t === p) return { err: '건네줄 사람을 골라 주세요.' };
      r.st.o = t.pid;
      if (r.st.seen.indexOf(t.pid) < 0) r.st.seen.push(t.pid);
      this.log({ k: 'give', p: p.pid, to: t.pid });
      this.send(t.pid, { t: 'got', c: cid, from: p.pid });
      return { ok: true };
    },

    // ------------------------------------------------------------ voting
    vote: function (p, m) {
      var s = this.s, sc = this.sc;
      if (s.phase === 'vote') {
        if (!this.char(m.c) || m.c === p.cid) return { err: '범인으로 지목할 다른 사람을 골라 주세요.' };
        var a = {};
        var qs = sc.questions || [];
        for (var i = 0; i < qs.length; i++) {
          var v = m.a && m.a[qs[i].id];
          if (typeof v !== 'number' || v % 1 !== 0 || v < 0 || v >= qs[i].options.length) return { err: '모든 질문에 답해 주세요.' };
          a[qs[i].id] = v;
        }
        s.votes[p.pid] = { c: m.c, a: a };
      } else if (s.phase === 'runoff') {
        if (!s.runoff || s.runoff.indexOf(m.c) < 0 || m.c === p.cid) return { err: '결선 후보 중 다른 사람을 골라 주세요.' };
        s.rvotes[p.pid] = m.c;
      } else {
        return { err: '지금은 투표 시간이 아니에요.' };
      }
      this.checkVotes();
      return { ok: true };
    },

    checkVotes: function () {
      var s = this.s;
      var box = s.phase === 'vote' ? s.votes : s.rvotes;
      var need = this.counted();
      if (need.length && need.every(function (p) { return !!box[p.pid]; })) this.tally();
    },

    tally: function () {
      var s = this.s, isRun = s.phase === 'runoff';
      var counts = {}, k;
      for (k in (isRun ? s.rvotes : s.votes)) {
        var c = isRun ? s.rvotes[k] : s.votes[k].c;
        counts[c] = (counts[c] || 0) + 1;
      }
      var max = 0;
      for (k in counts) if (counts[k] > max) max = counts[k];
      var top = Object.keys(counts).filter(function (c) { return counts[c] === max; });
      if (!isRun && top.length > 1) {
        s.runoff = top;
        s.rvotes = {};
        s.firstCounts = counts;
        this.setPhase('runoff');
        return;
      }
      var accused = top.length === 1 ? top[0] : null;
      s.result = this.computeResult(accused, isRun ? s.firstCounts : counts, isRun ? counts : null);
      this.setPhase('result');
    },

    finalVote: function (pid) {
      var s = this.s;
      if (s.runoff && s.rvotes[pid]) return s.rvotes[pid];
      return s.votes[pid] ? s.votes[pid].c : null;
    },

    missionOk: function (m, p, accused) {
      var st = this.s.clues[m.clue];
      switch (m.type) {
        case 'vote': return this.finalVote(p.pid) === this.sc.culprit;
        case 'escape':
        case 'safe': return accused !== p.cid;
        case 'protect': return accused !== m.target;
        case 'accuse': return accused === m.target;
        case 'hide': return !(st && st.pub);
        case 'reveal': return !!(st && st.pub);
        case 'own': return !!(st && st.o === p.pid);
        case 'see': return !!(st && (st.pub || st.seen.indexOf(p.pid) >= 0));
        default: return false;
      }
    },

    computeResult: function (accused, counts, runCounts) {
      var s = this.s, sc = this.sc, self = this;
      var scores = s.players.map(function (p) {
        var ch = self.char(p.cid) || { missions: [] };
        var ms = (ch.missions || []).map(function (m, i) {
          return { i: i, ok: self.missionOk(m, p, accused), pts: m.points || 1 };
        });
        var qs = (sc.questions || []).map(function (q) {
          var a = s.votes[p.pid] && s.votes[p.pid].a;
          return { id: q.id, pick: a ? a[q.id] : null, ok: !!a && a[q.id] === q.answer, pts: q.points || 1 };
        });
        var total = 0;
        ms.concat(qs).forEach(function (x) { if (x.ok) total += x.pts; });
        return { pid: p.pid, ms: ms, qs: qs, total: total };
      });
      var votes = {}, rvotes = {};
      for (var k in s.votes) votes[k] = s.votes[k].c;
      for (k in s.rvotes) rvotes[k] = s.rvotes[k];
      return {
        accused: accused, culprit: sc.culprit, caught: accused === sc.culprit,
        counts: counts || {}, runCounts: runCounts, votes: votes, rvotes: s.runoff ? rvotes : null,
        scores: scores
      };
    },

    // ------------------------------------------------------------ views
    viewFor: function (pid) {
      var s = this.s, sc = this.sc, p = this.player(pid), self = this;
      var round = this.round();
      var locs = sc.locs.map(function (l) {
        var avail = l.clues.filter(function (c) { return (sc.clues[c].round || 1) <= round; });
        var left = avail.filter(function (c) { return !s.clues[c]; }).length;
        // A personal room only says whether something is left. The exact number used to give the culprit away.
        if (l.owner) return { id: l.id, left: left ? 1 : 0, n: avail.length ? 1 : 0, few: 1 };
        return { id: l.id, left: left, n: avail.length };
      });
      var mine = [], seen = [], pub = [];
      Object.keys(s.clues).forEach(function (c) {
        var st = s.clues[c];
        if (st.pub) pub.push({ c: c, by: st.pb, o: st.o });
        if (st.o === pid) mine.push({ c: c, pub: st.pub });
        else if (!st.pub && st.seen.indexOf(pid) >= 0) seen.push({ c: c, o: st.o });
      });
      var vote = null;
      if (s.phase === 'vote' || s.phase === 'runoff') {
        var box = s.phase === 'vote' ? s.votes : s.rvotes;
        vote = {
          done: s.players.filter(function (q) { return !!box[q.pid]; }).map(function (q) { return q.pid; }),
          mine: box[pid] || null,
          cand: s.runoff,
          first: s.phase === 'runoff' ? s.firstCounts : null
        };
      }
      return {
        t: 'view', gid: s.gid, sid: s.sid, phase: s.phase, seq: s.seq, t0: s.t0, now: this.now(),
        dur: this.durationMin(s.phase),
        me: { pid: pid, cid: p ? p.cid : null, ready: p ? p.ready : false, picks: s.picks[pid] || 0, host: !!(p && p.host), name: p ? p.name : '' },
        players: s.players.map(function (q) {
          var o = { pid: q.pid, name: q.name, cid: q.cid, ready: q.ready, on: q.on, host: !!q.host, fc: q.fc || null };
          if (s.phase === 'lobby') { if (self.knows(q, s.sid)) o.kn = 1; if (q.old) o.old = 1; }
          return o;
        }),
        feat: ['chat', 'fc', 'played'],
        locs: locs, mine: mine, seen: seen, pub: pub, log: s.log.slice(-150), skip: s.skip, chat: this.chatFor(pid),
        canAdvance: this.canAdvance(), vote: vote, draw: this.drawView(pid), turn: this.turnView(),
        result: (s.phase === 'result' || s.phase === 'end') ? s.result : null
      };
    },

    drawView: function (pid) {
      var s = this.s, d = s.draw;
      if (!INV_PHASES[s.phase] || !d) return null;
      var cards = d.deck.map(function (v, i) {
        var by = null;
        for (var k in d.took) if (d.took[k] === i) by = k;
        return by ? { by: by, v: v } : { by: null };
      });
      return { r: d.r, cards: cards, mine: d.took[pid] != null ? d.took[pid] : null, done: !!s.turn };
    },

    turnView: function () {
      var s = this.s, t = s.turn;
      if (!INV_PHASES[s.phase] || !t) return null;
      var left = {};
      t.order.forEach(function (pid) { left[pid] = s.picks[pid] || 0; });
      return { order: t.order, cur: this.turnPid(), done: t.done, stop: Object.keys(t.stop), left: left, t0: t.t0, idle: TURN_IDLE };
    },

    restart: function () {
      var s = this.s;
      s.gid = randId(8, this.rand);
      s.phase = 'lobby';
      s.seq++;
      s.t0 = this.now();
      s.clues = {}; s.picks = {}; s.log = []; s.votes = {}; s.rvotes = {};
      s.runoff = null; s.result = null; s.skip = false; s.firstCounts = null; s.draw = null; s.turn = null;
      s.players.forEach(function (p) { p.cid = null; p.ready = false; });
      return { ok: true };
    },

    roomInfo: function () {
      var s = this.s, sc = this.sc, host = this.player('p0');
      return {
        app: 'threenights', open: s.phase === 'lobby', gid: s.gid, name: host ? host.name : '',
        sid: s.sid, title: sc.title, need: sc.players, have: s.players.length, phase: s.phase
      };
    }
  };


  // ------------------------------------------------------------ scenario validation (built-in + imported packs)
  var MISSION_TYPES = { vote: 1, escape: 1, safe: 1, protect: 1, accuse: 1, hide: 1, reveal: 1, own: 1, see: 1 };
  var ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
  var MAX_TEXT = 6000;

  function validateScenario(sc) {
    var errs = [];
    function err(m) { if (errs.length < 60) errs.push(m); }
    function isStr(v) { return typeof v === 'string' && v.length > 0 && v.length <= MAX_TEXT; }
    function isText(v) { return isStr(v) || (Array.isArray(v) && v.length > 0 && v.length <= 40 && v.every(isStr)); }
    function isStrArr(v, min) { return Array.isArray(v) && v.length >= (min || 0) && v.length <= 60 && v.every(isStr); }
    function isPairs(v) { return Array.isArray(v) && v.length <= 60 && v.every(function (r) { return Array.isArray(r) && r.length === 2 && isStr(r[0]) && isStr(r[1]); }); }
    if (!sc || typeof sc !== 'object' || Array.isArray(sc)) return ['사건 데이터가 객체(JSON object)가 아님'];
    ['id', 'players', 'title', 'genre', 'place', 'minutes', 'picks', 'prologue', 'facts', 'chars', 'locs', 'clues', 'event', 'questions', 'truth', 'culprit']
      .forEach(function (k) { if (sc[k] == null) err('필수 항목 없음: ' + k); });
    if (errs.length) return errs;
    if (!ID_RE.test(String(sc.id))) err('id 형식 오류(영문·숫자·_- 1~40자): ' + sc.id);
    if ([3, 4, 5].indexOf(sc.players) < 0) err('players는 3, 4, 5 중 하나');
    ['title', 'genre', 'place'].forEach(function (k) { if (!isStr(sc[k]) || sc[k].length > 80) err(k + '는 80자 이하 문자열'); });
    if (typeof sc.minutes !== 'number' || sc.minutes < 20 || sc.minutes > 180) err('minutes는 20~180 숫자');
    if (!Array.isArray(sc.picks) || sc.picks.length !== 2 || !sc.picks.every(function (n) { return n % 1 === 0 && n >= 1 && n <= 6; })) err('picks는 [1차, 2차] 정수 1~6');
    if (sc.dur != null) {
      if (typeof sc.dur !== 'object') err('dur는 객체');
      else Object.keys(sc.dur).forEach(function (k) { var v = sc.dur[k]; if (typeof v !== 'number' || v < 0 || v > 40) err('dur.' + k + '는 0~40 숫자'); });
    }
    if (!isStrArr(sc.prologue, 1)) err('prologue는 문단 배열');
    var factOk = function (f) { return f && isStr(f.title) && isText(f.text); };
    if (!Array.isArray(sc.facts) || !sc.facts.every(factOk)) err('facts 항목마다 title, text 필요');
    if (!Array.isArray(sc.chars) || !Array.isArray(sc.locs) || typeof sc.clues !== 'object' || Array.isArray(sc.clues)) {
      err('chars·locs는 배열, clues는 객체여야 함');
      return errs;
    }
    if (sc.chars.length !== sc.players) err('chars 수(' + sc.chars.length + ')가 players(' + sc.players + ')와 다름');
    var cids = {}, k;
    sc.chars.forEach(function (c, i) {
      if (!c || !ID_RE.test(String(c.id))) { err('chars[' + i + '].id 형식 오류'); return; }
      if (cids[c.id]) err('캐릭터 id 중복: ' + c.id);
      cids[c.id] = 1;
    });
    if (!cids[sc.culprit]) err('culprit가 캐릭터 id가 아님: ' + sc.culprit);
    for (k in sc.clues) {
      var cl = sc.clues[k];
      if (!ID_RE.test(k)) err('단서 id 형식 오류: ' + k);
      if (!cl || !isStr(cl.title) || cl.title.length > 60 || !isText(cl.text)) err('단서 ' + k + ': title(60자 이하), text 필요');
      else if (cl.round != null && cl.round !== 1 && cl.round !== 2) err('단서 ' + k + ': round는 1 또는 2');
    }
    var placed = {};
    function mark(key, where) {
      if (!sc.clues[key]) { err(where + '에 없는 단서 id: ' + key); return; }
      if (placed[key]) err('단서 ' + key + '가 두 곳에 배치됨 (' + placed[key] + ', ' + where + ')');
      placed[key] = where;
    }
    var lids = {}, round1Open = 0;
    sc.locs.forEach(function (l, i) {
      if (!l || !ID_RE.test(String(l.id))) { err('locs[' + i + '].id 형식 오류'); return; }
      if (lids[l.id]) err('장소 id 중복: ' + l.id);
      lids[l.id] = 1;
      if (!isStr(l.name) || l.name.length > 40 || !isStr(l.desc)) err('장소 ' + l.id + ': name(40자 이하), desc 필요');
      if (l.owner != null && !cids[l.owner]) err('장소 ' + l.id + ': owner가 캐릭터 id가 아님');
      if (!Array.isArray(l.clues) || !l.clues.length) { err('장소 ' + l.id + ': clues 배열 필요'); return; }
      l.clues.forEach(function (key) {
        mark(key, '장소 ' + l.id);
        if (!l.owner && sc.clues[key] && (sc.clues[key].round || 1) === 1) round1Open++;
      });
    });
    if (!round1Open) err('1차 조사에서 누구나 조사할 수 있는 단서가 없음');
    sc.chars.forEach(function (c) {
      if (!c || !cids[c.id]) return;
      var who = '캐릭터 ' + c.id;
      if (!isStr(c.name) || c.name.length > 20) err(who + ': name(20자 이하) 필요');
      if (!isStr(c.tag) || c.tag.length > 60) err(who + ': tag(60자 이하) 필요');
      if (!isStr(c.pub)) err(who + ': pub 필요');
      if (!isStrArr(c.story, 1)) err(who + ': story는 문단 배열');
      if (!isPairs(c.time) || !c.time.length) err(who + ': time은 [시각, 내용] 배열');
      if (c.rel != null && !isPairs(c.rel)) err(who + ': rel은 [이름, 관계] 배열');
      ['know', 'secret', 'tips'].forEach(function (f) { if (c[f] != null && !isStrArr(c[f])) err(who + ': ' + f + '는 문자열 배열'); });
      (c.start || []).forEach(function (key) { mark(key, who + ' 소지품'); });
      if (!Array.isArray(c.missions) || !c.missions.length || c.missions.length > 5) { err(who + ': missions 1~5개 필요'); return; }
      c.missions.forEach(function (m, i) {
        if (!m || !MISSION_TYPES[m.type]) { err(who + ' 미션' + (i + 1) + ': type 오류'); return; }
        if (!isStr(m.text) || !(m.points >= 1 && m.points <= 10)) err(who + ' 미션' + (i + 1) + ': text, points(1~10) 필요');
        if ((m.type === 'hide' || m.type === 'reveal' || m.type === 'own' || m.type === 'see') && !sc.clues[m.clue]) err(who + ' 미션' + (i + 1) + ': 없는 단서 ' + m.clue);
        if ((m.type === 'protect' || m.type === 'accuse') && !cids[m.target]) err(who + ' 미션' + (i + 1) + ': 없는 대상 ' + m.target);
      });
      var types = c.missions.map(function (m) { return m && m.type; });
      if (c.id === sc.culprit && types.indexOf('escape') < 0) err(who + ': 범인에게 escape 미션 필요');
      if (c.id !== sc.culprit && types.indexOf('vote') < 0) err(who + ': 무고한 캐릭터에게 vote 미션 필요');
      if (c.id !== sc.culprit && types.indexOf('escape') >= 0) err(who + ': escape 미션은 범인 전용');
      var e = c.epi;
      if (!(isStr(e) || (e && isStr(e.caught) && isStr(e.free)))) err(who + ': epi는 문자열 또는 {caught, free}');
    });
    var ev = sc.event;
    if (!ev || !isStr(ev.title) || !isText(ev.text)) err('event: title, text 필요');
    else {
      if (ev.facts != null && (!Array.isArray(ev.facts) || !ev.facts.every(factOk))) err('event.facts 항목마다 title, text 필요');
      if (ev.give != null) {
        if (typeof ev.give !== 'object') err('event.give는 객체');
        else for (k in ev.give) {
          if (!cids[k]) err('event.give: 없는 캐릭터 ' + k);
          else (Array.isArray(ev.give[k]) ? ev.give[k] : []).forEach(function (key) { mark(key, 'event.give ' + k); });
        }
      }
    }
    for (k in sc.clues) if (!placed[k]) err('단서 ' + k + '가 어디에도 배치되지 않음');
    if (!Array.isArray(sc.questions) || sc.questions.length > 4) err('questions는 0~4개 배열');
    else {
      var qids = {};
      sc.questions.forEach(function (q, i) {
        if (!q || !ID_RE.test(String(q.id)) || qids[q.id]) { err('questions[' + i + '].id 오류'); return; }
        qids[q.id] = 1;
        if (!isStr(q.text) || !isStrArr(q.options, 2) || q.options.length > 6 || !(q.answer % 1 === 0 && q.answer >= 0 && q.answer < q.options.length)) err('질문 ' + q.id + ': text, options(2~6), answer(정답 번호, 0부터) 확인');
      });
    }
    var tr = sc.truth;
    if (!tr || !isStrArr(tr.story, 1) || !isPairs(tr.timeline)) err('truth: story(문단 배열), timeline([시각, 내용] 배열) 필요');
    else {
      if (tr.keys != null && !isStrArr(tr.keys)) err('truth.keys는 문자열 배열');
      if (tr.herrings != null && !isStrArr(tr.herrings)) err('truth.herrings는 문자열 배열');
    }
    return errs;
  }

  return {
    VERSION: '2.0', Engine: Engine, PHASES: PHASES, PHASE_NAME: PHASE_NAME, phaseIndex: phaseIndex,
    josa: josa, cleanName: cleanName, randId: randId, validateScenario: validateScenario
  };
});
