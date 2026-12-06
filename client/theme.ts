/*
FILE:      client/theme.ts
CREATED:   2026-12-06 09:18 +03
TASK:      #2225
AUTHOR:    M Alhassoun
WHAT:      Follows the monday theme (light, dark, black): sets html[data-kwt-theme] from monday.get('context').theme
           and again on every monday.listen('context') event.
WHY:       The app renders inside monday, which has dark and black themes; styles/global.css switches its colour tokens on this attribute.
USAGE:     initTheme() once, before the first render (client/index.tsx).
DEPENDS:   monday-sdk-js (context.theme: "light" | "dark" | "black", https://developer.monday.com/apps/docs/mondayget)
*/
import { monday } from './api/client';

type KwtTheme = 'light' | 'dark' | 'black';

export function applyTheme(theme: unknown): void {
  const t: KwtTheme = theme === 'dark' || theme === 'black' ? theme : 'light';
  document.documentElement.setAttribute('data-kwt-theme', t);
}

export function initTheme(): void {
  monday
    .get('context')
    .then((r: { data?: { theme?: unknown } }) => applyTheme(r?.data?.theme))
    .catch(() => applyTheme('light'));
  monday.listen('context', (r: { data?: { theme?: unknown } }) => applyTheme(r?.data?.theme));
}
