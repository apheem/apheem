'use strict';
// How the dummy studies you: records your bouts, clones your fighting style into a small net ("the straw you"),
// and works out in plain words which habits give you away.
(function (DD) {
  const { C, S, A, M } = DD, T = C.TICK, NA = DD.NA;
  const ONE = [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1]; // actions that fire once, against ones that are held
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', B64I = {}; [...B64].forEach((c, i) => { B64I[c] = i; });

  // Actions as text: runs of up to 372 frames, two characters a run.
  function pack(u, n) {
    let s = '';
    for (let i = 0; i < n;) { let k = 1; while (i + k < n && u[i + k] === u[i] && k < 372) k++; const v = u[i] * 372 + k - 1; s += B64[v >> 6] + B64[v & 63]; i += k; }
    return s;
  }
  function unpack(s, n) {
    const u = new Uint8Array(n); let k = 0;
    for (let i = 0; i + 1 < s.length && k < n; i += 2) { const v = B64I[s[i]] * 64 + B64I[s[i + 1]], a = Math.floor(v / 372); let r = (v % 372) + 1; while (r-- && k < n) u[k++] = a; }
    return u;
  }

  // What a fighter must have pressed in the last step, read from how its state changed (was = its state before the step)
  function effective(p, was, dx) {
    if (p.moveAge === 1 && p.m1 !== M.NONE) {
      switch (p.m1) {
        case M.GUARD: return A.GUARD; case M.CUT: return A.CUT; case M.HEAVY: return A.HEAVY; case M.AIRCUT: return A.CUT;
        case M.DASH_F: return A.DASH_F; case M.DASH_B: return A.DASH_B;
        default: { const v = dx === undefined || p.vx !== 0 || p.lastDmgAge > 0 ? p.vx : Math.abs(dx) > 2 ? dx : 0; return v === 0 ? A.JUMP : v * p.face > 0 ? A.JUMP_F : A.JUMP_B; } // (struck as it left the floor: go by how far it moved)
      }
    }
    if (p.walk) return was === S.GUARD ? (p.walk > 0 ? A.DASH_F : A.DASH_B) : p.walk > 0 ? A.FWD : A.BACK;
    return p.st === S.GUARD || (was === S.GUARD && p.st === S.STUN && p.dur === C.BREAK_STUN) ? A.GUARD : A.IDLE;
  }

  // One recorder per day. start() / frame() / end() around each bout; several bouts may go into one recorder.
  class Recorder {
    constructor(day) { this.day = day || 0; this.bouts = []; this.cur = null; this.exact = true; }
    start() { this.cur = { n: 0, a0: new Uint8Array(C.TIME), a1: new Uint8Array(C.TIME), track: new Float32Array(C.TIME * 2), open: false, known: false, was: 0, reset: null }; return this; }
    // Every frame, just before sim.step(action, foeAction). foeAction may be left out: it is then read from the fight itself.
    frame(sim, action, foeAction) {
      if (sim.done) return;
      if (!this.cur) this.start();
      const b = this.cur, p = sim.f[0], q = sim.f[1];
      if (b.n === 0) b.reset = { x0: p.x, x1: q.x, hp0: p.hp, hp1: q.hp, time: sim.time };
      else this.close(b, sim);
      if (b.n >= b.a0.length) { for (const k of ['a0', 'a1']) { const u = new Uint8Array(b.n * 2); u.set(b[k]); b[k] = u; } const t = new Float32Array(b.n * 4); t.set(b.track); b.track = t; }
      b.a0[b.n] = action; b.known = foeAction !== undefined && foeAction !== null; if (b.known) b.a1[b.n] = foeAction;
      b.was = q.st; b.qx = q.x + q.push; b.open = true; b.n++;
    }
    close(b, sim) {
      if (!b.open) return; const k = b.n - 1, p = sim.f[0], q = sim.f[1];
      if (!b.known) b.a1[k] = effective(q, b.was, q.x - b.qx);
      b.track[2 * k] = p.x + p.hp * 1000; b.track[2 * k + 1] = q.x + q.hp * 1000; b.open = false;
    }
    end(sim) {
      const b = this.cur; this.cur = null; if (!b || !b.n) return this;
      this.close(b, sim);
      // Play it back once: the record is only worth keeping as far as it matches what happened
      const s = new DD.Sim(b.reset); let k = 0;
      while (k < b.n && !s.done) { s.step(b.a0[k], b.a1[k]); if (Math.abs(s.f[0].x + s.f[0].hp * 1000 - b.track[2 * k]) > 0.01 || Math.abs(s.f[1].x + s.f[1].hp * 1000 - b.track[2 * k + 1]) > 0.01) break; k++; }
      this.exact = k === b.n; if (k < 60 && !this.exact) return this;
      this.bouts.push({ n: k, reset: b.reset, a0: b.a0.slice(0, k), a1: b.a1.slice(0, k), winner: sim.winner });
      return this;
    }
    // Behaviour-cloning samples [{x, a, f}] of all bouts
    get samples() { return [].concat(...this.bouts.map(samplesOf)); }
    get actions() { const b = this.bouts[this.bouts.length - 1]; return b ? b.a0 : new Uint8Array(0); } // raw, one per frame
    toJSON() { return { v: 1, day: this.day, bouts: this.bouts.map((b) => ({ n: b.n, w: b.winner, r: [b.reset.x0, b.reset.x1, b.reset.hp0, b.reset.hp1, b.reset.time], a: pack(b.a0, b.n), b: pack(b.a1, b.n) })) }; }
    static fromJSON(o) {
      if (typeof o === 'string') o = JSON.parse(o);
      const r = new Recorder(o.day);
      for (const b of o.bouts || []) { if (!(b.n > 0 && b.n < 100000)) continue; r.bouts.push({ n: b.n, winner: b.w, reset: { x0: b.r[0], x1: b.r[1], hp0: b.r[2], hp1: b.r[3], time: b.r[4] }, a0: unpack(b.a, b.n), a1: unpack(b.b, b.n) }); }
      return r;
    }
  }

  // Plays a recorded bout again and reads off what the player saw and chose on the 6-frame grid the nets use.
  function samplesOf(b) {
    if (b.samples) return b.samples;
    const s = new DD.Sim(b.reset), out = [], held = new Uint8Array(NA); let open = null;
    const see = () => s.observe(0, new Float32Array(DD.OBS));
    const flush = () => { if (!open) return; if (open.a < 0) { let m = 0; for (let k = 1; k < 4; k++) if (held[k] > held[m]) m = k; open.a = open.air ? A.IDLE : m; } out.push({ x: open.x, a: open.a, f: open.f }); open = null; };
    for (let k = 0; k < b.n && !s.done; k++) {
      const p = s.f[0], can = s.canAct(0);
      if (k % T === 0) { flush(); held.fill(0); if (can) open = { x: see(), a: -1, f: k, air: p.st === S.AIR }; }
      let a = b.a0[k];
      if ((a === A.DASH_F || a === A.DASH_B) && p.dashCd > 0) a = a === A.DASH_F ? A.FWD : A.BACK; // winded: only a step
      if (can) {
        const fires = p.st === S.AIR ? a === A.CUT || a === A.HEAVY : ONE[a] || (a === A.GUARD && p.st !== S.GUARD);
        if (fires) {
          // A move begun between two ticks, right after getting control back, still counts
          if (!open) open = { x: see(), a: -1, f: k, air: p.st === S.AIR };
          if (open.a < 0) open.a = p.st === S.AIR ? A.CUT : a;
        }
      }
      if (a < 4) held[a]++;
      s.step(b.a0[k], b.a1[k]);
    }
    flush();
    Object.defineProperty(b, 'samples', { value: out, enumerable: false });
    return out;
  }

  // ---------------------------------------------------------------- the clone
  const asList = (r) => (Array.isArray(r) ? r : [r]).map((x) => (x instanceof Recorder ? x : Recorder.fromJSON(x)));
  const asNet = (n) => (typeof n === 'string' ? DD.decodeNet(n) : n);
  function softmax(z, temp, out) { let m = -1e9, t = 0; for (let k = 0; k < z.length; k++) if (z[k] > m) m = z[k]; for (let k = 0; k < z.length; k++) t += out[k] = Math.exp((z[k] - m) / temp); for (let k = 0; k < z.length; k++) out[k] /= t; return out; }
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  function train(net, set, hasPrior, o, epochs, until, valid) {
    const adam = new DD.Adam(net.n, o.lr), g = new Float32Array(net.n), d = new Float32Array(NA), pr = new Float32Array(NA), order = set.map((_, i) => i);
    const start = net.p.slice(); let best = Infinity, bestP = null, bestE = 0, bad = 0, e = 1;
    for (; e <= epochs; e++) {
      for (let i = order.length - 1; i > 0; i--) { const j = (o.rand() * (i + 1)) | 0, t = order[i]; order[i] = order[j]; order[j] = t; }
      for (let i = 0; i < order.length; i += o.batch) {
        g.fill(0); let W = 0; const end = Math.min(order.length, i + o.batch);
        for (let j = i; j < end; j++) { // cross-entropy to what you did, plus a leash (KL) to the prior
          const q = set[order[j]], z = softmax(net.forward(q.x), 1, pr);
          for (let k = 0; k < NA; k++) d[k] = z[k] * (q.w + q.lam) - (q.lam ? q.lam * q.prior[k] : 0);
          d[q.a] -= q.w; net.backward(d, g); W += q.w + q.lam;
        }
        adam.step(net.p, g, 1 / W);
        if (hasPrior) for (let k = 0; k < net.n; k++) net.p[k] += (start[k] - net.p[k]) * o.pull; else for (let k = 0; k < net.n; k++) net.p[k] *= 1 - o.pull;
      }
      if (valid) { const c = score(net, valid, o.logw).ce; if (c < best - 1e-4) { best = c; bestP = net.p.slice(); bestE = e; bad = 0; } else if (++bad > 8) break; }
      if (now() > until) break;
    }
    if (bestP) net.p.set(bestP);
    return bestE || e;
  }
  // How well a net predicts samples. logw: training weights to divide out again, so the odds are true odds
  function score(net, set, logw) {
    const z = new Float32Array(NA), pr = new Float32Array(NA); let ok = 0, ce = 0, like = 0, tell = 0, tellOk = 0; const w = set.length || 1;
    for (const q of set) {
      z.set(net.forward(q.x)); if (logw) for (let k = 0; k < NA; k++) z[k] -= logw[k];
      softmax(z, 1, pr); let m = 0; for (let k = 1; k < NA; k++) if (pr[k] > pr[m]) m = k;
      if (m === q.a) ok++; if (q.a > 2) { tell++; if (m === q.a) tellOk++; } like += pr[q.a]; ce -= Math.log(pr[q.a] + 1e-6);
    }
    return { agree: ok / w, likelihood: like / w, ce: ce / w, moves: tell ? tellOk / tell : 0 };
  }

  const Ghost = {
    // recorders: oldest first. Returns the clone's policy net (softmax of its outputs = the odds of each action),
    // with .fit = {n, agreement, priorAgreement, majority, ...} measured on moments it was not trained on.
    fit(recorders, opts) {
      const o = Object.assign({ budgetMs: 700, lr: 0, batch: 16, pull: 0, rebalance: 0.4, fade: 0.6, epochs: 60 }, opts); o.rand = o.rand || DD.rng(11 + (o.day || 0));
      const bouts = []; for (const r of asList(recorders)) for (const b of r.bouts) bouts.push(samplesOf(b));
      let prior = o.prior === undefined ? DD.GHOST_PRIOR || null : o.prior; try { prior = prior ? asNet(prior) : null; } catch (e) { prior = null; }
      if (prior && (prior.sizes[0] !== DD.OBS || prior.sizes[prior.sizes.length - 1] !== NA)) prior = null;
      o.lr = o.lr || (prior ? 1e-3 : 2e-3); o.pull = o.pull || (prior ? 1e-3 : 3e-4);
      const fresh = () => (prior ? prior.clone() : new DD.Net([DD.OBS, 48, NA], 5 + (o.day || 0)));
      const all = [], cnt = new Float32Array(NA); let N = 0;
      bouts.forEach((ss, i) => { const age = Math.pow(o.fade, bouts.length - 1 - i), run = Math.max(3, Math.min(16, (ss.length / 10) | 0)); ss.forEach((q, j) => { cnt[q.a] += age; N += age; all.push({ x: q.x, a: q.a, age, w: 0, lam: 0, prior: null, hold: ((j / run) | 0) % 5 === (i + 2) % 5 }); }); });
      const net = fresh(); if (o.reflex !== false) net.reflex = reflexes(recorders, o.fade);
      if (all.length < 20) { net.fit = { n: all.length, held: 0, agreement: 0, likelihood: 0, priorAgreement: 0, majority: 0, epochs: 0, prior: !!prior, ms: 0 }; return net; }
      // Rare actions weigh more while learning; the same factor is taken out of the odds afterwards
      const present = cnt.filter((c) => c > 0).length, cw = new Float32Array(NA).fill(1); for (let k = 0; k < NA; k++) if (cnt[k] > 0) cw[k] = Math.min(4, Math.max(0.4, Math.pow(N / present / cnt[k], o.rebalance)));
      o.logw = Array.from(cw, Math.log); const lam = prior ? 60 / (60 + N) : 0;
      for (const q of all) { q.w = q.age * cw[q.a]; if (prior) { q.lam = lam * q.age; const z = prior.forward(q.x), t = new Float32Array(NA); for (let k = 0; k < NA; k++) t[k] = z[k] + o.logw[k]; q.prior = softmax(t, 1, new Float32Array(NA)); } }
      const tr = all.filter((q) => !q.hold), va = all.filter((q) => q.hold), t0 = now(), bias = net.n - NA;
      const shift = (n, s) => { for (let k = 0; k < NA; k++) n.p[bias + k] += s * o.logw[k]; return n; }; // into / out of the reweighted odds
      const trial = shift(fresh(), 1), epochs = train(trial, tr, !!prior, o, o.epochs, t0 + o.budgetMs * 0.5, va), sc = score(trial, va, o.logw), ps = prior ? score(prior, va) : null;
      train(shift(net, 1), all, !!prior, o, Math.max(1, epochs), t0 + o.budgetMs, null); shift(net, -1);
      const c2 = new Float32Array(NA); tr.forEach((q) => c2[q.a]++); const top = c2.indexOf(Math.max(...c2));
      net.fit = { n: all.length, held: va.length, agreement: sc.agree, likelihood: sc.likelihood, moves: sc.moves, ce: sc.ce, prior: !!prior, priorAgreement: ps ? ps.agree : 0, priorLikelihood: ps ? ps.likelihood : 0, priorCe: ps ? ps.ce : 0, majority: va.filter((q) => q.a === top).length / Math.max(1, va.length), epochs, ms: Math.round(now() - t0) };
      return net;
    },
    pilot(net, opts) { return new GhostPilot(asNet(net), opts); },
    score,
  };
  // Reflexes. A net only sees the present moment, not that it was hit a second ago, so your answers to six telling
  // events are counted straight from the record and travel with the clone's net (net.reflex, and in its encoded text).
  const REFLEX = ['opener', 'hurt', 'landed', 'blocked', 'foiled', 'heavy'];
  function reflexes(recorders, fade) {
    const list = asList(recorders).filter((x) => x.bouts.length), out = {}; for (const k of REFLEX) out[k] = new Array(NA).fill(0);
    list.forEach((x, i) => { const st = study([x]), w = Math.pow(fade, list.length - 1 - i); for (const k of REFLEX) for (let a = 0; a < NA; a++) out[k][a] += st.sit[k].c[a] * w; });
    for (const k of REFLEX) { let n = 0; for (let a = 0; a < NA; a++) n += out[k][a] = Math.round(out[k][a] * 100) / 100; if (!n) delete out[k]; }
    return out;
  }
  // Which of those events is fighter i answering right now? key tells one event from the next
  function moment(sim, i) {
    const p = sim.f[i], q = sim.f[1 - i], f = sim.frame, d = Math.abs(p.x - q.x);
    if (p.m1 === M.NONE && f < 240) return { id: 'opener', key: 0 };
    if (p.lastDmgAge < 62 && p.moveAge > p.lastDmgAge) return { id: 'hurt', key: f - p.lastDmgAge };
    if (q.st === S.HEAVY && q.t >= 9 && q.t < C.HEAVY.up && d < 230) return { id: 'heavy', key: f - q.t };
    if (p.st === S.GUARD && q.st === S.RECOIL) return { id: 'blocked', key: f - q.t };
    if (p.m1 === M.CUT && q.st === S.GUARD && d < 140 && p.moveAge >= 22 && p.moveAge < 36) return { id: 'foiled', key: f - p.moveAge };
    if (q.lastDmgAge < 45 && p.moveAge > q.lastDmgAge) return { id: 'landed', key: f - q.lastDmgAge };
    return null;
  }
  // The clone's odds for each action right now, reflexes included
  Ghost.odds = function (net, sim, i, out) {
    const p = softmax(net.forward(sim.observe(i, Ghost.x || (Ghost.x = new Float32Array(DD.OBS)))), 1, out || new Float32Array(NA)), m = net.reflex && sim.f[i].st !== S.AIR ? moment(sim, i) : null, c = m && net.reflex[m.id];
    if (c) { let n = 0; for (const v of c) n += v; const k = n / (n + 1); for (let a = 0; a < NA; a++) p[a] = p[a] * (1 - k) + k * c[a] / n; }
    return p;
  };
  // The reflexes ride along as a fourth part of the encoded net, which plain readers ignore
  const enc = DD.encodeNet, dec = DD.decodeNet;
  DD.encodeNet = (net) => enc(net) + (net.reflex ? ';' + JSON.stringify(net.reflex) : '');
  DD.decodeNet = (text) => { const net = dec(text), t = text.split(';')[3]; if (t) try { const v = JSON.parse(t), ok = {}; for (const k of REFLEX) if (Array.isArray(v[k]) && v[k].length === NA && v[k].every((x) => x >= 0)) ok[k] = v[k]; net.reflex = ok; } catch (e) { /* a clone without reflexes */ } return net; };

  // Fights like the clone: draws from its odds, answers events the way you do, and keeps walking for a while like a person would.
  class GhostPilot {
    constructor(net, opts) { const o = opts || {}; this.net = net; this.temp = o.temp || 1; this.rand = o.rand || Math.random; this.hold = o.hold === undefined ? 0.6 : o.hold; this.x = new Float32Array(DD.OBS); this.q = new Float32Array(NA); this.last = 0; this.key = -1; this.stay = 0; }
    draw(c, n) { let u = this.rand() * n; for (let k = 0; k < NA; k++) { u -= c[k]; if (u <= 0 && c[k] > 0) return k; } return 0; }
    act(sim, i) {
      if (sim.frame === 0) { this.key = -1; this.stay = 0; this.last = 0; }
      const m = this.net.reflex && sim.f[i].st !== S.AIR ? moment(sim, i) : null, c = m && this.net.reflex[m.id]; let n = 0; if (c) for (const v of c) n += v;
      const trust = this.rand() < n / (n + 1);
      if (n && m.id !== 'opener' && m.key !== this.key) { this.key = m.key; if (trust) { const a = this.draw(c, n); this.stay = a < 4 ? 3 : 0; return (this.last = a); } }
      if (this.stay > 0) { this.stay--; return this.last; }
      sim.observe(i, this.x); const p = softmax(this.net.forward(this.x), this.temp, this.q), was = this.last;
      let u = this.rand(), a = NA - 1; for (let k = 0; k < NA; k++) { u -= p[k]; if (u <= 0) { a = k; break; } }
      if (a < 3 && a !== was && (was < 3 || (was === A.GUARD && sim.f[i].st === S.GUARD)) && p[was] > 0.08 && this.rand() < this.hold) a = was;
      if (a > 2 && n && m.id === 'opener' && trust) a = this.draw(c, n);
      return (this.last = a);
    }
  }

  // ---------------------------------------------------------------- habits
  const DO = ['stand still', 'walk in', 'back away', 'raise your guard', 'cut', 'start a heavy', 'dash in', 'dash out', 'jump', 'jump in', 'jump away'];
  const DID = ['stood still', 'walked in', 'backed away', 'raised your guard', 'cut', 'started a heavy', 'dashed in', 'dashed out', 'jumped', 'jumped in', 'jumped away'];
  const ING = ['standing still', 'walking in', 'backing away', 'raising your guard', 'cutting', 'starting a heavy', 'dashing in', 'dashing out', 'jumping', 'jumping in', 'jumping away'];
  const SITS = {
    opener: { w: 0.9, min: 1, now: (p, a) => `You open every bout by ${ING[a]}.`, was: (a) => `you opened by ${ING[a]}` },
    hurt: { w: 1.3, min: 3, now: (p, a) => (a === A.CUT ? 'After you are hit, you cut straight back.' : `After you are hit, you ${p}.`), was: (a) => `you ${DID[a]} after being hit` },
    landed: { w: 1.0, min: 3, now: (p, a) => (a === A.CUT ? 'After you land a hit, you cut again.' : `After you land a hit, you ${p}.`), was: (a) => `you ${DID[a]} after landing a hit` },
    blocked: { w: 1.1, min: 3, now: (p, a) => (a === A.CUT ? 'After you block, you cut back.' : `After you block, you ${p}.`), was: (a) => `you ${DID[a]} after a block` },
    foiled: { w: 1.25, min: 3, now: (p, a) => (a === A.CUT ? 'You cut again right after your cut is blocked.' : `When your cut is blocked, you ${p}.`), was: (a) => `you ${DID[a]} after being blocked` },
    heavy: { w: 1.2, min: 3, now: (p, a) => (a === A.GUARD ? 'You guard when a heavy is coming. A heavy goes through a guard.' : `When you see a heavy coming, you ${p}.`), was: (a) => `you ${DID[a]} when a heavy came` },
    wall: { w: 1.1, min: 3, now: (p, a) => `With the wall behind you, you ${p}.`, was: (a) => `you ${DID[a]} at the wall` },
  };
  const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
  const pct = (x) => Math.round(x * 100) + '%';
  const of = (k, n) => (k === n ? (n === 1 ? 'Once, so far.' : n === 2 ? 'Both times.' : `${n} times out of ${n}.`) : `${k} ${k === 1 ? 'time' : 'times'} out of ${n}.`);
  // Lower end of the plausible range for a share seen k times out of n (Wilson, 80%)
  const floor = (k, n) => { if (!n) return 0; const z = 1.28, p = k / n, d = 1 + (z * z) / n; return Math.max(0, (p + (z * z) / (2 * n) - z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d); };

  // Everything countable about some recorded bouts
  function study(recorders) {
    const st = { bouts: 0, frames: 0, guard: 0, moves: new Float32Array(NA), nMoves: 0, sit: {}, dist: [], pairs: {}, after: new Float32Array(NA), whiffs: 0, punished: 0, hi: { f: 0, atk: 0 }, lo: { f: 0, atk: 0 }, base: new Float32Array(NA) };
    for (const k of Object.keys(SITS)) st.sit[k] = { n: 0, c: new Float32Array(NA) };
    for (const r of asList(recorders)) for (const b of r.bouts) {
      const s = new DD.Sim(b.reset), n = b.n, start = new Uint8Array(n), can = new Uint8Array(n), trig = []; s.events = [];
      let wallOn = false, prev = 0, prevF = -999, foeHeavy = -1, lastHit = -1;
      st.bouts++;
      for (let k = 0; k < n && !s.done; k++) {
        const p = s.f[0], q = s.f[1]; can[k] = s.canAct(0) ? 1 : 0; const was = p.st, air = p.st === S.AIR, d = Math.abs(q.x - p.x);
        const side = p.hp > C.HP / 2 ? st.hi : st.lo; side.f++; if (p.st === S.GUARD) st.guard++; st.frames++;
        const room = q.x >= p.x ? p.x : C.W - p.x; if (room < 110 && d < 330) { if (!wallOn && can[k]) { wallOn = true; trig.push(['wall', k]); } } else if (room > 170) wallOn = false;
        s.step(b.a0[k], b.a1[k]);
        if (p.moveAge === 1 && p.m1 !== M.NONE) {
          const a = effective(p, was); start[k] = a; st.moves[a]++; st.nMoves++; if (a === A.CUT || a === A.HEAVY) { side.atk++; if (!air) st.dist.push(d); }
          if (prev && k - prevF < 70) { const key = prev * 16 + a; st.pairs[key] = (st.pairs[key] || 0) + 1; }
          if (prev) st.after[prev]++;
          prev = a; prevF = k;
        }
        for (const e of s.events) {
          if (e.type === 'hit' || e.type === 'break') { if (e.who === 0) { trig.push(['landed', k + 1]); lastHit = k; } else { trig.push(['hurt', k + 1]); foeHeavy = -1; } }
          else if (e.type === 'block') trig.push([e.who === 0 ? 'blocked' : 'foiled', k + 1]);
          else if (e.type === 'parry') foeHeavy = -1;
          else if (e.type === 'charge' && e.who === 1) { foeHeavy = k; if (d < 230) trig.push(['heavy', k + 1]); }
        }
        s.events.length = 0;
        if (foeHeavy >= 0 && q.st !== S.HEAVY) { // its heavy is over and never landed: did you make it pay?
          const paid = lastHit >= foeHeavy + C.HEAVY.up; if (paid || k - foeHeavy > 50) { st.whiffs++; if (paid) st.punished++; } foeHeavy = -1;
        }
      }
      // What you chose next: your first real move once you had control, or else where you walked
      const answer = (k, wait) => {
        let c = k; while (c < n && !can[c]) if (++c - k > 90) return -1;
        const end = Math.min(n, c + wait); if (end - c < Math.min(12, wait)) return -1;
        for (let j = c; j < end; j++) if (start[j]) return start[j];
        const h = [0, 0, 0, 0]; for (let j = c; j < end; j++) { const a = b.a0[j]; if (a < 4) h[a]++; else if (a === A.DASH_F) h[1]++; else if (a === A.DASH_B) h[2]++; } let m = 0; for (let j = 1; j < 4; j++) if (h[j] > h[m]) m = j; return m;
      };
      const first = () => { for (let j = 0; j < Math.min(n, 240); j++) if (start[j]) return start[j]; return -1; };
      trig.push(['opener', 0]);
      for (const [name, k] of trig) { const a = name === 'opener' ? first() : name === 'heavy' ? answer(k + 9, 20) : answer(k, name === 'wall' ? 30 : 24); if (a >= 0) { st.sit[name].n++; st.sit[name].c[a]++; } }
      // The ordinary mix of choices, to compare with
      for (let k = 30; k < n; k += 30) if (can[k]) { const a = answer(k, 24); if (a >= 0) st.base[a]++; }
    }
    return st;
  }
  const lead = (c) => { let m = 0; for (let k = 1; k < c.length; k++) if (c[k] > c[m]) m = k; return m; };

  // [{id, text, detail, share, n, action, score}], the most exploitable first. Real counts only.
  function habits(recorders, opts) {
    const st = recorders && recorders.sit ? recorders : study(recorders), o = opts || {}, out = [], sumBase = st.base.reduce((a, b) => a + b, 0) || 1;
    const add = (id, text, detail, share, n, action, score) => out.push({ id, text, detail, share, n, action, score });
    for (const id of Object.keys(SITS)) {
      const Q = SITS[id], c = st.sit[id], a = lead(c.c), k = c.c[a], share = c.n ? k / c.n : 0; if ((c.n < Q.min && !(c.n === 2 && share === 1)) || (share < 0.5 && !(c.n >= 8 && share >= 0.42))) continue;
      const usual = st.base[a] / sumBase, f = floor(k, c.n);
      if (id === 'opener') { const one = c.n === 1; if (!one && share < 0.6) continue; add(id, one ? `You opened by ${ING[a]}.` : k === c.n ? Q.now(DO[a], a) : `You like to open by ${ING[a]}.`, one ? 'It will be ready for that.' : of(k, c.n), share, c.n, a, one ? 0.2 : 0.35 + 0.5 * f); continue; }
      if (f < usual * 0.9 && share < usual + 0.15) continue; // nothing special about this moment
      if (a === A.IDLE && share < 0.6) continue;
      add(id, Q.now(DO[a], a), of(k, c.n) + (usual < 0.1 && share > 0.6 && c.n >= 5 ? ' You rarely do it otherwise.' : ''), share, c.n, a, Q.w * (f * 0.75 + 0.25 * Math.max(0, share - usual)) * (c.n < 3 ? 0.45 : Math.min(1, 0.6 + c.n / 15)));
    }
    // Two-move sequences
    let bk = 0, bs = 0; for (const key of Object.keys(st.pairs)) { const p = (key / 16) | 0, a = key % 16, k = st.pairs[key], n = st.after[p], s = (floor(k, n) - 0.5 * st.moves[a] / Math.max(1, st.nMoves)) * Math.min(1, k / 8); if (k >= 4 && k / n >= 0.45 && s > bs) { bs = s; bk = +key; } }
    if (bk) { const p = (bk / 16) | 0, a = bk % 16, k = st.pairs[bk], n = st.after[p]; add('combo', p === a ? `You ${DO[p]}, then you ${DO[a]} again.` : `You ${DO[p]}, then you ${DO[a]}.`, `${of(k, n)} It counts on the second one.`, k / n, n, a, 1.15 * floor(k, n) * Math.min(1, 0.5 + k / 16)); }
    // Where you attack from
    if (st.dist.length >= 6) {
      const bands = [[0, 80, 'You start your attacks from very close.'], [80, 117, 'You start your attacks at exactly a sword\'s length.'], [117, 180, 'You start your attacks from just out of reach.'], [180, 900, 'You start your attacks from too far away.']];
      let m = null; for (const B of bands) { const k = st.dist.filter((d) => d >= B[0] && d < B[1]).length; if (!m || k > m.k) m = { k, B }; }
      const n = st.dist.length; if (m.k / n > 0.6) add('distance', m.B[2], `${m.k} of ${n} began there.`, m.k / n, n, A.CUT, (m.B[0] >= 117 ? 0.6 : 0.35) * floor(m.k, n));
    }
    const sec = st.frames / 60, gs = st.guard / Math.max(1, st.frames), jumps = st.moves[A.JUMP] + st.moves[A.JUMP_F] + st.moves[A.JUMP_B], js = jumps / Math.max(1, st.nMoves);
    if (sec > 8) {
      if (gs < 0.05) add('guard', gs < 0.004 ? 'You never guard.' : 'You hardly ever guard.', gs < 0.004 ? `${Math.round(sec)} seconds, and not once worth counting.` : `${Math.max(1, Math.round(gs * 100))}% of your time.`, 1 - gs, Math.round(sec), A.GUARD, 0.42);
      else if (gs > 0.3) add('guard', 'You hide behind your guard.', `${pct(gs)} of your time. A heavy goes through it.`, gs, Math.round(sec), A.GUARD, 0.45 + 0.5 * gs);
      const atk = st.moves[A.CUT] + st.moves[A.HEAVY];
      if (atk >= 8 && st.moves[A.HEAVY] === 0) add('heavyuse', 'You have never tried a heavy.', `${atk} attacks, all of them cuts.`, 1, atk, A.CUT, 0.4);
      else if (atk >= 6 && st.moves[A.HEAVY] / atk > 0.5) add('heavyuse', 'You rely on the heavy.', `${st.moves[A.HEAVY]} of your ${atk} attacks. It hears each one coming.`, st.moves[A.HEAVY] / atk, atk, A.HEAVY, 0.7 * (st.moves[A.HEAVY] / atk));
    }
    if (st.nMoves >= 12) {
      if (js > 0.28) add('jump', 'You like to be in the air.', `${pct(js)} of your moves leave the floor. They all come down.`, js, st.nMoves, A.JUMP, 0.35 + 0.7 * js);
      else if (jumps === 0 && st.nMoves >= 20) add('jump', 'You never jump.', `${st.nMoves} moves, all on the floor.`, 1, st.nMoves, A.JUMP, 0.25);
    }
    if (st.whiffs >= 3) {
      const ps = st.punished / st.whiffs;
      if (st.punished === 0) add('whiff', 'You never punished a missed heavy.', `${NUM[st.whiffs] || st.whiffs} went by you. It noticed.`, 1, st.whiffs, A.IDLE, 0.45 + 0.35 * floor(st.whiffs, st.whiffs));
      else if (ps >= 0.6) add('whiff', 'You make it pay for a missed heavy.', `${of(st.punished, st.whiffs)} It will miss less.`, ps, st.whiffs, A.CUT, 0.3 * ps);
    }
    if (st.hi.f > 300 && st.lo.f > 300 && st.hi.atk + st.lo.atk >= 8) {
      const h = st.hi.atk / st.hi.f * 600, l = st.lo.atk / st.lo.f * 600, d = `${h.toFixed(1)} attacks in ten seconds before, ${l.toFixed(1)} after.`;
      if (l < h * 0.6) add('health', 'You back off when you are at half health.', d, 1 - l / h, st.hi.atk + st.lo.atk, A.BACK, 0.6 * (1 - l / h) + 0.2);
      else if (h < l * 0.6) add('health', 'You get reckless below half health.', d, 1 - h / l, st.hi.atk + st.lo.atk, A.CUT, 0.6 * (1 - h / l) + 0.2);
    }
    out.sort((a, b) => b.score - a.score);
    if (o.max) out.length = Math.min(out.length, o.max);
    Object.defineProperty(out, 'stats', { value: st, enumerable: false });
    return out;
  }

  // What changed between two days: [{id, kind: 'broken'|'kept'|'new', text, detail}]. Takes recorders or the results of DD.habits.
  function habitChanges(prev, next) {
    const get = (v) => (v && v.stats ? v : habits(v)), P = get(prev), N = get(next), out = [], ns = N.stats;
    for (const h of P) {
      if (SITS[h.id]) {
        const c = ns.sit[h.id], k = c.c[h.action], share = c.n ? k / c.n : 0; if (c.n < (h.id === 'opener' ? 1 : 2)) continue;
        const was = SITS[h.id].was(h.action), b = lead(c.c);
        if (share >= 0.5) out.push({ id: h.id, kind: 'kept', text: `Yesterday ${was}. You still do.`, detail: of(k, c.n), w: 1 + h.score });
        else if (share <= Math.min(0.34, h.share - 0.25)) out.push({ id: h.id, kind: 'broken', text: `Yesterday ${was}. Not today.`, detail: k === 0 ? (c.c[b] / c.n >= 0.5 ? `Now you ${DO[b]}. It is writing that down.` : 'Not once. It had prepared for it.') : `${of(k, c.n)} It was ${pct(h.share)}.`, w: 1.5 + h.score });
      } else if (h.id === 'combo') {
        const m = N.find((x) => x.id === 'combo'); if (m && m.text === h.text) out.push({ id: h.id, kind: 'kept', text: `${h.text} Still.`, detail: `${pct(m.share)} of the time.`, w: 1 });
        else if (ns.nMoves >= 10) out.push({ id: h.id, kind: 'broken', text: 'You broke your favourite sequence.', detail: 'It had learned the second half by heart.', w: 1.2 });
      }
    }
    const was = P.stats.guard / Math.max(1, P.stats.frames), is = ns.guard / Math.max(1, ns.frames), gd = `${pct(was)} yesterday, ${pct(is)} today.`;
    if (Math.min(P.stats.frames, ns.frames) > 700) { if (was < 0.05 && is > 0.1) out.push({ id: 'guard', kind: 'broken', text: 'You have found your guard.', detail: gd, w: 1.1 }); else if (was > 0.3 && is < 0.18) out.push({ id: 'guard', kind: 'broken', text: 'You came out from behind your guard.', detail: gd, w: 1.1 }); }
    const had = new Set(P.map((h) => h.id)); for (const h of N) if (!had.has(h.id) && SITS[h.id] && h.n >= 3) out.push({ id: h.id, kind: 'new', text: `New today. ${h.text}`, detail: h.detail, w: 0.5 + h.score });
    return out.sort((a, b) => b.w - a.w);
  }

  Object.assign(DD, { Recorder, Ghost, GhostPilot, habits, habitStudy: study, habitChanges });
})(globalThis.DD || (globalThis.DD = {}));
