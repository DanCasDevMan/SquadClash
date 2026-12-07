/**
 * A run: shop, gold, levels, bench and board. All functions here mutate the RunState they are given; the UI
 * clones the state first. Every random roll is derived from the run seed, so a daily run gives everybody the
 * same shops for the same sequence of actions.
 */
import { UNITS, UNIT_BY_ID, UnitDef } from './data';
import { COLS, ROWS, SquadUnit, traitTiers } from './combat';
import { hashSeed, Rng } from './rng';

export const SHOP_SIZE = 5;
export const BENCH_SIZE = 8;
export const MAX_LEVEL = 8;
export const START_LEVEL = 3;
export const START_GOLD = 6;
export const REROLL_COST = 2;
export const XP_COST = 4;
export const XP_PER_BUY = 4;
export const ROUNDS = 15;
export const LIVES = 5;
/** XP needed to go from level L to L+1. */
export const XP_TO_NEXT: Record<number, number> = { 3: 4, 4: 8, 5: 12, 6: 20, 7: 28 };
/** Odds (percent) of each cost tier per level. */
export const SHOP_ODDS: Record<number, number[]> = {
  3: [75, 25, 0, 0, 0],
  4: [55, 35, 10, 0, 0],
  5: [40, 35, 22, 3, 0],
  6: [28, 35, 27, 9, 1],
  7: [20, 28, 32, 16, 4],
  8: [15, 22, 30, 24, 9],
};
export const BOSS_ROUNDS = [5, 10, 15];

export type Mode = 'campaign' | 'daily' | 'gauntlet' | 'league';

export interface OwnedUnit {
  id: number;
  unitId: string;
  star: number;
}

export interface BoardUnit extends OwnedUnit {
  x: number;
  y: number;
}

export interface RoundRecord {
  round: number;
  result: 'W' | 'L' | 'D';
  opponent: string;
  squad: SquadUnit[];
}

export interface RunState {
  mode: Mode;
  seed: number;
  label: string;
  round: number;
  lives: number;
  wins: number;
  losses: number;
  /** Positive = win streak, negative = loss streak. */
  streak: number;
  gold: number;
  level: number;
  xp: number;
  shop: (string | null)[];
  frozen: boolean;
  rolls: number;
  board: BoardUnit[];
  bench: (OwnedUnit | null)[];
  nextId: number;
  history: RoundRecord[];
  over: boolean;
  /** Set by the UI so that a gauntlet run knows whose ghost it is fighting. */
  ghostCode?: string;
}

export function newRun(mode: Mode, seed: number, label: string): RunState {
  const run: RunState = {
    mode,
    seed,
    label,
    round: 1,
    lives: LIVES,
    wins: 0,
    losses: 0,
    streak: 0,
    gold: START_GOLD,
    level: START_LEVEL,
    xp: 0,
    shop: [],
    frozen: false,
    rolls: 0,
    board: [],
    bench: Array(BENCH_SIZE).fill(null),
    nextId: 1,
    history: [],
    over: false,
  };
  rollShop(run);
  return run;
}

export function rollTier(rng: Rng, level: number): number {
  const odds = SHOP_ODDS[Math.min(MAX_LEVEL, Math.max(START_LEVEL, level))];
  let r = rng.next() * 100;
  for (let i = 0; i < odds.length; i++) {
    if (r < odds[i]) return i + 1;
    r -= odds[i];
  }
  return 1;
}

export function rollUnits(rng: Rng, level: number, n = SHOP_SIZE): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const tier = rollTier(rng, level);
    const pool = UNITS.filter((d) => d.cost === tier);
    out.push(rng.pick(pool).id);
  }
  return out;
}

/** Fills the shop with a fresh roll (free; the caller charges for rerolls). */
export function rollShop(run: RunState): void {
  const rng = new Rng(hashSeed(run.seed, 'shop', run.rolls++));
  run.shop = rollUnits(rng, run.level);
}

export function reroll(run: RunState): boolean {
  if (run.gold < REROLL_COST || run.over) return false;
  run.gold -= REROLL_COST;
  run.frozen = false;
  rollShop(run);
  return true;
}

export function buyXp(run: RunState): boolean {
  if (run.gold < XP_COST || run.level >= MAX_LEVEL || run.over) return false;
  run.gold -= XP_COST;
  addXp(run, XP_PER_BUY);
  return true;
}

export function addXp(run: RunState, n: number): void {
  run.xp += n;
  while (run.level < MAX_LEVEL && run.xp >= XP_TO_NEXT[run.level]) {
    run.xp -= XP_TO_NEXT[run.level];
    run.level++;
  }
  if (run.level >= MAX_LEVEL) run.xp = 0;
}

