export type ActionId = 'view' | 'like' | 'follow' | 'subscribe' | 'comment' | 'share' | 'custom';
export interface ActionDef { id: ActionId; label: string; minSeconds: number; minReward: number; proof: 'none' | 'confirm' | 'handle' | 'text'; needs: 'any' | 'content' | 'profile' }
export interface Camp {
  id: string; title: string; description: string; category: string; categoryId: string; platform: string; mediaUrl: string | null;
  advertiser: string; rewardPerCompletion: number; minSeconds: number; remaining: number; budgetTotal: number;
  startsAt: string | null; endsAt: string | null; status: string; createdAt: string;
  actionType: ActionId; linkKind?: string; embedUrl: string | null; targetHandle: string | null;
  destinationUrl?: string; mediaFileId?: string | null; targetCountries?: string[]; audienceCategory?: string | null; dailyCap?: number | null;
  budgetSpent?: number; budgetReserved?: number; costPerCompletion?: number; adminHold?: boolean; rejectionReason?: string | null;
}
export interface Config {
  feePercent: number; rates?: Record<string, number>; rewardMin: number; rewardMax: number; minBudget: number; minSeconds: number;
  categories: { id: string; name: string; platform: string | null }[]; platforms: string[]; actions: ActionDef[]; reviewHoldHours: number; uploadsEnabled: boolean; youtubeVerify?: boolean; turnstile: boolean;
}
export interface Task { participationId: string; token: string; destinationUrl: string; minSeconds: number; startedAt: string; title?: string; reward?: number;
  actionType?: ActionId; description?: string; platform?: string; embedUrl?: string | null; targetHandle?: string | null }
