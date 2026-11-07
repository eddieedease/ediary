import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { API, AuthService, errorCode, fieldErrors } from '../../core/auth';
import { I18n, TranslatePipe } from '../../core/i18n';
import { Locale } from '../../core/models';
import { Theme, ThemeService, ToastService } from '../../core/ui';
import { Icon } from '../../shared/icon';

@Component({
  selector: 'app-settings',
  imports: [FormsModule, TranslatePipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-2xl px-4 py-6 sm:px-6 lg:py-10">
      <h1 class="mb-6 font-serif text-4xl font-semibold tracking-tight">{{ 'settings.title' | t }}</h1>

      <section class="card mb-6 p-6">
        <h2 class="mb-5 font-serif text-lg font-semibold">{{ 'settings.profile' | t }}</h2>
        <form class="space-y-4" (ngSubmit)="saveProfile()">
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="label" for="dn">{{ 'settings.display_name' | t }}</label>
              <input id="dn" name="dn" class="input" [ngModel]="displayName()" (ngModelChange)="displayName.set($event)" />
            </div>
            <div>
              <label class="label" for="em">{{ 'settings.email' | t }} <span class="font-normal normal-case">({{ 'common.optional' | t }})</span></label>
              <input id="em" name="em" type="email" class="input" [ngModel]="email()" (ngModelChange)="email.set($event)" />
              @if (errors()['email']) { <p class="mt-1 text-xs text-rose-600">{{ i18n.error(errors()['email']) }}</p> }
            </div>
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <span class="label">{{ 'settings.language' | t }}</span>
              <div class="flex gap-2">
                @for (l of locales; track l.id) {
                  <button type="button" (click)="setLocale(l.id)" class="flex-1 rounded-xl border px-3 py-2 text-sm font-medium transition"
                    [class]="i18n.locale() === l.id ? 'border-ink-500 bg-ink-50 text-ink-700 dark:bg-ink-950 dark:text-ink-200' : 'border-paper-200 hover:border-stone-300 dark:border-stone-700'">{{ l.label }}</button>
                }
              </div>
            </div>
            <div>
              <span class="label">{{ 'settings.theme' | t }}</span>
              <div class="flex gap-2">
                @for (th of themes; track th) {
                  <button type="button" (click)="theme.theme.set(th)" class="flex-1 rounded-xl border px-3 py-2 text-sm font-medium transition"
                    [class]="theme.theme() === th ? 'border-ink-500 bg-ink-50 text-ink-700 dark:bg-ink-950 dark:text-ink-200' : 'border-paper-200 hover:border-stone-300 dark:border-stone-700'">{{ 'settings.theme.' + th | t }}</button>
                }
              </div>
            </div>
          </div>
          <button class="btn-primary" [disabled]="busy()">{{ 'settings.save' | t }}</button>
        </form>
      </section>

      <section class="card mb-6 p-6">
        <h2 class="mb-5 font-serif text-lg font-semibold">{{ 'settings.password' | t }}</h2>
        <form class="space-y-4" (ngSubmit)="savePassword()">
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="label" for="cp">{{ 'settings.current_password' | t }}</label>
              <input id="cp" name="cp" type="password" class="input" autocomplete="current-password" [ngModel]="currentPassword()" (ngModelChange)="currentPassword.set($event)" />
              @if (errors()['current_password']) { <p class="mt-1 text-xs text-rose-600">{{ i18n.error(errors()['current_password']) }}</p> }
            </div>
            <div>
              <label class="label" for="np">{{ 'settings.new_password' | t }}</label>
              <input id="np" name="np" type="password" class="input" autocomplete="new-password" [ngModel]="newPassword()" (ngModelChange)="newPassword.set($event)" />
              @if (errors()['new_password']) { <p class="mt-1 text-xs text-rose-600">{{ i18n.error(errors()['new_password']) }}</p> }
            </div>
          </div>
          <button class="btn-primary" [disabled]="busy() || !currentPassword() || !newPassword()">{{ 'settings.save' | t }}</button>
        </form>
      </section>

      <div class="grid gap-6 sm:grid-cols-2">
        <section class="card p-6">
          <h2 class="mb-2 flex items-center gap-2 font-serif text-lg font-semibold"><app-icon name="download" [size]="18" class="text-stone-400" /> {{ 'settings.export' | t }}</h2>
          <p class="mb-4 text-sm text-stone-500 dark:text-stone-400">{{ 'settings.export_text' | t }}</p>
          <button type="button" class="btn-ghost border border-paper-200 dark:border-stone-700" (click)="exportData()">{{ 'settings.export_btn' | t }}</button>
        </section>
        <section class="card p-6">
          <h2 class="mb-2 flex items-center gap-2 font-serif text-lg font-semibold"><app-icon name="lock" [size]="18" class="text-stone-400" /> {{ 'settings.privacy' | t }}</h2>
          <p class="text-sm text-stone-500 dark:text-stone-400">{{ 'settings.privacy_text' | t }}</p>
        </section>
      </div>
    </div>
  `,
})
export class Settings {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly toast = inject(ToastService);
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(ThemeService);

  protected readonly locales: { id: Locale; label: string }[] = [{ id: 'nl', label: 'Nederlands' }, { id: 'en', label: 'English' }];
  protected readonly themes: Theme[] = ['system', 'light', 'dark'];

  protected readonly displayName = signal(this.auth.user()?.display_name ?? '');
  protected readonly email = signal(this.auth.user()?.email ?? '');
  protected readonly currentPassword = signal('');
  protected readonly newPassword = signal('');
  protected readonly busy = signal(false);
  protected readonly errors = signal<Record<string, string>>({});

  protected async setLocale(l: Locale): Promise<void> {
    this.i18n.set(l);
    try { await this.auth.updateProfile({ locale: l }); } catch { /* local is fine */ }
  }

  protected saveProfile(): Promise<void> {
    return this.run({ display_name: this.displayName(), email: this.email() });
  }

  protected async savePassword(): Promise<void> {
    await this.run({ current_password: this.currentPassword(), new_password: this.newPassword() });
    if (!Object.keys(this.errors()).length) {
      this.currentPassword.set('');
      this.newPassword.set('');
    }
  }

  private async run(data: Record<string, string>): Promise<void> {
    this.busy.set(true);
    this.errors.set({});
    try {
      await this.auth.updateProfile(data);
      this.toast.show(this.i18n.t('settings.saved'));
    } catch (e) {
      const f = fieldErrors(e);
      this.errors.set(f);
      if (!Object.keys(f).length) this.toast.error(this.i18n.error(errorCode(e)));
    } finally {
      this.busy.set(false);
    }
  }

  protected async exportData(): Promise<void> {
    const blob = await firstValueFrom(this.http.get(`${API}/export`, { responseType: 'blob' }));
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ediary-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
