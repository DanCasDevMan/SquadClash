import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { decodeGhost, traitTiers, TRAIT_BY_ID, TraitId } from '../engine';
import { startRun } from '../core/runs';
import { Store } from '../core/store';
import { Token } from '../ui/token';

/** Landing page for a challenge link: shows the ghost, adds it to the pool, and starts a gauntlet. */
@Component({
  selector: 'app-ghost',
  imports: [RouterLink, Token],
  template: `
    <main class="ghost-page">
      @if (ghost(); as g) {
        <h1>👻 {{ g.name }} challenges you</h1>
        <p class="big">{{ g.wins }}W – {{ g.losses }}L over {{ g.rounds.length }} rounds</p>
        <p>
          Play a gauntlet: in every round you fight {{ g.name }}'s squad from that round, and your
          shops follow the same seed they had. Can you beat their record?
        </p>
        <p class="hint">This ghost is now in your pool, so it also shows up in the Ghost League.</p>
        <button class="btn fight" (click)="accept()">Accept the challenge</button>
        <h2>Their final squad</h2>
        <div class="squad-row">
          @for (u of last(); track $index) {
            <app-token [unitId]="u.unitId" [star]="u.star" [size]="44" />
          }
        </div>
        <div class="chips">
          @for (t of lastTraits(); track t.id) {
            <span class="tchip" [style.--tc]="t.color">{{ t.name }}</span>
          }
        </div>
      } @else {
        <h1>That challenge code doesn't look right</h1>
        <p>Ask your coworker to copy the link again from the end of their run.</p>
        <a class="btn" routerLink="/">Home</a>
      }
    </main>
  `,
})
export class GhostPage {
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  /** The `g` query parameter. */
  readonly g = input<string>('');
  readonly ghost = computed(() => {
    const ghost = this.g() ? decodeGhost(this.g()) : undefined;
    return ghost?.rounds.length ? ghost : undefined;
  });
  readonly last = computed(() => this.ghost()?.rounds.at(-1)?.squad ?? []);
  readonly lastTraits = computed(() =>
    [...traitTiers(this.last())]
      .filter(([, tier]) => tier > 0)
      .map(([id]) => TRAIT_BY_ID[id as TraitId]),
  );

  constructor() {
    effect(() => {
      const code = this.g();
      if (this.ghost()) untracked(() => this.store.addToPool(code));
    });
  }

  accept(): void {
    const cur = this.store.loadRun();
    if (cur && !cur.over && !confirm('This replaces your run in progress. Start the gauntlet?'))
      return;
    const run = startRun('gauntlet', this.g());
    if (!run) return;
    this.store.saveRun(run);
    void this.router.navigate(['/play']);
  }
}
