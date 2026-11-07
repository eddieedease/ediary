import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth';
import { I18n, TranslatePipe } from '../core/i18n';
import { ItemTypesStore } from '../core/item-types';
import { Icon } from '../shared/icon';
import { Logo } from '../shared/logo';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, TranslatePipe, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="min-h-dvh lg:flex">
      <!-- Sidebar (desktop) -->
      <aside class="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-paper-200 bg-paper-100/60 px-4 py-6 lg:flex dark:border-stone-800 dark:bg-stone-900/40">
        <a routerLink="/" class="mb-8 px-2"><app-logo /></a>

        <nav class="flex flex-1 flex-col gap-1">
          @for (link of links; track link.path) {
            <a [routerLink]="link.path" routerLinkActive="!bg-white !text-ink-700 shadow-sm dark:!bg-stone-800 dark:!text-white"
              class="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-stone-600 transition hover:bg-white/70 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800/60 dark:hover:text-white">
              <app-icon [name]="link.icon" [size]="18" /> {{ link.label | t }}
            </a>
          }

          @if (auth.isAdmin()) {
            <div class="mt-6 mb-1 px-3 text-[11px] font-semibold tracking-wider text-stone-400 uppercase">{{ 'nav.admin' | t }}</div>
            @for (link of adminLinks; track link.path) {
              <a [routerLink]="link.path" routerLinkActive="!bg-white !text-ink-700 shadow-sm dark:!bg-stone-800 dark:!text-white"
                class="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-stone-600 transition hover:bg-white/70 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800/60 dark:hover:text-white">
                <app-icon [name]="link.icon" [size]="18" /> {{ link.label | t }}
              </a>
            }
          }
        </nav>

        <div class="mt-4 flex items-center gap-3 rounded-xl border border-paper-200 bg-white/70 p-2.5 dark:border-stone-800 dark:bg-stone-900">
          <span class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink-100 font-serif text-sm font-semibold text-ink-700 dark:bg-ink-900 dark:text-ink-200">{{ initials() }}</span>
          <div class="min-w-0 flex-1">
            <div class="truncate text-sm font-semibold">{{ auth.user()?.display_name }}</div>
            <button type="button" (click)="toggleLang()" class="text-xs text-stone-500 hover:text-ink-600">
              <span [class.font-bold]="i18n.locale() === 'nl'" [class.text-stone-800]="i18n.locale() === 'nl'">NL</span> ·
              <span [class.font-bold]="i18n.locale() === 'en'" [class.text-stone-800]="i18n.locale() === 'en'">EN</span>
            </button>
          </div>
          <button type="button" class="btn-ghost !p-2" (click)="auth.logout()" [title]="'nav.logout' | t" [attr.aria-label]="'nav.logout' | t">
            <app-icon name="logout" [size]="17" />
          </button>
        </div>
      </aside>

      <!-- Top bar (mobile) -->
      <header class="sticky top-0 z-30 flex items-center justify-between border-b border-paper-200 bg-paper-50/85 px-4 py-3 backdrop-blur lg:hidden dark:border-stone-800 dark:bg-stone-950/85">
        <a routerLink="/"><app-logo [compact]="true" /></a>
        <div class="flex items-center gap-1">
          <button type="button" class="btn-ghost !px-2.5 !py-1.5 text-xs" (click)="toggleLang()">{{ i18n.locale() === 'nl' ? 'EN' : 'NL' }}</button>
          @if (auth.isAdmin()) {
            <a routerLink="/admin/items" class="btn-ghost !p-2" [attr.aria-label]="'nav.admin' | t"><app-icon name="shield" [size]="18" /></a>
          }
          <button type="button" class="btn-ghost !p-2" (click)="auth.logout()" [attr.aria-label]="'nav.logout' | t"><app-icon name="logout" [size]="18" /></button>
        </div>
      </header>

      <main class="min-w-0 flex-1 pb-24 lg:pb-0">
        <router-outlet />
      </main>

      <!-- Bottom nav (mobile) -->
      <nav class="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-paper-200 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden dark:border-stone-800 dark:bg-stone-950/90">
        @for (link of links; track link.path) {
          <a [routerLink]="link.path" routerLinkActive="!text-ink-600 dark:!text-ink-300"
            class="flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium text-stone-500">
            <app-icon [name]="link.icon" [size]="20" /> {{ link.label | t }}
          </a>
        }
      </nav>
    </div>
  `,
})
export class Shell {
  protected readonly auth = inject(AuthService);
  protected readonly i18n = inject(I18n);
  private readonly types = inject(ItemTypesStore);

  protected readonly links = [
    { path: '/day', icon: 'pen', label: 'nav.today' },
    { path: '/timeline', icon: 'chart', label: 'nav.timeline' },
    { path: '/journal', icon: 'book', label: 'nav.journal' },
    { path: '/settings', icon: 'settings', label: 'nav.settings' },
  ];
  protected readonly adminLinks = [
    { path: '/admin/items', icon: 'sparkles', label: 'nav.items' },
    { path: '/admin/users', icon: 'users', label: 'nav.users' },
  ];

  protected readonly initials = computed(() => {
    const name = this.auth.user()?.display_name ?? '';
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
  });

  constructor() {
    void this.types.ensureLoaded();
    void this.auth.refresh().catch(() => undefined);
  }

  protected async toggleLang(): Promise<void> {
    const next = this.i18n.locale() === 'nl' ? 'en' : 'nl';
    this.i18n.set(next);
    try { await this.auth.updateProfile({ locale: next }); } catch { /* local switch is enough */ }
  }
}
