import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { API, AuthService, errorCode } from '../../core/auth';
import { I18n, TranslatePipe } from '../../core/i18n';
import { Icon } from '../../shared/icon';
import { Logo } from '../../shared/logo';

@Component({
  selector: 'app-login',
  imports: [FormsModule, TranslatePipe, Logo, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.html',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  protected readonly i18n = inject(I18n);

  protected readonly username = signal('');
  protected readonly password = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal<'checking' | 'ok' | 'not_installed' | 'down'>('checking');
  protected readonly dev = signal(false);

  constructor() {
    this.http.get<{ installed: boolean; env: string }>(`${API}/health`).subscribe({
      next: (h) => {
        this.status.set(h.installed ? 'ok' : 'not_installed');
        this.dev.set(h.env === 'dev');
      },
      error: () => this.status.set('down'),
    });
  }

  protected fill(u: string, p: string): void {
    this.username.set(u);
    this.password.set(p);
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.login(this.username().trim(), this.password());
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.error.set(this.i18n.error(errorCode(e)));
    } finally {
      this.busy.set(false);
    }
  }
}
