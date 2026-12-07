import { describe, expect, it } from 'vitest';
import { TRAITS, UNITS, UNIT_BY_ID } from './data';
import { simulate, SquadUnit, traitCounts, traitTiers } from './combat';
import {
  buy,
  finishRound,
  moveUnit,
  newRun,
  reroll,
  RunState,
  sell,
  BENCH_SIZE,
  buyXp,
} from './game';
import { aiSquad, arrange } from './ai';
import { decodeGhost, encodeGhost, ghostFromHistory } from './codec';
import { opponentFor } from './opponents';
import { hashSeed } from './rng';

const squadA: SquadUnit[] = [
  { unitId: 'helpdesk', star: 2, x: 2, y: 0 },
  { unitId: 'code_intern', star: 1, x: 3, y: 0 },
  { unitId: 'junior_dev', star: 1, x: 2, y: 1 },
  { unitId: 'qa_engineer', star: 1, x: 3, y: 2 },
  { unitId: 'tech_lead', star: 1, x: 1, y: 0 },
];
const squadB: SquadUnit[] = [
  { unitId: 'accountant', star: 2, x: 2, y: 0 },
  { unitId: 'bookkeeper', star: 2, x: 2, y: 2 },
  { unitId: 'controller', star: 1, x: 3, y: 2 },
  { unitId: 'recruiter', star: 1, x: 4, y: 0 },
  { unitId: 'hrbp', star: 1, x: 1, y: 2 },
];

describe('data', () => {
  it('has 30 shop units with unique ids, and every trait is reachable', () => {
    expect(UNITS.length).toBe(30);
    expect(new Set(UNITS.map((u) => u.id)).size).toBe(30);
    for (const t of TRAITS) {
      const n = UNITS.filter((u) => u.dept === t.id || u.role === t.id).length;
      expect(n, t.id).toBeGreaterThanOrEqual(t.thresholds[t.thresholds.length - 1]);
    }
  });

  it('counts each unit type once for traits', () => {
    const counts = traitCounts([
      { unitId: 'code_intern' },
      { unitId: 'code_intern' },
      { unitId: 'junior_dev' },
    ]);
    expect(counts.get('eng')).toBe(2);
    expect(counts.get('intern')).toBe(1);
    expect(traitTiers([{ unitId: 'code_intern' }, { unitId: 'junior_dev' }]).get('eng')).toBe(1);
  });
});

describe('combat', () => {
  it('is deterministic for the same squads and seed', () => {
    const r1 = simulate(squadA, squadB, 1234);
    const r2 = simulate(squadA, squadB, 1234);
    expect(r2).toEqual(r1);
    expect(r1.events.length).toBeGreaterThan(20);
  });

  it('can differ with another seed but always ends', () => {
    const results = [1, 2, 3, 4, 5].map((s) => simulate(squadA, squadB, s));
    for (const r of results) {
      expect(r.ticks).toBeLessThanOrEqual(900);
      expect([0, 1, -1]).toContain(r.winner);
    }
    const signatures = new Set(results.map((r) => JSON.stringify(r.events.slice(0, 40))));
    expect(signatures.size).toBeGreaterThan(1);
  });

  it('a squad beats an empty one, and two empty squads draw', () => {
    expect(simulate(squadA, [], 1).winner).toBe(0);
    expect(simulate([], squadB, 1).winner).toBe(1);
    expect(simulate([], [], 1).winner).toBe(-1);
  });

  it('stars matter: a 3-star unit beats the same unit at 1 star', () => {
    let wins = 0;
    for (let s = 0; s < 20; s++) {
      const r = simulate(
        [{ unitId: 'tech_lead', star: 3, x: 2, y: 0 }],
        [{ unitId: 'tech_lead', star: 1, x: 2, y: 0 }],
        s,
      );
      if (r.winner === 0) wins++;
    }
    expect(wins).toBe(20);
  });

  it('interns summon temps and consultants leap to the back line', () => {
    const interns: SquadUnit[] = [
      { unitId: 'code_intern', star: 1, x: 0, y: 0 },
      { unitId: 'cold_caller', star: 1, x: 1, y: 0 },
    ];
    const r = simulate(
      interns,
      [
        { unitId: 'account_exec', star: 1, x: 0, y: 0 },
        { unitId: 'recruiter', star: 1, x: 1, y: 0 },
      ],
      9,
    );
    expect(r.initial.filter((f) => f.unitId === 'temp' && f.side === 0).length).toBe(1);
    const consultants = r.initial.filter((f) => f.side === 1 && f.unitId !== 'temp');
    // Side 0's back row is grid row 5.
    for (const c of consultants) expect(c.y).toBe(5);
  });

  it('every unit can fight and cast without errors', () => {
    for (const def of UNITS) {
      const r = simulate(
        [
          { unitId: def.id, star: 2, x: 2, y: 0 },
          { unitId: 'receptionist', star: 1, x: 3, y: 0 },
        ],
        squadB,
        7,
      );
      expect(
        r.events.some(
          (e) => e.k === 'cast' && r.initial.find((f) => f.uid === e.u)?.unitId === def.id,
        ),
        def.id,
      ).toBe(true);
    }
  });
});

