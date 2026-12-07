import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ghostLink, Store } from '../core/store';

/** Your local opponent pool: coworkers' ghosts you opened or pasted, plus your own finished runs. */
@Component({
  selector: 'app-pool',
  imports: [FormsModule, RouterLink],
  template: `
    <main class="pool-page">
      <h1>👻 Ghost pool</h1>
      <p>
        Ghosts are saved squads from every round of a run. The Ghost League picks each round's
        opponent from here. Paste codes or links from coworkers to grow it; every run you finish is
        added automatically.
      </p>
      <div class="share">
        <input [(ngModel)]="paste" placeholder="Paste one or more challenge links or codes" />
        <button class="btn fight" (click)="add()">Add</button>
      </div>
      @if (msg()) {
        <p class="hint">{{ msg() }}</p>
      }
      <table class="pool">
        <thead>
          <tr>
            <th>Ghost</th>
            <th>Record</th>
            <th>Rounds</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          @for (p of store.pool(); track p.code) {
            <tr>
              <td>
                {{ p.name }}
                @if (p.mine) {
                  <span class="badge ai">you</span>
                }
              </td>
              <td>{{ p.wins }}W – {{ p.losses }}L</td>
              <td>{{ p.rounds }}</td>
              <td class="actions">
                <button class="btn small" (click)="challenge(p.code)">Gauntlet</button>
                <button class="btn small" (click)="copy(p.code)">Copy link</button>
                <button class="btn small ghosty" (click)="store.removeFromPool(p.code)">✕</button>
              </td>
            </tr>
          } @empty {
            <tr>
              <td colspan="4" class="hint">
                No ghosts yet. Finish a run, or open a coworker's challenge link.
              </td>
            </tr>
          }
        </tbody>
      </table>
      <a class="btn" routerLink="/">Home</a>
    </main>
  `,
})
export class Pool {
  protected readonly store = inject(Store);
  private readonly router = inject(Router);
  protected paste = '';
  protected readonly msg = signal('');

  add(): void {
    const codes = [...this.paste.matchAll(/(?:[?&]g=)?([A-Za-z0-9_-]{12,})/g)].map((m) => m[1]);
    let added = 0;
    for (const code of codes) if (this.store.addToPool(code)) added++;
    this.msg.set(
      added ? `Added ${added} ghost${added === 1 ? '' : 's'}.` : 'No valid codes found.',
    );
    this.paste = '';
  }

  challenge(code: string): void {
    void this.router.navigate(['/ghost'], { queryParams: { g: code } });
  }

  async copy(code: string): Promise<void> {
    await navigator.clipboard.writeText(ghostLink(code)).catch(() => undefined);
    this.msg.set('Link copied.');
  }
}
