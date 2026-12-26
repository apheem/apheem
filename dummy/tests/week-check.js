'use strict';
// Plays the whole week in Chromium with a bot at the controls, and takes a screenshot of every screen.
// usage: node week-check.js [outDir] [desktop|phone|landscape] [days] [nightSeconds]
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../docs/dummy'), out = process.argv[2] || '/tmp/dummy-shots', kind = process.argv[3] || 'desktop', days = +(process.argv[4] || 7), nightS = +(process.argv[5] || 3);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
fs.mkdirSync(out, { recursive: true });
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, q.url === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPES[path.extname(f)] || 'text/plain' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch(), errors = [];
  const ctx = await browser.newContext(kind === 'phone' ? devices['iPhone 13'] : kind === 'landscape' ? devices['iPhone 13 landscape'] : { viewport: { width: 1280, height: 760 } });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.stack || e.message)); page.on('console', (m) => m.type() === 'error' && !/favicon/.test(m.text()) && errors.push(m.text()));
  await page.goto(`http://localhost:${srv.address().port}/`); await page.waitForTimeout(900);
  let n = 0; const shot = async (name) => { await page.screenshot({ path: path.join(out, `${kind}-${String(n++).padStart(2, '0')}-${name}.png`) }); };
  const click = (id) => page.click('#' + id, { timeout: 8000 });
  await shot('title');
  if (days === 7) { await click('btn-how'); await shot('how'); await page.click('#s-how [data-back]'); await click('btn-archive'); await page.waitForTimeout(2600); await shot('archive'); await page.click('#s-archive [data-back]'); await click('btn-spar'); await shot('spar'); await page.click('#s-spar [data-back]'); }
  await click('btn-start'); await shot('course'); await page.click('#courses button:nth-child(' + (process.argv[6] || 1) + ')'); await page.waitForTimeout(500);
  await page.evaluate((s) => { // a player with habits: walks in, cuts, jumps back when hit; and shorter nights
    let hold = 0, act = 0; DD.app.input.next = (sim) => { const p = sim.f[0], q = sim.f[1], d = Math.abs(p.x - q.x), A = DD.A; if (hold-- > 0) return act; const r = Math.random(); act = p.lastDmgAge < 34 && r < 0.8 ? A.JUMP_B : d > 230 ? (r < 0.4 ? A.DASH_F : A.FWD) : d > 118 ? A.FWD : r < 0.62 ? A.CUT : r < 0.8 ? A.GUARD : r < 0.9 ? A.HEAVY : A.BACK; hold = 5 + ((Math.random() * 8) | 0); return act; };
    const N = DD.Night; DD.Night = function (o) { return new N(Object.assign(o, { seconds: s })); };
  }, nightS);
  for (let d = 1; d <= days; d++) {
    await shot(`day${d}-morning`); await click('btn-fight'); await page.waitForTimeout(3000); await shot(`day${d}-bout`);
    await page.evaluate(() => { DD.app.duel.speed = 6; });
    await page.waitForFunction(() => DD.app.screen === 'result', null, { timeout: 60000 }); await page.waitForTimeout(200); await shot(`day${d}-result`);
    await click('btn-night'); if (d === 7) break;
    await page.waitForTimeout(2600 + nightS * 500); await shot(`day${d}-night`);
    await page.waitForSelector('#btn-dawn:not([hidden])', { timeout: 40000 }); await shot(`day${d}-dawn`); await click('btn-dawn'); await page.waitForTimeout(400);
  }
  if (days === 7) { await page.waitForTimeout(600); await shot('end'); await click('btn-self'); await page.waitForTimeout(3000); await shot('self'); }
  const w = await page.evaluate(() => ({ wins: DD.app.week.wins, guess: DD.app.week.guess, nights: DD.app.week.nights, bytes: JSON.stringify(DD.app.week).length }));
  console.log(JSON.stringify(w)); console.log(errors.length ? 'ERRORS\n' + [...new Set(errors)].join('\n') : 'no page errors');
  await browser.close(); srv.close(); process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
