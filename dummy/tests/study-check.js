'use strict';
// Does a night of study really help against the person, and does changing your style really help the person?
// A scripted "player" fights a day, the dummy studies its clone overnight, then both are measured over many bouts,
// against the same player and against players who fight differently.
// usage: node study-check.js <belt> <seconds per night> <nights> <temp> [bot names...]
const J = '../../docs/dummy/js/'; for (const f of ['sim', 'brain', 'weights', 'ghost', 'night']) require(J + f + '.js');
require('../train/bots.js');
const [, , belt = 'white', secs = '4', nights = '2', temp = '0.16', ...only] = process.argv;
const rand = DD.rng(11), names = DD.BOTS, make = (n, r) => { const b = new DD.Bot(n, DD.rng(5)); b.r = r; return b; }; // one steady person per style
const versus = (bot, net, n) => { const a = new DD.Arena(make(bot, rand), new DD.Pilot(net, { temp: +temp, rand })); for (let i = 0; i < n; i++) { a.pilots[0] = make(bot, rand); a.bout(); } return a.wins[1] / n; };
const night = (o) => new Promise((yes) => new DD.Night(Object.assign({ onDone: yes }, o)).start());
const pc = (x) => (Math.round(x * 100) + '%').padStart(4);
(async () => {
  for (const me of only.length ? only : names) {
    let net = DD.decodeNet(DD.BELTS.find((b) => b.id === belt).net); const recs = [], others = names.filter((n) => n !== me), day0 = versus(me, net, 150), oth0 = others.reduce((s, n) => s + versus(n, net, 50), 0) / others.length, line = [];
    for (let d = 1; d <= +nights; d++) {
      const rec = new DD.Recorder(), sim = new DD.Sim(), a = make(me, rand), b = new DD.Pilot(net, { temp: +temp, rand }), act = [0, 0]; rec.start(sim);
      while (!sim.done) { if (sim.frame % DD.C.TICK === 0) { act[0] = sim.canAct(0) ? a.act(sim, 0) : DD.idleFor(sim, 0); act[1] = sim.canAct(1) ? b.act(sim, 1) : DD.idleFor(sim, 1); } rec.frame(sim, act[0], act[1]); sim.step(act[0], act[1]); }
      rec.end(sim); recs.push(rec); const g = DD.Ghost.fit(recs, { prior: DD.GHOST_PRIOR, day: d, budgetMs: 1500 }), r = await night({ net, ghost: g.net || g, day: d, seconds: +secs, seed: d * 7, cloneShare: +(process.env.SHARE || 0.7) });
      net = DD.decodeNet(r.net); line.push(`night ${d}: clone ${pc(r.before.win)} -> ${pc(r.after.win)}${r.kept ? '' : ' (not kept)'}, real ${pc(versus(me, net, 150))}`);
    }
    console.log(`${belt} vs ${me.padEnd(9)} day 1 ${pc(day0)} | ${line.join(' | ')} || players who fight differently ${pc(oth0)} -> ${pc(others.reduce((s, n) => s + versus(n, net, 50), 0) / others.length)}`);
  }
})();
