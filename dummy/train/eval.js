'use strict';
// Measures the snapshots of a run and writes docs/dummy/js/weights.js.   node eval.js <run> [scale 1] [workers 3]
// Everything is measured on the 8-bit nets that ship, played as in the game (softmax temperature 0.03), from random starting places with full health.
const { Worker, isMainThread, parentPort } = require('worker_threads'); const fs = require('fs'), path = require('path');
const { DD, TArena, randomStart, SIZES } = require('./env.js');
const NB = DD.BOTS.length;
if (!isMainThread) {
  const cache = new Map(), get = (f) => { if (!cache.has(f)) { const b = fs.readFileSync(f), n = new DD.Net(SIZES); n.p.set(new Float32Array(new Uint8Array(b).buffer)); cache.set(f, DD.decodeNet(DD.encodeNet(n))); } return cache.get(f); };
  parentPort.on('message', (j) => { // {k, a: file, b: file or bot name, n, seed}
    const r = DD.rng(j.seed), p = new DD.Pilot(get(j.a), { temp: 0.03, rand: r }), q = DD.BOTS.includes(j.b) ? new DD.Bot(j.b, r) : new DD.Pilot(get(j.b), { temp: 0.03, rand: r });
    const ar = new TArena(p, q, null, null); for (let k = 0; k < j.n; k++) ar.fresh(randomStart(r, true));
    parentPort.postMessage({ k: j.k, n: j.n, win: ar.wins[0], loss: ar.wins[1], ko: ar.kos, frames: ar.frames, use: Array.from(ar.use[0]) });
  });
} else main();
async function runJobs(jobs, W) {
  const out = new Array(jobs.length); let next = 0, done = 0; if (!jobs.length) return out;
  await new Promise((ok, no) => { for (let w = 0; w < W; w++) { const wk = new Worker(__filename); const give = () => { if (next < jobs.length) { const k = next++; wk.postMessage(Object.assign({ k }, jobs[k])); } else wk.terminate(); };
    wk.on('message', (m) => { out[m.k] = m; if (++done === jobs.length) ok(); give(); }); wk.on('error', no); give(); } });
  return out;
}
// Bradley-Terry by gradient ascent on scores (a draw is half a win), a weak prior keeps it finite. Returns Elo with player 0 at 0.
function elo(N, games) {
  const R = new Float64Array(N);
  for (let it = 0; it < 4000; it++) { const g = new Float64Array(N), h = new Float64Array(N).fill(1e-9);
    for (const [a, b, s, n] of games) { const p = 1 / (1 + Math.exp(R[b] - R[a])), e = s - n * p, c = n * p * (1 - p) + 0.02 * n; g[a] += e; g[b] -= e; h[a] += c; h[b] += c; }
    for (let i = 0; i < N; i++) R[i] += 0.4 * (g[i] - 0.5 * R[i]) / (h[i] + 0.5); }
  return Array.from(R, (v) => Math.round((v - R[0]) * 400 / Math.LN10));
}
async function main() {
  const run = path.join(__dirname, 'runs', process.argv[2] || 'main'), scale = +process.argv[3] || 1, W = Math.min(3, +process.argv[4] || 3), t0 = Date.now(), r = DD.rng(4242);
  const all = fs.readFileSync(path.join(run, 'snaps.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)), last = all[all.length - 1];
  // about 42 snapshots: half spread evenly on a log scale of bouts (early learning), half evenly in bouts
  const want = new Set([0, all.length - 1]), near = (b) => { let m = 0; all.forEach((s, i) => { if (Math.abs(s.bouts - b) < Math.abs(all[m].bouts - b)) m = i; }); return m; };
  for (let k = 0; k <= 60 && want.size < 27; k++) want.add(near(40 * Math.pow(last.bouts / 40, k / 26 % 1)));
  for (let k = 1; k <= 17; k++) want.add(near(last.bouts * k / 17));
  const over = process.argv[5] ? process.argv[5].split(',').map(near) : null; if (over) over.forEach((i) => want.add(i));
  // the white belt: an early snapshot that wins about one bout in four against the panel
  const early = all.map((s, i) => i).filter((i) => all[i].bouts > 0 && all[i].bouts < 900), pre = [];
  early.forEach((i) => DD.BOTS.forEach((b) => pre.push({ a: path.join(run, all[i].file), b, n: 20, seed: 9e6 + pre.length * 7919 })));
  const pw = early.map(() => 0); (await runJobs(pre, W)).forEach((m, k) => (pw[(k / NB) | 0] += (m.win + (m.n - m.win - m.loss) / 2) / m.n / NB));
  let wh = 0; pw.forEach((v, k) => { if (Math.abs(v - 0.25) < Math.abs(pw[wh] - 0.25)) wh = k; }); if (early.length) want.add(early[wh]);
  const S = [...want].sort((a, b) => a - b).map((i) => all[i]); S.forEach((s) => (s.path = path.join(run, s.file)));
  const jobs = [], tag = [], n1 = Math.round(30 * scale), n2 = Math.round(16 * scale);
  S.forEach((s, i) => DD.BOTS.forEach((b) => { jobs.push({ a: s.path, b, n: n1, seed: 1 + jobs.length * 7919 }); tag.push([i, -1]); }));
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) if (j - i <= 3 || (j - i) % 5 === 0) { jobs.push({ a: S[i].path, b: S[j].path, n: n2, seed: 1 + jobs.length * 7919 }); tag.push([i, j]); }
  const res = await runJobs(jobs, W), games = []; S.forEach((s) => (s.win = 0));
  res.forEach((m, k) => { const [i, j] = tag[k], sc = m.win + (m.n - m.win - m.loss) / 2; if (j < 0) S[i].win += sc / m.n / NB; else games.push([i, j, sc, m.n]); });
  elo(S.length, games).forEach((e, i) => (S[i].elo = e));
  console.log(`curve: ${S.length} snapshots, ${jobs.length} pairings, ${((Date.now() - t0) / 1000).toFixed(0)}s`); console.log(S.map((s) => `${s.bouts}:${s.elo}/${s.win.toFixed(2)}`).join('  '));
  // Belts. Black = strongest late snapshot; the others step up evenly in Elo + panel strength from the first real fighter.
  const lg = (w) => 400 * Math.log10((w + 0.02) / (1.02 - w)); S.forEach((s) => (s.str = 0.5 * s.elo + 0.5 * lg(s.win)));
  let bi = S.length - 1; S.forEach((s, i) => { if (s.str > S[bi].str) bi = i; });
  let wi = S.indexOf(all[early[wh]]); if (wi < 0 || wi >= bi) wi = 1;
  const ids = ['white', 'yellow', 'green', 'blue', 'brown', 'black'], pick = [wi];
  for (let k = 1; k < 5; k++) { const target = S[wi].str + (S[bi].str - S[wi].str) * k / 5; let m = -1; for (let i = pick[k - 1] + 1; i <= bi - (5 - k); i++) if (m < 0 || Math.abs(S[i].str - target) < Math.abs(S[m].str - target)) m = i; pick.push(m < 0 ? pick[k - 1] + 1 : m); }
  pick.push(bi);
  const bk = [0, ...(over ? over.map((i) => S.indexOf(all[i])) : pick)], B = bk.map((i) => S[i]);
  // Measure the chosen ones again, properly, with new seeds
  const j2 = [], t2 = [], n3 = Math.round(80 * scale), n4 = Math.round(100 * scale);
  B.forEach((s, i) => DD.BOTS.forEach((b) => { j2.push({ a: s.path, b, n: n3, seed: 5e6 + j2.length * 104729 }); t2.push([i, -1]); }));
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { j2.push({ a: B[i].path, b: B[j].path, n: n4, seed: 5e6 + j2.length * 104729 }); t2.push([i, j]); }
  const r2 = await runJobs(j2, W), st = B.map(() => ({ win: 0, per: [], ko: 0, fr: 0, n: 0, use: new Float64Array(DD.NA) })), mat = B.map(() => B.map(() => '  . '));
  r2.forEach((m, k) => { const [i, j] = t2[k], sc = m.win + (m.n - m.win - m.loss) / 2; if (j < 0) { const q = st[i]; q.win += sc / m.n / NB; q.per.push(+(sc / m.n).toFixed(2)); q.ko += m.ko; q.fr += m.frames; q.n += m.n; m.use.forEach((v, a) => (q.use[a] += v)); } else { games.push([bk[i], bk[j], sc, m.n]); mat[i][j] = (sc / m.n).toFixed(2); mat[j][i] = (1 - sc / m.n).toFixed(2); } });
  elo(S.length, games).forEach((e, i) => (S[i].elo = e)); B.forEach((s, i) => (s.win = st[i].win)); // one Elo scale for everything
  const e2 = B.map((s) => s.elo), names = ['First day', 'White belt', 'Yellow belt', 'Green belt', 'Blue belt', 'Brown belt', 'Black belt'], id2 = ['first', ...ids];
  const table = B.map((s, i) => { const q = st[i], z = q.use.reduce((a, b) => a + b); return { id: id2[i], name: names[i], bouts: s.bouts, minutes: +(s.sec / 60).toFixed(2), elo: e2[i], winRate: +q.win.toFixed(3), perBot: q.per, len: +(q.fr / q.n / 60).toFixed(1), ko: +(q.ko / q.n).toFixed(3), mix: Object.fromEntries(Array.from(q.use, (v, a) => [DD.ACTIONS[a], +(100 * v / z).toFixed(1)])), file: s.file }; });
  table.forEach((t) => console.log(t.id.padEnd(7), String(t.bouts).padStart(7), 'elo', String(t.elo).padStart(5), 'win', t.winRate.toFixed(2), JSON.stringify(t.perBot), 'len', t.len, 'ko', t.ko, Object.entries(t.mix).map(([k, v]) => k.replace('step ', 's.').replace('dash ', 'd.').replace('jump ', 'j.') + ' ' + v.toFixed(0)).join(', ')));
  console.log('row beats column:'); mat.forEach((m, i) => console.log(id2[i].padEnd(7), m.join(' ')));
  const enc = (s) => { const n = new DD.Net(SIZES); n.p.set(new Float32Array(new Uint8Array(fs.readFileSync(s.path)).buffer)); return DD.encodeNet(n); };
  const prior = JSON.parse(fs.readFileSync(path.join(__dirname, 'prior.json'))).net, q = JSON.stringify;
  const js = `'use strict';\n// Generated by dummy/train/eval.js from one self-play training run. Every number here was measured, none was made up.\n(function (DD) {\n  DD.BELTS = [\n${B.map((s, i) => '    ' + q({ id: id2[i], name: names[i], bouts: s.bouts, elo: e2[i], winRate: +st[i].win.toFixed(3), net: enc(s) })).join(',\n')}\n  ];\n  DD.CURVE = ${q(S.map((s) => ({ bouts: s.bouts, elo: s.elo, win: +s.win.toFixed(3) })))};\n  DD.TRAINING = ${q({ bouts: last.bouts, decisions: last.decisions, minutes: +(last.sec / 60).toFixed(1), updates: last.updates })};\n  DD.GHOST_PRIOR = ${q(prior)};\n})(globalThis.DD || (globalThis.DD = {}));\n`;
  fs.writeFileSync(path.join(__dirname, '../../docs/dummy/js/weights.js'), js); fs.writeFileSync(path.join(run, 'belts.json'), JSON.stringify({ table, matrix: mat, curve: S.map((s) => ({ bouts: s.bouts, elo: s.elo, win: +s.win.toFixed(3) })) }, null, 1));
  console.log(`weights.js ${(js.length / 1024).toFixed(0)} KB, total ${((Date.now() - t0) / 1000).toFixed(0)}s`); process.exit(0);
}
