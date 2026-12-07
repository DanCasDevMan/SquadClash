/** Who you fight in a round: a coworker's ghost when one is available for that round, otherwise the AI. */
import { aiSquad } from './ai';
import { SquadUnit } from './combat';
import { Ghost } from './codec';
import { RunState } from './game';
import { hashSeed, Rng } from './rng';

export interface Opponent {
  name: string;
  squad: SquadUnit[];
  kind: 'ai' | 'boss' | 'ghost';
}

export function aiOpponent(seed: number, round: number): Opponent {
  const ai = aiSquad(hashSeed(seed, 'ai', round), round);
  return { name: ai.name, squad: ai.units, kind: ai.boss ? 'boss' : 'ai' };
}

/**
 * - campaign / daily: AI squads that grow every round (bosses on 5, 10, 15).
 * - gauntlet: the ghost from the link, round for round.
 * - league: a ghost from your local pool that reached this round, picked by the run seed.
 */
export function opponentFor(
  run: Pick<RunState, 'mode' | 'seed' | 'round'>,
  ghost?: Ghost,
  pool: Ghost[] = [],
): Opponent {
  const i = run.round - 1;
  if (run.mode === 'gauntlet' && ghost?.rounds[i]?.squad.length) {
    return { name: ghost.name, squad: ghost.rounds[i].squad, kind: 'ghost' };
  }
  if (run.mode === 'league') {
    const candidates = pool.filter((g) => g.rounds[i]?.squad.length);
    if (candidates.length) {
      const g = new Rng(hashSeed(run.seed, 'league', run.round)).pick(candidates);
      return { name: g.name, squad: g.rounds[i].squad, kind: 'ghost' };
    }
  }
  return aiOpponent(run.seed, run.round);
}
