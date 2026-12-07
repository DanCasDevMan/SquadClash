import { Component, computed, signal } from '@angular/core';
import { abilityText, TRAIT_BY_ID, TRAITS, TraitId, UNITS, UnitDef } from '../engine';
import { Token } from '../ui/token';

@Component({
  selector: 'app-codex',
  imports: [Token],
  template: `
    <main class="codex">
      <h1>Codex</h1>
      <h2>Traits <small class="hint">(click one to filter the units)</small></h2>
      <div class="trait-grid">
        @for (t of traits; track t.id) {
          <button
            class="tcard"
            [class.on]="filter() === t.id"
            [style.--tc]="t.color"
            (click)="toggle(t.id)"
          >
            <b>{{ t.name }}</b> <small>{{ t.kind === 'dept' ? 'department' : 'role' }}</small>
            <p>{{ t.blurb }}</p>
            <ul>
              @for (e of t.effects; track $index) {
                <li>
                  <b>{{ t.thresholds[$index] }}</b> {{ e }}
                </li>
              }
            </ul>
          </button>
        }
      </div>
      <h2>Units ({{ units().length }})</h2>
      <div class="unit-grid">
        @for (u of units(); track u.id) {
          <div class="ucard c{{ u.cost }}">
            <app-token [unitId]="u.id" [size]="44" />
            <div>
              <b>{{ u.name }}</b> <span class="cost-tag c{{ u.cost }}">{{ u.cost }}🪙</span>
              <div class="chips">
                <span class="tchip" [style.--tc]="trait(u.dept).color">{{
                  trait(u.dept).name
                }}</span>
                <span class="tchip" [style.--tc]="trait(u.role).color">{{
                  trait(u.role).name
                }}</span>
              </div>
              <div class="stats small">
                ❤ {{ u.hp }} ⚔ {{ u.atk }} ⏱ {{ u.as }}/s 🎯 {{ u.range }} 🛡 {{ u.armor }} 🔷
                {{ u.mana }}
              </div>
              <p class="ab">
                <b>{{ u.ability.name }}</b> — {{ text(u) }}
              </p>
            </div>
          </div>
        }
      </div>
    </main>
  `,
})
export class Codex {
  protected readonly traits = TRAITS;
  protected readonly filter = signal<TraitId | null>(null);
  protected readonly units = computed(() => {
    const f = this.filter();
    return UNITS.filter((u) => !f || u.dept === f || u.role === f).sort(
      (a, b) => a.cost - b.cost || a.name.localeCompare(b.name),
    );
  });

  trait(id: TraitId) {
    return TRAIT_BY_ID[id];
  }

  text(u: UnitDef): string {
    return abilityText(u, 1);
  }

  toggle(id: TraitId): void {
    this.filter.set(this.filter() === id ? null : id);
  }
}
