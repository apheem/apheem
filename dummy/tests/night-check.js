'use strict';
// Does studying the player work?   node night-check.js [seconds of night] [belt index] [--fast: no browser]
// A scripted "player" with strong habits fights the dummy; the dummy clones them, practises on the clone, and is then
// measured against the clone AND against the original script, which it never trained on.
const path = require('path'), fs = require('fs'), http = require('http'), JS = path.join(__dirname, '../../docs/dummy/js/');
globalThis.DD = globalThis.DD || {}; const DD = globalThis.DD;
for (const f of ['sim.js', 'brain.js', 'weights.js', 'ghost.js', 'night.js']) if (fs.existsSync(JS + f)) require(JS + f);
const { A, S, C } = DD, args = process.argv.slice(2).filter((a) => a[0] !== '-'), SEC = +args[0] || 12, fast = process.argv.includes('--fast');
let failed = 0; const ok = (c, m) => { console.log((c ? '  ok    ' : '  FAIL  ') + m); if (!c) failed++; }, pc = (x) => (x * 100).toFixed(0) + '%';

// Presses keys per frame, sees things 14 frames late, holds walking for a while. Always dashes in, then cuts. Jumps away when hit.
class Regular {
  constructor(r) { this.r = r; this.reset(); }
  reset() { this.plan = []; this.hold = 0; this.key = 0; this.seen = []; this.wasHit = false; }
  act(s, i) {
    const p = s.f[i], q = s.f[1 - i], r = this.r; this.seen.push([q.x, q.st, q.t]); if (this.seen.length > 15) this.seen.shift();
    const [qx, qst, qt] = this.seen[0], d = Math.abs(qx - p.x);
    if (p.st === S.STUN) { this.wasHit = true; this.plan = []; this.hold = 0; return 0; }
    if (!s.canAct(i)) return 0;
    if (this.wasHit) { this.wasHit = false; if (r() < 0.85) { this.hold = 6; this.key = 0; return A.JUMP_B; } }
    if (p.st === S.AIR) return d < 110 && p.vy < 2 && r() < 0.05 ? A.CUT : 0;
    if (this.plan.length) return this.plan.shift();
    if (this.hold > 0) { this.hold--; return this.key; }
    if (qst === S.HEAVY && qt < 24 && d < 170 && r() < 0.6) { this.hold = 22; this.key = A.GUARD; return A.GUARD; }
    if (d < 112) { this.hold = 4 + ((r() * 8) | 0); this.key = r() < 0.3 ? A.BACK : A.IDLE; return r() < 0.75 ? A.CUT : r() < 0.4 ? A.HEAVY : A.GUARD; }
    if (d < 260 && p.dashCd === 0 && r() < 0.5) { this.plan = r() < 0.85 ? [A.CUT] : []; return A.DASH_F; }
    this.hold = 6 + ((r() * 14) | 0); this.key = r() < 0.72 ? A.FWD : r() < 0.6 ? A.IDLE : A.BACK; return this.key;
  }
}
// One bout the way the page plays it: the player every frame, the dummy every 6 frames
function bout(player, net, r, rec) {
  const s = new DD.Sim(), me = new DD.Pilot(net, { eps: 0.02, rand: r }); let a1 = 0; player.reset(); if (rec) rec.start();
  while (!s.done) { if (s.frame % C.TICK === 0) a1 = s.canAct(1) ? me.act(s, 1) : DD.idleFor(s, 1); const a0 = player.act(s, 0); if (rec) rec.frame(s, a0, rec.blind ? undefined : a1); s.step(a0, a1); }
  if (rec) rec.end(s); return s.winner;
}
const versus = (net, n, seed) => { const p = new Regular(DD.rng(seed)), r = DD.rng(seed + 1); let w = 0; for (let k = 0; k < n; k++) w += bout(p, net, r) === 1; return w / n; };

function standIn() { // no belts yet: a quick dummy of our own
  const net = new DD.Net([DD.OBS, 64, 64, DD.NA], 3), L = new DD.Learner(net, { lr: 8e-4, batch: 32 }), r = DD.rng(4), a = new DD.Arena(new DD.Pilot(net, { eps: 0.4, rand: r }), new DD.Pilot(net, { eps: 0.2, rand: r }), L, L), t = Date.now(); let k = 0;
  while (Date.now() - t < 25000) { a.start(); while (!a.tick()) if (++k % 6 === 0) L.train(); } return net;
}
function night(opts) { return new Promise((yes) => { let bouts = [], prog = 0; const n = new DD.Night(Object.assign({ onProgress: () => prog++, onBout: (b) => bouts.push(b), onDone: (r) => yes({ r, bouts, prog }) }, opts)); n.start(); }); }

