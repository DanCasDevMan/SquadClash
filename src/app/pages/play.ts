import { Component, computed, HostListener, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  abilityText,
  BENCH_SIZE,
  buy,
  buyXp,
  COLS,
  combatSeed,
  CombatResult,
  decodeGhost,
  encodeGhost,
  finishRound,
  ghostFromHistory,
  Income,
  interest,
  LIVES,
  moveUnit,
  Opponent,
  opponentFor,
  REROLL_COST,
  reroll,
  ROUNDS,
  ROWS,
  RunState,
  sell,
  sellValue,
  simulate,
  Spot,
  SquadUnit,
  STAR_STAT,
  TRAIT_BY_ID,
  TRAITS,
  TraitId,
  traitCounts,
  TEMP,
  UNIT_BY_ID,
  UnitDef,
  XP_COST,
  XP_TO_NEXT,
} from '../engine';
import { ghostLink, Store } from '../core/store';
import { Battle } from '../ui/battle';
import { Token } from '../ui/token';

interface Fight {
  round: number;
  a: SquadUnit[];
  b: SquadUnit[];
  seed: number;
  opponent: Opponent;
  result: CombatResult;
  outcome: 'W' | 'L' | 'D';
  income: Income;
  /** The run as it was before this fight, shown in the status bar while the fight plays. */
  before: RunState;
}

interface Shown {
  unitId: string;
  star: number;
  id?: number;
  enemy?: boolean;
}

@Component({
  selector: 'app-play',
  imports: [Token, Battle, RouterLink],
  templateUrl: './play.html',
})
export class Play {
  private readonly store = inject(Store);
  private readonly router = inject(Router);

  readonly run = signal<RunState | undefined>(this.store.loadRun());
  readonly phase = signal<'prep' | 'battle' | 'result'>('prep');
  readonly fight = signal<Fight | undefined>(undefined);
  readonly selected = signal<number | null>(null);
  readonly hovered = signal<Shown | null>(null);
  readonly toast = signal('');
  readonly copied = signal(false);
  readonly endCode = signal('');
  readonly shareOpen = signal(false);

  protected readonly cols = Array.from({ length: COLS }, (_, i) => i);
  protected readonly rows = Array.from({ length: ROWS }, (_, i) => i);
  protected readonly enemyRows = Array.from({ length: ROWS }, (_, i) => ROWS - 1 - i);
  protected readonly benchSlots = Array.from({ length: BENCH_SIZE }, (_, i) => i);
  protected readonly ROUNDS = ROUNDS;
  protected readonly REROLL_COST = REROLL_COST;
  protected readonly XP_COST = XP_COST;
  protected readonly hearts = Array.from({ length: LIVES }, (_, i) => i);
  protected readonly UNIT = UNIT_BY_ID;

  readonly barRun = computed(() => (this.phase() === 'battle' ? this.fight()?.before : undefined));
  readonly ghost = computed(() => {
    const code = this.run()?.ghostCode;
    return code ? decodeGhost(code) : undefined;
  });
  readonly opponent = computed<Opponent | undefined>(() => {
    const run = this.run();
    if (!run || run.over) return undefined;
    return opponentFor(run, this.ghost(), run.mode === 'league' ? this.store.poolGhosts() : []);
  });
  readonly traits = computed(() => this.traitList(this.run()?.board ?? []));
  readonly enemyTraits = computed(() =>
    this.traitList(this.opponent()?.squad ?? []).filter((t) => t.tier > 0),
  );
  readonly xpNeeded = computed(() => {
    const run = this.run();
    return run ? (XP_TO_NEXT[run.level] ?? 0) : 0;
  });
  readonly shown = computed<Shown | null>(() => {
    const h = this.hovered();
    if (h) return h;
    const id = this.selected();
    const run = this.run();
    if (id === null || !run) return null;
    const o = [...run.board, ...run.bench].find((x) => x?.id === id);
    return o ? { unitId: o.unitId, star: o.star, id: o.id } : null;
  });
  readonly ownedCounts = computed(() => {
    const counts = new Map<string, number>();
    const run = this.run();
    if (!run) return counts;
    for (const o of [...run.board, ...run.bench])
      if (o && o.star === 1) counts.set(o.unitId, (counts.get(o.unitId) ?? 0) + 1);
    return counts;
  });
  readonly mvp = computed(() => {
    const f = this.fight();
    if (!f) return undefined;
    const mine = f.result.initial.filter((u) => u.side === 0 && u.unitId !== 'temp');
    const best = mine.sort(
      (p, q) => (f.result.damage[q.uid] ?? 0) - (f.result.damage[p.uid] ?? 0),
    )[0];
    return best
      ? { unitId: best.unitId, star: best.star, dmg: f.result.damage[best.uid] ?? 0 }
      : undefined;
  });

