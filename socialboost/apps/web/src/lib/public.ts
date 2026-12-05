import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { Config } from './types';

export interface PublicPackage { id: string; name: string; coins: number; bonusCoins: number; discountPercent: number; badge: string | null; priceUgx: number; listPriceUgx: number }
export interface PublicPlan { id: string; name: string; tier: string; priceUgx: number; interval: string; features: string[]; limits: { maxOpenCampaigns: number; analytics: string; exportCsv: boolean; priorityReview: boolean } }
const stale = 5 * 60_000;
export const usePackages = () => useQuery({ queryKey: ['packages'], staleTime: stale, queryFn: () => api<{ packages: PublicPackage[] }>('/packages') });
export const usePlans = () => useQuery({ queryKey: ['plans'], staleTime: stale, queryFn: () => api<{ plans: PublicPlan[] }>('/plans') });
export const useConfig = () => useQuery({ queryKey: ['cfg'], staleTime: stale, queryFn: () => api<Config>('/campaign-config') });
