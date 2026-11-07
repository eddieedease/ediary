import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API } from '../../core/auth';
import { formatDate } from '../../core/dates';
import { I18n, TranslatePipe } from '../../core/i18n';
import { ItemTypesStore, formatValue, goodness } from '../../core/item-types';
import { EntrySummary } from '../../core/models';
import { AuthImg } from '../../shared/auth-img';
import { Icon } from '../../shared/icon';
import { scoreColor } from '../day/day';

const PAGE = 30;

@Component({
  selector: 'app-journal',
  imports: [RouterLink, TranslatePipe, Icon, AuthImg],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-3xl px-4 py-6 sm:px-6 lg:py-10">
      <header class="mb-6">
        <h1 class="font-serif text-4xl font-semibold tracking-tight">{{ 'journal.title' | t }}</h1>
      </header>

      <div class="relative mb-6">
        <app-icon name="search" [size]="18" class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-stone-400" />
        <input class="input !rounded-2xl !py-3 !pl-11 text-base" type="search" [placeholder]="'journal.search' | t"
          [value]="query()" (input)="onQuery($event)" />
      </div>

      @for (group of grouped(); track group.month) {
        <h2 class="sticky top-14 z-10 -mx-2 mb-2 bg-paper-50/90 px-2 py-2 text-xs font-semibold tracking-wider text-stone-400 uppercase backdrop-blur lg:top-0 dark:bg-stone-950/90">{{ group.label }}</h2>
        <div class="mb-8 space-y-3">
          @for (e of group.entries; track e.id) {
            <a [routerLink]="['/day', e.date]" class="card group flex animate-fade-up gap-4 p-4 transition hover:-translate-y-0.5 hover:shadow-lg">
              <div class="flex w-12 shrink-0 flex-col items-center border-r border-paper-200 pr-4 dark:border-stone-800">
                <span class="text-[11px] font-medium text-stone-400 uppercase">{{ e.weekday }}</span>
                <span class="font-serif text-2xl leading-tight font-semibold tabular-nums">{{ e.dayNum }}</span>
                <span class="mt-1.5 h-2 w-2 rounded-full" [style.background]="e.dot"></span>
              </div>
              <div class="min-w-0 flex-1">
                <p class="line-clamp-3 font-serif leading-relaxed text-stone-700 dark:text-stone-300" [class.italic]="!e.excerpt" [class.text-stone-400]="!e.excerpt">
                  {{ e.excerpt || '…' }}
                </p>
                <div class="mt-2 flex flex-wrap items-center gap-1.5">
                  @for (c of e.chips; track c.id) {
                    <span class="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums" [style.background]="c.color + '18'" [style.color]="c.color">
                      <app-icon [name]="c.icon" [size]="11" /> {{ c.text }}
                    </span>
                  }
                  @if (e.word_count) { <span class="ml-auto text-[11px] text-stone-400">{{ 'day.words' | t: { n: e.word_count } }}</span> }
                </div>
              </div>
              @if (e.cover_image; as img) {
                <div class="hidden h-20 w-24 shrink-0 overflow-hidden rounded-lg bg-paper-100 sm:block dark:bg-stone-800">
                  <img [authSrc]="img.id" size="thumb" alt="" class="h-full w-full object-cover" />
                </div>
              }
            </a>
          }
        </div>
      } @empty {
        @if (!loading()) {
          <div class="card flex flex-col items-center gap-4 px-6 py-16 text-center">
            <app-icon name="book" [size]="36" class="text-stone-300" />
            <p class="text-stone-500">{{ query() ? ('journal.no_results' | t: { q: query() }) : ('journal.empty' | t) }}</p>
            @if (!query()) { <a routerLink="/day" class="btn-primary">{{ 'journal.write_today' | t }}</a> }
          </div>
        }
      }

      @if (loading()) {
        <div class="space-y-3">@for (i of [1, 2, 3]; track i) { <div class="card h-28 animate-pulse"></div> }</div>
      } @else if (hasMore()) {
        <div class="text-center"><button type="button" class="btn-ghost" (click)="loadMore()">{{ 'journal.load_more' | t }}</button></div>
      }
    </div>
  `,
})
export class Journal {
  private readonly http = inject(HttpClient);
  protected readonly i18n = inject(I18n);
  private readonly types = inject(ItemTypesStore);

  protected readonly query = signal('');
  protected readonly entries = signal<EntrySummary[]>([]);
  protected readonly loading = signal(true);
  protected readonly hasMore = signal(false);
  private debounce: ReturnType<typeof setTimeout> | undefined;
  private requestId = 0;

  constructor() {
    void this.types.ensureLoaded();
    effect(() => {
      const q = this.query();
      untracked(() => {
        clearTimeout(this.debounce);
        this.debounce = setTimeout(() => void this.load(q, 0), q ? 250 : 0);
      });
    });
  }

  protected readonly grouped = computed(() => {
    const loc = this.i18n.intlLocale();
    const ds = this.types.all().find((t) => t.slug === 'day_score');
    const groups: { month: string; label: string; entries: any[] }[] = [];
    for (const e of this.entries()) {
      const month = e.date.slice(0, 7);
      let g = groups[groups.length - 1];
      if (!g || g.month !== month) {
        g = { month, label: formatDate(e.date, loc, { month: 'long', year: 'numeric' }), entries: [] };
        groups.push(g);
      }
      const score = ds ? e.values[ds.id] : undefined;
      g.entries.push({
        ...e,
        weekday: formatDate(e.date, loc, { weekday: 'short' }),
        dayNum: Number(e.date.slice(8)),
        dot: score !== undefined && ds ? scoreColor(goodness(ds, score)) : 'transparent',
        chips: this.types.all().filter((t) => e.values[t.id] !== undefined).slice(0, 6)
          .map((t) => ({ id: t.id, color: t.color, icon: t.icon, text: formatValue(t, e.values[t.id], '✓', '✕') })),
      });
    }
    return groups;
  });

  protected onQuery(e: Event): void {
    this.query.set((e.target as HTMLInputElement).value);
  }

  protected loadMore(): void {
    void this.load(this.query(), this.entries().length);
  }

  private async load(q: string, offset: number): Promise<void> {
    const id = ++this.requestId;
    this.loading.set(true);
    try {
      const params: Record<string, string | number> = { limit: PAGE, offset };
      if (q.trim()) params['q'] = q.trim();
      const list = await firstValueFrom(this.http.get<EntrySummary[]>(`${API}/entries`, { params }));
      if (id !== this.requestId) return;
      this.entries.set(offset ? [...this.entries(), ...list] : list);
      this.hasMore.set(list.length === PAGE);
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }
}
