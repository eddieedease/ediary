import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from '../core/ui';
import { Icon } from './icon';

@Component({
  selector: 'app-toasts',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6" aria-live="polite">
      @for (t of toasts.toasts(); track t.id) {
        <div class="animate-fade-up pointer-events-auto flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg"
          [class]="t.kind === 'error' ? 'bg-rose-600 text-white' : 'bg-stone-900 text-white dark:bg-white dark:text-stone-900'">
          <app-icon [name]="t.kind === 'error' ? 'x' : 'check'" [size]="16" />
          {{ t.text }}
        </div>
      }
    </div>
  `,
})
export class Toasts {
  protected readonly toasts = inject(ToastService);
}
