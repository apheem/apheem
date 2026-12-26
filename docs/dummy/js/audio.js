'use strict';
// All the sound in the game, made from arithmetic: no samples, no files.
// Every drum, string, clack and whoosh is computed once into a small buffer (while the title screen idles), so while
// you fight each sound costs one buffer player, one gain and one panner. The music is written on the fly, a few
// notes ahead of the clock. Browser quirks live at the bottom; the Engine itself also runs on an OfflineAudioContext.
(function (DD) {
  const SR = 44100, TAU = Math.PI * 2, MAX_VOICES = 24;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const hold = (p, t) => { if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else p.cancelScheduledValues(t); };
  const pick = (a) => a[(Math.random() * a.length) | 0];

  // ---------------------------------------------------------------- raw material: tiny offline synthesis kit
  let seed = 7919;
  const noise = () => { seed = (seed * 1664525 + 1013904223) | 0; return seed / 2147483648; };
  const buf = (sec) => new Float32Array(Math.ceil(sec * SR));
  // A bank of ringing modes: [Hz, amplitude, seconds to die away by 60 dB]
  function modes(o, t0, list, g) {
    const s = (t0 * SR) | 0;
    for (const [f, a, d] of list) {
      const w = TAU * f / SR, r = Math.pow(10, -3 / (d * SR)), c = 2 * Math.cos(w) * r, r2 = r * r;
      let y1 = 0, y2 = -Math.sin(w) / r * a * g;
      const n = Math.min(o.length, s + ((d * 1.3 * SR) | 0));
      for (let i = s; i < n; i++) { const y = c * y1 - r2 * y2; y2 = y1; y1 = y; o[i] += y; }
    }
  }
  // A sine whose pitch falls from f0 to f1: the skin of a drum, or a drop
  function drop(o, t0, f0, f1, tau, d, g) {
    const s = (t0 * SR) | 0, n = Math.min(o.length, s + ((d * 1.3 * SR) | 0)), k = Math.pow(10, -3 / (d * SR)), q = Math.exp(-1 / (tau * SR));
    let ph = 0, e = g, m = 1;
    for (let i = s; i < n; i++) { ph += TAU * (f1 + (f0 - f1) * m) / SR; m *= q; o[i] += Math.sin(ph) * e; e *= k; }
  }
  // Filtered noise whose centre frequency and loudness follow curves of u = 0..1
  function air(o, t0, d, fr, q, env, g, kind) {
    const s = (t0 * SR) | 0, len = (d * SR) | 0;
    let a = 0, b = 0, G = 0, k = 1 / q, h = 0;
    for (let i = 0; i < len && s + i < o.length; i++) {
      if ((i & 31) === 0) { G = Math.tan(Math.PI * Math.min(16000, fr(i / len)) / SR); h = 1 / (1 + G * (G + k)); }
      const x = noise(), v3 = x - b, v1 = h * a + G * h * v3, v2 = b + G * v1;
      a = 2 * v1 - a; b = 2 * v2 - b;
      o[s + i] += (kind === 'lp' ? v2 : kind === 'hp' ? x - k * v1 - v2 : v1 * k) * env(i / len) * g;
    }
  }
  const burst = (p) => (u) => Math.pow(1 - u, p || 3);
  const hump = (at, p) => (u) => Math.pow(u < at ? Math.sin(u / at * Math.PI / 2) : Math.cos((u - at) / (1 - at) * Math.PI / 2), p || 2);
  function finish(o, drive, peak) {
    let m = 0;
    for (let i = 0; i < o.length; i++) m = Math.max(m, Math.abs(o[i]));
    const d = drive || 0, k = m ? 1 / m : 0, z = d ? 1 / Math.tanh(d) : 1, n = Math.min(o.length, 600);
    for (let i = 0; i < o.length; i++) o[i] = (d ? Math.tanh(o[i] * k * d) * z : o[i] * k) * (peak || 0.92);
    for (let i = 0; i < n; i++) o[o.length - 1 - i] *= i / n;
    return o;
  }

  // Bokken on bokken: two hardwood staves ring for a few hundredths of a second
  function staves(o, t0, g, len, f) {
    modes(o, t0, [[742 * f, 0.9, 0.22 * len], [1186 * f, 1, 0.18 * len], [1204 * f * 1.03, 0.6, 0.16 * len], [1722 * f, 0.75, 0.13 * len],
      [2410 * f, 0.55, 0.07 * len], [3380 * f, 0.25, 0.04 * len], [318 * f, 0.5, 0.09 * len]], g);
    air(o, t0, 0.012, () => 3200, 0.8, burst(2), 1.1 * g);
  }
  function splinters(o, t0, d, n, g) {
    for (let i = 0; i < n; i++) {
      const u = (noise() + 1) / 2, t = t0 + d * u * u, f = 700 + 1500 * Math.abs(noise());
      modes(o, t, [[f, 0.7, 0.035], [f * 1.63, 0.5, 0.025]], g * (1 - 0.7 * u));
      air(o, t, 0.008, () => f * 2, 1, burst(2), 0.9 * g * (1 - 0.7 * u));
    }
  }
  function skin(f, d, body, click, drive) {
    const o = buf(d * 1.25);
    drop(o, 0, f * 2.1, f, 0.022, d, 1);
    modes(o, 0, [[f * 1.59, 0.42, d * 0.5], [f * 2.14, 0.3, d * 0.36], [f * 2.65, 0.2, d * 0.26], [f * 3.6, 0.14, d * 0.16]], 1);
    air(o, 0, d * 0.35, (u) => f * 9 * (1 - 0.6 * u), 0.7, burst(4), body, 'lp');
    air(o, 0, 0.014, () => 2600, 0.8, burst(2), click);
    return finish(o, drive);
  }
  // Karplus-Strong string with a shamisen's slap on the skin. The period is a whole number of samples and the
  // leftover tuning error is taken out by playback speed.
  const STR0 = 36, STRSTEP = 4;
  function string(i) {
    const f = 440 * Math.pow(2, (STR0 + i * STRSTEP - 69) / 12), s = 0.34, N = Math.round(SR / f - s);
    const o = buf(1.5), n = o.length, d = clamp(1.9 - i * 0.09, 0.7, 1.9), g = Math.pow(10, -3 * N / (SR * d));
    const ex = new Float32Array(N + 1), bite = Math.max(2, Math.round(N * 0.13));
    let lp = 0;
    for (let k = 0; k < N; k++) { lp += 0.62 * (noise() - lp); ex[k] = lp; }
    for (let k = 0; k < n; k++) {
      const e = (k < N ? ex[k] : 0) - (k >= bite && k - bite < N ? ex[k - bite] : 0) * 0.85;
      const a = k >= N ? o[k - N] : 0, b = k > N ? o[k - N - 1] : 0;
      let y = e + g * ((1 - s) * a + s * b);
      if (y > 0.55) y -= (y - 0.55) * 0.18; // the string grazing the neck: a little "sawari" buzz
      o[k] = y;
    }
    const slap = buf(1.5);
    drop(slap, 0, 420, 210, 0.01, 0.07, 0.55); air(slap, 0, 0.018, () => 2400, 0.8, burst(3), 0.7);
    for (let k = 0; k < 4000; k++) o[k] += slap[k];
    return finish(o, 1.2);
  }
  const stringRate = (midi, i) => { const f = 440 * Math.pow(2, (STR0 + i * STRSTEP - 69) / 12), N = Math.round(SR / f - 0.34); return 440 * Math.pow(2, (midi - 69) / 12) * (N + 0.34) / SR; };

  const cache = {};
  const RECIPES = {
    // ---- the fight
    cut: (v) => { const o = buf(0.3); air(o, 0, 0.29, (u) => 700 + 2900 * Math.sin(Math.PI * Math.min(1, u * 1.15)), 2.2 + v * 0.3, hump(0.52, 3), 1); air(o, 0.05, 0.2, () => 5200, 0.7, hump(0.5, 4), 0.25); return finish(o); },
    heavy: () => { const o = buf(0.5); air(o, 0, 0.46, (u) => 260 + 1500 * Math.pow(1 - u, 1.6), 1.7, hump(0.16, 2), 1); air(o, 0, 0.4, (u) => 190 - 90 * u, 1.2, hump(0.15, 2), 1.3, 'lp'); air(o, 0, 0.2, () => 3400, 0.9, hump(0.2, 3), 0.35); return finish(o, 1.1); },
    air: () => { const o = buf(0.4); air(o, 0, 0.38, (u) => 3300 - 2500 * u, 2.6, hump(0.38, 2.4), 1); air(o, 0, 0.36, (u) => 1700 - 1300 * u, 2, hump(0.45, 2), 0.7); return finish(o); },
    creak: (v) => { // stick and slip, faster and faster, through the resonances of a wooden arm
      const o = buf(0.5); let t = 0.005;
      while (t < 0.45) {
        const u = t / 0.45, f = 1 + 0.75 * u;
        modes(o, t, [[430 * f, 0.7, 0.05], [790 * f, 1, 0.04], [1370 * f, 0.7, 0.03], [2240 * f, 0.35, 0.02]], (0.35 + 0.65 * u) * (0.8 + 0.2 * noise()));
        t += (1 / (34 + 120 * u * u)) * (1 + 0.28 * noise() + v * 0.05);
      }
      air(o, 0, 0.45, (u) => 300 + 900 * u, 4, (u) => u * u, 0.6); return finish(o, 1.4);
    },
    clack: (v) => { const o = buf(0.3); staves(o, 0, 1, 1, [1, 0.94, 1.07][v]); drop(o, 0, 330, 190, 0.012, 0.09, 0.6); return finish(o, 1.5); },
    clash: (v) => { const o = buf(0.5); staves(o, 0, 1, 1.7, v ? 0.86 : 0.9); staves(o, 0.021, 0.7, 1.4, 1.13); staves(o, 0.062, 0.25, 1, 1.3); drop(o, 0, 230, 105, 0.02, 0.2, 1.1); return finish(o, 1.9); },
    wood: (v) => { const o = buf(0.42); drop(o, 0, 175, 62, 0.028, 0.3, 1.5); modes(o, 0, [[266 + 20 * v, 0.7, 0.15], [545, 0.6, 0.1], [968 + 60 * v, 0.55, 0.07], [1530, 0.4, 0.05]], 1); air(o, 0, 0.03, () => 2100, 0.7, burst(3), 1.2); splinters(o, 0.004, 0.05, 4, 0.55); return finish(o, 1.9); },
    woodBig: (v) => { const o = buf(0.75); drop(o, 0, 190, 46, 0.04, 0.6, 1.9); modes(o, 0, [[205, 0.8, 0.24], [412, 0.7, 0.16], [760 + 50 * v, 0.6, 0.1], [1290, 0.5, 0.07]], 1); air(o, 0, 0.05, () => 1800, 0.6, burst(3), 1.5); splinters(o, 0.004, 0.16, 11, 0.7); return finish(o, 2.4); },
    body: (v) => { const o = buf(0.5); drop(o, 0, 135, 58, 0.03, 0.42, 1.5); modes(o, 0, [[92, 0.5, 0.35], [147, 0.4, 0.2]], 1); air(o, 0, 0.13, (u) => 900 - 600 * u + v * 60, 0.7, burst(2.5), 1.5, 'lp'); air(o, 0.002, 0.1, (u) => 1500 - 700 * u, 0.8, burst(1.6), 1.7); return finish(o, 1.9); },
    bodyBig: () => { const o = buf(0.85); drop(o, 0, 150, 43, 0.05, 0.75, 1.9); modes(o, 0, [[78, 0.6, 0.6], [124, 0.45, 0.35], [201, 0.3, 0.16]], 1); air(o, 0, 0.2, (u) => 1200 - 900 * u, 0.7, burst(2.5), 1.8, 'lp'); air(o, 0.002, 0.14, (u) => 1700 - 900 * u, 0.7, burst(1.6), 2); return finish(o, 2.4); },
    bell: () => { // the parry. Tuned to A5 and moved to the key of the day.
      const o = buf(2.5), f = 880;
      modes(o, 0, [[f, 0.7, 2.4], [f * 1.003, 0.5, 2.1], [f * 2.0, 0.65, 1.7], [f * 2.007, 0.4, 1.4], [f * 2.76, 0.5, 1.1], [f * 4.07, 0.42, 0.8], [f * 5.4, 0.34, 0.6], [f * 6.8, 0.25, 0.4], [f * 8.93, 0.18, 0.25], [f / 2, 0.22, 1.6]], 1);
      staves(o, 0, 0.45, 0.7, 1.35); air(o, 0, 0.03, () => 6500, 0.7, burst(2), 0.9); return finish(o, 1.1);
    },
    subdrop: () => { const o = buf(0.8); drop(o, 0, 170, 36, 0.11, 0.75, 1); modes(o, 0, [[88, 0.25, 0.3]], 1); return finish(o, 1.8); },
    crunch: () => { const o = buf(0.7); drop(o, 0, 160, 50, 0.04, 0.45, 1.6); splinters(o, 0, 0.3, 22, 0.8); air(o, 0, 0.16, (u) => 1500 - 900 * u, 0.7, (u) => Math.pow(1 - u, 2) * (0.6 + 0.4 * Math.sin(u * 95)), 1.6); staves(o, 0, 0.6, 1, 0.72); return finish(o, 2.6); },
    dash: (v) => { const o = buf(0.26); air(o, 0, 0.25, (u) => 500 + 1500 * Math.sin(Math.PI * u) + v * 100, 1.1, hump(0.25, 2), 1); air(o, 0, 0.14, () => 260, 0.9, burst(2), 0.9, 'lp'); return finish(o); },
    jump: () => { const o = buf(0.24); air(o, 0, 0.22, (u) => 420 + 900 * u, 1.2, hump(0.2, 2), 0.8); drop(o, 0, 120, 75, 0.02, 0.09, 0.8); return finish(o); },
    land: (v) => { const o = buf(0.36); drop(o, 0, 128, 68, 0.02, 0.2, 1.4); modes(o, 0.003, [[183 + 9 * v, 0.5, 0.13], [331, 0.35, 0.08], [596, 0.2, 0.05]], 1); air(o, 0, 0.05, () => 700, 0.7, burst(3), 0.8, 'lp'); return finish(o, 1.5); },
    set: () => { const o = buf(0.12); modes(o, 0, [[520, 0.6, 0.05], [1130, 0.4, 0.035]], 1); air(o, 0, 0.07, () => 1300, 0.8, burst(2), 0.5); return finish(o); },
    // ---- paper and buttons
    page: () => { const o = buf(0.42); air(o, 0, 0.4, (u) => 2400 + 2600 * u, 0.8, (u) => hump(0.3, 2)(u) * (0.55 + 0.45 * Math.sin(40 * u * u + 9 * u)), 1); air(o, 0.27, 0.1, () => 900, 0.8, burst(2), 0.9); return finish(o); },
    stamp: () => { const o = buf(0.55); drop(o, 0, 150, 66, 0.022, 0.28, 1.6); modes(o, 0, [[236, 0.6, 0.12], [470, 0.4, 0.07], [880, 0.25, 0.04]], 1); air(o, 0, 0.05, () => 1500, 0.6, burst(2), 1); air(o, 0.17, 0.12, (u) => 2200 + 1500 * u, 1, hump(0.3, 2), 0.16); return finish(o, 2); },
    tick: () => { const o = buf(0.07); modes(o, 0, [[1000, 0.8, 0.05], [2710, 0.35, 0.02]], 1); return finish(o); },
    // ---- the band
    odaiko: () => skin(61, 1.15, 1.6, 0.35, 2.3),
    chu: () => skin(98, 0.62, 1.3, 0.45, 2),
    ko: () => skin(156, 0.34, 1, 0.55, 1.7),
    shime: () => { const o = skin(352, 0.13, 0.9, 1, 1.5); return o; },
    rim: () => { const o = buf(0.13); modes(o, 0, [[455, 0.8, 0.08], [905, 1, 0.06], [1390, 0.5, 0.04]], 1); air(o, 0, 0.006, () => 2500, 0.8, burst(2), 0.8); return finish(o, 1.2); },
    block: () => { const o = buf(0.12); modes(o, 0, [[628, 1, 0.09], [1010, 0.5, 0.05], [1720, 0.25, 0.03]], 1); return finish(o); },
    clock: (v) => { const o = buf(0.12); modes(o, 0, v ? [[1240, 0.7, 0.05], [1985, 0.5, 0.03], [390, 0.5, 0.05]] : [[930, 0.8, 0.06], [1610, 0.5, 0.03], [310, 0.6, 0.07]], 1); modes(o, 0.028, [[2300, 0.3, 0.02]], 1); return finish(o); },
    ratchet: () => { const o = buf(0.4); for (let i = 0; i < 7; i++) modes(o, i * 0.045 + 0.002 * i * i, [[1480 + 60 * i, 0.5, 0.025], [2650, 0.3, 0.015]], 0.5 + 0.07 * i); return finish(o); },
    tine: (v) => { const f = [220, 440, 880][v], o = buf(1.5); modes(o, 0, [[f, 1, 1.4 - 0.25 * v], [f * 1.004, 0.25, 1.1], [f * 2.01, 0.12, 0.5], [f * 5.42, 0.22, 0.13], [f * 8.3, 0.08, 0.06]], 1); air(o, 0, 0.02, () => 700, 0.8, burst(2), 0.25); return finish(o); },
    breath: (v) => { const o = buf(4.6); air(o, 0, 4.5, (u) => (v ? 330 : 240) + 420 * Math.sin(Math.PI * u), 1.6, hump(0.55, 2), 1); air(o, 0, 4.5, (u) => 900 + 700 * Math.sin(Math.PI * u), 3, hump(0.6, 3), 0.3); return finish(o); },
    drone: () => { // eight seconds of D and A that loop without a seam: every partial is a whole number of eighths of a Hz
      const n = 22050 * 8, o = new Float32Array(n), P = [[73.375, 1, 0.1], [73.5, 0.5, 0.2], [110, 0.4, 0.5], [146.75, 0.55, 0.3], [147.125, 0.35, 0.7], [220.125, 0.3, 0.9], [293.625, 0.2, 0.2], [294, 0.16, 0.4], [440.25, 0.1, 0.6], [587.25, 0.05, 0.1]];
      for (const [f, a, ph] of P) {
        const F = Math.round(f * 8) / 8, w = TAU * F / 22050, c = 2 * Math.cos(w);
        let y1 = Math.sin(TAU * ph), y2 = Math.sin(TAU * ph - w);
        for (let i = 0; i < n; i++) { o[i] += y1 * a; const y = c * y1 - y2; y2 = y1; y1 = y; }
      }
      let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(o[i]));
      for (let i = 0; i < n; i++) o[i] = Math.tanh(o[i] / m * 1.6) * 0.9;
      return o;
    },
  };
  function wave(name, v) {
    const k = name + (v || 0);
    return cache[k] || (cache[k] = name === 'string' ? string(v || 0) : RECIPES[name](v || 0));
  }
  const PRELOAD = [['cut', 0], ['cut', 1], ['clack', 0], ['clack', 1], ['clack', 2], ['wood', 0], ['wood', 1], ['body', 0], ['body', 1], ['heavy'], ['air'], ['creak', 0], ['creak', 1],
    ['clash', 0], ['clash', 1], ['woodBig', 0], ['woodBig', 1], ['bodyBig'], ['bell'], ['subdrop'], ['crunch'], ['dash', 0], ['dash', 1], ['jump'], ['land', 0], ['land', 1], ['set'], ['page'], ['stamp'], ['tick'],
    ['odaiko'], ['chu'], ['ko'], ['shime'], ['rim'], ['block'], ['drone'], ['clock', 0], ['clock', 1], ['ratchet'], ['tine', 0], ['tine', 1], ['tine', 2], ['breath', 0], ['breath', 1]];
  for (let i = 0; i < 13; i++) PRELOAD.push(['string', i]);

  // ---------------------------------------------------------------- the score
  const HIRA = [0, 2, 3, 7, 8], IN = [0, 1, 5, 7, 8], INSEN = [0, 1, 5, 7, 10], KUMOI = [0, 2, 3, 7, 9], IWATO = [0, 1, 5, 6, 10];
  // The motif, in scale steps (5 = the root an octave up). A question and an answer. The dummy fumbles towards it all
  // night, then plays it at you in the morning.
  const _ = null;
  const MOTIF = [5, _, _, 4, 3, _, 2, _, 3, _, _, 1, 2, _, 0, _, /* answer */ 5, _, _, 6, 7, _, 5, _, 4, _, 3, _, 2, 1, 0, _];
  // One entry per day: key, scale, tempo, swing and drum parts. D/d big drum, m middle, h high, r rim, capitals louder.
  const DAYS = [
    { root: 50, sc: HIRA, bpm: 88, sw: 0.10, lo: ['D.......m.......', 'D.......m...m...'], hi: ['D..d..m.D.m...r.', 'D..d..m.D.m.m.mm'], sh: 'x...x...x...x.x.', bl: '....b.......b...' },
    { root: 48, sc: KUMOI, bpm: 95, sw: 0.16, lo: ['D.....d...m.....', 'D.....d...m..r..'], hi: ['D..r..D.m..r..m.', 'D..r..D.m.mhm.h.'], sh: 'x..xx..xx..xx.x.', bl: '..b...b...b...b.' },
    { root: 52, sc: INSEN, bpm: 102, sw: 0, lo: ['D..D......m.....', 'D..D......m.m...'], hi: ['D..D..m.r.m.D.r.', 'D..D..m.r.mhD.mm'], sh: 'x.xxx.xxx.xxx.xx', bl: 'b.....b.....b...' },
    { root: 47, sc: HIRA, bpm: 109, sw: 0.08, lo: ['D...m...D...m...', 'D...m...D...m.r.'], hi: ['D.r.M.rrD.d.M.r.', 'D.r.M.rrD.dhMhmh'], sh: 'X.x.X.xxX.x.X.xx', bl: '...b..b....b..b.' },
    { root: 53, sc: IN, bpm: 117, sw: 0, lo: ['D..m..D..m..D.m.', 'D..m..D..m..r.r.'], hi: ['D.hM.hD.hM.hD.M.', 'D.hM.hD.hM.hMhMh'], sh: 'X.xX.xX.xX.xX.x.', bl: 'b..b..b..b..b.b.' },
    { root: 49, sc: IWATO, bpm: 126, sw: 0, lo: ['D.d...D.d...m...', 'D.d...D.d...m.mm'], hi: ['D.dhm.D.dhm.MhD.', 'D.dhm.D.dhmhMMhh'], sh: 'XxxxXxxxXxxxXxxx', bl: 'b.b...b.b...b...' },
    { root: 50, sc: HIRA, bpm: 138, sw: 0, lo: ['D.dDm.d.D.dDm...', 'D.dDm.d.D.dDm.mm'], hi: ['DhdDmhd.DhdDMhrr', 'DhdDmhd.DhMhMMMM'], sh: 'XxxXxxXxXxxXxxXx', bl: 'b..b..b.b..b..b.' },
  ];

  // ---------------------------------------------------------------- the engine: a graph on any BaseAudioContext
  class Engine {
    constructor(ctx) {
      this.ctx = ctx; this.day = 1; this.voices = []; this.tracks = []; this.quiet = false; this.duckTo = 0; this.duckAt = 1; this.last = {}; this.creaks = [null, null]; this.bufs = {};
      const g = (v, to) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
      this.out = g(1, ctx.destination); // volume and mute, after the limiter
      const clip = ctx.createWaveShaper(), curve = new Float32Array(2049); // nothing gets past 0.95
      for (let i = 0; i < 2049; i++) { const x = (i - 1024) / 1024, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25)); }
      clip.curve = curve; clip.connect(this.out);
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -13; comp.knee.value = 9; comp.ratio.value = 7; comp.attack.value = 0.002; comp.release.value = 0.14;
      comp.connect(clip);
      const mix = this.mix = g(0.82, comp);
      const hall = ctx.createConvolver(); hall.buffer = this.hall(); const ret = g(0.9, mix); hall.connect(ret);
      const lp = (f) => { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = 0.4; return b; };
      const bus = (dry, wet) => { const n = g(1); if (dry) { const d = g(dry, mix); n.connect(d); } const w = g(wet, hall); n.connect(w); return n; };
      this.sfx = bus(1, 0.16); this.big = bus(1, 0.42); // big: parries, clashes and heavy blows light up the room
      this.far = g(1); const fl = lp(1500); this.far.connect(fl); fl.connect(bus(0.75, 0.55)); // heard through the hall window
      this.duckG = g(1); this.duckF = lp(15000); this.duckG.connect(this.duckF); this.duckF.connect(bus(1, 0.3));
    }
    // A wooden hall: a few early slaps off the walls, then a short tail that loses its brightness first
    hall() {
      const sr = this.ctx.sampleRate, n = (1.25 * sr) | 0, b = this.ctx.createBuffer(2, n, sr);
      for (let c = 0; c < 2; c++) {
        const d = b.getChannelData(c); let y = 0;
        for (let i = 0; i < n; i++) { const t = i / sr; y += (0.75 * Math.exp(-t * 3.4) + 0.07) * (noise() - y); d[i] = t < 0.012 ? 0 : y * Math.pow(10, -3 * t / 1.15) * Math.min(1, (t - 0.012) * 60); }
        for (const [t, a] of [[0.011, 0.8], [0.019, -0.6], [0.027, 0.5], [0.041, -0.42], [0.058, 0.3]]) d[((t + c * 0.0023) * sr) | 0] += a;
      }
      return b;
    }
    buffer(name, v) {
      const k = name + (v || 0);
      if (!this.bufs[k]) {
        const w = wave(name, v), b = this.ctx.createBuffer(1, w.length, name === 'drone' ? 22050 : SR);
        b.getChannelData(0).set(w); this.bufs[k] = b;
      }
      return this.bufs[k];
    }
    // Play one buffer. o: {v variant, g gain, r rate, pan, to node, dur seconds, pri 0..3, loop, tr track}
    voice(name, t, o) {
      if (this.quiet && !o.loop) return null;
      const ctx = this.ctx, b = this.buffer(name, o.v), r = o.r || 1, live = this.voices;
      t = Math.max(t, ctx.currentTime);
      for (let i = live.length - 1; i >= 0; i--) if (live[i].end <= t - 0.01) live.splice(i, 1);
      const pri = o.pri === undefined ? 2 : o.pri;
      if (live.length >= MAX_VOICES) { // full house: take the seat of the least important, oldest sound
        let w = null;
        for (const x of live) if (x.pri <= pri && x.pri < 3 && (!w || x.pri < w.pri || (x.pri === w.pri && x.t < w.t))) w = x;
        if (!w || (pri < 1)) return null;
        this.cut(w, t, 0.012); live.splice(live.indexOf(w), 1);
      }
      const s = ctx.createBufferSource(), g = ctx.createGain(); let p = null;
      s.buffer = b; s.playbackRate.value = r; g.gain.value = o.g; s.connect(g);
      if (o.pan && ctx.createStereoPanner) { p = ctx.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1); g.connect(p); p.connect(o.to); } else g.connect(o.to);
      let end = o.loop ? Infinity : t + b.duration / r;
      if (o.dur && t + o.dur < end) { end = t + o.dur; g.gain.setValueAtTime(o.g, Math.max(t, end - 0.06)); g.gain.linearRampToValueAtTime(0, end); }
      if (o.loop) s.loop = true;
      s.start(t); if (o.dur && !o.loop) s.stop(end + 0.01);
      const x = { s, g, t, end, pri, vol: o.g, tr: o.tr || null };
      s.onended = () => { try { s.disconnect(); g.disconnect(); if (p) p.disconnect(); } catch (e) { /* gone already */ } const i = live.indexOf(x); if (i >= 0) live.splice(i, 1); };
      live.push(x); return x;
    }
    cut(x, t, fade) {
      if (!x || x.end <= t) return;
      try { x.g.gain.cancelScheduledValues(t); x.g.gain.setTargetAtTime(0, t, fade / 3); x.s.stop(t + fade + 0.02); } catch (e) { /* already over */ }
      x.end = t + fade;
    }
    now() { return this.ctx.currentTime; }
    again(key, t, gap) { const l = this.last[key]; if (l !== undefined && t - l < gap && t >= l) return false; this.last[key] = t; return true; }

    // ---- things that happen in the fight
    event(e, vol, at) {
      const t = at === undefined ? this.now() : at, who = e.who === 1 ? 1 : 0, far = vol !== undefined && vol < 1, k = vol === undefined ? 1 : clamp(vol, 0, 1.5);
      if (k <= 0 || !this.again(e.type + who, t, 0.028)) return;
      const pan = e.type === 'end' ? 0 : clamp(((e.x || 0) - 450) / 450, -1, 1) * 0.65, sfx = far ? this.far : this.sfx, big = far ? this.far : this.big;
      const go = (name, v, g, o) => this.voice(name, t + ((o && o.at) || 0), { v, g: g * k * rnd(0.92, 1.05), r: ((o && o.r) || 1) * rnd(0.955, 1.045), pan, to: o && o.big ? big : sfx, pri: o && o.pri !== undefined ? o.pri : 2 });
      const v2 = (Math.random() * 2) | 0, low = who === 1 ? 0.93 : 1.03; // the dummy swings a slightly heavier stick
      switch (e.type) {
        case 'swing':
          if (e.extra === 'heavy') { this.creaks[who] = null; go('heavy', 0, 0.62, { r: low, pri: 1 }); } else if (e.extra === 'air') go('air', 0, 0.46, { r: low, pri: 1 });
          else go('cut', v2, 0.52, { r: low * rnd(0.94, 1.06), pri: 1 });
          break;
        case 'charge': this.creaks[who] = go('creak', v2, 0.46, { r: who === 1 ? 0.96 : 1.16 }); break;
        case 'guard': go('set', 0, 0.16, { pri: 1 }); break;
        case 'dash': go('dash', v2, 0.42, { pri: 1 }); break;
        case 'jump': go('jump', 0, 0.26, { pri: 1 }); break;
        case 'land': go('land', v2, 0.42, { pri: 1 }); break;
        case 'block': go('clack', (Math.random() * 3) | 0, 0.95, { pri: 3 }); if (!far) this.duck(0.09, t, 0.55); break;
        case 'clash': this.hush(t); go('clash', v2, 1, { big: true, pri: 3 }); if (!far) this.duck(0.14, t, 0.45); break;
        case 'hit': {
          this.cut(this.creaks[1 - who], t, 0.03); this.creaks[1 - who] = null;
          const hard = (e.extra || 2) >= 4; if (!far) this.duck(hard ? 0.16 : 0.09, t, hard ? 0.4 : 0.55);
          if (who === 0) go(hard ? 'woodBig' : 'wood', v2, hard ? 1 : 0.85, { big: hard, pri: 3 });
          else { go(hard ? 'bodyBig' : 'body', hard ? 0 : v2, hard ? 1 : 0.85, { big: hard, pri: 3 }); go('odaiko', 0, hard ? 0.6 : 0.32, { r: 0.92 }); }
          break;
        }
        case 'parry': {
          this.hush(t);
          const d = this.key(), semis = ((d.root - 57) % 12 + 12) % 12; // the bell rings the root of the day
          this.voice('bell', t, { g: 0.62 * k, r: Math.pow(2, (semis > 6 ? semis - 12 : semis) / 12) * rnd(0.996, 1.004), pan: pan * 0.6, to: big, pri: 3 });
          go('subdrop', 0, 0.75, { pri: 3 }); if (!far) this.duck(0.4, t);
          break;
        }
        case 'break': this.cut(this.creaks[1 - who], t, 0.03); go('crunch', 0, 1, { big: true, pri: 3 }); if (who === 1) go('odaiko', 0, 0.4, {}); if (!far) this.duck(0.2, t, 0.4); break;
        case 'end': go('odaiko', 0, 1, { big: true, pri: 3, r: 0.86 }); go('clash', 0, 0.5, { big: true, at: 0.012, r: 0.8 }); if (e.extra === 'ko') go('subdrop', 0, 0.7, { pri: 3 }); if (!far) this.duck(0.7, t); break;
        default: break;
      }
    }
    hush(t) { for (let i = 0; i < 2; i++) { this.cut(this.creaks[i], t, 0.03); this.creaks[i] = null; } }

    ui(name, val, at) {
      const t = at === undefined ? this.now() : at, d = this.key(), x = clamp(val === undefined || val !== val ? 0.5 : +val, 0, 1);
      const go = (n, v, g, r, dt, big) => this.voice(n, t + (dt || 0), { v, g, r: r * rnd(0.985, 1.015), to: big ? this.big : this.sfx, pri: 2 });
      switch (name) {
        case 'tap': go('block', 0, 0.42, 1.25); break;
        case 'back': go('block', 0, 0.4, 1.05); go('block', 0, 0.3, 0.8, 0.07); break;
        case 'page': go('page', 0, 0.34, rnd(0.93, 1.07)); break;
        case 'stamp': go('stamp', 0, 0.95, 1, 0, true); break;
        case 'start': go('odaiko', 0, 0.85, 1, 0, true); go('clash', 0, 0.42, 1.12, 0, true); for (let i = 0; i < 3; i++) this.pluck(d.root + 12 + this.deg(d, [0, 3, 5][i]), t + 0.05 + i * 0.075, 0.34, this.big, 2); break;
        case 'learn': // may be called dozens of times a second; keeps itself to 30
          if (!this.again('learn', t, 0.033)) return;
          this.voice('tick', t, { g: 0.14 + 0.06 * x, r: Math.pow(2, (d.root + this.deg(d, Math.round(x * 12)) - 60) / 12) * 1.05, pan: rnd(-0.4, 0.4), to: this.sfx, pri: 0 });
          break;
        default: break;
      }
    }
    // Dip the music. Blows dip it lightly by themselves (depth 0.55 or so); a hit-stop or a parry pulls it under water.
    duck(sec, at, depth) {
      const t = at === undefined ? this.now() : at, end = t + clamp(+sec || 0.2, 0.03, 4), to = depth || 0.3;
      if (t < this.duckTo && (to > this.duckAt || (to === this.duckAt && end <= this.duckTo))) return;
      this.duckTo = Math.max(end, this.duckTo); this.duckAt = to;
      for (const [p, lo, hi] of [[this.duckG.gain, to, 1], [this.duckF.frequency, 3000 * to, 15000]]) {
        hold(p, t); p.setTargetAtTime(lo, t, 0.018); p.setTargetAtTime(hi, this.duckTo, 0.13);
      }
    }

    // ---- music
    key() { return DAYS[this.day - 1]; }
    deg(d, i) { return d.sc[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5); }
    pluck(midi, t, g, to, pri, dur, tr, pan) {
      const i = clamp(Math.round((midi - STR0) / STRSTEP), 0, 12);
      return this.voice('string', t, { v: i, r: stringRate(midi, i), g, to, pri, dur, tr, pan });
    }
    tine(midi, t, g, tr, pan) { const v = midi < 63 ? 0 : midi < 75 ? 1 : 2; return this.voice('tine', t, { v, r: Math.pow(2, (midi - 57 - 12 * v) / 12), g, to: tr.g, pri: 1, tr, pan }); }

    music(name, intensity, at) {
      const t = at === undefined ? this.now() : at, cur = this.tracks[this.tracks.length - 1];
      const x = intensity === undefined || intensity !== intensity ? null : clamp(+intensity, 0, 1);
      if (cur && cur.on && cur.name === name) { if (x !== null) cur.want = x; return; }
      if (cur && cur.on) { // fade the old piece under the new one
        const f = name === 'win' || name === 'lose' ? 0.25 : 0.9;
        cur.on = false; cur.end = t + f; hold(cur.g.gain, t); cur.g.gain.setTargetAtTime(0, t, f / 4);
        for (const v of this.voices) if (v.tr === cur) { if (v.t > t + f) this.cut(v, t, 0.01); else if (v.end > cur.end) { try { v.s.stop(cur.end + 0.1); } catch (e) { /* ended */ } v.end = cur.end + 0.1; } }
      }
      if (!name || name === 'none' || !SONGS[name]) return;
      const g = this.ctx.createGain(), T = { name, g, on: true, want: x === null ? 0.3 : x, x: x === null ? 0.3 : x, step: 0, t: t + 0.06, end: Infinity, drone: null, dg: 0 };
      g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(SONGS[name].level, t + SONGS[name].fade); g.connect(this.duckG);
      T.drone = this.voice('drone', T.t, { g: 0, r: 1, to: g, loop: true, pri: 3, tr: T });
      this.tracks.push(T); if (SONGS[name].open) SONGS[name].open(this, T, T.t);
    }
    droneTo(T, vol, r, t) { // glide the drone to a loudness and a key
      const D = T.drone; if (!D || (Math.abs(D.vol - vol) < 0.004 && D.r === r)) return;
      D.g.gain.setTargetAtTime(vol, t, 0.8); if (D.r === undefined) D.s.playbackRate.setValueAtTime(r, t); else if (D.r !== r) D.s.playbackRate.setTargetAtTime(r, t, 0.3);
      D.vol = vol; D.r = r;
    }
    // Write every note that falls before `until`. If the clock ran on without us (a sleeping tab), skip what was missed.
    pump(until) {
      const now = this.now();
      for (let i = this.tracks.length - 1; i >= 0; i--) {
        const T = this.tracks[i];
        if (!T.on) { if (now > T.end + 0.3 && this.live) { if (T.drone) this.cut(T.drone, now, 0.01); try { T.g.disconnect(); } catch (e) { /* fine */ } this.tracks.splice(i, 1); } continue; }
        const S = SONGS[T.name];
        for (let n = 0; n < 400; n++) {
          const d = this.key(), sd = 60 / S.bpm(d, T.x) / S.div;
          if (T.t < now - 0.02) { const miss = Math.ceil((now + 0.03 - T.t) / sd); T.step += miss; T.t += miss * sd; }
          if (T.t >= until) break;
          T.x += (T.want - T.x) * (S.div === 4 ? 0.12 : 0.2);
          S.step(this, T, T.t, T.step, d, T.x, sd);
          T.step++; T.t += sd;
        }
      }
    }
  }

  // Each piece: loudness, fade in, steps per beat, tempo, and what to play on a step. x is the intensity, 0..1.
  const drRate = (d) => { const s = ((d.root - 50) % 12 + 12) % 12; return Math.pow(2, (s > 6 ? s - 12 : s) / 12); };
  const SONGS = {
    day: {
      level: 0.43, fade: 0.5, div: 4, bpm: (d, x) => d.bpm * (1 + 0.06 * x),
      step(E, T, t, n, d, x, sd) {
        const s = n & 15, bar = n >> 4, late = E.day / 7, sw = (n & 1) ? d.sw * sd : 0, to = T.g, h = () => rnd(0, 0.006);
        t += sw;
        if (s === 0) { E.droneTo(T, 0.2 + 0.14 * x, drRate(d), t); if (n) T.g.gain.setTargetAtTime(this.level * (1 - 0.24 * late * x), t, 0.4); } // the busier it gets, the more room it leaves for the swords
        const hit = (name, g, r, pan, dur) => E.voice(name, t + h(), { g: g * rnd(0.88, 1.06), r: (r || 1) * rnd(0.985, 1.015), pan, to, pri: 1, tr: T, dur });
        // big drums: a bare pulse that fills in as the bout tightens
        const full = x > 0.42 || (x > 0.25 && (bar & 3) === 3), part = (full ? d.hi : d.lo)[bar & 1], c = part[s];
        const roll = x > 0.55 && (bar & 7) === 7 && s >= 8;
        if (roll) hit(s < 12 ? 'chu' : 'ko', 0.3 + 0.05 * (s - 8), 1 + 0.02 * (s - 8), s & 1 ? 0.25 : -0.25);
        else if (c === 'D') hit('odaiko', 0.72 + 0.2 * x, 1, 0); else if (c === 'd') hit('odaiko', 0.4, 1.05, 0, 0.5);
        else if (c === 'm' || c === 'M') hit('chu', c === 'M' ? 0.62 : 0.44, 1, -0.22); else if (c === 'h') hit('ko', 0.34, 1, 0.24); else if (c === 'r') hit('rim', 0.24, 1, 0.3);
        if (x > 0.12 && d.bl[s] !== '.') hit('block', 0.12 + 0.08 * x, d.bl[s] === 'b' && s > 8 ? 0.84 : 1, 0.42);
        if (x > 0.34 && d.sh[s] !== '.') hit('shime', (d.sh[s] === 'X' ? 0.27 : 0.15) * (0.6 + 0.6 * x), 1, -0.4);
        // the string: the motif the dummy practised
        const gap = x < 0.3 && (bar & 3) > 1, p = (n >> 1) & 31, m = MOTIF[p], oct = d.root + 12;
        if (!(n & 1) && m !== _ && !gap) {
          const last = p === 0 || p === 16, g = (0.4 + 0.16 * x) * (last ? 1.15 : 1);
          E.pluck(oct + E.deg(d, m), t + h(), g, to, 1, sd * 7, T, 0.12);
          if (x > 0.68 && (p & 3) === 0) E.pluck(oct + 12 + E.deg(d, m), t + 0.012, g * 0.42, to, 1, sd * 5, T, 0.3);
          if (x > 0.5 && last) for (let i = 1; i < 3; i++) E.pluck(oct + E.deg(d, m), t + sd * (i === 1 ? 0.5 : 1), g * 0.5, to, 0, sd * 2, T, 0.12); // a stutter of the plectrum
        }
        // a low string digging in underneath, driving in the last days
        const bass = late > 0.6 ? 'x..x..x.x..x..x.' : 'x.....x...x.....';
        if (x > 0.38 && bass[s] === 'x') E.pluck(d.root - 12 + E.deg(d, s === 14 ? 1 : s === 6 && (bar & 1) ? 3 : 0), t, 0.36 + 0.12 * x, to, 1, sd * 3, T, -0.15);
        // running notes over the top when it is nearly decided
        if (x > 0.8 && (bar & 1) && (n & 1)) E.pluck(oct + 12 + E.deg(d, 4 - ((s >> 1) % 5)), t, 0.15 + 0.1 * late, to, 0, sd * 2, T, 0.36);
      },
    },
    night: {
      level: 0.66, fade: 1.6, div: 2, bpm: (d, x) => 58 + E_day(d) * 1.6 + 14 * x,
      step(E, T, t, n, d, x, sd) {
        const s = n & 15, bar = n >> 4, to = T.g, knows = x * x * (3 - 2 * x);
        if (s === 0) { E.droneTo(T, 0.13 + 0.05 * x, drRate(d) * 0.5 * 1.0, t); }
        // clockwork: wood ticking in the dark
        if (!(n & 1)) E.voice('clock', t, { v: (n >> 1) & 1, g: (s === 0 ? 0.2 : 0.13) * rnd(0.85, 1.1), r: rnd(0.985, 1.015), pan: (n & 2) ? 0.35 : -0.35, to, pri: 1, tr: T });
        else if (x > 0.35 && Math.random() < 0.55 * x) E.voice('clock', t, { v: 1, g: 0.05, r: 1.5, pan: 0.5, to, pri: 0, tr: T });
        if (s === 14 && (bar & 1) && Math.random() < 0.7) E.voice('ratchet', t, { g: 0.1, r: rnd(0.85, 1.05), pan: rnd(-0.6, 0.6), to, pri: 0, tr: T });
        // breathing: in, and out
        if (s === 0 || s === 8) E.voice('breath', t, { v: s ? 1 : 0, g: 0.24 * rnd(0.8, 1.1) * (s ? 0.75 : 1), r: rnd(0.92, 1.05), pan: s ? 0.3 : -0.3, to, pri: 1, tr: T });
        // the dummy, thinking: stray notes become the motif
        const m = MOTIF[n & 31], oct = d.root + 24;
        if (m !== _ && Math.random() < 0.12 + 1.1 * knows) {
          const slip = Math.random() > 0.25 + 0.85 * knows ? pick([-2, -1, 1, 2]) : 0, wob = (1 - knows) * rnd(0, 0.16);
          E.tine(oct + E.deg(d, m + slip) - (slip && Math.random() < 0.3 ? 12 : 0), t + wob, (0.24 + 0.2 * knows) * rnd(0.75, 1.05), T, slip ? rnd(-0.5, 0.5) : 0.05);
          if (knows > 0.75 && !slip) E.pluck(oct - 12 + E.deg(d, m), t + wob, 0.13 * knows, to, 0, sd * 3, T, -0.2); // it has found the string you will hear tomorrow
        } else if (Math.random() < 0.26 * (1 - knows)) E.tine(oct + E.deg(d, (Math.random() * 10 - 2) | 0), t + rnd(0, sd * 0.6), rnd(0.1, 0.26), T, rnd(-0.6, 0.6));
        // and a heartbeat, once it believes in itself
        if (x > 0.45 && (s === 0 || s === 1 || s === 8 || s === 9)) E.voice('odaiko', t, { g: (s & 1 ? 0.14 : 0.26) * x, r: 0.8, to, pri: 1, tr: T, dur: 0.6 });
      },
    },
    title: {
      level: 0.72, fade: 0.6, div: 2, bpm: () => 74,
      step(E, T, t, n, d, x) {
        const s = n & 63, to = T.g, m = MOTIF[s & 31], b = E.voice.bind(E);
        if ((n & 15) === 0) E.droneTo(T, 0.24, drRate(d), t);
        // a phrase, then room to breathe, then its answer
        const on = (s < 16) || (s >= 32 && s < 48), i = s < 32 ? s : s - 16, q = on ? MOTIF[i] : _;
        if (q !== _ && on) {
          E.pluck(d.root + 12 + E.deg(d, q), t + rnd(0, 0.012), (i % 16 === 0 ? 0.62 : 0.5) * rnd(0.92, 1.04), to, 2, 0, T, 0.08);
          if (i % 16 === 0 || i % 16 === 14) E.pluck(d.root + E.deg(d, i % 16 ? 0 : 0), t, 0.42, to, 2, 0, T, -0.15);
        }
        if (s === 0 || s === 32) b('odaiko', t, { g: 0.9, to, pri: 2, tr: T });
        if (s === 14 || s === 46) b('odaiko', t, { g: 0.5, r: 1.04, to, pri: 2, tr: T });
        // wooden clappers, speeding up, the way a curtain opens
        if (s === 54) for (let k = 0, dt = 0, gp = 0.42; k < 11; k++, dt += gp, gp *= 0.82) b('block', t + dt, { g: 0.09 + 0.013 * k, r: 1.12, pan: 0.35, to, pri: 1, tr: T });
        if (s === 22 || s === 26) b('chu', t, { g: 0.24, to, pri: 1, tr: T, pan: -0.3 });
        if ((s & 31) === 18) b('breath', t, { v: 1, g: 0.1, to, pri: 0, tr: T });
        if (x > 0.5 && m !== _ && !on && (s & 1) === 0) E.tine(d.root + 24 + E.deg(d, m), t, 0.1, T, -0.4);
      },
    },
    win: {
      level: 0.8, fade: 0.02, div: 2, bpm: () => 72,
      open(E, T, t) {
        const d = E.key(), to = T.g;
        E.voice('odaiko', t, { g: 0.9, to, pri: 2, tr: T });
        for (let i = 0; i < 6; i++) { E.pluck(d.root + 12 + E.deg(d, i), t + 0.1 + i * 0.075, 0.4 + 0.04 * i, to, 2, 0.5, T, -0.3 + 0.12 * i); E.voice('chu', t + 0.1 + i * 0.075, { g: 0.2 + 0.05 * i, r: 1 + 0.03 * i, to, pri: 1, tr: T }); }
        const e = t + 0.62; // an open fifth, no third: a victory, not a party
        for (const [k, g] of [[0, 0.5], [7, 0.45], [12, 0.6], [19, 0.35], [24, 0.35]]) E.pluck(d.root + k, e + k * 0.0015, g, to, 2, 0, T, (k - 12) / 40);
        E.voice('odaiko', e, { g: 1, to, pri: 2, tr: T }); const s = ((d.root - 57) % 12 + 12) % 12;
        E.voice('bell', e, { g: 0.26, r: Math.pow(2, (s > 6 ? s - 12 : s) / 12), to, pri: 2, tr: T }); E.voice('odaiko', e + 0.42, { g: 0.55, to, pri: 2, tr: T });
        T.t = e + 1.7;
      },
      step(E, T, t, n, d) {
        const m = MOTIF[16 + (n & 15)], rest = (n >> 4) & 1;
        if ((n & 15) === 0) E.droneTo(T, 0.15, drRate(d), t);
        if (m !== _ && !rest) E.tine(d.root + 24 + E.deg(d, m), t, 0.17 * rnd(0.85, 1.05), T, 0.15);
        if (rest && (n & 15) === 4) E.pluck(d.root + 7, t, 0.16, T.g, 1, 0, T, -0.2);
        if (rest && (n & 15) === 8) E.pluck(d.root + 12, t, 0.18, T.g, 1, 0, T, 0.2);
      },
    },
    lose: {
      level: 0.8, fade: 0.02, div: 2, bpm: () => 54,
      open(E, T, t) {
        const d = E.key(), to = T.g; let u = t + 0.12;
        E.voice('odaiko', t, { g: 0.95, r: 0.88, to, pri: 2, tr: T });
        [5, 4, 3, 2, 1].forEach((k, i) => { E.pluck(d.root + 12 + E.deg(d, k), u, 0.52 - 0.04 * i, to, 2, 0, T, 0.2 - 0.1 * i); u += 0.2 + 0.06 * i; });
        u += 0.12;
        E.pluck(d.root, u, 0.6, to, 2, 0, T, 0); E.pluck(d.root - 12, u + 0.01, 0.55, to, 2, 0, T, 0); E.voice('odaiko', u, { g: 0.8, r: 0.78, to, pri: 2, tr: T });
        E.voice('breath', u, { g: 0.2, r: 0.8, to, pri: 1, tr: T }); T.t = u + 1.8;
      },
      step(E, T, t, n, d) { // the hall is dark; something in it is still ticking
        const s = n & 15;
        if (s === 0) E.droneTo(T, 0.17, drRate(d) * 0.75, t);
        if ((n & 3) === 0) E.voice('clock', t, { v: (n >> 2) & 1, g: 0.09, r: 0.9, pan: 0.3, to: T.g, pri: 1, tr: T });
        if (s === 2 || s === 7) E.pluck(d.root + (s === 2 ? E.deg(d, 1) : 0), t, 0.17, T.g, 1, 0, T, -0.2);
        if (s === 10) E.voice('breath', t, { v: 0, g: 0.13, r: 0.85, to: T.g, pri: 1, tr: T });
      },
    },
  };
  function E_day(d) { return DAYS.indexOf(d); }

  // ---------------------------------------------------------------- the browser side
  let E = null, timer = 0, dead = false, asked = -1e9, want = { name: 'none', x: undefined }, vol = 1, day = 1;
  const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const safe = (fn) => (...a) => { try { return fn(...a); } catch (err) { if (A.debug) throw err; return undefined; } };
  const hidden = () => typeof document !== 'undefined' && document.hidden;
  // Sounds asked for while the context sleeps would all go off at once when it wakes, so only let them through while it runs
  const awake = () => E && !A.muted && (E.ctx.state === 'running' || clock() - asked < 400);
  function level() { if (!E) return; const g = E.out.gain, t = E.now(); g.cancelScheduledValues(t); g.setTargetAtTime(A.muted ? 0 : Math.pow(vol, 1.5), t, 0.03); E.quiet = A.muted; }
  function wake() { if (E && E.ctx.state !== 'running' && E.ctx.state !== 'closed') { const p = E.ctx.resume(); if (p && p.catch) p.catch(() => {}); } }

  const A = DD.audio = {
    muted: false, debug: false,
    unlock: safe(() => {
      if (dead) return;
      if (!E) {
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AC) { dead = true; return; }
        let ctx; try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { try { ctx = new AC(); } catch (e2) { dead = true; return; } }
        try { E = new Engine(ctx); } catch (e) { dead = true; E = null; return; }
        E.live = true; E.day = day; asked = clock();
        const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0); // wakes older iPhones
        level(); wake();
        timer = setInterval(() => { try { if (E.ctx.state === 'running') E.pump(E.now() + 0.15); } catch (e) { if (A.debug) throw e; } }, 50);
        if (want.name !== 'none') E.music(want.name, want.x);
      } else if (E.ctx.state !== 'running' && !hidden()) { if (clock() - asked > 1000) asked = clock(); wake(); }
    }),
    // vol (optional) under 1 plays the sound as if through the hall window, for the practice bouts at night
    event: safe((e, v) => { if (e && awake()) E.event(e, v); }),
    ui: safe((name, v) => { if (awake()) E.ui(name, v); }),
    music: safe((name, x) => { want = { name: name || 'none', x: x === undefined && want.name === name ? want.x : x }; if (E) E.music(want.name, x); }),
    setDay: safe((n) => { day = clamp(Math.round(+n) || 1, 1, 7); if (E) E.day = day; }),
    setMuted: safe((b) => { A.muted = !!b; level(); }),
    setVolume: safe((v) => { vol = clamp(+v || 0, 0, 1); level(); }),
    duck: safe((sec) => { if (E && E.ctx.state === 'running') E.duck(sec); }),
    _Engine: Engine, _recipes: PRELOAD, _wave: wave, _state: () => E && { ctx: E.ctx.state, voices: E.voices.length, tracks: E.tracks.length, song: E.tracks.map((t) => t.name + ':' + t.step) },
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', safe(() => {
      if (!E) return;
      if (document.hidden) { const p = E.ctx.suspend(); if (p && p.catch) p.catch(() => {}); } else wake();
    }));
    // Compute the buffers a little at a time while nobody is waiting for them
    let i = 0;
    const idle = globalThis.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 400 }) : (f) => setTimeout(f, 24);
    const more = () => { try { const t = clock(); while (i < PRELOAD.length && clock() - t < 6) { wave(PRELOAD[i][0], PRELOAD[i][1]); i++; } } catch (e) { i = PRELOAD.length; } if (i < PRELOAD.length) idle(more); };
    idle(more);
  }
})(globalThis.DD || (globalThis.DD = {}));
