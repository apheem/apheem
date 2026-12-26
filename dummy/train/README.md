# Training the dummy

One run of self-play Double DQN: net 66-64-64-11, three workers sharing one set of weights. Rerun from this folder:

    node prior.js                # the "generic beginner" the straw clone starts from (5 s) -> prior.json
    node train.js 540 main   # 540 seconds of training -> runs/main (snapshots and log.txt; not in git)
    node eval.js main 1.5 3 256,358,1002,2295,10304,39113   # measures, writes docs/dummy/js/weights.js; leave the list out and it picks the belts
    node probe.js main s103.bin ; node exploit.js main s103.bin 50   # simple tricks; a new net trained only to beat one snapshot

Opponents per bout: 12% one-note drills (hold guard, run away...), 32% scripted human-style bots, about 20% old snapshots, the rest itself. The reward is damage given minus 75% of damage taken, +1 / -1 for the bout, and small costs for standing apart, dull spells, holding guard and running out the clock. The workers race each other, so a rerun gives other numbers and other belts. Black was picked by hand among the strongest late snapshots: it goes after a passive player sooner.
Results of the shipped run: 45623 bouts, 3638933 decisions, 575623 updates of 64 samples, 9 minutes. "win" = share won against the six bots in bots.js (a draw is half). The nets also trained against these bots, so it is not a held-out test. "Elo" = fitted from bouts between snapshots only, untrained net = 0. All measured on the shipped 8-bit nets at temperature 0.03.

| belt | bouts trained | Elo | win | KO share | average bout |
|---|---|---|---|---|---|
| First day | 0 | 0 | 0% | 100% | 12.4 s |
| White belt | 256 | 410 | 26% | 100% | 13.9 s |
| Yellow belt | 358 | 567 | 61% | 100% | 10.5 s |
| Green belt | 1002 | 695 | 87% | 100% | 6.7 s |
| Blue belt | 2295 | 813 | 91% | 100% | 7 s |
| Brown belt | 10304 | 1154 | 96% | 100% | 7.7 s |
| Black belt | 39113 | 1302 | 97% | 100% | 8 s |

GHOST_PRIOR: 120000 bot decisions; on held-out ones it names the bot's exact action 60% of the time (loss 1.35, blind guessing 2.398).
