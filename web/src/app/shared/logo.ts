import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Wordmark: an ink-drop "e" mark + "ediary" set in Fraunces. */
@Component({
  selector: 'app-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex items-center gap-2.5' },
  template: `
    <svg viewBox="0 0 32 32" [attr.width]="compact() ? 26 : 32" [attr.height]="compact() ? 26 : 32" aria-hidden="true">
      <defs>
        <linearGradient [attr.id]="gid" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#7d7ef8" />
          <stop offset="1" stop-color="#4535c8" />
        </linearGradient>
      </defs>
      <path d="M16 2c5 6.5 11 11.6 11 18a11 11 0 0 1-22 0C5 13.6 11 8.5 16 2Z" [attr.fill]="'url(#' + gid + ')'" />
      <path d="M11.5 20.5h9a4.6 4.6 0 1 0-1.4 3.3" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" />
    </svg>
    <span class="font-serif font-semibold tracking-tight text-stone-900 dark:text-white" [class.text-2xl]="!compact()" [class.text-xl]="compact()">
      e<span class="text-ink-600 dark:text-ink-300">diary</span>
    </span>
  `,
})
export class Logo {
  readonly compact = input(false);
  /** Unique per instance: two logos (sidebar + mobile header) must not share a gradient id. */
  protected readonly gid = 'logo-ink-' + Math.random().toString(36).slice(2, 8);
}
