'use strict';
// The fight itself: a deterministic, fixed-step (60 frames a second) one-on-one duel.
// The same file runs in the page, in the night-training worker and in the offline trainer, so the dummy always
// learns the exact game you play. No drawing, no sound, no randomness in here.
(function (DD) {
  const C = {
    FPS: 60, W: 900, WALL: 34, BODY: 17, HP: 12, TIME: 45 * 60,
    TICK: 6, // a net picks an action every 6 frames
    DELAY: 12, // and sees its opponent as they were 12 frames (200 ms) ago, like a person would
    WALK_F: 3.7, WALK_B: 3.0, GRAV: 0.9, JUMP_V: 14, JUMP_VX: 4.7,
    DASH_T: 14, DASH_V: 11.5, DASH_INV0: 1, DASH_INV1: 9, DASH_CD: 34,
    CUT: { up: 8, on: 4, down: 14, reach: 100, dmg: 2, stun: 20, push: 8.5, step: 2.2 },
    HEAVY: { up: 26, on: 5, down: 26, reach: 128, dmg: 4, stun: 30, push: 12, step: 4 },
    AIRCUT: { up: 5, on: 12, down: 12, reach: 84, dmg: 2, stun: 20, push: 8 },
    PARRY_T: 7, PARRY_CD: 40, PARRY_STUN: 46, GUARD_MIN: 8, GUARD_DROP: 4, RECOIL: 17,
    BREAK_DMG: 2, BREAK_STUN: 34, CLASH: 15, HIT_INV: 12,
  };
  // What a fighter can be doing
  const S = { FREE: 0, GUARD: 1, CUT: 2, HEAVY: 3, DASH: 4, AIR: 5, AIRCUT: 6, STUN: 7, RECOIL: 8, LAG: 9, KO: 10 };
  // What a fighter can choose. "Forward" is always toward the opponent.
  const A = { IDLE: 0, FWD: 1, BACK: 2, GUARD: 3, CUT: 4, HEAVY: 5, DASH_F: 6, DASH_B: 7, JUMP: 8, JUMP_F: 9, JUMP_B: 10 };
  const ACTIONS = ['wait', 'step in', 'step back', 'guard', 'cut', 'heavy', 'dash in', 'dash out', 'jump', 'jump in', 'jump away'];
  // "Moves" are the things worth remembering about an opponent: 0 none, then
  const M = { NONE: 0, GUARD: 1, CUT: 2, HEAVY: 3, DASH_F: 4, DASH_B: 5, JUMP: 6, AIRCUT: 7 };
  const MOVES = ['nothing', 'guard', 'cut', 'heavy', 'dash in', 'dash out', 'jump', 'diving cut'];

  function fighter(x, face) {
    return {
      x, y: 0, vx: 0, vy: 0, push: 0, face, st: S.FREE, t: 0, dur: 0, dir: 0, hp: C.HP,
      dashCd: 0, parryCd: 0, inv: 0, hit: false, fresh: false, walk: 0, m1: 0, m2: 0, m3: 0, moveAge: 0, lastDmgAge: 999,
    };
  }
  const SNAP = 10; // x, y, vy, st, progress, hp, dashReady, m1, m2, m3

  class Sim {
    constructor(opts) {
      this.events = opts && opts.events ? [] : null;
      this.hist = [new Float32Array(SNAP * (C.DELAY + 1)), new Float32Array(SNAP * (C.DELAY + 1))];
      this.reset(opts);
    }
    // opts: x0, x1 start positions, hp0, hp1, time
    reset(opts) {
      const o = opts || {};
      const a = fighter(o.x0 ?? 290, 1), b = fighter(o.x1 ?? 610, -1);
      a.hp = o.hp0 ?? C.HP; b.hp = o.hp1 ?? C.HP;
      a.face = a.x <= b.x ? 1 : -1; b.face = -a.face;
      this.f = [a, b];
      this.frame = 0; this.time = o.time ?? C.TIME; this.done = false; this.winner = -1;
      if (this.events) this.events.length = 0;
      for (let k = 0; k <= C.DELAY; k++) { this.snap(0, k); this.snap(1, k); }
      return this;
    }
    emit(type, who, x, y, extra) { if (this.events) this.events.push({ type, who, x, y, extra, frame: this.frame }); }
    // Can this fighter start something new right now?
    canAct(i) {
      const p = this.f[i];
      return !this.done && (p.st === S.FREE || p.st === S.AIR || (p.st === S.GUARD && p.t >= C.GUARD_MIN));
    }
    snap(i, slot) {
      const p = this.f[i], h = this.hist[i], o = slot * SNAP;
      h[o] = p.x; h[o + 1] = p.y; h[o + 2] = p.vy; h[o + 3] = p.st;
      h[o + 4] = p.dur > 0 ? Math.min(1, p.t / p.dur) : Math.min(1, p.t / 30);
      h[o + 5] = p.hp; h[o + 6] = p.dashCd === 0 ? 1 : 0; h[o + 7] = p.m1; h[o + 8] = p.m2; h[o + 9] = p.m3;
    }
    begin(p, st, dur) { p.st = st; p.t = 0; p.dur = dur; p.hit = false; }
    move(p, m) { p.m3 = p.m2; p.m2 = p.m1; p.m1 = m; p.moveAge = 0; }

    control(i, a) {
      const p = this.f[i], q = this.f[1 - i];
      p.walk = 0;
      if (p.st === S.GUARD) {
        if (a === A.GUARD || p.t < C.GUARD_MIN) return;
        if (a === A.IDLE || a === A.FWD || a === A.BACK) { this.begin(p, S.LAG, C.GUARD_DROP); return; }
      } else if (p.st === S.AIR) {
        if (a === A.CUT || a === A.HEAVY) {
          this.begin(p, S.AIRCUT, 0); this.move(p, M.AIRCUT); this.emit('swing', i, p.x, p.y + 60, 'air');
        }
        return;
      } else if (p.st !== S.FREE) return;
      if (q.x !== p.x) p.face = q.x > p.x ? 1 : -1;
      const F = p.face;
      switch (a) {
        case A.FWD: p.walk = 1; p.vx = F * C.WALK_F; if (p.st !== S.FREE) this.begin(p, S.FREE, 0); break;
        case A.BACK: p.walk = -1; p.vx = -F * C.WALK_B; if (p.st !== S.FREE) this.begin(p, S.FREE, 0); break;
        case A.GUARD:
          if (p.st !== S.GUARD) {
            this.begin(p, S.GUARD, 0); p.fresh = p.parryCd === 0; p.parryCd = C.PARRY_CD; this.move(p, M.GUARD);
            this.emit('guard', i, p.x, p.y + 60);
          }
          break;
        case A.CUT: this.begin(p, S.CUT, C.CUT.up + C.CUT.on + C.CUT.down); this.move(p, M.CUT); this.emit('swing', i, p.x, 60, 'cut'); break;
        case A.HEAVY: this.begin(p, S.HEAVY, C.HEAVY.up + C.HEAVY.on + C.HEAVY.down); this.move(p, M.HEAVY); this.emit('charge', i, p.x, 60); break;
        case A.DASH_F: case A.DASH_B:
          if (p.dashCd > 0) { // still winded: it becomes a plain step
            p.walk = a === A.DASH_F ? 1 : -1; p.vx = p.walk > 0 ? F * C.WALK_F : -F * C.WALK_B;
            if (p.st !== S.FREE) this.begin(p, S.FREE, 0);
            break;
          }
          this.begin(p, S.DASH, C.DASH_T); p.dir = a === A.DASH_F ? F : -F; p.dashCd = C.DASH_CD + C.DASH_T;
          this.move(p, a === A.DASH_F ? M.DASH_F : M.DASH_B); this.emit('dash', i, p.x, 30, p.dir); break;
        case A.JUMP: case A.JUMP_F: case A.JUMP_B:
          this.begin(p, S.AIR, 0); p.vy = C.JUMP_V; p.vx = a === A.JUMP ? 0 : (a === A.JUMP_F ? F : -F) * C.JUMP_VX;
          this.move(p, M.JUMP); this.emit('jump', i, p.x, 0); break;
        default: break;
      }
    }

    // Is fighter i's blade live this frame, and what is it?
    blade(i) {
      const p = this.f[i];
      if (p.hit) return null;
      if (p.st === S.CUT) return p.t >= C.CUT.up && p.t < C.CUT.up + C.CUT.on ? C.CUT : null;
      if (p.st === S.HEAVY) return p.t >= C.HEAVY.up && p.t < C.HEAVY.up + C.HEAVY.on ? C.HEAVY : null;
      if (p.st === S.AIRCUT) return p.t >= C.AIRCUT.up && p.t < C.AIRCUT.up + C.AIRCUT.on ? C.AIRCUT : null;
      return null;
    }
    reaches(i, b) {
      const p = this.f[i], q = this.f[1 - i], d = (q.x - p.x) * p.face;
      if (d < -14 || d > b.reach + C.BODY) return false;
      if (b === C.CUT) return q.y < 80;
      if (b === C.HEAVY) return q.y < 46;
      return p.y - q.y > -45 && p.y - q.y < 118;
    }
    safe(q) {
      return q.inv > 0 || q.st === S.KO || (q.st === S.DASH && q.t >= C.DASH_INV0 && q.t <= C.DASH_INV1);
    }
    land(i, b) { // fighter i's blade b has met the other fighter
      const p = this.f[i], q = this.f[1 - i], F = p.face, mx = (p.x + q.x) / 2;
      p.hit = true;
      const facing = (p.x - q.x) * q.face >= 0;
      if (q.st === S.GUARD && facing) {
        if (q.fresh && q.t <= C.PARRY_T) {
          this.begin(p, S.STUN, C.PARRY_STUN); p.push = -F * 5; if (p.y > 0) p.vy = 4;
          q.st = S.FREE; q.t = 0; q.dur = 0; q.parryCd = 0; q.inv = 6;
          this.emit('parry', 1 - i, mx, 66 + q.y); return;
        }
        if (b !== C.HEAVY) {
          this.begin(p, S.RECOIL, C.RECOIL); p.push = -F * 5.5; q.push = F * 4; if (p.y > 0) p.vy = 5;
          this.emit('block', 1 - i, mx, 66 + q.y); return;
        }
        this.hurt(1 - i, C.BREAK_DMG, C.BREAK_STUN, F * b.push); this.emit('break', i, q.x, 60 + q.y, C.BREAK_DMG); return;
      }
      this.hurt(1 - i, b.dmg, b.stun, F * b.push);
      this.emit('hit', i, q.x - F * 8, 62 + q.y, b.dmg);
    }
    hurt(i, dmg, stun, push) {
      const q = this.f[i];
      q.hp = Math.max(0, q.hp - dmg); q.lastDmgAge = 0; q.push = push; q.vx = 0;
      if (q.y > 0) q.vy = Math.max(q.vy, 3);
      this.begin(q, S.STUN, stun);
    }

    physics(i) {
      const p = this.f[i];
      p.t++; p.moveAge++; p.lastDmgAge++;
      if (p.dashCd > 0) p.dashCd--;
      if (p.parryCd > 0 && p.st !== S.GUARD) p.parryCd--;
      if (p.inv > 0) p.inv--;
      switch (p.st) {
        case S.FREE: if (!p.walk) p.vx = 0; break;
        case S.CUT: p.vx = p.t < C.CUT.up + 2 ? p.face * C.CUT.step : 0; if (p.t >= p.dur) this.begin(p, S.FREE, 0); break;
        case S.HEAVY:
          p.vx = p.t > C.HEAVY.up - 9 && p.t < C.HEAVY.up + C.HEAVY.on ? p.face * C.HEAVY.step : 0;
          if (p.t === C.HEAVY.up) this.emit('swing', i, p.x, 60, 'heavy');
          if (p.t >= p.dur) this.begin(p, S.FREE, 0); break;
        case S.DASH: p.vx = p.dir * C.DASH_V * (p.t < 10 ? 1 : 0.5); if (p.t >= p.dur) { this.begin(p, S.FREE, 0); p.vx = 0; } break;
        case S.STUN:
          p.vx = 0;
          if (p.t >= p.dur) { if (p.y > 0) this.begin(p, S.AIR, 0); else this.begin(p, S.FREE, 0); p.inv = C.HIT_INV; }
          break;
        case S.RECOIL: case S.LAG: p.vx = 0; if (p.t >= p.dur && p.y <= 0) this.begin(p, S.FREE, 0); break;
        case S.GUARD: case S.KO: p.vx = 0; break;
        default: break;
      }
      if (p.y > 0 || p.vy > 0) {
        p.y += p.vy; p.vy -= C.GRAV;
        if (p.y <= 0) {
          p.y = 0; p.vy = 0; this.emit('land', i, p.x, 0);
          if (p.st === S.AIRCUT) { this.begin(p, S.LAG, C.AIRCUT.down); p.vx = 0; }
          else if (p.st === S.AIR) { this.begin(p, S.FREE, 0); p.vx = 0; }
        }
      }
      p.x += p.vx + p.push; p.push *= 0.8; if (Math.abs(p.push) < 0.1) p.push = 0;
      p.x = Math.min(C.W - C.WALL, Math.max(C.WALL, p.x));
    }

    step(a0, a1) {
      if (this.done) return;
      const [p, q] = this.f;
      this.control(0, a0); this.control(1, a1);
      this.physics(0); this.physics(1);
      // Bodies do not overlap on the ground (a dash slips through)
      if (p.y < 60 && q.y < 60 && p.st !== S.DASH && q.st !== S.DASH) {
        const d = q.x - p.x, gap = C.BODY * 2 - Math.abs(d);
        if (gap > 0) {
          const s = d >= 0 ? 1 : -1, k = Math.min(gap / 2, 5);
          p.x = Math.min(C.W - C.WALL, Math.max(C.WALL, p.x - s * k)); q.x = Math.min(C.W - C.WALL, Math.max(C.WALL, q.x + s * k));
        }
      }
      const b0 = this.blade(0), b1 = this.blade(1);
      const h0 = b0 && !this.safe(q) && this.reaches(0, b0), h1 = b1 && !this.safe(p) && this.reaches(1, b1);
      if (h0 && h1 && b0 === b1) {
        p.hit = q.hit = true;
        this.begin(p, S.RECOIL, C.CLASH); this.begin(q, S.RECOIL, C.CLASH); p.push = -p.face * 8; q.push = -q.face * 8;
        this.emit('clash', 0, (p.x + q.x) / 2, 66 + Math.min(p.y, q.y));
      } else {
        if (h0) this.land(0, b0);
        if (h1) this.land(1, b1);
      }
      this.frame++;
      const slot = this.frame % (C.DELAY + 1);
      this.snap(0, slot); this.snap(1, slot);
      if (p.hp <= 0 || q.hp <= 0 || this.frame >= this.time) {
        this.done = true;
        this.winner = p.hp === q.hp ? -1 : p.hp > q.hp ? 0 : 1;
        if (p.hp <= 0) this.begin(p, S.KO, 0);
        if (q.hp <= 0) this.begin(q, S.KO, 0);
        this.emit('end', this.winner, 0, 0, p.hp <= 0 || q.hp <= 0 ? 'ko' : 'time');
      }
    }

    // What fighter i can see, as numbers for a net. Itself: now. Its opponent: 200 ms ago.
    observe(i, out) {
      const p = this.f[i], h = this.hist[1 - i], o = ((this.frame + 1) % (C.DELAY + 1)) * SNAP;
      const qx = h[o], face = qx > p.x ? 1 : qx < p.x ? -1 : p.face;
      out.fill(0);
      let k = 0;
      out[k++] = 1;
      out[k++] = p.hp / C.HP; out[k++] = h[o + 5] / C.HP; out[k++] = (p.hp - h[o + 5]) / C.HP;
      out[k++] = 1 - this.frame / this.time;
      out[k++] = (face > 0 ? p.x : C.W - p.x) / C.W; // room behind me
      out[k++] = (face > 0 ? C.W - qx : qx) / C.W; // room behind them
      const d = Math.abs(qx - p.x);
      out[k++] = d / 400; out[k++] = d < 117 ? 1 : 0; out[k++] = Math.max(0, 1 - Math.abs(d - 120) / 60); out[k++] = Math.max(0, 1 - Math.abs(d - 175) / 60);
      out[k++] = p.y / 110; out[k++] = p.vy / 14; out[k++] = p.dashCd / 48; out[k++] = p.parryCd / 40;
      out[k + (p.st === S.AIR ? 1 : p.st === S.GUARD ? 2 : p.st === S.FREE ? 0 : 3)] = 1; k += 4;
      out[k++] = h[o + 1] / 110; out[k++] = h[o + 2] / 14; out[k++] = h[o + 6]; out[k++] = h[o + 4];
      out[k + h[o + 3]] = 1; k += 11;
      out[k + h[o + 7]] = 1; k += 8; out[k + h[o + 8]] = 1; k += 8; out[k + h[o + 9]] = 1; k += 8; // their last three moves
      out[k + p.m1] = 1; k += 8; // my last move
      return out;
    }
  }
  const OBS = 15 + 4 + 4 + 11 + 32;
  Object.assign(DD, { C, S, A, M, ACTIONS, MOVES, OBS, NA: ACTIONS.length, Sim });
})(globalThis.DD || (globalThis.DD = {}));
