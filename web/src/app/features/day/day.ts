import { HttpClient, HttpEventType } from '@angular/common/http';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API, errorCode } from '../../core/auth';
import { addDays, diffDays, formatDate, isValidIso, isoDate } from '../../core/dates';
import { I18n, TranslatePipe } from '../../core/i18n';
import { ItemTypesStore, goodness } from '../../core/item-types';
import { Entry, EntryImage, EntrySummary, ValueMap } from '../../core/models';
import { ToastService } from '../../core/ui';
import { AuthImg, forgetImage } from '../../shared/auth-img';
import { Icon } from '../../shared/icon';
import { ItemInput } from '../../shared/item-input';

type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

@Component({
  selector: 'app-day',
  imports: [RouterLink, TranslatePipe, Icon, ItemInput, AuthImg],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './day.html',
})
export class Day {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly i18n = inject(I18n);
  protected readonly types = inject(ItemTypesStore);

  /** Route param (bound via withComponentInputBinding). */
  readonly date = input<string>();
  protected readonly today = isoDate();
  protected readonly current = computed(() => (isValidIso(this.date()) ? this.date()! : this.today));

  // Editor state
  protected readonly loading = signal(true);
  protected readonly body = signal('');
  protected readonly values = signal<ValueMap>({});
  protected readonly images = signal<EntryImage[]>([]);
  protected readonly prevDate = signal<string | null>(null);
  protected readonly nextDate = signal<string | null>(null);
  protected readonly updatedAt = signal<string | null>(null);
  protected readonly saveState = signal<SaveState>('idle');
  protected readonly focusMode = signal(false);
  protected readonly uploads = signal<{ name: string; progress: number }[]>([]);
  protected readonly dragOver = signal(false);
  protected readonly lightbox = signal<number | null>(null);
  protected readonly week = signal<EntrySummary[]>([]);

  private readonly textarea = viewChild<ElementRef<HTMLTextAreaElement>>('editor');
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('files');
  private readonly datePicker = viewChild<ElementRef<HTMLInputElement>>('picker');

  private loadedDate: string | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private saving: Promise<void> | null = null;
  private saveAgain = false;

  // Derived display values
  protected readonly weekday = computed(() => formatDate(this.current(), this.i18n.intlLocale(), { weekday: 'long' }));
  protected readonly longDate = computed(() => formatDate(this.current(), this.i18n.intlLocale(), { day: 'numeric', month: 'long', year: 'numeric' }));
  protected readonly relative = computed(() => {
    const d = diffDays(this.current(), this.today);
    return d === 0 ? this.i18n.t('day.today') : d === -1 ? this.i18n.t('day.yesterday') : d === 1 ? this.i18n.t('day.tomorrow') : '';
  });
  protected readonly isFuture = computed(() => this.current() > this.today);
  protected readonly wordCount = computed(() => {
    const t = this.body().trim();
    return t ? t.split(/\s+/).length : 0;
  });
  protected readonly loggedCount = computed(() => Object.keys(this.values()).length);
  protected readonly activeImage = computed(() => {
    const i = this.lightbox();
    return i === null ? null : this.images()[i] ?? null;
  });
  protected readonly savedTime = computed(() => {
    const u = this.updatedAt();
    return u ? new Date(u.replace(' ', 'T')).toLocaleTimeString(this.i18n.intlLocale(), { hour: '2-digit', minute: '2-digit' }) : '';
  });

