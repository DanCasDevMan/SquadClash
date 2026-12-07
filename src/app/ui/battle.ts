import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  COLS,
  CombatEvent,
  CombatResult,
  FighterView,
  ROWS,
  simulate,
  SquadUnit,
  TEMP,
  UNIT_BY_ID,
} from '../engine';
import { Token } from './token';

const CELL = 62;

interface UnitView extends FighterView {
  alive: boolean;
  lungeUntil: number;
  lx: number;
  ly: number;
  hitUntil: number;
  stunUntil: number;
  castUntil: number;
  castName: string;
}

interface Floater {
  id: number;
  x: number;
  y: number;
  text: string;
  cls: string;
  born: number;
}

interface Shot {
  id: number;
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  born: number;
  side: number;
}

/**
 * Plays back a fight. The fight itself is computed up front by the pure simulate(); this component only replays
 * its events on a timeline, so what you watch is exactly what was decided.
 */
@Component({
  selector: 'app-battle',
  imports: [Token],
  template: `
    <div class="battle-wrap">
      <div class="battle-head">
        <span class="side-name enemy">{{ nameB() }}</span>
        <div class="speed">
          @for (s of speeds; track s) {
            <button class="chip" [class.on]="speed() === s" (click)="speed.set(s)">{{ s }}×</button>
          }
          <button class="chip" (click)="skip()" [disabled]="finished()">Skip ⏭</button>
        </div>
        <span class="clock">{{ clock() }}</span>
      </div>
      <div
        class="arena"
        [style.width.px]="cols * cell"
        [style.height.px]="rows * cell"
        [style.--spd]="speed()"
      >
        @for (c of cells; track $index) {
          <div
            class="acell"
            [class.enemy-half]="c.y < rowsPerSide"
            [style.left.px]="c.x * cell"
            [style.top.px]="c.y * cell"
          ></div>
        }
        @for (u of units(); track u.uid) {
          <div
            class="fighter"
            [class.ally]="u.side === 0"
            [class.foe]="u.side === 1"
            [class.dead]="!u.alive"
            [class.hit]="tick() < u.hitUntil"
            [class.stunned]="tick() < u.stunUntil"
            [class.casting]="tick() < u.castUntil"
            [style.transform]="
              'translate(' +
              (u.x * cell + (tick() < u.lungeUntil ? u.lx : 0)) +
              'px,' +
              (u.y * cell + (tick() < u.lungeUntil ? u.ly : 0)) +
              'px)'
            "
            [title]="nameOf(u.unitId)"
          >
            <app-token [unitId]="u.unitId" [star]="u.star" [size]="cell - 16" />
            <div class="bars">
              <div class="hpbar">
                <i [style.width.%]="(u.hp / u.maxHp) * 100"></i>
                @if (u.shield > 0) {
                  <b [style.width.%]="Math.min(100, (u.shield / u.maxHp) * 100)"></b>
                }
              </div>
              @if (u.unitId !== 'temp') {
                <div class="mpbar">
                  <i [style.width.%]="Math.min(100, (u.mana / u.maxMana) * 100)"></i>
                </div>
              }
            </div>
            @if (tick() < u.castUntil) {
              <div class="castname">{{ u.castName }}</div>
            }
            @if (tick() < u.stunUntil) {
              <div class="zzz">💫</div>
            }
          </div>
        }
        @for (s of shots(); track s.id) {
          <div
            class="shot"
            [class.foe]="s.side === 1"
            [style.--fx.px]="s.fx"
            [style.--fy.px]="s.fy"
            [style.--tx.px]="s.tx"
            [style.--ty.px]="s.ty"
          ></div>
        }
        @for (f of floaters(); track f.id) {
          <div class="floater {{ f.cls }}" [style.left.px]="f.x" [style.top.px]="f.y">
            {{ f.text }}
          </div>
        }
        @if (banner()) {
          <div class="banner">{{ banner() }}</div>
        }
      </div>
      <div class="battle-foot">
        <span class="side-name ally">{{ nameA() }}</span>
      </div>
    </div>
  `,
})
export class Battle {
  readonly a = input.required<SquadUnit[]>();
  readonly b = input.required<SquadUnit[]>();
  readonly seed = input.required<number>();
  readonly nameA = input('You');
  readonly nameB = input('Opponent');
  readonly done = output<CombatResult>();

  protected readonly Math = Math;
  protected readonly cell = CELL;
  protected readonly cols = COLS;
  protected readonly rows = ROWS * 2;
  protected readonly rowsPerSide = ROWS;
  protected readonly speeds = [1, 2, 4];
  protected readonly cells = Array.from({ length: COLS * ROWS * 2 }, (_, i) => ({
    x: i % COLS,
    y: Math.floor(i / COLS),
  }));

  readonly result = computed<CombatResult>(() => simulate(this.a(), this.b(), this.seed()));
  readonly speed = signal(1);
  readonly tick = signal(0);
  readonly units = signal<UnitView[]>([]);
  readonly floaters = signal<Floater[]>([]);
  readonly shots = signal<Shot[]>([]);
  readonly banner = signal('');
  readonly finished = signal(false);
  readonly clock = computed(() => `${(this.tick() / 10).toFixed(1)}s`);

