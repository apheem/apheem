# Don't Teach the Dummy

A one-on-one sword-fighting game in the browser. Your opponent is a wooden training dummy with a small neural
net for a brain. You fight it once a day for seven days. Every night it builds a straw copy of you out of how you
really fought, and practises on that copy until morning, for real, on your own device.

Play it by opening `docs/dummy/index.html` (or `/dummy/` on the GitHub Pages site once this is on `main`).
No build step, no dependencies, no network requests, nothing leaves the browser.

## How it works

| Piece | File | What it does |
|---|---|---|
| The fight | `docs/dummy/js/sim.js` | A deterministic 60 fps duel. The page, the night worker and the trainer all run this same file. |
| The brain | `docs/dummy/js/brain.js` | A 66-64-64-11 net, Adam, and double deep Q-learning, written from scratch. It sees you 200 ms late and picks one of 11 moves ten times a second. |
| Its schooling | `dummy/train/` | Self-play that produced the belts in `weights.js`. See `dummy/train/README.md`. |
| The straw you | `docs/dummy/js/ghost.js` | Behaviour cloning: a second net learns to press the buttons you would press. Also finds your habits. |
| The night | `docs/dummy/js/night.js` | About 14 seconds of Q-learning against the straw you in a Web Worker. It keeps the new brain only if it tests better. |
| The hall | `docs/dummy/js/render.js` | Everything you see, drawn in code on one canvas. |
| The sound | `docs/dummy/js/audio.js` | Everything you hear, synthesized. The night music slowly works out the tune the next day's music plays. |

The bars under the hall are the net's real Q-values: what it expects from each move, in hits. The percentage beside
them is how many of your moves the straw copy guessed. After a bout, "Watch it back" replays it with both on screen.

## Does the studying work?

Measured with scripted fighters standing in for people (`study-check.js`, beginner course, six styles, 150 bouts for
each number, 6 second nights). Each fighter has one bout a day recorded; the dummy never trains on the real fighter,
only on the straw copy.

| The dummy's win rate | Before | After one night | After two |
|---|---|---|---|
| Against the fighter it studied (average of six) | 39% | 61% | 64% |
| Against fighters with a different style | 40% | not measured | 54% |

By style, from day one to after two nights: jumper 15% to 60%, heavy hitter 42% to 73%, rusher 38% to 62%,
turtle 43% to 67%, whiff punisher 57% to 61%, mixer 39% to 59%. So the nights work, and changing how you fight
takes back a good part of what it learned. These are bots, not people. Expect a few points of noise.

## Tests

    cd dummy/tests
    node night-check.js                              # recording, cloning, a night of learning
    node study-check.js white 6 2 0.16               # the table above (slow; pass a style name to split it up)
    node week-check.js /tmp/shots desktop 7 2        # plays a whole week in Chromium (needs playwright)
