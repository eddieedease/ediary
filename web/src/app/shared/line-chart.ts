import {
  ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, input, output, signal, DestroyRef,
} from '@angular/core';
import { diffDays, formatDate, parseIso } from '../core/dates';

export interface ChartSeries {
  id: number;
  label: string;
  color: string;
  /** `y` is already normalised to 0..1 (1 = top). `display` is the human value for the tooltip. */
  points: { date: string; y: number; display: string }[];
}

/**
 * Dependency-free SVG line chart: smooth monotone curves, soft area fill for a single series,
 * crosshair tooltip, click a point to open that day.
 */
@Component({
  selector: 'app-line-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative block select-none' },
  template: `
    <svg [attr.viewBox]="'0 0 ' + width() + ' ' + height()" class="block w-full overflow-visible" [style.height.px]="height()"
      (pointermove)="onMove($event)" (pointerleave)="hover.set(null)" (click)="onClick()" role="img">
      <defs>
        @for (s of series(); track s.id) {
          <linearGradient [attr.id]="'g' + s.id + uid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" [attr.stop-color]="s.color" stop-opacity="0.22" />
            <stop offset="100%" [attr.stop-color]="s.color" stop-opacity="0" />
          </linearGradient>
        }
      </defs>

      <!-- grid -->
      @for (g of [0, 0.25, 0.5, 0.75, 1]; track g) {
        <line [attr.x1]="pad.l" [attr.x2]="width() - pad.r" [attr.y1]="yPos(g)" [attr.y2]="yPos(g)"
          class="stroke-stone-200 dark:stroke-stone-800" [attr.stroke-dasharray]="g === 0 ? null : '3 4'" />
      }
      @for (l of yLabels(); track l.y) {
        <text [attr.x]="pad.l - 8" [attr.y]="yPos(l.y) + 4" text-anchor="end" class="fill-stone-400 text-[10px] tabular-nums">{{ l.text }}</text>
      }
      @for (tick of xTicks(); track tick.date) {
        <text [attr.x]="xPos(tick.date)" [attr.y]="height() - 6" text-anchor="middle" class="fill-stone-400 text-[10px]">{{ tick.label }}</text>
      }

      <!-- series -->
      @for (s of paths(); track s.id) {
        @if (series().length === 1) {
          <path [attr.d]="s.area" [attr.fill]="'url(#g' + s.id + uid + ')'" />
        }
        <path [attr.d]="s.line" fill="none" [attr.stroke]="s.color" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"
          class="chart-line" />
        @for (p of s.dots; track p.date) {
          <circle [attr.cx]="p.x" [attr.cy]="p.y" [attr.r]="hover()?.date === p.date ? 5 : dotR()" [attr.fill]="s.color"
            class="stroke-white transition-[r] dark:stroke-stone-900" stroke-width="2" />
        }
      }

      @if (hover(); as h) {
        <line [attr.x1]="h.x" [attr.x2]="h.x" [attr.y1]="pad.t" [attr.y2]="height() - pad.b" class="stroke-stone-300 dark:stroke-stone-600" stroke-dasharray="2 3" />
      }
    </svg>

    @if (hover(); as h) {
      @if (h.rows.length) {
        <div class="pointer-events-none absolute top-2 z-10 min-w-40 rounded-xl border border-paper-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur dark:border-stone-700 dark:bg-stone-900/95"
          [style.left.px]="tooltipLeft(h.x)">
          <div class="mb-1 font-semibold text-stone-700 dark:text-stone-200">{{ h.label }}</div>
          @for (r of h.rows; track r.label) {
            <div class="flex items-center justify-between gap-4 py-0.5">
              <span class="flex items-center gap-1.5 text-stone-500 dark:text-stone-400"><i class="h-2 w-2 rounded-full" [style.background]="r.color"></i>{{ r.label }}</span>
              <span class="font-semibold tabular-nums text-stone-800 dark:text-stone-100">{{ r.value }}</span>
            </div>
          }
        </div>
      }
    }
  `,
  styles: `
    .chart-line { stroke-dasharray: 4000; stroke-dashoffset: 4000; animation: draw 1.1s ease-out forwards; }
    @keyframes draw { to { stroke-dashoffset: 0; } }
  `,
})
export class LineChart {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly series = input.required<ChartSeries[]>();
  readonly from = input.required<string>();
  readonly to = input.required<string>();
  readonly locale = input('nl-NL');
  /** Labels for the y-axis at 0, 0.5 and 1 (e.g. ['1', '5.5', '10']). Empty = none. */
  readonly yAxis = input<string[]>([]);
  readonly height = input(260);
  readonly pointClick = output<string>();

