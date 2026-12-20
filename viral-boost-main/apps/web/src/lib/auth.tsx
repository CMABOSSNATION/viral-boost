import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate } from 'react-router-dom';
import { api } from './api';

export interface Me {
  id: string; email: string; username: string; fullName: string; country: string;
  accountType: string; role: string; emailVerified: boolean; referralCode: string;
}
export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: async () => (await api<{ user: Me | null }>('/auth/me')).user });
}
export function useLogout() {
  const qc = useQueryClient();
  return async () => { await api('/auth/logout', { method: 'POST', body: {} }); qc.clear(); };
}
export function Protected({ children }: { children: JSX.Element }) {
  const { data, isLoading } = useMe();
  if (isLoading) return <p className="p-6">Loading…</p>;
  return data ? children : <Navigate to="/login" replace />;
}
