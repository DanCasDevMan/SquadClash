/**
 * Computer opponents. aiSquad builds a squad for a given round by "drafting" from seeded shops with a gold budget
 * that grows every round, so later opponents are bigger, higher-star and higher-cost. botTurn plays a real run
 * (used by the balance script to check that the campaign curve is fair).
 */
import { Dept, Role, TRAIT_BY_ID, UNIT_BY_ID } from './data';
import { SquadUnit } from './combat';
import {
  BENCH_SIZE,
  BOSS_ROUNDS,
  buy,
  buyXp,
  MAX_LEVEL,
  moveUnit,
  OwnedUnit,
  reroll,
  rollUnits,
  RunState,
  sell,
  sellValue,
  suggestCell,
} from './game';
import { Rng } from './rng';

export const DEPTS: Dept[] = ['eng', 'sales', 'fin', 'hr', 'mkt', 'legal'];
export const ROLES: Role[] = ['intern', 'architect', 'qa', 'manager', 'consultant', 'analyst'];
const AI_LEVEL = [3, 3, 4, 4, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8];
const SUFFIXES = [
  'Task Force',
  'Tiger Team',
  'Working Group',
  'Committee',
  'Pod',
  'Guild',
  'Sync',
  'Taskforce',
];
const BOSS_NAMES: Record<number, string> = {
  5: 'The Auditors',
  10: 'The Consultancy',
  15: 'The Board of Directors',
};

export interface AiSquad {
  name: string;
  units: SquadUnit[];
  boss: boolean;
}

/** Total gold an AI opponent drafts with in a round. Tuned with scripts/balance.ts. */
export function aiBudget(round: number): number {
  const r = round - 1;
  return Math.round(3.5 + 3 * r + 0.03 * r * r);
}

export function aiSquad(seed: number, round: number, difficulty = 1): AiSquad {
  const rng = new Rng(seed);
  const boss = BOSS_ROUNDS.includes(round);
  const level = Math.min(MAX_LEVEL, AI_LEVEL[Math.min(round, AI_LEVEL.length) - 1]);
  let budget = aiBudget(round) * difficulty * (boss ? 1.2 : 1);
  const dept = rng.pick(DEPTS);
  const role = rng.pick(ROLES);
  const copies = new Map<string, number>();

  for (let guard = 0; guard < 200 && budget >= 1; guard++) {
    const shop = rollUnits(rng, level);
    const choice = shop
      .map((id) => {
        const def = UNIT_BY_ID[id];
        const owned = copies.get(id) ?? 0;
        const score =
          (def.dept === dept ? 3 : 0) +
          (def.role === role ? 3 : 0) +
          (owned ? 2 + owned : 0) +
          def.cost * 0.8 +
          rng.next();
        return { id, def, owned, score };
      })
      .filter((c) => c.def.cost <= budget && (c.owned > 0 || copies.size < level + 2))
      .sort((p, q) => q.score - p.score)[0];
    if (!choice) {
      budget -= 1;
      continue;
    }
    budget -= choice.def.cost;
    copies.set(choice.id, choice.owned + 1);
  }

  const units: OwnedUnit[] = [];
  let id = 1;
  for (const [unitId, c] of copies) {
    let n = c;
    while (n >= 9) {
      units.push({ id: id++, unitId, star: 3 });
      n -= 9;
    }
    while (n >= 3) {
      units.push({ id: id++, unitId, star: 2 });
      n -= 3;
    }
    for (; n > 0; n--) units.push({ id: id++, unitId, star: 1 });
  }
  const best = pickBest(units, level, dept, role);
  const name = boss ? BOSS_NAMES[round] : `${TRAIT_BY_ID[dept].name} ${rng.pick(SUFFIXES)}`;
  return { name, units: arrange(best), boss };
}

