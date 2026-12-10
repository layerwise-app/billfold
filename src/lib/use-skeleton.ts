import { getRouteApi } from '@tanstack/react-router';
import type { PaperId } from '~/billfold.config';
import { useStore } from '~/lib/store';

const root = getRouteApi('__root__');

/**
 * For a returning visitor whose data is still loading, the paper size to draw
 * a neutral skeleton at; otherwise null (show the data, sample or stored).
 */
export function useSkeleton(): PaperId | null {
  const returning = root.useLoaderData({ select: (d) => d.returning });
  const loading = useStore((s) => s.load === 'loading');
  return loading ? returning : null;
}