export function sellValue(unit: OwnedUnit): number {
  const def = UNIT_BY_ID[unit.unitId];
  const copies = unit.star === 3 ? 9 : unit.star === 2 ? 3 : 1;
  return def.cost * copies - (unit.star > 1 ? 1 : 0);
}

function allOwned(run: RunState): OwnedUnit[] {
  return [...run.board, ...run.bench.filter((b): b is OwnedUnit => !!b)];
}

/** Would buying this shop slot complete a merge even with a full bench? */
function completesMerge(run: RunState, unitId: string): boolean {
  return allOwned(run).filter((o) => o.unitId === unitId && o.star === 1).length >= 2;
}

/**
 * Buys the unit in a shop slot. It goes straight onto the board while the board has room, otherwise to the bench.
 * Returns false when it cannot be bought.
 */
export function buy(run: RunState, slot: number): boolean {
  const unitId = run.shop[slot];
  if (!unitId || run.over) return false;
  const def = UNIT_BY_ID[unitId];
  if (run.gold < def.cost) return false;
  const benchSlot = run.bench.findIndex((b) => b === null);
  const boardHasRoom = run.board.length < run.level;
  if (!boardHasRoom && benchSlot < 0 && !completesMerge(run, unitId)) return false;

  run.gold -= def.cost;
  run.shop[slot] = null;
  const unit: OwnedUnit = { id: run.nextId++, unitId, star: 1 };
  if (boardHasRoom) {
    const cell = suggestCell(run.board, def);
    run.board.push({ ...unit, ...cell });
  } else if (benchSlot >= 0) {
    run.bench[benchSlot] = unit;
  } else {
    // Full bench, but this copy completes a merge: park it temporarily on a virtual slot.
    run.bench.push(unit);
  }
  mergeAll(run);
  run.bench = run.bench
    .slice(0, BENCH_SIZE)
    .concat(Array(Math.max(0, BENCH_SIZE - run.bench.length)).fill(null));
  return true;
}

/** Combines three copies of the same unit and star into one of the next star, repeatedly. */
export function mergeAll(run: RunState): void {
  for (let changed = true; changed;) {
    changed = false;
    for (const star of [1, 2]) {
      const groups = new Map<string, OwnedUnit[]>();
      for (const o of allOwned(run)) {
        if (o.star !== star) continue;
        const list = groups.get(o.unitId) ?? [];
        list.push(o);
        groups.set(o.unitId, list);
      }
      for (const [, list] of groups) {
        if (list.length < 3) continue;
        // Keep the copy that is on the board (if any), remove the other two.
        const trio = [...list]
          .sort((p, q) => onBoard(run, q) - onBoard(run, p) || p.id - q.id)
          .slice(0, 3);
        const keeper = trio[0];
        for (const gone of trio.slice(1)) removeUnit(run, gone.id);
        keeper.star = star + 1;
        changed = true;
      }
    }
  }
  // Compact any virtual bench slots back into the 8 real ones.
  const extras = run.bench.slice(BENCH_SIZE).filter((b): b is OwnedUnit => !!b);
  run.bench = run.bench.slice(0, BENCH_SIZE);
  for (const e of extras) {
    const i = run.bench.findIndex((b) => b === null);
    if (i >= 0) run.bench[i] = e;
  }
}

const onBoard = (run: RunState, o: OwnedUnit) => (run.board.some((b) => b.id === o.id) ? 1 : 0);

function removeUnit(run: RunState, id: number): OwnedUnit | undefined {
  const bi = run.board.findIndex((b) => b.id === id);
  if (bi >= 0) return run.board.splice(bi, 1)[0];
  const si = run.bench.findIndex((b) => b?.id === id);
  if (si >= 0) {
    const o = run.bench[si]!;
    run.bench[si] = null;
    return o;
  }
  return undefined;
}

export function sell(run: RunState, id: number): boolean {
  if (run.over) return false;
  const o = removeUnit(run, id);
  if (!o) return false;
  run.gold += sellValue(o);
  return true;
}

export type Spot = { where: 'board'; x: number; y: number } | { where: 'bench'; slot: number };

