import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API } from './auth';
import { ItemType } from './models';

/** Shared cache of item types. Loaded once after login, refreshed after admin edits. */
@Injectable({ providedIn: 'root' })
export class ItemTypesStore {
  private readonly http = inject(HttpClient);

  /** All types including archived ones (needed to label historical data). */
  readonly all = signal<ItemType[]>([]);
  readonly active = computed(() => this.all().filter((t) => t.is_active));
  readonly byId = computed(() => new Map(this.all().map((t) => [t.id, t])));
  readonly loaded = signal(false);

  private loading: Promise<void> | null = null;

  ensureLoaded(): Promise<void> {
    if (this.loaded()) return Promise.resolve();
    return (this.loading ??= this.reload());
  }

  async reload(): Promise<void> {
    try {
      // Regular users get only active types; to label archived history we ask for all when possible.
      const types = await firstValueFrom(this.http.get<ItemType[]>(`${API}/item-types`, { params: { all: '1' } }));
      this.all.set(types);
      this.loaded.set(true);
    } finally {
      this.loading = null;
    }
  }
}

/** Normalises a value to 0..1 within the type's range (used for chart lines and color intensity). */
export function normalise(type: ItemType, value: number): number {
  if (type.kind === 'number') return value;
  const t = (value - type.min) / (type.max - type.min || 1);
  return Math.max(0, Math.min(1, t));
}

/** 0..1 where 1 is always "good" (accounts for inverted items like stress). */
export function goodness(type: ItemType, value: number): number {
  const n = normalise(type, value);
  return type.invert ? 1 - n : n;
}

export function formatValue(type: ItemType, value: number | undefined | null, yes = '✓', no = '✕'): string {
  if (value === undefined || value === null) return '–';
  if (type.kind === 'boolean') return value >= 1 ? yes : no;
  const v = Number.isInteger(value) ? String(value) : value.toFixed(1);
  const signed = type.kind === 'polarity' && value > 0 ? `+${v}` : v;
  return type.unit ? `${signed} ${type.unit}` : signed;
}
