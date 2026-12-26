'use strict';
// The bout runner used for training and measuring: DD.Arena plus (1) an action is never repeated by accident after a
// move ends in mid-tick, (2) small penalties for standing apart, for three dull seconds in a row, for hiding behind a guard and for running out the clock, and pain
// counted at 75% of a hit given, so that it comes to you, (3) counters.
require('../../docs/dummy/js/sim.js'); require('../../docs/dummy/js/brain.js'); require('./bots.js');
const DD = globalThis.DD, S = DD.S, A = DD.A;
class TArena extends DD.Arena {
  constructor(p0, p1, l0, l1, opts) {
    super(p0, p1, l0, l1, opts); const o = opts || {}; this.far = o.far ?? 0.008; this.dull = o.dull ?? 0.02; this.brave = o.brave ?? 0.75; this.shy = o.shy ?? 0.006; this.stale = 0; this.timeout = o.timeout ?? true;
    this.use = [new Float64Array(DD.NA), new Float64Array(DD.NA)]; this.decisions = 0; this.frames = 0; this.kos = 0;
  }
  decide() {
    const s = this.sim;
    for (let i = 0; i < 2; i++) {
      const P = this.pilots[i]; if (P.see) P.see(s, i);
      if (!s.canAct(i)) { this.act[i] = DD.idleFor(s, i); continue; }
      const a = P.act(s, i), D = this.pend[i], L = this.learners[i]; this.use[i][a]++;
      if (L) { const x = P.x || (s.observe(i, this.x), this.x); if (D.on) L.add(D.s, D.a, D.r, D.g, x); D.on = true; D.s.set(x); D.a = a; D.r = 0; D.g = 1; this.decisions++; }
      this.act[i] = a;
    }
  }
  settle() {
    const s = this.sim, d0 = this.hp[0] - s.f[0].hp, d1 = this.hp[1] - s.f[1].hp; this.hp[0] = s.f[0].hp; this.hp[1] = s.f[1].hp; this.dealt[0] += d1; this.dealt[1] += d0;
    this.stale = d0 || d1 || s.frame <= 6 ? 0 : this.stale + 1; // ticks since anyone was hurt
    const apart = (Math.abs(s.f[0].x - s.f[1].x) > 150 ? this.far : 0) + (this.stale > 25 ? this.dull : 0);
    for (let i = 0; i < 2; i++) { const P = this.pend[i]; if (!P.on) continue; P.r += P.g * ((i === 0 ? d1 - d0 * this.brave : d0 - d1 * this.brave) / 4 - apart - (s.f[i].st === S.GUARD ? this.shy : 0)); P.g *= this.gamma; }
    if (!s.done) return false;
    const ko = s.f[0].hp <= 0 || s.f[1].hp <= 0; if (ko) this.kos++; this.frames += s.frame;
    for (let i = 0; i < 2; i++) {
      const P = this.pend[i], L = this.learners[i], end = s.winner === i ? (ko || !this.timeout ? 1 : 0.2) : s.winner === -1 ? (this.timeout ? -0.5 : 0) : -1;
      if (P.on && L) L.add(P.s, P.a, P.r + P.g * end, 0, P.s); P.on = false;
    }
    this.bouts++; if (s.winner >= 0) this.wins[s.winner]++;
    return true;
  }
  fresh(reset) { for (const p of this.pilots) if (p.reset) p.reset(); return this.bout(reset); }
}
// Random places, sides and health so it learns every situation, not only the opening
function randomStart(r, full) {
  let x0 = 60 + r() * 780, x1; do x1 = 60 + r() * 780; while (Math.abs(x1 - x0) < 60);
  if (r() < 0.4) { const g = 90 + r() * 260, c = 60 + r() * (780 - g); x0 = c; x1 = c + g; if (r() < 0.5) [x0, x1] = [x1, x0]; }
  if (full || r() < 0.5) return { x0, x1 };
  return { x0, x1, hp0: 2 + 2 * ((r() * 6) | 0), hp1: 2 + 2 * ((r() * 6) | 0) };
}
module.exports = { DD, TArena, randomStart, SIZES: [DD.OBS, 64, 64, DD.NA] };
