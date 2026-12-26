'use strict';
// The dummy's brain: a small neural net and the double deep Q-learning that trains it, in plain JavaScript.
// The offline trainer and the night-time worker in the browser both use this same file.
(function (DD) {
  const rng = (seed) => { // mulberry32
    let a = seed >>> 0 || 1;
    return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  };

  // Fully connected net, ReLU inside, linear out. Weights are stored by input column, so the many zeros in an
  // observation (and the many silent ReLUs) cost nothing.
  class Net {
    constructor(sizes, seed, buffer) {
      this.sizes = sizes.slice(); this.off = []; let n = 0;
      for (let l = 0; l + 1 < sizes.length; l++) { this.off.push(n); n += sizes[l] * sizes[l + 1] + sizes[l + 1]; }
      this.n = n;
      this.p = buffer ? new Float32Array(buffer, 0, n) : new Float32Array(n);
      this.acts = sizes.map((s) => new Float32Array(s));
      this.del = sizes.map((s) => new Float32Array(s));
      if (seed !== undefined && seed !== null) this.init(seed);
    }
    init(seed) {
      const r = rng(seed), g = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(6.2831853 * r());
      for (let l = 0; l < this.off.length; l++) {
        const I = this.sizes[l], O = this.sizes[l + 1], last = l === this.off.length - 1, sd = last ? 0.01 : Math.sqrt(2 / Math.min(I, 24));
        for (let k = 0; k < I * O; k++) this.p[this.off[l] + k] = g() * sd;
        for (let k = 0; k < O; k++) this.p[this.off[l] + I * O + k] = 0;
      }
      return this;
    }
    forward(x) {
      const L = this.off.length, p = this.p;
      let a = this.acts[0]; if (a !== x) a.set(x);
      for (let l = 0; l < L; l++) {
        const I = this.sizes[l], O = this.sizes[l + 1], o = this.off[l], y = this.acts[l + 1], b = o + I * O;
        for (let h = 0; h < O; h++) y[h] = p[b + h];
        for (let j = 0; j < I; j++) { const v = a[j]; if (v === 0) continue; const w = o + j * O; for (let h = 0; h < O; h++) y[h] += v * p[w + h]; }
        if (l < L - 1) for (let h = 0; h < O; h++) if (y[h] < 0) y[h] = 0;
        a = y;
      }
      return a;
    }
    // After forward(x): add the gradient of (dOut . output) to g
    backward(dOut, g) {
      const p = this.p; let d = dOut;
      for (let l = this.off.length - 1; l >= 0; l--) {
        const I = this.sizes[l], O = this.sizes[l + 1], o = this.off[l], a = this.acts[l], b = o + I * O, prev = this.del[l];
        for (let h = 0; h < O; h++) g[b + h] += d[h];
        for (let j = 0; j < I; j++) {
          const v = a[j]; if (v === 0) { prev[j] = 0; continue; }
          const w = o + j * O; let s = 0;
          for (let h = 0; h < O; h++) { const e = d[h]; g[w + h] += v * e; s += p[w + h] * e; }
          prev[j] = s;
        }
        d = prev;
      }
    }
    clone() { return new Net(this.sizes).copy(this); }
    copy(n) { this.p.set(n.p); return this; }
    lerp(n, k) { const a = this.p, b = n.p; for (let i = 0; i < a.length; i++) a[i] += (b[i] - a[i]) * k; return this; }
  }

  class Adam {
    constructor(n, lr) { this.m = new Float32Array(n); this.v = new Float32Array(n); this.t = 0; this.lr = lr; }
    step(p, g, scale, decay) {
      this.t++;
      const { m, v } = this, b1 = 0.9, b2 = 0.999, c1 = 1 - Math.pow(b1, this.t), c2 = 1 - Math.pow(b2, this.t), k = this.lr / c1, wd = decay ? this.lr * decay : 0;
      for (let i = 0; i < p.length; i++) {
        const e = g[i] * scale;
        if (e === 0 && m[i] === 0) continue;
        m[i] = b1 * m[i] + (1 - b1) * e; v[i] = b2 * v[i] + (1 - b2) * e * e;
        p[i] -= k * m[i] / (Math.sqrt(v[i] / c2) + 1e-5) + wd * p[i];
      }
    }
  }

  // Double DQN over "decisions" rather than frames: a move that locks you in for 60 frames is one long step.
  class Learner {
    constructor(net, opts) {
      const o = Object.assign({ lr: 5e-4, batch: 64, capacity: 40000, tau: 0.01, seed: 7, clip: 1 }, opts);
      this.o = o; this.net = net; this.target = net.clone(); this.adam = new Adam(net.n, o.lr); this.g = new Float32Array(net.n);
      const N = o.capacity, D = net.sizes[0];
      this.N = N; this.D = D; this.s = new Float32Array(N * D); this.s2 = new Float32Array(N * D);
      this.a = new Uint8Array(N); this.r = new Float32Array(N); this.d = new Float32Array(N);
      this.size = 0; this.head = 0; this.updates = 0; this.loss = 0; this.rand = rng(o.seed); this.out = new Float32Array(net.sizes[net.sizes.length - 1]);
    }
    // disc: gamma^k to bootstrap from s2, or 0 when the bout ended
    add(s, a, r, disc, s2) {
      const i = this.head; this.s.set(s, i * this.D); this.s2.set(s2, i * this.D); this.a[i] = a; this.r[i] = r; this.d[i] = disc;
      this.head = (i + 1) % this.N; if (this.size < this.N) this.size++;
    }
    train() {
      const { net, target, D, g, out, o } = this; if (this.size < o.batch * 4) return 0;
      g.fill(0); let loss = 0;
      for (let b = 0; b < o.batch; b++) {
        const i = (this.rand() * this.size) | 0; let y = this.r[i];
        if (this.d[i] > 0) {
          const x2 = this.s2.subarray(i * D, i * D + D), q = net.forward(x2); let m = 0;
          for (let k = 1; k < q.length; k++) if (q[k] > q[m]) m = k;
          y += this.d[i] * target.forward(x2)[m];
        }
        const q = net.forward(this.s.subarray(i * D, i * D + D)), e = q[this.a[i]] - y;
        loss += Math.abs(e); out.fill(0); out[this.a[i]] = Math.max(-o.clip, Math.min(o.clip, e));
        net.backward(out, g);
      }
      this.adam.step(net.p, g, 1 / o.batch); target.lerp(net, o.tau); this.updates++;
      return (this.loss += (loss / o.batch - this.loss) * 0.01);
    }
  }

  // Plays a net. eps: chance of a random action; temp: softmax temperature (0 = always its best idea).
  class Pilot {
    constructor(net, opts) { const o = opts || {}; this.net = net; this.eps = o.eps || 0; this.temp = o.temp || 0; this.rand = o.rand || Math.random; this.x = new Float32Array(DD.OBS); this.last = 0; this.q = new Float32Array(DD.NA); }
    act(sim, i) {
      sim.observe(i, this.x); const q = this.net.forward(this.x); this.q.set(q);
      if (this.eps > 0 && this.rand() < this.eps) return (this.last = (this.rand() * q.length) | 0);
      let m = 0; for (let k = 1; k < q.length; k++) if (q[k] > q[m]) m = k;
      if (this.temp > 0) {
        let z = 0; const top = q[m]; for (let k = 0; k < q.length; k++) z += Math.exp((q[k] - top) / this.temp);
        let u = this.rand() * z; for (let k = 0; k < q.length; k++) { u -= Math.exp((q[k] - top) / this.temp); if (u <= 0) { m = k; break; } }
      }
      return (this.last = m);
    }
  }

  const idleFor = (sim, i) => (sim.f[i].st === DD.S.GUARD ? DD.A.GUARD : DD.A.IDLE);

  // Runs bouts one tick (6 frames) at a time and hands finished decisions to each side's learner (or null).
  // pilots: anything with act(sim, i). Reward: damage given minus damage taken (a heavy hit = 1), plus or minus 1 for the bout.
  class Arena {
    constructor(p0, p1, l0, l1, opts) {
      const o = opts || {}; this.sim = new DD.Sim({ events: !!o.events }); this.pilots = [p0, p1]; this.learners = [l0, l1]; this.gamma = o.gamma || 0.97;
      this.pend = [0, 1].map(() => ({ on: false, s: new Float32Array(DD.OBS), a: 0, r: 0, g: 1 })); this.act = [0, 0]; this.hp = [0, 0]; this.x = new Float32Array(DD.OBS);
      this.bouts = 0; this.wins = [0, 0]; this.dealt = [0, 0]; this.start(o.reset);
    }
    start(reset) { this.sim.reset(reset); for (const p of this.pend) p.on = false; this.act[0] = this.act[1] = 0; this.hp[0] = this.sim.f[0].hp; this.hp[1] = this.sim.f[1].hp; }
    decide() { // called at the start of a tick
      const s = this.sim;
      for (let i = 0; i < 2; i++) {
        // Locked in a move: let go of the button, or the old choice would fire again when the move ends mid-tick
        if (!s.canAct(i)) { this.act[i] = DD.idleFor(s, i); continue; }
        const a = this.pilots[i].act(s, i), P = this.pend[i], L = this.learners[i];
        if (L) { s.observe(i, this.x); if (P.on) L.add(P.s, P.a, P.r, P.g, this.x); P.on = true; P.s.set(this.x); P.a = a; P.r = 0; P.g = 1; }
        this.act[i] = a;
      }
    }
    settle() { // called at the end of a tick; returns true when the bout ended
      const s = this.sim, d0 = this.hp[0] - s.f[0].hp, d1 = this.hp[1] - s.f[1].hp; this.hp[0] = s.f[0].hp; this.hp[1] = s.f[1].hp; this.dealt[0] += d1; this.dealt[1] += d0;
      for (let i = 0; i < 2; i++) { const P = this.pend[i]; if (!P.on) continue; P.r += P.g * ((i === 0 ? d1 - d0 : d0 - d1) / 4); P.g *= this.gamma; }
      if (!s.done) return false;
      for (let i = 0; i < 2; i++) { const P = this.pend[i], L = this.learners[i]; if (P.on && L) L.add(P.s, P.a, P.r + P.g * (s.winner === i ? 1 : s.winner === -1 ? 0 : -1), 0, P.s); P.on = false; }
      this.bouts++; if (s.winner >= 0) this.wins[s.winner]++;
      return true;
    }
    tick() { this.decide(); const s = this.sim; for (let k = 0; k < DD.C.TICK && !s.done; k++) s.step(this.act[0], this.act[1]); return this.settle(); }
    bout(reset) { this.start(reset); while (!this.tick()); return this.sim.winner; }
  }

  // Nets travel as text: 8 bits a weight, one scale per layer.
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function toB64(u) { let s = ''; for (let i = 0; i < u.length; i += 3) { const v = (u[i] << 16) | ((u[i + 1] || 0) << 8) | (u[i + 2] || 0); s += B64[v >> 18] + B64[(v >> 12) & 63] + (i + 1 < u.length ? B64[(v >> 6) & 63] : '') + (i + 2 < u.length ? B64[v & 63] : ''); } return s; }
  function fromB64(s) { const m = fromB64.m || (fromB64.m = Object.fromEntries([...B64].map((c, i) => [c, i]))), n = (s.length * 3) >> 2, u = new Uint8Array(n); let k = 0; for (let i = 0; i < s.length; i += 4) { const v = (m[s[i]] << 18) | (m[s[i + 1]] << 12) | ((m[s[i + 2]] || 0) << 6) | (m[s[i + 3]] || 0); if (k < n) u[k++] = v >> 16; if (k < n) u[k++] = (v >> 8) & 255; if (k < n) u[k++] = v & 255; } return u; }
  function encodeNet(net) {
    const q = new Uint8Array(net.n), scales = [];
    net.off.forEach((o, l) => { const e = l + 1 < net.off.length ? net.off[l + 1] : net.n; let m = 1e-9; for (let i = o; i < e; i++) m = Math.max(m, Math.abs(net.p[i])); scales.push(+m.toPrecision(6)); for (let i = o; i < e; i++) q[i] = Math.round((net.p[i] / m) * 127) + 128; });
    return net.sizes.join(',') + ';' + scales.join(',') + ';' + toB64(q);
  }
  function decodeNet(text) {
    const [a, b, c] = text.split(';'), net = new Net(a.split(',').map(Number)), sc = b.split(',').map(Number), q = fromB64(c);
    if (net.n > 200000 || q.length !== net.n) throw new Error('Not a dummy brain');
    net.off.forEach((o, l) => { const e = l + 1 < net.off.length ? net.off[l + 1] : net.n; for (let i = o; i < e; i++) net.p[i] = ((q[i] - 128) / 127) * sc[l]; });
    return net;
  }
  Object.assign(DD, { idleFor, rng, Net, Adam, Learner, Pilot, Arena, encodeNet, decodeNet });
})(globalThis.DD || (globalThis.DD = {}));
