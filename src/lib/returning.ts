/**
 * A cookie that tells the server this browser already has its own Billfold
 * data. Returning visitors then get a neutral skeleton until their data loads,
 * instead of a flash of the sample; first-time visitors and crawlers (no
 * cookie) get the sample.
 *
 * It holds only what the skeleton needs to match the loaded page, so nothing
 * moves or changes color when the data arrives: the open document's paper
 * size, whether the first-run banner is showing, and the accent color. No
 * names, numbers, or anything typed.
 */
import { createIsomorphicFn } from '@tanstack/react-start';
import { getCookie } from '@tanstack/react-start/server';
import type { PaperId } from '~/billfold.config';

export const RETURNING_COOKIE = 'billfold_returning';

export interface Returning {
  paper: PaperId;
  /** The first-run banner (sample data, not dismissed) is showing. */
  banner: boolean;
  /** The active business's accent, like "#1f4d3a". */
  accent: string | null;
}

/** `letter.1.1f4d3a`: paper, banner (1 or 0), accent without "#". */
export function formatReturning(r: Returning): string {
  return [r.paper, r.banner ? '1' : '0', r.accent?.replace('#', '') ?? ''].join('.');
}

export function parseReturning(value: string | undefined): Returning | null {
  const [paper, banner, accent] = (value ?? '').split('.');
  if (paper !== 'a4' && paper !== 'letter') return null;
  return { paper, banner: banner === '1', accent: /^[0-9a-f]{6}$/i.test(accent ?? '') ? `#${accent}` : null };
}

/** What the skeleton needs for a returning visitor, or null for a first visit. */
export const readReturning = createIsomorphicFn()
  .server((): Returning | null => parseReturning(getCookie(RETURNING_COOKIE)))
  .client((): Returning | null => {
    const match = document.cookie.match(new RegExp(`(?:^|; )${RETURNING_COOKIE}=([^;]*)`));
    return parseReturning(match?.[1]);
  });

let last = '';
export function setReturningCookie(r: Returning) {
  if (typeof document === 'undefined') return;
  const value = formatReturning(r);
  if (value === last) return;
  last = value;
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${RETURNING_COOKIE}=${value}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`;
}
