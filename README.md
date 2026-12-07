# Squad Clash

An office-themed auto-battler you can play alone or against coworkers. Hire a team from a rolling shop, merge
duplicates into stronger versions, stack department and role synergies, place your squad on a grid, and watch it
fight automatically. Every squad you field is saved as a **ghost** that coworkers can fight later.

**Play it: https://squadclash.onrender.com**

Angular 21 static site. All game rules live in pure TypeScript under `src/app/engine` and are covered by Vitest.

```
npm install        # on this machine: npx -y npm@11 install
npm start          # http://localhost:4200 (the launch config uses 4800)
npm test           # engine tests (Vitest)
npm run balance    # balance simulation (see below)
npx ng build       # production build in dist/squad-clash/browser
```

## How it plays

- **Shop and economy.** Each round you get 5 gold salary, interest (1 per 10 gold saved, up to 3), streak bonuses
  (win or loss streaks of 2+), +1 for a win, and extras from Sales. Reroll for 2, buy 4 XP for 4, freeze the shop to
  keep it. Higher levels field more units and see pricier units in the shop.
- **Merging.** Three copies of a unit make a ★★ (about 1.8× health and attack, stronger ability); three ★★ make a ★★★.
- **Traits.** Each of the 30 units has a department (Engineering, Sales, Finance, HR, Marketing, Legal) and a role
  (Intern, Architect, QA, Manager, Consultant, Analyst). Two or more *different* units sharing a trait switch it on:
  Interns bring Temps, Architects buff adjacent allies (positioning matters), QA shreds armor, Consultants leap to the
  enemy back line, Sales pays extra gold, Legal makes enemy abilities cost more, and so on. The Codex page lists all.
- **Combat.** A 6×6 grid, units move and attack on a 10-tick-per-second clock, gain mana from attacking and being hit,
  and cast their ability when full. Attacks are reduced by armor; abilities ignore it. After 30 s damage ramps up
  (overtime) so fights always end. Playback shows damage numbers, crits, heals, shields, ability names and stuns,
  with 1×/2×/4× speed and Skip.
- **Runs.** 15 rounds, 5 lives, bosses on rounds 5, 10 and 15.

### Modes

| Mode | Opponents | Shops |
| --- | --- | --- |
| Campaign | AI squads that grow every round | random seed |
| Daily run | the same AI squads for everyone today | same seed for everyone today |
| Ghost League | each round, a ghost from your pool that reached that round (AI if none) | random seed |
| Gauntlet | one coworker's run, round for round | their seed, so you get their shops |

## Playing against coworkers: share links, no server

Your squad from every round is recorded. At the end of a run (or any time with **👻 Share**) you get a link like
`/ghost?g=AQRBbGV4UtlG3g…`. The code packs your name, seed, record and each round's squad (2 bytes per unit), so a full
15-round run is a few hundred characters. A coworker who opens it:

1. sees your record and final squad, and the ghost is added to their local **ghost pool**;
2. can start a **Gauntlet**: in round N they fight your round-N squad, with the same shops you had, and at the end
   compare records;
3. meets your ghost again in the **Ghost League**, which draws opponents from everything in their pool (coworkers'
   links they opened or pasted, plus their own finished runs).

**Why links rather than a pool server.** A server that collects squads would make the pool fill itself, but it costs
more than it gives here: the free Render web tier sleeps (first request after idle takes ~30 s) and has no persistent
disk, so a shared pool would need a database too, plus some moderation of names. Links work today with a free static
site that never sleeps, need no accounts, and fit how coworkers already share things (pasting into chat). The local
pool gives most of the "fight other people's squads" feel. If the team wants an automatic shared pool later, the
codec already produces compact codes: a tiny endpoint that stores codes and returns a random one per round would plug
into `opponentFor` without changing the game rules.

## Determinism

`simulate(squadA, squadB, seed)` (in `engine/combat.ts`) uses only a seeded mulberry32 RNG, iterates units in a fixed
order and never reads the clock, so the same squads and seed always give the same event log. The fight seed is
derived from the run seed and round number. The UI computes the result first, saves it, and then only *replays* the
events, so refreshing during a fight cannot change the outcome. Tests check determinism, merging, the economy,
opponent selection and share-code round trips.

## Balance

`npm run balance [fights] [runs]` runs:

1. thousands of fights between random squads of equal gold value and prints each unit's win rate when present
   (anything above 60% or below 40% is flagged);
2. trait win rates by tier;
3. full campaign runs by a greedy bot, with its win rate per round, used to tune `aiBudget` in `engine/ai.ts`.

Latest numbers: every unit between 45% and 61%, trait first tiers between 45% and 62%. The greedy bot averages about
4 wins out of 15; a player who positions units and plans synergies should do much better, and the round-10 and
round-15 bosses are meant to be spikes.

## Code map

- `src/app/engine/` — pure game logic: `data.ts` (units, traits), `combat.ts`, `game.ts` (shop, economy, board),
  `ai.ts` (AI squads and the balance bot), `codec.ts` (share codes), `opponents.ts`, `rng.ts`, `engine.spec.ts`.
- `src/app/pages/` — Home, Play (shop/board/fight), Ghost (challenge link landing), Pool, Codex.
- `src/app/ui/` — the unit token and the battle playback component.
- `scripts/balance.ts` — the balance simulation.

## Deploy

`render.yaml` describes a free Render static site (`npm ci && npx ng build`, publish `dist/squad-clash/browser`, all
paths rewritten to `index.html`). It is live at https://squadclash.onrender.com. The Blueprint was created from the
public repo URL, so Render does not auto-deploy on push: use **Manual Deploy** in the Render dashboard, or give
Render's GitHub app access to this repo to turn auto-deploy on.
