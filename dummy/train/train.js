'use strict';
// Self-play Double DQN. Three workers play and learn at once on one shared set of weights (Hogwild); the main thread
// only keeps a smoothed copy, saves snapshots and prints how it is going.   node train.js <seconds> <run name> [workers]
const { Worker, isMainThread, workerData } = require('worker_threads');
const fs = require('fs'), path = require('path');
const { DD, TArena, randomStart, SIZES } = require('./env.js');
const SLOTS = 24, BUF = 60000;
const EPS = (f) => Math.max(0.05, 1 - 0.95 * Math.min(1, f / 0.3)), LR = (f) => 1e-4 + (8e-4 - 1e-4) * 0.5 * (1 + Math.cos(Math.PI * Math.min(1, f)));
// ctl: 0 stop, 1 bouts, 2 decisions, 3 updates, 4 league size; frac: 0 progress
if (!isMainThread) {
  const w = workerData, ctl = new Int32Array(w.ctl), frac = new Float64Array(w.frac), r = DD.rng(w.seed);
  const net = new DD.Net(SIZES, null, w.params), pool = Array.from({ length: SLOTS }, (_, k) => new Float32Array(w.pool, k * net.n * 4, net.n));
  const L = new DD.Learner(net, { lr: 8e-4, batch: 64, capacity: BUF, tau: 0.005, seed: w.seed + 1, clip: 1 });
  const me = new DD.Pilot(net, { eps: 1, rand: r }), me2 = new DD.Pilot(net, { eps: 1, rand: r });
  const old = new DD.Pilot(new DD.Net(SIZES), { eps: 0.03, rand: r }), bots = DD.BOTS.map((k) => new DD.Bot(k, r)), drills = DD.DRILLS.map((k) => new DD.Bot(k, r));
  const ar = new TArena(me, me2, L, L); let owed = 0, seen = 0;
  while (!Atomics.load(ctl, 0)) {
    const f = frac[0]; me.eps = EPS(f) * (0.4 + 1.2 * r()); me2.eps = Math.max(EPS(f) * (0.4 + 1.2 * r()), 0.04 + 0.2 * r()); old.eps = 0.02 + 0.18 * r(); const B = Atomics.load(ctl, 1), warm = Math.min(1, 0.02 + B / 4000); L.adam.lr = LR(f) * Math.min(1, warm * 2); // a slow first lesson
    const u = r(), side = r() < 0.5 ? 0 : 1, nl = Math.min(SLOTS, Atomics.load(ctl, 4)); let opp = me2, feed = L;
    if (u < 0.12) { opp = drills[(r() * drills.length) | 0]; feed = null; }
    else if (u < 0.44) { opp = bots[(r() * bots.length) | 0]; feed = r() < 0.4 ? L : null; }
    else if (u < 0.65 && nl > 0) { old.net.p.set(pool[(r() * nl) | 0]); opp = old; feed = r() < 0.3 ? L : null; }
    ar.pilots[side] = me; ar.learners[side] = L; ar.pilots[1 - side] = opp; ar.learners[1 - side] = feed;
    ar.fresh(randomStart(r)); const n = ar.decisions - seen; seen = ar.decisions; owed += n / 6 * warm; let k = 0;
    while (owed >= 1) { owed--; if (L.size >= 400) { L.train(); k++; } }
    Atomics.add(ctl, 1, 1); Atomics.add(ctl, 2, n); Atomics.add(ctl, 3, k);
  }
  process.exit(0);
}
const T = +process.argv[2] || 60, run = path.join(__dirname, 'runs', process.argv[3] || 'a'), W = Math.min(3, +process.argv[4] || 3);
fs.mkdirSync(run, { recursive: true });
const tmp = new DD.Net(SIZES), params = new SharedArrayBuffer(tmp.n * 4), pool = new SharedArrayBuffer(tmp.n * 4 * SLOTS), ctl = new SharedArrayBuffer(64), frac = new SharedArrayBuffer(8);
const net = new DD.Net(SIZES, 20261226, params), ema = net.clone(), C = new Int32Array(ctl), F = new Float64Array(frac), t0 = Date.now();
const log = (s) => { fs.appendFileSync(path.join(run, 'log.txt'), s + '\n'); console.log(s); };
let id = 0, next = 0, lastPool = 0, slot = 0, lastEval = 0;
const ev = DD.rng(99), panel = DD.BOTS.map((k) => new DD.Bot(k, ev));
function quick(n) {
  const p = new DD.Pilot(ema.clone(), { eps: 0.01, rand: ev }), use = new Float64Array(DD.NA), win = []; let ko = 0, fr = 0;
  for (const b of panel) { const a = new TArena(p, b, null, null); for (let k = 0; k < n; k++) a.fresh(randomStart(ev, true)); win.push(a.wins[0] / n); ko += a.kos; fr += a.frames; a.use[0].forEach((v, i) => (use[i] += v)); }
  const s = new TArena(p, p, null, null); for (let k = 0; k < n; k++) s.fresh(randomStart(ev, true)); const z = use.reduce((a, b) => a + b, 0);
  return `win ${(win.reduce((a, b) => a + b) / win.length).toFixed(2)} [${win.map((v) => v.toFixed(2)).join(' ')}] ko ${(ko / n / 6).toFixed(2)} len ${(fr / n / 360).toFixed(1)}s | mirror ko ${(s.kos / n).toFixed(2)} len ${(s.frames / n / 60).toFixed(1)}s | ${Array.from(use, (v, i) => DD.ACTIONS[i].replace('step ', 's.').replace('dash ', 'd.').replace('jump ', 'j.') + ' ' + ((v / z) * 100).toFixed(0)).join(', ')}`;
}
function save() {
  const s = { id: id++, bouts: C[1], decisions: C[2], updates: C[3], sec: (Date.now() - t0) / 1000 }; s.file = `s${s.id}.bin`;
  fs.writeFileSync(path.join(run, s.file), Buffer.from(new Uint8Array(ema.p.buffer.slice(0)))); fs.appendFileSync(path.join(run, 'snaps.jsonl'), JSON.stringify(s) + '\n');
}
save(); next = 10;
const ws = Array.from({ length: W }, (_, k) => new Worker(__filename, { workerData: { params, pool, ctl, frac, seed: 1000 + 77 * k } }));
ws.forEach((w) => w.on('error', (e) => log('worker error ' + e.stack)));
const iv = setInterval(() => {
  const s = (Date.now() - t0) / 1000; F[0] = s / T; ema.lerp(net, C[1] < 2000 ? 0.15 : 0.007);
  if (C[1] >= next) { save(); next = C[1] < 3000 ? C[1] * 1.06 : C[1] + Math.min(1200, C[1] * 0.17); }
  if (s - lastPool > T / 40) { lastPool = s; new Float32Array(pool, slot * tmp.n * 4, tmp.n).set(ema.p); C[4] = Math.min(SLOTS, C[4] + 1); slot = C[4] < SLOTS ? C[4] : (Math.random() * SLOTS) | 0; }
  if (s - lastEval > 25) { lastEval = s; log(`${s.toFixed(0)}s bouts ${C[1]} upd ${C[3]} eps ${EPS(F[0]).toFixed(2)} lr ${LR(F[0]).toExponential(1)} | ${quick(12)}`); }
  if (s >= T || fs.existsSync(path.join(run, 'STOP'))) { C[0] = 1; clearInterval(iv); save(); log(`done ${s.toFixed(0)}s bouts ${C[1]} decisions ${C[2]} updates ${C[3]} | ${quick(40)}`); setTimeout(() => process.exit(0), 1500); }
}, 6);
