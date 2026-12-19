import type { User } from 'firebase/auth';
import { auth } from '../firebase';
import type {
  CampaignGoal,
  LiveSiteAudit,
  MarketingPlanContent,
  PlanStatus,
  ProductionProfile,
  SavedMarketingPlan,
  ViewLanguageMode,
} from '../types/marketing';

/**
 * Studio state (profiles, saved plans, custom productions) is persisted in PostgreSQL
 * (eemp_db) through /api/studio/*. Firebase Auth is used ONLY to identify the caller:
 * the Firebase ID token is verified server-side and every row is owned by that uid.
 */

const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const URL_PATTERN = /^https?:\/\/[a-zA-Z0-9.-]+(:[0-9]{1,5})?(\/.*)?$/;

function clampString(val: string, maxLen: number, fallback = ''): string {
  const trimmed = (val ?? '').trim();
  const safe = trimmed.length > 0 ? trimmed : fallback;
  return safe.slice(0, maxLen);
}

function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned.length > 0 ? cleaned : `prod-${Date.now()}`;
}

function sanitizeUrl(raw: string): string {
  const trimmed = raw.trim().slice(0, 300);
  if (URL_PATTERN.test(trimmed)) return trimmed;
  const prefixed = `https://${trimmed.replace(/^\/+/, '')}`.slice(0, 300);
  if (URL_PATTERN.test(prefixed)) return prefixed;
  throw new Error('Please enter a valid http:// or https:// URL.');
}

function sanitizeMarkets(markets: string[]): string[] {
  const cleaned = markets
    .map((m) => m.trim().slice(0, 80))
    .filter((m) => m.length > 0)
    .slice(0, 10);
  return cleaned.length > 0 ? cleaned : ["Sana'a"];
}

function sanitizeAudit(audit: LiveSiteAudit): LiveSiteAudit {
  return {
    url: clampString(audit.url, 300, 'https://example.com'),
    reachable: Boolean(audit.reachable),
    httpStatus: typeof audit.httpStatus === 'number' ? audit.httpStatus : null,
    responseTimeMs: typeof audit.responseTimeMs === 'number' ? audit.responseTimeMs : null,
    pageTitle: clampString(audit.pageTitle || '', 180),
    metaDescription: clampString(audit.metaDescription || '', 320),
    detectedLanguage: clampString(audit.detectedLanguage || 'unknown', 24, 'unknown'),
    headings: Array.isArray(audit.headings)
      ? audit.headings.map((h) => clampString(String(h), 160)).filter(Boolean).slice(0, 8)
      : [],
    textSnippet: clampString(audit.textSnippet || '', 900),
    hasSsl: Boolean(audit.hasSsl),
    hasMetaDescription: Boolean(audit.hasMetaDescription),
    hasOpenGraph: Boolean(audit.hasOpenGraph),
    auditedAt: clampString(audit.auditedAt || new Date().toISOString(), 64),
    ...(audit.note ? { note: clampString(audit.note, 240) } : {}),
  };
}

function generateSafeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const candidate = `${prefix}-${Date.now()}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return candidate.slice(0, 120);
}


async function studioFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sign-in required.');
  const res = await fetch(`/api/studio${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (data && (data.detail || data.error)) || `Request failed (${res.status})`
    );
  }
  return data as T;
}

export async function ensureUserProfile(
  user: User,
  preferredViewMode: ViewLanguageMode = 'bilingual'
): Promise<ViewLanguageMode> {
  if (!ID_PATTERN.test(user.uid)) {
    throw new Error('Invalid user identifier.');
  }
  const data = await studioFetch<{ preferredViewMode: ViewLanguageMode }>('/profile');
  const mode = data.preferredViewMode;
  return mode === 'bilingual' || mode === 'en' || mode === 'ar' ? mode : preferredViewMode;
}

export async function updatePreferredViewMode(_userId: string, mode: ViewLanguageMode): Promise<void> {
  await studioFetch('/profile', { method: 'PUT', body: JSON.stringify({ preferredViewMode: mode }) });
}

