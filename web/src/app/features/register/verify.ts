import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService, errorCode } from '../../core/auth';
import { I18n, TranslatePipe } from '../../core/i18n';
import { ToastService } from '../../core/ui';
import { Icon } from '../../shared/icon';
import { Logo } from '../../shared/logo';

/**
 * Landing page of the link in the confirmation email. The token is only sent with a POST
 * from here, so link scanners in mail clients that merely open the URL don't use it up.
 */
@Component({
  selector: 'app-verify',
  imports: [FormsModule, RouterLink, TranslatePipe, Logo, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-10">
      <div class="pointer-events-none absolute -top-32 -left-24 h-96 w-96 rounded-full bg-ink-300/30 blur-3xl dark:bg-ink-700/20"></div>
      <div class="pointer-events-none absolute -right-24 -bottom-40 h-[28rem] w-[28rem] rounded-full bg-amber-200/40 blur-3xl dark:bg-amber-900/10"></div>

      <div class="animate-fade-up relative w-full max-w-sm">
        <div class="mb-8 flex flex-col items-center text-center"><app-logo /></div>
        <div class="card p-7">
          @if (state() === 'busy') {
            <div class="flex flex-col items-center gap-4 py-6 text-center text-sm text-stone-500 dark:text-stone-400">
              <span class="h-6 w-6 animate-spin rounded-full border-2 border-ink-200 border-t-ink-600"></span>
              {{ 'verify.busy' | t }}
            </div>
          } @else {
            <h1 class="font-serif text-2xl font-semibold">{{ 'verify.invalid_title' | t }}</h1>
            <p class="mt-2 mb-5 text-sm text-stone-600 dark:text-stone-300">{{ 'verify.invalid_text' | t }}</p>
            @if (sent()) {
              <p class="flex items-start gap-2 rounded-xl bg-ink-50 px-3 py-2.5 text-sm text-ink-800 dark:bg-ink-950/50 dark:text-ink-200" role="status">
                <app-icon name="mail" [size]="16" class="mt-0.5 shrink-0" /> {{ 'login.resent' | t }}
              </p>
            } @else {
              <form (ngSubmit)="resend()" class="space-y-3">
                <label class="label" for="login">{{ 'register.email' | t }} / {{ 'login.username' | t }}</label>
                <input id="login" name="login" class="input !py-2.5" autocomplete="email" autocapitalize="none" required
                  [ngModel]="login()" (ngModelChange)="login.set($event)" />
                @if (error()) { <p class="text-sm font-medium text-rose-600 dark:text-rose-400" role="alert">{{ error() }}</p> }
                <button class="btn-primary w-full !py-2.5" [disabled]="busy() || !login().trim()">{{ 'login.resend' | t }}</button>
              </form>
            }
            <p class="mt-6 border-t border-dashed border-paper-200 pt-4 text-center text-sm text-stone-500 dark:border-stone-800 dark:text-stone-400">
              {{ 'verify.login_hint' | t }}
              <a routerLink="/login" class="font-medium text-ink-600 hover:underline dark:text-ink-300">{{ 'register.login' | t }}</a>
            </p>
          }
        </div>
      </div>
    </div>
  `,
})
export class Verify {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18n);

  protected readonly state = signal<'busy' | 'invalid'>('busy');
  protected readonly login = signal('');
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal('');

  constructor() {
    const token = inject(ActivatedRoute).snapshot.queryParamMap.get('token') ?? '';
    void this.confirm(token);
  }

  private async confirm(token: string): Promise<void> {
    if (!/^[a-f0-9]{64}$/.test(token)) {
      this.state.set('invalid');
      return;
    }
    try {
      await this.auth.verify(token);
      this.toast.show(this.i18n.t('verify.welcome'));
      await this.router.navigateByUrl('/', { replaceUrl: true });
    } catch (e) {
      const code = errorCode(e);
      if (code !== 'auth.link_invalid') this.error.set(this.i18n.error(code));
      this.state.set('invalid');
    }
  }

  protected async resend(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.resendVerification(this.login().trim());
      this.sent.set(true);
    } catch (e) {
      this.error.set(this.i18n.error(errorCode(e)));
    } finally {
      this.busy.set(false);
    }
  }
}
