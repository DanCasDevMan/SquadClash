import { Component, computed, input } from '@angular/core';
import { DEPT_COLORS, TEMP, UNIT_BY_ID } from '../engine';

/** A unit's face: emoji in a ring coloured by department, a border coloured by cost, and star pips. */
@Component({
  selector: 'app-token',
  template: `
    <div
      class="token cost{{ def().cost }}"
      [class.temp]="unitId() === 'temp'"
      [style.--dept]="ring()"
      [style.width.px]="size()"
      [style.height.px]="size()"
      [style.font-size.px]="size() * 0.5"
    >
      <span class="emoji">{{ def().emoji }}</span>
      @if (star() > 1) {
        <span class="stars s{{ star() }}">{{ star() === 3 ? '★★★' : '★★' }}</span>
      }
    </div>
  `,
})
export class Token {
  readonly unitId = input.required<string>();
  readonly star = input(1);
  readonly size = input(48);
  readonly def = computed(() => UNIT_BY_ID[this.unitId()] ?? TEMP);
  readonly ring = computed(() =>
    this.unitId() === 'temp' ? '#7bdcb5' : DEPT_COLORS[this.def().dept],
  );
}