async function main() {
  const bi = args[1] === undefined ? Math.min(2, (DD.BELTS || []).length - 1) : +args[1], start = DD.BELTS && DD.BELTS.length ? DD.decodeNet(DD.BELTS[bi].net) : standIn();
  console.log('dummy:', DD.BELTS ? DD.BELTS[bi].name + ' of ' + DD.BELTS.length : 'stand-in', '| prior:', !!DD.GHOST_PRIOR);
  console.log('Recorder');
  const pl = new Regular(DD.rng(77)), r = DD.rng(78), recs = [0, 1].map(() => { const rec = new DD.Recorder(1); bout(pl, start, r, rec); return rec; });
  const text = JSON.stringify(recs), back = JSON.parse(text).map(DD.Recorder.fromJSON), s0 = recs.map((x) => x.samples), s1 = back.map((x) => x.samples), same = s0.every((l, i) => l.length === s1[i].length && l.every((q, k) => q.a === s1[i][k].a && q.x.every((v, j) => v === s1[i][k].x[j])));
  ok(recs.every((x) => x.exact), 'played back exactly'); ok(same, `identical samples after a JSON round trip (${s0.map((l) => l.length)} samples, ${text.length} characters)`);
  let exact = 0, inferred = 0; for (let k = 0; k < 20; k++) { const rec = new DD.Recorder(); rec.blind = true; bout(pl, start, r, rec); inferred += rec.exact; exact++; } ok(inferred >= exact - 1, `the dummy's keys can be read back from the fight alone: ${inferred} of ${exact} bouts`);
  const use = new Array(DD.NA).fill(0); s0.flat().forEach((q) => use[q.a]++); console.log('  labels:', use.map((n, k) => `${DD.ACTIONS[k]} ${n}`).join(', '));
  console.log('Clone');
  const ghost = DD.Ghost.fit(back, { day: 1 }); const f = ghost.fit; console.log(`  ${f.n} samples, held-out agreement ${pc(f.agreement)} (prior ${pc(f.priorAgreement)}, always the commonest ${pc(f.majority)}), moves only ${pc(f.moves)}, likelihood ${f.likelihood.toFixed(2)} vs ${f.priorLikelihood.toFixed(2)}, ce ${f.ce.toFixed(2)} vs ${f.priorCe.toFixed(2)}, ${f.epochs} epochs, ${f.ms} ms`);
  ok(f.ce < (f.priorCe || 2.4) && f.agreement >= f.priorAgreement, 'the clone predicts the player better than the prior');
  console.log('Habits'); for (const h of DD.habits(back)) console.log(`  ${h.score.toFixed(2)} ${h.id.padEnd(9)} ${h.text}  |  ${h.detail}`);
  if (DD.Bot || fs.existsSync(path.join(__dirname, '../train/bots.js'))) { if (!DD.Bot) require('../train/bots.js'); const o = new DD.Bot('turtle', DD.rng(3)), w = new DD.Recorder(2); for (let k = 0; k < 2; k++) { const plr = { reset() { o.reset(); this.a = 0; }, act(s, i) { if (s.frame % 6 === 0) { o.see(s, i); this.a = s.canAct(i) ? o.act(s, i) : DD.idleFor(s, i); } return this.a; } }; bout(plr, start, r, w); } console.log('Changes, if the next day a turtle turned up'); for (const h of DD.habitChanges(back, [w])) console.log(`  ${h.kind.padEnd(7)} ${h.text}  |  ${h.detail}`); }
  console.log(`Night, ${SEC} s on the main thread`);
  const g2 = DD.decodeNet(DD.encodeNet(ghost)), t2 = new DD.Recorder(), gp = DD.Ghost.pilot(g2, { rand: DD.rng(6) }), straw = { reset() { this.a = 0; }, act(s, i) { if (s.frame % 6 === 0) this.a = s.canAct(i) ? gp.act(s, i) : DD.idleFor(s, i); return this.a; } }, t3 = new DD.Recorder();
  for (let k = 0; k < 30; k++) { bout(straw, start, r, t2); bout(pl, start, r, t3); } const tell = (x) => { const h = DD.habitStudy([x]).sit; return [h.hurt.c[A.JUMP_B] / h.hurt.n, h.opener.c[A.DASH_F] / h.opener.n]; }, [c1, c2] = tell(t2), [p1, p2] = tell(t3);
  console.log(`  jumps away after being hit: player ${pc(p1)}, clone ${pc(c1)}; opens by dashing in: player ${pc(p2)}, clone ${pc(c2)}`); // It can only copy what it was shown: two recorded bouts may, by chance, not contain a habit the player usually has
  const shown = DD.habitStudy(back).sit, like = (seen, n, c) => !n || (c > seen / (n + 1) - 0.2 && c < (seen + 1) / (n + 1) + 0.2), /* a reflex counted n times is trusted n/(n+1) of the time, the net decides the rest; 0.2 is for chance over 30 bouts */ h1 = shown.hurt, h2 = shown.opener;
  console.log(`  in the ${back.length} bouts it learned from: jumped away ${h1.c[A.JUMP_B]} of ${h1.n}, opened by dashing ${h2.c[A.DASH_F]} of ${h2.n}`);
  ok(like(h1.c[A.JUMP_B], h1.n, c1) && like(h2.c[A.DASH_F], h2.n, c2), 'the clone does what the recorded bouts showed, also after a trip through text');
  { const t = Date.now(); let n = null; const res = await new Promise((yes) => { n = new DD.Night({ net: start, ghost, seconds: 30, seed: 2, mode: 'main', slice: 25, onDone: yes }); n.start(); setTimeout(() => n.stop(), 1500); }); ok(Date.now() - t < 5000 && !!res.net, `stop() ends the night early (${Date.now() - t} ms, ${res.updates} updates)`); }
  const { r: z, bouts, prog } = await night({ net: start, ghost, day: 1, seconds: SEC, seed: 5, mode: 'main', slice: 25 }), show = (m) => `win ${pc(m.win)}, gives ${m.dealt}, takes ${m.taken}` + (m.self !== undefined ? `, against its old self ${pc(m.self)}` : '');
  console.log(`  ${z.bouts} bouts, ${z.updates} updates, ${z.decisions} decisions in ${z.seconds} s; kept ${z.kept} (blend ${z.blend}); ${prog} progress calls, ${bouts.length} bouts to show`);
  console.log('  versus the clone: before', show(z.before), '| after', show(z.after)); console.log('  curve', z.curve.map((c) => Math.round(c.win * 100)).join(' '));
  ok(bouts.length > 0 && bouts.every((b) => { const s = new DD.Sim(); s.reset(b.reset); while (!s.done) { const t = s.frame / C.TICK | 0; s.step(b.actions0[t], b.actions1[t]); } return s.winner === b.winner && s.frame === b.frames; }), 'practice bouts replay to the same end');
  const after = DD.decodeNet(z.net), n = 200, w0 = versus(start, n, 900), w1 = versus(after, n, 900);
  console.log(`  versus the REAL scripted player (${n} bouts each): before ${pc(w0)}, after ${pc(w1)}`); ok(w1 >= w0 - 0.03, 'what it learned from the clone holds against the real player');
  if (!fast) await browser({ net: DD.encodeNet(start), ghost: DD.encodeNet(ghost) });
  console.log(failed ? failed + ' failed' : 'all good'); process.exit(failed ? 1 : 0);
}

