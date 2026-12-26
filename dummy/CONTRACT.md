# Don't Teach the Dummy: build contract

A browser sword-fighting game. You duel a wooden training dummy in a fencing hall. Its brain is a real neural net
(deep Q-learning). Each DAY you fight one bout. Each NIGHT it builds a clone ("the straw you") of how you actually fought
and practises against that clone, for real, in a Web Worker, while you watch the practice bouts through the hall
window. Next day it knows your habits. The week is 7 days. The only way to win late in the week is to change how you fight.

Everything is plain scripts (no modules, no build, no npm deps, no external requests of any kind except none), one global `DD`:
    (function (DD) { ... })(globalThis.DD || (globalThis.DD = {}));
Files live in /home/user/apheem/docs/dummy/ (index.html, style.css, js/*.js). Must run from file://, GitHub Pages and a sandboxed
claude.ai artifact iframe (no alert/confirm, no external hosts, audio only after a user gesture, localStorage may throw).
Must work on iPhone Safari (portrait and landscape touch) and desktop. Steady 60 fps on a phone: no ctx.filter, no shadowBlur
per frame, no per-frame allocations of big things; pre-render static backdrops to offscreen canvases.

## js/sim.js (done, owned by the lead: do not edit; report problems)
DD.Sim: step(a0, a1) once per frame at 60 fps; .f[0], .f[1] fighters {x,y,vx,vy,push,face(1|-1),st,t,dur,hp,dir,walk,fresh,...}; .frame, .time,
.done, .winner (0|1|-1). new Sim({events:true}) fills .events (consumer empties it) with {type,who,x,y,extra,frame}; types:
swing(extra 'cut'|'heavy'|'air'), charge (heavy wind-up starts), guard, dash(extra dir), jump, land, hit(extra dmg; who = attacker),
block(who = defender), parry(who = defender who parried), break (guard broken; who = attacker), clash, end(who=winner, extra 'ko'|'time').
DD.S states, DD.A actions, DD.M moves, DD.C all constants (timings per state are in C.CUT, C.HEAVY, C.AIRCUT...). World: x 0..900, y up from floor 0. A fighter
is about 112 units tall. Cut reach 100, heavy (a lunging thrust) reach 128. Fighter 0 is always the player, fighter 1 the dummy.
sim.observe(i, Float32Array(DD.OBS)); sim.canAct(i). Actions 0..10 (DD.NA=11, names in DD.ACTIONS). Nets choose every C.TICK=6 frames.

## js/brain.js (lead)
DD.Net(sizes, seed) .forward(x)->Float32Array(NA) .acts[] layer activations .p flat params .clone() .copy(net);
DD.encodeNet(net)->string, DD.decodeNet(string)->Net; DD.Learner (Double DQN with Adam, n-step/SMDP replay); DD.rng(seed)->()=>[0,1).

## js/weights.js (trainer agent)
DD.BELTS = [{id:'white', name:'White belt', bouts, winRate, net:'<encoded>'}, ... ] weakest to strongest, real snapshots of one training run;
DD.CURVE = [{bouts, elo, win}] the true learning curve; DD.GHOST_PRIOR = '<encoded policy net>' a human-ish starting point for the clone.

## js/ghost.js, js/night.js, js/night-worker.js (night agent)
DD.Recorder, DD.Ghost, DD.habits, DD.Night (see that agent's brief).

## js/render.js (renderer agent)
DD.Stage: see that agent's brief.

## js/audio.js (audio agent)
DD.audio: see that agent's brief.

## js/input.js, js/main.js, index.html, style.css (lead)

## Look
A poster, not a neon arcade. Flat fields of colour, bold silhouettes, one light direction, Saul Bass / cut-paper / woodblock feel. Palette:
  vermilion #e2421f (the day hall wall), ink #17110f, bone #f3e6cf, straw #e9b44c, teal-night #0f3b44 / #0a2830 (night hall), wood #b9783f / dark wood #7b4a24.
The PLAYER is an ink-black silhouette figure with a bone-white sash. The DUMMY is a jointed wooden practice mannequin (turned-wood
limbs, ball joints, round blank head with one painted eye-slit, a stake/peg leg feel, straw at the joints) with a wooden sword. The STRAW YOU
(the clone) is a straw figure tied with rope wearing a copy of the player's sash.
Fonts (index.html loads none from outside): use system stacks; the lead handles type.
