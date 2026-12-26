'use strict';
// A generic beginner: a small policy net [66,48,11] trained by cross-entropy to copy a blend of the scripted
// human-style bots. The clone of the player starts from here.   node prior.js [samples] [epochs]
const fs = require('fs'), path = require('path'); const { DD, TArena, randomStart } = require('./env.js');
const N = +process.argv[2] || 120000, E = +process.argv[3] || 6, r = DD.rng(5), D = DD.OBS;
const X = new Float32Array(N * D), Y = new Uint8Array(N); let n = 0;
const blend = ['rusher', 'rusher', 'mixer', 'mixer', 'jumper', 'turtle', 'heavy', 'whiff'], pick = () => new DD.Bot(blend[(r() * blend.length) | 0], r);
class Rec { constructor(b) { this.b = b; this.x = new Float32Array(D); } see(s, i) { this.b.see(s, i); } reset() { this.b.reset(); }
  act(s, i) { const a = this.b.act(s, i); s.observe(i, this.x); if (n < N) { X.set(this.x, n * D); Y[n++] = a; } return a; } }
while (n < N) { const a = new TArena(new Rec(pick()), new Rec(pick()), null, null); a.fresh(randomStart(r)); }
const net = new DD.Net([D, 48, DD.NA], 11), adam = new DD.Adam(net.n, 2e-3), g = new Float32Array(net.n), d = new Float32Array(DD.NA), cut = (N * 0.9) | 0;
const soft = (q) => { let m = -1e9, z = 0; for (const v of q) m = Math.max(m, v); for (let k = 0; k < q.length; k++) z += d[k] = Math.exp(q[k] - m); for (let k = 0; k < q.length; k++) d[k] /= z; };
function test() { let L = 0, ok = 0; for (let i = cut; i < N; i++) { soft(net.forward(X.subarray(i * D, i * D + D))); L -= Math.log(d[Y[i]] + 1e-9); let m = 0; for (let k = 1; k < d.length; k++) if (d[k] > d[m]) m = k; ok += m === Y[i]; } return [L / (N - cut), ok / (N - cut)]; }
const steps = ((cut * E) / 64) | 0; const B = 64;
for (let s = 0; s < steps; s++) {
  g.fill(0); adam.lr = 2e-3 * (1 - 0.9 * s / steps);
  for (let b = 0; b < B; b++) { const i = (r() * cut) | 0; soft(net.forward(X.subarray(i * D, i * D + D))); d[Y[i]] -= 1; net.backward(d, g); }
  adam.step(net.p, g, 1 / B, 0.01);
}
const [loss, acc] = test(), txt = DD.encodeNet(net); fs.writeFileSync(path.join(__dirname, 'prior.json'), JSON.stringify({ net: txt, samples: N, loss: +loss.toFixed(3), acc: +acc.toFixed(3) }));
// how it fights when sampled from
class Pol { constructor(net) { this.net = net; this.x = new Float32Array(D); } act(s, i) { s.observe(i, this.x); soft(this.net.forward(this.x)); let u = r(); for (let k = 0; k < d.length; k++) if ((u -= d[k]) <= 0) return k; return 0; } }
const pn = DD.decodeNet(txt); let w = []; const use = new Float64Array(DD.NA); for (const k of DD.BOTS) { const a = new TArena(new Pol(pn), new DD.Bot(k, r), null, null); for (let j = 0; j < 100; j++) a.fresh(); w.push(a.wins[0] / 100); a.use[0].forEach((v, i) => use[i] += v); }
const z = use.reduce((a, b) => a + b); console.log('held-out loss', loss.toFixed(3), 'top-1', acc.toFixed(3), 'chance loss', Math.log(11).toFixed(3), '| wins vs', DD.BOTS.map((k, i) => k + ' ' + w[i]).join(', '), '|', Array.from(use, (v, i) => DD.ACTIONS[i] + ' ' + (v / z * 100).toFixed(0)).join(', '));
