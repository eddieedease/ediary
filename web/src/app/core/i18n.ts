import { Injectable, Pipe, PipeTransform, computed, effect, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Locale, Translated } from './models';

/**
 * Runtime i18n (switch language without reloading). Dutch is the default.
 * Keys are flat dot-paths; `{name}` placeholders are interpolated.
 */
const nl = {
  'app.tagline': 'Jouw dagboek, jouw patronen.',
  'nav.today': 'Vandaag',
  'nav.timeline': 'Tijdlijn',
  'nav.journal': 'Dagboek',
  'nav.settings': 'Instellingen',
  'nav.admin': 'Beheer',
  'nav.items': 'Items',
  'nav.users': 'Gebruikers',
  'nav.logout': 'Uitloggen',

  'login.title': 'Welkom terug',
  'login.subtitle': 'Log in om verder te schrijven.',
  'login.username': 'Gebruikersnaam',
  'login.password': 'Wachtwoord',
  'login.submit': 'Inloggen',
  'login.dev_hint': 'Ontwikkelmodus: probeer {user} of {admin}.',
  'login.not_installed': 'ediary is nog niet geïnstalleerd.',
  'login.run_installer': 'Start de installatie',
  'login.api_down': 'De server is niet bereikbaar. Draait de backend (docker compose up)?',

  'day.today': 'Vandaag',
  'day.yesterday': 'Gisteren',
  'day.tomorrow': 'Morgen',
  'day.placeholder': 'Hoe was je dag? Wat hield je bezig, wat voelde je?',
  'day.items': 'Vandaag gelogd',
  'day.images': 'Afbeeldingen',
  'day.drop': 'Sleep afbeeldingen hierheen, plak ze, of {browse}',
  'day.browse': 'kies bestanden',
  'day.uploading': 'Uploaden…',
  'day.saving': 'Opslaan…',
  'day.saved': 'Opgeslagen',
  'day.unsaved': 'Niet opgeslagen',
  'day.save_failed': 'Opslaan mislukt, nieuwe poging…',
  'day.words': '{n} woorden',
  'day.word': '1 woord',
  'day.prev_entry': 'Vorige notitie',
  'day.next_entry': 'Volgende notitie',
  'day.pick_date': 'Kies datum',
  'day.delete': 'Dag wissen',
  'day.delete_confirm': 'Alles van deze dag verwijderen, inclusief afbeeldingen?',
  'day.future': 'Deze dag moet nog komen. Je kunt alvast iets noteren.',
  'day.clear': 'Wissen',
  'day.yes': 'Ja',
  'day.no': 'Nee',
  'day.caption': 'Bijschrift…',
  'day.focus': 'Focusmodus',

  'timeline.title': 'Tijdlijn',
  'timeline.subtitle': 'Zie hoe je je voelt, door de tijd heen.',
  'timeline.range.7': '7 dagen',
  'timeline.range.30': '30 dagen',
  'timeline.range.90': '3 maanden',
  'timeline.range.365': 'Jaar',
  'timeline.entries': 'Notities',
  'timeline.streak': 'Reeks',
  'timeline.streak_days': '{n} dagen',
  'timeline.longest': 'Langste reeks: {n}',
  'timeline.words': 'Woorden',
  'timeline.images': 'Foto’s',
  'timeline.avg': 'gem.',
  'timeline.vs_prev': 'vs. vorige periode',
  'timeline.trend_up': 'stijgend',
  'timeline.trend_down': 'dalend',
  'timeline.trend_flat': 'stabiel',
  'timeline.per_week': 'per week',
  'timeline.insights': 'Inzichten',
  'timeline.insight_pos': '{a} en {b} bewegen samen: als het één hoger is, is het ander dat meestal ook.',
  'timeline.insight_neg': 'Als {a} hoger is, is {b} meestal lager.',
  'timeline.insight_strength': 'samenhang {r} over {n} dagen',
  'timeline.no_insights': 'Na een week of wat loggen verschijnen hier verbanden tussen je items.',
  'timeline.calendar': 'Kalender',
  'timeline.color_by': 'Kleur op',
  'timeline.empty': 'Nog niets gelogd in deze periode.',
  'timeline.no_data': 'geen data',
  'timeline.chart': 'Verloop',
  'timeline.bucket.day': 'per dag',
  'timeline.bucket.week': 'per week',
  'timeline.bucket.month': 'per maand',
  'timeline.less': 'minder',
  'timeline.more': 'meer',

  'journal.title': 'Dagboek',
  'journal.search': 'Zoek in je notities…',
  'journal.empty': 'Nog geen notities. Begin vandaag!',
  'journal.no_results': 'Niets gevonden voor “{q}”.',
  'journal.load_more': 'Meer laden',
  'journal.write_today': 'Schrijf over vandaag',

  'settings.title': 'Instellingen',
  'settings.profile': 'Profiel',
  'settings.display_name': 'Weergavenaam',
  'settings.email': 'E-mail',
  'settings.language': 'Taal',
  'settings.theme': 'Thema',
  'settings.theme.system': 'Systeem',
  'settings.theme.light': 'Licht',
  'settings.theme.dark': 'Donker',
  'settings.password': 'Wachtwoord wijzigen',
  'settings.current_password': 'Huidig wachtwoord',
  'settings.new_password': 'Nieuw wachtwoord',
  'settings.save': 'Opslaan',
  'settings.saved': 'Instellingen opgeslagen',
  'settings.export': 'Exporteren',
  'settings.export_text': 'Download al je notities en waarden als JSON-bestand. Jouw data is van jou.',
  'settings.export_btn': 'Download export',
  'settings.privacy': 'Privacy',
  'settings.privacy_text': 'Je notities en afbeeldingen zijn alleen voor jou zichtbaar, ook beheerders kunnen ze niet lezen.',

  'items.title': 'Items',
  'items.subtitle': 'Wat kan er per dag gelogd worden? Deze items gelden voor alle gebruikers.',
  'items.new': 'Nieuw item',
  'items.edit': 'Item bewerken',
  'items.label_nl': 'Naam (NL)',
  'items.label_en': 'Naam (EN)',
  'items.description_nl': 'Vraag / omschrijving (NL)',
  'items.description_en': 'Vraag / omschrijving (EN)',
  'items.kind': 'Type',
  'items.kind.scale': 'Schaal',
  'items.kind.polarity': 'Laag ↔ hoog',
  'items.kind.boolean': 'Ja / nee',
  'items.kind.number': 'Getal',
  'items.kind_hint.scale': 'Bijvoorbeeld 1 t/m 10',
  'items.kind_hint.polarity': 'Van negatief naar positief, met nul in het midden',
  'items.kind_hint.boolean': 'Gedaan of niet gedaan',
  'items.kind_hint.number': 'Een vrij getal met eenheid, zoals uren of glazen',
  'items.min': 'Minimum',
  'items.max': 'Maximum',
  'items.step': 'Stap',
  'items.unit': 'Eenheid',
  'items.low_label': 'Label laag',
  'items.high_label': 'Label hoog',
  'items.icon': 'Icoon',
  'items.color': 'Kleur',
  'items.invert': 'Hoger is slechter (zoals bij stress)',
  'items.active': 'Actief',
  'items.archived': 'Gearchiveerd',
  'items.system': 'Standaard',
  'items.usage': '{n}× gelogd',
  'items.archive': 'Archiveren',
  'items.restore': 'Herstellen',
  'items.delete': 'Verwijderen',
  'items.delete_confirm': 'Dit item verwijderen? Items met data worden gearchiveerd zodat je geschiedenis bewaard blijft.',
  'items.preview': 'Voorbeeld',
  'items.saved': 'Item opgeslagen',
  'items.drag': 'Sleep om de volgorde te wijzigen',

  'users.title': 'Gebruikers',
  'users.new': 'Nieuwe gebruiker',
  'users.edit': 'Gebruiker bewerken',
  'users.username': 'Gebruikersnaam',
  'users.role': 'Rol',
  'users.role.admin': 'Beheerder',
  'users.role.user': 'Gebruiker',
  'users.password': 'Wachtwoord',
  'users.password_keep': 'Laat leeg om te behouden',
  'users.active': 'Actief',
  'users.entries': '{n} notities',
  'users.last_login': 'Laatst ingelogd {d}',
  'users.never': 'Nog nooit ingelogd',
  'users.delete_confirm': 'Gebruiker {name} en al diens notities definitief verwijderen?',
  'users.saved': 'Gebruiker opgeslagen',
  'users.you': 'jij',

  'common.save': 'Opslaan',
  'common.cancel': 'Annuleren',
  'common.close': 'Sluiten',
  'common.delete': 'Verwijderen',
  'common.edit': 'Bewerken',
  'common.loading': 'Laden…',
  'common.optional': 'optioneel',

  'error.generic': 'Er ging iets mis. Probeer het opnieuw.',
  'error.network': 'Geen verbinding met de server.',
  'error.auth.invalid_credentials': 'Onjuiste gebruikersnaam of wachtwoord.',
  'error.auth.too_many_attempts': 'Te veel pogingen. Wacht een kwartier en probeer opnieuw.',
  'error.auth.session_expired': 'Je sessie is verlopen. Log opnieuw in.',
  'error.auth.forbidden': 'Daar heb je geen rechten voor.',
  'error.image.too_large': 'Afbeelding is te groot (max. 15 MB).',
  'error.image.unsupported_type': 'Alleen JPG, PNG, WebP en GIF worden ondersteund.',
  'error.image.upload_failed': 'Uploaden mislukt.',
  'error.validation.required': 'Verplicht veld.',
  'error.validation.username': '3-50 tekens: letters, cijfers, punt, streepje.',
  'error.validation.username_taken': 'Deze gebruikersnaam bestaat al.',
  'error.validation.password_length': 'Minimaal 6 tekens.',
  'error.validation.current_password': 'Huidig wachtwoord klopt niet.',
  'error.validation.email': 'Ongeldig e-mailadres.',
  'error.validation.min_max': 'Maximum moet groter zijn dan minimum.',
  'error.validation.kind_locked': 'Het type kan niet meer veranderen: er is al data gelogd.',
  'error.validation.cannot_demote_self': 'Je kunt jezelf geen beheerrechten afnemen.',
  'error.validation.cannot_disable_self': 'Je kunt jezelf niet deactiveren.',
  'error.validation.cannot_delete_self': 'Je kunt jezelf niet verwijderen.',
};