  private byUid = new Map<number, UnitView>();
  private cursor = 0;
  private time = 0;
  private nextFx = 1;
  private raf = 0;
  private last = 0;
  private bannerUntil = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.reset();
      this.last = performance.now();
      const loop = (now: number) => {
        const dt = Math.min(100, now - this.last);
        this.last = now;
        this.advance((dt / 100) * this.speed());
        if (!this.finished()) this.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
    });
    destroyRef.onDestroy(() => cancelAnimationFrame(this.raf));
  }

  nameOf(id: string): string {
    return (UNIT_BY_ID[id] ?? TEMP).name;
  }

  private reset(): void {
    const r = this.result();
    this.byUid = new Map(r.initial.map((f) => [f.uid, this.toView(f)]));
    this.cursor = 0;
    this.time = 0;
    this.units.set([...this.byUid.values()]);
    this.showBanner('Fight!', 10);
  }

  private toView(f: FighterView): UnitView {
    return {
      ...f,
      alive: true,
      lungeUntil: 0,
      lx: 0,
      ly: 0,
      hitUntil: 0,
      stunUntil: 0,
      castUntil: 0,
      castName: '',
    };
  }

  skip(): void {
    const r = this.result();
    this.floaters.set([]);
    this.shots.set([]);
    while (this.cursor < r.events.length) this.apply(r.events[this.cursor++], false);
    this.time = r.ticks;
    this.tick.set(r.ticks + 100);
    this.finish();
  }

  private advance(dTicks: number): void {
    const r = this.result();
    this.time += dTicks;
    const now = this.time;
    while (this.cursor < r.events.length && r.events[this.cursor].t <= now)
      this.apply(r.events[this.cursor++], true);
    this.tick.set(now);
    this.floaters.update((fs) => fs.filter((f) => now - f.born < 9));
    this.shots.update((ss) => ss.filter((s) => now - s.born < 2.5));
    if (this.bannerUntil && now > this.bannerUntil) {
      this.banner.set('');
      this.bannerUntil = 0;
    }
    this.units.set([...this.byUid.values()]);
    if (this.cursor >= r.events.length && now > r.ticks + 8) this.finish();
  }

  private finish(): void {
    if (this.finished()) return;
    this.finished.set(true);
    this.units.set([...this.byUid.values()]);
    const r = this.result();
    this.banner.set(r.winner === 0 ? 'Victory!' : r.winner === 1 ? 'Defeat' : 'Draw');
    this.bannerUntil = 0;
    setTimeout(() => this.done.emit(r), 900);
  }

  private showBanner(text: string, ticks: number): void {
    this.banner.set(text);
    this.bannerUntil = this.time + ticks;
  }

  private float(u: UnitView, text: string, cls: string): void {
    const jitter = ((this.nextFx * 37) % 21) - 10;
    const f: Floater = {
      id: this.nextFx++,
      x: u.x * CELL + CELL / 2 + jitter,
      y: u.y * CELL + 6,
      text,
      cls,
      born: this.time,
    };
    this.floaters.update((fs) => [...fs.slice(-40), f]);
  }

  private apply(e: CombatEvent, animate: boolean): void {
    const u = 'u' in e ? this.byUid.get(e.u) : undefined;
    switch (e.k) {
      case 'move':
        if (u) {
          u.x = e.x;
          u.y = e.y;
        }
        break;
      case 'atk': {
        const tg = this.byUid.get(e.tg);
        if (!u || !tg || !animate) break;
        const dx = Math.sign(tg.x - u.x);
        const dy = Math.sign(tg.y - u.y);
        if (e.ranged) {
          this.shots.update((ss) => [
            ...ss,
            {
              id: this.nextFx++,
              side: u.side,
              fx: u.x * CELL + CELL / 2,
              fy: u.y * CELL + CELL / 2,
              tx: tg.x * CELL + CELL / 2,
              ty: tg.y * CELL + CELL / 2,
              born: this.time,
            },
          ]);
        } else {
          u.lx = dx * 12;
          u.ly = dy * 12;
          u.lungeUntil = e.t + 1.5;
        }
        break;
      }
      case 'dmg':
        if (!u) break;
        u.hp = e.hp;
        u.shield = e.sh;
        if (animate) {
          u.hitUntil = e.t + 1.5;
          this.float(
            u,
            e.crit ? `${e.n}!` : String(e.n),
            (e.crit ? 'crit ' : '') +
              (e.ab ? 'ability ' : '') +
              (u.side === 0 ? 'on-ally' : 'on-foe'),
          );
        }
        break;
      case 'heal':
        if (!u) break;
        u.hp = e.hp;
        if (animate) this.float(u, `+${e.n}`, 'heal');
        break;
      case 'shield':
        if (!u) break;
        u.shield = e.sh;
        if (animate) this.float(u, `🛡${e.n}`, 'shieldfx');
        break;
      case 'mana':
        if (u) u.mana = e.m;
        break;
      case 'cast':
        if (!u) break;
        u.castName = e.name;
        u.castUntil = e.t + 12;
        break;
      case 'stun':
        if (u) u.stunUntil = e.t + e.d;
        break;
      case 'buff':
        if (u && animate) this.float(u, e.label, 'buff');
        break;
      case 'gold':
        if (u && animate) this.float(u, '+1 🪙', 'goldfx');
        break;
      case 'die':
        if (u) {
          u.alive = false;
          u.hp = 0;
        }
        break;
      case 'spawn':
        this.byUid.set(e.f.uid, this.toView(e.f));
        break;
      case 'overtime':
        if (animate) this.showBanner('Overtime! Damage ramps up', 15);
        break;
    }
  }
}
