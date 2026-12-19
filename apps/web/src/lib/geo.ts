import { useQuery } from '@tanstack/react-query';
import { api } from './api';

/** Where the visitor is, from their IP address (Cloudflare). Unknown counts as Uganda so nobody is ever shown the wrong price by mistake. */
export function useGeo() {
  const q = useQuery({ queryKey: ['geo'], queryFn: () => api<{ country: string | null }>('/geo'), staleTime: Infinity, retry: false });
  const country = q.data?.country ?? null;
  return { country, international: !!country && country !== 'UG', ready: !q.isPending };
}
