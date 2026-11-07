import { HttpClient } from '@angular/common/http';
import { Directive, ElementRef, OnDestroy, effect, inject, input, signal } from '@angular/core';
import { API } from '../core/auth';

/**
 * <img [authSrc]="imageId" size="thumb">
 * Images are private, so they're fetched with the auth header and shown via an object URL
 * (a plain <img src> can't send the token). Blobs are cached for the session.
 */
const cache = new Map<string, Promise<string>>();

@Directive({ selector: 'img[authSrc]', host: { '[class.opacity-0]': '!loaded()', class: 'transition-opacity duration-300' } })
export class AuthImg implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly el = inject<ElementRef<HTMLImageElement>>(ElementRef);
  readonly authSrc = input.required<number>();
  readonly size = input<'thumb' | 'full'>('thumb');
  protected readonly loaded = signal(false);
  private destroyed = false;

  constructor() {
    effect(() => {
      const key = `${this.authSrc()}:${this.size()}`;
      this.loaded.set(false);
      let p = cache.get(key);
      if (!p) {
        p = new Promise<string>((resolve, reject) => {
          this.http
            .get(`${API}/images/${this.authSrc()}`, { params: this.size() === 'thumb' ? { size: 'thumb' } : {}, responseType: 'blob' })
            .subscribe({ next: (b) => resolve(URL.createObjectURL(b)), error: reject });
        });
        p.catch(() => cache.delete(key));
        cache.set(key, p);
      }
      p.then((url) => {
        if (this.destroyed) return;
        const img = this.el.nativeElement;
        img.onload = () => this.loaded.set(true);
        img.src = url;
      }).catch(() => { /* leave empty */ });
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
  }
}

export function forgetImage(id: number): void {
  for (const size of ['thumb', 'full']) {
    const key = `${id}:${size}`;
    cache.get(key)?.then((u) => URL.revokeObjectURL(u));
    cache.delete(key);
  }
}
