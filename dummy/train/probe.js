'use strict';
// How a snapshot deals with one-note tricks it never trained against.   node probe.js <run> <snapshot file> [bouts]
const fs = require('fs'), path = require('path'); const { DD, TArena, SIZES } = require('./env.js'); const A = DD.A;
const run = path.join(__dirname, 'runs', process.argv[2] || 'main'), n = +process.argv[4] || 40, r = DD.rng(77);
const files = (process.argv[3] || 's0.bin').split(',');
const d = (s, i) => Math.abs(s.f[0].x - s.f[1].x);
const T = {
  'stand still': () => A.IDLE, 'always guard': () => A.GUARD, 'guard tap (parry fishing)': (s, i) => (s.f[i].st === DD.S.GUARD ? A.IDLE : A.GUARD),
  'walk away': (s, i) => A.BACK, 'run away (dash out, jump away)': () => (r() < 0.5 ? A.DASH_B : A.JUMP_B), 'only cut': (s, i) => (d(s) < 118 ? A.CUT : A.FWD), 'only cut on the spot': () => A.CUT,
  'only heavy': (s, i) => (d(s) < 165 ? A.HEAVY : A.FWD), 'only heavy on the spot': () => A.HEAVY, 'only jump in and cut': (s, i) => (s.f[i].st === DD.S.AIR ? (s.f[i].vy < 0 ? A.CUT : A.IDLE) : d(s) < 210 ? A.JUMP_F : A.FWD),
  'dash in, cut, dash out': (() => { let k = 0; return (s) => (d(s) > 260 ? A.FWD : [A.DASH_F, A.CUT, A.DASH_B, A.IDLE, A.IDLE, A.IDLE][k++ % 6]); })(),
  'random keys': () => (r() * DD.NA) | 0,
};
for (const f of files) {
  const net = new DD.Net(SIZES); net.p.set(new Float32Array(new Uint8Array(fs.readFileSync(path.join(run, f))).buffer)); const p = new DD.Pilot(DD.decodeNet(DD.encodeNet(net)), { temp: 0.03, rand: r });
  console.log(f); for (const k in T) { const a = new TArena({ act: T[k] }, p, null, null); for (let i = 0; i < n; i++) a.fresh({ x0: 250 + r() * 80, x1: 570 + r() * 80 }); const z = a.use[1].reduce((x, y) => x + y); console.log('  ' + k.padEnd(32), 'dummy wins', (a.wins[1] / n).toFixed(2), 'loses', (a.wins[0] / n).toFixed(2), 'ko', (a.kos / n).toFixed(2), 'len', (a.frames / n / 60).toFixed(1), '|', Array.from(a.use[1], (v, i) => [DD.ACTIONS[i], v / z]).filter((e) => e[1] > 0.12).map((e) => e[0] + ' ' + (e[1] * 100).toFixed(0)).join(', ')); }
}
