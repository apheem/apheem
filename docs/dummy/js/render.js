'use strict';
// The stage: a cut-paper, screen-printed fencing hall with two procedurally animated sword fighters. Canvas 2D only.
// World units match the sim (x 0..900, y up from the floor). Everything here is for the eye: nothing feeds back.
(function (DD) {
  const S = DD.S, C = DD.C, TAU = Math.PI * 2, PI = Math.PI;
  const INK = '#17110f', BONE = '#f3e6cf', STRAW = '#e9b44c', VERM = '#e2421f';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  let seed = 7; const srnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  // ---------------------------------------------------------------- the hall, day by day
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const blend = (a, b, t) => { const p = hex(a), q = hex(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const DAYS = [null,
    { wall: '#ea6038', dot: '#dc4a26', sky: '#fbd9a5', sun: '#e2421f', sx: -62, sy: -58, sr: 46, far: '#e79a63', near: '#8d3a22', fa: '#c98a4b', fb: '#bd7c40', line: '#7b4a24', pool: '#eebb78', shade: '#6d3a1f', rim: '#ffd9a0', fx: 'dust' },
    { wall: '#e2421f', dot: '#cf3414', sky: '#f3e6cf', sun: '#e9b44c', sx: -18, sy: 22, sr: 54, far: '#e2b678', near: '#7b2d18', fa: '#c4843f', fb: '#b67638', line: '#74431f', pool: '#ecc07c', shade: '#66361b', rim: '#ffe3b4', fx: 'dust' },
    { wall: '#dd4d1b', dot: '#c93d10', sky: '#e9b44c', sun: '#f3e6cf', sx: 38, sy: 40, sr: 44, far: '#cf7f2e', near: '#6d2a14', fa: '#c07c38', fb: '#b27031', line: '#6d3e1b', pool: '#eab35f', shade: '#5f3118', rim: '#ffe0a0', fx: 'leaves' },
    { wall: '#b93b26', dot: '#a62f1c', sky: '#8fa5a3', sun: '#c9d2c6', sx: 30, sy: 46, sr: 34, far: '#6d8583', near: '#2f4547', fa: '#98683d', fb: '#8c5d34', line: '#543219', pool: '#b58f63', shade: '#472716', rim: '#dfe6d6', fx: 'rain' },
    { wall: '#8c2b22', dot: '#772017', sky: '#2d4450', sun: '#51707a', sx: -40, sy: 44, sr: 50, far: '#1f3340', near: '#101c22', fa: '#7a4f30', fb: '#6e4528', line: '#3b2213', pool: '#94704e', shade: '#301a10', rim: '#cfe0dc', fx: 'storm' },
    { wall: '#cd4630', dot: '#b93822', sky: '#e6ecE6', sun: '#ffffff', sx: 24, sy: 30, sr: 40, far: '#bfcfcd', near: '#5f7d80', fa: '#b98a5e', fb: '#ad7d52', line: '#6f482b', pool: '#ecdcc0', shade: '#5b3823', rim: '#ffffff', fx: 'snow' },
    { wall: '#b5170f', dot: '#8f0e0a', sky: '#e9b44c', sun: '#d3200f', sx: 6, sy: -34, sr: 84, far: '#a8431c', near: '#17110f', fa: '#8f4220', fb: '#81391a', line: '#3f170b', pool: '#e07a2c', shade: '#330f08', rim: '#ffc763', fx: 'embers' }];
  const NIGHT = { wall: '#0f3b44', dot: '#0a2f38', sky: '#17606a', sun: '#f3e6cf', sx: 34, sy: 34, sr: 40, far: '#0f4a54', near: '#07222a', fa: '#22403f', fb: '#1c3838', line: '#0b2226', pool: '#b8743a', shade: '#1c1512', rim: '#ffc878', fx: 'motes', night: true };

  for (const d of DAYS.concat(NIGHT)) if (d) { // ghosts of a dash: the wall colour printed over with the fighter's
    d.g0 = [.72, .5, .3, .14].map((k) => blend(d.wall, d.night ? '#5fb3b0' : INK, k * (d.night ? .8 : 1))); d.g1 = [.8, .56, .34, .16].map((k) => blend(d.wall, STRAW, k)); d.rack = blend(d.wall, INK, d.night ? .1 : .34);
  }
  const WF = 0.82, EYE = 150, WY = EYE * (1 - WF); // back wall scale, eye height, wall foot in world units
  const WINX = 450, WINY = 186, WINR = 138;
  // Backdrop layouts: texture extent (x, w, h) and pixels per unit; window height and size; the main beam; banner posts.
  const LAY = {
    wide: { x: -190, w: 1280, h: 760, s: 1.6, wy: 186, wk: 1, beam: 398, ban: [[-34, 0], [230, 1], [670, 1], [934, 0]] },
    tall: { x: -190, w: 1280, h: 1540, s: 1.15, wy: 286, wk: 1.55, beam: 578, ban: [[-34, 0], [184, 1], [716, 1], [934, 0]] },
    dark: { x: -400, w: 1700, h: 760, s: 1.35, wy: 186, wk: 1, beam: 398, ban: [[934, 0]] }, // night on a wide canvas, with text at both sides
    title: { x: -400, w: 1700, h: 900, s: 1.3, wy: 122, wk: 1, beam: 0, ban: [] }, // a moon gate in a bare wall
  };

  function star(g, x, y, n, r0, r1, rot) {
    g.beginPath();
    for (let i = 0; i < n * 2; i++) { const a = rot + i * PI / n, r = i & 1 ? r0 : r1; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r); }
    g.closePath();
  }
  function paintWall(cv, d, L) {
    const TX0 = L.x, TW = L.w, TH = L.h, TS = L.s, B = L.beam, bare = !B, WYY = L.wy;
    cv.width = TW * TS; cv.height = TH * TS;
    const g = cv.getContext('2d');
    seed = 11;
    g.setTransform(TS, 0, 0, -TS, -TX0 * TS, TH * TS); // y up, like the world
    g.fillStyle = d.wall; g.fillRect(TX0, 0, TW, TH);
    // light falling off the window in flat steps, then a halftone
    if (d.night) {
      g.fillStyle = '#134751'; g.beginPath(); g.arc(WINX, WYY, 330 * L.wk, 0, TAU); g.fill();
      g.fillStyle = '#18555f'; g.beginPath(); g.arc(WINX, WYY, 232 * L.wk, 0, TAU); g.fill();
    }
    g.fillStyle = d.dot; g.beginPath();
    for (let j = 0; j * 9 < TH; j++) for (let i = 0; i * 9 < TW; i++) {
      const x = TX0 + i * 9 + (j & 1 ? 4.5 : 0), y = j * 9, q = Math.hypot(x - WINX, (y - WYY) * 1.05) / L.wk;
      if (bare) continue;
      const r = clamp((q - 190) / 330, 0, 1) * 5.4 * (d.night ? .8 : 1);
      if (r > .5) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }
    }
    g.fill();
    // the round window
    g.save(); g.translate(WINX, WYY); g.scale(L.wk, L.wk); g.translate(-WINX, -WINY); g.save();
    g.fillStyle = INK; g.beginPath(); g.arc(WINX, WINY, WINR + 13, 0, TAU); g.fill();
    g.fillStyle = d.night ? '#0a2830' : BONE; g.beginPath(); g.arc(WINX, WINY, WINR + 5, 0, TAU); g.fill();
    g.fillStyle = INK; g.beginPath(); g.arc(WINX, WINY, WINR + 1, 0, TAU); g.fill();
    g.beginPath(); g.arc(WINX, WINY, WINR, 0, TAU); g.clip();
    g.fillStyle = d.sky; g.fillRect(WINX - WINR, WINY - WINR, WINR * 2, WINR * 2);
    g.fillStyle = d.sun; g.beginPath(); g.arc(WINX + d.sx, WINY + d.sy, d.sr, 0, TAU); g.fill();
    if (d.night) { g.fillStyle = '#dccfae'; for (const [x, y, r] of [[-12, 8, 8], [10, -10, 6], [14, 14, 4]]) { g.beginPath(); g.arc(WINX + d.sx + x, WINY + d.sy + y, r, 0, TAU); g.fill(); } }
    g.fillStyle = d.sky; // flat cloud bars biting the disc
    for (const [x, y, w] of [[-30, -14, 70], [26, -24, 60], [-6, 18, 34]]) { const bx = WINX + d.sx + x, by = WINY + d.sy + y; g.beginPath(); g.roundRect(bx - w / 2, by, w, 4.5, 2.2); g.fill(); }
    const hill = (c, base, pts) => { g.fillStyle = c; g.beginPath(); g.moveTo(WINX - 160, WINY - 160); for (let i = 0; i < pts.length; i += 2) g.lineTo(WINX + pts[i], WINY + base + pts[i + 1]); g.lineTo(WINX + 160, WINY - 160); g.fill(); };
    hill(d.far, -66, [-160, 10, -110, 34, -72, 8, -30, 40, 12, 4, 60, 44, 104, 14, 160, 30]);
    hill(d.near, -96, [-160, 26, -96, 12, -40, 20, 20, 2, 70, 14, 120, 4, 160, 18]);
    // a pine, cut from paper
    g.fillStyle = d.near; g.beginPath(); g.moveTo(WINX + 92, WINY - 100); g.lineTo(WINX + 98, WINY + 34); g.lineTo(WINX + 104, WINY - 100); g.fill();
    for (let i = 0; i < 4; i++) { const y = WINY - 62 + i * 25, w = 44 - i * 8; g.beginPath(); g.moveTo(WINX + 98 - w, y); g.quadraticCurveTo(WINX + 98, y + 9, WINX + 98 + w * .8, y + 2); g.lineTo(WINX + 99, y + 31); g.fill(); }
    g.restore();
    g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); // lattice
    for (const k of [-.36, .36]) { const h = Math.sqrt(1 - k * k) * WINR; g.moveTo(WINX + k * WINR, WINY - h); g.lineTo(WINX + k * WINR, WINY + h); }
    { const k = -.52, h = Math.sqrt(1 - k * k) * WINR; g.moveTo(WINX - h, WINY + k * WINR); g.lineTo(WINX + h, WINY + k * WINR); }
    g.stroke();
    g.restore();
    // pillars, beams, and on tall canvases a high row of paper windows
    const posts = [-314, -150, 118, 756, 1024, 1188];
    if (!bare) {
      if (TH > 1000) for (let i = 0; i < 9; i++) { const x = -190 + i * 160 - 5, y = B + 176; g.fillStyle = INK; g.fillRect(x, y, 106, 150); g.fillStyle = d.sky; for (let q = 0; q < 6; q++) g.fillRect(x + 7 + (q % 2) * 48, y + 7 + (q / 2 | 0) * 47, 44, 42); }
      g.fillStyle = INK;
      for (const x of posts) g.fillRect(x, 0, 26, TH);
      g.fillRect(TX0, B, TW, 24); g.fillRect(TX0, B + 102, TW, 12); g.fillRect(TX0, B + 392, TW, 26); g.fillRect(TX0, B + 700, TW, 26);
      g.fillStyle = d.night ? '#1d5a63' : d.dot; for (const x of posts) g.fillRect(x + (x < 450 ? 23 : 0), 0, 3, TH);
      for (let i = 0; i < 21; i++) { g.fillStyle = d.night ? '#0a2830' : d.shade; g.fillRect(TX0 + 24 + i * 84, B + 32, 16, 62); }
    }
    // sword racks between the pillars
    const wood = d.night ? '#2b6f76' : d.rack, dark = INK;
    for (const [rx, n] of bare ? [] : TH > 1000 ? [[-104, 3], [800, 4]] : TX0 < -300 ? [[610, 4], [800, 4]] : [[-104, 3], [170, 4], [610, 4], [800, 4]]) {
      const w = rx === 170 || rx === 610 ? 118 : 200;
      g.fillStyle = dark; g.fillRect(rx + 8, 34, 8, 122); g.fillRect(rx + w - 16, 34, 8, 122);
      for (let i = 0; i < n; i++) {
        const y = 52 + i * 27, off = (srnd() - .5) * 10, L = w - 4;
        g.fillStyle = dark; g.beginPath(); g.moveTo(rx + off - 2, y - 5); g.quadraticCurveTo(rx + L * .5, y + 6, rx + L + off + 3, y - 1); g.lineTo(rx + L + off, y + 6); g.quadraticCurveTo(rx + L * .5, y + 13, rx + off - 2, y + 3); g.fill();
        g.fillStyle = i === 2 && n === 4 ? (d.night ? '#8a5a30' : '#e8b877') : wood;
        g.beginPath(); g.moveTo(rx + off, y - 3); g.quadraticCurveTo(rx + L * .5, y + 8, rx + L + off, y); g.lineTo(rx + L + off - 2, y + 4); g.quadraticCurveTo(rx + L * .5, y + 11, rx + off, y + 1); g.fill();
        g.fillStyle = dark; g.fillRect(rx + off + 26, y - 5, 4, 14);
      }
    }
    // skirting board
    const gate = bare ? Math.sqrt((WINR + 13) ** 2 - WYY * WYY) : 0;
    for (const [x0, x1] of bare ? [[TX0, WINX - gate], [WINX + gate, TX0 + TW]] : [[TX0, TX0 + TW]]) { g.fillStyle = INK; g.fillRect(x0, 0, x1 - x0, 15); g.fillStyle = d.night ? '#1d5a63' : d.shade; g.fillRect(x0, 15, x1 - x0, 4); }
    if (bare) return;
    // ink that missed: tiny flecks of paper showing through
    g.fillStyle = d.night ? 'rgba(120,190,190,.10)' : 'rgba(243,230,207,.20)'; g.beginPath();
    for (let i = 0; i < 900; i++) { const x = TX0 + srnd() * TW, y = srnd() * TH, r = .3 + srnd() * srnd() * 1.6; g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }
    g.fill();
  }

  // ---------------------------------------------------------------- poses
  // channels: hip x,y, lean, head, sword hand x,y, sword angle, off hand x,y, two-handed, front foot x,y, back foot x,y
  const N = 14, HX = 0, HY = 1, LN = 2, HD = 3, MX = 4, MY = 5, SA = 6, OX = 7, OY = 8, TWO = 9, FX = 10, FY = 11, BX = 12, BY = 13;
  const P = (o) => Float32Array.from([o.h ? o.h[0] : 0, o.h ? o.h[1] : 51, o.l ?? .1, o.d ?? 0, o.m ? o.m[0] : 25, o.m ? o.m[1] : 60, o.s ?? .42, o.o ? o.o[0] : -10, o.o ? o.o[1] : 46, o.o ? 0 : 1, o.f ? o.f[0] : 19, o.f ? o.f[1] : 0, o.b ? o.b[0] : -20, o.b ? o.b[1] : 0]);
  const PO = {
    idle: P({}),
    walk: P({ h: [2, 51], l: .17, m: [27, 62], s: .62 }),
    guard: P({ h: [-3, 47], l: .06, d: .05, m: [32, 60], s: 1.52, f: [21, 0], b: [-25, 0] }),
    guardIn: P({ h: [3, 45], l: .16, d: .05, m: [40, 64], s: 1.42, f: [24, 0], b: [-20, 0] }),
    cutUp: P({ h: [-5, 49], l: -.2, d: .1, m: [-3, 110], s: 2.45, f: [20, 7], b: [-18, 0] }),
    cutA: P({ h: [6, 47], l: .16, d: 0, m: [28, 100], s: 1.15, f: [30, 3], b: [-20, 0] }),
    cutB: P({ h: [12, 43], l: .34, d: -.1, m: [43, 78], s: .08, f: [33, 0], b: [-22, 0] }),
    cutC: P({ h: [14, 40], l: .48, d: -.2, m: [42, 52], s: -.62, f: [33, 0], b: [-22, 1] }),
    cutD: P({ h: [12, 40], l: .44, d: -.2, m: [35, 46], s: -.78, f: [32, 0], b: [-21, 1] }),
    hvA: P({ h: [-8, 42], l: -.08, d: .1, m: [-6, 98], s: .5, o: [26, 78], f: [18, 2], b: [-22, 0] }),
    hvB: P({ h: [-15, 36], l: -.2, d: .25, m: [-19, 104], s: .1, o: [22, 78], f: [22, 0], b: [-32, 0] }),
    hvC: P({ h: [-19, 33], l: -.26, d: .3, m: [-25, 101], s: .04, o: [18, 76], f: [20, 8], b: [-36, 0] }),
    hvD: P({ h: [8, 37], l: .4, d: -.2, m: [44, 80], s: .03, o: [-14, 62], f: [44, 6], b: [-24, 0] }),
    hvE: P({ h: [16, 32], l: .62, d: -.4, m: [71, 66], s: -.03, o: [-22, 66], f: [48, 0], b: [-28, 0] }),
    hvF: P({ h: [13, 34], l: .5, d: -.3, m: [62, 60], s: -.16, o: [-18, 58], f: [46, 0], b: [-26, 0] }),
    dashF: P({ h: [4, 33], l: .92, d: -.55, m: [-7, 44], s: 3.42, f: [28, 5], b: [-34, 7] }),
    dashB: P({ h: [-9, 38], l: -.34, d: .3, m: [21, 62], s: 1.05, f: [26, 9], b: [-26, 1] }),
    airUp: P({ h: [0, 49], l: .2, d: -.05, m: [4, 104], s: 2.25, f: [17, 24], b: [-9, 12] }),
    airDn: P({ h: [0, 49], l: .1, d: .1, m: [8, 100], s: 2.05, f: [15, 8], b: [-15, 13] }),
    acUp: P({ h: [-3, 50], l: -.15, d: .1, m: [-4, 110], s: 2.6, f: [18, 26], b: [-12, 20] }),
    acDn: P({ h: [2, 50], l: .72, d: -.25, m: [40, 58], s: -.86, f: [10, 20], b: [-28, 26] }),
    lag: P({ h: [4, 26], l: .58, d: -.35, m: [38, 30], s: -.3, f: [26, 0], b: [-24, 0] }),
    st1: P({ h: [-12, 47], l: -.62, d: -.55, m: [-10, 92], s: 2.35, o: [16, 92], f: [14, 12], b: [-26, 0] }),
    st2: P({ h: [-6, 42], l: .3, d: .5, m: [18, 40], s: -.62, o: [-18, 34], f: [16, 0], b: [-22, 0] }),
    pr1: P({ h: [-14, 48], l: -.72, d: -.5, m: [-30, 104], s: 2.75, o: [18, 100], f: [18, 16], b: [-28, 0] }),
    pr2: P({ h: [-8, 45], l: -.34, d: .35, m: [-34, 62], s: 3.35, o: [22, 66], f: [20, 0], b: [-30, 0] }),
    rec: P({ h: [-8, 48], l: -.28, d: -.1, m: [6, 94], s: 1.95, f: [18, 3], b: [-23, 0] }),
    win: P({ h: [0, 51], l: -.04, d: -.12, m: [19, 46], s: -.95, o: [-13, 47], f: [11, 0], b: [-12, 0] }),
    slump: P({ h: [-4, 27], l: .42, d: .6, m: [28, 32], s: -.55, o: [6, 26], f: [20, 0], b: [-30, 0] }),
    ko1: P({ h: [-10, 42], l: -.55, d: -.6, m: [-14, 80], s: 2.2, o: [18, 86], f: [14, 8], b: [-24, 0] }),
    knees: P({ h: [-2, 24], l: .06, d: .55, m: [14, 26], s: -.7, o: [-12, 24], f: [-26, 1], b: [-32, 1] }),
    down: P({ h: [2, 9], l: 1.5, d: .1, m: [62, 5], s: -.05, o: [24, 3], f: [-46, 1], b: [-42, 1] }),
    title: P({ h: [0, 56], l: 0, d: 0, m: [36, 58], s: -1.2, o: [-38, 62], f: [11, 0], b: [-11, 0] }),
  };
  const mix = (o, a, b, t) => { for (let i = 0; i < N; i++) o[i] = a[i] + (b[i] - a[i]) * t; };
  function keys(o, t, k) { // k = [t0, pose0, t1, pose1, ...]
    if (t <= k[0]) { o.set(k[1]); return; }
    for (let i = 2; i < k.length; i += 2) if (t <= k[i]) { mix(o, k[i - 1], k[i + 1], smooth((t - k[i - 2]) / (k[i] - k[i - 2]))); return; }
    o.set(k[k.length - 1]);
  }
  const KEY = {
    cut: [0, PO.idle, 5, PO.cutUp, 6.6, PO.cutUp, 7.6, PO.cutA, 9, PO.cutB, 11, PO.cutC, 18, PO.cutD, 26, PO.idle],
    heavy: [0, PO.idle, 7, PO.hvA, 15, PO.hvB, 24.2, PO.hvC, 25.6, PO.hvD, 27, PO.hvE, 33, PO.hvE, 41, PO.hvF, 57, PO.idle],
    air: [0, PO.acUp, 4, PO.acUp, 6.2, PO.acDn],
    lag: [0, PO.lag, 5, PO.lag, 12, PO.idle],
    stun: [0, PO.st1, .22, PO.st1, .58, PO.st2, .74, PO.st2, 1, PO.idle],
    parried: [0, PO.pr1, .25, PO.pr1, .5, PO.pr2, .8, PO.pr2, 1, PO.idle],
    recoil: [0, PO.rec, 7, PO.rec, 17, PO.idle],
    ko: [0, PO.ko1, 14, PO.ko1, 32, PO.knees, 62, PO.knees, 78, PO.down],
  };

  // ---------------------------------------------------------------- skeleton
  const L_LEG = 27, L_ARM = 23.5, L_TOR = 35, BLADE = 58;
  // joints, as pairs of slots in a Float32Array
  const J_HIP = 0, J_NECK = 2, J_HEAD = 4, J_FS = 6, J_FE = 8, J_FH = 10, J_BS = 12, J_BE = 14, J_BH = 16, J_FL = 18, J_FK = 20, J_FA = 22, J_BL = 24, J_BK = 26, J_BA = 28, J_SA = 30, J_LEAN = 31, J_HA = 32, JN = 33;
  function ik(J, a, m, e, tx, ty, l, bend) {
    const ax = J[a], ay = J[a + 1]; let dx = tx - ax, dy = ty - ay, d = Math.hypot(dx, dy) || .001;
    const mx = l * 2 * .995; if (d > mx) { dx *= mx / d; dy *= mx / d; d = mx; }
    const h = Math.sqrt(Math.max(0, l * l - d * d / 4)) * bend;
    J[m] = ax + dx / 2 - dy / d * h; J[m + 1] = ay + dy / 2 + dx / d * h; J[e] = ax + dx; J[e + 1] = ay + dy;
  }
  function solve(J, c, front, loose) {
    const sl = Math.sin(c[LN]), cl = Math.cos(c[LN]);
    J[0] = c[HX]; J[1] = c[HY]; J[2] = c[HX] + sl * L_TOR; J[3] = c[HY] + cl * L_TOR;
    const ha = c[LN] * .55 + c[HD]; J[4] = J[2] + Math.sin(ha) * 15.5; J[5] = J[3] + Math.cos(ha) * 15.5;
    const w1 = front ? 17 : -3, w2 = front ? -17 : 5, sx = J[2] - sl * 4, sy = J[3] - cl * 4;
    J[J_FS] = sx + cl * w1; J[J_FS + 1] = sy - sl * w1; J[J_BS] = sx + cl * w2; J[J_BS + 1] = sy - sl * w2;
    ik(J, J_FS, J_FE, J_FH, c[MX], c[MY], L_ARM, front ? 1 : -1);
    const sa = c[SA], gx = J[J_FH] - Math.cos(sa) * 10, gy = J[J_FH + 1] - Math.sin(sa) * 10, k = c[TWO];
    ik(J, J_BS, J_BE, J_BH, lerp(c[OX], gx, k), lerp(c[OY], gy, k), L_ARM, -1);
    const h1 = front ? 7 : -2, h2 = front ? -7 : 3;
    J[J_FL] = J[0] + h1; J[J_FL + 1] = J[1] - 2; J[J_BL] = J[0] + h2; J[J_BL + 1] = J[1] - 2;
    ik(J, J_FL, J_FK, J_FA, c[FX], c[FY] + 4, L_LEG, front ? .3 : .82); ik(J, J_BL, J_BK, J_BA, c[BX], c[BY] + 4, L_LEG, front ? -.3 : .55);
    J[J_SA] = sa; J[J_LEAN] = c[LN]; J[J_HA] = ha;
  }

  // ---------------------------------------------------------------- paper shapes (all wound the same way, so they can share one path)
  function limb(g, ax, ay, bx, by, ra, rb, bulge) {
    const th = Math.atan2(by - ay, bx - ax), nx = -Math.sin(th), ny = Math.cos(th);
    g.moveTo(ax + nx * ra, ay + ny * ra);
    if (bulge) { const mr = (ra + rb) / 2 + bulge * 2, mx = (ax + bx) / 2, my = (ay + by) / 2; g.quadraticCurveTo(mx + nx * mr, my + ny * mr, bx + nx * rb, by + ny * rb); g.arc(bx, by, rb, th + PI / 2, th - PI / 2, true); g.quadraticCurveTo(mx - nx * mr, my - ny * mr, ax - nx * ra, ay - ny * ra); } else { g.lineTo(bx + nx * rb, by + ny * rb); g.arc(bx, by, rb, th + PI / 2, th - PI / 2, true); g.lineTo(ax - nx * ra, ay - ny * ra); }
    g.arc(ax, ay, ra, th - PI / 2, th + PI / 2, true); g.closePath();
  }
  const dot = (g, x, y, r) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU, true); };
  const jl = (g, J, a, b, ra, rb, bu) => limb(g, J[a], J[a + 1], J[b], J[b + 1], ra, rb, bu);
  function foot(g, x, y, up) { g.moveTo(x - 5, y + 3); g.lineTo(x + 5, y + 3); g.quadraticCurveTo(x + 13, y - 1 - up, x + 13, y - 4 - up); g.lineTo(x - 6, y - 4); g.closePath(); }
  function swordPath(g, x, y, a) {
    const c = Math.cos(a), s = Math.sin(a), X = (u, v) => x + c * u - s * v, Y = (u, v) => y + s * u + c * v, L = BLADE;
    g.moveTo(X(-15, 2.6), Y(-15, 2.6)); g.lineTo(X(3, 2.9), Y(3, 2.9)); g.quadraticCurveTo(X(L * .55, 5.4), Y(L * .55, 5.4), X(L, 1.4), Y(L, 1.4)); g.lineTo(X(L - 6, -2.9), Y(L - 6, -2.9));
    g.quadraticCurveTo(X(L * .5, .4), Y(L * .5, .4), X(3, -2.9), Y(3, -2.9)); g.lineTo(X(-15, -2.6), Y(-15, -2.6)); g.closePath();
  }
  function drawSword(g, x, y, a, kind) {
    g.beginPath(); swordPath(g, x, y, a); g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
    g.fillStyle = kind === 'player' ? '#fbe3b6' : kind === 'straw' ? '#d99a4a' : '#e39a48'; g.fill();
    const c = Math.cos(a), s = Math.sin(a); // guard, grip
    g.strokeStyle = INK; g.lineWidth = 4.4; g.beginPath(); g.moveTo(x + c * 4 - s * 6.5, y + s * 4 + c * 6.5); g.lineTo(x + c * 4 + s * 6.5, y + s * 4 - c * 6.5); g.stroke();
    g.lineWidth = 5; g.beginPath(); g.moveTo(x - c * 13, y - s * 13); g.lineTo(x + c * 1, y + s * 1); g.stroke();
  }
  // the whole figure as one flat silhouette path
  function figPath(g, J, kind) {
    if (kind === 'player') {
      jl(g, J, J_BS, J_BE, 7, 6.5); jl(g, J, J_BE, J_BH, 7.5, 4); jl(g, J, J_BL, J_BK, 10, 9); jl(g, J, J_BK, J_BA, 9, 9.5); foot(g, J[J_BA], J[J_BA + 1], 0);
      jl(g, J, J_HIP, J_NECK, 11.5, 11.5, 1.2); jl(g, J, J_NECK, J_HEAD, 5.5, 5); dot(g, J[4], J[5], 10.8);
      jl(g, J, J_FL, J_FK, 11, 9.5); jl(g, J, J_FK, J_FA, 9.5, 10.5); foot(g, J[J_FA], J[J_FA + 1], 0); jl(g, J, J_FS, J_FE, 7.8, 7); jl(g, J, J_FE, J_FH, 8, 4.2);
    } else {
      const r = kind === 'dummy' ? 0 : 1;
      jl(g, J, J_BS, J_BE, 6, 6, 1); jl(g, J, J_BE, J_BH, 6, 5, 1); jl(g, J, J_BL, J_BK, 8, 7, 1); jl(g, J, J_BK, J_BA, 7, 3.6 + r * 4);
      jl(g, J, J_HIP, J_NECK, 13, 14, 1.5); dot(g, J[4], J[5], 13.4); jl(g, J, J_FL, J_FK, 8.5, 7.5, 1); jl(g, J, J_FK, J_FA, 7.5, 3.6 + r * 4); jl(g, J, J_FS, J_FE, 7, 7, 1); jl(g, J, J_FE, J_FH, 6.5, 5, 1);
    }
  }

  // --- wood: one turned piece, with its outline, lit edge and lathe rings
  const WOOD = '#d08f4b', WLIT = '#f0bd77', WDK = '#8a5228';
  function tuft(g, x, y, a, n, r, col) {
    g.strokeStyle = col || STRAW; g.lineWidth = 1.7; g.beginPath();
    for (let i = 0; i < n; i++) { const b = a + (i - (n - 1) / 2) * .34, k = r * (.75 + ((i * 7) % 5) * .1); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * k, y + Math.sin(b) * k); }
    g.stroke();
  }
  function wood(g, ax, ay, bx, by, ra, rb, bulge, rings, back) {
    g.beginPath(); limb(g, ax, ay, bx, by, ra, rb, bulge); g.strokeStyle = INK; g.lineWidth = 3.2; g.stroke(); g.fillStyle = back ? '#a9692f' : WOOD; g.fill();
    const th = Math.atan2(by - ay, bx - ax), nx = -Math.sin(th), ny = Math.cos(th), s = ny >= 0 ? 1 : -1, r = Math.min(ra, rb) * .45 * s;
    if (!back) { g.strokeStyle = WLIT; g.lineWidth = Math.max(1.5, Math.min(ra, rb) * .3); g.beginPath(); g.moveTo(lerp(ax, bx, .12) + nx * r, lerp(ay, by, .12) + ny * r); g.lineTo(lerp(ax, bx, .88) + nx * r, lerp(ay, by, .88) + ny * r); g.stroke(); }
    if (rings) {
      g.strokeStyle = WDK; g.lineWidth = 1.5; g.beginPath();
      for (let i = 0; i < rings; i++) { const u = rings === 1 ? .5 : i ? .8 : .2, w = lerp(ra, rb, u) + bulge * .7 - .8, x = lerp(ax, bx, u), y = lerp(ay, by, u); g.moveTo(x + nx * w, y + ny * w); g.lineTo(x - nx * w, y - ny * w); }
      g.stroke();
    }
  }
  function ball(g, x, y, r, back) { g.beginPath(); dot(g, x, y, r); g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke(); g.fillStyle = back ? '#7b4a24' : '#e9b06a'; g.fill(); }
  function woodHead(g, x, y, a, dmg, front) {
    g.beginPath(); dot(g, x, y, 13); g.strokeStyle = INK; g.lineWidth = 3.4; g.stroke(); g.fillStyle = '#e0a05a'; g.fill();
    const c = Math.cos(-a), s = Math.sin(-a), X = (u, v) => x + c * u - s * v, Y = (u, v) => y + s * u + c * v;
    g.strokeStyle = '#fbd59a'; g.lineWidth = 2.4; g.beginPath(); g.arc(x, y, 9.4, PI * .55 - a, PI * .95 - a); g.stroke();
    g.strokeStyle = INK; g.lineWidth = 5; g.lineCap = 'butt'; g.beginPath(); // the painted eye-slit
    const l = front || 0, e0 = lerp(0, -9, l), e1 = lerp(12.6, 9, l), ep = lerp(7.5, 0, l); g.moveTo(X(e0, 1.4), Y(e0, 1.4)); g.lineTo(X(e1, 1.4), Y(e1, 1.4));
    g.stroke(); g.fillStyle = BONE; g.beginPath(); dot(g, X(ep, 1.4), Y(ep, 1.4), 1.7); g.fill(); g.lineCap = 'round';
    if (dmg > .25) { g.strokeStyle = '#4b2a14'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(-3, 12), Y(-3, 12)); g.lineTo(X(-1, 7), Y(-1, 7)); g.lineTo(X(-5, 4), Y(-5, 4)); if (dmg > .6) g.lineTo(X(-2, -3), Y(-2, -3)); g.stroke(); }
  }
  function woodTorso(g, J, dmg, ax, ay, bx, by) {
    wood(g, ax, ay, bx, by, 11.5, 14.5, 1.4, 2);
    const th = Math.atan2(by - ay, bx - ax), c = Math.cos(th), s = Math.sin(th), X = (u, v) => ax + c * u - s * v, Y = (u, v) => ay + s * u + c * v;
    g.fillStyle = VERM; g.beginPath(); dot(g, X(19, -2), Y(19, -2), 5.2); g.fill(); // a painted target
    g.strokeStyle = INK; g.lineWidth = 1.3; g.beginPath(); dot(g, X(19, -2), Y(19, -2), 5.2); g.stroke();
    if (dmg > .1) {
      g.strokeStyle = '#4b2a14'; g.lineWidth = 1.8; g.beginPath();
      g.moveTo(X(30, 9), Y(30, 9)); g.lineTo(X(24, 5), Y(24, 5)); g.lineTo(X(21, 8), Y(21, 8)); g.lineTo(X(13, 4), Y(13, 4));
      if (dmg > .4) { g.moveTo(X(4, -9), Y(4, -9)); g.lineTo(X(9, -4), Y(9, -4)); g.lineTo(X(7, 0), Y(7, 0)); g.lineTo(X(15, 3), Y(15, 3)); }
      if (dmg > .7) { g.moveTo(X(32, -6), Y(32, -6)); g.lineTo(X(27, -9), Y(27, -9)); g.lineTo(X(24, -5), Y(24, -5)); }
      g.stroke();
      if (dmg > .5) { g.fillStyle = INK; g.beginPath(); g.moveTo(X(26, 15.5), Y(26, 15.5)); g.lineTo(X(21, 10), Y(21, 10)); g.lineTo(X(17, 15), Y(17, 15)); g.fill(); }
    }
  }
  function drawDummy(g, a, J) {
    const f = a.front, d = f ? a.dmg * .4 : a.dmg;
    if (f) { g.fillStyle = INK; g.fillRect(-7, -3, 14, 122); g.fillStyle = '#7b4a24'; g.fillRect(-4, 0, 8, 116); g.beginPath(); limb(g, -30, 81, 30, 81, 4.5, 4.5); g.strokeStyle = INK; g.lineWidth = 3; g.stroke(); g.fill(); }
    const bk = !f;
    wood(g, J[J_BS], J[J_BS + 1], J[J_BE], J[J_BE + 1], 5, 4.6, 1.1, 1, bk); wood(g, J[J_BE], J[J_BE + 1], J[J_BH], J[J_BH + 1], 4.8, 3.4, 1, 0, bk);
    ball(g, J[J_BE], J[J_BE + 1], 4.4, bk); ball(g, J[J_BH], J[J_BH + 1], 4.6, bk);
    wood(g, J[J_BL], J[J_BL + 1], J[J_BK], J[J_BK + 1], 6.4, 5.4, 1.4, 1, bk); wood(g, J[J_BK], J[J_BK + 1], J[J_BA], J[J_BA + 1] - 1, 5.8, 2.4, .5, 0, bk); ball(g, J[J_BK], J[J_BK + 1], 5, bk);
    tuft(g, J[0], J[1] - 4, -PI / 2, 7, 15); tuft(g, J[2], J[3] + 1, PI * .1, 4, 13); tuft(g, J[2], J[3] + 1, PI * .9, 4, 13);
    if (f) { tuft(g, J[J_BS], J[J_BS + 1], PI * .8, 5, 13); tuft(g, J[J_FS], J[J_FS + 1], PI * .2, 5, 13); }
    ball(g, J[0], J[1] - 1, 10.5, false);
    if (f) { wood(g, J[J_FL], J[J_FL + 1], J[J_FK], J[J_FK + 1], 6.6, 5.6, 1.5, 1); wood(g, J[J_FK], J[J_FK + 1], J[J_FA], J[J_FA + 1] - 1, 6, 2.4, .5, 0); ball(g, J[J_FK], J[J_FK + 1], 5.2); }
    woodTorso(g, J, d, lerp(J[0], J[2], .18), lerp(J[1], J[3], .18), lerp(J[0], J[2], .8), lerp(J[1], J[3], .8));
    g.strokeStyle = INK; g.lineWidth = 8; g.beginPath(); g.moveTo(J[2], J[3]); g.lineTo(J[4], J[5]); g.stroke(); g.strokeStyle = WDK; g.lineWidth = 4.6; g.stroke();
    woodHead(g, J[4], J[5], J[J_HA], d, f ? a.look : 0);
    if (!f) { wood(g, J[J_FL], J[J_FL + 1], J[J_FK], J[J_FK + 1], 6.8, 5.8, 1.5, 1); wood(g, J[J_FK], J[J_FK + 1], J[J_FA], J[J_FA + 1] - 1, 6.2, 2.4, .6, 1); ball(g, J[J_FK], J[J_FK + 1], 5.3); }
    if (!a.noSword) drawSword(g, J[J_FH], J[J_FH + 1], J[J_SA], 'dummy');
    tuft(g, J[J_FS], J[J_FS + 1], PI * .75, 5, 14);
    wood(g, J[J_FS], J[J_FS + 1], J[J_FE], J[J_FE + 1], 5.8, 5, 1.2, 1); wood(g, J[J_FE], J[J_FE + 1], J[J_FH], J[J_FH + 1], 5, 3.6, 1.1, 1);
    ball(g, J[J_FS], J[J_FS + 1], 6); ball(g, J[J_FE], J[J_FE + 1], 4.6); ball(g, J[J_FH], J[J_FH + 1], 5);
  }
  // --- straw: bound sheaves
  function sheaf(g, ax, ay, bx, by, ra, rb, fray, back) {
    const th = Math.atan2(by - ay, bx - ax), nx = -Math.sin(th), ny = Math.cos(th), c = Math.cos(th), s = Math.sin(th);
    if (fray) { g.strokeStyle = INK; g.lineWidth = 3.6; for (let p = 0; p < 2; p++) { g.beginPath(); for (let i = -2; i <= 2; i++) { const l = fray * (1 - Math.abs(i) * .12 + (i & 1) * .2); g.moveTo(bx + nx * i * rb * .35, by + ny * i * rb * .35); g.lineTo(bx + c * l + nx * i * rb * .62, by + s * l + ny * i * rb * .62); } g.stroke(); g.strokeStyle = back ? '#b98527' : STRAW; g.lineWidth = 2; } }
    g.beginPath(); limb(g, ax, ay, bx, by, ra, rb, .8); g.strokeStyle = INK; g.lineWidth = 3; g.stroke(); g.fillStyle = back ? '#b98527' : STRAW; g.fill();
    g.strokeStyle = back ? '#8a5f18' : '#b57f24'; g.lineWidth = 1.2; g.beginPath(); for (const k of [-.4, .15, .6]) { g.moveTo(ax + nx * ra * k, ay + ny * ra * k); g.lineTo(bx + nx * rb * k, by + ny * rb * k); } g.stroke();
    g.strokeStyle = '#6d4018'; g.lineWidth = 2.4; g.beginPath(); const u = .82, w = lerp(ra, rb, u) + 1.3, x = lerp(ax, bx, u), y = lerp(ay, by, u); g.moveTo(x + nx * w, y + ny * w); g.lineTo(x - nx * w, y - ny * w); g.stroke();
  }
  function strawHead(g, x, y, a) {
    tuft(g, x, y, PI / 2 - a, 7, 24, INK); tuft(g, x, y, PI / 2 - a, 7, 22);
    g.beginPath(); dot(g, x, y, 11.5); g.strokeStyle = INK; g.lineWidth = 3; g.stroke(); g.fillStyle = '#efc262'; g.fill();
    g.strokeStyle = '#b57f24'; g.lineWidth = 1.2; g.beginPath(); for (const k of [-6, -2, 2, 6]) { g.moveTo(x + k * .6, y - 10); g.quadraticCurveTo(x + k * 1.5, y, x + k * .6, y + 10); } g.stroke();
    g.strokeStyle = '#6d4018'; g.lineWidth = 2.6; g.beginPath(); const c = Math.cos(-a), s = Math.sin(-a); g.moveTo(x - c * 11 - s * 4, y - s * 11 + c * 4); g.lineTo(x + c * 11 - s * 4, y + s * 11 + c * 4); g.stroke();
  }
  function drawStraw(g, a, J) {
    sheaf(g, J[J_BS], J[J_BS + 1], J[J_BE], J[J_BE + 1], 6, 5, 0, true); sheaf(g, J[J_BE], J[J_BE + 1], J[J_BH], J[J_BH + 1], 5.5, 5, 7, true);
    sheaf(g, J[J_BL], J[J_BL + 1], J[J_BK], J[J_BK + 1], 8, 6.5, 0, true); sheaf(g, J[J_BK], J[J_BK + 1], J[J_BA], J[J_BA + 1] + 3, 7, 7, 8, true);
    ribbon(g, a, a.sash);
    sheaf(g, J[J_FL], J[J_FL + 1], J[J_FK], J[J_FK + 1], 8.5, 7, 0); sheaf(g, J[J_FK], J[J_FK + 1], J[J_FA], J[J_FA + 1] + 3, 7, 7.5, 8);
    sheaf(g, J[0], J[1], J[2], J[3], 10.5, 13, 0); belt(g, J, a); strawHead(g, J[4], J[5], J[J_HA]);
    if (!a.noSword) drawSword(g, J[J_FH], J[J_FH + 1], J[J_SA], 'straw');
    sheaf(g, J[J_FS], J[J_FS + 1], J[J_FE], J[J_FE + 1], 6.8, 5.6, 0); sheaf(g, J[J_FE], J[J_FE + 1], J[J_FH], J[J_FH + 1], 6, 5, 7);
  }
  // --- the player: ink, with a bone sash
  function belt(g, J, a) {
    const c = Math.cos(J[J_LEAN]), s = Math.sin(J[J_LEAN]), x = J[0] + s * 3, y = J[1] + c * 3, w = a.kind === 'player' ? 11.6 : 11;
    g.fillStyle = BONE; g.beginPath(); g.moveTo(x - c * w - s * 3, y + s * w - c * 3); g.lineTo(x + c * w - s * 4, y - s * w - c * 4); g.lineTo(x + c * w + s * 3, y - s * w + c * 3); g.lineTo(x - c * w + s * 4, y + s * w + c * 4); g.closePath(); g.fill();
    g.beginPath(); dot(g, x - c * (w - 1), y + s * (w - 1), 4.4); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke();
  }
  function ribbon(g, a, chains) { // chains hold world points; draw in the fighter's local, mirrored space
    const fx = a.faceS || 1;
    for (let k = 0; k < chains.length; k++) {
      const c = chains[k], n = c.n; if (!n) continue;
      const cut = c.hair ? n : Math.max(3, n - (a.dmg > .55 ? 2 - k : a.dmg > .25 ? k : 0));
      g.fillStyle = c.hair ? (a.flat || INK) : a.flat || (k ? '#d9c6a4' : BONE); g.beginPath();
      for (let pass = 0; pass < 2; pass++) for (let q = 0; q < cut; q++) {
        const i = pass ? cut - 1 - q : q, i0 = Math.max(0, i - 1), i1 = Math.min(cut - 1, i + 1);
        let dx = (c.x[i1] - c.x[i0]) / fx, dy = c.y[i1] - c.y[i0]; const d = Math.hypot(dx, dy) || 1, u = i / (n - 1), w = (c.hair ? 3.4 * (1 - u * .8) : 2.3 + u * 3.2) * (pass ? -1 : 1);
        const X = (c.x[i] - a.x) / fx - dy / d * w, Y = c.y[i] - a.y + dx / d * w;
        if (!pass && !q) g.moveTo(X, Y); else g.lineTo(X, Y);
        if (!pass && q === cut - 1 && !c.hair) g.lineTo((c.x[i] - a.x) / fx - dx / d * 5, c.y[i] - a.y - dy / d * 5); // swallow-tail (or a tear)
      }
      g.closePath(); g.fill();
    }
  }
  function drawPlayer(g, a, J, seam) {
    g.fillStyle = '#0f0a09'; g.beginPath(); jl(g, J, J_BS, J_BE, 7, 6.5); jl(g, J, J_BE, J_BH, 7.5, 4); jl(g, J, J_BL, J_BK, 10, 9); jl(g, J, J_BK, J_BA, 9, 9.5); foot(g, J[J_BA], J[J_BA + 1], 0); g.fill();
    ribbon(g, a, a.sash); ribbon(g, a, a.hair);
    g.fillStyle = INK; g.beginPath(); jl(g, J, J_HIP, J_NECK, 11.5, 11.5, 1.2); jl(g, J, J_NECK, J_HEAD, 5.5, 5); dot(g, J[4], J[5], 10.8);
    const c = Math.cos(-J[J_HA]), s = Math.sin(-J[J_HA]), hx = J[4], hy = J[5], X = (u, v) => hx + c * u - s * v, Y = (u, v) => hy + s * u + c * v;
    dot(g, X(-7.5, 10), Y(-7.5, 10), 4.6); g.fill();
    g.fillStyle = BONE; g.beginPath(); g.moveTo(X(3, 3.2), Y(3, 3.2)); g.lineTo(X(10.6, 2.4), Y(10.6, 2.4)); g.lineTo(X(10.8, -.4), Y(10.8, -.4)); g.lineTo(X(5, .6), Y(5, .6)); g.fill(); // the eye
    g.strokeStyle = BONE; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(-10, 7), Y(-10, 7)); g.lineTo(X(-4.5, 9.6), Y(-4.5, 9.6)); g.stroke(); // hair tie
    const lx = Math.sin(J[J_LEAN]), ly = Math.cos(J[J_LEAN]); g.strokeStyle = seam; g.lineWidth = 1.8; // collar
    g.beginPath(); g.moveTo(J[2] + ly * 5 - lx * 0, J[3] - lx * 5); g.lineTo(J[2] + ly * 1 - lx * 20, J[3] - lx * 1 - ly * 20); g.stroke();
    g.fillStyle = INK; g.strokeStyle = seam; g.lineWidth = 1.5;
    g.beginPath(); jl(g, J, J_FL, J_FK, 11, 9.5); g.fill(); g.beginPath(); jl(g, J, J_FK, J_FA, 9.5, 10.5); foot(g, J[J_FA], J[J_FA + 1], 0); g.fill();
    g.beginPath(); g.moveTo(lerp(J[J_FL], J[J_FK], .3), lerp(J[J_FL + 1], J[J_FK + 1], .3)); g.lineTo(J[J_FK] - 2, J[J_FK + 1]); g.lineTo(J[J_FA] - 3, J[J_FA + 1] + 3); g.stroke(); // hakama fold
    belt(g, J, a);
    if (!a.noSword) drawSword(g, J[J_FH], J[J_FH + 1], J[J_SA], 'player');
    g.fillStyle = INK; g.beginPath(); jl(g, J, J_FS, J_FE, 7.8, 7); g.stroke(); g.fill(); g.beginPath(); jl(g, J, J_FE, J_FH, 8, 4.2); g.stroke(); g.fill();
    g.beginPath(); dot(g, J[J_FE], J[J_FE + 1], 6.6); g.fill();
    g.fillStyle = '#d8a878'; g.beginPath(); dot(g, J[J_FH], J[J_FH + 1], 3.7); g.fill();
  }

  // ---------------------------------------------------------------- per-fighter animation state
  const chain = (n, seg, hair) => ({ n, seg, hair, x: new Float32Array(n), y: new Float32Array(n), px: new Float32Array(n), py: new Float32Array(n), init: false });
  class Anim {
    constructor(i) {
      this.i = i; this.kind = i ? 'dummy' : 'player'; this.dmg = 0; this.c = new Float32Array(N); this.v = new Float32Array(N); this.g = new Float32Array(N); this.J = new Float32Array(JN);
      this.sash = [chain(8, 7.6), chain(7, 7)]; this.hair = [chain(4, 4.4, true)]; this.trail = []; this.reset(null);
    }
    reset(f) {
      this.c.set(PO.idle); this.v.fill(0); this.x = f ? f.x : 450; this.y = f ? f.y : 0; this.x0 = this.x1 = this.x; this.y0 = this.y1 = this.y; this.faceS = f ? f.face : this.i ? -1 : 1;
      this.phase = 0; this.walkW = 0; this.koT = 0; this.done = 0; this.vy = 0; this.broken = false; this.noSword = false; this.front = false; this.flat = null; this.st = 0; this.lastT = 0; this.smear = null; this.offA = 0; this.offV = 0; this.hb = 0; this.hbV = 0; this.trail.length = 0; this.trailT = 0; this.gleam = 0; this.clock = this.i * 1.7;
      for (const c of this.sash) c.init = false; for (const c of this.hair) c.init = false;
    }
  }

  // ---------------------------------------------------------------- the stage
  class Stage {
    constructor(canvas) {
      this.cv = canvas; this.g = canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d');
      this.wall = document.createElement('canvas'); this.wallKey = '';
      this.a = [new Anim(0), new Anim(1)]; this.parts = []; this.bits = []; this.fx = []; this.decals = [];
      this.cam = { x: 450, w: 620, y: 0 }; this.shake = 0; this.hitstop = 0; this.punch = 0; this.tone = 0; this.toneBg = BONE; this.fl = null; this.t = 0; this.bolt = 0;
      this.scene = 'title'; this.day = 1; this.pal = DAYS[1]; this.sim = undefined; this.frame = -1; this.ko = -1; this.cut = true;
      this.amb = []; for (let i = 0; i < 46; i++) this.amb.push({ x: Math.random(), y: Math.random(), s: Math.random(), p: Math.random() * TAU });
      this.resize(canvas.clientWidth || 800, canvas.clientHeight || 450, globalThis.devicePixelRatio || 1);
      this.setScene('title', { day: 1 });
    }
    resize(w, h, dpr) {
      this.W = Math.max(50, w); this.H = Math.max(50, h); this.dpr = Math.min(2, dpr || 1);
      const pw = Math.round(this.W * this.dpr), ph = Math.round(this.H * this.dpr);
      if (this.cv.width !== pw || this.cv.height !== ph) { this.cv.width = pw; this.cv.height = ph; }
      if (this.pal && this.L) this.layout(); this.cut = true;
    }
    setScene(name, o) {
      this.scene = name; this.day = clamp(Math.round((o && o.day) || this.day || 1), 1, 7);
      this.pal = name === 'night' ? NIGHT : DAYS[this.day];
      this.layout();
      this.clear(); this.sim = undefined; this.cut = true;
    }
    layout() { // which backdrop suits this scene and canvas shape
      const asp = this.W / this.H; this.port = asp < 1.02;
      this.side = this.scene === 'night' && this.W >= 700 && asp > 1.5; this.sl = Math.min(330, this.W * .29); this.sr = Math.min(290, this.W * .25); // the page keeps text at the left and slips of paper at the right
      const k = this.scene === 'title' ? 'title' : this.side ? 'dark' : asp < 1.3 ? 'tall' : 'wide', key = (this.scene === 'night' ? 'n' : 'd' + this.day) + k;
      this.L = LAY[k]; if (key !== this.wallKey) { paintWall(this.wall, this.pal, this.L); this.wallKey = key; }
    }
    clear() { this.parts.length = this.bits.length = this.fx.length = this.decals.length = 0; this.ko = -1; this.tone = 0; this.shake = 0; this.punch = 0; this.fl = null; }
    setCast(k0, k1) { this.a[0].kind = k0; this.a[1].kind = k1; for (const a of this.a) for (const c of a.sash) c.init = false; }
    setDamageLook(i, v) { this.a[i].dmg = clamp(v, 0, 1); }
    kick(n) { this.shake = Math.min(26, Math.max(this.shake, n)); }
    flash(color, s) { this.fl = { color, t: s, d: s }; }
    project(x, y) { return { x: this.W / 2 + (x - this.cam.x) * this.sc, y: this.fy - y * this.sc }; }

    // -------------------------------------------------------------- events
    event(e) {
      const o = e.who === 0 || e.who === 1 ? 1 - e.who : 0;
      switch (e.type) {
        case 'hit': case 'break': {
          const heavy = e.type === 'break' || e.extra >= 4, F = this.sideOf(e.who);
          this.hitstop = Math.max(this.hitstop, heavy ? .13 : .07); this.kick(heavy ? 13 : 6); this.punch = Math.max(this.punch, heavy ? 1 : .4);
          this.burst(e.x, e.y, heavy ? 58 : 40, heavy); this.debris(o, e.x, e.y, F, heavy ? 22 : 12);
          if (heavy) { this.crack(e.x); this.dust(e.x, 7, 0); }
          if (e.type === 'break') this.sparks(e.x, e.y, 10, F);
          break;
        }
        case 'block': this.hitstop = Math.max(this.hitstop, .04); this.kick(3); this.sparks(e.x, e.y, 14, this.sideOf(e.who)); this.fx.push({ k: 'star', x: e.x, y: e.y, r: 26, t: 0, d: .11, n: 6, rot: rnd(0, 3), a: STRAW, b: BONE }); this.fx.push({ k: 'ring', x: e.x, y: e.y, r: 34, w: 5, t: 0, d: .2, c: BONE }); break;
        case 'parry': {
          this.hitstop = Math.max(this.hitstop, .16); this.kick(9); this.punch = Math.max(this.punch, .8); this.tone = .13; this.toneBg = this.a[e.who].kind === 'player' ? BONE : STRAW;
          this.fx.push({ k: 'ring', x: e.x, y: e.y, r: 190, w: 26, t: 0, d: .5, c: BONE }, { k: 'ring', x: e.x, y: e.y, r: 110, w: 12, t: -.05, d: .4, c: VERM === this.pal.wall ? STRAW : VERM });
          this.fx.push({ k: 'star', x: e.x, y: e.y, r: 84, t: 0, d: .24, n: 4, rot: PI / 4 * 0, a: BONE, b: INK }); this.sparks(e.x, e.y, 24, 0); break;
        }
        case 'clash': this.hitstop = Math.max(this.hitstop, .1); this.kick(8); this.burst(e.x, e.y, 46, false); this.sparks(e.x, e.y, 26, 0); break;
        case 'dash': this.dust(e.x, 6, -(e.extra || 1)); break;
        case 'jump': this.dust(e.x, 4, 0); break;
        case 'land': this.dust(e.x, 7, 0); break;
        case 'end': if (e.extra === 'ko') { this.hitstop = Math.max(this.hitstop, .18); this.kick(18); this.punch = 1; this.tone = Math.max(this.tone, .16); this.toneBg = VERM; } break;
        default: break;
      }
    }
    sideOf(i) { const a = this.a[i]; return a ? (a.faceS >= 0 ? 1 : -1) : 1; }
    burst(x, y, r, heavy) {
      this.fx.push({ k: 'star', x, y, r, t: 0, d: heavy ? .22 : .15, n: heavy ? 11 : 8, rot: rnd(0, 3), a: BONE, b: heavy ? STRAW : INK, j: 1, sd: rnd(0, 99) });
      if (heavy) this.fx.push({ k: 'ring', x, y, r: 92, w: 13, t: 0, d: .28, c: BONE });
    }
    bit(k, x, y, vx, vy, r, c, life) { if (this.bits.length < 230) this.bits.push({ k, x, y, vx, vy, r, c, t: 0, d: life, a: rnd(0, TAU), w: rnd(-14, 14), rest: false }); }
    sparks(x, y, n, F) { for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(120, 460); this.bit('spark', x, y, Math.cos(a) * v + F * 90, Math.sin(a) * v + 60, rnd(1.4, 3), i % 3 ? BONE : STRAW, rnd(.16, .4)); } }
    debris(i, x, y, F, n) {
      const kind = this.a[i].kind;
      for (let k = 0; k < n; k++) {
        const a = rnd(-.5, 1.3), v = rnd(80, 420), vx = Math.cos(a) * v * F, vy = Math.sin(a) * v + 60;
        if (kind === 'player') this.bit('ink', x, y, vx, vy, rnd(1.6, 6.5), INK, 2);
        else if (kind === 'straw' || k % 3 === 0) this.bit('straw', x, y, vx, vy, rnd(5, 11), k % 2 ? STRAW : '#c98f2e', rnd(1.6, 3.2));
        else this.bit('chip', x, y, vx, vy, rnd(2.5, 6.5), k % 2 ? '#e0a05a' : '#8a5228', rnd(1.6, 3));
      }
    }
    dust(x, n, dir) { for (let i = 0; i < n; i++) this.bit('dust', x + rnd(-8, 8), rnd(1, 5), (dir ? dir * rnd(20, 150) : (i % 2 ? 1 : -1) * rnd(40, 150)), rnd(8, 46), rnd(5, 11), 0, rnd(.3, .6)); }
    crack(x) {
      const l = []; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + rnd(-.3, .3); let px = 0, py = 0; const s = [0, 0]; for (let k = 0; k < 4; k++) { const d = rnd(8, 20), b = a + rnd(-.6, .6); px += Math.cos(b) * d; py += Math.sin(b) * d; s.push(px, py); } l.push(s); }
      this.decals.push({ k: 'crack', x, y: -4, l, t: 0, d: 5 }); if (this.decals.length > 40) this.decals.shift();
    }

    // -------------------------------------------------------------- KO: come apart
    breakApart(a, dir) {
      a.broken = true; const J = a.J, f = a.faceS >= 0 ? 1 : -1;
      const add = (k, i, j, ra, rb, up) => {
        const ax = a.x + J[i] * f, ay = a.y + J[i + 1], bx = a.x + J[j] * f, by = a.y + J[j + 1], len = Math.hypot(bx - ax, by - ay) || 1;
        this.parts.push({ k, kind: a.kind, x: (ax + bx) / 2, y: (ay + by) / 2, a: Math.atan2(by - ay, bx - ax), len, ra, rb, vx: dir * rnd(40, 260) + rnd(-90, 90), vy: rnd(60, 330) + (up || 0), w: rnd(-9, 9), dmg: a.dmg, t: 0 });
      };
      add('back', J_BS, J_BE, 5, 4.6); add('back', J_BE, J_BH, 4.8, 3.4); add('back', J_BL, J_BK, 6.4, 5.4); add('back', J_BK, J_BA, 5.8, 2.4);
      add('limb', J_FL, J_FK, 6.8, 5.8); add('limb', J_FK, J_FA, 6.2, 2.4); add('torso', J_HIP, J_NECK, 11.5, 14.5, 30); add('limb', J_FS, J_FE, 5.8, 5); add('limb', J_FE, J_FH, 5, 3.6);
      add('head', J_NECK, J_HEAD, 13, 13, 190); this.dropSword(a, dir);
      for (let i = 0; i < (a.kind === 'straw' ? 90 : 30); i++) this.bit(a.kind === 'straw' || i % 2 ? 'straw' : 'chip', a.x + rnd(-14, 14), a.y + rnd(20, 104), rnd(-240, 240) + dir * 90, rnd(20, 420), a.kind === 'straw' || i % 2 ? rnd(6, 13) : rnd(3, 7), i % 3 ? STRAW : a.kind === 'straw' ? '#c98f2e' : '#8a5228', rnd(2.5, 5));
    }
    dropSword(a, dir) {
      const J = a.J, f = a.faceS >= 0 ? 1 : -1, sa = f > 0 ? J[J_SA] : PI - J[J_SA]; a.noSword = true;
      this.parts.push({ k: 'sword', kind: a.kind, x: a.x + J[J_FH] * f + Math.cos(sa) * 22, y: a.y + J[J_FH + 1] + Math.sin(sa) * 22, a: sa, len: BLADE + 12, ra: 3, rb: 3, vx: dir * rnd(30, 130), vy: rnd(160, 300), w: rnd(5, 9) * -dir, t: 0 });
    }
    stepParts(dt) {
      for (const p of this.parts) {
        p.t += dt; p.vy -= 1150 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.w * dt;
        const h = p.k === 'head' ? 13 : Math.max(p.ra, Math.abs(Math.sin(p.a)) * p.len / 2 + p.rb * .8);
        if (p.y < h) { p.y = h; if (p.vy < -90) { p.vy *= -.36; p.w = p.w * .6 + rnd(-3, 3); p.vx *= .72; } else { p.vy = 0; p.vx *= Math.exp(-(p.k === 'head' ? 1 : 6) * dt); if (p.k === 'head') p.w = -p.vx / 13; else { p.w *= Math.exp(-6 * dt); p.w -= Math.sin(2 * p.a) * 38 * dt; } } }
        if (p.x < 14) { p.x = 14; p.vx = Math.abs(p.vx) * .5; } if (p.x > 886) { p.x = 886; p.vx = -Math.abs(p.vx) * .5; }
      }
    }
    drawPart(g, p, flat) {
      const c = Math.cos(p.a) * p.len / 2, s = Math.sin(p.a) * p.len / 2, ax = p.x - c, ay = p.y - s, bx = p.x + c, by = p.y + s;
      if (flat) { g.beginPath(); if (p.k === 'sword') swordPath(g, p.x - Math.cos(p.a) * 22, p.y - Math.sin(p.a) * 22, p.a); else if (p.k === 'head') dot(g, p.x, p.y, 13.5); else limb(g, ax, ay, bx, by, p.ra + 1, p.rb + 1); g.fill(); return; }
      if (p.k === 'sword') drawSword(g, p.x - Math.cos(p.a) * 22, p.y - Math.sin(p.a) * 22, p.a, p.kind);
      else if (p.kind === 'straw') { if (p.k === 'head') strawHead(g, p.x, p.y, -p.a); else sheaf(g, ax, ay, bx, by, p.ra + 1.5, p.rb + 2, 7, p.k === 'back'); } else if (p.k === 'head') woodHead(g, p.x, p.y, -p.a, 1, false);
      else if (p.k === 'torso') woodTorso(g, null, 1, ax, ay, bx, by); else { wood(g, ax, ay, bx, by, p.ra, p.rb, 1.2, 1, p.k === 'back'); ball(g, ax, ay, 4.8, p.k === 'back'); }
    }

    // -------------------------------------------------------------- pose one fighter
    animate(a, f, q, dt, alpha, sim) {
      const st = f.st, G = a.g; a.clock += dt;
      if (sim.done) a.done += dt;
      let t = Math.max(0, f.t - 1 + alpha) + a.done * 60, s = st;
      const wood = a.kind === 'dummy', lx = a.x;
      // where: interpolated between sim frames
      a.x = lerp(a.x0, a.x1, alpha);
      if (sim.done && f.y > 0) { a.vy -= 1900 * dt; a.y = Math.max(0, a.y + a.vy * dt); } else a.y = lerp(a.y0, a.y1, alpha);
      a.faceS += (f.face - a.faceS) * (1 - Math.exp(-26 * dt)); if (Math.abs(a.faceS) < .16) a.faceS = .16 * f.face;
      const F = f.face, move = clamp((a.x - lx) * F, -14, 14);
      let om = 30, ze = .82;
      if (sim.done && s !== S.KO && (s === S.FREE || s === S.GUARD || t > (f.dur || 24))) s = -1;
      a.walkW += ((s === S.FREE && f.walk ? 1 : 0) - a.walkW) * (1 - Math.exp(-14 * dt));
      switch (s) {
        case S.GUARD: keys(G, t, [0, PO.guardIn, 3, PO.guardIn, 9, PO.guard]); om = 62; ze = .8; break;
        case S.CUT: keys(G, t, KEY.cut); om = t < 5 ? 50 : t < 13 ? 150 : 34; ze = t < 13 ? 1 : .8; break;
        case S.HEAVY: keys(G, t, KEY.heavy); om = t < 22 ? 30 : t < 34 ? 160 : 26; ze = 1; if (t > 12 && t < 25) { const k = (t - 12) / 13; G[MX] += Math.sin(a.clock * 74) * 1.2 * k; G[HX] += Math.sin(a.clock * 61) * .7 * k; } break;
        case S.DASH: G.set(f.dir === F ? PO.dashF : PO.dashB); om = 60; ze = .9; if (t > 9) mix(G, G, PO.idle, .35); break;
        case S.AIR: { const k = clamp(.5 - f.vy / 16, 0, 1); mix(G, PO.airUp, PO.airDn, k); om = 34; break; }
        case S.AIRCUT: keys(G, t, KEY.air); om = t < 4 ? 60 : 130; ze = 1; break;
        case S.STUN: keys(G, t / (f.dur || 20), f.dur === C.PARRY_STUN ? KEY.parried : KEY.stun); om = t < 6 ? 75 : 24; ze = .55; if (a.y > 0) G[FY] += 10; { const k = Math.max(0, 1 - t / (f.dur || 20)); G[LN] += Math.sin(a.clock * 17) * .13 * k; G[HD] += Math.sin(a.clock * 21) * .22 * k; } break;
        case S.RECOIL: keys(G, t, KEY.recoil); om = t < 6 ? 80 : 30; break;
        case S.LAG: if (f.dur > 8) { keys(G, t, KEY.lag); om = t < 5 ? 70 : 28; } else G.set(PO.idle); break;
        case S.KO: a.koT += dt; keys(G, a.koT * 60, KEY.ko); om = a.koT < .2 ? 60 : 17; ze = .85; break;
        case -1: { const lost = sim.winner >= 0 && sim.winner !== a.i; G.set(lost ? PO.slump : PO.win); om = 9; ze = .8; break; }
        default: om = 24; mix(G, PO.idle, PO.walk, a.walkW);
      }
      // breath and the walk cycle; feet stay planted because the phase follows the ground covered
      if (s === S.FREE || s === -1 || s === S.GUARD) { const b = Math.sin(a.clock * (s === S.GUARD ? 5 : 3.1)), k = s === S.GUARD ? .5 : 1; G[HY] += b * 1.3 * k; G[MY] += Math.sin(a.clock * 3.1 - .7) * 1.6 * k; G[SA] += Math.sin(a.clock * 3.1 - 1.2) * .045 * k; G[LN] += b * .015; }
      if (a.walkW > .02 && s === S.FREE) {
        const ST = 35; a.phase += move / (ST * 2);
        const w = a.walkW, leg = (ph) => { ph -= Math.floor(ph); if (ph < .5) { this.lx = ST * (.5 - ph * 2); this.ly = 0; } else { const u = (ph - .5) * 2; this.lx = ST * (smooth(u) - .5); this.ly = Math.sin(u * PI) * 11; } };
        leg(a.phase); G[FX] = lerp(G[FX], this.lx + 5, w); G[FY] = lerp(G[FY], this.ly, w); leg(a.phase + .5); G[BX] = lerp(G[BX], this.lx - 3, w); G[BY] = lerp(G[BY], this.ly, w);
        G[HY] += w * Math.cos(a.phase * TAU * 2) * -1.8;
      } else if (s !== S.FREE) a.phase = .1;
      if (wood) { // no spare hand on the sword: it dangles
        const ax = clamp(-(a.x - lx) / Math.max(dt, .004) / 420 * F, -1.2, 1.2); a.offV += ((ax - a.offA) * 90 - a.offV * 4) * dt; a.offA += a.offV * dt;
        a.hbV += ((a.v[LN] * -.05 - a.hb) * 160 - a.hbV * 6) * dt; a.hb = clamp(a.hb + a.hbV * dt, -.6, .6); G[HD] += a.hb;
        if (s !== S.GUARD) { G[TWO] = 0; if (s !== S.HEAVY && s !== S.STUN) { const sx = a.J[J_BS], sy = a.J[J_BS + 1], an = clamp(a.offA + Math.sin(a.clock * 2.3) * .12 - a.c[LN] * .2, -1.6, 1.6); G[OX] = sx + Math.sin(an) * 42; G[OY] = Math.max(3, sy - Math.cos(an) * 42); } }
        G[HX] += Math.sin(a.clock * 1.9) * .8;
      }
      if (a.st !== st || f.t < a.lastT) { a.st = st; a.struck = false; }
      a.lastT = f.t;
      // springs
      const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n, c = a.c, v = a.v, hw = a.walkW > .4 && s === S.FREE ? 60 : om;
      for (let k = 0; k < n; k++) for (let i = 0; i < N; i++) { const o = i >= FX ? Math.max(hw, om) : om; const den = 1 + 2 * h * ze * o + h * h * o * o; v[i] = (v[i] + h * o * o * (G[i] - c[i])) / den; c[i] += v[i] * h; }
      if (s !== S.KO || !wood) { if (c[FY] < 0 && a.y <= 0) c[FY] = 0; if (c[BY] < 0 && a.y <= 0) c[BY] = 0; }
      solve(a.J, c, false);
      // the smear of a live blade
      if (!a.struck && !sim.done || (!a.struck && a.done < .1)) {
        const up = st === S.CUT ? C.CUT.up : st === S.HEAVY ? C.HEAVY.up : st === S.AIRCUT ? C.AIRCUT.up : 1e9;
        if (f.t >= up - .5) { a.struck = true; a.smear = { k: st, t: 0 }; if (st === S.HEAVY) this.dust(a.x - F * 20, 6, -F); }
      }
      if (a.smear && (a.smear.t += dt) > .26) a.smear = null;
      // afterimages
      a.trailT -= dt;
      if (st === S.DASH && !sim.done && a.trailT <= 0) { a.trailT = .048; a.trail.push({ x: a.x, y: a.y, f: a.faceS, t: 0, J: a.J.slice() }); }
      for (const q of a.trail) q.t += dt; while (a.trail.length && a.trail[0].t > .24) a.trail.shift();
      // coming apart
      if (st === S.KO) {
        const dir = q.x < f.x ? 1 : -1;
        if (a.kind !== 'player' && !a.broken && a.koT > .03) this.breakApart(a, dir);
        if (a.kind === 'player' && !a.noSword && a.koT > .3) this.dropSword(a, dir);
      }
      this.cloth(a, dt);
    }
    cloth(a, dt) {
      if (a.kind === 'dummy') return;
      const J = a.J, f = a.faceS, sl = Math.sin(J[J_LEAN]), cl = Math.cos(J[J_LEAN]), steps = clamp(Math.round(dt * 60 + .2), 1, 4);
      const run = (c, lx, ly, grav, wind) => {
        const ax = a.x + lx * f, ay = a.y + ly;
        if (!c.init || Math.hypot(ax - c.x[0], ay - c.y[0]) > 160) { for (let i = 0; i < c.n; i++) { c.x[i] = c.px[i] = ax - Math.sign(f) * i * c.seg * .6; c.y[i] = c.py[i] = Math.max(2, ay - i * c.seg * .7); } c.init = true; }
        for (let s = 0; s < steps; s++) {
          c.x[0] = ax; c.y[0] = ay;
          for (let i = 1; i < c.n; i++) { const vx = (c.x[i] - c.px[i]) * .93, vy = (c.y[i] - c.py[i]) * .93; c.px[i] = c.x[i]; c.py[i] = c.y[i]; c.x[i] += vx - Math.sign(f) * wind * (1 + .7 * Math.sin(this.t * 5 + i * .9)); c.y[i] += vy - grav + Math.sin(this.t * 6.3 - i * 1.1) * wind * .7; }
          for (let r = 0; r < 4; r++) for (let i = 1; i < c.n; i++) { let dx = c.x[i] - c.x[i - 1], dy = c.y[i] - c.y[i - 1]; const d = Math.hypot(dx, dy) || .01, e = (d - c.seg) / d, k = i === 1 ? 0 : .5; c.x[i - 1] += dx * e * k; c.y[i - 1] += dy * e * k; c.x[i] -= dx * e * (1 - k); c.y[i] -= dy * e * (1 - k); if (c.y[i] < 1.5) c.y[i] = 1.5; }
        }
      };
      const wx = J[0] + sl * 3 - cl * 11, wy = J[1] + cl * 3 + sl * 11, wind = this.pal.fx === 'leaves' || this.pal.fx === 'storm' ? .34 : .17;
      run(a.sash[0], wx, wy, .3, wind); run(a.sash[1], wx, wy - 1, .36, wind * .7);
      if (a.kind === 'player') { const ha = -J[J_HA], c = Math.cos(ha), s = Math.sin(ha); run(a.hair[0], J[4] + c * -8.5 - s * 11, J[5] + s * -8.5 + c * 11, .3, .1); } else a.hair[0].init = false;
    }

    // -------------------------------------------------------------- camera
    camera(sim, dt) {
      const c = this.cam, asp = this.W / this.H, wideMax = 940; let tx = 450, tw = 640, ff = .8;
      if (sim) {
        const p = this.a[0], q = this.a[1], d = Math.abs(p.x - q.x), top = Math.max(p.y, q.y) + 150;
        tx = (p.x + q.x) / 2; tw = Math.max(d + 230, top / .8 * asp * .98);
        tw = clamp(tw, 480, wideMax);
        if (this.ko >= 0 && sim.done) { tx = lerp(tx, this.a[this.ko].x, .55); tw = Math.max(430, Math.min(tw, 470)); }
        if (this.side) { const free = this.W - this.sl - this.sr - 20; tw = clamp(d + 150, 400, 700) * this.W / free; tw = Math.min(1180, Math.max(tw, top / .8 * asp)); tx = clamp((p.x + q.x) / 2, 230, 670) - (this.sl - this.sr) / 2 * tw / this.W; }
      } else {
        const sway = Math.sin(this.t * .23) * 4;
        if (this.scene === 'title') { if (this.port) { ff = .68; tw = Math.max(330, 249 / .3 * asp); tx = 450; } else { tw = 490; tx = 450 - .24 * tw; } }
        else if (this.scene === 'day') { if (this.port) { ff = .375; tw = Math.max(300, 158 / .375 * asp); tx = 450; } else { tw = clamp(265 * asp, 420, 600); tx = 450 - .24 * tw; } }
        else { tw = clamp(420 * asp, 480, 860); tx = 450; }
        tx += sway; tw += Math.sin(this.t * .31) * 5;
      }
      if (this.cut) { c.x = tx; c.w = tw; this.cut = false; }
      const slow = this.ko >= 0;
      c.w += (tw - c.w) * (1 - Math.exp(-(slow ? 1.5 : tw > c.w ? 10 : 2.2) * dt)); c.x += (tx - c.x) * (1 - Math.exp(-(slow ? 2 : 6) * dt));
      this.punch *= Math.exp(-7 * dt); this.shake *= Math.exp(-9 * dt); if (this.shake < .1) this.shake = 0;
      const w = c.w * (1 - .075 * this.punch);
      if (this.side) { const m = w / 2 / WF; c.x = clamp(c.x, this.L.x + m, this.L.x + this.L.w - m); } else if (sim) { c.x = clamp(c.x, w / 2 - 34, 934 - w / 2); if (w > 968) c.x = 450; }
      c.y += ((sim ? clamp((Math.max(this.a[0].y, this.a[1].y) - 20) / 90, 0, 1) : 0) - c.y) * (1 - Math.exp(-9 * dt));
      this.sc = this.W / w; this.fy = this.H * (ff + .07 * c.y); this.vw = w;
    }

    // -------------------------------------------------------------- draw one frame
    draw(sim, dt, o) {
      dt = clamp(dt || 0, 0, .05); const alpha = clamp((o && o.alpha) ?? 1, 0, 1), g = this.g; this.t += dt;
      if (sim) {
        if (sim !== this.sim || sim.frame < this.frame) { this.a[0].reset(sim.f[0]); this.a[1].reset(sim.f[1]); this.clear(); this.sim = sim; this.frame = sim.frame; this.cut = true; }
        const n = sim.frame - this.frame;
        for (let i = 0; i < 2; i++) { const a = this.a[i], f = sim.f[i]; if (n > 0) { a.x0 = f.x - (f.x - a.x1) / n; a.y0 = f.y - (f.y - a.y1) / n; a.x1 = f.x; a.y1 = f.y; } }
        this.frame = sim.frame; this.ko = -1;
        for (let i = 0; i < 2; i++) { this.animate(this.a[i], sim.f[i], sim.f[1 - i], dt, sim.done ? 1 : alpha, sim); if (sim.f[i].st === S.KO) this.ko = i; }
      } else {
        if (this.sim !== null) { this.clear(); this.a[1].reset(null); this.sim = null; this.frame = -1; this.cut = true; if (this.scene !== 'night') this.a[1].c.set(PO.title); this.nullT = 0; }
        if (this.scene !== 'night') this.titlePose(this.a[1], dt);
      }
      this.stepFx(dt); this.camera(sim, dt); this.tone = Math.max(0, this.tone - dt);
      const d = this.dpr, s = this.sc * d, sh = this.shake * d * this.H / 620, ox = this.W * d / 2 + Math.sin(this.t * 91) * sh, oy = this.fy * d + Math.cos(this.t * 77) * sh * .7;
      const cx = this.cam.x, bg = this.tone <= 0; this.ox = ox - cx * s; this.oy = oy; this.S = s;
      g.lineCap = 'round'; g.lineJoin = 'round';
      if (bg) this.drawHall(g, s, ox, oy, cx); else { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = this.toneBg; g.fillRect(0, 0, this.cv.width, this.cv.height); g.fillStyle = this.toneBg === VERM ? BONE : VERM; g.fillRect(0, oy, this.cv.width, this.cv.height); }
      g.setTransform(s, 0, 0, -s, this.ox, oy);
      const show0 = !!sim, show1 = !!sim || this.scene !== 'night';
      if (bg) this.drawDecals(g);
      if (bg) { if (show0) this.shadow(g, this.a[0], s, oy); if (show1) this.shadow(g, this.a[1], s, oy); this.partShadows(g, s, oy); }
      g.setTransform(s, 0, 0, -s, this.ox, oy);
      for (const p of this.parts) if (bg) this.drawPart(g, p, false); else { g.fillStyle = INK; this.drawPart(g, p, true); }
      if (!bg) this.drawFx(g);
      // the one who is striking goes in front
      const first = show0 && show1 && this.rank(sim.f[0]) > this.rank(sim.f[1]) ? 1 : 0;
      for (let k = 0; k < 2; k++) { const i = k ? 1 - first : first; if (i ? show1 : show0) this.drawFighter(g, this.a[i], s, oy, bg); }
      for (let i = 0; i < 2; i++) if ((i ? show1 : show0) && sim) this.drawSmear(g, this.a[i], sim.f[i], s, oy);
      g.setTransform(s, 0, 0, -s, this.ox, oy);
      if (bg) { this.drawFx(g); this.ambient(g, s, cx, dt); }
      if (this.fl) { this.fl.t -= dt; if (this.fl.t <= 0) this.fl = null; else { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = clamp(this.fl.t / this.fl.d, 0, 1); g.fillStyle = this.fl.color; g.fillRect(0, 0, this.cv.width, this.cv.height); g.globalAlpha = 1; } }
    }
    rank(f) { return f.st === S.CUT || f.st === S.HEAVY || f.st === S.AIRCUT ? 2 : f.st === S.STUN || f.st === S.KO ? 0 : 1; }
    titlePose(a, dt) {
      a.clock += dt; a.front = true; this.nullT += dt;
      a.look = this.scene === 'title' ? 1 : this.day < 4 ? .0 : smooth((this.nullT - 1.6) / 4.5); // from day 4 on, it looks back
      a.x = 450; a.y = 0; a.faceS = 1; const G = a.g; G.set(PO.title); const b = Math.sin(a.clock * 1.4);
      G[HD] = b * .1 + (Math.sin(a.clock * .37) > .82 ? .28 : 0); G[LN] = Math.sin(a.clock * .9) * .02; G[OX] += Math.sin(a.clock * 1.4 + 1) * 2.2; G[MX] += b * 1.2; G[SA] += b * .03;
      for (let i = 0; i < N; i++) a.c[i] += (G[i] - a.c[i]) * (1 - Math.exp(-7 * dt)); solve(a.J, a.c, true);
    }

    drawHall(g, s, ox, oy, cx) {
      const d = this.pal, W = this.cv.width, H = this.cv.height, ws = s * WF, L = this.L, TX0 = L.x, TW = L.w, TH = L.h, TS = L.s, title = this.scene === 'title';
      // on the title the window sits just past the dummy, whatever the parallax says
      const wx = title ? ox + (450 + (this.port ? 0 : 61) - cx) * s - WINX * ws : ox - cx * ws, wy = oy - WY * s;
      // wall
      let sx = (0 - wx) / ws - TX0, sw = W / ws, sy = TH - wy / ws, sH = wy / ws;
      let dy = 0; if (sy < 0) { dy = -sy * ws; sH += sy; sy = 0; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = d.wall; g.fillRect(0, 0, W, dy + 1); }
      let dx = 0, dw = W; if (sx < 0) { dx = -sx * ws; sw += sx; sx = 0; } if (sx + sw > TW) { sw = TW - sx; } dw = sw * ws;
      g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.wall, sx * TS, sy * TS, sw * TS, sH * TS, dx, dy, dw, sH * ws);
      g.setTransform(ws * L.wk, 0, 0, -ws * L.wk, wx + WINX * ws * (1 - L.wk), wy - (L.wy - WINY * L.wk) * ws); this.weather(g);
      g.setTransform(ws, 0, 0, -ws, wx, wy); this.banners(g);
      if (d.night) this.lantern(g);
      // floor, in true perspective from the wall's foot to the bottom of the screen
      g.setTransform(s, 0, 0, -s, ox - cx * s, oy);
      const yb = -(H - oy) / s - 12, f1 = 1 - yb / EYE, x0 = cx - this.vw, x1 = cx + this.vw;
      g.fillStyle = d.fa; g.fillRect(x0, yb, x1 - x0, WY - yb);
      g.fillStyle = d.fb; g.beginPath();
      for (let i = -14; i < 32; i += 2) { const a = i * 60 - 30, b = a + 60; g.moveTo(cx + (a - cx) * WF, WY); g.lineTo(cx + (b - cx) * WF, WY); g.lineTo(cx + (b - cx) * f1, yb); g.lineTo(cx + (a - cx) * f1, yb); }
      g.fill();
      // the window's light lying on the boards
      g.fillStyle = d.pool; g.beginPath(); const pr = d.night ? 250 : title ? 100 : 150, px = title && !this.port ? 484 : 450, pc = d.night ? 1.06 : 1.04, ph = d.night ? .2 : .15;
      for (let i = 0; i < 36; i++) { const a = i / 36 * TAU, f = pc + Math.sin(a) * ph, X = cx + (px + Math.cos(a) * pr - cx) * f; g[i ? 'lineTo' : 'moveTo'](X, EYE * (1 - f)); } g.fill();
      if (d.night) { g.fillStyle = '#d89245'; g.beginPath(); for (let i = 0; i < 30; i++) { const a = i / 30 * TAU, f = 1.05 + Math.sin(a) * .12; g[i ? 'lineTo' : 'moveTo'](cx + (450 + Math.cos(a) * 150 - cx) * f, EYE * (1 - f)); } g.fill(); }
      else if (!title) { g.strokeStyle = d.fb; g.lineWidth = 5; g.beginPath(); for (const q of [-54, 54]) { const h = Math.sqrt(1 - (q / 150) * (q / 150)) * .15; g.moveTo(cx + (450 + q - cx) * (1.04 - h), EYE * (h - .04)); g.lineTo(cx + (450 + q - cx) * (1.04 + h), EYE * (-h - .04)); } g.stroke(); }
      g.strokeStyle = d.line; g.lineWidth = 1.1; g.beginPath();
      for (let i = -14; i < 32; i++) { const a = i * 60 - 30; g.moveTo(cx + (a - cx) * WF, WY); g.lineTo(cx + (a - cx) * f1, yb); const f = .86 + ((i * 37 + 700) % 11) * .06, X = cx + (a - cx) * f; g.moveTo(X, EYE * (1 - f)); g.lineTo(X + 60 * f, EYE * (1 - f)); }
      g.stroke();
    }
    weather(g) { // seen through the window
      const k = this.pal.fx, t = this.t; if (k !== 'rain' && k !== 'storm' && k !== 'snow') return;
      if (k === 'storm') { this.bolt -= .016; if (this.bolt < -5 - Math.sin(t) * 2) this.bolt = .3; if (this.bolt > 0 && (this.bolt * 20 | 0) % 2 === 0) { g.fillStyle = BONE; g.beginPath(); g.arc(WINX, WINY, WINR - 1, 0, TAU); g.fill(); g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(WINX - 20, WINY + 134); g.lineTo(WINX - 44, WINY + 50); g.lineTo(WINX - 8, WINY + 40); g.lineTo(WINX - 40, WINY - 60); g.stroke(); return; } }
      const snow = k === 'snow'; g[snow ? 'fillStyle' : 'strokeStyle'] = snow ? '#ffffff' : k === 'storm' ? '#9fc0c4' : '#dfe8e0'; g.lineWidth = 1.8; g.beginPath();
      for (let i = 0; i < 40; i++) { const a = this.amb[i], sp = snow ? .13 + a.s * .1 : 1.5 + a.s, u = ((a.x * 7.3 + i * .137) % 1) * 2 - 1, v = 1 - ((a.y + t * sp) % 1) * 2, x = u * WINR + (snow ? Math.sin(t + a.p) * 9 : v * 22), y = v * WINR; if (x * x + y * y > (WINR - 10) * (WINR - 10)) continue; if (snow) { const r = 1.6 + a.s * 2.6; g.moveTo(WINX + x + r, WINY + y); g.arc(WINX + x, WINY + y, r, 0, TAU); } else { g.moveTo(WINX + x, WINY + y); g.lineTo(WINX + x - 3.5, WINY + y - 16); } }
      if (snow) g.fill(); else g.stroke();
    }
    banners(g) {
      const d = this.pal, t = this.t, amp = d.fx === 'leaves' || d.fx === 'storm' ? 9 : 3.4, list = this.L.ban;
      for (let b = 0; b < list.length; b++) {
        if (d.night && list[b][1]) continue;
        const x = list[b][0], main = list[b][1], w = 23, top = this.L.beam, len = main ? 176 : 206, n = 7;
        const off = (u) => Math.sin(t * 1.5 + b * 1.3 - u * 2.2) * amp * u * u;
        g.fillStyle = d.night ? '#c9b48c' : BONE; g.beginPath(); for (let i = 0; i <= n; i++) g[i ? 'lineTo' : 'moveTo'](x - w + off(i / n), top - len * i / n); g.lineTo(x + off(1), top - len + 15); for (let i = n; i >= 0; i--) g.lineTo(x + w + off(i / n), top - len * i / n); g.fill();
        g.fillStyle = INK; g.fillRect(x - w - 5, top - 5, w * 2 + 10, 7);
        const m = off(.3), y = top - len * .34;
        if (main) { g.fillStyle = d.night ? '#0f3b44' : VERM; g.beginPath(); g.arc(x + m, y, 14.5, 0, TAU); g.fill(); g.strokeStyle = d.night ? '#c9b48c' : BONE; g.lineWidth = 4; g.beginPath(); g.moveTo(x + m - 11, y - 11); g.lineTo(x + m + 11, y + 11); g.stroke(); } else { g.strokeStyle = INK; g.lineWidth = 4.6; g.beginPath(); for (let i = 0; i < this.day; i++) { const q = off(.2 + i * .09); g.moveTo(x - 11 + q, top - 34 - i * 19); g.lineTo(x + 11 + q, top - 31 - i * 19); } g.stroke(); }
      }
    }
    lantern(g) {
      const t = this.t, sw = Math.sin(t * .9) * 5, fl = 1 + Math.sin(t * 9) * .012 + Math.sin(t * 23) * .01;
      const B = this.L.beam; for (const x of this.side ? [640] : [206, 694]) {
        const X = x + sw, y = B - 106; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(x, B + 2); g.lineTo(X, y + 26); g.stroke();
        g.fillStyle = '#24656a'; g.beginPath(); g.arc(X, y, 74 * fl, 0, TAU); g.fill(); g.fillStyle = '#5b7a5c'; g.beginPath(); g.arc(X, y, 50 * fl, 0, TAU); g.fill();
        g.fillStyle = '#f0a848'; g.beginPath(); g.ellipse(X, y, 23, 27, 0, 0, TAU); g.fill(); g.fillStyle = '#ffdf9a'; g.beginPath(); g.ellipse(X, y - 2, 12, 17, 0, 0, TAU); g.fill();
        g.strokeStyle = '#a85a1e'; g.lineWidth = 1.6; g.beginPath(); for (const q of [-13, 0, 13]) { const h = 23 * Math.sqrt(1 - q * q / 729); g.moveTo(X - h, y + q); g.lineTo(X + h, y + q); } g.stroke();
        g.fillStyle = INK; g.fillRect(X - 12, y + 24, 24, 6); g.fillRect(X - 12, y - 30, 24, 6);
      }
    }
    shadow(g, a, s, oy) {
      if (a.broken) return;
      const kx = clamp((a.x - 450) / 420, -.8, .8), ky = .3; // y in the world falls down the screen, toward the viewer
      g.setTransform(s * a.faceS, 0, s * kx, s * ky, this.ox + (a.x + kx * a.y) * s, oy + ky * a.y * s);
      g.fillStyle = this.pal.shade; g.beginPath(); figPath(g, a.J, a.kind); g.fill();
      if (!a.noSword) { g.beginPath(); swordPath(g, a.J[J_FH], a.J[J_FH + 1], a.J[J_SA]); g.fill(); }
      if (a.front) g.fillRect(-7, 0, 14, 118);
    }
    partShadows(g, s, oy) {
      if (!this.parts.length) return; g.fillStyle = this.pal.shade; g.beginPath(); g.setTransform(s, 0, 0, s, this.ox, oy);
      for (const p of this.parts) { const w = Math.max(p.ra, Math.abs(Math.cos(p.a)) * p.len / 2) + 3, k = clamp(1 - p.y / 260, .3, 1); g.moveTo(p.x + w * k, 3); g.ellipse(p.x, 3 + p.y * .1, w * k, 4.5 * k, 0, 0, TAU); } g.fill();
    }
    drawFighter(g, a, s, oy, bg) {
      const local = (x, y, f, dx, dy) => g.setTransform(s * f, 0, 0, -s, this.ox + (x + (dx || 0)) * s, oy - (y + (dy || 0)) * s), night = this.pal.night;
      if (bg) for (const q of a.trail) { local(q.x, q.y, q.f); g.fillStyle = (a.kind === 'player' ? this.pal.g0 : this.pal.g1)[Math.min(3, q.t / .24 * 4 | 0)]; g.beginPath(); figPath(g, q.J, a.kind); g.fill(); }
      if (a.broken) return;
      if (!bg) { local(a.x, a.y, a.faceS); g.fillStyle = INK; a.flat = INK; g.beginPath(); figPath(g, a.J, a.kind); g.fill(); g.beginPath(); if (!a.noSword) swordPath(g, a.J[J_FH], a.J[J_FH + 1], a.J[J_SA]); g.fill(); if (a.kind !== 'dummy') { a.flat = this.toneBg === BONE ? VERM : BONE; ribbon(g, a, a.sash); } a.flat = null; return; }
      // light from the round window: a misregistered second printing, just off the edge of the figure
      const lx = clamp((450 - a.x) / 90, -1, 1);
      if (a.kind === 'player') { const r = night ? 2.3 : 1.5; g.fillStyle = this.pal.rim; for (let k = 0; k < (night ? 2 : 1); k++) { local(a.x, a.y, a.faceS, k ? -lx * r * .6 : lx * r, r * (k ? .5 : .9)); g.fillStyle = k ? '#4fa3a6' : this.pal.rim; g.beginPath(); figPath(g, a.J, a.kind); g.fill(); if (k === 0 && night) continue; } }
      if (a.kind === 'player' && night) { local(a.x, a.y, a.faceS, lx * 2.1, 2); g.fillStyle = this.pal.rim; g.beginPath(); figPath(g, a.J, a.kind); g.fill(); }
      local(a.x, a.y, a.faceS);
      if (a.kind === 'player') drawPlayer(g, a, a.J, night ? '#8a6238' : '#6a4a3a'); else if (a.kind === 'straw') drawStraw(g, a, a.J); else drawDummy(g, a, a.J);
    }
    drawSmear(g, a, f, s, oy) {
      const J = a.J;
      // the gleam that says "now": the last beat of a heavy wind-up
      if (f.st === S.HEAVY && f.t > 17 && f.t < 27 && !a.broken) {
        const u = clamp((f.t - 17) / 9, 0, 1), r = 8 + Math.sin(u * PI) * 26, x = a.x + (J[J_FH] + Math.cos(J[J_SA]) * (BLADE - 3)) * a.faceS, y = a.y + J[J_FH + 1] + Math.sin(J[J_SA]) * (BLADE - 3);
        g.setTransform(s, 0, 0, -s, this.ox, oy); g.fillStyle = INK; star(g, x, y, 4, 4.5, r + 4, u * 1.2); g.fill(); g.fillStyle = a.kind === 'player' ? BONE : '#ffe9b0'; star(g, x, y, 4, 2.8, r, u * 1.2); g.fill();
      }
      if (f.st === S.GUARD && f.fresh && f.t <= C.PARRY_T + 1) { g.setTransform(s * a.faceS, 0, 0, -s, this.ox + a.x * s, oy - a.y * s); g.strokeStyle = BONE; g.lineWidth = 4.5 * (1 - f.t / 11); g.beginPath(); g.arc(6, 74, 48, -.75, .85); g.stroke(); }
      const m = a.smear; if (!m) return;
      const col = a.kind === 'player' ? BONE : STRAW, edge = a.kind === 'player' ? '#fffaf0' : '#f7823a', tone = this.tone > 0;
      g.setTransform(s * (a.faceS > 0 ? 1 : -1), 0, 0, -s, this.ox + a.x * s, oy - a.y * s);
      if (m.k === S.HEAVY) {
        const u = m.t / .22; if (u > 1) return; const x1 = 132, x0 = lerp(6, 104, u * u), w = 15 * (1 - u);
        for (let p = 0; p < 2; p++) { g.fillStyle = tone ? VERM : p ? edge : col; const k = p ? .4 : 1; g.beginPath(); g.moveTo(x0, 68); g.quadraticCurveTo(lerp(x0, x1, .72), 68 + w * 1.5 * k, x1, 66); g.quadraticCurveTo(lerp(x0, x1, .72), 66 - w * 1.5 * k, x0, 68); g.fill(); }
        g.strokeStyle = tone ? VERM : col; g.lineWidth = 2.6 * (1 - u); g.beginPath(); for (const [y, a0, l] of [[92, -10, 70], [48, 0, 84], [82, 26, 66], [34, -24, 50]]) { g.moveTo(a0 + u * 50, y); g.lineTo(a0 + l + u * 44, y); } g.stroke(); return;
      }
      const u = m.t / .24, air = m.k === S.AIRCUT; if (u > 1) return;
      const cx = 14, cy = 74, R = air ? 82 : 86, a0 = air ? 1.9 : 2.0, a1 = air ? -1.25 : -.72, hd = lerp(a0, a1, 1 - Math.pow(1 - clamp(u * 2.6 + .3, 0, 1), 2)), tl = lerp(a0, a1, Math.pow(u, 1.5)), T = 27 * (1 - u * u);
      for (let p = 0; p < 2; p++) {
        g.fillStyle = tone ? VERM : p ? edge : col; g.beginPath(); const n = 16, TT = p ? T * .34 : T;
        for (let i = 0; i <= n; i++) { const q = lerp(tl, hd, i / n); g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(q) * R, cy + Math.sin(q) * R); }
        for (let i = n; i >= 0; i--) { const v = i / n, q = lerp(tl, hd, v), r = R - TT * Math.pow(v, .8) * (1 - Math.pow(v, 9)); g.lineTo(cx + Math.cos(q) * r, cy + Math.sin(q) * r); }
        g.fill();
      }
    }

    // -------------------------------------------------------------- loose things
    stepFx(dt) {
      for (const e of this.fx) e.t += dt; for (let i = this.fx.length - 1; i >= 0; i--) if (this.fx[i].t >= this.fx[i].d) this.fx.splice(i, 1);
      for (const e of this.decals) e.t += dt; while (this.decals.length && this.decals[0].t > this.decals[0].d) this.decals.shift();
      let w = 0;
      for (const b of this.bits) {
        b.t += dt; if (b.t >= b.d) continue;
        if (b.k === 'dust') { b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= Math.exp(-5 * dt); b.vy *= Math.exp(-4 * dt); } else if (!b.rest) {
          const gr = b.k === 'straw' ? 420 : b.k === 'spark' ? 500 : 1000; b.vy -= gr * dt; if (b.k === 'straw') { b.vx *= Math.exp(-2.2 * dt); if (b.vy < -110) b.vy = -110; }
          b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt;
          if (b.y < 0 && b.k !== 'spark') { if (b.k === 'ink') { this.decals.push({ k: 'ink', x: b.x, y: rnd(-16, 6), r: b.r * rnd(1.4, 2.4), t: 0, d: 4 }); if (this.decals.length > 46) this.decals.shift(); continue; } if (b.k === 'chip' && b.vy < -140) { b.vy *= -.4; b.vx *= .6; b.y = 0; } else { b.rest = true; b.y = 1 - rnd(0, 12); b.a = b.k === 'straw' ? rnd(-.3, .3) : b.a; } }
        }
        this.bits[w++] = b;
      }
      this.bits.length = w; if (this.parts.length) { const n = dt > .02 ? 2 : 1; for (let i = 0; i < n; i++) this.stepParts(dt / n); }
      // the dummy sheds now and then
      if (this.sim && !this.sim.done) for (const a of this.a) if (a.kind !== 'player' && Math.abs(a.v[LN]) > 3 && Math.random() < .12) this.bit('straw', a.x, a.y + rnd(40, 90), rnd(-60, 60), rnd(0, 80), rnd(4, 8), STRAW, 2.4);
    }
    drawDecals(g) {
      for (const e of this.decals) {
        const u = e.t / e.d; g.globalAlpha = u > .6 ? (1 - u) / .4 : 1;
        if (e.k === 'ink') { g.fillStyle = INK; g.beginPath(); g.ellipse(e.x, e.y, e.r, e.r * .4, 0, 0, TAU); g.fill(); } else { g.strokeStyle = INK; for (let q = 0; q < 2; q++) { g.lineWidth = q ? 1.2 : 2.8; g.beginPath(); for (const l of e.l) { const n = q ? l.length : 6; for (let i = 0; i < n; i += 2) g[i ? 'lineTo' : 'moveTo'](e.x + l[i], e.y + l[i + 1] * .32); } g.stroke(); } }
      }
      g.globalAlpha = 1;
    }
    drawFx(g) {
      const tone = this.tone > 0;
      for (const b of this.bits) {
        const u = b.t / b.d;
        if (b.k === 'dust') { g.fillStyle = tone ? INK : this.pal.pool; g.beginPath(); g.arc(b.x, b.y + b.r * .4, b.r * Math.sin(Math.min(1, u * 1.15 + .25) * PI), 0, TAU); g.fill(); continue; }
        if (b.k === 'spark') { g.strokeStyle = tone ? VERM : b.c; g.lineWidth = b.r * (1 - u); g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * .045, b.y - b.vy * .045); g.stroke(); continue; }
        if (b.k === 'ink') { const v = Math.hypot(b.vx, b.vy) || 1, st = Math.min(2.4, v / 130); g.fillStyle = INK; g.beginPath(); limb(g, b.x, b.y, b.x - b.vx / v * b.r * st, b.y - b.vy / v * b.r * st, b.r, b.r * .25); g.fill(); continue; }
        const k = u > .8 ? (1 - u) / .2 : 1, c = Math.cos(b.a), s = Math.sin(b.a);
        if (b.k === 'straw') { g.strokeStyle = tone ? INK : b.c; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(b.x - c * b.r * .6, b.y - s * b.r * .6); g.lineTo(b.x + c * b.r * .6, b.y + s * b.r * .6); g.stroke(); } else { const r = b.r * k; g.fillStyle = tone ? INK : b.c; g.beginPath(); g.moveTo(b.x + c * r * 1.5, b.y + s * r * 1.5); g.lineTo(b.x - s * r * .7, b.y + c * r * .7); g.lineTo(b.x - c * r, b.y - s * r); g.lineTo(b.x + s * r * .5, b.y - c * r * .5); g.fill(); if (!tone) { g.strokeStyle = INK; g.lineWidth = .9; g.stroke(); } }
      }
      for (const e of this.fx) {
        if (e.t < 0) continue; const u = e.t / e.d;
        if (e.k === 'ring') { const r = e.r * (1 - Math.pow(1 - u, 3)), w = e.w * (1 - u); g.strokeStyle = tone ? VERM === this.toneBg ? BONE : VERM : e.c; g.lineWidth = w; g.beginPath(); g.arc(e.x, e.y, r, 0, TAU); g.stroke(); continue; }
        const pop = u < .3 ? .55 + u / .3 * .45 : 1, hollow = u > .45 ? (u - .45) / .55 : 0, r = e.r * pop * (1 + u * .2);
        for (let q = 0; q < 3; q++) {
          if (q === 2 && hollow <= 0) break;
          g.beginPath(); const n = e.n * 2, m = q === 0 ? 1.1 : q === 1 ? 1 : hollow * .98;
          for (let i = 0; i < n; i++) { const a = e.rot + i / n * TAU, j = e.j ? .72 + .56 * Math.abs(Math.sin(i * 12.9898 + e.sd)) : 1, rr = (i & 1 ? r * (e.n > 5 ? .42 : .16) : r * j) * m; g[i ? 'lineTo' : 'moveTo'](e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr); }
          g.closePath(); if (q === 2) { g.fillStyle = tone ? this.toneBg : e.b; g.fill(); } else { g.fillStyle = q ? (tone ? VERM : e.a) : INK; g.fill(); }
        }
      }
    }
    ambient(g, s, cx, dt) {
      const k = this.pal.fx, t = this.t, w = this.vw; let h = this.H / this.sc; const y0 = -h * .2;
      const n = k === 'leaves' ? 16 : k === 'snow' ? 40 : k === 'rain' || k === 'storm' ? 0 : k === 'embers' ? 26 : 24;
      if (!n) return; const ti = this.scene === 'title', side = ti && !this.port, x0 = side ? cx + w * .08 : cx - w * .6, W = side ? w * .5 : w * 1.2; if (ti && this.port) h *= .52; g.beginPath();
      if (k === 'leaves') {
        for (let i = 0; i < n; i++) { const a = this.amb[i], x = x0 + (a.x + t * (.16 + a.s * .16)) % 1 * W, y = y0 + (((a.y - t * .07 + Math.sin(t * 1.3 + a.p) * .05) % 1) + 1) % 1 * h, r = 4 + a.s * 5, b = t * (1 + a.s * 2) + a.p, c = Math.cos(b), q = Math.sin(b), f = Math.sin(t * 3 + a.p) * .4 + .6; g.moveTo(x + c * r * 1.5, y + q * r * 1.5); g.quadraticCurveTo(x - q * r * f, y + c * r * f, x - c * r * 1.5, y - q * r * 1.5); g.quadraticCurveTo(x + q * r * f, y - c * r * f, x + c * r * 1.5, y + q * r * 1.5); } g.fillStyle = '#f0b83c'; g.fill(); return;
      }
      for (let i = 0; i < n; i++) {
        const a = this.amb[i]; let x, y, r;
        if (k === 'snow') { x = (a.x + t * .02) % 1; y = 1 - (a.y + t * (.09 + a.s * .08)) % 1; r = 1.3 + a.s * 2.4; } else if (k === 'embers') { x = (a.x + t * .025) % 1; y = (a.y + t * (.05 + a.s * .06)) % 1; r = (.8 + a.s * 1.7) * (.7 + .3 * Math.sin(t * 6 + a.p)); } else { x = (a.x + t * .008 * (a.s + .3)) % 1; y = .2 + .75 * ((a.y + Math.sin(t * .3 + a.p) * .06 + 1) % 1); r = .6 + a.s * 1.3; }
        const X = x0 + x * W + Math.sin(t * .8 + a.p) * 9, Y = y0 + y * h; g.moveTo(X + r, Y); g.arc(X, Y, r, 0, TAU);
      }
      g.fillStyle = k === 'snow' ? '#ffffff' : k === 'embers' ? '#ffcf6a' : k === 'motes' ? '#e8c98d' : '#fbe3bd'; g.fill();
    }
  }
  DD.Stage = Stage;
  DD._render = { solve, PO, J_FH, J_SA, BLADE }; // for the test page
})(globalThis.DD || (globalThis.DD = {}));
