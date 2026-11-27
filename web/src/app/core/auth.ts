import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, firstValueFrom, throwError } from 'rxjs';
import { I18n } from './i18n';
import { Locale, User } from './models';

const TOKEN_KEY = 'ediary.token';

interface Session {
  token: string;
  user: User;
}

export interface RegisterData {
  username: string;
  email: string;
  password: string;
  display_name: string;
  /** Honeypot: always empty for real people. */
  website: string;
}
const USER_KEY = 'ediary.user';

/** Base path of the PHP API, relative to the app's <base href>. Works at the domain root and in a subfolder. */
export const API = 'api';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);

  readonly token = signal<string | null>(read(TOKEN_KEY));
  readonly user = signal<User | null>(readJson<User>(USER_KEY));
  readonly isLoggedIn = computed(() => !!this.token());
  readonly isAdmin = computed(() => this.user()?.role === 'admin');

  async login(username: string, password: string): Promise<void> {
    this.startSession(
      await firstValueFrom(this.http.post<Session>(`${API}/auth/login`, { username, password })),
    );
  }

  /** Creates an unconfirmed account; the server emails a confirmation link. */
  async register(data: RegisterData): Promise<void> {
    await firstValueFrom(this.http.post(`${API}/auth/register`, { ...data, locale: this.i18n.locale() }));
  }

  /** Confirms the email address with the token from the link, and signs the user in. */
  async verify(token: string): Promise<void> {
    this.startSession(await firstValueFrom(this.http.post<Session>(`${API}/auth/verify`, { token })));
  }

  /** Asks for a new confirmation link (by username or email). The server answers the same either way. */
  async resendVerification(login: string): Promise<void> {
    await firstValueFrom(this.http.post(`${API}/auth/resend-verification`, { login }));
  }

  private startSession(res: Session): void {
    this.token.set(res.token);
    write(TOKEN_KEY, res.token);
    this.setUser(res.user);
    this.i18n.set(res.user.locale);
  }

  async refresh(): Promise<void> {
    if (!this.token()) return;
    const user = await firstValueFrom(this.http.get<User>(`${API}/auth/me`));
    this.setUser(user);
  }

  async updateProfile(data: Partial<User> & { current_password?: string; new_password?: string; locale?: Locale }): Promise<User> {
    const user = await firstValueFrom(this.http.put<User>(`${API}/auth/me`, data));
    this.setUser(user);
    return user;
  }

  async logout(callServer = true): Promise<void> {
    if (callServer && this.token()) {
      try { await firstValueFrom(this.http.post(`${API}/auth/logout`, {})); } catch { /* already invalid */ }
    }
    this.token.set(null);
    this.user.set(null);
    remove(TOKEN_KEY);
    remove(USER_KEY);
    await this.router.navigate(['/login']);
  }

  setUser(user: User): void {
    this.user.set(user);
    write(USER_KEY, JSON.stringify(user));
  }
}

/** Adds the token (twice: some shared hosts strip Authorization) and handles expired sessions. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const token = auth.token();
  if (token && req.url.startsWith(API)) {
    req = req.clone({ setHeaders: { Authorization: `Bearer ${token}`, 'X-Auth-Token': token } });
  }
  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && token && !req.url.endsWith('/auth/login')) {
        void auth.logout(false);
      }
      return throwError(() => err);
    }),
  );
};

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isLoggedIn() ? true : inject(Router).createUrlTree(['/login']);
};

export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isLoggedIn() ? inject(Router).createUrlTree(['/']) : true;
};

export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isAdmin() ? true : inject(Router).createUrlTree(['/']);
};

/** Extracts the API error code from an HttpErrorResponse. */
export function errorCode(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'network';
    return (err.error && typeof err.error === 'object' && err.error.error) || 'generic';
  }
  return 'generic';
}

export function fieldErrors(err: unknown): Record<string, string> {
  if (err instanceof HttpErrorResponse && err.error?.fields) return err.error.fields;
  return {};
}

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function readJson<T>(key: string): T | null {
  const raw = read(key);
  try { return raw ? (JSON.parse(raw) as T) : null; } catch { return null; }
}
function write(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* ignore */ }
}
function remove(key: string): void {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}