export async function loadSavedMarketingPlans(_userId: string): Promise<SavedMarketingPlan[]> {
  const data = await studioFetch<{ plans: SavedMarketingPlan[] }>('/plans');
  return (data.plans || []).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export async function createMarketingPlan(params: {
  ownerId: string;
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
}): Promise<SavedMarketingPlan> {
  const plan = {
    productionSlug: sanitizeSlug(params.production.slug),
    productionNameEn: clampString(params.production.nameEn, 120, 'Production'),
    productionNameAr: clampString(params.production.nameAr || params.production.nameEn, 120, 'مشروع'),
    productionUrl: sanitizeUrl(params.production.url),
    titleEn: clampString(params.titleEn, 180, `${params.production.nameEn} Plan`),
    titleAr: clampString(params.titleAr, 180, `خطة ${params.production.nameAr || params.production.nameEn}`),
    campaignGoal: params.campaignGoal,
    monthlyBudgetUsd: Math.max(0, Math.min(10000000, Number(params.monthlyBudgetUsd) || 0)),
    timeframeDays: Math.max(7, Math.min(365, Math.round(Number(params.timeframeDays) || 90))),
    targetMarkets: sanitizeMarkets(params.targetMarkets),
    status: 'draft' as PlanStatus,
    notes: clampString(params.notes || '', 4000),
    liveAudit: sanitizeAudit(params.liveAudit),
    planContent: params.planContent,
  };
  const data = await studioFetch<{ plan: SavedMarketingPlan }>('/plans', {
    method: 'POST',
    body: JSON.stringify({ plan }),
  });
  return data.plan;
}

export async function updatePlanNotesAndTitle(
  planId: string,
  titleEn: string,
  titleAr: string,
  notes: string
): Promise<void> {
  await studioFetch(`/plans/${encodeURIComponent(planId)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      titleEn: clampString(titleEn, 180, 'Marketing Plan'),
      titleAr: clampString(titleAr, 180, 'خطة تسويقية'),
      notes: clampString(notes, 4000),
    }),
  });
}

export async function updatePlanStatus(planId: string, status: PlanStatus): Promise<void> {
  await studioFetch(`/plans/${encodeURIComponent(planId)}`, { method: 'PATCH', body: JSON.stringify({ status }) });
}

export async function deleteMarketingPlan(planId: string): Promise<void> {
  await studioFetch(`/plans/${encodeURIComponent(planId)}`, { method: 'DELETE' });
}

export async function loadCustomProductions(_userId: string): Promise<ProductionProfile[]> {
  const data = await studioFetch<{ productions: ProductionProfile[] }>('/productions');
  return data.productions || [];
}

export async function saveCustomProduction(
  _ownerId: string,
  prod: Omit<ProductionProfile, 'isCustom' | 'recordId' | 'firestoreId'>
): Promise<ProductionProfile> {
  const production = {
    slug: sanitizeSlug(prod.slug || prod.nameEn),
    nameEn: clampString(prod.nameEn, 120, 'Custom Platform'),
    nameAr: clampString(prod.nameAr || prod.nameEn, 120, 'منصة جديدة'),
    url: sanitizeUrl(prod.url),
    sectorEn: clampString(prod.sectorEn, 120, 'Digital Platform'),
    sectorAr: clampString(prod.sectorAr || prod.sectorEn, 120, 'منصة رقمية'),
    summaryEn: clampString(prod.summaryEn, 1200, 'Live digital platform.'),
    summaryAr: clampString(prod.summaryAr || prod.summaryEn, 1200, 'منصة رقمية مباشرة.'),
    defaultBudgetUsd: Math.max(0, Math.min(10000000, Number(prod.defaultBudgetUsd) || 1500)),
    targetMarkets: sanitizeMarkets(prod.targetMarkets),
  };
  const data = await studioFetch<{ production: ProductionProfile }>('/productions', {
    method: 'POST',
    body: JSON.stringify({ production }),
  });
  return data.production;
}

export async function deleteCustomProduction(docId: string): Promise<void> {
  await studioFetch(`/productions/${encodeURIComponent(docId)}`, { method: 'DELETE' });
}