  protected readonly uid = Math.random().toString(36).slice(2, 7);
  protected readonly pad = { l: 34, r: 12, t: 12, b: 26 };
  protected readonly width = signal(640);
  protected readonly hover = signal<{ date: string; x: number; label: string; rows: { label: string; value: string; color: string }[] } | null>(null);

  constructor() {
    afterNextRender(() => {
      const ro = new ResizeObserver(([e]) => this.width.set(Math.max(280, Math.round(e.contentRect.width))));
      ro.observe(this.el.nativeElement);
      this.destroy = () => ro.disconnect();
    });
    inject(DestroyRef).onDestroy(() => this.destroy?.());
  }
  private destroy?: () => void;

  private readonly span = computed(() => Math.max(1, diffDays(this.to(), this.from())));
  protected readonly dotR = computed(() => (this.span() > 60 ? 0 : this.span() > 31 ? 2 : 3));

  protected xPos(date: string): number {
    const t = diffDays(date, this.from()) / this.span();
    return this.pad.l + t * (this.width() - this.pad.l - this.pad.r);
  }

  protected yPos(norm: number): number {
    return this.pad.t + (1 - norm) * (this.height() - this.pad.t - this.pad.b);
  }

  protected readonly yLabels = computed(() => {
    const labels = this.yAxis();
    if (labels.length !== 3) return [];
    return [{ y: 0, text: labels[0] }, { y: 0.5, text: labels[1] }, { y: 1, text: labels[2] }];
  });

  protected readonly xTicks = computed(() => {
    const span = this.span();
    const count = Math.min(6, Math.max(2, Math.floor(this.width() / 110)));
    const ticks: { date: string; label: string }[] = [];
    const opts: Intl.DateTimeFormatOptions = span > 200 ? { month: 'short' } : { day: 'numeric', month: 'short' };
    for (let i = 0; i <= count; i++) {
      const d = parseIso(this.from());
      d.setDate(d.getDate() + Math.round((span * i) / count));
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      ticks.push({ date: iso, label: formatDate(iso, this.locale(), opts) });
    }
    return ticks;
  });

  protected readonly paths = computed(() =>
    this.series().map((s) => {
      const pts = [...s.points].sort((a, b) => a.date.localeCompare(b.date)).map((p) => ({ date: p.date, x: this.xPos(p.date), y: this.yPos(p.y) }));
      const line = monotonePath(pts);
      const base = this.yPos(0);
      const area = pts.length ? `${line} L${pts[pts.length - 1].x},${base} L${pts[0].x},${base} Z` : '';
      return { id: s.id, color: s.color, line, area, dots: pts };
    }),
  );

  /** All dates that have at least one point, for snapping the crosshair. */
  private readonly allDates = computed(() => [...new Set(this.series().flatMap((s) => s.points.map((p) => p.date)))].sort());

  protected onMove(e: PointerEvent): void {
    const svg = e.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * this.width();
    let best: string | null = null;
    let bestD = Infinity;
    for (const d of this.allDates()) {
      const dist = Math.abs(this.xPos(d) - x);
      if (dist < bestD) { bestD = dist; best = d; }
    }
    if (!best) { this.hover.set(null); return; }
    const rows = this.series().flatMap((s) => {
      const p = s.points.find((pt) => pt.date === best);
      return p ? [{ label: s.label, value: p.display, color: s.color }] : [];
    });
    const label = formatDate(best, this.locale(), { weekday: 'short', day: 'numeric', month: 'long' });
    this.hover.set({ date: best, x: this.xPos(best), label, rows });
  }

  protected onClick(): void {
    const h = this.hover();
    if (h) this.pointClick.emit(h.date);
  }

  protected tooltipLeft(x: number): number {
    const w = 180;
    return x + w + 16 > this.width() ? x - w - 12 : x + 12;
  }
}

/** Monotone cubic interpolation (no overshoot), like d3.curveMonotoneX. */
function monotonePath(pts: { x: number; y: number }[]): string {
  const n = pts.length;
  if (n === 0) return '';
  if (n === 1) return `M${pts[0].x},${pts[0].y} h0.01`;
  if (n === 2) return `M${pts[0].x},${pts[0].y} L${pts[1].x},${pts[1].y}`;
  const dx: number[] = [], m: number[] = [], t: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x || 1e-6;
    m[i] = (pts[i + 1].y - pts[i].y) / dx[i];
  }
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  }
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${pts[i].x + h},${pts[i].y + h * t[i]} ${pts[i + 1].x - h},${pts[i + 1].y - h * t[i + 1]} ${pts[i + 1].x},${pts[i + 1].y}`;
  }
  return d;
}
