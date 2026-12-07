/**
 * Balance sanity check. Run with `npm run balance`.
 *
 * 1. Unit power: thousands of fights between random squads of equal gold value; reports each unit's win rate when
 *    it is in a squad. Units far from 50% are outliers worth a look.
 * 2. Trait power: the same fights grouped by which traits were active.
 * 3. Campaign curve: greedy bots play full campaign runs; reports the win rate per round and the average result,
 *    so the AI difficulty ramp can be tuned (aiBudget in ai.ts).
 */
import {
  aiOpponent,
  arrange,
  botTurn,
  combatSeed,
  DEPTS,
  finishRound,
  hashSeed,
  newRun,
  Rng,
  ROLES,
  simulate,
  squadOf,
  TRAITS,
  traitTiers,
  UNITS,
  UnitDef,
} from '../src/app/engine';

const FIGHTS = Number(process.argv[2] ?? 4000);
const RUNS = Number(process.argv[3] ?? 300);
const pct = (n: number) => `${(n * 100).toFixed(1).padStart(5)}%`;

function randomSquad(rng: Rng, budget: number, size: number) {
  const picks: { unitId: string; star: number }[] = [];
  let left = budget;
  for (let guard = 0; guard < 100 && picks.length < size && left > 0; guard++) {
    const def: UnitDef = rng.pick(UNITS);
    const star = rng.chance(0.25) ? 2 : 1;
    const price = def.cost * (star === 2 ? 3 : 1);
    if (price > left) continue;
    left -= price;
    picks.push({ unitId: def.id, star });
  }
  return arrange(picks);
}

// ── 1 + 2: unit and trait win rates ─────────────────────────────────────────
const unitStats = new Map<string, { w: number; n: number }>();
const traitStats = new Map<string, { w: number; n: number }>();
const rng = new Rng(2026);
let draws = 0;
let totalTicks = 0;
for (let i = 0; i < FIGHTS; i++) {
  const size = rng.int(4, 8);
  const budget = size * rng.int(2, 5);
  const a = randomSquad(rng, budget, size);
  const b = randomSquad(rng, budget, size);
  const r = simulate(a, b, hashSeed('bal', i));
  totalTicks += r.ticks;
  if (r.winner === -1) {
    draws++;
    continue;
  }
  for (const [side, squad] of [
    [0, a],
    [1, b],
  ] as const) {
    const won = r.winner === side ? 1 : 0;
    for (const id of new Set(squad.map((s) => s.unitId))) {
      const s = unitStats.get(id) ?? { w: 0, n: 0 };
      s.w += won;
      s.n++;
      unitStats.set(id, s);
    }
    for (const [trait, tier] of traitTiers(squad)) {
      if (!tier) continue;
      const key = `${trait}${tier}`;
      const s = traitStats.get(key) ?? { w: 0, n: 0 };
      s.w += won;
      s.n++;
      traitStats.set(key, s);
    }
  }
}

console.log(
  `\n== Unit win rates (${FIGHTS} fights of equal-value random squads, ${pct(draws / FIGHTS)} draws, avg ${(totalTicks / FIGHTS / 10).toFixed(1)}s) ==`,
);
const byCost = [...UNITS].sort((p, q) => p.cost - q.cost);
for (const def of byCost) {
  const s = unitStats.get(def.id);
  if (!s) continue;
  const rate = s.w / s.n;
  const flag = rate > 0.6 ? '  ▲ strong' : rate < 0.4 ? '  ▼ weak' : '';
  console.log(`  ${def.cost}g ${def.name.padEnd(22)} ${pct(rate)}  (n=${s.n})${flag}`);
}

console.log('\n== Trait win rates (when active) ==');
for (const t of TRAITS) {
  const tiers = t.thresholds.map((th, i) => {
    const s = traitStats.get(`${t.id}${i + 1}`);
    return s && s.n > 20 ? `(${th}) ${pct(s.w / s.n)} n=${s.n}` : `(${th})   n/a`;
  });
  console.log(`  ${t.name.padEnd(12)} ${tiers.join('   ')}`);
}

// ── 3: campaign curve with greedy bots ─────────────────────────────────────
const perRound = Array.from({ length: 15 }, () => ({ w: 0, n: 0 }));
let totalWins = 0;
let cleared = 0;
for (let i = 0; i < RUNS; i++) {
  const seed = hashSeed('campaign', i);
  const run = newRun('campaign', seed, 'bot');
  const focus = {
    dept: DEPTS[i % DEPTS.length],
    role: ROLES[Math.floor(i / DEPTS.length) % ROLES.length],
  };
  const botRng = new Rng(seed);
  while (!run.over) {
    botTurn(run, botRng, focus);
    const opp = aiOpponent(run.seed, run.round);
    const r = simulate(squadOf(run), opp.squad, combatSeed(run));
    const result = r.winner === 0 ? 'W' : r.winner === 1 ? 'L' : 'D';
    perRound[run.round - 1].n++;
    if (result === 'W') perRound[run.round - 1].w++;
    finishRound(run, result, opp.name, r.gold[0]);
  }
  totalWins += run.wins;
  if (run.lives > 0) cleared++;
}
console.log(`\n== Campaign vs AI (${RUNS} greedy bot runs) ==`);
console.log(
  `  average wins ${(totalWins / RUNS).toFixed(1)} / 15, survived all 15 rounds: ${pct(cleared / RUNS)}`,
);
perRound.forEach((s, i) => {
  if (s.n)
    console.log(`  round ${String(i + 1).padStart(2)}: bot win rate ${pct(s.w / s.n)}  (n=${s.n})`);
});
