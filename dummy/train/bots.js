'use strict';
// Scripted opponents that fight roughly the way people do: they see the dummy late (15 to 25 frames), they hold
// a key for a while before changing their mind, and they fumble. Every bout rolls new habits (reset()).
(function (DD) {
  const A = DD.A, S = DD.S, N = 8; // N ticks of memory
  const ATT = (st) => st === S.CUT || st === S.HEAVY || st === S.AIRCUT;
  const OPEN = (st) => st === S.STUN || st === S.RECOIL || st === S.LAG;
  class Bot {
    constructor(kind, rand) { this.kind = kind; this.r = rand || Math.random; this.ring = Array.from({ length: N }, () => ({ x: 0, y: 0, st: 0, t: 0, vy: 0, fr: -1 })); this.last = 0; this.reset(); }
    reset() {
      const r = this.r;
      this.delay = 15 + r() * 10; // frames
      this.noise = 0.03 + r() * 0.09; // chance of a silly action
      this.agg = 0.55 + r() * 0.45; this.space = 135 + r() * 45; this.guardy = 0.45 + r() * 0.5; this.v = r();
      this.k = 0; this.plan = 0; this.hold = 0; this.queue = []; this.lastAtk = -99; this.frame = -1;
      for (const e of this.ring) e.fr = -1;
    }
    // called every tick, also while busy
    see(sim, i) {
      const q = sim.f[1 - i], e = this.ring[this.k++ % N]; e.x = q.x; e.y = q.y; e.st = q.st; e.t = q.t; e.vy = q.vy; e.fr = sim.frame;
    }
    past(sim) { // newest memory that is at least `delay` old
      let best = null, old = null;
      for (const e of this.ring) { if (e.fr < 0) continue; if (!old || e.fr < old.fr) old = e; if (sim.frame - e.fr >= this.delay && (!best || e.fr > best.fr)) best = e; }
      return best || old;
    }
    set(a, n) { this.plan = a; this.hold = n; return a; }
    act(sim, i) {
      if (this.frame !== sim.frame && (this.k === 0 || !this.ring.some((e) => e.fr === sim.frame))) this.see(sim, i); // also works in a plain DD.Arena
      this.frame = sim.frame;
      return (this.last = this.choose(sim, i));
    }
    choose(sim, i) {
      const r = this.r, p = sim.f[i], q = this.past(sim), d = Math.abs(q.x - p.x), F = q.x > p.x ? 1 : -1;
      const room = F > 0 ? p.x : DD.C.W - p.x, air = p.st === S.AIR;
      if (r() < this.noise) return (r() * DD.NA) | 0;
      if (air) return this.airborne(p, d, r);
      if (this.queue.length) return this.queue.shift();
      if (this.hold > 0) { this.hold--; if (!(ATT(q.st) && d < 160) || this.plan === A.GUARD) return this.plan; }
      return this[this.kind](p, q, d, room, r);
    }
    airborne(p, d, r) { return (d < 125 && (p.vy < 2 || p.y > 70) && r() < 0.6 + 0.3 * this.agg) ? A.CUT : A.IDLE; }
    combo(...a) { this.queue = a.slice(1); return a[0]; }
    rusher(p, q, d, room, r) {
      if (d < 118) return r() < this.agg ? A.CUT : r() < 0.5 ? A.FWD : r() < 0.4 ? A.GUARD : A.HEAVY;
      if (d > 230 && r() < 0.12) return A.DASH_F;
      if (d < 200 && r() < 0.06) return A.JUMP_F;
      return this.set(A.FWD, 1 + (r() * 2 | 0));
    }
    turtle(p, q, d, room, r) {
      if (OPEN(q.st) && d < 130) return r() < 0.75 ? A.CUT : A.HEAVY;
      if (OPEN(q.st) && d < 220) return r() < 0.5 ? A.DASH_F : A.FWD;
      if (ATT(q.st) && d < 175) return r() < this.guardy ? this.set(A.GUARD, 2 + (r() * 4 | 0)) : r() < 0.5 ? A.BACK : A.CUT;
      if (d < 125) { const u = r(); return u < 0.42 * this.guardy + 0.1 ? this.set(A.GUARD, 1 + (r() * 4 | 0)) : u < 0.75 ? A.CUT : A.BACK; }
      if (d > this.space + 25) return this.set(A.FWD, 1);
      const u = r(); return u < 0.25 ? A.GUARD : u < 0.5 ? A.FWD : u < 0.62 ? A.BACK : u < 0.7 ? A.HEAVY : A.IDLE;
    }
    jumper(p, q, d, room, r) {
      if (d < 205 && d > 70 && r() < 0.3 + 0.35 * this.agg) return A.JUMP_F;
      if (d < 118) { const u = r(); return u < 0.45 ? A.CUT : u < 0.65 ? A.JUMP_F : u < 0.75 ? A.JUMP_B : u < 0.88 ? A.GUARD : A.BACK; }
      if (d > 205) return this.set(A.FWD, 1);
      return r() < 0.7 ? A.FWD : A.IDLE;
    }
    heavy(p, q, d, room, r) {
      if (d < 165 && r() < 0.3 + 0.5 * this.agg) return A.HEAVY;
      if (d < 100) { const u = r(); return u < 0.35 ? A.BACK : u < 0.55 ? A.CUT : u < 0.75 ? A.DASH_B : A.HEAVY; }
      if (d > 165) return this.set(A.FWD, 1);
      return r() < 0.5 ? A.IDLE : A.BACK;
    }
    whiff(p, q, d, room, r) {
      const lag = (q.st === S.CUT && q.t > 5) || (q.st === S.HEAVY && q.t > 24) || OPEN(q.st);
      if (lag && d > 100 && d < 250) return d < 150 ? this.combo(A.FWD, A.CUT, r() < 0.5 ? A.DASH_B : A.CUT) : this.combo(A.DASH_F, A.CUT, r() < 0.6 ? A.DASH_B : A.CUT);
      if (d < 118) { const u = r(); return u < 0.5 ? A.CUT : u < 0.8 && room > 120 ? A.DASH_B : u < 0.9 ? A.GUARD : A.FWD; }
      if (d > this.space + 35) return this.set(A.FWD, 1);
      const u = r(); return u < 0.1 * this.agg + 0.05 ? this.combo(A.DASH_F, A.CUT, A.DASH_B) : u < 0.45 ? this.set(A.FWD, 1) : u < 0.8 && room > 90 ? this.set(A.BACK, 1) : A.IDLE;
    }
    mixer(p, q, d, room, r) {
      const u = r();
      if (d < 125) return u < 0.38 ? A.CUT : u < 0.54 ? this.set(A.GUARD, 1 + (r() * 3 | 0)) : u < 0.64 ? A.HEAVY : u < 0.72 ? A.DASH_B : u < 0.82 ? A.BACK : u < 0.9 ? A.JUMP_F : u < 0.95 ? A.JUMP_B : A.IDLE;
      if (d < 200) return u < 0.4 ? this.set(A.FWD, 1) : u < 0.52 ? A.HEAVY : u < 0.62 ? A.JUMP_F : u < 0.72 ? A.DASH_F : u < 0.82 ? A.GUARD : u < 0.9 ? A.BACK : u < 0.95 ? A.CUT : A.IDLE;
      return u < 0.75 ? this.set(A.FWD, 1 + (r() * 3 | 0)) : u < 0.88 ? A.DASH_F : u < 0.94 ? A.JUMP_F : A.IDLE;
    }
    // One-note drills: only for training, so that nobody can sit behind a guard or run out the clock. Not in the panel.
    wall(p, q, d, room, r) { if (OPEN(q.st) && d < 125 && r() < 0.5) return A.CUT; return r() < 0.9 ? A.GUARD : d > 150 ? A.FWD : A.CUT; }
    tapper(p, q, d, room, r) { if (OPEN(q.st) && d < 125) return A.CUT; return p.st === S.GUARD ? (r() < 0.6 ? A.IDLE : A.GUARD) : r() < 0.75 ? A.GUARD : d > 130 ? A.FWD : A.IDLE; }
    runner(p, q, d, room, r) { const u = r(); return d < 100 && u < 0.3 ? A.CUT : u < 0.6 ? A.BACK : u < 0.75 ? A.DASH_B : u < 0.85 ? A.JUMP_B : u < 0.93 ? A.JUMP_F : A.GUARD; }
    backer(p, q, d, room, r) { return d < 110 && r() < 0.15 ? A.CUT : r() < 0.95 ? A.BACK : A.GUARD; }
    idler(p, q, d, room, r) { return r() < 0.93 ? A.IDLE : A.CUT; }
  }
  DD.DRILLS = ['wall', 'wall', 'tapper', 'runner', 'backer', 'idler'];
  DD.Bot = Bot; DD.BOTS = ['rusher', 'turtle', 'jumper', 'heavy', 'whiff', 'mixer'];
})(globalThis.DD);