type Dict = Record<keyof typeof nl, string>;

const en: Dict = {
  'app.tagline': 'Your diary, your patterns.',
  'nav.today': 'Today',
  'nav.timeline': 'Timeline',
  'nav.journal': 'Journal',
  'nav.settings': 'Settings',
  'nav.admin': 'Admin',
  'nav.items': 'Items',
  'nav.users': 'Users',
  'nav.logout': 'Log out',

  'login.title': 'Welcome back',
  'login.subtitle': 'Log in to keep writing.',
  'login.username': 'Username',
  'login.password': 'Password',
  'login.submit': 'Log in',
  'login.dev_hint': 'Dev mode: try {user} or {admin}.',
  'login.not_installed': 'ediary has not been installed yet.',
  'login.run_installer': 'Run the installer',
  'login.api_down': 'The server can’t be reached. Is the backend running (docker compose up)?',

  'day.today': 'Today',
  'day.yesterday': 'Yesterday',
  'day.tomorrow': 'Tomorrow',
  'day.placeholder': 'How was your day? What was on your mind, how did you feel?',
  'day.items': 'Logged today',
  'day.images': 'Images',
  'day.drop': 'Drop images here, paste them, or {browse}',
  'day.browse': 'browse files',
  'day.uploading': 'Uploading…',
  'day.saving': 'Saving…',
  'day.saved': 'Saved',
  'day.unsaved': 'Unsaved',
  'day.save_failed': 'Save failed, retrying…',
  'day.words': '{n} words',
  'day.word': '1 word',
  'day.prev_entry': 'Previous entry',
  'day.next_entry': 'Next entry',
  'day.pick_date': 'Pick a date',
  'day.delete': 'Clear day',
  'day.delete_confirm': 'Delete everything for this day, including images?',
  'day.future': 'This day hasn’t happened yet. You can jot something down already.',
  'day.clear': 'Clear',
  'day.yes': 'Yes',
  'day.no': 'No',
  'day.caption': 'Caption…',
  'day.focus': 'Focus mode',

  'timeline.title': 'Timeline',
  'timeline.subtitle': 'See how you feel, over time.',
  'timeline.range.7': '7 days',
  'timeline.range.30': '30 days',
  'timeline.range.90': '3 months',
  'timeline.range.365': 'Year',
  'timeline.entries': 'Entries',
  'timeline.streak': 'Streak',
  'timeline.streak_days': '{n} days',
  'timeline.longest': 'Longest streak: {n}',
  'timeline.words': 'Words',
  'timeline.images': 'Photos',
  'timeline.avg': 'avg',
  'timeline.vs_prev': 'vs. previous period',
  'timeline.trend_up': 'rising',
  'timeline.trend_down': 'falling',
  'timeline.trend_flat': 'steady',
  'timeline.per_week': 'per week',
  'timeline.insights': 'Insights',
  'timeline.insight_pos': '{a} and {b} move together: when one is higher, the other usually is too.',
  'timeline.insight_neg': 'When {a} is higher, {b} is usually lower.',
  'timeline.insight_strength': 'correlation {r} over {n} days',
  'timeline.no_insights': 'After a week or so of logging, connections between your items show up here.',
  'timeline.calendar': 'Calendar',
  'timeline.color_by': 'Color by',
  'timeline.empty': 'Nothing logged in this period yet.',
  'timeline.no_data': 'no data',
  'timeline.chart': 'Over time',
  'timeline.bucket.day': 'per day',
  'timeline.bucket.week': 'per week',
  'timeline.bucket.month': 'per month',
  'timeline.less': 'less',
  'timeline.more': 'more',

  'journal.title': 'Journal',
  'journal.search': 'Search your entries…',
  'journal.empty': 'No entries yet. Start today!',
  'journal.no_results': 'Nothing found for “{q}”.',
  'journal.load_more': 'Load more',
  'journal.write_today': 'Write about today',

  'settings.title': 'Settings',
  'settings.profile': 'Profile',
  'settings.display_name': 'Display name',
  'settings.email': 'Email',
  'settings.language': 'Language',
  'settings.theme': 'Theme',
  'settings.theme.system': 'System',
  'settings.theme.light': 'Light',
  'settings.theme.dark': 'Dark',
  'settings.password': 'Change password',
  'settings.current_password': 'Current password',
  'settings.new_password': 'New password',
  'settings.save': 'Save',
  'settings.saved': 'Settings saved',
  'settings.export': 'Export',
  'settings.export_text': 'Download all your entries and values as a JSON file. Your data is yours.',
  'settings.export_btn': 'Download export',
  'settings.privacy': 'Privacy',
  'settings.privacy_text': 'Your entries and images are visible only to you. Admins can’t read them either.',

  'items.title': 'Items',
  'items.subtitle': 'What can be logged each day? These items apply to all users.',
  'items.new': 'New item',
  'items.edit': 'Edit item',
  'items.label_nl': 'Name (NL)',
  'items.label_en': 'Name (EN)',
  'items.description_nl': 'Question / description (NL)',
  'items.description_en': 'Question / description (EN)',
  'items.kind': 'Type',
  'items.kind.scale': 'Scale',
  'items.kind.polarity': 'Low ↔ high',
  'items.kind.boolean': 'Yes / no',
  'items.kind.number': 'Number',
  'items.kind_hint.scale': 'For example 1 to 10',
  'items.kind_hint.polarity': 'From negative to positive, zero in the middle',
  'items.kind_hint.boolean': 'Done or not done',
  'items.kind_hint.number': 'A free number with a unit, like hours or glasses',
  'items.min': 'Minimum',
  'items.max': 'Maximum',
  'items.step': 'Step',
  'items.unit': 'Unit',
  'items.low_label': 'Low label',
  'items.high_label': 'High label',
  'items.icon': 'Icon',
  'items.color': 'Color',
  'items.invert': 'Higher is worse (like stress)',
  'items.active': 'Active',
  'items.archived': 'Archived',
  'items.system': 'Default',
  'items.usage': 'logged {n}×',
  'items.archive': 'Archive',
  'items.restore': 'Restore',
  'items.delete': 'Delete',
  'items.delete_confirm': 'Delete this item? Items with data are archived so your history is kept.',
  'items.preview': 'Preview',
  'items.saved': 'Item saved',
  'items.drag': 'Drag to reorder',

  'users.title': 'Users',
  'users.new': 'New user',
  'users.edit': 'Edit user',
  'users.username': 'Username',
  'users.role': 'Role',
  'users.role.admin': 'Admin',
  'users.role.user': 'User',
  'users.password': 'Password',
  'users.password_keep': 'Leave empty to keep',
  'users.active': 'Active',
  'users.entries': '{n} entries',
  'users.last_login': 'Last login {d}',
  'users.never': 'Never logged in',
  'users.delete_confirm': 'Permanently delete {name} and all their entries?',
  'users.saved': 'User saved',
  'users.you': 'you',

  'common.save': 'Save',
  'common.cancel': 'Cancel',
  'common.close': 'Close',
  'common.delete': 'Delete',
  'common.edit': 'Edit',
  'common.loading': 'Loading…',
  'common.optional': 'optional',

  'error.generic': 'Something went wrong. Please try again.',
  'error.network': 'Can’t reach the server.',
  'error.auth.invalid_credentials': 'Wrong username or password.',
  'error.auth.too_many_attempts': 'Too many attempts. Wait 15 minutes and try again.',
  'error.auth.session_expired': 'Your session expired. Please log in again.',
  'error.auth.forbidden': 'You don’t have permission for that.',
  'error.image.too_large': 'Image is too large (max 15 MB).',
  'error.image.unsupported_type': 'Only JPG, PNG, WebP and GIF are supported.',
  'error.image.upload_failed': 'Upload failed.',
  'error.validation.required': 'Required field.',
  'error.validation.username': '3-50 characters: letters, digits, dot, dash.',
  'error.validation.username_taken': 'This username already exists.',
  'error.validation.password_length': 'At least 6 characters.',
  'error.validation.current_password': 'Current password is incorrect.',
  'error.validation.email': 'Invalid email address.',
  'error.validation.min_max': 'Maximum must be greater than minimum.',
  'error.validation.kind_locked': 'The type can’t change anymore: data has already been logged.',
  'error.validation.cannot_demote_self': 'You can’t remove your own admin rights.',
  'error.validation.cannot_disable_self': 'You can’t deactivate yourself.',
  'error.validation.cannot_delete_self': 'You can’t delete yourself.',
};

