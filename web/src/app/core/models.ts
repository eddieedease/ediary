export type Locale = 'nl' | 'en';
export type Translated = Record<Locale, string>;
export type ItemKind = 'scale' | 'polarity' | 'boolean' | 'number';

export interface User {
  id: number;
  username: string;
  email: string | null;
  display_name: string;
  role: 'admin' | 'user';
  locale: Locale;
  is_active: boolean;
  is_verified: boolean;
  created_at: string;
  last_login_at: string | null;
  entry_count?: number;
}

export interface ItemType {
  id: number;
  slug: string;
  label: Translated;
  description: Translated;
  low_label: Translated;
  high_label: Translated;
  kind: ItemKind;
  min: number;
  max: number;
  step: number;
  unit: string;
  icon: string;
  color: string;
  invert: boolean;
  is_system: boolean;
  is_active: boolean;
  sort_order: number;
  usage_count: number;
}

/** typeId → value */
export type ValueMap = Record<string, number>;

export interface EntryImage {
  id: number;
  entry_id: number;
  original_name: string;
  mime: string;
  width: number;
  height: number;
  size_bytes: number;
  caption: string;
  created_at: string | null;
}

export interface Entry {
  id: number | null;
  date: string;
  body: string;
  values: ValueMap;
  images: EntryImage[];
  created_at: string | null;
  updated_at: string | null;
  prev_date: string | null;
  next_date: string | null;
}

export interface EntrySummary {
  id: number;
  date: string;
  excerpt: string;
  word_count: number;
  image_count: number;
  cover_image: EntryImage | null;
  values: ValueMap;
  updated_at: string;
}

export interface TimelineDay {
  date: string;
  values: ValueMap;
  words: number;
  images: number;
  excerpt: string;
}

export interface ItemStats {
  count: number;
  avg: number;
  min: number;
  max: number;
  prev_avg: number | null;
  change: number | null;
  trend: number | null;
  last: number;
}

export interface Timeline {
  from: string;
  to: string;
  bucket: 'day' | 'week' | 'month';
  days: TimelineDay[];
  series: { date: string; entries: number; values: ValueMap }[];
  stats: Record<string, ItemStats>;
  insights: { a: number; b: number; r: number; n: number }[];
  summary: {
    entries_in_range: number;
    words_in_range: number;
    images_in_range: number;
    total_entries: number;
    current_streak: number;
    longest_streak: number;
    first_entry: string | null;
  };
}

export interface ApiError {
  error: string;
  message?: string;
  fields?: Record<string, string>;
}
