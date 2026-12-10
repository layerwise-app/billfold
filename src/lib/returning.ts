/**
 * A cookie that tells the server this browser already has its own Billfold
 * data. Returning visitors then get a neutral skeleton until their data loads,
 * instead of a flash of the sample; first-time visitors and crawlers (no
 * cookie) get the sample. The value is the paper size of the open document, so
 * the skeleton has the right shape. It holds nothing else.
 */
import { createIsomorphicFn } from '@tanstack/react-start';
import { getCookie } from '@tanstack/react-start/server';
import type { PaperId } from '~/billfold.config';

export const RETURNING_COOKIE = 'billfold_returning';

function parse(value: string | undefined): PaperId | null {
  return value === 'a4' || value === 'letter' ? value : null;
}

/** The paper size of a returning visitor's open document, or null for a first visit. */
export const readReturning = createIsomorphicFn()
  .server((): PaperId | null => parse(getCookie(RETURNING_COOKIE)))
  .client((): PaperId | null => {
    const match = document.cookie.match(new RegExp(`(?:^|; )${RETURNING_COOKIE}=([^;]*)`));
    return parse(match?.[1]);
  });

export function setReturningCookie(paper: PaperId) {
  if (typeof document === 'undefined') return;
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${RETURNING_COOKIE}=${paper}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`;
}