describe('run economy', () => {
  const fresh = (): RunState => newRun('campaign', 42, 'test');

  it('rolls the same shop for the same seed', () => {
    expect(fresh().shop).toEqual(fresh().shop);
    expect(newRun('campaign', 43, 'x').shop).not.toEqual(fresh().shop);
  });

  it('buys onto the board, then the bench, and charges gold', () => {
    const run = fresh();
    run.gold = 100;
    run.shop = ['code_intern', 'junior_dev', 'helpdesk', 'paralegal', 'bookkeeper'];
    for (let i = 0; i < 5; i++) expect(buy(run, i)).toBe(true);
    expect(run.board.length).toBe(3);
    expect(run.bench.filter(Boolean).length).toBe(2);
    expect(run.gold).toBe(95);
    expect(buy(run, 0)).toBe(false); // slot already empty
  });

  it('merges three copies into a 2-star, and three 2-stars into a 3-star', () => {
    const run = fresh();
    run.gold = 100;
    for (let i = 0; i < 9; i++) {
      run.shop = ['code_intern', null, null, null, null];
      expect(buy(run, 0)).toBe(true);
    }
    const all = [...run.board, ...run.bench.filter(Boolean)];
    expect(all.length).toBe(1);
    expect(all[0]!.star).toBe(3);
  });

  it('merges even when the bench is full', () => {
    const run = fresh();
    run.gold = 100;
    run.level = 3;
    run.board = [
      { id: 900, unitId: 'helpdesk', star: 1, x: 0, y: 0 },
      { id: 901, unitId: 'facilities', star: 1, x: 1, y: 0 },
      { id: 902, unitId: 'receptionist', star: 1, x: 2, y: 0 },
    ];
    run.bench = Array.from({ length: BENCH_SIZE }, (_, i) => ({
      id: 100 + i,
      unitId: i < 2 ? 'paralegal' : 'bookkeeper',
      star: 1,
    }));
    run.shop = ['paralegal', null, null, null, null];
    expect(buy(run, 0)).toBe(true);
    expect(run.bench.length).toBe(BENCH_SIZE);
    expect(run.bench.filter((b) => b?.unitId === 'paralegal').map((b) => b!.star)).toEqual([2]);
  });

  it('moves and swaps units and respects the level cap', () => {
    const run = fresh();
    run.gold = 100;
    run.shop = ['code_intern', 'junior_dev', 'helpdesk', 'paralegal', null];
    for (let i = 0; i < 4; i++) buy(run, i);
    const benchUnit = run.bench.find(Boolean)!;
    // Board full (level 3): moving a bench unit onto an empty cell fails, onto an occupied one swaps.
    expect(moveUnit(run, benchUnit.id, { where: 'board', x: 5, y: 2 })).toBe(false);
    const target = run.board[0];
    expect(moveUnit(run, benchUnit.id, { where: 'board', x: target.x, y: target.y })).toBe(true);
    expect(run.board.some((b) => b.id === benchUnit.id)).toBe(true);
    expect(run.bench.some((b) => b?.id === target.id)).toBe(true);
  });

  it('sells, rerolls and buys XP', () => {
    const run = fresh();
    run.gold = 20;
    run.shop = ['tech_lead', null, null, null, null];
    buy(run, 0);
    const id = run.board[0].id;
    expect(sell(run, id)).toBe(true);
    expect(run.gold).toBe(20);
    expect(reroll(run)).toBe(true);
    expect(run.gold).toBe(18);
    expect(buyXp(run)).toBe(true);
    expect(run.level).toBe(4);
  });

  it('pays income, tracks streaks and ends after running out of lives', () => {
    const run = fresh();
    run.gold = 25;
    const income = finishRound(run, 'W', 'AI', 1);
    expect(income.interest).toBe(2);
    expect(income.total).toBe(5 + 2 + 0 + 1 + 0 + 1);
    expect(run.round).toBe(2);
    for (let i = 0; i < 5; i++) finishRound(run, 'L', 'AI', 0);
    expect(run.over).toBe(true);
    expect(run.lives).toBe(0);
    expect(run.history.length).toBe(6);
  });
});

