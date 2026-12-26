'use strict';
// The week: mornings, bouts, nights and the reckoning on Sunday. Ties the sim, the nets, the stage and the page together.
(function (DD) {
  const $ = (id) => document.getElementById(id);
  const { C, A, S, M } = DD, KEY = 'dont-teach-the-dummy.v1', DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const pct = (x) => Math.round(x * 100) + '%', num = (n) => Math.round(n).toLocaleString('en-US');
  const audio = DD.audio || new Proxy({}, { get: () => () => {} });
  const belts = () => DD.BELTS || [];
  const beltNet = (id) => { const b = belts().find((x) => x.id === id) || belts()[0]; return b ? b.net : DD.encodeNet(new DD.Net([DD.OBS, 64, 64, DD.NA], 3)); };

  // ---- What is remembered between visits ----
  let week = null;
  try { week = JSON.parse(localStorage.getItem(KEY)); if (!week || week.v !== 1 || !week.net) week = null; } catch (_) { week = null; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(week)); } catch (_) { /* private mode: the week lasts as long as the tab */ } };

  // ---- Page furniture ----
  const stage = new DD.Stage($('stage')), input = new DD.Input(), hall = $('hall');
  let screen = 'title', duel = null, paused = false, touch = matchMedia('(pointer: coarse)').matches;
  function show(name) {
    screen = name; $('app').dataset.screen = name || 'bout'; if (name && name !== 'pause') { $('call').className = ''; $('call').textContent = ''; }
    for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== 's-' + name;
    const el = name && $('s-' + name); if (el) el.scrollTop = 0;
    $('hint').hidden = touch || !!name || !(duel && duel.human && !duel.lesson && (!duel.week || week.day < 3));
    $('btn-pause').hidden = !(duel && duel.human && !name);
    $('pad').hidden = !(touch && duel && duel.human && !name);
    $('hud').hidden = !duel || name === 'night' || name === 'result' || name === 'morning';
    $('mind').hidden = !(duel && duel.mind && (!name || name === 'archive')); $('bubble').hidden = $('expect').hidden = true; $('btn-done').hidden = !(duel && duel.replay && !name);
    input.enabled = !!(duel && duel.human && !name); if (input.enabled) $('stage').focus({ preventScroll: true });
    fit();
  }
  function fit() { const r = $('stage').getBoundingClientRect(); if (r.width && r.height) stage.resize(r.width, r.height, window.devicePixelRatio || 1); }
  new ResizeObserver(fit).observe($('stage'));
  addEventListener('pointerdown', (e) => { audio.unlock(); if (e.pointerType === 'touch' && !touch) { touch = true; show(screen); } }, true);
  addEventListener('keydown', () => audio.unlock(), true);
  function call(text, small, stay) { const c = $('call'); c.className = ''; void c.offsetWidth; c.textContent = text; c.className = 'on' + (small ? ' small' : '') + (stay ? ' stay' : ''); }
  function on(id, fn, sound) { $(id).addEventListener('click', (e) => { audio.unlock(); audio.ui(sound || 'tap'); fn(e); }); }
  for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', () => { audio.ui('back'); title(); });
  let muted = false; try { muted = localStorage.getItem(KEY + '.mute') === '1'; } catch (_) { /* fine */ }
  const mute = () => { audio.setMuted(muted); $('btn-sound').textContent = muted ? 'Sound off' : 'Sound on'; }; mute();
  on('btn-sound', () => { muted = !muted; mute(); try { localStorage.setItem(KEY + '.mute', muted ? '1' : '0'); } catch (_) { /* fine */ } });
  $('pips0').innerHTML = $('pips1').innerHTML = '<i></i>'.repeat(C.HP);
  $('bars').innerHTML = DD.ACTIONS.map((a) => `<div><i></i><em>${a}</em></div>`).join('');
  input.bindPad($('stick'), $('keys')); input.onPause = () => { if (screen === 'pause') resume(); else pause(); };

  // ---- One bout on the stage ----
  // sides: {human} | {pilot} | {acts: Uint8Array, one per tick} | {script(sim) -> action}
  function begin(o) {
    paused = false;
    const sim = new DD.Sim({ events: true }); sim.reset(o.reset);
    duel = Object.assign({ sim, act: [0, 0], acc: 0, wait: o.quick ? 0 : 1.25, slow: 0, over: 0, speed: 1, thought: null, tally: tally(), human: !!o.sides[0].human, ended: false }, o);
    stage.setScene(o.scene || 'day', { day: o.day || 1 }); stage.setCast(o.sides[0].kind, o.sides[1].kind);
    $('name0').textContent = o.sides[0].name || ''; $('name1').textContent = o.sides[1].name || '';
    input.clear(); readout(); pips();
    if (o.rec) o.rec.start(sim);
    if (!o.quick) { call(o.title || 'Ready'); setTimeout(() => { if (duel && duel.sim === sim) { call('Begin'); audio.ui('start'); } }, 1050); }
  }
  const tally = () => ({ hits: [0, 0], heavy: [0, 0], parry: [0, 0], block: [0, 0], dmg: [0, 0], guess: 0, moves: 0 });
  const MOVE_OF = [0, 0, 0, M.GUARD, M.CUT, M.HEAVY, M.DASH_F, M.DASH_B, M.JUMP, M.JUMP, M.JUMP];
  const seer = { p: new Float32Array(9), ready: false };
  function foresee(net, sim) { // what does the straw copy think you will do next?
    const o = DD.Ghost.odds(net, sim, 0), air = sim.f[0].y > 0; let z = 0; seer.p.fill(0);
    for (let k = 0; k < o.length; k++) { const mv = MOVE_OF[k]; if (mv) { seer.p[mv === M.CUT && air ? M.AIRCUT : mv] += o[k]; z += o[k]; } }
    for (let k = 0; k < 9; k++) seer.p[k] /= z || 1; seer.ready = true;
  }
  function stepDuel() {
    const d = duel, s = d.sim;
    if (d.replay && s.frame >= d.sides[0].frames.length) { s.done = true; d.over = d.over || 0.001; return; }
    if (s.frame % C.TICK === 0) {
      const t = s.frame / C.TICK;
      for (let i = 0; i < 2; i++) {
        const c = d.sides[i];
        if (c.pilot) {
          if (s.canAct(i)) { d.act[i] = c.pilot.act(s, i); if (i === 1) think(c.pilot); } else d.act[i] = DD.idleFor(s, i);
        } else if (c.acts) d.act[i] = c.acts[t] || 0;
      }
      if (d.replay && s.canAct(1)) { d.replay.act(s, 1); d.replay.last = d.sides[1].frames[s.frame] || 0; think(d.replay); }
      if (d.ghost && s.canAct(0)) foresee(d.ghost, s);
    }
    for (let i = 0; i < 2; i++) { const c = d.sides[i]; if (c.human) d.act[i] = input.next(s, i); else if (c.frames) d.act[i] = c.frames[s.frame] || 0; else if (c.script) d.act[i] = c.script(s, i); }
    if (d.rec) d.rec.frame(s, d.act[0], d.act[1]);
    const before = s.f[0].m1, age = s.f[0].moveAge;
    s.step(d.act[0], d.act[1]);
    if (d.ghost && seer.ready && (s.f[0].moveAge <= 1 && (age > 1 || before !== s.f[0].m1))) guess(s.f[0].m1);
    for (const e of s.events) { stage.event(e); audio.event(e, d.scene === 'night' ? 0.35 : d.human ? 1 : 0.6); count(e); if (d.onEvent) d.onEvent(e); }
    s.events.length = 0;
    if (s.done && !d.over) { d.over = 0.001; d.slow = 1; }
  }
  function count(e) {
    const t = duel.tally;
    if (e.type === 'hit' || e.type === 'break') { t.hits[e.who]++; t.dmg[e.who] += e.extra || 0; if (e.extra === C.HEAVY.dmg || e.type === 'break') t.heavy[e.who]++; pips(); }
    if (e.type === 'parry') { t.parry[e.who]++; if (duel.human) call(e.who === 0 ? 'Parried' : 'It parried', true); if (duel.lesson) duel.told2 = duel.sim.frame; }
    if (e.type === 'block') t.block[e.who]++;
    if (e.type === 'end') { pips(); if (!duel.quick) call(e.extra === 'time' ? 'Time' : e.who === 0 ? (duel.human ? 'Down it goes' : 'Down') : duel.human ? 'You are down' : 'Down'); }
  }
  function guess(mv) {
    const t = duel.tally; let m = 1; for (let k = 2; k < 9; k++) if (seer.p[k] > seer.p[m]) m = k;
    t.moves++; const right = m === mv; if (right) { t.guess++; duel.right = performance.now(); }
    if (duel.replay) { readout(); return; }
    if (right && seer.p[m] > 0.62 && t.moves > 3 && performance.now() - (duel.said || 0) > 7000) { duel.said = performance.now(); call('It saw that coming', true); }
    readout();
  }
  function readout() {
    const r = $('read'), t = duel && duel.tally; if (!duel) return;
    r.hidden = !duel.human && !duel.replay; const on = duel.ghost && t.moves > 0;
    $('read-n').textContent = on ? pct(t.guess / t.moves) : '\u2013'; $('read-t').textContent = duel.ghost ? 'of your moves guessed' : 'nothing on you yet';
    r.classList.toggle('hot', !!on && t.guess / t.moves > 0.45);
  }
  function pips() { for (let i = 0; i < 2; i++) { const k = $('pips' + i).children, hp = duel.sim.f[i].hp; for (let n = 0; n < k.length; n++) k[n].classList.toggle('off', n >= hp); stage.setDamageLook(i, 1 - hp / C.HP); } }

  // ---- The mind, shown live ----
  let bubbleAt = 0, bubbleText = '', brainAt = 0;
  function think(p) {
    const q = p.q, o = [...q.keys()].sort((a, b) => q[b] - q[a]); duel.thought = { q, pick: p.last, order: o, net: p.net };
    const now = performance.now(); if (now - bubbleAt > 170 || q[o[0]] - q[o[1]] > 0.25) { bubbleText = DD.ACTIONS[p.last]; bubbleAt = now; $('bubble').textContent = bubbleText; $('bubble').classList.toggle('sure', q[o[0]] - q[o[1]] > 0.25); }
  }
  const netCanvas = $('net'), nctx = netCanvas.getContext('2d');
  function drawMind(now) {
    const t = duel && duel.thought; if (!t || $('mind').hidden || now - brainAt < 90) return; brainAt = now;
    const hi = t.q[t.order[0]], lo = t.q[t.order[10]], span = Math.max(0.05, hi - lo), bars = $('bars').children;
    if (bars[0].offsetParent) for (let k = 0; k < 11; k++) { bars[k].firstChild.style.height = 6 + 60 * ((t.q[k] - lo) / span) + 'px'; bars[k].classList.toggle('on', k === t.pick); }
    else $('top3').innerHTML = t.order.slice(0, 3).map((k) => `<li><span>${DD.ACTIONS[k]}</span><span>${t.q[k] >= 0 ? '+' : '\u2212'}${Math.abs(t.q[k]).toFixed(2)}</span></li>`).join('');
    const W = netCanvas.clientWidth, H = netCanvas.clientHeight, r = Math.min(2, devicePixelRatio || 1);
    if (netCanvas.width !== W * r) { netCanvas.width = W * r; netCanvas.height = H * r; }
    nctx.setTransform(r, 0, 0, r, 0, 0); nctx.clearRect(0, 0, W, H);
    const blocks = [[t.net.acts[0], 8, 1], [t.net.acts[1], 8, 0.5], [t.net.acts[2], 8, 0.7], [t.net.acts[3], 1, 0]], cell = Math.min(H / 11, W / 32); let x = 0;
    blocks.forEach(([a, cols, gain], b) => {
      const rows = Math.ceil(a.length / cols), y0 = (H - rows * cell) / 2;
      for (let k = 0; k < a.length; k++) {
        const v = b === 3 ? (a[k] - lo) / span : Math.min(1, Math.abs(a[k]) * gain), cx = x + (k % cols) * cell, cy = y0 + ((k / cols) | 0) * cell;
        nctx.fillStyle = b === 3 && k === t.pick ? '#e2421f' : v > 0.75 ? '#f3e6cf' : v > 0.4 ? '#e9b44c' : v > 0.12 ? '#94602c' : '#33261f';
        nctx.fillRect(cx, cy, cell - 1.5, cell - 1.5);
      }
      x += cols * cell + (W - cell * 25) / 3;
    });
  }

  // ---- The clock that drives it all ----
  let last = performance.now(), musicAt = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; input.gamepad();
    const d = duel;
    if (d && !paused) {
      if (d.wait > 0) { d.wait -= dt; input.buf = null; }
      else if (stage.hitstop > 0) stage.hitstop = Math.max(0, stage.hitstop - dt * (d.speed > 1.5 ? 3 : 1));
      else if (!d.sim.done) { d.acc = Math.min(0.12, d.acc + dt * d.speed); while (d.acc >= 1 / 60 && !d.sim.done) { d.acc -= 1 / 60; stepDuel(); if (stage.hitstop > 0) break; } }
      if (d.over) { d.over += dt; if (d.over > (d.quick ? 0.9 : 2.3) && !d.ended) { d.ended = true; d.onEnd(d.sim.winner, d); } }
      if (duel && !$('hud').hidden) { const sec = Math.max(0, Math.ceil((d.sim.time - d.sim.frame) / 60)), c = $('clock'), v = sec > 200 ? '\u221e' : String(sec); if (c.textContent !== v) { c.textContent = v; c.parentNode.classList.toggle('low', sec <= 10); } }
      if (now - musicAt > 600 && d.human) { musicAt = now; audio.music('day', 1 - Math.min(d.sim.f[0].hp, d.sim.f[1].hp) / C.HP); }
    }
    const s = duel && duel.sim, slow = d && d.over && d.over < 1 && !d.quick ? 0.35 : 1;
    stage.draw(s, paused ? 0 : dt * slow * (d && d.speed > 1.5 ? 1.6 : 1), { alpha: d ? Math.min(1, d.acc * 60) : 1, thought: d ? d.thought : null });
    const b = $('bubble'), showB = !!(d && d.mind && d.thought && !d.over && !paused && (!screen || screen === 'archive') && d.wait <= 0);
    if (b.hidden === showB) b.hidden = !showB;
    if (showB) { const p = stage.project(d.sim.f[1].x, d.sim.f[1].y + 142), w = b.offsetWidth, L = $('stage').offsetLeft, W = L + $('stage').clientWidth; b.style.transform = `translate(${Math.max(L + 6, Math.min(W - w - 6, L + p.x - w / 2))}px,${Math.max(58, p.y - 34)}px)`; }
    const x = $('expect'), showX = showB && !!d.replay && !!d.ghost && seer.ready; if (x.hidden === showX) x.hidden = !showX;
    if (showX) {
      let m = 1; for (let k = 2; k < 9; k++) if (seer.p[k] > seer.p[m]) m = k;
      if (now - (d.toldX || 0) > 260) { d.toldX = now; x.textContent = `It expects: ${DD.MOVES[m]} ${pct(seer.p[m])}`; }
      x.classList.toggle('right', now - (d.right || -1e9) < 700);
      const f = d.sim.f[0], p = stage.project(f.x, f.y + 142), w = x.offsetWidth, L = $('stage').offsetLeft, near = Math.abs(p.x - stage.project(d.sim.f[1].x, 0).x) < (w + b.offsetWidth) / 2 + 12;
      x.style.transform = `translate(${Math.max(L + 6, Math.min(L + $('stage').clientWidth - w - 6, L + p.x - w / 2))}px,${Math.max(58, p.y - (near ? 76 : 34))}px)`;
    }
    drawMind(now);
  }
  function pause() { if (!duel || !duel.human || screen || duel.over) return; paused = true; show('pause'); }
  function resume() { paused = false; show(null); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  on('btn-pause', pause); on('btn-resume', resume);
  on('btn-quit', () => { paused = false; if (duel.week) { duel.sim.f[0].hp = 0; duel.sim.done = true; duel.sim.winner = 1; const d = duel; d.ended = true; d.gaveUp = true; d.onEnd(1, d); } else if (duel.lesson) leaveLesson(); else title(); }, 'back');

  // ---- Title and side rooms ----
  function title() {
    if (night) { night.cancel(); night = null; }
    duel = null; paused = false; stage.setScene('title', { day: week ? Math.min(7, week.day) : 1 }); stage.setCast('player', 'dummy'); audio.music('title', 0.4); show('title');
    const c = $('btn-continue'); c.hidden = !week; if (week) c.textContent = week.phase === 'end' ? 'See how the week went' : week.phase === 'night' ? `Continue ${DAYS[week.day - 1]} night` : `Continue ${DAYS[week.day - 1]}`;
    $('btn-start').textContent = week && week.phase !== 'end' ? 'Start over' : 'Start the week'; $('btn-start').classList.toggle('go', c.hidden);
  }
  const COURSES = [['white', 'A beginner', 'Knows which end of the sword to hold, and still fumbles. Start here.'], ['yellow', 'A regular', 'Punishes sloppy misses from the first bell. Expect to lose some days.'], ['black', 'The best it has been', 'Its whole training run behind it. None of our scripted fighters can live with it. You are welcome to try.']];
  const FUMBLE = { white: 0.16, yellow: 0.11, black: 0.02 }; // how often it takes its second-best idea
  const meter = (b, col) => `<u style="--w:${Math.round((b.winRate || 0) * 100)}%;--b:${col || '#e9b44c'}"></u>`;
  const beltLine = (b) => (b ? `${num(b.bouts)} practice bouts. Beats the scripted test fighters ${pct(b.winRate || 0)} of the time.` : '');
  on('btn-start', () => {
    $('courses').innerHTML = COURSES.map(([id, n, t]) => { const b = belts().find((x) => x.id === id); return `<button type="button" data-c="${id}"><b>${n}</b><span>${t} ${b ? beltLine(b) : ''}</span>${b ? meter(b) : ''}</button>`; }).join('');
    $('course-warn').hidden = !(week && week.phase !== 'end'); if (week) $('course-warn').textContent = `Picking one ends the week you are in (${DAYS[Math.min(7, week.day) - 1]}).`;
    show('course');
  });
  $('courses').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; audio.ui('stamp'); week = { v: 1, course: b.dataset.c, day: 1, wins: [], net: beltNet(b.dataset.c), ghost: null, recs: [], notes: null, guess: [], nights: [], phase: 'morning' }; save(); morning(); });
  on('btn-continue', () => { if (week.phase === 'end') ending(); else if (week.phase === 'night') goNight(); else morning(); }, 'start');
  on('btn-how', () => show('how'));
  on('btn-spar', () => {
    const mine = week ? [['mine', 'Your dummy', `As it stands on ${DAYS[Math.min(7, week.day) - 1]}. ${week.nights.length} ${week.nights.length === 1 ? 'night' : 'nights'} of studying you.`]] : [];
    if (week && week.ghost) mine.push(['self', 'The straw you', 'Your own habits, on the other side of the hall.']);
    $('spars').innerHTML = mine.map(([id, n, t]) => `<button type="button" data-s="${id}"><b>${n}</b><span>${t}</span></button>`).join('') + belts().map((b) => `<button type="button" data-s="${esc(b.id)}"><b>${esc(b.name)}</b><span>${beltLine(b)}</span>${meter(b)}</button>`).join('');
    $('code-msg').textContent = ''; show('spar');
  });
  $('spars').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { audio.ui('start'); spar(b.dataset.s); } });
  on('btn-code', () => { try { const n = DD.decodeNet($('code').value.trim()); if (n.sizes[0] !== DD.OBS || n.sizes[n.sizes.length - 1] !== DD.NA) throw 0; spar('code', n); } catch (_) { $('code-msg').textContent = 'That is not a whole dummy brain. Copy all of it, from the first number to the last letter.'; } });
  function rival(id, net) {
    if (id === 'self') return { kind: 'straw', name: 'The straw you', pilot: DD.Ghost.pilot(DD.decodeNet(week.ghost), { temp: 1 }) };
    const b = belts().find((x) => x.id === id), n = net || DD.decodeNet(id === 'mine' ? week.net : beltNet(id));
    return { kind: 'dummy', name: id === 'mine' ? 'Your dummy' : id === 'code' ? 'A visitor' : b ? b.name : 'Dummy', pilot: new DD.Pilot(n, { temp: 0.03 }) };
  }
  function spar(id, net) {
    const r = rival(id, net); if (r.pilot && !r.pilot.q) r.pilot.q = null;
    begin({ title: r.name, day: 1 + ((Math.random() * 7) | 0), sides: [{ human: true, kind: 'player', name: 'You' }, r], mind: r.pilot instanceof DD.Pilot, onEnd: (w, d) => result(w, d, () => spar(id, net)) });
    audio.setDay(3); audio.music('day', 0.2); show(null);
  }

  // ---- Warm-up ----
  let lessonFrom = null; const leaveLesson = () => { if (lessonFrom === 'morning' && week) morning(); else title(); };
  on('btn-lesson', () => { lessonFrom = null; lesson(); }, 'start'); on('btn-warm', () => { lessonFrom = 'morning'; lesson(); }, 'start');
  function lesson() {
    const k = (key, name) => (touch ? name : key), near = (s) => Math.abs(s.f[0].x - s.f[1].x);
    const come = (s, act) => (near(s) > 104 ? A.FWD : act);
    const steps = [
      { t: `Walk up to it (${k('A and D', 'left thumb')})`, foe: () => A.IDLE, ok: (e, s) => near(s) < 112 },
      { t: `Cut it (${k('J', 'Cut')})`, foe: () => A.IDLE, ok: (e) => e && e.type === 'hit' && e.who === 0 && e.extra === C.CUT.dmg },
      { t: `It guards now. Break that with a heavy (${k('K', 'Heavy')})`, foe: () => A.GUARD, ok: (e) => e && e.type === 'break' && e.who === 0 },
      { t: `Its turn. Hold guard (${k('L', 'Guard')})`, foe: (s) => (s.frame % 70 < 6 ? come(s, A.CUT) : come(s, A.IDLE)), ok: (e) => e && (e.type === 'block' || e.type === 'parry') && e.who === 0 },
      { t: `Dash as it thrusts. You slip through (${k('Shift', 'Dash')})`, foe: (s) => (s.frame % 90 < 6 ? come(s, A.HEAVY) : come(s, A.IDLE)), ok: (e) => e && e.type === 'dash' && e.who === 0 && duel.sim.f[1].st === S.HEAVY },
      { t: `Jump, then cut in the air (${k('W, then J', 'Jump, then Cut')})`, foe: () => A.IDLE, ok: (e) => e && e.type === 'hit' && e.who === 0 && duel.sim.f[0].y > 0 },
      { t: 'Raise your guard just as it lands to parry. Worth learning', foe: (s) => (s.frame % 100 < 6 ? come(s, A.HEAVY) : come(s, A.IDLE)), ok: (e) => e && e.type === 'parry' && e.who === 0 },
    ];
    let n = 0, told = -1, mine = null; const done = () => { n++; told = -1; audio.ui('stamp'); if (n >= steps.length) { call('That is all of it'); setTimeout(() => { if (duel === mine) leaveLesson(); }, 1700); } };
    begin({ lesson: true, title: 'Warm up', day: 2, reset: { time: 60 * 60 * 30 }, sides: [{ human: true, kind: 'player', name: 'You' }, { kind: 'straw', name: 'Straw', script: (s) => {
      if (n >= steps.length) return A.IDLE;
      if (told < 0 || (duel.told2 && s.frame - duel.told2 > 70)) { told = s.frame; duel.told2 = 0; call(steps[n].t, true, true); }
      if (s.f[0].hp < 5) { s.f[0].hp = C.HP; pips(); } if (s.f[1].hp < 5) { s.f[1].hp = C.HP; pips(); }
      if (!steps[n].foe) return A.IDLE; if (steps[n].ok(null, s)) done();
      return n < steps.length ? steps[n].foe(s) : A.IDLE;
    } }], onEvent: (e) => { if (n < steps.length && steps[n].ok(e, duel.sim)) done(); }, onEnd: leaveLesson });
    mine = duel; audio.setDay(1); audio.music('day', 0.1); show(null);
  }

  // ---- The week ----
  const WORDS = [
    'The hall has bought a new practice dummy. Wood, pegs, straw. The seller mentioned only that it pays attention.',
    'It is standing where you left it. The sawdust on the floor says otherwise.',
    'There is a straw figure in the store room now. It is about your height.',
    'The night watchman has asked for a different shift.',
    'Someone has swept a circle into the floor, worn smooth, exactly as wide as your reach.',
    'It turned its head when you came in. It has never done that before.',
    'Last day. Whatever you always do, do not do it.',
  ];
  function weekStrip(el) { el.innerHTML = DAYS.map((d, i) => { const w = week.wins[i]; return `<div class="${w === undefined ? (i === week.day - 1 && week.phase !== 'end' ? 'now' : '') : w ? 'w' : 'l'}">${d.slice(0, 3)}<br>${w === undefined ? '&nbsp;' : w ? 'You' : 'It'}</div>`; }).join(''); }
  function morning() {
    duel = null; paused = false; week.phase = 'morning'; save(); stage.setScene('day', { day: week.day }); stage.setCast('player', 'dummy'); audio.setDay(week.day); audio.music('day', 0); audio.ui('page');
    $('m-day').textContent = DAYS[week.day - 1]; const n = week.nights[week.nights.length - 1];
    $('m-text').textContent = WORDS[week.day - 1] + (n ? (n.kept ? (pct(n.after) === pct(n.before) ? ` It still beats the straw you in ${pct(n.after)} of its bouts.` : ` It beat the straw you in ${pct(n.after)} of its bouts by morning. When you left it was ${pct(n.before)}.`) : n.before > 0.88 ? ' It has run out of things to learn from the old you. Bring it a new one.' : ' It practised all night and learned nothing it could use. You gave it a hard time.') : '');
    $('btn-warm').hidden = week.day > 1;
    weekStrip($('m-week')); show('morning');
  }
  on('btn-home', title, 'back');
  on('btn-fight', () => {
    const rec = new DD.Recorder(); let ghost = null; if (week.ghost) ghost = DD.decodeNet(week.ghost);
    begin({ week: true, title: DAYS[week.day - 1], day: week.day, rec, ghost, mind: true, sides: [{ human: true, kind: 'player', name: 'You' }, { kind: 'dummy', name: week.nights.length ? `Dummy, ${week.nights.length} ${week.nights.length === 1 ? 'night' : 'nights'} on you` : 'Dummy', pilot: new DD.Pilot(DD.decodeNet(week.net), { temp: FUMBLE[week.course] || 0.03 }) }], onEnd: afterBout });
    show(null);
  }, 'start');
  function afterBout(w, d) {
    if (d.gaveUp && d.sim.frame < 300) { title(); return; } // walked out before it began: the day still stands
    d.rec.end(d.sim); week.recs.push(d.rec.toJSON()); week.wins[week.day - 1] = w === 0; week.guess[week.day - 1] = d.ghost && d.tally.moves ? d.tally.guess / d.tally.moves : null;
    week.phase = week.day >= 7 ? 'end' : 'night'; save(); result(w, d, null);
  }
  const WON = ['It went down in pieces. They will have it back together by tonight.', 'Good. Now it knows how you did that.', 'You won. It was taking notes.'];
  const LOST = ['It did not gloat. It has no face to do it with.', 'You showed it something it could use.', 'It was waiting for that one.'];
  function watchBack(w, d) { // the same bout again, slower, with what it was thinking and what it expected of you
    const b = d.rec.bouts[d.rec.bouts.length - 1], back = () => { duel = d; stage.setCast('player', 'dummy'); result(w, d, null, true); };
    begin({ title: 'Again', day: d.day, reset: b.reset, speed: 0.6, ghost: d.ghost, mind: true, replay: new DD.Pilot(d.sides[1].pilot.net), sides: [{ kind: 'player', name: 'You', frames: b.a0 }, { kind: 'dummy', name: d.sides[1].name, frames: b.a1 }], onEnd: back });
    $('btn-done').onclick = () => { audio.ui('back'); back(); }; audio.music('night', 0.4); show(null);
  }
  function result(w, d, again, seen) {
    const t = d.tally, pick = (a) => a[(Math.random() * a.length) | 0];
    $('r-head').textContent = w === 0 ? 'You win' : w === 1 ? (d.sides[1].kind === 'straw' ? 'You beat yourself' : 'It wins') : 'A draw';
    $('r-text').textContent = d.week ? (w === -1 ? 'Even on the clock. The hall gives draws to the dummy.' : d.line || (d.line = pick(w === 0 ? WON : LOST))) : 'Nothing recorded. It will not remember this.';
    const rows = [['Hits landed', `${t.hits[0]} to ${t.hits[1]}`], ['Of those, heavies', `${t.heavy[0]} to ${t.heavy[1]}`], ['Parries', `${t.parry[0]} to ${t.parry[1]}`], ['Cuts stopped on a guard', `${t.block[0]} to ${t.block[1]}`]];
    if (d.ghost && t.moves) rows.push(['Your moves its straw copy guessed', `${t.guess} of ${t.moves}`]);
    $('r-stats').innerHTML = rows.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
    $('btn-replay').hidden = !(d.week && d.rec.bouts.length); $('btn-replay').onclick = () => { audio.ui('page'); watchBack(w, d); };
    $('btn-again').hidden = !again; $('btn-again').onclick = again && (() => { audio.ui('start'); again(); });
    $('btn-night').textContent = !d.week ? 'Leave the hall' : week.phase === 'end' ? 'See the week' : 'Go home for the night'; $('btn-night').onclick = () => { audio.ui('page'); if (!d.week && !(d.sides[1].kind === 'straw' && week && week.phase === 'end')) title(); else if (week.phase === 'end') ending(); else goNight(); };
    audio.music(seen ? 'night' : w === 0 ? 'win' : 'lose', 0.5); show('result');
  }

  // ---- Night: the real training, watched through the window ----
  let night = null, reel = [];
  const NIGHTS = ['Night one', 'Night two', 'Night three', 'Night four', 'Night five', 'Night six'];
  function goNight() {
    const recs = week.recs.map((r) => DD.Recorder.fromJSON(r)), token = {}; duel = null; reel = [];
    $('n-head').textContent = NIGHTS[week.day - 1]; $('n-text').textContent = 'It is stuffing a sack with straw and tying it the way you stand.'; $('n-bouts').textContent = '0'; $('n-win').textContent = '\u2013'; $('n-curve').innerHTML = ''; $('slips').innerHTML = ''; $('btn-dawn').hidden = true;
    stage.setScene('night', { day: week.day }); stage.setCast('straw', 'dummy'); audio.setDay(Math.min(7, week.day + 1)); audio.music('night', 0); show('night');
    const quick = matchMedia('(max-width:760px)').matches ? 3 : 5;
    setTimeout(() => {
      if (screen !== 'night') return;
      const ghost = DD.Ghost.fit(recs, { prior: DD.GHOST_PRIOR, day: week.day, budgetMs: 1500 });
      const net = ghost.net || ghost, code = DD.encodeNet(net);
      let notes = DD.habits(recs.slice(-1)).slice(0, quick);
      if (recs.length > 1 && DD.habitChanges) { const c = DD.habitChanges(DD.habits(recs.slice(-2, -1)), DD.habits(recs.slice(-1))).slice(0, 1).map((x) => (typeof x === 'string' ? { text: x, good: true } : Object.assign({ good: true }, x))); notes = notes.slice(0, quick - c.length).concat(c); }
      if (notes.length < 3) for (const h of DD.habits(recs)) if (notes.length < 3 && !notes.some((n) => n.id === h.id)) notes.push(h); // a short bout: fall back on the whole week
      notes.forEach((n, i) => setTimeout(() => { if (screen !== 'night' || night !== token.n) return; const s = document.createElement('div'); s.className = 'slip' + (n.good ? ' good' : ''); s.textContent = n.text; if (n.detail) { const m = document.createElement('small'); m.textContent = n.detail; s.append(m); } $('slips').append(s); audio.ui('page'); }, 1200 + i * 2100));
      $('n-text').textContent = 'It is practising on the straw you. These are real bouts from its training, as they happen.';
      let shown = 0;
      night = token.n = new DD.Night({
        net: week.net, ghost: code, day: week.day, seconds: 14, seed: (Math.random() * 1e9) | 0,
        onProgress: (p) => { if (night !== token.n) return; $('n-bouts').textContent = num(p.bouts); $('n-win').textContent = p.winRate == null ? '\u2013' : pct(p.winRate); nightCurve(p.curve || []); audio.music('night', p.t); if (p.bouts > shown + 3) { shown = p.bouts; audio.ui('learn', p.winRate || 0); } },
        onBout: (b) => { if (night !== token.n) return; reel.push(b); if (reel.length > 2) reel.shift(); if (!duel) nextReel(); },
        onDone: (r) => {
          if (night !== token.n) return; night = null; const kept = r.kept !== false;
          week.net = r.net; week.ghost = code; week.nights.push({ before: r.before.win, after: r.after.win, bouts: r.bouts, updates: r.updates, kept }); week.day++; week.phase = 'morning'; save();
          $('n-bouts').textContent = num(r.bouts); $('n-win').textContent = pct(r.after.win);
          $('n-text').textContent = kept ? (pct(r.before.win) === pct(r.after.win) ? `It already beat the straw you ${pct(r.before.win)} of the time, and it still does. It has nearly run out of you to learn.` : `Before tonight it beat the straw you ${pct(r.before.win)} of the time. Now it is ${pct(r.after.win)}.`) : r.before.win > 0.88 ? `It already beat the straw you ${pct(r.before.win)} of the time. It had nothing left to learn from how you fight.` : 'Nothing it tried tonight worked better than what it already does. It keeps yesterday\u2019s brain.';
          $('btn-dawn').hidden = false; audio.ui('stamp');
        },
      });
      night.start();
    }, 700);
  }
  function nextReel() {
    if (screen !== 'night') return; const b = reel.pop(); if (!b) { duel = null; return; }
    begin({ quick: true, scene: 'night', day: week.day, reset: b.reset, sides: [{ kind: 'straw', acts: b.actions0 }, { kind: 'dummy', acts: b.actions1 }], speed: 1.9, onEnd: () => nextReel() });
  }
  function line(svg, pts, W, H) { return pts.map((p, i) => `${i ? 'L' : 'M'}${(p[0] * W).toFixed(1)} ${(H - p[1] * H).toFixed(1)}`).join(''); }
  function nightCurve(c) {
    const svg = $('n-curve'), W = svg.clientWidth || 300, H = svg.clientHeight || 80, v = c.map((x) => (typeof x === 'number' ? x : x.winRate ?? x.win ?? 0)); if (v.length < 2) return;
    const P = v.map((y, i) => [i / Math.max(40, v.length - 1), 0.04 + y * 0.92]), d = line(svg, P, W, H), e = P[P.length - 1];
    svg.innerHTML = `<path d="M0 ${H / 2}H${W}" stroke="#f3e6cf" stroke-opacity=".3" stroke-dasharray="3 5"/><path d="${d}L${e[0] * W} ${H}L0 ${H}Z" fill="#e9b44c" fill-opacity=".22"/><path d="${d}" fill="none" stroke="#e9b44c" stroke-width="3" stroke-linejoin="round"/><circle cx="${e[0] * W}" cy="${H - e[1] * H}" r="5" fill="#f3e6cf"/><text x="0" y="${H / 2 - 6}" fill="#f3e6cf" font-size="13">half</text>`;
  }
  on('btn-dawn', () => { duel = null; morning(); }, 'start');

  // ---- Sunday evening ----
  function ending() {
    duel = null; week.phase = 'end'; save(); const w = week.wins.filter(Boolean).length, g = week.guess.filter((x) => x != null), bouts = week.nights.reduce((a, n) => a + n.bouts, 0);
    $('e-head').textContent = w >= 6 ? 'It never worked you out' : w >= 4 ? 'You stayed ahead of it' : w >= 2 ? 'It knows you now' : 'You taught the dummy';
    $('e-text').textContent = `You took ${w} of 7 days. ${w >= 4 ? 'It will be standing here on Monday regardless.' : 'There is a straw figure in the store room that could finish the week without you.'}`;
    weekStrip($('e-week')); const recs = week.recs.map((r) => DD.Recorder.fromJSON(r)), top = DD.habits(recs)[0], rows = [[num(bouts), 'practice bouts in six nights, most of them against a copy of you']];
    if (g.length) { rows.push([pct(g[0]), 'of your moves guessed on the first day it had a copy']); rows.push([pct(g[g.length - 1]), 'guessed on the last']); }
    $('e-lines').innerHTML = rows.map(([a, b]) => `<div><b>${a}</b>${b}</div>`).join('') + (top ? `<div><b>Your tell</b>${esc(top.text)}</div>` : '');
    $('btn-self').hidden = !week.ghost; $('copy-msg').textContent = ''; stage.setScene('title', { day: 7 }); audio.music('title', 0.6); show('end'); endChart();
  }
  function endChart() { // each night: its win rate against the straw you, before and after. The line: how many of your moves the copy guessed.
    const svg = $('e-chart'), W = svg.clientWidth, H = svg.clientHeight, X = (d) => 44 + (d / 6) * (W - 90), Y = (v) => 26 + (1 - v) * (H - 54), narrow = W < 560; if (!W) return;
    let s = [0, 0.5, 1].map((v) => `<path d="M40 ${Y(v)}H${W}" stroke="#17110f" stroke-opacity=".16"/><text x="0" y="${Y(v) + 5}" font-size="13">${pct(v)}</text>`).join('');
    week.nights.forEach((n, i) => { const x = (X(i) + X(i + 1)) / 2, w = narrow ? 16 : 34, a = Y(Math.max(n.before, n.after)), b = Y(Math.min(n.before, n.after)); s += `<rect x="${x - w / 2}" y="${a}" width="${w}" height="${Math.max(3, b - a)}" fill="#e9b44c"/><path d="M${x - w / 2 - 4} ${Y(n.after)}h${w + 8}" stroke="#17110f" stroke-width="4"/>`; });
    const g = week.guess.map((v, i) => [i, v]).filter((p) => p[1] != null);
    if (g.length) s += `<path d="${g.map((p, i) => (i ? 'L' : 'M') + X(p[0]) + ' ' + Y(p[1])).join('')}" fill="none" stroke="#e2421f" stroke-width="4" stroke-linejoin="round"/>` + g.map((p) => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="6" fill="#e2421f"/>`).join('');
    s += DAYS.map((d, i) => `<text x="${X(i)}" y="${H - 4}" text-anchor="middle" font-size="13" font-weight="700">${d.slice(0, 3)}</text>`).join('');
    s += `<text x="44" y="14" font-size="14" font-weight="700">Bars: wins against your straw copy, before and after each night</text>` + (g.length ? `<text x="${narrow ? 44 : W}" y="${narrow ? 32 : 14}" text-anchor="${narrow ? 'start' : 'end'}" font-size="14" font-weight="700" fill="#c5320f">Red: your moves guessed</text>` : '');
    svg.innerHTML = s;
  }
  new ResizeObserver(() => { if (screen === 'end') endChart(); }).observe($('e-chart'));
  on('btn-self', () => spar('self'), 'start'); on('btn-newweek', () => $('btn-start').click());
  on('btn-copy', () => { const ok = () => { $('copy-msg').textContent = 'Copied. A friend can paste it under Free sparring and fight the dummy you raised.'; }; const byHand = () => { const t = $('brain-out'); t.hidden = false; t.value = week.net; t.focus(); t.select(); let done = false; try { done = document.execCommand('copy'); } catch (_) { /* by hand, then */ } if (done) { t.hidden = true; ok(); } else $('copy-msg').textContent = 'The browser would not let us copy it for you. It is all selected below: copy it by hand.'; };
    (navigator.clipboard ? navigator.clipboard.writeText(week.net) : Promise.reject()).then(ok, byHand); });

  // ---- Watch it learn: any snapshot against any other ----
  const arch = { l: null, r: null };
  function archive() {
    const list = belts().map((b) => [b.id, b.name]); if (week) list.push(['mine', 'Your dummy']); if (week && week.ghost) list.push(['self', 'The straw you']);
    const opts = list.map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join(''); $('arch-l').innerHTML = $('arch-r').innerHTML = opts;
    for (const k of ['l', 'r']) if (!list.some(([v]) => v === arch[k])) arch[k] = null;
    arch.l = arch.l || belts()[0]?.id; arch.r = arch.r || 'black'; $('arch-l').value = arch.l; $('arch-r').value = arch.r;
    const T = DD.TRAINING; $('arch-text').textContent = T ? `Nobody told it how to fight. It played ${num(T.bouts)} bouts, mostly against itself, and kept what worked. Tap a point to put that brain on the right.` : 'Nobody told it how to fight.';
    archDuel(); show('archive'); drawCurve(); audio.setDay(5); audio.music('title', 0.8);
  }
  function archDuel() { const l = rival(arch.l), r = rival(arch.r); if (l.kind === 'dummy' && !(l.pilot instanceof DD.Pilot)) l.kind = 'straw'; l.pilot.temp = l.pilot.temp || 0.03; begin({ quick: true, day: 5, sides: [l, r], mind: r.pilot instanceof DD.Pilot, onEnd: () => { if (screen === 'archive') { archDuel(); show('archive'); } } }); }
  function drawCurve() {
    const c = DD.CURVE || [], svg = $('curve'), W = svg.clientWidth, H = svg.clientHeight; if (c.length < 2 || !W) return;
    const hi = Math.max(...c.map((p) => p.elo), ...belts().map((b) => b.elo)), lo = Math.min(...c.map((p) => p.elo), ...belts().map((b) => b.elo)), mx = c[c.length - 1].bouts, X = (b) => 8 + Math.sqrt(b / mx) * (W - 22), Y = (e) => 14 + (1 - (e - lo) / (hi - lo || 1)) * (H - 42);
    svg.innerHTML = `<path d="M8 ${H - 22}H${W}" stroke="#17110f" stroke-width="2"/><path d="${c.map((p, i) => (i ? 'L' : 'M') + X(p.bouts).toFixed(1) + ' ' + Y(p.elo).toFixed(1)).join('')}" fill="none" stroke="#17110f" stroke-width="3" stroke-linejoin="round"/>` + belts().map((b) => `<g data-b="${esc(b.id)}" style="cursor:pointer"><circle cx="${X(b.bouts)}" cy="${Y(b.elo)}" r="18" fill="transparent"/><circle cx="${X(b.bouts)}" cy="${Y(b.elo)}" r="${b.id === arch.r ? 9 : 6}" fill="${b.id === arch.r ? '#e2421f' : '#e9b44c'}" stroke="#17110f" stroke-width="2"/></g>`).join('') + `<text x="8" y="${H - 5}" font-size="13" fill="#17110f">0 bouts</text><text x="${W}" y="${H - 5}" text-anchor="end" font-size="13" fill="#17110f">${num(mx)}</text><text x="8" y="12" font-size="13" fill="#17110f">stronger (Elo)</text>`;
  }
  $('curve').addEventListener('click', (e) => { const g = e.target.closest('[data-b]'); if (g) { arch.r = $('arch-r').value = g.dataset.b; audio.ui('tap'); archDuel(); show('archive'); drawCurve(); } });
  for (const k of ['l', 'r']) $('arch-' + k).addEventListener('change', (e) => { arch[k] = e.target.value; archDuel(); show('archive'); drawCurve(); });
  on('btn-archive', archive); on('btn-arch-again', () => { archDuel(); show('archive'); });
  new ResizeObserver(() => { if (screen === 'archive') drawCurve(); }).observe($('curve'));

  DD.app = { get duel() { return duel; }, get week() { return week; }, set week(w) { week = w; }, get screen() { return screen; }, begin, goNight, morning, ending, spar, title, input, stage };
  title(); requestAnimationFrame(frame);
})(globalThis.DD || (globalThis.DD = {}));
