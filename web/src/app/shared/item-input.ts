import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18n } from '../core/i18n';
import { formatValue } from '../core/item-types';
import { ItemType } from '../core/models';
import { Icon } from './icon';

/**
 * Input control for one item type. Renders differently per kind:
 *  scale    → row of tappable pills (1…10)
 *  polarity → diverging pills (−5 … 0 … +5), colored from low to high
 *  boolean  → yes / no toggle
 *  number   → stepper with unit
 */
@Component({
  selector: 'app-item-input',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="group">
      <div class="mb-2 flex items-center gap-2.5">
        <span class="grid h-8 w-8 place-items-center rounded-lg" [style.background]="type().color + '1f'" [style.color]="type().color">
          <app-icon [name]="type().icon" [size]="17" />
        </span>
        <div class="min-w-0 flex-1">
          <div class="flex items-baseline gap-2">
            <span class="font-semibold text-stone-800 dark:text-stone-100">{{ i18n.pick(type().label) }}</span>
            @if (value() !== undefined) {
              <span class="animate-pop text-sm font-semibold tabular-nums" [style.color]="type().color">{{ display() }}</span>
            }
          </div>
          @if (i18n.pick(type().description); as desc) {
            <p class="truncate text-xs text-stone-500 dark:text-stone-400">{{ desc }}</p>
          }
        </div>
        @if (value() !== undefined && !readonly()) {
          <button type="button" (click)="changed.emit(null)"
            class="rounded-md p-1 text-stone-400 opacity-0 transition group-hover:opacity-100 hover:bg-paper-100 hover:text-stone-600 focus:opacity-100 dark:hover:bg-stone-800"
            [attr.aria-label]="i18n.t('day.clear')" [title]="i18n.t('day.clear')">
            <app-icon name="x" [size]="14" />
          </button>
        }
      </div>

      @switch (type().kind) {
        @case ('boolean') {
          <div class="flex gap-2">
            @for (opt of [1, 0]; track opt) {
              <button type="button" [disabled]="readonly()" (click)="set(opt)"
                class="flex-1 rounded-xl border px-3 py-2 text-sm font-semibold transition"
                [class]="value() === opt ? 'border-transparent text-white shadow-sm' : 'border-paper-200 text-stone-600 hover:border-stone-300 dark:border-stone-700 dark:text-stone-300'"
                [style.background]="value() === opt ? (opt ? type().color : '#78716c') : null">
                {{ opt ? i18n.t('day.yes') : i18n.t('day.no') }}
              </button>
            }
          </div>
        }
        @case ('number') {
          <div class="flex items-center gap-2">
            <button type="button" class="btn-ghost h-10 w-10 !p-0" [disabled]="readonly()" (click)="bump(-1)"><app-icon name="minus" [size]="16" /></button>
            <div class="relative flex-1">
              <input type="number" class="input text-center text-base font-semibold tabular-nums" [step]="type().step"
                [value]="value() ?? ''" [readOnly]="readonly()" (change)="fromInput($event)" placeholder="–" />
              @if (type().unit) {
                <span class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-stone-400">{{ type().unit }}</span>
              }
            </div>
            <button type="button" class="btn-ghost h-10 w-10 !p-0" [disabled]="readonly()" (click)="bump(1)"><app-icon name="plus" [size]="16" /></button>
          </div>
        }
        @default {
          <div class="flex gap-1" role="radiogroup" [attr.aria-label]="i18n.pick(type().label)">
            @for (opt of options(); track opt) {
              <button type="button" role="radio" [attr.aria-checked]="value() === opt" [disabled]="readonly()"
                (click)="set(opt)" [title]="opt"
                class="h-9 min-w-0 flex-1 rounded-lg text-xs font-semibold tabular-nums transition hover:-translate-y-0.5"
                [class]="value() === opt ? 'text-white shadow-md scale-110 z-10' : (inRange(opt) ? 'text-white/90' : 'bg-paper-100 text-stone-500 hover:bg-paper-200 dark:bg-stone-800 dark:text-stone-400 dark:hover:bg-stone-700')"
                [style.background]="pillColor(opt)">
                {{ type().kind === 'polarity' && opt > 0 ? '+' + opt : opt }}
              </button>
            }
          </div>
          @if (i18n.pick(type().low_label) || i18n.pick(type().high_label)) {
            <div class="mt-1.5 flex justify-between text-[11px] font-medium text-stone-400">
              <span>{{ i18n.pick(type().low_label) }}</span>
              <span>{{ i18n.pick(type().high_label) }}</span>
            </div>
          }
        }
      }
    </div>
  `,
})
export class ItemInput {
  protected readonly i18n = inject(I18n);
  readonly type = input.required<ItemType>();
  readonly value = input<number | undefined>(undefined);
  readonly readonly = input(false);
  readonly changed = output<number | null>();

  protected readonly display = computed(() => formatValue(this.type(), this.value(), this.i18n.t('day.yes'), this.i18n.t('day.no')));

  protected readonly options = computed(() => {
    const t = this.type();
    const out: number[] = [];
    const count = Math.round((t.max - t.min) / t.step);
    // Too many options to render as pills? Fall back to ~11 evenly spaced ones.
    const stride = count > 20 ? Math.ceil(count / 10) : 1;
    for (let i = 0; i <= count; i += stride) out.push(+(t.min + i * t.step).toFixed(2));
    return out;
  });

  /** For scales: fill the pills up to the chosen value. For polarity: fill from 0 towards the value. */
  protected inRange(opt: number): boolean {
    const v = this.value();
    if (v === undefined) return false;
    if (this.type().kind === 'polarity') {
      return v >= 0 ? opt >= 0 && opt <= v : opt <= 0 && opt >= v;
    }
    return opt <= v;
  }

  protected pillColor(opt: number): string | null {
    const v = this.value();
    if (v === undefined || !this.inRange(opt)) return null;
    const t = this.type();
    if (t.kind === 'polarity') {
      // Low side cool blue, high side the item color.
      const base = opt < 0 ? '#3b82f6' : opt > 0 ? t.color : '#a8a29e';
      const strength = opt === v ? 1 : 0.35 + 0.45 * (Math.abs(opt) / Math.max(1, Math.abs(v)));
      return mix(base, strength);
    }
    const strength = opt === v ? 1 : 0.3 + 0.5 * ((opt - t.min) / Math.max(1, v - t.min));
    return mix(t.color, strength);
  }

  protected set(v: number): void {
    this.changed.emit(this.value() === v ? null : v);
  }

  protected bump(dir: number): void {
    const t = this.type();
    this.changed.emit(+(((this.value() ?? 0) + dir * t.step)).toFixed(2));
  }

  protected fromInput(e: Event): void {
    const raw = (e.target as HTMLInputElement).value;
    this.changed.emit(raw === '' ? null : Number(raw));
  }
}

/** Hex color with alpha, as #rrggbbaa. */
function mix(hex: string, alpha: number): string {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, '0');
  return hex + a;
}
