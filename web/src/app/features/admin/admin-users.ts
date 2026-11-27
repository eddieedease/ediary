import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API, AuthService, errorCode, fieldErrors } from '../../core/auth';
import { formatDate } from '../../core/dates';
import { I18n, TranslatePipe } from '../../core/i18n';
import { Locale, User } from '../../core/models';
import { ToastService } from '../../core/ui';
import { Icon } from '../../shared/icon';

interface Draft {
  id: number;
  username: string;
  display_name: string;
  email: string;
  role: 'admin' | 'user';
  locale: Locale;
  is_active: boolean;
  is_verified: boolean;
  password: string;
}

@Component({
  selector: 'app-admin-users',
  imports: [TranslatePipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-10">
      <header class="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1 class="font-serif text-4xl font-semibold tracking-tight">{{ 'users.title' | t }}</h1>
        <button type="button" class="btn-primary" (click)="open()"><app-icon name="plus" [size]="16" /> {{ 'users.new' | t }}</button>
      </header>

      <p class="mb-4 flex items-center gap-2 rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-800 dark:bg-ink-950/50 dark:text-ink-200">
        <app-icon name="lock" [size]="16" /> {{ 'settings.privacy_text' | t }}
      </p>

      <div class="card divide-y divide-paper-200 dark:divide-stone-800">
        @for (u of users(); track u.id) {
          <div class="flex items-center gap-4 p-4" [class.opacity-50]="!u.is_active">
            <span class="grid h-10 w-10 shrink-0 place-items-center rounded-full font-serif font-semibold"
              [class]="u.role === 'admin' ? 'bg-ink-100 text-ink-700 dark:bg-ink-900 dark:text-ink-200' : 'bg-paper-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300'">
              {{ u.display_name.charAt(0).toUpperCase() }}
            </span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-semibold">{{ u.display_name }}</span>
                <span class="text-sm text-stone-400">&#64;{{ u.username }}</span>
                @if (u.role === 'admin') { <span class="rounded-md bg-ink-100 px-1.5 py-0.5 text-[10px] font-semibold text-ink-700 uppercase dark:bg-ink-900 dark:text-ink-200">{{ 'users.role.admin' | t }}</span> }
                @if (!u.is_verified) { <span class="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 uppercase dark:bg-amber-950 dark:text-amber-300">{{ 'users.unverified' | t }}</span> }
                @if (u.id === auth.user()?.id) { <span class="text-xs text-stone-400">({{ 'users.you' | t }})</span> }
              </div>
              <div class="text-xs text-stone-500">
                {{ 'users.entries' | t: { n: u.entry_count ?? 0 } }} ·
                {{ u.last_login_at ? ('users.last_login' | t: { d: date(u.last_login_at) }) : ('users.never' | t) }}
              </div>
            </div>
            <button type="button" class="btn-ghost !px-3 !py-1.5 text-xs" (click)="open(u)">{{ 'common.edit' | t }}</button>
          </div>
        }
      </div>
    </div>

    @if (draft(); as d) {
      <div class="fixed inset-0 z-50 grid place-items-center bg-stone-950/40 p-4 backdrop-blur-[2px]" (click)="draft.set(null)">
        <form class="card w-full max-w-md animate-fade-up p-6" (click)="$event.stopPropagation()" (submit)="$event.preventDefault(); save()" role="dialog" aria-modal="true">
          <h2 class="mb-5 font-serif text-xl font-semibold">{{ (d.id ? 'users.edit' : 'users.new') | t }}</h2>
          <div class="space-y-4">
            <div>
              <label class="label">{{ 'users.username' | t }}</label>
              <input class="input" [value]="d.username" [disabled]="!!d.id" (input)="patch({ username: val($event) })" autocomplete="off" />
              @if (errors()['username']) { <p class="mt-1 text-xs text-rose-600">{{ i18n.error(errors()['username']) }}</p> }
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="label">{{ 'settings.display_name' | t }}</label><input class="input" [value]="d.display_name" (input)="patch({ display_name: val($event) })" /></div>
              <div><label class="label">{{ 'settings.email' | t }}</label><input class="input" type="email" [value]="d.email" (input)="patch({ email: val($event) })" /></div>
            </div>
            <div>
              <label class="label">{{ 'users.password' | t }}</label>
              <input class="input" type="password" [value]="d.password" (input)="patch({ password: val($event) })" autocomplete="new-password"
                [placeholder]="d.id ? ('users.password_keep' | t) : ''" />
              @if (errors()['password']) { <p class="mt-1 text-xs text-rose-600">{{ i18n.error(errors()['password']) }}</p> }
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="label">{{ 'users.role' | t }}</label>
                <select class="input" [value]="d.role" (change)="patch({ role: $any(val($event)) })">
                  <option value="user">{{ 'users.role.user' | t }}</option>
                  <option value="admin">{{ 'users.role.admin' | t }}</option>
                </select>
                @if (errors()['role']) { <p class="mt-1 text-xs text-rose-600">{{ i18n.error(errors()['role']) }}</p> }
              </div>
              <div>
                <label class="label">{{ 'settings.language' | t }}</label>
                <select class="input" [value]="d.locale" (change)="patch({ locale: $any(val($event)) })">
                  <option value="nl">Nederlands</option>
                  <option value="en">English</option>
                </select>
              </div>
            </div>
            @if (d.id) {
              <label class="flex items-center gap-3 text-sm">
                <input type="checkbox" class="h-4 w-4 accent-ink-600" [checked]="d.is_active" (change)="patch({ is_active: $any($event.target).checked })" />
                {{ 'users.active' | t }}
              </label>
              @if (errors()['is_active']) { <p class="text-xs text-rose-600">{{ i18n.error(errors()['is_active']) }}</p> }
              <label class="flex items-center gap-3 text-sm">
                <input type="checkbox" class="h-4 w-4 accent-ink-600" [checked]="d.is_verified" (change)="patch({ is_verified: $any($event.target).checked })" />
                {{ 'users.verified' | t }}
              </label>
            }
          </div>
          <div class="mt-6 flex items-center justify-between">
            @if (d.id && d.id !== auth.user()?.id) {
              <button type="button" class="btn-danger" (click)="remove(d)"><app-icon name="trash" [size]="15" /> {{ 'common.delete' | t }}</button>
            } @else { <span></span> }
            <div class="flex gap-2">
              <button type="button" class="btn-ghost" (click)="draft.set(null)">{{ 'common.cancel' | t }}</button>
              <button class="btn-primary" [disabled]="busy()">{{ 'common.save' | t }}</button>
            </div>
          </div>
        </form>
      </div>
    }
  `,
})
export class AdminUsers {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(ToastService);
  protected readonly auth = inject(AuthService);
  protected readonly i18n = inject(I18n);

  protected readonly users = signal<User[]>([]);
  protected readonly draft = signal<Draft | null>(null);
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    this.users.set(await firstValueFrom(this.http.get<User[]>(`${API}/users`)));
  }

  protected date(iso: string): string {
    return formatDate(iso.slice(0, 10), this.i18n.intlLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
  }

  protected val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected open(u?: User): void {
    this.errors.set({});
    this.draft.set(u
      ? { id: u.id, username: u.username, display_name: u.display_name, email: u.email ?? '', role: u.role, locale: u.locale, is_active: u.is_active, is_verified: u.is_verified, password: '' }
      : { id: 0, username: '', display_name: '', email: '', role: 'user', locale: 'nl', is_active: true, is_verified: true, password: '' });
  }

  protected patch(p: Partial<Draft>): void {
    this.draft.update((d) => (d ? { ...d, ...p } : d));
  }

  protected async save(): Promise<void> {
    const d = this.draft();
    if (!d) return;
    this.busy.set(true);
    this.errors.set({});
    try {
      const { id, ...body } = d;
      if (id) await firstValueFrom(this.http.put(`${API}/users/${id}`, body));
      else await firstValueFrom(this.http.post(`${API}/users`, body));
      await this.load();
      this.draft.set(null);
      this.toast.show(this.i18n.t('users.saved'));
    } catch (e) {
      const f = fieldErrors(e);
      this.errors.set(f);
      if (!Object.keys(f).length) this.toast.error(this.i18n.error(errorCode(e)));
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(d: Draft): Promise<void> {
    if (!confirm(this.i18n.t('users.delete_confirm', { name: d.display_name || d.username }))) return;
    await firstValueFrom(this.http.delete(`${API}/users/${d.id}`));
    await this.load();
    this.draft.set(null);
  }
}
