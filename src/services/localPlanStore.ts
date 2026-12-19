import type {
  CampaignGoal,
  LiveSiteAudit,
  MarketingPlanContent,
  PlanStatus,
  ProductionProfile,
  SavedMarketingPlan,
  ViewLanguageMode,
} from '../types/marketing';

const KEYS = {
  guestActive: 'mada_studio_guest_active_v1',
  plans: 'mada_studio_local_plans_v1',
  customProds: 'mada_studio_local_prods_v1',
  viewMode: 'mada_studio_view_mode_v1',
};

export function isLocalGuestActive(): boolean {
  try {
    return localStorage.getItem(KEYS.guestActive) === 'true';
  } catch {
    return false;
  }
}

export function setLocalGuestActive(active: boolean): void {
  try {
    if (active) {
      localStorage.setItem(KEYS.guestActive, 'true');
    } else {
      localStorage.removeItem(KEYS.guestActive);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadLocalViewMode(): ViewLanguageMode {
  try {
    const raw = localStorage.getItem(KEYS.viewMode);
    if (raw === 'bilingual' || raw === 'en' || raw === 'ar') return raw;
  } catch {
    // ignore
  }
  return 'bilingual';
}

export function saveLocalViewMode(mode: ViewLanguageMode): void {
  try {
    localStorage.setItem(KEYS.viewMode, mode);
  } catch {
    // ignore
  }
}

export function loadLocalPlans(): SavedMarketingPlan[] {
  try {
    const raw = localStorage.getItem(KEYS.plans);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  } catch {
    return [];
  }
}

function writeLocalPlans(plans: SavedMarketingPlan[]): void {
  try {
    localStorage.setItem(KEYS.plans, JSON.stringify(plans.slice(0, 50)));
  } catch {
    // ignore quota errors
  }
}

export function createLocalPlan(params: {
  production: ProductionProfile;
  titleEn: string;
  titleAr: string;
  campaignGoal: CampaignGoal;
  monthlyBudgetUsd: number;
  timeframeDays: number;
  targetMarkets: string[];
  liveAudit: LiveSiteAudit;
  planContent: MarketingPlanContent;
  notes?: string;
}): SavedMarketingPlan {
  const now = Date.now();
  const plan: SavedMarketingPlan = {
    id: `local-${now}-${Math.random().toString(36).slice(2, 8)}`,
    ownerId: 'local-guest',
    productionSlug: params.production.slug,
    productionNameEn: params.production.nameEn,
    productionNameAr: params.production.nameAr,
    productionUrl: params.production.url,
    titleEn: params.titleEn,
    titleAr: params.titleAr,
    campaignGoal: params.campaignGoal,
    monthlyBudgetUsd: params.monthlyBudgetUsd,
    timeframeDays: params.timeframeDays,
    targetMarkets: params.targetMarkets,
    status: 'draft',
    notes: params.notes || '',
    liveAudit: params.liveAudit,
    planContent: params.planContent,
    createdAtMs: now,
    updatedAtMs: now,
  };
  const existing = loadLocalPlans();
  writeLocalPlans([plan, ...existing]);
  return plan;
}

export function updateLocalPlanNotesAndTitle(
  planId: string,
  titleEn: string,
  titleAr: string,
  notes: string
): void {
  const existing = loadLocalPlans();
  const next = existing.map((p) =>
    p.id === planId ? { ...p, titleEn, titleAr, notes, updatedAtMs: Date.now() } : p
  );
  writeLocalPlans(next);
}

export function updateLocalPlanStatus(planId: string, status: PlanStatus): void {
  const existing = loadLocalPlans();
  const next = existing.map((p) =>
    p.id === planId ? { ...p, status, updatedAtMs: Date.now() } : p
  );
  writeLocalPlans(next);
}

export function deleteLocalPlan(planId: string): void {
  const existing = loadLocalPlans();
  writeLocalPlans(existing.filter((p) => p.id !== planId));
}

export function loadLocalCustomProductions(): ProductionProfile[] {
  try {
    const raw = localStorage.getItem(KEYS.customProds);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalCustomProduction(
  prod: Omit<ProductionProfile, 'isCustom' | 'recordId' | 'firestoreId'>
): ProductionProfile {
  const created: ProductionProfile = { ...prod, isCustom: true };
  const existing = loadLocalCustomProductions();
  try {
    localStorage.setItem(KEYS.customProds, JSON.stringify([...existing, created].slice(0, 30)));
  } catch {
    // ignore
  }
  return created;
}

export function deleteLocalCustomProduction(slug: string): void {
  const existing = loadLocalCustomProductions();
  try {
    localStorage.setItem(
      KEYS.customProds,
      JSON.stringify(existing.filter((p) => p.slug !== slug))
    );
  } catch {
    // ignore
  }
}
