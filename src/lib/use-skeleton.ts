import { getRouteApi } from '@tanstack/react-router';
import type { Returning } from '~/lib/returning';
import { useStore } from '~/lib/store';

const root = getRouteApi('__root__');

/**
 * For a returning visitor whose data is still loading, what the skeleton needs
 * to match the loaded page (paper size, banner, accent); otherwise null (show
 * the data, sample or stored).
 */
export function useSkeleton(): Returning | null {
  const returning = root.useLoaderData({ select: (d) => d.returning });
  const loading = useStore((s) => s.load === 'loading');
  return loading ? returning : null;
}
