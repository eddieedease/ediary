import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard } from './core/auth';
import { Shell } from './layout/shell';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/login/login').then((m) => m.Login),
  },
  {
    path: 'register',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/register/register').then((m) => m.Register),
  },
  {
    // No guard: the link may be opened while someone else is still signed in on this device.
    path: 'verify',
    loadComponent: () => import('./features/register/verify').then((m) => m.Verify),
  },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'day' },
      { path: 'day', loadComponent: () => import('./features/day/day').then((m) => m.Day) },
      { path: 'day/:date', loadComponent: () => import('./features/day/day').then((m) => m.Day) },
      { path: 'timeline', loadComponent: () => import('./features/timeline/timeline').then((m) => m.TimelinePage) },
      { path: 'journal', loadComponent: () => import('./features/journal/journal').then((m) => m.Journal) },
      { path: 'settings', loadComponent: () => import('./features/settings/settings').then((m) => m.Settings) },
      {
        path: 'admin',
        canActivate: [adminGuard],
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'items' },
          { path: 'items', loadComponent: () => import('./features/admin/admin-items').then((m) => m.AdminItems) },
          { path: 'users', loadComponent: () => import('./features/admin/admin-users').then((m) => m.AdminUsers) },
        ],
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
