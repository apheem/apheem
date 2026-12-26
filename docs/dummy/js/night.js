'use strict';
// The night: real practice. The dummy's net fights the straw copy of you (and, so that it does not forget how to
// fight in general, its own former self and old belts) and learns from every bout with deep Q-learning.
// NightCore does the work in small steps; DD.Night runs it in a Web Worker, or in slices on the page if it must.
(function (DD) {
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const code = (n) => (n == null ? null : typeof n === 'string' ? n : DD.encodeNet(n));

  // The belt training's bout runner, with the same small penalties for standing around and running out the clock
  class Practice extends DD.Arena {
    constructor(p0, p1, l1) { super(p0, p1, null, l1); this.stale = 0; this.log = null; }
    begin(reset, log) { this.start(reset); this.stale = 0; for (const p of this.pilots) p.last = 0; this.log = log ? [[], []] : null; }
    tick() { this.decide(); if (this.log) { this.log[0].push(this.act[0]); this.log[1].push(this.act[1]); } const s = this.sim; for (let k = 0; k < DD.C.TICK && !s.done; k++) s.step(this.act[0], this.act[1]); return this.settle(); }
    settle() {
      const s = this.sim, d0 = this.hp[0] - s.f[0].hp, d1 = this.hp[1] - s.f[1].hp, P = this.pend[1], L = this.learners[1]; this.hp[0] = s.f[0].hp; this.hp[1] = s.f[1].hp; this.dealt[0] += d1; this.dealt[1] += d0;
      this.stale = d0 || d1 ? 0 : this.stale + 1;
      if (P.on) { P.r += P.g * ((d0 - d1) / 4 - (Math.abs(s.f[0].x - s.f[1].x) > 180 ? 0.005 : 0) - (this.stale > 40 ? 0.008 : 0)); P.g *= this.gamma; }
      if (!s.done) return false;
      const ko = s.f[0].hp <= 0 || s.f[1].hp <= 0; if (P.on && L) L.add(P.s, P.a, P.r + P.g * (s.winner === 1 ? (ko ? 1 : 0.2) : s.winner === -1 ? -0.5 : -1), 0, P.s); P.on = false;
      this.bouts++; if (s.winner >= 0) this.wins[s.winner]++;
      return true;
    }
  }

  // You, but better: your habits, with a stronger fighter's judgement on some of the choices. The clone alone is
  // clumsier than you are, and a dummy that only ever met the clone would be in for a surprise.
  class Sharper {
    constructor(straw, wise, share, rand) { this.straw = straw; this.wise = wise; this.share = share; this.rand = rand; this.last = 0; }
    act(sim, i) { return (this.last = this.straw.last = this.rand() < this.share ? this.wise.act(sim, i) : this.straw.act(sim, i)); }
  }

  class NightCore {
    constructor(opts, on) {
      const o = this.o = Object.assign({ seconds: 12, day: 1, seed: 1, evalBouts: 60, lr: 5e-4, eps: 0.1, sharp: 0.3, batch: 32, capacity: 20000, tau: 0.01, warm: 2500, every: 3, cloneShare: 0.7, boutEvery: 1 }, opts);
      this.on = on || {}; this.old = DD.decodeNet(code(o.net)); this.ghost = DD.decodeNet(code(o.ghost) || DD.GHOST_PRIOR); this.net = this.old.clone();
      this.r = DD.rng((o.seed >>> 0) + 101); this.L = new DD.Learner(this.net, { lr: o.lr, batch: o.batch, capacity: o.capacity, tau: o.tau, seed: (o.seed >>> 0) + 7, clip: 1 });
      this.decisions = 0; const add = this.L.add.bind(this.L); this.L.add = (...a) => { this.decisions++; add(...a); };
      this.bouts = 0; this.win = 0.5; this.dealt = 0; this.taken = 0; this.curve = []; this.halt = false; this.t0 = 0; this.lastP = 0; this.lastB = 0; this.result = null; this.gen = this.work();
    }
    get t() { return this.t0 ? Math.min(1, (now() - this.t0) / 1000 / this.o.seconds) : 0; }
    // Works for about ms milliseconds; true when the night is over
    run(ms) {
      if (this.result) return true; if (!this.t0) this.t0 = now();
      const until = now() + ms; let k = 0; do { if (this.gen.next().done) return true; } while (++k % 4 || now() < until);
      this.tell(false); return false;
    }
    stop() { this.halt = true; }
    tell(force) { const n = now(); if (!force && n - this.lastP < 120) return; this.lastP = n; if (this.on.progress) this.on.progress({ t: this.t, bouts: this.bouts, updates: this.L.updates, decisions: this.decisions, winRate: this.win, dealt: this.dealt, taken: this.taken, curve: this.curve.slice() }); }
    mark() { const t = this.t; if (!this.curve.length || t - this.curve[this.curve.length - 1].t >= 0.022) this.curve.push({ t: +t.toFixed(3), win: +this.win.toFixed(3), bouts: this.bouts }); }
    // n fair bouts of a net against the clone (from the usual starting places) or against its former self (from anywhere)
    *measure(net, n, seed, self, L, live) {
      const foe = self ? new DD.Pilot(this.old, { eps: 0.02, rand: DD.rng(seed + 1) }) : new DD.GhostPilot(this.ghost, { rand: DD.rng(seed + 1) });
      const a = new Practice(foe, new DD.Pilot(net, { eps: 0.02, rand: DD.rng(seed + 2) }), L || null), r = DD.rng(seed + 3);
      for (let k = 0; k < n; k++) { a.begin(self ? this.anywhere(r) : undefined); while (!a.tick()) yield; if (live) { this.bouts++; this.win = (a.wins[1] + 1) / (k + 3); this.dealt = a.dealt[1] / (k + 1); this.taken = a.dealt[0] / (k + 1); this.mark(); } }
      return { win: a.wins[1] / n, lost: a.wins[0] / n, dealt: +(a.dealt[1] / n).toFixed(2), taken: +(a.dealt[0] / n).toFixed(2), n };
    }
    anywhere(r) { const g = 90 + r() * 330, c = 60 + r() * (780 - g); return r() < 0.5 ? { x0: c, x1: c + g } : { x0: c + g, x1: c }; }

    *work() {
      const o = this.o, L = this.L, r = this.r, S = (o.seed >>> 0) * 13;
      const worth = (m) => m.win + 0.5 * (1 - m.win - m.lost) + 0.5 * (m.dealt - m.taken) / DD.C.HP;
      // 1. How does it do against you as it is? These bouts are also the first thing it learns from
      let t = now(); yield* this.measure(this.net, 12, S + 4000, false, L, true);
      const N = Math.round(Math.max(o.evalBouts, Math.min(160, 70 * o.seconds / ((now() - t) / 12)))); // as many as fit in 7% of the night
      t = now(); const before = yield* this.measure(this.net, N, S + 5000, false, L, true), cost = (now() - t) / N;
      this.win = before.win; before.self = 0.5;
      // 2. Practice
      const tail = Math.min(o.seconds * 1000 * 0.3, cost * (N * 3 + 160)), endAt = this.t0 + o.seconds * 1000 - tail, from = now(), span = Math.max(1, endAt - from);
      const me = new DD.Pilot(this.net, { eps: o.eps, rand: r }), straw = new DD.GhostPilot(this.ghost, { rand: r }), self = new DD.Pilot(this.old, { eps: 0.05, rand: r });
      const belts = (DD.BELTS || []).slice(-4).map((b) => { try { return DD.decodeNet(b.net); } catch (e) { return null; } }).filter((n) => n && n.sizes[0] === DD.OBS), belt = belts.length ? new DD.Pilot(belts[0], { eps: 0.05, rand: r }) : null, wise = new Sharper(straw, new DD.Pilot(this.old, { eps: 0, temp: 0.1, rand: r }), 0, r);
      const a = new Practice(straw, me, L), snaps = []; let owed = 0, seen = this.decisions, nextSnap = 0.5;
      while (!this.halt && now() < endAt) {
        const f = (now() - from) / span; me.eps = o.eps * (1 - 0.8 * f); L.adam.lr = o.lr * (1 - 0.7 * f);
        let vs = r() < o.cloneShare ? straw : belt && r() < 0.5 ? belt : self; const pick = () => belts[(r() * belts.length) | 0]; if (vs === belt) belt.net = pick();
        const usual = vs === straw && r() < 0.5; if (vs === straw && !usual && o.sharp > 0) { vs = wise; wise.share = r() * 2 * o.sharp; wise.wise.net = belt && r() < 0.6 ? pick() : this.old; } straw.temp = usual ? 1 : 0.8 + r() * 0.7; a.pilots[0] = vs;
        const reset = usual ? { x0: 290, x1: 610 } : this.anywhere(r); if (!usual && r() < 0.4) { reset.hp0 = 2 + 2 * ((r() * 6) | 0); reset.hp1 = 2 + 2 * ((r() * 6) | 0); }
        const show = (vs === straw || vs === wise) && this.on.bout && reset.hp0 === undefined && now() - this.lastB > o.boutEvery * 1000, d0 = a.dealt[0], d1 = a.dealt[1];
        a.begin(reset, show);
        while (!a.tick()) {
          owed += (this.decisions - seen) / o.every; seen = this.decisions;
          if (L.size >= o.warm) while (owed >= 1) { owed--; L.train(); yield; } else owed = 0;
          yield; if (this.halt || now() > endAt) break;
        }
        if (!a.sim.done) break;
        this.bouts++;
        if (usual) { this.win += ((a.sim.winner === 1 ? 1 : 0) - this.win) * 0.05; this.dealt += (a.dealt[1] - d1 - this.dealt) * 0.05; this.taken += (a.dealt[0] - d0 - this.taken) * 0.05; }
        this.mark();
        if (show && a.sim.frame < 1500) { this.lastB = now(); this.on.bout({ actions0: Uint8Array.from(a.log[0]), actions1: Uint8Array.from(a.log[1]), reset, winner: a.sim.winner, frames: a.sim.frame, bout: this.bouts, day: o.day }); }
        if (f >= nextSnap) { nextSnap += 0.25; snaps.push(L.target.clone()); }
      }
      // 3. Which version of tonight's brain is best? Then measure that one on fresh bouts, as it will be stored
      const store = (n) => DD.decodeNet(DD.encodeNet(n)), tries = L.updates ? [store(L.target), store(this.net), ...snaps.map(store)] : [];
      const ranked = []; for (const n of tries) { const m = yield* this.measure(n, 24, S + 9000); ranked.push([worth(m) + 0.5 * (yield* this.measure(n, 16, S + 9500, true)).win, n]); }
      ranked.sort((x, y) => y[0] - x[0]);
      const judge = function* (n) { const m = yield* this.measure(n, N, S + 5000, false); m.self = (yield* this.measure(n, N >> 1, S + 7000, true)).win; return m; }.bind(this);
      const good = (m) => m.win >= before.win - 0.001 && worth(m) >= worth(before) && m.self >= 0.33;
      let out = this.old, after = before, kept = false, blend = 1, tried = null;
      const list = ranked.slice(0, 2).map((x) => [1, x[1]]); if (list.length) list.push([0.5, store(this.old.clone().lerp(list[0][1], 0.5))]);
      for (const [b, n] of list) { const m = yield* judge(n); if (!tried) tried = m; if (good(m)) { out = n; after = m; kept = true; blend = b; break; } }
      if (!kept) blend = 0;
      this.win = after.win; this.curve.push({ t: 1, win: +after.win.toFixed(3), bouts: this.bouts });
      this.result = { net: kept ? DD.encodeNet(out) : code(o.net), kept, blend, before, after, tried, bouts: this.bouts, updates: L.updates, decisions: this.decisions, curve: this.curve, seconds: +((now() - this.t0) / 1000).toFixed(2) };
      this.tell(true); if (this.on.done) this.on.done(this.result);
    }
  }

  // ---- where it runs ----
  const here = typeof document !== 'undefined' && document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[^/]*$/, '') : null;
  const FILES = [['sim.js', /class Sim \{/], ['brain.js', /class Learner \{/], ['weights.js', /\bBELTS\s*[=:]\s*\[/], ['ghost.js', /class GhostPilot \{/], ['night.js', /class NightCore \{/]];
  // The worker's code as one text, for places where a worker may not be loaded from a file: from the page's own scripts
  async function bundle() {
    const tags = [...document.scripts], parts = new Set();
    for (const [name, mark] of FILES) {
      const inline = tags.find((s) => !s.src && mark.test(s.textContent)); if (inline) { parts.add(inline.textContent); continue; }
      const tag = tags.find((s) => s.src && s.src.replace(/[?#].*/, '').endsWith('/' + name)); let text = null;
      if (tag) try { const f = await fetch(tag.src); if (f.ok) text = await f.text(); } catch (e) { /* not from here */ }
      if (text) parts.add(text); else if (name !== 'weights.js') return null;
    }
    return [...parts].join('\n;\n') + '\n;DD.nightWorker(self);';
  }

  class Night {
    constructor(opts) { this.o = opts || {}; this.mode = null; this.core = null; this.worker = null; this.over = false; this.halted = false; }
    get opts() { const o = this.o, p = {}; for (const k of ['day', 'seconds', 'seed', 'evalBouts', 'lr', 'eps', 'batch', 'warm', 'every', 'tau', 'sharp', 'cloneShare', 'boutEvery']) if (o[k] !== undefined) p[k] = o[k]; p.net = code(o.net); p.ghost = code(o.ghost); return p; }
    start() { this.begin(); return this; }
    async begin() {
      if (typeof Worker !== 'undefined' && typeof document !== 'undefined' && this.o.mode !== 'main') {
        if (here && this.o.mode !== 'blob' && await this.hire(here + 'night-worker.js')) return;
        let url = null; try { const text = await bundle(); if (text) url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' })); } catch (e) { /* no blobs here */ }
        if (url && !this.over && await this.hire(url, true)) return;
      }
      if (!this.over) this.slices();
    }
    hire(url, blob) {
      return new Promise((yes) => {
        let w = null, ready = false; const fail = () => { clearTimeout(late); if (w) { w.onmessage = w.onerror = null; w.terminate(); } if (this.worker === w) this.worker = null; if (!ready) yes(false); else if (!this.over) this.slices(); };
        const late = setTimeout(fail, 3500);
        try { w = new Worker(url); } catch (e) { fail(); return; }
        w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); fail(); };
        w.onmessage = (e) => {
          const m = e.data;
          if (m.type === 'ready') { ready = true; clearTimeout(late); this.worker = w; this.mode = blob ? 'blob' : 'worker'; w.postMessage({ cmd: 'start', opts: this.opts }); if (this.halted) w.postMessage({ cmd: 'stop' }); yes(true); }
          else if (m.type === 'progress') this.tell('onProgress', m.v); else if (m.type === 'bout') this.tell('onBout', m.v);
          else if (m.type === 'done') this.finish(m.v); else if (m.type === 'error') fail();
        };
      });
    }
    tell(name, v) { if (!this.over && this.o[name]) this.o[name](v); }
    finish(v) { if (this.over) return; this.over = true; v.mode = this.mode; if (this.worker) { this.worker.terminate(); this.worker = null; } if (this.o.onDone) this.o.onDone(v); }
    slices() {
      this.mode = 'main'; const core = this.core = new NightCore(this.opts, { progress: (v) => this.tell('onProgress', v), bout: (v) => this.tell('onBout', v) }), ms = this.o.slice || 10; if (this.halted) core.stop();
      const go = () => { if (this.over) return; if (core.run(ms)) this.finish(core.result); else setTimeout(go, 0); }; setTimeout(go, 0);
    }
    // Wakes it early: it stops practising, checks what it has, and calls onDone within a second or two
    stop() { this.halted = true; if (this.core) this.core.stop(); if (this.worker) this.worker.postMessage({ cmd: 'stop' }); }
    cancel() { this.over = true; if (this.worker) { this.worker.terminate(); this.worker = null; } } // drops it, no onDone
  }

  // The worker's side
  function nightWorker(scope) {
    let core = null; const send = (type) => (v) => scope.postMessage({ type, v });
    scope.onmessage = (e) => {
      const m = e.data; if (m.cmd === 'stop') { if (core) core.stop(); return; } if (m.cmd !== 'start') return;
      const go = () => { try { if (!core.run(40)) setTimeout(go, 0); else send('done')(core.result); } catch (err) { send('error')(String(err)); } };
      try { core = new NightCore(m.opts, { progress: send('progress'), bout: send('bout') }); go(); } catch (err) { send('error')(String(err)); }
    };
    scope.postMessage({ type: 'ready' });
  }
  Object.assign(DD, { Night, NightCore, nightWorker });
})(globalThis.DD || (globalThis.DD = {}));