async function browser(o) {
  console.log('Browser'); let chromium; try { ({ chromium } = require('playwright')); } catch (e) { try { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); } catch (e2) { console.log('  no playwright, skipped'); return; } }
  const files = ['sim.js', 'brain.js', 'weights.js', 'ghost.js', 'night.js'].filter((f) => fs.existsSync(JS + f)), page0 = `<!doctype html><title>t</title>${files.map((f) => `<script src="js/${f}"></script>`).join('')}`, inline = `<!doctype html><title>t</title>${files.map((f) => `<script>${fs.readFileSync(JS + f, 'utf8').replace(/<\/script/g, '<\\/script')}</script>`).join('')}`;
  const srv = http.createServer((q, a) => { const u = q.url.split('?')[0]; if (u === '/') { a.setHeader('content-type', 'text/html'); a.end(page0); } else if (u === '/inline') { a.setHeader('content-type', 'text/html'); a.end(inline); } else if (u.startsWith('/js/') && fs.existsSync(JS + path.basename(u))) { a.setHeader('content-type', 'text/javascript'); a.end(fs.readFileSync(JS + path.basename(u))); } else { a.statusCode = 404; a.end(); } }).listen(0);
  const base = `http://localhost:${srv.address().port}`, tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'night-')); fs.writeFileSync(tmp + '/index.html', page0.replace(/js\//g, 'file://' + JS));
  const b = await chromium.launch();
  for (const [name, url, want] of [['http', base + '/', 'worker'], ['all scripts inline', base + '/inline', 'blob'], ['file://', 'file://' + tmp + '/index.html', 'main']]) {
    const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e))); await p.goto(url);
    const res = await p.evaluate((o) => new Promise((yes) => { let prog = 0, bouts = 0, last = performance.now(), gap = 0; const t0 = last, tick = () => { const n = performance.now(); gap = Math.max(gap, n - last); last = n; requestAnimationFrame(tick); }; requestAnimationFrame(tick); new DD.Night({ net: o.net, ghost: o.ghost, day: 1, seconds: 4, seed: 3, onProgress: () => prog++, onBout: () => bouts++, onDone: (r) => yes({ mode: r.mode, kept: r.kept, before: r.before.win, after: r.after.win, updates: r.updates, n: r.bouts, prog, bouts, gap: Math.round(gap), ms: Math.round(performance.now() - t0) }) }).start(); }), o);
    ok(res.mode === want && !errs.length, `${name}: ran in "${res.mode}", ${res.n} bouts, ${res.updates} updates, ${pc(res.before)} to ${pc(res.after)}, ${res.prog} progress, ${res.bouts} shown, longest frame ${res.gap} ms, ${res.ms} ms ${errs.join(' ')}`); await p.close();
  }
  await b.close(); srv.close(); fs.rmSync(tmp, { recursive: true });
}
if (require.main === module) main(); else module.exports = { Regular, bout, versus, night, DD };
