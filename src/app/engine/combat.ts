/**
 * Deterministic auto-battle. simulate(a, b, seed) always returns the same events for the same squads and seed:
 * the only randomness is the seeded Rng, units act in a fixed order, and nothing reads the clock.
 */
import {
  abilityPower,
  Dept,
  Role,
  STAR_STAT,
  TEMP,
  TRAITS,
  TraitId,
  UNIT_BY_ID,
  UnitDef,
} from './data';
import { Rng } from './rng';

/** Board width (columns) and rows per side. The fight happens on a COLS × 2·ROWS grid. */
export const COLS = 6;
export const ROWS = 3;
export const TICKS_PER_SECOND = 10;
/** After this many ticks all damage ramps up, so fights always end. */
export const OVERTIME_TICK = 300;
export const MAX_TICKS = 900;
const MOVE_TICKS = 4;
const BASE_CRIT = 0.1;
const CRIT_MULT = 1.5;
const MANA_PER_ATTACK = 10;
const MANA_PER_HIT = 5;

/** A unit as saved in a squad: x is the column (0..5), y the row counted from your front line (0..2). */
export interface SquadUnit {
  unitId: string;
  star: number;
  x: number;
  y: number;
}

export type Side = 0 | 1;

export interface FighterView {
  uid: number;
  side: Side;
  unitId: string;
  star: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  shield: number;
}

export type CombatEvent =
  | { t: number; k: 'move'; u: number; x: number; y: number }
  | { t: number; k: 'atk'; u: number; tg: number; ranged: boolean }
  | {
      t: number;
      k: 'dmg';
      u: number;
      n: number;
      hp: number;
      sh: number;
      crit?: boolean;
      ab?: boolean;
    }
  | { t: number; k: 'heal'; u: number; n: number; hp: number }
  | { t: number; k: 'shield'; u: number; n: number; sh: number }
  | { t: number; k: 'mana'; u: number; m: number; max?: number }
  | { t: number; k: 'cast'; u: number; name: string; tg?: number }
  | { t: number; k: 'stun'; u: number; d: number }
  | { t: number; k: 'buff'; u: number; label: string }
  | { t: number; k: 'gold'; u: number; n: number }
  | { t: number; k: 'die'; u: number }
  | { t: number; k: 'spawn'; f: FighterView }
  | { t: number; k: 'overtime' };

export interface CombatResult {
  /** 0 = side A won, 1 = side B won, -1 = draw (time ran out with both alive). */
  winner: Side | -1;
  ticks: number;
  initial: FighterView[];
  events: CombatEvent[];
  /** Gold earned in the fight by abilities, per side. */
  gold: [number, number];
  /** Units (not Temps) left standing on the winning side. */
  survivors: number;
  /** Damage dealt per unit, for the post-fight report. */
  damage: Record<number, number>;
}

interface Fighter {
  uid: number;
  side: Side;
  def: UnitDef;
  star: number;
  isTemp: boolean;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  baseAtk: number;
  atkPct: number;
  asPct: number;
  range: number;
  armor: number;
  shred: number;
  mana: number;
  maxMana: number;
  shield: number;
  crit: number;
  dmgMult: number;
  atkCd: number;
  moveCd: number;
  stun: number;
  target: number;
  alive: boolean;
  finStacks: number;
  goldLeft: number;
}

