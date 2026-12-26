'use strict';
// Keyboard, touch pad and gamepad, turned into one of the eleven actions each frame.
(function (DD) {
  const A = () => DD.A;
  const KEYS = {
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyW: 'jump', ArrowUp: 'jump', Space: 'jump',
    KeyJ: 'cut', KeyZ: 'cut', KeyK: 'heavy', KeyX: 'heavy', KeyL: 'guard', KeyC: 'guard', KeyS: 'guard', ArrowDown: 'guard',
    ShiftLeft: 'dash', ShiftRight: 'dash', KeyI: 'dash',
  };
  const BUFFER = 8; // frames an early press is remembered
  class Input {
    constructor() {
      this.held = {}; this.buf = null; this.ttl = 0; this.stick = 0; this.padDir = 0; this.padHeld = {}; this.enabled = false; this.onPause = null; this.onTouch = null;
      addEventListener('keydown', (e) => {
        if (/^(TEXTAREA|SELECT|INPUT)$/.test(e.target.tagName)) return;
        if (e.code === 'Escape' || e.code === 'KeyP') { if (this.onPause) this.onPause(); return; }
        const k = KEYS[e.code]; if (!k || !this.enabled) return;
        e.preventDefault(); if (e.repeat) return;
        this.held[k] = true; this.press(k);
      });
      addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k) this.held[k] = false; });
      addEventListener('blur', () => this.clear());
    }
    clear() { this.held = {}; this.buf = null; this.stick = 0; }
    press(k) { if (k !== 'left' && k !== 'right') { this.buf = k; this.ttl = BUFFER; } }
    bindPad(stick, keys) {
      const knob = stick.querySelector('i'); let id = null, ox = 0, oy = 0, up = false;
      const put = (x, y) => { knob.style.transform = `translate(${x}px,${y}px)`; };
      stick.addEventListener('pointerdown', (e) => { e.preventDefault(); id = e.pointerId; try { stick.setPointerCapture(id); } catch (_) { /* fine */ } const r = stick.getBoundingClientRect(); ox = r.left + r.width / 2; oy = r.top + r.height / 2; if (Math.abs(e.clientX - ox) < 22) ox = e.clientX; oy = e.clientY; up = false; move(e); });
      const move = (e) => { if (e.pointerId !== id) return; const dx = e.clientX - ox, dy = e.clientY - oy; this.stick = dx > 12 ? 1 : dx < -12 ? -1 : 0; put(Math.max(-52, Math.min(52, dx)), Math.max(-26, Math.min(26, dy))); if (dy < -42 && !up) { up = true; this.press('jump'); } if (dy > -18) up = false; };
      const end = (e) => { if (e.pointerId !== id) return; id = null; this.stick = 0; put(0, 0); };
      stick.addEventListener('pointermove', move); stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
      for (const b of keys.querySelectorAll('button')) {
        const k = b.dataset.k, off = () => { this.held[k] = false; b.classList.remove('down'); };
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (_) { /* fine */ } this.held[k] = true; b.classList.add('down'); this.press(k); });
        b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
        b.addEventListener('contextmenu', (e) => e.preventDefault());
      }
    }
    gamepad() {
      let g = null; try { g = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(Boolean); } catch (_) { return; }
      if (!g) { this.padDir = 0; return; }
      const on = (n) => !!(g.buttons[n] && g.buttons[n].pressed), ax = g.axes[0] || 0;
      this.padDir = on(14) || ax < -0.4 ? -1 : on(15) || ax > 0.4 ? 1 : 0;
      const now = { jump: on(0) || on(12), cut: on(2), heavy: on(3), dash: on(1) || on(5), guard: on(4) || on(6) || on(7) };
      for (const k in now) { if (now[k] && !this.padHeld[k]) this.press(k); if (!!now[k] !== !!this.padHeld[k]) this.held[k] = now[k]; }
      this.padHeld = now;
    }
    // The action for fighter i this frame
    next(sim, i) {
      const a = A(), p = sim.f[i], q = sim.f[1 - i], H = this.held;
      const dir = (H.right ? 1 : 0) - (H.left ? 1 : 0) || this.stick || this.padDir, fwd = q.x >= p.x ? 1 : -1, rel = dir * fwd;
      if (this.buf) {
        const k = this.buf, air = p.st === DD.S.AIR;
        const ok = sim.canAct(i) && !(air && (k === 'jump' || k === 'dash' || k === 'guard')) && !(k === 'dash' && p.dashCd > 0);
        if (ok) {
          this.buf = null;
          if (k === 'cut') return a.CUT;
          if (k === 'heavy') return a.HEAVY;
          if (k === 'guard') return a.GUARD;
          if (k === 'dash') return rel < 0 ? a.DASH_B : a.DASH_F;
          return rel > 0 ? a.JUMP_F : rel < 0 ? a.JUMP_B : a.JUMP;
        }
        if (--this.ttl <= 0) this.buf = null;
      }
      if (H.guard) return a.GUARD;
      return rel > 0 ? a.FWD : rel < 0 ? a.BACK : a.IDLE;
    }
  }
  DD.Input = Input;
})(globalThis.DD || (globalThis.DD = {}));
