import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API, errorCode, fieldErrors } from '../../core/auth';
import { I18n, TranslatePipe } from '../../core/i18n';
import { ItemTypesStore } from '../../core/item-types';
import { ItemKind, ItemType } from '../../core/models';
import { ToastService } from '../../core/ui';
import { ITEM_ICONS, Icon } from '../../shared/icon';
import { ItemInput } from '../../shared/item-input';

const COLORS = ['#f59e0b', '#10b981', '#6366f1', '#ec4899', '#ef4444', '#0ea5e9', '#8b5cf6', '#14b8a6', '#f97316', '#84cc16', '#64748b', '#a16207'];

function blank(): ItemType {
  return {
    id: 0, slug: '', label: { nl: '', en: '' }, description: { nl: '', en: '' }, low_label: { nl: '', en: '' }, high_label: { nl: '', en: '' },
    kind: 'scale', min: 1, max: 10, step: 1, unit: '', icon: 'star', color: '#6366f1', invert: false,
    is_system: false, is_active: true, sort_order: 0, usage_count: 0,
  };
}

@Component({
  selector: 'app-admin-items',
  imports: [TranslatePipe, Icon, ItemInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-items.html',
})
export class AdminItems {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(ToastService);
  protected readonly i18n = inject(I18n);
  protected readonly store = inject(ItemTypesStore);

  protected readonly icons = ITEM_ICONS;
  protected readonly colors = COLORS;
  protected readonly kinds: ItemKind[] = ['scale', 'polarity', 'boolean', 'number'];

  protected readonly editing = signal<ItemType | null>(null);
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  protected readonly previewValue = signal<number | undefined>(undefined);
  protected readonly dragId = signal<number | null>(null);
  protected readonly order = signal<number[] | null>(null);

  protected readonly active = computed(() => {
    const list = this.store.active();
    const order = this.order();
    if (!order) return list;
    const byId = new Map(list.map((t) => [t.id, t]));
    return order.map((id) => byId.get(id)).filter((t): t is ItemType => !!t);
  });
  protected readonly archived = computed(() => this.store.all().filter((t) => !t.is_active));

  constructor() {
    void this.store.reload();
  }

  protected open(type?: ItemType): void {
    this.errors.set({});
    this.previewValue.set(undefined);
    this.editing.set(type ? structuredClone(type) : blank());
  }

  protected patch(p: Partial<ItemType>): void {
    this.editing.update((e) => (e ? { ...e, ...p } : e));
  }

  protected patchLang(field: 'label' | 'description' | 'low_label' | 'high_label', lang: 'nl' | 'en', value: string): void {
    this.editing.update((e) => (e ? { ...e, [field]: { ...e[field], [lang]: value } } : e));
  }

  protected setKind(kind: ItemKind): void {
    const presets: Record<ItemKind, Partial<ItemType>> = {
      scale: { min: 1, max: 10, step: 1 },
      polarity: { min: -5, max: 5, step: 1 },
      boolean: { min: 0, max: 1, step: 1 },
      number: { min: 0, max: 100, step: 1 },
    };
    this.patch({ kind, ...presets[kind] });
    this.previewValue.set(undefined);
  }

  protected num(e: Event): number {
    return Number((e.target as HTMLInputElement).value);
  }

  protected val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected async save(): Promise<void> {
    const t = this.editing();
    if (!t) return;
    this.busy.set(true);
    this.errors.set({});
    try {
      const body = { ...t };
      if (t.id) await firstValueFrom(this.http.put(`${API}/item-types/${t.id}`, body));
      else await firstValueFrom(this.http.post(`${API}/item-types`, body));
      await this.store.reload();
      this.order.set(null);
      this.editing.set(null);
      this.toast.show(this.i18n.t('items.saved'));
    } catch (e) {
      const f = fieldErrors(e);
      this.errors.set(f);
      if (!Object.keys(f).length) this.toast.error(this.i18n.error(errorCode(e)));
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(t: ItemType): Promise<void> {
    if (!confirm(this.i18n.t('items.delete_confirm'))) return;
    await firstValueFrom(this.http.delete(`${API}/item-types/${t.id}`));
    await this.store.reload();
    this.editing.set(null);
  }

  protected async restore(t: ItemType): Promise<void> {
    await firstValueFrom(this.http.put(`${API}/item-types/${t.id}`, { ...t, is_active: true }));
    await this.store.reload();
  }

  // ---- drag & drop reorder (native HTML5 DnD) ----

  protected onDragStart(id: number, e: DragEvent): void {
    this.dragId.set(id);
    this.order.set(this.active().map((t) => t.id));
    e.dataTransfer?.setData('text/plain', String(id));
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }

  protected onDragOver(overId: number, e: DragEvent): void {
    e.preventDefault();
    const drag = this.dragId();
    if (drag === null || drag === overId) return;
    this.order.update((o) => {
      const list = [...(o ?? [])];
      const from = list.indexOf(drag);
      const to = list.indexOf(overId);
      list.splice(from, 1);
      list.splice(to, 0, drag);
      return list;
    });
  }

  protected async onDragEnd(): Promise<void> {
    this.dragId.set(null);
    const ids = this.order();
    if (!ids) return;
    await firstValueFrom(this.http.put(`${API}/item-types/order`, { ids }));
    await this.store.reload();
    this.order.set(null);
  }

  protected async move(t: ItemType, dir: -1 | 1): Promise<void> {
    const ids = this.active().map((x) => x.id);
    const i = ids.indexOf(t.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    this.order.set(ids);
    await firstValueFrom(this.http.put(`${API}/item-types/order`, { ids }));
    await this.store.reload();
    this.order.set(null);
  }
}
