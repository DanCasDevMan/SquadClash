import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { dailySeed, Mode, UNITS } from '../engine';
import { MODE_INFO, startRun } from '../core/runs';
import { Store } from '../core/store';
import { Token } from '../ui/token';

@Component({
  selector: 'app-home',
  imports: [FormsModule, RouterLink, Token],
  template: `
    <main class="home">
      <section class="hero">
        <div class="parade">
          @for (u of parade; track u.id) {
            <app-token [unitId]="u.id" [size]="40" />
          }
        </div>
        <h1>Squad Clash</h1>
        <p class="tag">
          Hire a team, find the synergies, and send them into auto-battles against AI squads and
          your coworkers' ghosts.
        </p>
        <label class="namebox"
          >Your name (shown on your ghost)
          <input
            [ngModel]="name()"
            (ngModelChange)="store.setName($event)"
            maxlength="24"
            placeholder="e.g. Dana from Finance"
          />
        </label>
      </section>

      @if (current(); as run) {
        <section class="resume">
          <span
            >Run in progress: <b>{{ run.label }}</b>, round {{ run.round }} · {{ run.wins }}W–{{
              run.losses
            }}L</span
          >
          <a class="btn fight" routerLink="/play">{{ run.over ? 'See results' : 'Continue' }} →</a>
        </section>
      }

      <section class="modes">
        @for (m of modes; track m) {
          <div class="mode">
            <h2>{{ info[m].title }}</h2>
            <p>{{ info[m].blurb }}</p>
            @if (m === 'daily') {
              <p class="hint">Today's seed: {{ today }}</p>
            }
            @if (m === 'league') {
              <p class="hint">
                {{ poolSize() }} ghost{{ poolSize() === 1 ? '' : 's' }} in your pool. Empty rounds
                fall back to AI.
              </p>
            }
            <button class="btn fight" (click)="start(m)">Play {{ info[m].title }}</button>
          </div>
        }
        <div class="mode">
          <h2>Gauntlet</h2>
          <p>{{ info.gauntlet.blurb }}</p>
          <input [(ngModel)]="code" placeholder="Paste a challenge link or code" />
          <button class="btn fight" (click)="openCode()">Open challenge</button>
        </div>
      </section>

      <section class="howto">
        <h2>How to play</h2>
        <ol>
          <li>
            <b>Hire</b> units from the shop with gold. Units cost 1 to 5 gold; pricier ones show up
            as you level up.
          </li>
          <li>
            <b>Merge</b> three copies of a unit into a ★★ (about 1.8× stronger), and three ★★ into a
            ★★★.
          </li>
          <li>
            <b>Build synergies</b>: every unit has a department and a role. Two or more different
            units with the same trait switch on a team bonus.
          </li>
          <li>
            <b>Position</b>: managers up front, analysts at the back, architects next to the allies
            they buff. Consultants leap to the enemy back line.
          </li>
          <li>
            <b>Fight</b>: battles are automatic and seeded. Watch abilities fire, then collect
            salary, interest (1 per 10 saved, up to 3) and streak bonuses.
          </li>
          <li>
            <b>Survive</b> 15 rounds with 5 lives. Your squad from every round becomes a ghost your
            coworkers can fight.
          </li>
        </ol>
        <p class="hint">Keys: D reroll · F buy XP · E sell selected · Esc deselect.</p>
      </section>
    </main>
  `,
})
export class Home {
  protected readonly store = inject(Store);
  private readonly router = inject(Router);
  protected readonly info = MODE_INFO;
  protected readonly modes: Mode[] = ['campaign', 'daily', 'league'];
  protected readonly today = dailySeed().label;
  protected readonly parade = [
    'code_intern',
    'cold_caller',
    'accountant',
    'hrbp',
    'brand_designer',
    'counsel',
    'cto',
    'ceo',
  ].map((id) => UNITS.find((u) => u.id === id)!);
  protected readonly name = this.store.name;
  protected readonly current = signal(this.store.loadRun());
  protected readonly poolSize = computed(() => this.store.pool().length);
  protected code = '';

  start(mode: Mode): void {
    const cur = this.current();
    if (cur && !cur.over && !confirm('This replaces your run in progress. Start a new one?'))
      return;
    const run = startRun(mode);
    if (!run) return;
    this.store.saveRun(run);
    void this.router.navigate(['/play']);
  }

  openCode(): void {
    const raw = this.code.trim();
    const match = raw.match(/[?&]g=([A-Za-z0-9_-]+)/);
    const code = match ? match[1] : raw;
    if (!code) return;
    void this.router.navigate(['/ghost'], { queryParams: { g: code } });
  }
}