  constructor() {
    if (!this.run()) void this.router.navigate(['/']);
    else if (this.run()!.over) this.prepareEnd(this.run()!);
  }

  // ── Helpers for the template ───────────────────────────────────────────
  def(id: string): UnitDef {
    return UNIT_BY_ID[id] ?? TEMP;
  }
  trait(id: TraitId) {
    return TRAIT_BY_ID[id];
  }
  boardAt(x: number, y: number) {
    return this.run()?.board.find((b) => b.x === x && b.y === y);
  }
  enemyAt(x: number, y: number) {
    return this.opponent()?.squad.find((b) => b.x === x && b.y === y);
  }
  stat(def: UnitDef, star: number, key: 'hp' | 'atk') {
    return Math.round(def[key] * STAR_STAT[star]);
  }
  ability(def: UnitDef, star: number) {
    return abilityText(def, star);
  }
  sellPrice(id: number): number {
    const run = this.run();
    const o = [...(run?.board ?? []), ...(run?.bench ?? [])].find((x) => x?.id === id);
    return o ? sellValue(o) : 0;
  }
  nextInterest(): number {
    return interest(this.run()?.gold ?? 0);
  }

  private traitList(units: { unitId: string }[]) {
    const counts = traitCounts(units);
    return TRAITS.filter((t) => counts.get(t.id))
      .map((t) => {
        const n = counts.get(t.id) ?? 0;
        const tier = t.thresholds.filter((th) => n >= th).length;
        const next = t.thresholds.find((th) => th > n);
        return { def: t, n, tier, next, effect: tier ? t.effects[tier - 1] : t.effects[0] };
      })
      .sort((p, q) => q.tier - p.tier || q.n - p.n || p.def.name.localeCompare(q.def.name));
  }

  /** Applies a change to a copy of the run, saves it, and keeps it only if the action succeeded. */
  private act(fn: (run: RunState) => boolean, failMsg?: string): boolean {
    const run = this.run();
    if (!run || this.phase() !== 'prep') return false;
    const copy = structuredClone(run);
    if (!fn(copy)) {
      if (failMsg) this.flash(failMsg);
      return false;
    }
    this.run.set(copy);
    this.store.saveRun(copy);
    return true;
  }

  private flash(msg: string): void {
    this.toast.set(msg);
    setTimeout(() => this.toast() === msg && this.toast.set(''), 1800);
  }

  // ── Shop ───────────────────────────────────────────────────────────────
  buySlot(slot: number): void {
    const id = this.run()?.shop[slot];
    if (!id) return;
    const before = this.run()!;
    const ok = this.act(
      (r) => buy(r, slot),
      this.run()!.gold < UNIT_BY_ID[id].cost ? 'Not enough gold' : 'Bench is full',
    );
    if (ok) {
      const after = this.run()!;
      const merged = [...after.board, ...after.bench].some(
        (o) =>
          o?.unitId === id &&
          o.star > 1 &&
          ![...before.board, ...before.bench].some((p) => p?.id === o.id && p.star === o.star),
      );
      if (merged) this.flash(`${UNIT_BY_ID[id].name} promoted! ⭐`);
    }
  }
  doReroll(): void {
    this.act((r) => reroll(r), 'Not enough gold');
  }
  doXp(): void {
    this.act((r) => buyXp(r), 'Not enough gold');
  }
  toggleFreeze(): void {
    this.act((r) => {
      r.frozen = !r.frozen;
      return true;
    });
  }
  sellSelected(): void {
    const id = this.selected();
    if (id === null) return;
    if (this.act((r) => sell(r, id))) {
      this.selected.set(null);
      this.hovered.set(null);
    }
  }