  /** Monday-based week around the current date, with a dot per day that has an entry. */
  protected readonly weekStrip = computed(() => {
    const cur = this.current();
    const monday = addDays(cur, -((new Date(cur + 'T12:00').getDay() + 6) % 7));
    const byDate = new Map(this.week().map((e) => [e.date, e]));
    const dayScore = this.types.all().find((t) => t.slug === 'day_score');
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(monday, i);
      const e = byDate.get(date);
      const v = dayScore && e ? e.values[dayScore.id] : undefined;
      return {
        date,
        dayName: formatDate(date, this.i18n.intlLocale(), { weekday: 'narrow' }),
        dayNum: Number(date.slice(8)),
        has: !!e || (date === cur && (!!this.body().trim() || this.loggedCount() > 0)),
        color: v !== undefined && dayScore ? scoreColor(goodness(dayScore, v)) : null,
      };
    });
  });

  constructor() {
    // Load when the date changes (flush unsaved work for the previous day first).
    effect(() => {
      const date = this.current();
      untracked(() => void this.switchTo(date));
    });
    // Keep the textarea height in sync with its content.
    effect(() => {
      this.body();
      queueMicrotask(() => this.autosize());
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.saveState() === 'dirty') void this.save();
    });
  }

  private async switchTo(date: string): Promise<void> {
    if (this.loadedDate && this.loadedDate !== date && this.saveState() === 'dirty') {
      clearTimeout(this.saveTimer);
      await this.save();
    }
    await this.saving;
    this.loading.set(true);
    this.lightbox.set(null);
    try {
      const [entry] = await Promise.all([
        firstValueFrom(this.http.get<Entry>(`${API}/entries/${date}`)),
        this.loadWeek(date),
        this.types.ensureLoaded(),
      ]);
      if (this.current() !== date) return; // user navigated on meanwhile
      this.apply(entry);
      this.loadedDate = date;
      this.saveState.set('idle');
    } catch (e) {
      this.toast.error(this.i18n.error(errorCode(e)));
    } finally {
      this.loading.set(false);
    }
  }

  private async loadWeek(date: string): Promise<void> {
    const monday = addDays(date, -((new Date(date + 'T12:00').getDay() + 6) % 7));
    const list = await firstValueFrom(
      this.http.get<EntrySummary[]>(`${API}/entries`, { params: { from: monday, to: addDays(monday, 6), limit: 7 } }),
    );
    this.week.set(list);
  }

  private apply(entry: Entry): void {
    this.body.set(entry.body);
    this.values.set({ ...entry.values });
    this.images.set(entry.images);
    this.prevDate.set(entry.prev_date);
    this.nextDate.set(entry.next_date);
    this.updatedAt.set(entry.updated_at);
  }

  // ----- editing -----

  protected onBody(e: Event): void {
    this.body.set((e.target as HTMLTextAreaElement).value);
    this.markDirty();
  }

  protected setValue(typeId: number, value: number | null): void {
    this.values.update((v) => {
      const next = { ...v };
      if (value === null) delete next[typeId];
      else next[typeId] = value;
      return next;
    });
    this.markDirty(250); // item taps save quickly
  }

  private markDirty(delay = 900): void {
    if (this.loading()) return;
    this.saveState.set('dirty');
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.save(), delay);
  }

  /** Serialised saves: at most one request in flight; changes made meanwhile trigger one more save. */
  protected async save(): Promise<void> {
    clearTimeout(this.saveTimer);
    if (this.saving) {
      this.saveAgain = true;
      return this.saving;
    }
    const date = this.loadedDate;
    if (!date) return;
    // Send all known types: explicit nulls clear values that were removed.
    const payloadValues: Record<string, number | null> = {};
    for (const t of this.types.all()) payloadValues[t.id] = null;
    Object.assign(payloadValues, this.values());

    this.saveState.set('saving');
    this.saving = (async () => {
      try {
        const entry = await firstValueFrom(this.http.put<Entry>(`${API}/entries/${date}`, { body: this.body(), values: payloadValues }));
        if (this.loadedDate === date) {
          this.updatedAt.set(entry.updated_at);
          this.prevDate.set(entry.prev_date);
          this.nextDate.set(entry.next_date);
          this.syncWeek(entry);
        }
        this.saveState.set(this.saveAgain ? 'dirty' : 'saved');
      } catch {
        this.saveState.set('error');
        this.saveTimer = setTimeout(() => void this.save(), 4000);
      } finally {
        this.saving = null;
        if (this.saveAgain) {
          this.saveAgain = false;
          void this.save();
        }
      }
    })();
    return this.saving;
  }

  private syncWeek(entry: Entry): void {
    this.week.update((list) => {
      const rest = list.filter((e) => e.date !== entry.date);
      if (entry.id === null) return rest;
      return [...rest, { id: entry.id, date: entry.date, excerpt: '', word_count: 0, image_count: entry.images.length, cover_image: null, values: entry.values, updated_at: entry.updated_at ?? '' }];
    });
  }

  protected async deleteDay(): Promise<void> {
    if (!confirm(this.i18n.t('day.delete_confirm'))) return;
    clearTimeout(this.saveTimer);
    await firstValueFrom(this.http.delete(`${API}/entries/${this.current()}`));
    this.images().forEach((img) => forgetImage(img.id));
    this.apply({ id: null, date: this.current(), body: '', values: {}, images: [], created_at: null, updated_at: null, prev_date: this.prevDate(), next_date: this.nextDate() });
    this.week.update((l) => l.filter((e) => e.date !== this.current()));
    this.saveState.set('idle');
  }

  // ----- navigation -----

  protected go(date: string | null): void {
    if (date) void this.router.navigate(['/day', date]);
  }

  protected shift(days: number): void {
    this.go(addDays(this.current(), days));
  }

  protected openPicker(): void {
    const el = this.datePicker()?.nativeElement;
    if (!el) return;
    try { el.showPicker(); } catch { el.click(); }
  }

  protected onPick(e: Event): void {
    const v = (e.target as HTMLInputElement).value;
    if (isValidIso(v)) this.go(v);
  }

  // ----- images -----

  protected browse(): void {
    this.fileInput()?.nativeElement.click();
  }

  protected onFiles(e: Event): void {
    const input = e.target as HTMLInputElement;
    if (input.files?.length) void this.upload([...input.files]);
    input.value = '';
  }

  protected onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragOver.set(false);
    const files = [...(e.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/'));
    if (files.length) void this.upload(files);
  }

  protected onPaste(e: ClipboardEvent): void {
    const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
    if (files.length) {
      e.preventDefault();
      void this.upload(files);
    }
  }

  private async upload(files: File[]): Promise<void> {
    const date = this.current();
    for (const file of files) {
      const name = file.name || 'image';
      this.uploads.update((u) => [...u, { name, progress: 0 }]);
      const form = new FormData();
      form.append('files[]', file, name);
      try {
        await new Promise<void>((resolve, reject) => {
          this.http.post<EntryImage[]>(`${API}/entries/${date}/images`, form, { reportProgress: true, observe: 'events' }).subscribe({
            next: (ev) => {
              if (ev.type === HttpEventType.UploadProgress && ev.total) {
                const p = Math.round((ev.loaded / ev.total) * 100);
                this.uploads.update((u) => u.map((x) => (x.name === name ? { ...x, progress: p } : x)));
              } else if (ev.type === HttpEventType.Response && ev.body) {
                if (this.current() === date) this.images.update((imgs) => [...imgs, ...ev.body!]);
              }
            },
            error: reject,
            complete: resolve,
          });
        });
        this.saveState.set(this.saveState() === 'dirty' ? 'dirty' : 'saved');
      } catch (e) {
        this.toast.error(`${name}: ${this.i18n.error(errorCode(e))}`);
      } finally {
        this.uploads.update((u) => u.filter((x) => x.name !== name));
      }
    }
    void this.loadWeek(date);
  }

  protected async saveCaption(img: EntryImage, caption: string): Promise<void> {
    if (caption === img.caption) return;
    const updated = await firstValueFrom(this.http.put<EntryImage>(`${API}/images/${img.id}`, { caption }));
    this.images.update((list) => list.map((i) => (i.id === img.id ? updated : i)));
  }

  protected async deleteImage(img: EntryImage): Promise<void> {
    await firstValueFrom(this.http.delete(`${API}/images/${img.id}`));
    forgetImage(img.id);
    this.images.update((list) => list.filter((i) => i.id !== img.id));
    const lb = this.lightbox();
    if (lb !== null) this.lightbox.set(this.images().length ? Math.min(lb, this.images().length - 1) : null);
  }

  protected lightboxStep(dir: number): void {
    const i = this.lightbox();
    const n = this.images().length;
    if (i !== null && n) this.lightbox.set((i + dir + n) % n);
  }

  // ----- keyboard & misc -----

  @HostListener('window:keydown', ['$event'])
  protected onKey(e: KeyboardEvent): void {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void this.save();
      return;
    }
    if (this.lightbox() !== null) {
      if (e.key === 'Escape') this.lightbox.set(null);
      if (e.key === 'ArrowRight') this.lightboxStep(1);
      if (e.key === 'ArrowLeft') this.lightboxStep(-1);
      return;
    }
    if (e.key === 'Escape' && this.focusMode()) this.focusMode.set(false);
    if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); this.shift(-1); }
    if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); this.shift(1); }
  }

  @HostListener('window:beforeunload', ['$event'])
  protected onUnload(e: BeforeUnloadEvent): void {
    if (this.saveState() === 'dirty' || this.saveState() === 'saving') {
      void this.save();
      e.preventDefault();
    }
  }

  private autosize(): void {
    const el = this.textarea()?.nativeElement;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 320)}px`;
  }

  protected formatBytes(n: number): string {
    return n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.round(n / 1000)} kB`;
  }
}

/** red → amber → green for 0..1 */
export function scoreColor(t: number): string {
  const stops = ['#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981'];
  return stops[Math.max(0, Math.min(stops.length - 1, Math.round(t * (stops.length - 1))))];
}
