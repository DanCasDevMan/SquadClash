import { Injectable, signal } from '@angular/core';
import { decodeGhost, Ghost, RunState } from '../engine';

const KEYS = {
  name: 'sc.name',
  run: 'sc.run',
  pool: 'sc.pool',
  records: 'sc.records',
};

export interface PoolEntry {
  code: string;
  name: string;
  wins: number;
  losses: number;
  rounds: number;
  mine: boolean;
  addedAt: number;
}

export interface RunRecord {
  mode: string;
  label: string;
  wins: number;
  losses: number;
  at: number;
  code: string;
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown): void {
  try {
    if (value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the game still works for this session */
  }
}

/** Everything the browser remembers: your name, the run in progress, the ghost pool and past results. */
@Injectable({ providedIn: 'root' })
export class Store {
  readonly name = signal<string>(load(KEYS.name, ''));
  readonly pool = signal<PoolEntry[]>(load(KEYS.pool, []));
  readonly records = signal<RunRecord[]>(load(KEYS.records, []));

  setName(name: string): void {
    const clean = name.trim().slice(0, 24);
    this.name.set(clean);
    save(KEYS.name, clean);
  }

  loadRun(): RunState | undefined {
    return load<RunState | undefined>(KEYS.run, undefined);
  }

  saveRun(run: RunState | undefined): void {
    save(KEYS.run, run);
  }

  /** Adds a ghost code to the local opponent pool (deduplicated). Returns the decoded ghost, or undefined. */
  addToPool(code: string, mine = false): Ghost | undefined {
    const ghost = decodeGhost(code);
    if (!ghost || !ghost.rounds.length) return undefined;
    const entry: PoolEntry = {
      code,
      name: ghost.name,
      wins: ghost.wins,
      losses: ghost.losses,
      rounds: ghost.rounds.length,
      mine,
      addedAt: Date.now(),
    };
    const next = [entry, ...this.pool().filter((p) => p.code !== code)].slice(0, 60);
    this.pool.set(next);
    save(KEYS.pool, next);
    return ghost;
  }

  removeFromPool(code: string): void {
    const next = this.pool().filter((p) => p.code !== code);
    this.pool.set(next);
    save(KEYS.pool, next);
  }

  poolGhosts(): Ghost[] {
    return this.pool()
      .map((p) => decodeGhost(p.code))
      .filter((g): g is Ghost => !!g);
  }

  addRecord(record: RunRecord): void {
    const next = [record, ...this.records()].slice(0, 30);
    this.records.set(next);
    save(KEYS.records, next);
  }
}

export function ghostLink(code: string): string {
  return `${location.origin}/ghost?g=${code}`;
}
