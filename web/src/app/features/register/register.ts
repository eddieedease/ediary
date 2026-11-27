import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { API, AuthService, errorCode, fieldErrors } from '../../core/auth';
import { I18n, TranslatePipe } from '../../core/i18n';
import { Icon } from '../../shared/icon';
import { Logo } from '../../shared/logo';

const RESEND_COOLDOWN = 60;

@Component({
  selector: 'app-register',
  imports: [FormsModule, RouterLink, TranslatePipe, Logo, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register.html',
})
export class Register {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  protected readonly i18n = inject(I18n);

  protected readonly displayName = signal('');
  protected readonly username = signal('');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly password2 = signal('');
  protected readonly website = signal(''); // honeypot

  protected readonly state = signal<'checking' | 'form' | 'sent' | 'disabled'>('checking');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly cooldown = signal(0);

  protected readonly mismatch = computed(() => !!this.password2() && this.password() !== this.password2());
  protected readonly canSubmit = computed(
    () => !this.busy() && !!this.username().trim() && !!this.email().trim() && !!this.password() && this.password() === this.password2(),
  );

  private timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    this.http.get<{ registration?: boolean }>(`${API}/health`).subscribe({
      next: (h) => this.state.set(h.registration ? 'form' : 'disabled'),
      error: () => this.state.set('form'),
    });
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }

  protected async submit(): Promise<void> {
    if (!this.canSubmit()) return;
    this.busy.set(true);
    this.error.set('');
    this.errors.set({});
    try {
      await this.auth.register({
        username: this.username().trim(),
        email: this.email().trim(),
        password: this.password(),
        display_name: this.displayName().trim(),
        website: this.website(),
      });
      this.password.set('');
      this.password2.set('');
      this.state.set('sent');
      this.startCooldown();
    } catch (e) {
      const fields = fieldErrors(e);
      this.errors.set(fields);
      if (!Object.keys(fields).length) this.error.set(this.i18n.error(errorCode(e)));
    } finally {
      this.busy.set(false);
    }
  }

  protected async resend(): Promise<void> {
    if (this.cooldown() > 0 || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.resendVerification(this.email().trim());
      this.startCooldown();
    } catch (e) {
      this.error.set(this.i18n.error(errorCode(e)));
    } finally {
      this.busy.set(false);
    }
  }

  private startCooldown(): void {
    clearInterval(this.timer);
    this.cooldown.set(RESEND_COOLDOWN);
    this.timer = setInterval(() => {
      this.cooldown.update((s) => Math.max(0, s - 1));
      if (this.cooldown() === 0) clearInterval(this.timer);
    }, 1000);
  }
}
