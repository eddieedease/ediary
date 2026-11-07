import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { addDays, formatDate, isoDate, parseIso } from '../core/dates';

export interface HeatCell {
  date: string;
  /** 0..1 intensity, null = nothing logged */
  level: number | null;
  title: string;
}

/**
 * GitHub-style calendar: weeks as columns, Monday on top. Each cell is a day, colored
 * by the chosen item's "goodness" (or just presence of an entry).
 */
@Component({
  selector: 'app-heatmap',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex gap-2 overflow-x-auto pb-1">
      <div class="flex shrink-0 flex-col gap-[3px] pt-[17px] text-[10px] leading-[14px] text-stone-400">
        @for (d of weekdayLabels(); track $index) { <span [style.height.px]="cellPx()" class="flex items-center">{{ d }}</span> }
      </div>
      <div class="flex gap-[3px]">
        @for (week of weeks(); track week.key) {
          <div class="flex flex-col gap-[3px]">
            <span class="h-[14px] text-[10px] leading-[14px] whitespace-nowrap text-stone-400">{{ week.month }}</span>
            @for (cell of week.cells; track $index) {
              @if (cell) {
                <button type="button" (click)="pick.emit(cell.date)" [title]="cell.title" [style.width.px]="cellPx()" [style.height.px]="cellPx()"
                  class="rounded-[4px] transition hover:scale-125 hover:ring-2 hover:ring-stone-400/40"
                  [class]="cell.level === null ? 'bg-paper-200 dark:bg-stone-800' : ''"
                  [style.background]="cell.level === null ? null : shade(cell.level)"
                  [class.ring-2]="cell.date === today" [class.ring-ink-500]="cell.date === today"></button>
              } @else {
                <span [style.width.px]="cellPx()" [style.height.px]="cellPx()"></span>
              }
            }
          </div>
        }
      </div>
    </div>
    <div class="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-stone-400">
      <span>{{ lessLabel() }}</span>
      @for (l of [0.1, 0.35, 0.6, 0.85, 1]; track l) { <i class="h-3 w-3 rounded-[3px]" [style.background]="shade(l)"></i> }
      <span>{{ moreLabel() }}</span>
    </div>
  `,
})
export class Heatmap {
  readonly cells = input.required<HeatCell[]>();
  readonly from = input.required<string>();
  readonly to = input.required<string>();
  readonly color = input('#635ef0');
  readonly locale = input('nl-NL');
  readonly lessLabel = input('');
  readonly moreLabel = input('');
  readonly pick = output<string>();

  protected readonly today = isoDate();
  /** Bigger cells when there are few weeks to show. */
  protected readonly cellPx = computed(() => (this.weeks().length <= 6 ? 26 : this.weeks().length <= 14 ? 18 : 14));

  protected readonly weekdayLabels = computed(() => {
    // 2024-01-01 was a Monday
    return [0, 1, 2, 3, 4, 5, 6].map((i) => (i % 2 === 0 ? formatDate(addDays('2024-01-01', i), this.locale(), { weekday: 'short' }) : ''));
  });

  protected readonly weeks = computed(() => {
    const byDate = new Map(this.cells().map((c) => [c.date, c]));
    const start = parseIso(this.from());
    const mondayOffset = (start.getDay() + 6) % 7;
    let cursor = addDays(this.from(), -mondayOffset);
    const weeks: { key: string; month: string; cells: (HeatCell | null)[] }[] = [];
    let lastMonth = '';
    while (cursor <= this.to()) {
      const cells: (HeatCell | null)[] = [];
      let month = '';
      for (let i = 0; i < 7; i++) {
        const d = addDays(cursor, i);
        if (d < this.from() || d > this.to()) {
          cells.push(null);
        } else {
          cells.push(byDate.get(d) ?? { date: d, level: null, title: formatDate(d, this.locale(), { day: 'numeric', month: 'long' }) });
          const m = d.slice(0, 7);
          if (m !== lastMonth && !month) { month = formatDate(d, this.locale(), { month: 'short' }); lastMonth = m; }
        }
      }
      weeks.push({ key: cursor, month, cells });
      cursor = addDays(cursor, 7);
    }
    return weeks;
  });

  protected shade(level: number): string {
    const a = Math.round((0.15 + 0.85 * Math.max(0, Math.min(1, level))) * 255).toString(16).padStart(2, '0');
    return this.color() + a;
  }
}