export type TranslationKey = keyof typeof nl;
const DICTS: Record<Locale, Dict> = { nl, en };
const STORAGE_KEY = 'ediary.locale';

@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly doc = inject(DOCUMENT);
  readonly locale = signal<Locale>(this.initial());
  /** BCP-47 tag for Intl APIs */
  readonly intlLocale = computed(() => (this.locale() === 'nl' ? 'nl-NL' : 'en-GB'));

  constructor() {
    effect(() => {
      const l = this.locale();
      this.doc.documentElement.lang = l;
      try { localStorage.setItem(STORAGE_KEY, l); } catch { /* storage unavailable */ }
    });
  }

  set(locale: Locale): void {
    this.locale.set(locale);
  }

  t(key: TranslationKey | string, params?: Record<string, string | number>): string {
    const dict = DICTS[this.locale()] as Record<string, string>;
    let text = dict[key] ?? (nl as Record<string, string>)[key] ?? key;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        text = text.replaceAll(`{${k}}`, String(v));
      }
    }
    return text;
  }

  /** Translate an API error code like "auth.invalid_credentials". */
  error(code: string | undefined): string {
    const key = `error.${code}`;
    return key in nl ? this.t(key) : this.t('error.generic');
  }

  /** Pick the current-language variant of a { nl, en } object coming from the API. */
  pick(value: Translated | undefined | null): string {
    if (!value) return '';
    return value[this.locale()] || value.nl || value.en || '';
  }

  private initial(): Locale {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'nl' || stored === 'en') return stored;
    } catch { /* ignore */ }
    return 'nl';
  }
}

/** `{{ 'nav.today' | t }}` / `{{ 'day.words' | t: { n: 3 } }}`. Impure so it reacts to language switches. */
@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18n);
  transform(key: TranslationKey | string, params?: Record<string, string | number>): string {
    return this.i18n.t(key, params);
  }
}