/** Moves a unit to a board cell or bench slot, swapping with whatever is there. */
export function moveUnit(run: RunState, id: number, to: Spot): boolean {
  if (run.over) return false;
  const fromBoard = run.board.find((b) => b.id === id);
  const fromBenchIdx = run.bench.findIndex((b) => b?.id === id);
  if (!fromBoard && fromBenchIdx < 0) return false;

  if (to.where === 'board') {
    if (to.x < 0 || to.x >= COLS || to.y < 0 || to.y >= ROWS) return false;
    const occupant = run.board.find((b) => b.x === to.x && b.y === to.y);
    if (fromBoard) {
      if (occupant && occupant !== fromBoard) {
        occupant.x = fromBoard.x;
        occupant.y = fromBoard.y;
      }
      fromBoard.x = to.x;
      fromBoard.y = to.y;
      return true;
    }
    const unit = run.bench[fromBenchIdx]!;
    if (occupant) {
      // Swap bench unit with the board unit.
      run.board.splice(run.board.indexOf(occupant), 1);
      run.bench[fromBenchIdx] = { id: occupant.id, unitId: occupant.unitId, star: occupant.star };
    } else {
      if (run.board.length >= run.level) return false;
      run.bench[fromBenchIdx] = null;
    }
    run.board.push({ ...unit, x: to.x, y: to.y });
    return true;
  }

  if (to.slot < 0 || to.slot >= BENCH_SIZE) return false;
  const occupant = run.bench[to.slot];
  if (fromBoard) {
    run.board.splice(run.board.indexOf(fromBoard), 1);
    if (occupant) run.board.push({ ...occupant, x: fromBoard.x, y: fromBoard.y });
    run.bench[to.slot] = { id: fromBoard.id, unitId: fromBoard.unitId, star: fromBoard.star };
    return true;
  }
  const benchUnit = run.bench[fromBenchIdx];
  run.bench[fromBenchIdx] = occupant;
  run.bench[to.slot] = benchUnit;
  return true;
}

/** A sensible empty cell for a new unit: tanks and melee in front, ranged units at the back. */
export function suggestCell(
  board: { x: number; y: number }[],
  def: UnitDef,
): { x: number; y: number } {
  const rows = def.range >= 3 ? [2, 1, 0] : def.range === 2 ? [1, 2, 0] : [0, 1, 2];
  const xs = [2, 3, 1, 4, 0, 5];
  for (const y of rows)
    for (const x of xs) if (!board.some((b) => b.x === x && b.y === y)) return { x, y };
  return { x: 0, y: 0 };
}

export function squadOf(run: RunState): SquadUnit[] {
  return run.board.map((b) => ({ unitId: b.unitId, star: b.star, x: b.x, y: b.y }));
}

export function interest(gold: number): number {
  return Math.min(3, Math.floor(gold / 10));
}

export function streakBonus(streak: number): number {
  const n = Math.abs(streak);
  return n >= 4 ? 2 : n >= 2 ? 1 : 0;
}

export function salesBonus(units: { unitId: string }[]): number {
  return [0, 1, 3][traitTiers(units).get('sales') ?? 0];
}

export interface Income {
  base: number;
  interest: number;
  streak: number;
  win: number;
  sales: number;
  abilities: number;
  total: number;
}

/**
 * Records a fight's result and moves the run to the next round: lives, streaks, income, XP and a new shop
 * (unless frozen). Returns the income breakdown so the UI can show it.
 */
export function finishRound(
  run: RunState,
  result: 'W' | 'L' | 'D',
  opponent: string,
  abilityGold: number,
): Income {
  const squad = squadOf(run);
  run.history.push({ round: run.round, result, opponent, squad });
  if (result === 'W') {
    run.wins++;
    run.streak = run.streak > 0 ? run.streak + 1 : 1;
  } else if (result === 'L') {
    run.losses++;
    run.lives--;
    run.streak = run.streak < 0 ? run.streak - 1 : -1;
  } else {
    run.streak = 0;
  }
  const income: Income = {
    base: 5,
    interest: interest(run.gold),
    streak: streakBonus(run.streak),
    win: result === 'W' ? 1 : 0,
    sales: salesBonus(squad),
    abilities: abilityGold,
    total: 0,
  };
  income.total =
    income.base + income.interest + income.streak + income.win + income.sales + income.abilities;
  if (run.lives <= 0 || run.round >= ROUNDS) {
    run.over = true;
    return income;
  }
  run.round++;
  run.gold += income.total;
  addXp(run, 2);
  if (!run.frozen) rollShop(run);
  run.frozen = false;
  return income;
}

/** The seed for the fight in a given round, so a replay or a coworker's view is identical. */
export function combatSeed(run: { seed: number; round: number }): number {
  return hashSeed(run.seed, 'fight', run.round);
}