export function traitCounts(units: { unitId: string }[]): Map<TraitId, number> {
  const seen = new Set<string>();
  const counts = new Map<TraitId, number>();
  for (const unit of units) {
    if (seen.has(unit.unitId)) continue;
    seen.add(unit.unitId);
    const def = UNIT_BY_ID[unit.unitId];
    if (!def) continue;
    for (const t of [def.dept, def.role] as TraitId[]) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return counts;
}

/** Active tier (0 = inactive, 1 = first threshold, ...) for every trait. */
export function traitTiers(units: { unitId: string }[]): Map<TraitId, number> {
  const counts = traitCounts(units);
  const tiers = new Map<TraitId, number>();
  for (const trait of TRAITS) {
    const n = counts.get(trait.id) ?? 0;
    tiers.set(trait.id, trait.thresholds.filter((th) => n >= th).length);
  }
  return tiers;
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const manhattan = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Board row on the combat grid: side 0 sits at the bottom (rows 3..5), side 1 at the top (rows 2..0). */
export function gridRow(side: Side, homeY: number): number {
  return side === 0 ? ROWS + homeY : ROWS - 1 - homeY;
}

export function simulate(a: SquadUnit[], b: SquadUnit[], seed: number): CombatResult {
  const rng = new Rng(seed);
  const events: CombatEvent[] = [];
  const fighters: Fighter[] = [];
  const gold: [number, number] = [0, 0];
  const damage: Record<number, number> = {};
  let t = 0;
  let nextUid = 1;
  const tiers: [Map<TraitId, number>, Map<TraitId, number>] = [traitTiers(a), traitTiers(b)];
  const tier = (side: Side, trait: TraitId) => tiers[side].get(trait) ?? 0;

  const occupied = (x: number, y: number) =>
    fighters.some((f) => f.alive && f.x === x && f.y === y);
  const inBounds = (x: number, y: number) => x >= 0 && x < COLS && y >= 0 && y < ROWS * 2;

  const makeFighter = (
    side: Side,
    def: UnitDef,
    star: number,
    x: number,
    y: number,
    isTemp: boolean,
  ): Fighter => {
    const statMult = STAR_STAT[star] ?? 1;
    return {
      uid: nextUid++,
      side,
      def,
      star,
      isTemp,
      x,
      y,
      hp: def.hp * statMult,
      maxHp: def.hp * statMult,
      baseAtk: def.atk * statMult,
      atkPct: 0,
      asPct: 0,
      range: def.range,
      armor: def.armor,
      shred: 0,
      mana: 0,
      maxMana: def.mana,
      shield: 0,
      crit: BASE_CRIT,
      dmgMult: 1,
      atkCd: 0,
      moveCd: 0,
      stun: 0,
      target: -1,
      alive: true,
      finStacks: 0,
      goldLeft:
        def.ability.kind === 'gold'
          ? (def.ability.extra ?? 1)
          : def.ability.kind === 'rally'
            ? 1
            : 0,
    };
  };

  const view = (f: Fighter): FighterView => ({
    uid: f.uid,
    side: f.side,
    unitId: f.def.id,
    star: f.star,
    x: f.x,
    y: f.y,
    hp: Math.round(f.hp),
    maxHp: Math.round(f.maxHp),
    mana: Math.round(f.mana),
    maxMana: Math.round(f.maxMana),
    shield: Math.round(f.shield),
  });

  // ── Place squads ────────────────────────────────────────────────────────
  const place = (side: Side, squad: SquadUnit[]) => {
    const sorted = [...squad].sort((p, q) => p.y - q.y || p.x - q.x);
    for (const s of sorted) {
      const def = UNIT_BY_ID[s.unitId];
      if (!def) continue;
      const x = Math.max(0, Math.min(COLS - 1, s.x));
      const y = gridRow(side, Math.max(0, Math.min(ROWS - 1, s.y)));
      if (occupied(x, y)) continue;
      fighters.push(makeFighter(side, def, Math.max(1, Math.min(3, s.star)), x, y, false));
    }
  };
  place(0, a);
  place(1, b);

  // ── Start-of-fight traits ───────────────────────────────────────────────
  for (const side of [0, 1] as Side[]) {
    const own = fighters.filter((f) => f.side === side);
    const enemy: Side = side === 0 ? 1 : 0;
    const is = (f: Fighter, trait: Dept | Role) => f.def.dept === trait || f.def.role === trait;

    // Interns bring Temps: placed in free cells of your own half, front row first.
    const interns = tier(side, 'intern');
    const temps = interns === 0 ? 0 : interns === 1 ? 1 : 3;
    for (let i = 0; i < temps; i++) {
      const cell = freeCell(side, 0, occupied);
      if (!cell) break;
      const temp = makeFighter(side, TEMP, 1, cell.x, cell.y, true);
      if (interns >= 2) {
        temp.hp = temp.maxHp = 560;
        temp.baseAtk = 46;
      }
      fighters.push(temp);
      own.push(temp);
    }

    const eng = tier(side, 'eng');
    const mgr = tier(side, 'manager');
    const cons = tier(side, 'consultant');
    const analyst = tier(side, 'analyst');
    const sales = tier(side, 'sales');
    const legalEnemy = tier(enemy, 'legal');
    const mkt = tier(side, 'mkt');
    for (const f of own) {
      if (eng && is(f, 'eng')) f.asPct += [0, 15, 35, 60][eng];
      if (mgr && is(f, 'manager')) {
        const mult = 1 + [0, 0.15, 0.4][mgr];
        f.maxHp *= mult;
        f.hp *= mult;
        f.armor += [0, 8, 20][mgr];
      }
      if (cons && is(f, 'consultant')) f.crit += [0, 0.15, 0.35][cons];
      if (analyst && is(f, 'analyst')) f.dmgMult *= 1 + [0, 0.2, 0.45][analyst];
      if (sales >= 2 && is(f, 'sales')) f.dmgMult *= 1.2;
      if (legalEnemy) f.maxMana *= 1 + [0, 0.2, 0.4][legalEnemy];
      if (mkt) f.mana = Math.min(f.maxMana - 1, [0, 15, 40][mkt]);
    }

    // Architects buff the allies next to them (computed once, from starting positions).
    const arch = tier(side, 'architect');
    if (arch) {
      const architects = own.filter((f) => is(f, 'architect'));
      for (const f of own) {
        if (architects.some((ar) => ar !== f && dist(ar, f) === 1)) {
          f.atkPct += [0, 15, 30][arch];
          f.armor += [0, 10, 25][arch];
        }
      }
    }
  }

  // Consultants leap to the enemy back line (after Temps, before the first tick).
  for (const f of [...fighters]) {
    if (f.isTemp || f.def.role !== 'consultant' || tier(f.side, 'consultant') === 0) continue;
    const enemy: Side = f.side === 0 ? 1 : 0;
    const cell = freeCell(enemy, ROWS - 1, occupied, f.x, true);
    if (cell) {
      f.x = cell.x;
      f.y = cell.y;
    }
  }

  // Desync first attacks a little so everything doesn't swing on the same tick.
  for (const f of fighters) f.atkCd = rng.int(0, 4);

  const initial = fighters.map(view);
  const push = (e: CombatEvent) => events.push(e);

  // ── Helpers ─────────────────────────────────────────────────────────────
  const living = (side?: Side) =>
    fighters.filter((f) => f.alive && (side === undefined || f.side === side));
  const enemiesOf = (f: Fighter) => living(f.side === 0 ? 1 : 0);
  const alliesOf = (f: Fighter) => living(f.side);
  const atkOf = (f: Fighter) => f.baseAtk * (1 + f.atkPct / 100) * (1 + f.finStacks * finPct(f));
  const finPct = (f: Fighter) =>
    f.def.dept === 'fin' && !f.isTemp ? [0, 0.04, 0.08][tier(f.side, 'fin')] : 0;
  const overtime = () => (t > OVERTIME_TICK ? 1 + (t - OVERTIME_TICK) / TICKS_PER_SECOND / 5 : 1);

  const nearestEnemy = (f: Fighter): Fighter | undefined => {
    const enemies = enemiesOf(f);
    if (!enemies.length) return undefined;
    let best: Fighter[] = [];
    let bestD = Infinity;
    for (const e of enemies) {
      const d = dist(f, e) * 10 + manhattan(f, e) * 0.1;
      if (d < bestD - 1e-9) {
        bestD = d;
        best = [e];
      } else if (Math.abs(d - bestD) < 1e-9) best.push(e);
    }
    return best.length === 1 ? best[0] : rng.pick(best);
  };

  const gainMana = (f: Fighter, n: number) => {
    if (!f.alive || f.isTemp) return;
    f.mana = Math.min(f.maxMana, f.mana + n);
    push({ t, k: 'mana', u: f.uid, m: Math.round(f.mana) });
  };

  const kill = (f: Fighter) => {
    f.alive = false;
    f.hp = 0;
    push({ t, k: 'die', u: f.uid });
  };

  /** Physical (attack) damage is reduced by armor; ability damage ignores it. */
  const hurt = (src: Fighter, dst: Fighter, raw: number, fromAbility: boolean, crit = false) => {
    if (!dst.alive) return;
    let n = raw * src.dmgMult * overtime();
    if (!fromAbility) {
      const armor = Math.max(0, dst.armor - dst.shred);
      n *= 100 / (100 + armor);
    }
    n = Math.max(1, Math.round(n));
    damage[src.uid] = (damage[src.uid] ?? 0) + n;
    let rest = n;
    if (dst.shield > 0) {
      const absorbed = Math.min(dst.shield, rest);
      dst.shield -= absorbed;
      rest -= absorbed;
    }
    dst.hp -= rest;
    push({
      t,
      k: 'dmg',
      u: dst.uid,
      n,
      hp: Math.max(0, Math.round(dst.hp)),
      sh: Math.round(dst.shield),
      crit: crit || undefined,
      ab: fromAbility || undefined,
    });
    if (dst.hp <= 0) kill(dst);
    else gainMana(dst, MANA_PER_HIT);
  };

  const heal = (f: Fighter, n: number) => {
    if (!f.alive) return;
    const amount = Math.min(Math.round(n), Math.round(f.maxHp - f.hp));
    if (amount <= 0) return;
    f.hp += amount;
    push({ t, k: 'heal', u: f.uid, n: amount, hp: Math.round(f.hp) });
  };

  const shield = (f: Fighter, n: number) => {
    if (!f.alive) return;
    f.shield += Math.round(n);
    push({ t, k: 'shield', u: f.uid, n: Math.round(n), sh: Math.round(f.shield) });
  };

  const stun = (f: Fighter, ticks: number) => {
    if (!f.alive) return;
    f.stun = Math.max(f.stun, ticks);
    push({ t, k: 'stun', u: f.uid, d: ticks });
  };

  const earnGold = (f: Fighter) => {
    if (f.goldLeft <= 0) return;
    f.goldLeft--;
    gold[f.side]++;
    push({ t, k: 'gold', u: f.uid, n: 1 });
  };

  const cast = (f: Fighter, target: Fighter | undefined) => {
    const ab = f.def.ability;
    const p = abilityPower(f.def, f.star);
    const enemies = enemiesOf(f);
    push({ t, k: 'cast', u: f.uid, name: ab.name, tg: target?.uid });
    f.mana = 0;
    push({ t, k: 'mana', u: f.uid, m: 0 });
    const near = (center: Fighter, r: number) => enemies.filter((e) => dist(e, center) <= r);
    switch (ab.kind) {
      case 'nuke':
        if (target) hurt(f, target, p, true);
        break;
      case 'gold':
        if (target) hurt(f, target, p, true);
        earnGold(f);
        break;
      case 'splash':
        if (target) for (const e of near(target, ab.extra ?? 1)) hurt(f, e, p, true);
        break;
      case 'multi': {
        const picks = rng.shuffle([...enemies]).slice(0, ab.extra ?? 1);
        for (const e of picks) hurt(f, e, p, true);
        break;
      }
      case 'stun':
        if (target) {
          hurt(f, target, p, true);
          stun(target, ab.extra ?? 10);
        }
        break;
      case 'freeze':
        if (target)
          for (const e of near(target, 1)) {
            hurt(f, e, p, true);
            stun(e, ab.extra ?? 10);
          }
        break;
      case 'stunAround':
        for (const e of near(f, 1)) {
          hurt(f, e, p, true);
          stun(e, ab.extra ?? 10);
        }
        break;
      case 'heal': {
        const hurtAllies = alliesOf(f)
          .filter((x) => x.hp < x.maxHp)
          .sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp || x.uid - y.uid)
          .slice(0, ab.extra ?? 1);
        for (const x of hurtAllies) heal(x, p);
        break;
      }
      case 'shieldSelf':
        shield(f, p);
        break;
      case 'shieldAllies':
        for (const x of alliesOf(f).filter((x) => dist(x, f) <= 1)) shield(x, p);
        break;
      case 'buffAtk':
      case 'rally':
        for (const x of alliesOf(f).filter((x) => dist(x, f) <= 2)) {
          x.atkPct += p;
          push({ t, k: 'buff', u: x.uid, label: `+${Math.round(p)}% ATK` });
        }
        if (ab.kind === 'rally') earnGold(f);
        break;
      case 'buffAs':
        for (const x of alliesOf(f).filter((x) => dist(x, f) <= 2)) {
          x.asPct += p;
          push({ t, k: 'buff', u: x.uid, label: `+${Math.round(p)}% SPD` });
        }
        break;
      case 'manaBurn':
        if (target) {
          hurt(f, target, p, true);
          if (target.alive && !target.isTemp) {
            target.mana = Math.max(0, target.mana - (ab.extra ?? 30));
            push({ t, k: 'mana', u: target.uid, m: Math.round(target.mana) });
          }
        }
        break;
      case 'execute':
        if (target) hurt(f, target, target.hp < target.maxHp * 0.4 ? p * 2 : p, true);
        break;
      case 'drain':
        if (target) {
          const before = target.hp + target.shield;
          hurt(f, target, p, true);
          heal(f, Math.max(0, before - Math.max(0, target.hp) - target.shield));
        }
        break;
      case 'line':
        if (target) for (const e of enemies.filter((e) => e.x === target.x)) hurt(f, e, p, true);
        break;
      case 'row':
        if (target) for (const e of enemies.filter((e) => e.y === target.y)) hurt(f, e, p, true);
        break;
      case 'snipe': {
        const victim = [...enemies].sort((x, y) => atkOf(y) - atkOf(x) || x.uid - y.uid)[0];
        if (victim) {
          hurt(f, victim, p, true);
          stun(victim, ab.extra ?? 10);
        }
        break;
      }
      case 'allEnemies':
        for (const e of enemies) hurt(f, e, p, true);
        break;
      case 'pctAll':
        for (const e of enemies) hurt(f, e, (e.maxHp * p) / 100 / f.dmgMult, true);
        break;
      case 'teamwide':
        for (const x of alliesOf(f)) {
          heal(x, p);
          x.atkPct += ab.extra ?? 0;
        }
        break;
    }
  };

  // ── Main loop ───────────────────────────────────────────────────────────
  let winner: Side | -1 = -1;
  let overtimeAnnounced = false;
  const hrTier: [number, number] = [tier(0, 'hr'), tier(1, 'hr')];

  for (t = 1; t <= MAX_TICKS; t++) {
    if (t > OVERTIME_TICK && !overtimeAnnounced) {
      overtimeAnnounced = true;
      push({ t, k: 'overtime' });
    }

    // HR: periodic team heal.
    if (t % 30 === 0) {
      for (const side of [0, 1] as Side[]) {
        if (!hrTier[side]) continue;
        const pct = [0, 0.03, 0.06][hrTier[side]];
        for (const x of living(side)) heal(x, x.maxHp * pct);
      }
    }

    for (const f of fighters) {
      if (!f.alive) continue;
      if (f.stun > 0) {
        f.stun--;
        continue;
      }
      if (f.atkCd > 0) f.atkCd--;
      if (f.moveCd > 0) f.moveCd--;

      let target = fighters.find((x) => x.uid === f.target && x.alive);
      if (!target || dist(f, target) > f.range) target = nearestEnemy(f);
      if (!target) break;
      f.target = target.uid;

      if (!f.isTemp && f.mana >= f.maxMana) {
        cast(f, target);
        continue;
      }

      if (dist(f, target) <= f.range) {
        if (f.atkCd > 0) continue;
        const crit = rng.chance(f.crit);
        push({ t, k: 'atk', u: f.uid, tg: target.uid, ranged: f.range > 1 });
        hurt(f, target, atkOf(f) * (crit ? CRIT_MULT : 1), false, crit);
        if (tier(f.side, 'qa') && f.def.role === 'qa' && !f.isTemp)
          target.shred = Math.min(
            target.shred + [0, 6, 12][tier(f.side, 'qa')],
            [0, 6, 12][tier(f.side, 'qa')] * 6,
          );
        if (finPct(f) > 0 && f.finStacks < 15) f.finStacks++;
        gainMana(f, MANA_PER_ATTACK);
        f.atkCd = Math.max(2, Math.round(TICKS_PER_SECOND / (f.def.as * (1 + f.asPct / 100))));
      } else if (f.moveCd === 0) {
        const step = bestStep(f, target, occupied, inBounds, rng);
        if (step) {
          f.x = step.x;
          f.y = step.y;
          f.moveCd = MOVE_TICKS;
          push({ t, k: 'move', u: f.uid, x: f.x, y: f.y });
        }
      }
    }

    const aliveA = living(0).length;
    const aliveB = living(1).length;
    if (!aliveA || !aliveB) {
      winner = aliveA ? 0 : aliveB ? 1 : -1;
      break;
    }
  }

  const ticks = Math.min(t, MAX_TICKS);
  const survivors = winner === -1 ? 0 : living(winner).filter((f) => !f.isTemp).length;
  return { winner, ticks, initial, events, gold, survivors, damage };
}

/** A free cell on `side`'s half, searching rows from `startRow` (home coordinates) towards the other end. */
function freeCell(
  side: Side,
  startRow: number,
  occupied: (x: number, y: number) => boolean,
  preferX = 2.5,
  backwards = false,
): { x: number; y: number } | undefined {
  const rows = backwards
    ? Array.from({ length: startRow + 1 }, (_, i) => startRow - i)
    : Array.from({ length: ROWS - startRow }, (_, i) => startRow + i);
  for (const homeY of rows) {
    const y = gridRow(side, homeY);
    const xs = Array.from({ length: COLS }, (_, i) => i).sort(
      (p, q) => Math.abs(p - preferX) - Math.abs(q - preferX) || p - q,
    );
    for (const x of xs) if (!occupied(x, y)) return { x, y };
  }
  return undefined;
}

function bestStep(
  f: { x: number; y: number },
  target: { x: number; y: number },
  occupied: (x: number, y: number) => boolean,
  inBounds: (x: number, y: number) => boolean,
  rng: Rng,
): { x: number; y: number } | undefined {
  const cur = dist(f, target) * 10 + manhattan(f, target);
  let best: { x: number; y: number }[] = [];
  let bestScore = cur;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const x = f.x + dx;
      const y = f.y + dy;
      if (!inBounds(x, y) || occupied(x, y)) continue;
      const score = dist({ x, y }, target) * 10 + manhattan({ x, y }, target);
      if (score < bestScore) {
        bestScore = score;
        best = [{ x, y }];
      } else if (score === bestScore && best.length) best.push({ x, y });
    }
  }
  if (!best.length) return undefined;
  return best.length === 1 ? best[0] : rng.pick(best);
}
