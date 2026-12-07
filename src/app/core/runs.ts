import { dailySeed, decodeGhost, Mode, newRun, randomSeed, RunState } from '../engine';

/** Creates a new run for a mode. For a gauntlet, the ghost's seed is reused so both players saw the same shops. */
export function startRun(mode: Mode, ghostCode?: string): RunState | undefined {
  if (mode === 'daily') {
    const { seed, label } = dailySeed();
    return newRun('daily', seed, `Daily ${label}`);
  }
  if (mode === 'gauntlet') {
    const ghost = ghostCode ? decodeGhost(ghostCode) : undefined;
    if (!ghost) return undefined;
    const run = newRun('gauntlet', ghost.seed || randomSeed(), `vs ${ghost.name}`);
    run.ghostCode = ghostCode;
    return run;
  }
  if (mode === 'league') return newRun('league', randomSeed(), 'Ghost League');
  return newRun('campaign', randomSeed(), 'Campaign');
}

export const MODE_INFO: Record<Mode, { title: string; blurb: string }> = {
  campaign: {
    title: 'Campaign',
    blurb:
      '15 rounds against AI squads that grow every round. Bosses on rounds 5, 10 and 15. Five lives.',
  },
  daily: {
    title: 'Daily run',
    blurb:
      'Same seed for everybody today: same shops, same opponents. Compare records with your coworkers.',
  },
  league: {
    title: 'Ghost League',
    blurb:
      "Every round you fight a ghost from your pool: a coworker's (or your own) squad from that same round.",
  },
  gauntlet: {
    title: 'Gauntlet',
    blurb:
      "One coworker's whole run: each round you fight their squad from that round, with the same shops they had.",
  },
};
