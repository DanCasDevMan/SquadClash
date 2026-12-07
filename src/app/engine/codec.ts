/**
 * Share codes. A ghost is a player's squad from every round of a run, packed into bytes and written as
 * base64url so it fits in a link: `/ghost?g=CODE`. Opening the link lets a coworker play a run where each round's
 * opponent is your squad from that same round.
 *
 * Layout (version 1):
 *   [1] version  [1] name length  [n] name (UTF-8)  [4] seed  [1] mode  [1] wins  [1] losses  [1] round count
 *   then per round: [1] result (0 W, 1 L, 2 D) [1] unit count, then 2 bytes per unit:
 *     byte A = unit index (6 bits) << 2 | star (2 bits)
 *     byte B = x (3 bits) << 2 | y (2 bits)
 */
import { UNITS } from './data';
import { COLS, ROWS, SquadUnit } from './combat';
import { Mode, RoundRecord } from './game';

export interface Ghost {
  name: string;
  seed: number;
  mode: Mode;
  wins: number;
  losses: number;
  rounds: { result: 'W' | 'L' | 'D'; squad: SquadUnit[] }[];
}

const MODES: Mode[] = ['campaign', 'daily', 'gauntlet', 'league'];
const RESULTS = ['W', 'L', 'D'] as const;
const INDEX = new Map(UNITS.map((u, i) => [u.id, i]));

export function ghostFromHistory(
  name: string,
  seed: number,
  mode: Mode,
  history: RoundRecord[],
): Ghost {
  return {
    name,
    seed,
    mode,
    wins: history.filter((h) => h.result === 'W').length,
    losses: history.filter((h) => h.result === 'L').length,
    rounds: history.map((h) => ({ result: h.result, squad: h.squad })),
  };
}

export function encodeGhost(g: Ghost): string {
  const bytes: number[] = [1];
  const name = new TextEncoder().encode(g.name.slice(0, 24));
  bytes.push(name.length, ...name);
  bytes.push((g.seed >>> 24) & 255, (g.seed >>> 16) & 255, (g.seed >>> 8) & 255, g.seed & 255);
  bytes.push(
    Math.max(0, MODES.indexOf(g.mode)),
    g.wins & 255,
    g.losses & 255,
    g.rounds.length & 255,
  );
  for (const r of g.rounds) {
    const units = r.squad.filter((s) => INDEX.has(s.unitId)).slice(0, 12);
    bytes.push(RESULTS.indexOf(r.result), units.length);
    for (const s of units) {
      bytes.push(((INDEX.get(s.unitId)! & 63) << 2) | (s.star & 3), ((s.x & 7) << 2) | (s.y & 3));
    }
  }
  return toBase64Url(Uint8Array.from(bytes));
}

/** Returns undefined for anything that isn't a valid code (never throws). */
export function decodeGhost(code: string): Ghost | undefined {
  try {
    const b = fromBase64Url(code.trim());
    let i = 0;
    const read = () => {
      if (i >= b.length) throw new Error('short');
      return b[i++];
    };
    if (read() !== 1) return undefined;
    const nameLen = read();
    if (i + nameLen > b.length) return undefined;
    const name = new TextDecoder().decode(b.slice(i, i + nameLen));
    i += nameLen;
    const seed = ((read() << 24) | (read() << 16) | (read() << 8) | read()) >>> 0;
    const mode = MODES[read()] ?? 'campaign';
    const wins = read();
    const losses = read();
    const count = read();
    const rounds: Ghost['rounds'] = [];
    for (let r = 0; r < count; r++) {
      const result = RESULTS[read()] ?? 'L';
      const n = read();
      const squad: SquadUnit[] = [];
      for (let k = 0; k < n; k++) {
        const a = read();
        const c = read();
        const unit = UNITS[a >> 2];
        const star = a & 3;
        const x = c >> 2;
        const y = c & 3;
        if (!unit || star < 1 || x >= COLS || y >= ROWS) return undefined;
        squad.push({ unitId: unit.id, star, x, y });
      }
      rounds.push({ result, squad });
    }
    return { name: name || 'Anonymous', seed, mode, wins, losses, rounds };
  } catch {
    return undefined;
  }
}

/** A single squad (one round), for quick duels: same format with one round. */
export function encodeSquad(name: string, squad: SquadUnit[]): string {
  return encodeGhost({
    name,
    seed: 0,
    mode: 'campaign',
    wins: 0,
    losses: 0,
    rounds: [{ result: 'W', squad }],
  });
}

function toBase64Url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code: string): Uint8Array {
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
  const s = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
