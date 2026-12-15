import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CampaignGoal,
  LiveSiteAudit,
  MarketingPlanContent,
  PlanStatus,
  ProductionProfile,
  SavedMarketingPlan,
  ViewLanguageMode,
} from '../types/marketing';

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

function sanitizeAuditForFirestore(audit: LiveSiteAudit): LiveSiteAudit {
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

function timestampToMs(ts: unknown): number {
  if (ts instanceof Timestamp) {
    return ts.toMillis();
  }
  if (ts && typeof ts === 'object' && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return Date.now();
}

export async function ensureUserProfile(
  user: User,
  preferredViewMode: ViewLanguageMode = 'bilingual'
): Promise<ViewLanguageMode> {
  if (!ID_PATTERN.test(user.uid)) {
    throw new Error('Invalid user identifier.');
  }
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const mode = data.preferredViewMode;
      if (mode === 'bilingual' || mode === 'en' || mode === 'ar') {
        return mode;
      }
      return preferredViewMode;
    }
    await setDoc(ref, {
      uid: user.uid,
      displayName: clampString(
        user.displayName || user.email || (user.isAnonymous ? 'Guest Strategist' : 'Studio Strategist'),
        120,
        'Guest Strategist'
      ),
      email: clampString(user.email || '', 254, ''),
      preferredViewMode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return preferredViewMode;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updatePreferredViewMode(userId: string, mode: ViewLanguageMode): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      preferredViewMode: mode,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadSavedMarketingPlans(userId: string): Promise<SavedMarketingPlan[]> {
  const path = 'marketingPlans';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', userId),
      limit(50)
    );
    const snap = await getDocs(q);
    const items: SavedMarketingPlan[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        ownerId: String(d.ownerId),
        productionSlug: String(d.productionSlug),
        productionNameEn: String(d.productionNameEn),
        productionNameAr: String(d.productionNameAr),
        productionUrl: String(d.productionUrl),
        titleEn: String(d.titleEn),
        titleAr: String(d.titleAr),
        campaignGoal: d.campaignGoal as CampaignGoal,
        monthlyBudgetUsd: Number(d.monthlyBudgetUsd) || 0,
        timeframeDays: Number(d.timeframeDays) || 90,
        targetMarkets: Array.isArray(d.targetMarkets) ? d.targetMarkets.map(String) : [],
        status: (d.status as PlanStatus) || 'draft',
        notes: typeof d.notes === 'string' ? d.notes : '',
        liveAudit: d.liveAudit as LiveSiteAudit,
        planContent: d.planContent as MarketingPlanContent,
        createdAtMs: timestampToMs(d.createdAt),
        updatedAtMs: timestampToMs(d.updatedAt),
      };
    });
    return items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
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
  const planId = generateSafeDocId('plan');
  const path = `marketingPlans/${planId}`;
  const cleanUrl = sanitizeUrl(params.production.url);
  const cleanMarkets = sanitizeMarkets(params.targetMarkets);
  const cleanAudit = sanitizeAuditForFirestore(params.liveAudit);
  const cleanBudget = Math.max(0, Math.min(10000000, Number(params.monthlyBudgetUsd) || 0));
  const cleanDays = Math.max(7, Math.min(365, Math.round(Number(params.timeframeDays) || 90)));

  const payload = {
    ownerId: clampString(params.ownerId, 128),
    productionSlug: sanitizeSlug(params.production.slug),
    productionNameEn: clampString(params.production.nameEn, 120, 'Production'),
    productionNameAr: clampString(params.production.nameAr || params.production.nameEn, 120, 'مشروع'),
    productionUrl: cleanUrl,
    titleEn: clampString(params.titleEn, 180, `${params.production.nameEn} Plan`),
    titleAr: clampString(params.titleAr, 180, `خطة ${params.production.nameAr || params.production.nameEn}`),
    campaignGoal: params.campaignGoal,
    monthlyBudgetUsd: cleanBudget,
    timeframeDays: cleanDays,
    targetMarkets: cleanMarkets,
    status: 'draft' as PlanStatus,
    notes: clampString(params.notes || '', 4000),
    liveAudit: cleanAudit,
    planContent: params.planContent,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'marketingPlans', planId), payload);
    const now = Date.now();
    return {
      id: planId,
      ownerId: payload.ownerId,
      productionSlug: payload.productionSlug,
      productionNameEn: payload.productionNameEn,
      productionNameAr: payload.productionNameAr,
      productionUrl: payload.productionUrl,
      titleEn: payload.titleEn,
      titleAr: payload.titleAr,
      campaignGoal: payload.campaignGoal,
      monthlyBudgetUsd: payload.monthlyBudgetUsd,
      timeframeDays: payload.timeframeDays,
      targetMarkets: payload.targetMarkets,
      status: payload.status,
      notes: payload.notes,
      liveAudit: payload.liveAudit,
      planContent: payload.planContent,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePlanNotesAndTitle(
  planId: string,
  titleEn: string,
  titleAr: string,
  notes: string
): Promise<void> {
  const path = `marketingPlans/${planId}`;
  try {
    await updateDoc(doc(db, 'marketingPlans', planId), {
      titleEn: clampString(titleEn, 180, 'Marketing Plan'),
      titleAr: clampString(titleAr, 180, 'خطة تسويقية'),
      notes: clampString(notes, 4000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePlanStatus(planId: string, status: PlanStatus): Promise<void> {
  const path = `marketingPlans/${planId}`;
  try {
    await updateDoc(doc(db, 'marketingPlans', planId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMarketingPlan(planId: string): Promise<void> {
  const path = `marketingPlans/${planId}`;
  try {
    await deleteDoc(doc(db, 'marketingPlans', planId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadCustomProductions(userId: string): Promise<ProductionProfile[]> {
  const path = 'customProductions';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', userId),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        slug: String(data.slug),
        nameEn: String(data.nameEn),
        nameAr: String(data.nameAr),
        url: String(data.url),
        sectorEn: String(data.sectorEn),
        sectorAr: String(data.sectorAr),
        summaryEn: String(data.summaryEn),
        summaryAr: String(data.summaryAr),
        defaultBudgetUsd: Number(data.defaultBudgetUsd) || 1500,
        targetMarkets: Array.isArray(data.targetMarkets) ? data.targetMarkets.map(String) : ["Sana'a"],
        isCustom: true,
        firestoreId: d.id,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCustomProduction(
  ownerId: string,
  prod: Omit<ProductionProfile, 'isCustom' | 'firestoreId'>
): Promise<ProductionProfile> {
  const slug = sanitizeSlug(prod.slug || prod.nameEn);
  const docId = generateSafeDocId('prod');
  const path = `customProductions/${docId}`;
  const cleanUrl = sanitizeUrl(prod.url);
  const cleanMarkets = sanitizeMarkets(prod.targetMarkets);
  const cleanBudget = Math.max(0, Math.min(10000000, Number(prod.defaultBudgetUsd) || 1500));

  const payload = {
    ownerId: clampString(ownerId, 128),
    slug,
    nameEn: clampString(prod.nameEn, 120, 'Custom Platform'),
    nameAr: clampString(prod.nameAr || prod.nameEn, 120, 'منصة جديدة'),
    url: cleanUrl,
    sectorEn: clampString(prod.sectorEn, 120, 'Digital Platform'),
    sectorAr: clampString(prod.sectorAr || prod.sectorEn, 120, 'منصة رقمية'),
    summaryEn: clampString(prod.summaryEn, 1200, 'Live digital platform.'),
    summaryAr: clampString(prod.summaryAr || prod.summaryEn, 1200, 'منصة رقمية مباشرة.'),
    defaultBudgetUsd: cleanBudget,
    targetMarkets: cleanMarkets,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'customProductions', docId), payload);
    return {
      slug: payload.slug,
      nameEn: payload.nameEn,
      nameAr: payload.nameAr,
      url: payload.url,
      sectorEn: payload.sectorEn,
      sectorAr: payload.sectorAr,
      summaryEn: payload.summaryEn,
      summaryAr: payload.summaryAr,
      defaultBudgetUsd: payload.defaultBudgetUsd,
      targetMarkets: payload.targetMarkets,
      isCustom: true,
      firestoreId: docId,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCustomProduction(docId: string): Promise<void> {
  const path = `customProductions/${docId}`;
  try {
    await deleteDoc(doc(db, 'customProductions', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