describe('opponents', () => {
  it('AI squads are deterministic and grow over the rounds', () => {
    expect(aiSquad(5, 3)).toEqual(aiSquad(5, 3));
    const value = (r: number) =>
      aiSquad(hashSeed(1, r), r).units.reduce(
        (s, u) => s + UNIT_BY_ID[u.unitId].cost * 3 ** (u.star - 1),
        0,
      );
    expect(value(12)).toBeGreaterThan(value(2) * 3);
    for (let r = 1; r <= 15; r++)
      expect(aiSquad(hashSeed(2, r), r).units.length).toBeGreaterThan(0);
  });

  it('arrange never stacks two units on one cell', () => {
    const units = UNITS.slice(0, 12).map((u) => ({ unitId: u.id, star: 1 }));
    const placed = arrange(units);
    expect(new Set(placed.map((p) => `${p.x},${p.y}`)).size).toBe(placed.length);
  });

  it('uses the ghost for gauntlet rounds and falls back to AI', () => {
    const ghost = {
      name: 'Sam',
      seed: 1,
      mode: 'campaign' as const,
      wins: 1,
      losses: 0,
      rounds: [{ result: 'W' as const, squad: squadA }],
    };
    expect(opponentFor({ mode: 'gauntlet', seed: 1, round: 1 }, ghost).kind).toBe('ghost');
    expect(opponentFor({ mode: 'gauntlet', seed: 1, round: 2 }, ghost).kind).not.toBe('ghost');
    expect(opponentFor({ mode: 'league', seed: 1, round: 1 }, undefined, [ghost]).name).toBe('Sam');
  });
});

describe('share codes', () => {
  it('round-trips a ghost', () => {
    const run = newRun('daily', 0xdeadbeef, 'today');
    run.history = [
      { round: 1, result: 'W', opponent: 'x', squad: squadA },
      { round: 2, result: 'L', opponent: 'y', squad: squadB },
    ];
    const g = ghostFromHistory('Dana ☕', run.seed, run.mode, run.history);
    const code = encodeGhost(g);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeGhost(code)).toEqual(g);
  });

  it('rejects garbage', () => {
    expect(decodeGhost('')).toBeUndefined();
    expect(decodeGhost('!!!')).toBeUndefined();
    expect(decodeGhost('AQ')).toBeUndefined();
  });
});