  // ── Board and bench: click to select, click again to place / swap; or drag and drop ──
  clickUnit(id: number, spot: Spot): void {
    const sel = this.selected();
    if (sel === null) this.selected.set(id);
    else if (sel === id) this.selected.set(null);
    else this.place(sel, spot);
  }
  clickEmpty(spot: Spot): void {
    const sel = this.selected();
    if (sel !== null) this.place(sel, spot);
  }
  private place(id: number, spot: Spot): void {
    const msg = spot.where === 'board' ? `Board is full: level up to field more units` : undefined;
    this.act((r) => moveUnit(r, id, spot), msg);
    this.selected.set(null);
  }
  dragStart(ev: DragEvent, id: number): void {
    ev.dataTransfer?.setData('text/plain', String(id));
    this.selected.set(id);
  }
  allowDrop(ev: DragEvent): void {
    ev.preventDefault();
  }
  drop(ev: DragEvent, spot: Spot): void {
    ev.preventDefault();
    const id = Number(ev.dataTransfer?.getData('text/plain'));
    if (id) this.place(id, spot);
  }
  dropSell(ev: DragEvent): void {
    ev.preventDefault();
    const id = Number(ev.dataTransfer?.getData('text/plain'));
    if (id && this.act((r) => sell(r, id))) this.selected.set(null);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(ev: KeyboardEvent): void {
    if (this.phase() !== 'prep' || (ev.target as HTMLElement)?.tagName === 'INPUT') return;
    const k = ev.key.toLowerCase();
    if (k === 'd') this.doReroll();
    else if (k === 'f') this.doXp();
    else if (k === 'e') this.sellSelected();
    else if (k === 'escape') this.selected.set(null);
  }

  // ── Fight ──────────────────────────────────────────────────────────────
  startFight(): void {
    const run = this.run();
    const opponent = this.opponent();
    if (!run || !opponent || this.phase() !== 'prep') return;
    if (!run.board.length) {
      this.flash('Put at least one unit on the board');
      return;
    }
    const a = run.board.map((b) => ({ unitId: b.unitId, star: b.star, x: b.x, y: b.y }));
    const seed = combatSeed(run);
    const result = simulate(a, opponent.squad, seed);
    const outcome = result.winner === 0 ? 'W' : result.winner === 1 ? 'L' : 'D';
    const next = structuredClone(run);
    const income = finishRound(next, outcome, opponent.name, result.gold[0]);
    this.fight.set({
      round: run.round,
      a,
      b: opponent.squad,
      seed,
      opponent,
      result,
      outcome,
      income,
      before: run,
    });
    // The result is saved before the animation plays, so refreshing cannot undo a loss.
    this.run.set(next);
    this.store.saveRun(next);
    if (next.over) this.prepareEnd(next);
    this.selected.set(null);
    this.hovered.set(null);
    this.phase.set('battle');
  }

  battleDone(): void {
    this.phase.set('result');
  }

  continue(): void {
    this.fight.set(undefined);
    this.phase.set('prep');
  }

  private prepareEnd(run: RunState): void {
    if (this.endCode()) return;
    const name = this.store.name() || 'Anonymous';
    const code = encodeGhost(ghostFromHistory(name, run.seed, run.mode, run.history));
    this.endCode.set(code);
    // Your own runs join your ghost pool too, so the League always has opponents.
    if (run.history.length && !this.store.pool().some((p) => p.code === code)) {
      this.store.addToPool(code, true);
      this.store.addRecord({
        mode: run.mode,
        label: run.label,
        wins: run.wins,
        losses: run.losses,
        at: Date.now(),
        code,
      });
    }
  }

  /** The ghost code for the run so far (the final code once the run is over). */
  code(): string {
    const run = this.run();
    if (this.endCode() || !run) return this.endCode();
    return encodeGhost(
      ghostFromHistory(this.store.name() || 'Anonymous', run.seed, run.mode, run.history),
    );
  }

  link(): string {
    return ghostLink(this.code());
  }

  toggleShare(): void {
    this.shareOpen.update((v) => !v);
  }

  shareText(): string {
    const run = this.run();
    if (!run) return '';
    const marks = run.history
      .map((h) => (h.result === 'W' ? '🟩' : h.result === 'L' ? '🟥' : '⬜'))
      .join('');
    const record =
      `${run.wins}W-${run.losses}L` + (run.over ? '' : ` after ${run.history.length} rounds`);
    return `Squad Clash · ${run.label}: ${record}\n${marks}\nBeat my squad: ${this.link()}`;
  }

  async copyShare(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.shareText());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1500);
    } catch {
      this.flash('Copy failed: select the link and copy it by hand');
    }
  }

  abandon(): void {
    if (!confirm('Abandon this run?')) return;
    this.store.saveRun(undefined);
    void this.router.navigate(['/']);
  }

  newRunHome(): void {
    this.store.saveRun(undefined);
    void this.router.navigate(['/']);
  }
}