/** Value-based pick: higher star and cost first, with a bonus for the squad's focus traits. Distinct units only. */
function pickBest(units: OwnedUnit[], n: number, dept?: Dept, role?: Role): OwnedUnit[] {
  const value = (o: OwnedUnit) => {
    const def = UNIT_BY_ID[o.unitId];
    return sellValue(o) + 1 + (def.dept === dept ? 1.5 : 0) + (def.role === role ? 1.5 : 0);
  };
  const sorted = [...units].sort((p, q) => value(q) - value(p) || p.id - q.id);
  return sorted.slice(0, n);
}

/** Places units: frontliners in front, ranged at the back, architects next to the most allies. */
export function arrange(units: { unitId: string; star: number }[]): SquadUnit[] {
  const order = [...units].sort((p, q) => {
    const a = UNIT_BY_ID[p.unitId];
    const b = UNIT_BY_ID[q.unitId];
    return (
      a.range - b.range ||
      (b.role === 'manager' ? 1 : 0) - (a.role === 'manager' ? 1 : 0) ||
      b.cost - a.cost
    );
  });
  const placed: SquadUnit[] = [];
  for (const o of order) {
    const def = UNIT_BY_ID[o.unitId];
    const cell = suggestCell(placed, def);
    placed.push({ unitId: o.unitId, star: o.star, ...cell });
  }
  return placed;
}

/**
 * A simple greedy player: picks two focus traits, levels on a schedule, buys matching units and duplicates,
 * keeps some gold for savings. `focus` lets the balance script force a composition.
 */
export function botTurn(run: RunState, rng: Rng, focus: { dept: Dept; role: Role }): void {
  const wantLevel = Math.min(MAX_LEVEL, 3 + Math.floor(run.round / 2));
  const score = (id: string) => {
    const def = UNIT_BY_ID[id];
    const owned = [...run.board, ...run.bench].filter((o) => o?.unitId === id).length;
    return (
      (def.dept === focus.dept ? 3 : 0) +
      (def.role === focus.role ? 3 : 0) +
      (owned ? 2 + owned : 0) +
      def.cost * 0.8
    );
  };
  for (let guard = 0; guard < 40; guard++) {
    if (run.level < wantLevel && run.gold >= 4 && run.round >= 2) {
      buyXp(run);
      continue;
    }
    const options = run.shop
      .map((id, slot) => ({ id, slot }))
      .filter((o): o is { id: string; slot: number } => !!o.id && UNIT_BY_ID[o.id].cost <= run.gold)
      .sort((p, q) => score(q.id) - score(p.id));
    const owned = run.board.length + run.bench.filter(Boolean).length;
    const pick = options.find((o) => score(o.id) >= 4 || owned < run.level + 2);
    if (pick && buy(run, pick.slot)) continue;
    if (run.gold >= 12 || (run.round >= 8 && run.gold >= 2 && run.gold > 10 - run.round)) {
      if (reroll(run)) continue;
    }
    break;
  }
  autoBoard(run, focus);
  // Keep the bench from clogging: sell the weakest extras.
  const benchUnits = run.bench.filter((b): b is OwnedUnit => !!b);
  if (benchUnits.length >= BENCH_SIZE - 1) {
    const worst = benchUnits.sort((p, q) => score(p.unitId) - score(q.unitId))[0];
    sell(run, worst.id);
  }
  void rng;
}

/** Puts the strongest distinct units on the board and arranges them. */
export function autoBoard(run: RunState, focus?: { dept: Dept; role: Role }): void {
  const all = [
    ...run.board.map(({ x, y, ...o }) => o),
    ...run.bench.filter((b): b is OwnedUnit => !!b),
  ];
  const best = pickBest(all, run.level, focus?.dept, focus?.role);
  // Move everything to the bench first, then place the chosen ones.
  for (const b of [...run.board]) {
    const slot = run.bench.findIndex((x) => x === null);
    if (slot >= 0) moveUnit(run, b.id, { where: 'bench', slot });
  }
  const layout = arrange(best);
  const used = new Set<number>();
  for (const cell of layout) {
    const unit = best.find(
      (o) => o.unitId === cell.unitId && o.star === cell.star && !used.has(o.id),
    );
    if (!unit) continue;
    used.add(unit.id);
    moveUnit(run, unit.id, { where: 'board', x: cell.x, y: cell.y });
  }
}
