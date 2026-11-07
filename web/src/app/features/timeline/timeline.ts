import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { API } from '../../core/auth';
import { addDays, diffDays, formatDate, isoDate } from '../../core/dates';
import { I18n, TranslatePipe } from '../../core/i18n';
import { ItemTypesStore, formatValue, goodness, normalise } from '../../core/item-types';
import { ItemType, Timeline } from '../../core/models';
import { HeatCell, Heatmap } from '../../shared/heatmap';
import { Icon } from '../../shared/icon';
import { ChartSeries, LineChart } from '../../shared/line-chart';
import { scoreColor } from '../day/day';

type Preset = 7 | 30 | 90 | 365;

@Component({
  selector: 'app-timeline',
  imports: [TranslatePipe, Icon, LineChart, Heatmap, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './timeline.html',
})
export class TimelinePage {
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18n);
  protected readonly types = inject(ItemTypesStore);

  protected readonly presets: Preset[] = [7, 30, 90, 365];
  protected readonly preset = signal<Preset>(30);
  protected readonly to = signal(isoDate());
  protected readonly from = computed(() => addDays(this.to(), -(this.preset() - 1)));
  protected readonly isCurrent = computed(() => this.to() >= isoDate());

  /** Which item types are drawn in the main chart (null = not initialised yet → defaults). */
  protected readonly selected = signal<Set<number> | null>(null);
  protected readonly heatBy = signal<number | 'entries'>('entries');

  protected readonly data = httpResource<Timeline>(() => ({
    url: `${API}/timeline`,
    params: { from: this.from(), to: this.to() },
  }));

  constructor() {
    void this.types.ensureLoaded();
    // Default selection: the five scale/polarity defaults, and color the calendar by day score.
    effect(() => {
      const all = this.types.active();
      if (this.selected() === null && all.length) {
        this.selected.set(new Set(all.filter((t) => t.kind === 'scale' || t.kind === 'polarity').slice(0, 5).map((t) => t.id)));
        const ds = all.find((t) => t.slug === 'day_score');
        if (ds) this.heatBy.set(ds.id);
      }
    });
  }

  // ---- derived ----

  /** Keeps showing the previous period while the next one loads (no skeleton flash). */
  private lastTimeline: Timeline | null = null;
  protected readonly timeline = computed(() => {
    if (this.data.hasValue()) this.lastTimeline = this.data.value();
    return this.lastTimeline;
  });

  /** Types that have data in range (active ones always shown, archived only when they have data). */
  protected readonly visibleTypes = computed(() => {
    const t = this.timeline();
    return this.types.all().filter((type) => type.is_active || (t && t.stats[type.id]));
  });

  protected readonly rangeLabel = computed(() => {
    const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
    return `${formatDate(this.from(), this.i18n.intlLocale(), opts)} – ${formatDate(this.to(), this.i18n.intlLocale(), opts)}`;
  });

  protected readonly chartSeries = computed<ChartSeries[]>(() => {
    const t = this.timeline();
    const sel = this.selected();
    if (!t || !sel) return [];
    const yes = this.i18n.t('day.yes');
    const no = this.i18n.t('day.no');
    return this.visibleTypes()
      .filter((type) => sel.has(type.id))
      .map((type) => {
        const raw = t.series.filter((p) => p.values[type.id] !== undefined).map((p) => ({ date: p.date, v: p.values[type.id] }));
        // Free numbers have no fixed range: scale to what's in view.
        const lo = type.kind === 'number' ? Math.min(...raw.map((r) => r.v), 0) : type.min;
        const hi = type.kind === 'number' ? Math.max(...raw.map((r) => r.v), 1) : type.max;
        return {
          id: type.id,
          label: this.i18n.pick(type.label),
          color: type.color,
          points: raw.map((r) => ({
            date: r.date,
            y: (r.v - lo) / (hi - lo || 1),
            display: type.kind === 'boolean' && t.bucket !== 'day' ? `${Math.round(r.v * 100)}%` : formatValue(type, r.v, yes, no),
          })),
        };
      });
  });

  /** Real axis labels when exactly one series is shown; otherwise lines are relative (0–100%). */
  protected readonly yAxis = computed(() => {
    const sel = this.chartSeries();
    if (sel.length !== 1) return [];
    const type = this.types.byId().get(sel[0].id);
    if (!type || type.kind === 'number' || type.kind === 'boolean') return [];
    const mid = (type.min + type.max) / 2;
    return [String(type.min), Number.isInteger(mid) ? String(mid) : mid.toFixed(1), String(type.max)];
  });

  protected readonly cards = computed(() => {
    const t = this.timeline();
    if (!t) return [];
    return this.visibleTypes().map((type) => {
      const s = t.stats[type.id];
      const points = t.series.filter((p) => p.values[type.id] !== undefined).map((p) => ({ date: p.date, v: p.values[type.id] }));
      return { type, stats: s ?? null, spark: this.sparkline(type, points), verdict: s ? this.verdict(type, s.change) : 'flat' };
    });
  });

  protected readonly heatColor = computed(() => {
    const by = this.heatBy();
    return by === 'entries' ? '#635ef0' : this.types.byId().get(by)?.color ?? '#635ef0';
  });

  protected readonly heatCells = computed<HeatCell[]>(() => {
    const t = this.timeline();
    if (!t) return [];
    const by = this.heatBy();
    const type = by === 'entries' ? null : this.types.byId().get(by);
    const yes = this.i18n.t('day.yes');
    const no = this.i18n.t('day.no');
    return t.days.map((d) => {
      const title = formatDate(d.date, this.i18n.intlLocale(), { weekday: 'short', day: 'numeric', month: 'long' });
      if (!type) {
        return { date: d.date, level: Math.min(1, 0.35 + d.words / 250), title: `${title} · ${this.i18n.t('day.words', { n: d.words })}` };
      }
      const v = d.values[type.id];
      if (v === undefined) return { date: d.date, level: null, title };
      return { date: d.date, level: goodness(type, v), title: `${title} · ${this.i18n.pick(type.label)}: ${formatValue(type, v, yes, no)}` };
    });
  });

  protected readonly insights = computed(() => {
    const t = this.timeline();
    if (!t) return [];
    const byId = this.types.byId();
    return t.insights.flatMap((ins) => {
      const a = byId.get(ins.a);
      const b = byId.get(ins.b);
      if (!a || !b) return [];
      const key = ins.r > 0 ? 'timeline.insight_pos' : 'timeline.insight_neg';
      return [{
        a, b, r: ins.r,
        text: this.i18n.t(key, { a: this.i18n.pick(a.label), b: this.i18n.pick(b.label).toLowerCase() }),
        detail: this.i18n.t('timeline.insight_strength', { r: ins.r.toFixed(2), n: ins.n }),
      }];
    });
  });

  /** Vertical timeline of entries, newest first. */
  protected readonly moments = computed(() => {
    const t = this.timeline();
    if (!t) return [];
    const ds = this.types.all().find((x) => x.slug === 'day_score');
    let lastMonth = '';
    return [...t.days].reverse().slice(0, 60).map((d) => {
      const month = d.date.slice(0, 7);
      const header = month !== lastMonth ? formatDate(d.date, this.i18n.intlLocale(), { month: 'long', year: 'numeric' }) : null;
      lastMonth = month;
      const score = ds ? d.values[ds.id] : undefined;
      return {
        ...d,
        header,
        dayNum: formatDate(d.date, this.i18n.intlLocale(), { day: 'numeric' }),
        weekday: formatDate(d.date, this.i18n.intlLocale(), { weekday: 'short' }),
        dot: score !== undefined && ds ? scoreColor(goodness(ds, score)) : '#a8a29e',
        chips: this.visibleTypes().filter((type) => d.values[type.id] !== undefined).slice(0, 5)
          .map((type) => ({ type, text: formatValue(type, d.values[type.id], '✓', '✕') })),
      };
    });
  });

  // ---- actions ----

  protected setPreset(p: Preset): void {
    this.preset.set(p);
  }

  protected shift(dir: -1 | 1): void {
    const next = addDays(this.to(), dir * this.preset());
    this.to.set(next > isoDate() ? isoDate() : next);
  }

  protected toggle(id: number): void {
    this.selected.update((s) => {
      const next = new Set(s ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected openDay(date: string): void {
    // Week/month buckets start on the first day of the bucket; open that day.
    void this.router.navigate(['/day', date]);
  }

  protected onHeatBy(e: Event): void {
    const v = (e.target as HTMLSelectElement).value;
    this.heatBy.set(v === 'entries' ? 'entries' : Number(v));
  }

  // ---- helpers ----

  private verdict(type: ItemType, change: number | null): 'good' | 'bad' | 'flat' {
    if (change === null || Math.abs(change) < (type.max - type.min) * 0.03) return 'flat';
    const better = type.invert ? change < 0 : change > 0;
    return better ? 'good' : 'bad';
  }

  protected trendIcon(trend: number | null): string {
    if (trend === null || Math.abs(trend) < 0.15) return 'trend-flat';
    return trend > 0 ? 'trend-up' : 'trend-down';
  }

  protected trendLabel(trend: number | null): string {
    if (trend === null || Math.abs(trend) < 0.15) return this.i18n.t('timeline.trend_flat');
    return this.i18n.t(trend > 0 ? 'timeline.trend_up' : 'timeline.trend_down');
  }

  protected fmt(type: ItemType, v: number | null | undefined): string {
    if (v === null || v === undefined) return '–';
    if (type.kind === 'boolean') return `${Math.round(v * 100)}%`;
    return formatValue(type, Math.round(v * 10) / 10);
  }

  protected fmtChange(type: ItemType, change: number | null): string {
    if (change === null) return '';
    if (type.kind === 'boolean') return `${change > 0 ? '+' : ''}${Math.round(change * 100)}%`;
    return `${change > 0 ? '+' : ''}${change.toFixed(1)}`;
  }

  private sparkline(type: ItemType, points: { date: string; v: number }[]): string {
    if (points.length < 2) return '';
    const w = 120, h = 32;
    const span = Math.max(1, diffDays(this.to(), this.from()));
    const lo = type.kind === 'number' ? Math.min(...points.map((p) => p.v)) : type.min;
    const hi = type.kind === 'number' ? Math.max(...points.map((p) => p.v)) : type.max;
    return points
      .map((p, i) => {
        const x = (diffDays(p.date, this.from()) / span) * w;
        const y = h - 2 - ((type.kind === 'number' ? (p.v - lo) / (hi - lo || 1) : normalise(type, p.v)) * (h - 4));
        return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }
}
