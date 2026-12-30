import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Headphones,
  Languages,
  Lock,
  LogOut,
  Moon,
  Shield,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import {
  hasStoredPlatformSessionHint,
  isPlatformSuperAdminUser,
  platformLogout,
  platformMe,
  requestPlatformLogin,
  type PlatformUser,
} from './platformAuth';
import { PlatformLoginModal } from './components/PlatformLoginModal';
import {
  ADHOC_ID,
  AGENCY_CONTEXT,
  buildWorkProduction,
  ClientSwitcherBar,
  saveClientDeliverable,
  useWorkspaceClients,
  type WorkProduction,
  type WorkspaceClient,
} from './components/ClientSwitcherBar';
import { DEFAULT_PRODUCTIONS } from './data/productions';
import {
  createMarketingPlan,
  deleteCustomProduction,
  deleteMarketingPlan,
  ensureUserProfile,
  loadCustomProductions,
  loadSavedMarketingPlans,
  saveCustomProduction,
  updatePlanNotesAndTitle,
  updatePlanStatus,
  updatePreferredViewMode,
} from './services/studioService';
import {
  createLocalPlan,
  deleteLocalCustomProduction,
  deleteLocalPlan,
  loadLocalCustomProductions,
  loadLocalPlans,
  loadLocalViewMode,
  saveLocalCustomProduction,
  saveLocalViewMode,
  setLocalGuestActive,
  updateLocalPlanNotesAndTitle,
  updateLocalPlanStatus,
} from './services/localPlanStore';
import { CampaignBriefPanel } from './components/CampaignBriefPanel';
import { PlanViewer } from './components/PlanViewer';
import { SavedPlansView } from './components/SavedPlansView';
import { AddProductionModal } from './components/AddProductionModal';
const MediaPackageStudio = React.lazy(() => import('./components/MediaPackageStudio').then((m) => ({ default: m.MediaPackageStudio })));
const PortfolioCommandCenter = React.lazy(() => import('./components/PortfolioCommandCenter').then((m) => ({ default: m.PortfolioCommandCenter })));
const UserManualStudio = React.lazy(() => import('./components/UserManualStudio').then((m) => ({ default: m.UserManualStudio })));
const EndToEndGrowthHub = React.lazy(() => import('./components/EndToEndGrowthHub').then((m) => ({ default: m.EndToEndGrowthHub })));
const MultiCampaignAdsStudio = React.lazy(() => import('./components/MultiCampaignAdsStudio').then((m) => ({ default: m.MultiCampaignAdsStudio })));
const PublicLearningHub = React.lazy(() => import('./components/PublicLearningHub').then((m) => ({ default: m.PublicLearningHub })));
const BrandIdentityStudio = React.lazy(() => import('./components/BrandIdentityStudio').then((m) => ({ default: m.BrandIdentityStudio })));
const SalesClientPortal = React.lazy(() => import('./components/SalesClientPortal').then((m) => ({ default: m.SalesClientPortal })));
const AdminControlPanel = React.lazy(() => import('./components/AdminControlPanel').then((m) => ({ default: m.AdminControlPanel })));
import { StudioHomeLanding } from './components/StudioHomeLanding';
import { TenantHomeLanding } from './components/TenantHomeLanding';
import { ClientPortalAccess } from './components/ClientPortalAccess';
import { NotificationBell, PlatformEscalationPanel } from './components/CommsKit';
const GraphicGeneratorStudio = React.lazy(() => import('./components/GraphicGeneratorStudio').then((m) => ({ default: m.GraphicGeneratorStudio })));
import { SaasCommandPalette } from './components/SaasCommandPalette';
const AiConciergeHub = React.lazy(() => import('./components/AiConciergeHub').then((m) => ({ default: m.AiConciergeHub })));
const DomainHierarchyStudio = React.lazy(() => import('./components/DomainHierarchyStudio').then((m) => ({ default: m.DomainHierarchyStudio })));
const CommerceRegistrationHub = React.lazy(() => import('./components/CommerceRegistrationHub').then((m) => ({ default: m.CommerceRegistrationHub })));
const AccountingSystemHub = React.lazy(() => import('./components/AccountingSystemHub').then((m) => ({ default: m.AccountingSystemHub })));
const CommsWebhookInfraHub = React.lazy(() => import('./components/CommsWebhookInfraHub').then((m) => ({ default: m.CommsWebhookInfraHub })));
const DocumentCycleStudio = React.lazy(() => import('./components/DocumentCycleStudio').then((m) => ({ default: m.DocumentCycleStudio })));
const TenantUsersHub = React.lazy(() => import('./components/TenantUsersHub').then((m) => ({ default: m.TenantUsersHub })));
const ProposalsDealsHub = React.lazy(() => import('./components/ProposalsDealsHub').then((m) => ({ default: m.ProposalsDealsHub })));
const GoogleMapsContactsSection = React.lazy(() => import('./components/GoogleMapsContactsSection').then((m) => ({ default: m.GoogleMapsContactsSection })));
const VisitorAnalyticsHub = React.lazy(() => import('./components/VisitorAnalyticsHub').then((m) => ({ default: m.VisitorAnalyticsHub })));
const HistoryRecordsHub = React.lazy(() => import('./components/HistoryRecordsHub').then((m) => ({ default: m.HistoryRecordsHub })));
const BackupRetentionHub = React.lazy(() => import('./components/BackupRetentionHub').then((m) => ({ default: m.BackupRetentionHub })));
const AiTemplatesHub = React.lazy(() => import('./components/AiTemplatesHub').then((m) => ({ default: m.AiTemplatesHub })));
const EndToEndMarketingSuite = React.lazy(() => import('./components/EndToEndMarketingSuite').then((m) => ({ default: m.EndToEndMarketingSuite })));
const DirectMarketingAgencyHub = React.lazy(() => import('./components/DirectMarketingAgencyHub').then((m) => ({ default: m.DirectMarketingAgencyHub })));
const UniversalIdControlPanel = React.lazy(() => import('./components/UniversalIdControlPanel').then((m) => ({ default: m.UniversalIdControlPanel })));
import { WorkspaceLauncherNav, type WorkspaceViewId } from './components/WorkspaceLauncherNav';
import { EempBrandMark } from './components/EempBrandMark';
import { UserProfileDrawer } from './components/UserProfileDrawer';
import { WorkspaceAiBillingGate } from './components/WorkspaceAiBillingGate';
const TenantOnboardingWizard = React.lazy(() => import('./components/TenantOnboardingWizard').then((m) => ({ default: m.TenantOnboardingWizard })));
const BillingPaymentModal = React.lazy(() => import('./components/BillingPaymentModal').then((m) => ({ default: m.BillingPaymentModal })));
import { BrandedFeedbackOverlay } from './components/BrandedFeedbackOverlay';
import {
  BrandedActionFeedbackProvider,
  useActionFeedback,
  useSyncActionFeedbackBrand,
} from './components/BrandedActionFeedback';
import { EempAuroraBackdrop } from './components/EempAuroraBackdrop';
const PublicSiteMediaCms = React.lazy(() => import('./components/PublicSiteMediaCms').then((m) => ({ default: m.PublicSiteMediaCms })));
import { applyBrandThemeTokens } from './utils/brandTheme';
import { useActionGuard } from './hooks/useActionGuard';
import {
  DEFAULT_ADMIN_PROFILE,
  DEFAULT_LANDING_CONFIG,
  DEFAULT_EEMP_BRAND_SETTINGS,
} from './data/landingDefaults';
import { DEFAULT_CHART_OF_ACCOUNTS, DEFAULT_PAYMENT_METHODS } from './data/commerceCatalog';
import { UI_STRINGS, type UiLanguage } from './i18n/uiStrings';
import { triggerTextDownload } from './utils/brandDocExport';
import { syncEempBrowserBrand } from './utils/imageUpload';
import {
  buildWorkspaceAuthHeaders,
  buildWorkspaceUrls,
  extractApiErrorMessage,
  formatBilling402Context,
  parseWorkspaceUrlTarget,
  resolveTenantSlugFromHostname,
  PUBLIC_WORKSPACE_VIEWS,
  ROOT_PLATFORM_HOSTS,
} from './utils/authHeaders';
import { ErrorBoundary } from './components/ErrorBoundary';
import type {
  CampaignGoal,
  LiveSiteAudit,
  MarketingPlanContent,
  PlanStatus,
  ProductionProfile,
  SavedMarketingPlan,
  ViewLanguageMode,
} from './types/marketing';
import type { MediaMarketingPackage } from './types/mediaPackage';
import type { PortfolioSynergyReport } from './types/growthTools';
import type {
  GeneratedFunnelKit,
  GeneratedUserManual,
  MarketingLead,
  StudioAccentTheme,
  StudioAuroraPalette,
  StudioLightLineMode,
  StudioSurfaceTheme,
  TenantLightLineSetting,
} from './types/endToEnd';
import type {
  GeneratedLearningHub,
  GeneratedMultiCampaignPlan,
  GeneratedPaidAdsKit,
} from './types/campaignsAndLearning';
import type {
  ClientAccountTier,
  EempBrandSettings,
  PortalClientAccount,
  PortalRegisteredUser,
  SalesClientPortalState,
  StudioAdminSettings,
  TenantBrandIdentity,
} from './types/enterpriseStudio';
import type { GeneratedGraphicAsset, GraphicQuickSeed } from './types/graphicStudio';
import type {
  CommerceAndAccountingSnapshot,
  ConciergeActionTarget,
  EngagementModel,
} from './types/enterpriseOps';
import type { BrandedFeedbackState, PlatformOpsSnapshot } from './types/platformOps';
import type { DealsAndLocationsSnapshot } from './types/dealsMaps';
import type { AiTemplateItem, OpsSuiteSnapshot } from './types/opsSuite';

const MEDIA_PACKAGES_STORAGE_KEY = 'mada_studio_media_packages_v1';
const GRAPHICS_STORAGE_KEY = 'eemp_studio_graphics_v1';
const SYNERGY_STORAGE_KEY = 'mada_studio_synergy_v1';
const MANUALS_STORAGE_KEY = 'mada_studio_manuals_v1';
const FUNNELS_STORAGE_KEY = 'mada_studio_funnels_v1';
const CRM_LEADS_STORAGE_KEY = 'mada_studio_crm_leads_v1';
const MULTI_CAMPAIGN_STORAGE_KEY = 'mada_studio_multi_campaign_v1';
const ADS_KITS_STORAGE_KEY = 'mada_studio_ads_kits_v1';
const LEARNING_HUBS_STORAGE_KEY = 'mada_studio_learning_hubs_v1';
const BRANDS_STORAGE_KEY = 'mada_studio_brands_v1';
const PORTAL_STORAGE_KEY = 'mada_studio_portal_v1';
const ADMIN_STORAGE_KEY = 'mada_studio_admin_v1';
const UI_LANG_STORAGE_KEY = 'mada_studio_ui_lang_v1';
const SURFACE_THEME_STORAGE_KEY = 'eemp_surface_theme_v3';
const ACCENT_THEME_STORAGE_KEY = 'eemp_accent_theme_v2';

const ACCENT_THEMES: { id: StudioAccentTheme; label: string; labelAr: string; swatch: string }[] = [
  { id: 'teal', label: 'Gulf Teal', labelAr: 'أخضر الخليج', swatch: '#0f766e' },
  { id: 'emerald', label: 'Desert Emerald', labelAr: 'زمردي صحراوي', swatch: '#047857' },
  { id: 'cobalt', label: 'Executive Cobalt', labelAr: 'أزرق تنفيذي', swatch: '#1d4ed8' },
  { id: 'amber', label: 'Saffron Gold', labelAr: 'ذهبي زعفراني', swatch: '#b45309' },
  { id: 'crimson', label: 'Ruby Executive', labelAr: 'ياقوتي ملكي', swatch: '#be123c' },
  { id: 'indigo', label: 'Royal Indigo', labelAr: 'نيلي ملكي', swatch: '#4338ca' },
  { id: 'forest', label: 'Cedar Forest', labelAr: 'أخضر الأرز', swatch: '#15803d' },
  { id: 'terracotta', label: 'Copper Clay', labelAr: 'نحاسي ترابي', swatch: '#c2410c' },
  { id: 'slate', label: 'Executive Slate', labelAr: 'رمادي فولاذي', swatch: '#334155' },
  { id: 'plum', label: 'Amethyst Velvet', labelAr: 'بنفسجي مخملي', swatch: '#7e22ce' },
];

const LEGACY_PORTFOLIO_SLUGS = new Set([
  'oxengl',
  'qat-world',
  'events-ye',
  'trading-ye',
  'spareparts-ye',
  'trucker-ye',
  'trucker-os',
]);

const AGENCY_STAFF_ROLES = new Set([
  'tenant_admin',
  'agency_admin',
  'workspace_admin',
  'owner',
  'sales_manager',
  'strategist',
  'designer',
  'super_admin',
]);

const DEFAULT_PORTAL_STATE: SalesClientPortalState = {
  clients: [
    {
      id: 'client_eemp_oxengl',
      tenantSlug: 'eemp',
      companyName: 'OxenGL Sovereign Cloud & ERP',
      contactName: 'OxenGL Growth Desk',
      email: 'marketing@oxengl.me',
      whatsapp: '+967771204500',
      city: "Sana'a & Riyadh",
      tier: 'enterprise',
      status: 'active',
      monthlyRetainerUsd: 3500,
      portalAccessCode: 'OXEN-4820',
      accountManager: 'EEMP Growth Desk',
      allowedModules: {
        marketingPlans: true,
        brandKit: true,
        mediaAssets: true,
        paidAds: true,
        invoices: true,
        learningAcademy: true,
      },
      notes: 'https://oxengl.me/ — Industrial ERP & Sovereign Cloud.',
      createdAtMs: Date.now() - 86400000 * 14,
      updatedAtMs: Date.now() - 86400000 * 2,
    },
    {
      id: 'client_eemp_qat_world',
      tenantSlug: 'eemp',
      companyName: 'Qat World (UAS Agri Platform)',
      contactName: 'Qat World Operations',
      email: 'marketing@qat.world',
      whatsapp: '+967771204501',
      city: "Sana'a",
      tier: 'growth',
      status: 'active',
      monthlyRetainerUsd: 1500,
      portalAccessCode: 'QATW-3102',
      accountManager: 'EEMP Growth Desk',
      allowedModules: {
        marketingPlans: true,
        brandKit: true,
        mediaAssets: true,
        paidAds: true,
        invoices: true,
        learningAcademy: true,
      },
      notes: 'https://qat.world/ — Agri-Commerce ERP & Supply Chain.',
      createdAtMs: Date.now() - 86400000 * 12,
      updatedAtMs: Date.now() - 86400000 * 2,
    },
    {
      id: 'client_eemp_events_ye',
      tenantSlug: 'eemp',
      companyName: 'EventLedger (Events YE)',
      contactName: 'EventLedger Team',
      email: 'marketing@events-ye.services',
      whatsapp: '+967771204502',
      city: "Sana'a & Aden",
      tier: 'growth',
      status: 'active',
      monthlyRetainerUsd: 1200,
      portalAccessCode: 'EVNT-5510',
      accountManager: 'EEMP Growth Desk',
      allowedModules: {
        marketingPlans: true,
        brandKit: true,
        mediaAssets: true,
        paidAds: true,
        invoices: true,
        learningAcademy: true,
      },
      notes: 'https://events-ye.services/ar — Venues, Weddings & Conferences SaaS.',
      createdAtMs: Date.now() - 86400000 * 11,
      updatedAtMs: Date.now() - 86400000 * 2,
    },
    {
      id: 'client_eemp_trading_ye',
      tenantSlug: 'eemp',
      companyName: 'Trading YE',
      contactName: 'Trading YE Commercial Desk',
      email: 'marketing@trading-ye.online',
      whatsapp: '+967771204503',
      city: "Sana'a & Aden",
      tier: 'growth',
      status: 'active',
      monthlyRetainerUsd: 1500,
      portalAccessCode: 'TRAD-7194',
      accountManager: 'EEMP Growth Desk',
      allowedModules: {
        marketingPlans: true,
        brandKit: true,
        mediaAssets: true,
        paidAds: true,
        invoices: true,
        learningAcademy: false,
      },
      notes: 'https://trading-ye.online/ — B2B Commercial Trading & Wholesale.',
      createdAtMs: Date.now() - 86400000 * 10,
      updatedAtMs: Date.now() - 86400000,
    },
    {
      id: 'client_eemp_spareparts_ye',
      tenantSlug: 'eemp',
      companyName: 'SpareParts YE',
      contactName: 'SpareParts YE Desk',
      email: 'marketing@spareparts-ye.online',
      whatsapp: '+967771204504',
      city: "Sana'a & Taiz",
      tier: 'growth',
      status: 'active',
      monthlyRetainerUsd: 1400,
      portalAccessCode: 'SPAR-6421',
      accountManager: 'EEMP Growth Desk',
      allowedModules: {
        marketingPlans: true,
        brandKit: true,
        mediaAssets: true,
        paidAds: true,
        invoices: true,
        learningAcademy: false,
      },
      notes: 'https://spareparts-ye.online/ — Automotive & Heavy Equipment Parts.',
      createdAtMs: Date.now() - 86400000 * 9,
      updatedAtMs: Date.now() - 86400000,
    },
    {
      id: 'client_eemp_trucker_ye',
      tenantSlug: 'eemp',
      companyName: 'Trucker YE',
      contactName: 'Trucker YE Dispatch',
      email: 'marketing@trucker-ye.online',
      whatsapp: '+967771204505',
      city: 'Aden & Hodeidah',
      tier: 'growth',
      status: 'active',
      monthlyRetainerUsd: 1600,
      portalAccessCode: 'TRCK-8219',
      accountManager: 'EEMP Growth Desk',
      allowedModules: {
        marketingPlans: true,
        brandKit: true,
        mediaAssets: true,
        paidAds: true,
        invoices: true,
        learningAcademy: false,
      },
      notes: 'https://trucker-ye.online/ — Freight Logistics & Trucking Dispatch.',
      createdAtMs: Date.now() - 86400000 * 8,
      updatedAtMs: Date.now() - 86400000,
    },
    {
      id: 'client_eemp_trucker_os',
      tenantSlug: 'eemp',
      companyName: 'Trucker os',
      contactName: 'Trucker OS Fleet Team',
      email: 'ops@trucker-ye.online',
      whatsapp: '+967771204506',
      city: 'Aden Port Corridor',
      tier: 'growth',
      status: 'active',
      monthlyRetainerUsd: 1600,
      portalAccessCode: 'TROS-9045',
      accountManager: 'EEMP Growth Desk',
      allowedModules: {
        marketingPlans: true,
        brandKit: true,
        mediaAssets: true,
        paidAds: true,
        invoices: true,
        learningAcademy: false,
      },
      notes: 'https://trucker-ye.online/ — Fleet OS & Cross-Border Logistics.',
      createdAtMs: Date.now() - 86400000 * 7,
      updatedAtMs: Date.now() - 86400000,
    },
    {
      id: 'client_eemp_redsea',
      tenantSlug: 'eemp',
      companyName: 'Red Sea Trade & Distribution',
      contactName: 'Faisal Al-Haddad',
      email: 'faisal@redseatrade.online',
      whatsapp: '+967733881120',
      city: 'Aden',
      tier: 'growth',
      status: 'active',
      monthlyRetainerUsd: 1650,
      portalAccessCode: 'REDS-7194',
      accountManager: 'EEMP Growth Desk',
      allowedModules: {
        marketingPlans: true,
        brandKit: true,
        mediaAssets: true,
        paidAds: true,
        invoices: true,
        learningAcademy: false,
      },
      notes: 'WhatsApp CTWA + Merchant onboarding funnel.',
      createdAtMs: Date.now() - 86400000 * 7,
      updatedAtMs: Date.now() - 86400000,
    },
  ],
  deliverables: [
    {
      id: 'deliv_seed_1',
      clientId: 'client_eemp_oxengl',
      tenantSlug: 'eemp',
      type: 'marketing_plan',
      titleEn: 'Q1 GCC & Yemen B2B Demand Plan',
      titleAr: 'خطة استقطاب الشركات في اليمن والخليج للربع الأول',
      summary: '90-day LinkedIn, Search & WhatsApp Business conversion architecture.',
      status: 'pending_review',
      clientComment: '',
      updatedAtMs: Date.now() - 86400000,
    },
  ],
  invoices: [
    {
      id: 'inv_seed_1',
      invoiceNumber: 'INV-2026-1041',
      clientId: 'client_eemp_oxengl',
      tenantSlug: 'eemp',
      title: 'Monthly Growth & Brand Retainer',
      amountUsd: 2400,
      dueDate: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
      status: 'paid',
      items: [
        { description: 'Bilingual Performance Marketing & Strategy', qty: 1, unitPriceUsd: 1500 },
        { description: 'Brand Identity Assets & AI Media Pack', qty: 1, unitPriceUsd: 900 },
      ],
      createdAtMs: Date.now() - 86400000 * 10,
    },
    {
      id: 'inv_seed_2',
      invoiceNumber: 'INV-2026-1042',
      clientId: 'client_eemp_redsea',
      tenantSlug: 'eemp',
      title: 'Merchant Acquisition & Ads Retainer',
      amountUsd: 1650,
      dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      status: 'sent',
      items: [{ description: 'Paid Ads & WhatsApp CTWA Funnel Management', qty: 1, unitPriceUsd: 1650 }],
      createdAtMs: Date.now() - 86400000 * 3,
    },
  ],
  tickets: [
    {
      id: 'tkt_seed_1',
      clientId: 'client_eemp_oxengl',
      tenantSlug: 'eemp',
      subject: 'Prepare Ramadan B2B Offer Letterhead & LinkedIn Creative',
      category: 'brand_creative',
      priority: 'high',
      status: 'in_progress',
      requesterName: 'Eng. Tariq Al-Mansoor',
      messages: [
        {
          sender: 'client',
          author: 'Eng. Tariq Al-Mansoor',
          body: 'Please prepare our bilingual letterhead and a 16:9 LinkedIn banner for the Q1 industrial offer.',
          atMs: Date.now() - 86400000,
        },
        {
          sender: 'agency',
          author: 'EEMP Growth Desk',
          body: 'In progress — we are generating the Brand Identity letterhead and AI banner now.',
          atMs: Date.now() - 43200000,
        },
      ],
      updatedAtMs: Date.now() - 43200000,
    },
  ],
};

const DEFAULT_ADMIN_SETTINGS: StudioAdminSettings = {
  studioNameEn: 'End-to-End Marketing Platform',
  studioNameAr: 'منصة التسويق المتكاملة',
  defaultCurrency: 'USD',
  defaultUiLanguage: 'en',
  defaultSurfaceTheme: 'light',
  defaultAccentTheme: 'teal',
  allowPasswordlessGuest: false,
  enablePaidVideoAi: true,
  enableWebhookAutoPublish: true,
  clientPortalWhiteLabel: true,
  rolePermissions: {
    super_admin: {
      generateAi: true,
      manageBrands: true,
      publishSocial: true,
      manageClientsBilling: true,
      accessAdminPanel: true,
    },
    marketing_strategist: {
      generateAi: true,
      manageBrands: true,
      publishSocial: true,
      manageClientsBilling: false,
      accessAdminPanel: false,
    },
    sales_manager: {
      generateAi: true,
      manageBrands: false,
      publishSocial: false,
      manageClientsBilling: true,
      accessAdminPanel: false,
    },
    brand_designer: {
      generateAi: true,
      manageBrands: true,
      publishSocial: true,
      manageClientsBilling: false,
      accessAdminPanel: false,
    },
    client_viewer: {
      generateAi: false,
      manageBrands: false,
      publishSocial: false,
      manageClientsBilling: false,
      accessAdminPanel: false,
    },
  },
  teamMembers: [
    {
      id: 'usr_super_admin',
      name: 'Studio Owner',
      email: 'admin@marketing-ye.online',
      role: 'super_admin',
      assignedTenants: ['*'],
      active: true,
      lastActiveMs: Date.now(),
    },
    {
      id: 'usr_strategist_1',
      name: 'Rami Al-Khatib',
      email: 'rami@marketing-ye.online',
      role: 'marketing_strategist',
      assignedTenants: ['*'],
      active: true,
      lastActiveMs: Date.now() - 3600000,
    },
    {
      id: 'usr_sales_1',
      name: 'Nadia Al-Saeed',
      email: 'nadia@marketing-ye.online',
      role: 'sales_manager',
      assignedTenants: ['*'],
      active: true,
      lastActiveMs: Date.now() - 7200000,
    },
  ],
  tenantConfigs: {},
  auditLogs: [
    {
      id: 'aud_init',
      timestampMs: Date.now(),
      actor: 'System',
      role: 'super_admin',
      tenantSlug: 'all',
      action: 'studio.initialized',
      details:
        'End-to-End Marketing Platform (EEMP) — Brand Studio, Client Portal, and Admin Console ready.',
      severity: 'info',
    },
  ],
  landingPageConfig: DEFAULT_LANDING_CONFIG,
  brandSettings: DEFAULT_EEMP_BRAND_SETTINGS,
  adminProfile: DEFAULT_ADMIN_PROFILE,
};

function loadStoredRecord<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, T>) : {};
  } catch {
    return {};
  }
}

function loadStoredLeads(): MarketingLead[] {
  try {
    const raw = localStorage.getItem(CRM_LEADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MarketingLead[]) : [];
  } catch {
    return [];
  }
}

function loadStoredGraphics(): GeneratedGraphicAsset[] {
  try {
    const raw = localStorage.getItem(GRAPHICS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GeneratedGraphicAsset[]) : [];
  } catch {
    return [];
  }
}

const LEGACY_EN_STUDIO_RE = /Marketing\s+Custom\s+Studio/gi;
const LEGACY_AR_STUDIO_RE = /استوديو\s+التسويق\s+المخصص/g;
const LEGACY_SHORT_RE = new RegExp(`\\bM${'C'}S\\b`, 'g');

function scrubLegacyBrandString(input: string): string {
  return input
    .replace(LEGACY_EN_STUDIO_RE, 'End-to-End Marketing Platform')
    .replace(LEGACY_AR_STUDIO_RE, 'منصة التسويق المتكاملة')
    .replace(/من\s+استوديو\s+تسويق\s+مخصص/g, 'من منصة التسويق المتكاملة')
    .replace(/يجمع\s+منصة\s+التسويق\s+المتكاملة/g, 'تجمع منصة التسويق المتكاملة')
    .replace(/one\s+custom\s+studio/gi, 'one end-to-end platform')
    .replace(LEGACY_SHORT_RE, 'EEMP');
}

function scrubLegacyBrandDeep<T>(value: T): T {
  if (typeof value === 'string') {
    return scrubLegacyBrandString(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubLegacyBrandDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = scrubLegacyBrandDeep(v);
    }
    return out as T;
  }
  return value;
}

(function scrubAllCachedStudioStorageOnce() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const keys = [
    MEDIA_PACKAGES_STORAGE_KEY,
    GRAPHICS_STORAGE_KEY,
    SYNERGY_STORAGE_KEY,
    MANUALS_STORAGE_KEY,
    FUNNELS_STORAGE_KEY,
    CRM_LEADS_STORAGE_KEY,
    MULTI_CAMPAIGN_STORAGE_KEY,
    ADS_KITS_STORAGE_KEY,
    LEARNING_HUBS_STORAGE_KEY,
    BRANDS_STORAGE_KEY,
    PORTAL_STORAGE_KEY,
    ADMIN_STORAGE_KEY,
  ];
  for (const key of keys) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const scrubbed = scrubLegacyBrandString(raw);
      if (scrubbed !== raw) {
        window.localStorage.setItem(key, scrubbed);
      }
    } catch {
      // ignore storage access errors
    }
  }
})();

const EMPTY_PORTAL_STATE: SalesClientPortalState = {
  clients: [],
  deliverables: [],
  invoices: [],
  tickets: [],
};

function detectHostWorkspaceSlug(): string | null {
  if (typeof window === 'undefined') return null;
  return resolveTenantSlugFromHostname(window.location.hostname || '', []);
}

function loadStoredPortalState(): SalesClientPortalState {
  const hostSlug = detectHostWorkspaceSlug();
  const isDedicatedAgencyHost = Boolean(hostSlug && hostSlug !== 'eemp');
  try {
    const raw = localStorage.getItem(PORTAL_STORAGE_KEY);
    if (!raw) {
      return isDedicatedAgencyHost ? EMPTY_PORTAL_STATE : DEFAULT_PORTAL_STATE;
    }
    const parsed = scrubLegacyBrandDeep(JSON.parse(raw)) as SalesClientPortalState;
    if (parsed && Array.isArray(parsed.clients)) {
      if (isDedicatedAgencyHost && hostSlug) {
        // Strict isolation: NEVER seed or retain EEMP-owned clients on an independent <slug> agency host
        return {
          clients: parsed.clients.filter((c) => (c.tenantSlug || '').trim().toLowerCase() === hostSlug),
          deliverables: Array.isArray(parsed.deliverables)
            ? parsed.deliverables.filter((d) => (d.tenantSlug || '').trim().toLowerCase() === hostSlug)
            : [],
          invoices: Array.isArray(parsed.invoices)
            ? parsed.invoices.filter((inv) => (inv.tenantSlug || '').trim().toLowerCase() === hostSlug)
            : [],
          tickets: Array.isArray(parsed.tickets)
            ? parsed.tickets.filter((tk) => (tk.tenantSlug || '').trim().toLowerCase() === hostSlug)
            : [],
        };
      }
      // Non-destructively migrate legacy portfolio slugs under EEMP's customer directory (root/EEMP host only)
      const normalizeSlug = (s: string) =>
        LEGACY_PORTFOLIO_SLUGS.has((s || '').toLowerCase()) ? 'eemp' : s || 'eemp';
      const normalizedClients = parsed.clients.map((c) => ({
        ...c,
        tenantSlug: normalizeSlug(c.tenantSlug),
      }));
      const existingEmails = new Set(normalizedClients.map((c) => (c.email || '').toLowerCase()));
      for (const migrated of DEFAULT_PORTAL_STATE.clients) {
        if (!existingEmails.has(migrated.email.toLowerCase())) {
          normalizedClients.push(migrated);
        }
      }
      const nextState: SalesClientPortalState = {
        clients: normalizedClients,
        deliverables: Array.isArray(parsed.deliverables)
          ? parsed.deliverables.map((d) => ({ ...d, tenantSlug: normalizeSlug(d.tenantSlug) }))
          : DEFAULT_PORTAL_STATE.deliverables,
        invoices: Array.isArray(parsed.invoices)
          ? parsed.invoices.map((inv) => ({ ...inv, tenantSlug: normalizeSlug(inv.tenantSlug) }))
          : DEFAULT_PORTAL_STATE.invoices,
        tickets: Array.isArray(parsed.tickets)
          ? parsed.tickets.map((tk) => ({ ...tk, tenantSlug: normalizeSlug(tk.tenantSlug) }))
          : DEFAULT_PORTAL_STATE.tickets,
      };
      const cleaned = JSON.stringify(nextState);
      if (cleaned !== raw) {
        try {
          localStorage.setItem(PORTAL_STORAGE_KEY, cleaned);
        } catch {
          // ignore storage write errors
        }
      }
      return nextState;
    }
    return isDedicatedAgencyHost ? EMPTY_PORTAL_STATE : DEFAULT_PORTAL_STATE;
  } catch {
    return isDedicatedAgencyHost ? EMPTY_PORTAL_STATE : DEFAULT_PORTAL_STATE;
  }
}

function loadStoredAdminSettings(): StudioAdminSettings {
  try {
    const raw = localStorage.getItem(ADMIN_STORAGE_KEY);
    if (!raw) return DEFAULT_ADMIN_SETTINGS;
    const parsed = scrubLegacyBrandDeep(JSON.parse(raw));
    if (parsed && typeof parsed === 'object' && parsed.rolePermissions) {
      const storedLanding = parsed.landingPageConfig || {};
      const legacyEnNames = new Set([
        'Mada Studio',
        'End-to-End Marketing Platform (EEMP)',
      ]);
      const legacyArNames = new Set([
        'استوديو مدى',
        'منصة التسويق المتكاملة (EEMP)',
      ]);
      const migratedStudioEn =
        !parsed.studioNameEn || legacyEnNames.has(parsed.studioNameEn)
          ? DEFAULT_ADMIN_SETTINGS.studioNameEn
          : parsed.studioNameEn;
      const migratedStudioAr =
        !parsed.studioNameAr || legacyArNames.has(parsed.studioNameAr)
          ? DEFAULT_ADMIN_SETTINGS.studioNameAr
          : parsed.studioNameAr;
      const migratedContactEmail =
        storedLanding.contactEmail === 'sales@mada-studio.online' ||
          storedLanding.contactEmail === 'sales@eemp-studio.online'
          ? DEFAULT_LANDING_CONFIG.contactEmail
          : storedLanding.contactEmail || DEFAULT_LANDING_CONFIG.contactEmail;
      const storedBrand = parsed.brandSettings || {};
      const migratedBrandNameEn =
        !storedBrand.brandNameEn || legacyEnNames.has(storedBrand.brandNameEn)
          ? DEFAULT_EEMP_BRAND_SETTINGS.brandNameEn
          : storedBrand.brandNameEn;
      const migratedBrandNameAr =
        !storedBrand.brandNameAr || legacyArNames.has(storedBrand.brandNameAr)
          ? DEFAULT_EEMP_BRAND_SETTINGS.brandNameAr
          : storedBrand.brandNameAr;
      const migratedShortCode =
        !storedBrand.shortCode || storedBrand.shortCode === 'EEMP'
          ? DEFAULT_EEMP_BRAND_SETTINGS.shortCode
          : storedBrand.shortCode;
      const storedAdminProfile = parsed.adminProfile || {};
      const nextSettings: StudioAdminSettings = {
        ...DEFAULT_ADMIN_SETTINGS,
        ...parsed,
        allowPasswordlessGuest: false,
        studioNameEn: migratedStudioEn,
        studioNameAr: migratedStudioAr,
        landingPageConfig: {
          ...DEFAULT_LANDING_CONFIG,
          ...storedLanding,
          contactEmail: migratedContactEmail,
          salesTiers:
            Array.isArray(storedLanding.salesTiers) && storedLanding.salesTiers.length > 0
              ? storedLanding.salesTiers
              : DEFAULT_LANDING_CONFIG.salesTiers,
        },
        brandSettings: {
          ...DEFAULT_EEMP_BRAND_SETTINGS,
          ...storedBrand,
          brandNameEn: migratedBrandNameEn,
          brandNameAr: migratedBrandNameAr,
          shortCode: migratedShortCode,
          primaryColorHex: '#0f766e',
          secondaryColorHex: '#0f172a',
        },
        adminProfile: {
          ...DEFAULT_ADMIN_PROFILE,
          ...storedAdminProfile,
        },
      };
      const cleaned = JSON.stringify(nextSettings);
      if (cleaned !== raw) {
        try {
          localStorage.setItem(ADMIN_STORAGE_KEY, cleaned);
        } catch {
          // ignore storage write errors
        }
      }
      return nextSettings;
    }
    return DEFAULT_ADMIN_SETTINGS;
  } catch {
    return DEFAULT_ADMIN_SETTINGS;
  }
}

function loadStoredUiLanguage(): UiLanguage {
  try {
    const raw = localStorage.getItem(UI_LANG_STORAGE_KEY);
    return raw === 'ar' ? 'ar' : 'en';
  } catch {
    return 'en';
  }
}

function loadStoredSurfaceTheme(): StudioSurfaceTheme {
  try {
    const raw = localStorage.getItem(SURFACE_THEME_STORAGE_KEY);
    return raw === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function loadStoredAccentTheme(): StudioAccentTheme {
  return 'teal';
}

function loadStoredSynergy(): PortfolioSynergyReport | null {
  try {
    const raw = localStorage.getItem(SYNERGY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as PortfolioSynergyReport) : null;
  } catch {
    return null;
  }
}

interface ActiveDraftPlan {
  id: string | null;
  productionSlug: string;
  productionNameEn: string;
  productionNameAr: string;
  productionUrl: string;
  titleEn: string;
  titleAr: string;
  campaignGoal: CampaignGoal;
  monthlyBudgetUsd: number;
  timeframeDays: number;
  targetMarkets: string[];
  status: PlanStatus;
  notes: string;
  liveAudit: LiveSiteAudit;
  planContent: MarketingPlanContent;
}

const PUBLIC_OR_AUTH_VIEWS = new Set<WorkspaceViewId>(['home', 'tenantHome', 'clientAuth']);
const VALID_PERSISTED_WORKSPACE_VIEWS = new Set<WorkspaceViewId>([
  'overview',
  'e2ePlatform',
  'directAgency',
  'idControlHub',
  'studio',
  'graphics',
  'brand',
  'campaigns',
  'media',
  'funnel',
  'portal',
  'learning',
  'manual',
  'library',
  'admin',
  'concierge',
  'domains',
  'commerce',
  'accounting',
  'commsInfra',
  'docsCycle',
  'tenantUsers',
  'proposalsHub',
  'locationsMap',
  'analyticsHub',
  'historyHub',
  'backupsHub',
  'templatesHub',
]);

function workspaceViewStorageKey(): string {
  if (typeof window === 'undefined') return 'eemp_active_view_v1';
  return `eemp_active_view_v1:${window.location.hostname.toLowerCase()}`;
}

function loadPersistedWorkspaceView(allowAdmin: boolean): WorkspaceViewId | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(workspaceViewStorageKey()) as WorkspaceViewId | null;
    if (!raw || PUBLIC_OR_AUTH_VIEWS.has(raw) || !VALID_PERSISTED_WORKSPACE_VIEWS.has(raw)) {
      return null;
    }
    if (raw === 'admin' && !allowAdmin) return 'overview';
    return raw;
  } catch {
    return null;
  }
}

function savePersistedWorkspaceView(view: WorkspaceViewId | null): void {
  if (typeof window === 'undefined') return;
  try {
    const key = workspaceViewStorageKey();
    if (!view || PUBLIC_OR_AUTH_VIEWS.has(view) || !VALID_PERSISTED_WORKSPACE_VIEWS.has(view)) {
      sessionStorage.removeItem(key);
      return;
    }
    sessionStorage.setItem(key, view);
  } catch {
    // ignore storage errors
  }
}

function AppContent() {
  const actionFeedback = useActionFeedback();
  const [authReady, setAuthReady] = useState<boolean>(() => !hasStoredPlatformSessionHint());
  const authHydrating = !authReady;
  const [user, setUser] = useState<PlatformUser | null>(null);
  const [platformSessionToken, setPlatformSessionToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);
  const isSuperAdmin = isPlatformSuperAdminUser(user);

  const [uiLang, setUiLang] = useState<UiLanguage>(() => loadStoredUiLanguage());
  const [viewMode, setViewMode] = useState<ViewLanguageMode>(() => loadLocalViewMode());
  const [surfaceTheme, setSurfaceTheme] = useState<StudioSurfaceTheme>(() =>
    loadStoredSurfaceTheme()
  );
  const [accentTheme, setAccentTheme] = useState<StudioAccentTheme>(() => loadStoredAccentTheme());
  const [adminSettings, setAdminSettings] = useState<StudioAdminSettings>(() =>
    loadStoredAdminSettings()
  );
  // Client Portal & Admin Vault sessions kept strictly in React memory (never localStorage)
  const [clientUser, setClientUser] = useState<PortalRegisteredUser | null>(null);
  const [clientToken, setClientToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [portalInitialTab, setPortalInitialTab] = useState<'login' | 'register' | 'register_tenant' | 'reset'>('login');
  const [isTenantPortalScoped, setIsTenantPortalScoped] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const initial = parseWorkspaceUrlTarget(
      window.location.pathname,
      window.location.hash,
      DEFAULT_PRODUCTIONS.map((p) => p.slug),
      window.location.hostname,
      DEFAULT_PRODUCTIONS
    );
    return Boolean(initial?.tenantSlug);
  });
  const [guidedBarDismissed, setGuidedBarDismissed] = useState(false);
  const [onboardingWizardOpen, setOnboardingWizardOpen] = useState(false);
  const [billingModalOpen, setBillingModalOpen] = useState(false);
  const [billingModalInitialTab, setBillingModalInitialTab] = useState<'subscription' | 'credits' | 'client_invoices' | undefined>(undefined);
  const [billingGateMessage, setBillingGateMessage] = useState<string | null>(null);
  const openBillingGateModal = useCallback((message: string) => {
    setBrandedFeedback(null);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('eemp:billing-402'));
    }
    setBillingGateMessage(message);
    setBillingModalInitialTab('credits');
    setBillingModalOpen(true);
  }, []);
  const isDirectCustomerSession =
    !isSuperAdmin &&
    Boolean(clientUser && clientToken) &&
    !AGENCY_STAFF_ROLES.has((clientUser?.role || '').trim().toLowerCase());

  const initialUrlTarget = useMemo(() => {
    if (typeof window === 'undefined') return null;
    return parseWorkspaceUrlTarget(
      window.location.pathname,
      window.location.hash,
      DEFAULT_PRODUCTIONS.map((p) => p.slug),
      window.location.hostname,
      DEFAULT_PRODUCTIONS
    );
  }, []);

  const [pendingAuthTarget, setPendingAuthTarget] = useState<{
    view: WorkspaceViewId;
    tenantSlug?: string;
    graphicSeed?: GraphicQuickSeed;
  } | null>(() => {
    if (initialUrlTarget && !PUBLIC_WORKSPACE_VIEWS.has(initialUrlTarget.view)) {
      return { view: initialUrlTarget.view, tenantSlug: initialUrlTarget.tenantSlug };
    }
    return null;
  });

  const [commsFocus, setCommsFocus] = useState<{ threadId: string; customerId: string; nonce: number } | null>(null);
  const [workspaceView, setWorkspaceView] = useState<WorkspaceViewId>(() => {
    const initialHostSlug = detectHostWorkspaceSlug();
    const isIsolatedHost = Boolean(initialHostSlug && initialHostSlug !== 'eemp');
    if (!initialUrlTarget) return isIsolatedHost ? 'tenantHome' : 'home';
    if (initialUrlTarget.view === 'tenantHome') return 'tenantHome';
    if (initialUrlTarget.view === 'home' && isIsolatedHost) return 'tenantHome';
    // Never open internal control panels or workspaces before valid authentication
    return 'clientAuth';
  });
  const workspaceViewRef = useRef<WorkspaceViewId>(workspaceView);
  workspaceViewRef.current = workspaceView;
  const pendingAuthTargetRef = useRef(pendingAuthTarget);
  pendingAuthTargetRef.current = pendingAuthTarget;
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [dealsSnapshot, setDealsSnapshot] = useState<DealsAndLocationsSnapshot>(() => ({
    proposals: [],
    messages: [],
    contracts: [],
    locations: [],
    updatedAtMs: Date.now(),
  }));
  const [opsSnapshot, setOpsSnapshot] = useState<OpsSuiteSnapshot>(() => ({
    analytics: {
      totalViews: 0,
      uniqueVisitors: 0,
      avgDurationSec: 0,
      conversionRatePct: 0,
      totalConversions: 0,
      arabicSharePct: 0,
      dailySeries: [],
      byTenant: [],
      topPages: [],
      byDevice: [],
      byCountry: [],
      byReferrer: [],
      byVisitorType: [],
      recentEvents: [],
    },
    history: [],
    backups: [],
    backupPolicies: [],
    templates: [],
    cleanerMeta: {
      retentionDays: 7,
      lastSweepAt: new Date().toISOString(),
      totalPurgedLastSweep: 0,
    },
    updatedAtMs: Date.now(),
  }));
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [conciergeDrawerOpen, setConciergeDrawerOpen] = useState(false);
  const [commerceInitialModel, setCommerceInitialModel] = useState<EngagementModel>('saas');
  const { runGuarded } = useActionGuard();
  const [brandedFeedback, setBrandedFeedback] = useState<BrandedFeedbackState | null>(null);
  const [glassEnabled, setGlassEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('eemp_glass_enabled_v1') !== 'false';
    } catch {
      return true;
    }
  });
  const [glassOpacity, setGlassOpacity] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem('eemp_glass_opacity_v1'));
      return Number.isFinite(n) && n >= 48 && n <= 96 ? n : 78;
    } catch {
      return 78;
    }
  });
  const [auroraPalette, setAuroraPalette] = useState<StudioAuroraPalette>(() => {
    try {
      const stored = localStorage.getItem('eemp_aurora_palette_v1');
      if (
        stored === 'prism_aurora' ||
        stored === 'ocean_emerald' ||
        stored === 'sunset_silk' ||
        stored === 'royal_nebula' ||
        stored === 'gold_obsidian' ||
        stored === 'crimson_cobalt'
      ) {
        return stored;
      }
      return 'prism_aurora';
    } catch {
      return 'prism_aurora';
    }
  });
  const [auroraMotion, setAuroraMotion] = useState<boolean>(() => {
    try {
      return localStorage.getItem('eemp_aurora_motion_v1') !== 'false';
    } catch {
      return true;
    }
  });
  const [eempLightLineMode, setEempLightLineMode] = useState<StudioLightLineMode>(() => {
    try {
      const stored = localStorage.getItem('eemp_light_line_mode_v2');
      if (
        stored === 'off' ||
        stored === 'hover_spotlight' ||
        stored === 'cycle_hover' ||
        stored === 'cycle_always'
      ) {
        return stored;
      }
      return 'cycle_hover';
    } catch {
      return 'cycle_hover';
    }
  });
  const [tenantLightLineOverrides, setTenantLightLineOverrides] = useState<
    Record<string, TenantLightLineSetting>
  >(() => {
    try {
      const raw = localStorage.getItem('eemp_tenant_light_line_v1');
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object'
        ? (parsed as Record<string, TenantLightLineSetting>)
        : {};
    } catch {
      return {};
    }
  });
  const [commerceLoadError, setCommerceLoadError] = useState<string | null>(null);
  const [commerceSnapshot, setCommerceSnapshot] = useState<CommerceAndAccountingSnapshot>(() => ({
    rootDomain: 'marketing-ye.online',
    defaultTaxRatePercent: 15,
    paymentMethods: DEFAULT_PAYMENT_METHODS,
    domains: [],
    subscriptions: [],
    oneTimeProjects: [],
    chartOfAccounts: DEFAULT_CHART_OF_ACCOUNTS,
    invoices: [],
    journalEntries: [],
    expenses: [],
    updatedAtMs: Date.now(),
  }));
  const [platformSnapshot, setPlatformSnapshot] = useState<PlatformOpsSnapshot>(() => ({
    production: {
      productionDomain: 'marketing-ye.online',
      productionUrl: 'https://marketing-ye.online',
      inboundWebhookBase: 'https://webhooks.marketing-ye.online',
      subdomains: [
        {
          hostname: 'app.marketing-ye.online',
          roleEn: 'Core SaaS Studio & Agency Workspaces',
          roleAr: 'منصة الاستوديو ومساحات المنشآت',
          ssl: 'TLS 1.3 Active',
        },
        {
          hostname: 'api.marketing-ye.online',
          roleEn: 'REST API, AI Concierge & Auth Gateway',
          roleAr: 'واجهة البرمجة وخدمة العملاء الذكية',
          ssl: 'TLS 1.3 Active',
        },
        {
          hostname: 'portal.marketing-ye.online',
          roleEn: 'White-Label Client & Sales Portal',
          roleAr: 'بوابة العملاء والمبيعات البيضاء',
          ssl: 'TLS 1.3 Active',
        },
        {
          hostname: 'webhooks.marketing-ye.online',
          roleEn: 'HMAC Webhook & Channel Callback Ingress',
          roleAr: 'استقبال وإرسال الويب هوك وقنوات التواصل',
          ssl: 'TLS 1.3 Active',
        },
        {
          hostname: 'cdn.marketing-ye.online',
          roleEn: 'Brand Assets, PDF/Excel & Media Delivery',
          roleAr: 'توزيع الهوية والملفات والوسائط',
          ssl: 'TLS 1.3 Active',
        },
        {
          hostname: 'docs.marketing-ye.online',
          roleEn: 'Public Academy, Manuals & Visitor Guider',
          roleAr: 'الأكاديمية العامة وأدلة الاستخدام',
          ssl: 'TLS 1.3 Active',
        },
      ],
      databaseEngine: 'PostgreSQL (Cloud SQL)',
      isolationStrategy: 'Dedicated per-tenant schema + tenant-scoped tables',
    },
    tenants: [],
    users: [],
    channels: [],
    messages: [],
    webhooks: [],
    deliveries: [],
    documents: [],
  }));
  const [savedGraphics, setSavedGraphics] = useState<GeneratedGraphicAsset[]>(() =>
    loadStoredGraphics()
  );
  const [pendingGraphicSeed, setPendingGraphicSeed] = useState<GraphicQuickSeed | null>(null);
  const [brandsBySlug, setBrandsBySlug] = useState<Record<string, TenantBrandIdentity>>(() =>
    loadStoredRecord<TenantBrandIdentity>(BRANDS_STORAGE_KEY)
  );
  const [portalState, setPortalState] = useState<SalesClientPortalState>(() =>
    loadStoredPortalState()
  );
  const [mediaPackagesBySlug, setMediaPackagesBySlug] = useState<
    Record<string, MediaMarketingPackage>
  >(() => loadStoredRecord<MediaMarketingPackage>(MEDIA_PACKAGES_STORAGE_KEY));
  const [manualsBySlug, setManualsBySlug] = useState<Record<string, GeneratedUserManual>>(() =>
    loadStoredRecord<GeneratedUserManual>(MANUALS_STORAGE_KEY)
  );
  const [funnelKitsBySlug, setFunnelKitsBySlug] = useState<Record<string, GeneratedFunnelKit>>(() =>
    loadStoredRecord<GeneratedFunnelKit>(FUNNELS_STORAGE_KEY)
  );
  const [adsKitsBySlug, setAdsKitsBySlug] = useState<Record<string, GeneratedPaidAdsKit>>(() =>
    loadStoredRecord<GeneratedPaidAdsKit>(ADS_KITS_STORAGE_KEY)
  );
  const [learningHubsBySlug, setLearningHubsBySlug] = useState<
    Record<string, GeneratedLearningHub>
  >(() => loadStoredRecord<GeneratedLearningHub>(LEARNING_HUBS_STORAGE_KEY));
  const [multiCampaignPlan, setMultiCampaignPlan] = useState<GeneratedMultiCampaignPlan | null>(
    () => {
      try {
        const raw = localStorage.getItem(MULTI_CAMPAIGN_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object'
          ? (parsed as GeneratedMultiCampaignPlan)
          : null;
      } catch {
        return null;
      }
    }
  );
  const [crmLeads, setCrmLeads] = useState<MarketingLead[]>(() => loadStoredLeads());
  const [synergyReport, setSynergyReport] = useState<PortfolioSynergyReport | null>(() =>
    loadStoredSynergy()
  );
  const [isBatchAuditing, setIsBatchAuditing] = useState(false);
  const t = UI_STRINGS[uiLang];
  const activeBrandSettings = adminSettings.brandSettings || DEFAULT_EEMP_BRAND_SETTINGS;
  const activeAdminProfile = adminSettings.adminProfile || DEFAULT_ADMIN_PROFILE;
  const studioBrandLabel =
    uiLang === 'ar'
      ? activeBrandSettings.brandNameAr || adminSettings.studioNameAr || t.appName
      : activeBrandSettings.brandNameEn || adminSettings.studioNameEn || t.appName;
  const [addModalOpen, setAddModalOpen] = useState(false);

  const hostWorkspaceSlug = useMemo(() => detectHostWorkspaceSlug(), []);
  const [liveAgencyBrand, setLiveAgencyBrand] = useState<{
    tenantSlug?: string;
    nameEn?: string;
    nameAr?: string;
    taglineEn?: string;
    taglineAr?: string;
    logoDataUrl?: string;
    primaryColor?: string;
    accentColor?: string;
    footerCopyrightEn?: string;
    footerCopyrightAr?: string;
    whatsapp?: string;
    email?: string;
  } | null>(null);
  const [backendWorkspaceCustomers, setBackendWorkspaceCustomers] = useState<PortalClientAccount[]>([]);

  const [registeredTenants, setRegisteredTenants] = useState<ProductionProfile[]>([]);
  const [customProductions, setCustomProductions] = useState<ProductionProfile[]>([]);
  const [savedPlans, setSavedPlans] = useState<SavedMarketingPlan[]>([]);
  const [loadingCloudData, setLoadingCloudData] = useState(false);

  const refreshRegisteredTenants = useCallback(() => {
    fetch('/api/tenants')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.tenants)) return;
        const normalized: ProductionProfile[] = data.tenants
          .filter((item: unknown): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item: Record<string, unknown>) => ({
            slug: String(item.slug || '').trim().toLowerCase(),
            nameEn: String(item.nameEn || item.slug || 'Workspace'),
            nameAr: String(item.nameAr || item.nameEn || item.slug || 'منشأة'),
            url: String(
              item.url ||
              (item.customDomain
                ? `https://${item.customDomain}/`
                : `https://${item.slug}.marketing-ye.online/`)
            ),
            customDomain: String(item.customDomain || ''),
            subdomain: String(item.subdomain || ''),
            dbName: typeof item.dbName === 'string' ? item.dbName : undefined,
            dbStatus: typeof item.dbStatus === 'string' ? item.dbStatus : 'isolated_db',
            isPlatformTenant: Boolean(item.isPlatformTenant),
            sectorEn: String(item.sectorEn || 'Marketing Agency'),
            sectorAr: String(item.sectorAr || 'شركة تسويق'),
            summaryEn: String(item.summaryEn || ''),
            summaryAr: String(item.summaryAr || ''),
            defaultBudgetUsd: Number(item.defaultBudgetUsd) || 1500,
            targetMarkets: Array.isArray(item.targetMarkets)
              ? item.targetMarkets.map((m) => String(m)).filter(Boolean)
              : ['MENA'],
          }))
          .filter((t: ProductionProfile) => Boolean(t.slug));
        if (normalized.length > 0) {
          setRegisteredTenants(normalized);
        }
      })
      .catch(() => {
        // Fallback to DEFAULT_PRODUCTIONS cleanly
      });
  }, []);

  // Hydrate registered marketing company (<slug>) tenants from backend PostgreSQL registry
  useEffect(() => {
    refreshRegisteredTenants();
  }, [refreshRegisteredTenants]);

  const allProductions = useMemo(() => {
    const isDedicatedNonEempHost = Boolean(
      !isSuperAdmin && hostWorkspaceSlug && hostWorkspaceSlug !== 'eemp'
    );
    const bySlug = new Map<string, ProductionProfile>();
    if (!isDedicatedNonEempHost) {
      for (const p of DEFAULT_PRODUCTIONS) {
        bySlug.set(p.slug, p);
      }
    }
    for (const p of registeredTenants) {
      if (isDedicatedNonEempHost && p.slug !== hostWorkspaceSlug) continue;
      const existing = bySlug.get(p.slug);
      bySlug.set(p.slug, existing ? { ...existing, ...p } : p);
    }
    for (const p of customProductions) {
      if (isDedicatedNonEempHost && p.slug !== hostWorkspaceSlug) continue;
      if (!bySlug.has(p.slug)) {
        bySlug.set(p.slug, p);
      }
    }
    if (isDedicatedNonEempHost && hostWorkspaceSlug && !bySlug.has(hostWorkspaceSlug)) {
      bySlug.set(hostWorkspaceSlug, {
        slug: hostWorkspaceSlug,
        nameEn: liveAgencyBrand?.nameEn || hostWorkspaceSlug,
        nameAr: liveAgencyBrand?.nameAr || hostWorkspaceSlug,
        url: `https://${hostWorkspaceSlug}.marketing-ye.online/`,
        customDomain: '',
        subdomain: `${hostWorkspaceSlug}.marketing-ye.online`,
        dbStatus: 'isolated_db',
        isPlatformTenant: false,
        sectorEn: 'Marketing Agency',
        sectorAr: 'وكالة تسويق',
        summaryEn: '',
        summaryAr: '',
        defaultBudgetUsd: 1500,
        targetMarkets: ['MENA'],
      });
    }
    const list = Array.from(bySlug.values());
    list.sort((a, b) => {
      if (a.slug === 'eemp') return -1;
      if (b.slug === 'eemp') return 1;
      return 0;
    });
    return list;
  }, [registeredTenants, customProductions, isSuperAdmin, hostWorkspaceSlug, liveAgencyBrand?.nameEn, liveAgencyBrand?.nameAr]);

  // Strict authentication & tenant-to-account binding
  const isPlatformVerifiedUser = Boolean(user && !user.isAnonymous && user.email);
  const isClientAuthenticated = Boolean(clientUser && clientToken);

  const platformBoundTenantSlug = useMemo<string | null>(() => {
    if (!isPlatformVerifiedUser || isSuperAdmin || !user?.email) return null;
    const emailLower = user.email.trim().toLowerCase();
    const matchedClient = portalState.clients.find(
      (c) => c.email.trim().toLowerCase() === emailLower && c.status !== 'paused'
    );
    if (matchedClient?.tenantSlug) {
      return matchedClient.tenantSlug.trim().toLowerCase();
    }
    const matchedMember = adminSettings.teamMembers.find(
      (m) => m.active && m.email.trim().toLowerCase() === emailLower
    );
    if (matchedMember) {
      const specificTenant = matchedMember.assignedTenants.find((t) => t && t !== '*');
      if (specificTenant) {
        return specificTenant.trim().toLowerCase();
      }
    }
    return null;
  }, [isPlatformVerifiedUser, isSuperAdmin, user?.email, portalState.clients, adminSettings.teamMembers]);

  const lockedTenantSlug = useMemo<string | null>(() => {
    if (isSuperAdmin) return null;
    if (isClientAuthenticated && clientUser?.tenantSlug) {
      return clientUser.tenantSlug.trim().toLowerCase();
    }
    return platformBoundTenantSlug;
  }, [isSuperAdmin, isClientAuthenticated, clientUser?.tenantSlug, platformBoundTenantSlug]);

  const isWorkspaceAuthenticated =
    isSuperAdmin || isClientAuthenticated || Boolean(platformBoundTenantSlug);
  const isUnauthorizedPlatformUser =
    isPlatformVerifiedUser && !isSuperAdmin && !isClientAuthenticated && !platformBoundTenantSlug;
  const isSessionActive = isWorkspaceAuthenticated;
  const canSwitchTenants = false;
  const [profileDrawerOpen, setProfileDrawerOpen] = useState(false);
  const [profileDrawerInitialTab, setProfileDrawerInitialTab] = useState<'identity' | 'brand' | 'preferences' | 'security'>('identity');

  const accessibleProductions = useMemo(() => {
    if (isSuperAdmin) return allProductions;
    if (!lockedTenantSlug) return [];
    const matched = allProductions.filter((p) => p.slug === lockedTenantSlug);
    return matched.length > 0 ? matched : [];
  }, [isSuperAdmin, allProductions, lockedTenantSlug]);

  const [selectedSlug, setSelectedSlug] = useState<string>(
    () => initialUrlTarget?.tenantSlug || hostWorkspaceSlug || DEFAULT_PRODUCTIONS[0].slug
  );

  const selectedProduction = useMemo(() => {
    if (isWorkspaceAuthenticated && !isSuperAdmin && lockedTenantSlug) {
      const bound = allProductions.find((p) => p.slug === lockedTenantSlug);
      if (bound) return bound;
    }
    return allProductions.find((p) => p.slug === selectedSlug) || allProductions[0];
  }, [allProductions, selectedSlug, isWorkspaceAuthenticated, isSuperAdmin, lockedTenantSlug]);

  // White-label agency branding override for every non-EEMP <slug> workspace (e.g. auslob.marketing-ye.online)
  const isolatedAgencySlug = useMemo<string | null>(() => {
    if (isSuperAdmin) return null;
    const candidate = (
      lockedTenantSlug ||
      hostWorkspaceSlug ||
      (selectedProduction?.slug && selectedProduction.slug !== 'eemp' ? selectedProduction.slug : null)
    );
    return candidate && candidate !== 'eemp' ? candidate.trim().toLowerCase() : null;
  }, [isSuperAdmin, lockedTenantSlug, hostWorkspaceSlug, selectedProduction?.slug]);

  const isIsolatedAgencyContext = Boolean(isolatedAgencySlug);
  const activeBrandSlug = isolatedAgencySlug || selectedProduction?.slug || 'eemp';

  // Strictly coerce 'home' / 'overview' to 'tenantHome' on isolated tenant hosts so EEMP root identity never renders
  useEffect(() => {
    if (isIsolatedAgencyContext && (workspaceView === 'home' || workspaceView === 'overview')) {
      setWorkspaceView('tenantHome');
    }
  }, [isIsolatedAgencyContext, workspaceView]);

  useEffect(() => {
    if (!activeBrandSlug || activeBrandSlug === '_platform' || activeBrandSlug === 'all') {
      setLiveAgencyBrand(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/tenants/${encodeURIComponent(activeBrandSlug)}/brand`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.brand) {
          setLiveAgencyBrand(data.brand);
        }
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [activeBrandSlug]);

  const effectiveBrandSettings = useMemo<EempBrandSettings>(() => {
    const matchingBrand = liveAgencyBrand?.tenantSlug === activeBrandSlug ? liveAgencyBrand : null;
    if (!isIsolatedAgencyContext || !isolatedAgencySlug) {
      if (!matchingBrand) return activeBrandSettings;
      return {
        ...activeBrandSettings,
        brandNameEn: matchingBrand.nameEn || activeBrandSettings.brandNameEn,
        brandNameAr: matchingBrand.nameAr || activeBrandSettings.brandNameAr,
        taglineEn: matchingBrand.taglineEn || activeBrandSettings.taglineEn,
        taglineAr: matchingBrand.taglineAr || activeBrandSettings.taglineAr,
        customLogoDataUrl: matchingBrand.logoDataUrl || activeBrandSettings.customLogoDataUrl || '',
        logoStyle: matchingBrand.logoDataUrl ? 'custom_image' : activeBrandSettings.logoStyle,
        primaryColorHex: matchingBrand.primaryColor || activeBrandSettings.primaryColorHex,
        secondaryColorHex: matchingBrand.accentColor || activeBrandSettings.secondaryColorHex,
        supportEmail: matchingBrand.email || activeBrandSettings.supportEmail,
        salesWhatsapp: matchingBrand.whatsapp || activeBrandSettings.salesWhatsapp,
        footerCopyrightEn: matchingBrand.footerCopyrightEn || activeBrandSettings.footerCopyrightEn,
        footerCopyrightAr: matchingBrand.footerCopyrightAr || activeBrandSettings.footerCopyrightAr,
      };
    }
    const localBrand = brandsBySlug[isolatedAgencySlug];
    const agencyNameEn =
      matchingBrand?.nameEn ||
      (selectedProduction?.slug === isolatedAgencySlug ? selectedProduction.nameEn : '') ||
      isolatedAgencySlug;
    const agencyNameAr =
      matchingBrand?.nameAr ||
      (selectedProduction?.slug === isolatedAgencySlug ? selectedProduction.nameAr : '') ||
      agencyNameEn;
    const monogram = (
      localBrand?.monogram ||
      agencyNameEn.replace(/[^A-Za-z0-9]/g, '').slice(0, 2) ||
      isolatedAgencySlug.replace(/[^A-Za-z0-9]/g, '').slice(0, 2) ||
      'AG'
    )
      .trim()
      .slice(0, 3)
      .toUpperCase();
    return {
      ...activeBrandSettings,
      brandNameEn: agencyNameEn,
      brandNameAr: agencyNameAr,
      shortCode: monogram === 'EE' || monogram === 'EEMP' ? 'AG' : monogram,
      taglineEn:
        matchingBrand?.taglineEn ||
        selectedProduction?.sectorEn ||
        `${agencyNameEn} Marketing Workspace`,
      taglineAr:
        matchingBrand?.taglineAr ||
        selectedProduction?.sectorAr ||
        `مساحة عمل ${agencyNameAr}`,
      customLogoDataUrl: matchingBrand?.logoDataUrl || '',
      logoStyle: matchingBrand?.logoDataUrl ? 'custom_image' : 'monogram_square',
      primaryColorHex: matchingBrand?.primaryColor || '#0f766e',
      secondaryColorHex: matchingBrand?.accentColor || '#0f172a',
      supportEmail: matchingBrand?.email || '',
      salesWhatsapp: matchingBrand?.whatsapp || '',
      portalWelcomeEn: `Welcome to the ${agencyNameEn} Client Portal. Review deliverables, approve campaigns, and track invoices.`,
      portalWelcomeAr: `مرحباً بك في بوابة عملاء ${agencyNameAr}. تابع خططك، واعتمد المخرجات، وأدر فواتيرك وطلباتك المباشرة.`,
      footerCopyrightEn: matchingBrand?.footerCopyrightEn || `© 2026 ${agencyNameEn}`,
      footerCopyrightAr: matchingBrand?.footerCopyrightAr || `© 2026 ${agencyNameAr}`,
    };
  }, [
    isIsolatedAgencyContext,
    isolatedAgencySlug,
    activeBrandSlug,
    activeBrandSettings,
    liveAgencyBrand,
    brandsBySlug,
    selectedProduction,
  ]);

  // Strictly scoped client-portal state for isolated workspaces (ZERO EEMP clients on <slug> workspaces;
  // for portal clients, strictly own records only)
  const scopedPortalState = useMemo<SalesClientPortalState>(() => {
    if (isSuperAdmin) return portalState;
    const targetSlug = (lockedTenantSlug || selectedProduction?.slug || '').trim().toLowerCase();
    if (!targetSlug) return EMPTY_PORTAL_STATE;
    if (isDirectCustomerSession && clientUser) {
      const ownEmail = (clientUser.email || '').trim().toLowerCase();
      const ownCustId = (clientUser.customerId || '').trim().toLowerCase();
      const ownClients = portalState.clients.filter((c) => {
        if ((c.tenantSlug || '').trim().toLowerCase() !== targetSlug) return false;
        const cEmail = (c.email || '').trim().toLowerCase();
        const cId = (c.id || '').trim().toLowerCase();
        return cEmail === ownEmail || (Boolean(ownCustId) && cId === ownCustId);
      });
      const ownClientIds = new Set(ownClients.map((c) => c.id));
      const matchesOwnClientId = (cid: string) =>
        ownClientIds.has(cid) || (Boolean(ownCustId) && cid.trim().toLowerCase() === ownCustId);
      return {
        clients: ownClients,
        deliverables: portalState.deliverables.filter(
          (d) => (d.tenantSlug || '').trim().toLowerCase() === targetSlug && matchesOwnClientId(d.clientId)
        ),
        invoices: portalState.invoices.filter(
          (i) => (i.tenantSlug || '').trim().toLowerCase() === targetSlug && matchesOwnClientId(i.clientId)
        ),
        tickets: portalState.tickets.filter(
          (tk) => (tk.tenantSlug || '').trim().toLowerCase() === targetSlug && matchesOwnClientId(tk.clientId)
        ),
      };
    }
    const localClients = portalState.clients.filter(
      (c) => (c.tenantSlug || '').trim().toLowerCase() === targetSlug
    );
    const seenEmails = new Set(localClients.map((c) => (c.email || '').trim().toLowerCase()).filter(Boolean));
    const seenIds = new Set(localClients.map((c) => c.id));
    const mergedClients = [...localClients];
    for (const bc of backendWorkspaceCustomers) {
      if ((bc.tenantSlug || '').trim().toLowerCase() !== targetSlug) continue;
      const emailKey = (bc.email || '').trim().toLowerCase();
      if (seenIds.has(bc.id) || (emailKey && seenEmails.has(emailKey))) continue;
      mergedClients.push(bc);
      seenIds.add(bc.id);
      if (emailKey) seenEmails.add(emailKey);
    }
    return {
      clients: mergedClients,
      deliverables: portalState.deliverables.filter(
        (d) => (d.tenantSlug || '').trim().toLowerCase() === targetSlug
      ),
      invoices: portalState.invoices.filter(
        (i) => (i.tenantSlug || '').trim().toLowerCase() === targetSlug
      ),
      tickets: portalState.tickets.filter(
        (tk) => (tk.tenantSlug || '').trim().toLowerCase() === targetSlug
      ),
    };
  }, [isSuperAdmin, isDirectCustomerSession, clientUser, lockedTenantSlug, selectedProduction?.slug, portalState, backendWorkspaceCustomers]);

  // Brief state for active production
  const [campaignGoal, setCampaignGoal] = useState<CampaignGoal>('lead_gen');
  const [monthlyBudgetUsd, setMonthlyBudgetUsd] = useState<number>(
    DEFAULT_PRODUCTIONS[0].defaultBudgetUsd
  );
  const [timeframeDays, setTimeframeDays] = useState<number>(90);
  const [targetMarketsText, setTargetMarketsText] = useState<string>(
    DEFAULT_PRODUCTIONS[0].targetMarkets.join(', ')
  );
  const [strategistContext, setStrategistContext] = useState<string>('');

  // Live audit cache keyed by slug
  const [auditBySlug, setAuditBySlug] = useState<Record<string, LiveSiteAudit>>({});
  const [isAuditing, setIsAuditing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Active plan shown in PlanViewer
  const [activePlan, setActivePlan] = useState<ActiveDraftPlan | null>(null);
  const [bannerMessage, setBannerMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const showBanner = useCallback(
    (type: 'success' | 'error', text: string) => {
      setBannerMessage({ type, text });
      if (type === 'error') {
        actionFeedback.showError(text, text);
      } else {
        actionFeedback.showSuccess(text, text, { actionKind: 'save', debounceKey: 'app:banner' });
      }
    },
    [actionFeedback]
  );

  // Debounced lifecycle triggers for workspace navigation & modal open/close transitions
  const prevWorkspaceViewRef = useRef<WorkspaceViewId | null>(null);
  const prevModalStateRef = useRef<{
    billing: boolean;
    profile: boolean;
    palette: boolean;
  } | null>(null);

  useEffect(() => {
    if (prevWorkspaceViewRef.current === null) {
      prevWorkspaceViewRef.current = workspaceView;
      return;
    }
    if (prevWorkspaceViewRef.current === workspaceView) return;
    prevWorkspaceViewRef.current = workspaceView;
    const label = workspaceView.replace(/([A-Z])/g, ' $1').trim();
    actionFeedback.triggerLifecycle('navigate', {
      labelEn: `Switched to ${label}`,
      labelAr: `تم الانتقال إلى ${label}`,
      mode: 'toast',
      debounceKey: 'app:navigate',
      antiFlickerMs: 150,
      autoDismissMs: 1850,
    });
  }, [workspaceView, actionFeedback]);

  useEffect(() => {
    const prev = prevModalStateRef.current;
    const next = {
      billing: billingModalOpen,
      profile: profileDrawerOpen,
      palette: commandPaletteOpen,
    };
    prevModalStateRef.current = next;
    if (!prev) return;

    if (next.billing && !prev.billing) {
      // Ensure no heavy popup/overlay ever stacks behind BillingPaymentModal
      actionFeedback.dismissAllOverlays();
      actionFeedback.triggerLifecycle('open_window', {
        labelEn: 'Opened Billing & Payments',
        labelAr: 'تم فتح نافذة الفوترة والمدفوعات',
        mode: 'toast',
        debounceKey: 'app:modal',
      });
    } else if (!next.billing && prev.billing) {
      actionFeedback.triggerLifecycle('close', {
        labelEn: 'Closed Billing & Payments',
        labelAr: 'تم إغلاق نافذة الفوترة والمدفوعات',
        mode: 'toast',
        debounceKey: 'app:modal',
      });
    } else if (next.profile && !prev.profile) {
      actionFeedback.triggerLifecycle('open_window', {
        labelEn: 'Opened Account & Profile',
        labelAr: 'تم فتح لوحة الحساب والملف الشخصي',
        mode: 'toast',
        debounceKey: 'app:modal',
      });
    } else if (!next.profile && prev.profile) {
      actionFeedback.triggerLifecycle('close', {
        labelEn: 'Closed Account & Profile',
        labelAr: 'تم إغلاق لوحة الحساب والملف الشخصي',
        mode: 'toast',
        debounceKey: 'app:modal',
      });
    } else if (next.palette && !prev.palette) {
      actionFeedback.triggerLifecycle('open_window', {
        labelEn: 'Opened Quick Command Palette',
        labelAr: 'تم فتح لوحة الأوامر السريعة',
        mode: 'toast',
        debounceKey: 'app:modal',
      });
    } else if (!next.palette && prev.palette) {
      actionFeedback.triggerLifecycle('close', {
        labelEn: 'Closed Quick Command Palette',
        labelAr: 'تم إغلاق لوحة الأوامر السريعة',
        mode: 'toast',
        debounceKey: 'app:modal',
      });
    }
  }, [billingModalOpen, profileDrawerOpen, commandPaletteOpen, actionFeedback]);

  // Sync crisp Dark/Light theme and UI language (LTR/RTL) to <html> (strict two-color EEMP brand)
  useEffect(() => {
    const root = document.documentElement;
    const isDarkSurface = surfaceTheme !== 'light';
    root.classList.toggle('dark', isDarkSurface);
    delete root.dataset.surface;
    delete root.dataset.aurora;
    delete root.dataset.auroraMotion;
    delete root.dataset.accent;
    root.dir = uiLang === 'ar' ? 'rtl' : 'ltr';
    root.lang = uiLang;
    try {
      localStorage.setItem(SURFACE_THEME_STORAGE_KEY, isDarkSurface ? 'dark' : 'light');
      localStorage.setItem(ACCENT_THEME_STORAGE_KEY, 'teal');
      localStorage.setItem(UI_LANG_STORAGE_KEY, uiLang);
    } catch {
      // ignore storage quota errors
    }
  }, [surfaceTheme, uiLang]);

  const handleCycleNextGenTheme = useCallback(() => {
    setSurfaceTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  // Sync dynamic browser tab title, favicon, two-level CSS brand tokens, font preset & radius scale
  useSyncActionFeedbackBrand(effectiveBrandSettings, uiLang);
  useEffect(() => {
    syncEempBrowserBrand(effectiveBrandSettings, uiLang);
    applyBrandThemeTokens(effectiveBrandSettings, !isIsolatedAgencyContext);
    const root = document.documentElement;
    if (effectiveBrandSettings.fontPreset) {
      root.dataset.font = effectiveBrandSettings.fontPreset;
    } else {
      delete root.dataset.font;
    }
    if (effectiveBrandSettings.radiusScale && effectiveBrandSettings.radiusScale !== 'balanced') {
      root.dataset.radius = effectiveBrandSettings.radiusScale;
    } else {
      delete root.dataset.radius;
    }
  }, [effectiveBrandSettings, uiLang, isIsolatedAgencyContext]);

  // Global Cmd/Ctrl + K shortcut for Multi-Tenant SaaS Command Palette (authenticated staff/admin only)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (!isWorkspaceAuthenticated || isDirectCustomerSession) return;
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isWorkspaceAuthenticated, isDirectCustomerSession]);

  // PostgreSQL session hydration (HttpOnly cookie) + cross-component auth events
  useEffect(() => {
    setLocalGuestActive(false);
    let cancelled = false;
    if (hasStoredPlatformSessionHint()) {
      void platformMe().then((u) => {
        if (cancelled) return;
        setUser(u);
        setPlatformSessionToken(u ? 'cookie-session' : null);
        setAuthReady(true);
      });
    } else {
      setAuthReady(true);
    }
    const onAuthChanged = (e: Event) => {
      const u = ((e as CustomEvent).detail as PlatformUser | null) || null;
      setUser(u);
      setPlatformSessionToken(u ? 'cookie-session' : null);
      setAuthReady(true);
      setAuthLoading(false);
      if (u) {
        setGoogleAuthError(null);
        showBanner(
          'success',
          uiLang === 'ar' ? 'تم تسجيل الدخول بنجاح' : 'Signed in successfully'
        );
      }
    };
    window.addEventListener('eemp:auth-changed', onAuthChanged);
    return () => {
      cancelled = true;
      window.removeEventListener('eemp:auth-changed', onAuthChanged);
    };
  }, [showBanner, uiLang]);

  useEffect(() => {
    if (!authReady) return;
    if (user && !user.isAnonymous && isWorkspaceAuthenticated) {
      let cancelled = false;
      setLoadingCloudData(true);
      (async () => {
        try {
          const [prefMode, plans, customProds] = await Promise.all([
            ensureUserProfile(user, viewMode),
            loadSavedMarketingPlans(user.uid),
            loadCustomProductions(user.uid),
          ]);
          if (cancelled) return;
          setViewMode(prefMode);
          setSavedPlans(plans);
          setCustomProductions(customProds);
        } catch (err) {
          if (!cancelled) {
            let friendlyMsg = 'Unable to load saved plans from PostgreSQL workspace.';
            if (err instanceof Error) {
              try {
                const parsed = JSON.parse(err.message) as { error?: string };
                friendlyMsg = parsed.error || err.message;
              } catch {
                friendlyMsg = err.message;
              }
            }
            if (friendlyMsg.toLowerCase().includes('offline')) {
              setSavedPlans(loadLocalPlans());
              setCustomProductions(loadLocalCustomProductions());
            } else {
              showBanner('error', friendlyMsg);
            }
          }
        } finally {
          if (!cancelled) setLoadingCloudData(false);
        }
      })();

      return () => {
        cancelled = true;
      };
    }

    setSavedPlans([]);
    setCustomProductions([]);
  }, [authReady, user, isWorkspaceAuthenticated, showBanner]);

  // Lock selectedSlug strictly to authorized tenant for non-super-admin accounts
  useEffect(() => {
    if (isWorkspaceAuthenticated && !isSuperAdmin && lockedTenantSlug && selectedSlug !== lockedTenantSlug) {
      setSelectedSlug(lockedTenantSlug);
    }
  }, [isWorkspaceAuthenticated, isSuperAdmin, lockedTenantSlug, selectedSlug]);

  const requestWorkspaceNavigation = useCallback(
    (
      targetView: WorkspaceViewId,
      opts?: { tenantSlug?: string; graphicSeed?: GraphicQuickSeed }
    ) => {
      // STRICT CLIENT SELF-SERVICE PORTAL LOCK:
      // Portal clients (role === 'client') cannot navigate to agency views, /admin, #agency-process, #contacts-map, or workspace tabs.
      if (isDirectCustomerSession) {
        if (typeof window !== 'undefined') {
          if (window.location.hash || window.location.pathname !== '/client/portal') {
            window.history.replaceState(null, '', '/client/portal');
          }
        }
        setPendingAuthTarget(null);
        setConciergeDrawerOpen(false);
        setCommandPaletteOpen(false);
        setOnboardingWizardOpen(false);
        if (targetView !== 'clientAuth') {
          showBanner(
            'error',
            uiLang === 'ar'
              ? 'حساب العميل مقفل على بوابة العميل الذاتية فقط — لا يُسمح بالدخول إلى مساحة عمل الوكالة أو روابط الإدارة.'
              : 'Client accounts are strictly locked to the Client Self-Service Portal — agency workspace and admin routes are restricted.'
          );
        }
        setWorkspaceView('clientAuth');
        return;
      }

      // Isolated tenant hosts never navigate to EEMP root 'home' or multi-tenant 'overview'
      const resolvedTargetView: WorkspaceViewId =
        isIsolatedAgencyContext && (targetView === 'home' || targetView === 'overview')
          ? 'tenantHome'
          : targetView;

      if (resolvedTargetView === 'home') {
        savePersistedWorkspaceView(null);
        setIsTenantPortalScoped(false);
        setWorkspaceView('home');
        if (typeof window !== 'undefined' && ROOT_PLATFORM_HOSTS.has(window.location.hostname.toLowerCase()) && window.location.pathname !== '/') {
          window.history.replaceState(null, '', '/');
        }
        return;
      }

      if (resolvedTargetView === 'tenantHome') {
        savePersistedWorkspaceView(null);
        const nextSlug = (
          (isIsolatedAgencyContext && isolatedAgencySlug ? isolatedAgencySlug : '') ||
          opts?.tenantSlug ||
          selectedSlug ||
          'eemp'
        )
          .trim()
          .toLowerCase();
        if (typeof window !== 'undefined') {
          const curHost = window.location.hostname.toLowerCase();
          if (curHost === 'marketing-ye.online' || curHost === 'www.marketing-ye.online') {
            const targetAgency = allProductions.find((p) => p.slug.toLowerCase() === nextSlug);
            const urls = buildWorkspaceUrls({
              slug: nextSlug,
              customDomain: targetAgency?.customDomain,
              subdomain: targetAgency?.subdomain,
            });
            window.location.assign(urls.homeUrl);
            return;
          }
          if (window.location.pathname !== '/') {
            window.history.replaceState(null, '', '/');
          }
        }
        setSelectedSlug(nextSlug);
        setIsTenantPortalScoped(true);
        setWorkspaceView('tenantHome');
        return;
      }

      if (targetView === 'clientAuth') {
        const nextSlug = (opts?.tenantSlug || selectedSlug || 'eemp').trim().toLowerCase();
        if (opts?.tenantSlug) {
          setSelectedSlug(nextSlug);
          setIsTenantPortalScoped(true);
        }
        if (typeof window !== 'undefined' && (opts?.tenantSlug || isTenantPortalScoped)) {
          const curHost = window.location.hostname.toLowerCase();
          if (curHost !== 'marketing-ye.online' && curHost !== 'www.marketing-ye.online') {
            if (window.location.pathname !== '/client/portal' && !window.location.pathname.startsWith('/client/portal/')) {
              window.history.replaceState(null, '', '/client/portal');
            }
          }
        }
        setWorkspaceView('clientAuth');
        setConciergeDrawerOpen(false);
        setCommandPaletteOpen(false);
        return;
      }

      // Protected internal control panel / workspace route
      if (!isWorkspaceAuthenticated) {
        setPendingAuthTarget({
          view: targetView,
          tenantSlug: opts?.tenantSlug,
          graphicSeed: opts?.graphicSeed,
        });
        setConciergeDrawerOpen(false);
        setCommandPaletteOpen(false);
        setWorkspaceView('clientAuth');
        return;
      }

      if (targetView === 'admin' && !isSuperAdmin) {
        showBanner(
          'error',
          uiLang === 'ar'
            ? 'لوحة الإدارة العامة مخصصة لمدير النظام العام فقط.'
            : 'The Admin Control Panel is restricted to Platform Super-Admin.'
        );
        return;
      }

      const SUPER_ADMIN_ALLOWED_VIEWS = new Set<WorkspaceViewId>([
        'admin',
        'domains',
        'commerce',
        'home',
        'manual',
        'concierge',
      ]);
      const targetSlug = (opts?.tenantSlug || selectedProduction?.slug || hostWorkspaceSlug || '').trim().toLowerCase();
      const isSuperAdminOnEemp = isSuperAdmin && targetSlug === 'eemp';
      if (isSuperAdmin && !isSuperAdminOnEemp && !SUPER_ADMIN_ALLOWED_VIEWS.has(targetView)) {
        showBanner(
          'error',
          uiLang === 'ar'
            ? 'عزل صارم: لا يملك المدير العام للمنصة صلاحية الدخول إلى مساحات عمل الوكالات أو بيانات عملائها.'
            : 'Strict isolation: Platform Super Admin cannot enter isolated agency workspaces or view end-client data.'
        );
        setWorkspaceView('admin');
        return;
      }

      const AGENCY_ONLY_VIEWS = new Set<WorkspaceViewId>([
        'admin',
        'tenantUsers',
        'domains',
        'commsInfra',
        'accounting',
        'backupsHub',
        'commerce',
        'idControlHub',
        'historyHub',
        // internal operator tools (audit / plan / brand / media / campaign builders) never open for portal clients
        'studio',
        'brand',
        'graphics',
        'media',
        'campaigns',
        'funnel',
        'templatesHub',
        'e2ePlatform',
        'directAgency',
        'proposalsHub',
        'analyticsHub',
      ]);
      if (isDirectCustomerSession && AGENCY_ONLY_VIEWS.has(targetView)) {
        showBanner(
          'error',
          uiLang === 'ar'
            ? 'حساب العميل مخصص لبوابة العميل والطلبات والعروض والفواتير فقط، ولا يمنح صلاحيات إدارة الوكالة.'
            : 'Customer portal accounts are scoped strictly to your requests, quotes, invoices, and deliverables—agency administration is restricted.'
        );
        setWorkspaceView('portal');
        return;
      }

      if (opts?.tenantSlug) {
        const reqSlug = opts.tenantSlug.trim().toLowerCase();
        if (!isSuperAdmin && lockedTenantSlug && reqSlug !== lockedTenantSlug) {
          showBanner(
            'error',
            uiLang === 'ar'
              ? `حسابك مقيّد بمساحة عمل المنشأة (${lockedTenantSlug}) ولا يمكنه الدخول إلى منشآت أخرى.`
              : `Your account is locked to workspace "${lockedTenantSlug}" and cannot open other organizations.`
          );
          setSelectedSlug(lockedTenantSlug);
          return;
        }
        setSelectedSlug(reqSlug);
      }

      if (opts?.graphicSeed) {
        setPendingGraphicSeed(opts.graphicSeed);
      }
      setWorkspaceView(resolvedTargetView);
    },
    [allProductions, hostWorkspaceSlug, isIsolatedAgencyContext, isolatedAgencySlug, isWorkspaceAuthenticated, isSuperAdmin, isDirectCustomerSession, isTenantPortalScoped, lockedTenantSlug, selectedProduction?.slug, selectedSlug, showBanner, uiLang]
  );

  // Sync direct URL / hash / hostname changes and enforce subdomain redirect when /<slug> is visited on marketing-ye.online
  const syncFromUrl = () => {
    if (isDirectCustomerSession) {
      if (window.location.hash || window.location.pathname !== '/client/portal') {
        window.history.replaceState(null, '', '/client/portal');
      }
      setWorkspaceView('clientAuth');
      return;
    }
    const pathname = window.location.pathname;
    const isAdminPath = pathname === '/admin' || pathname.startsWith('/admin/');
    const hostLower = window.location.hostname.toLowerCase();
    const onPlatformAdminHost =
      hostLower === 'marketing-ye.online' ||
      hostLower === 'www.marketing-ye.online' ||
      hostLower === 'eemp.marketing-ye.online' ||
      hostLower === 'localhost' ||
      hostLower === '127.0.0.1';
    if (isAdminPath) {
      if (!onPlatformAdminHost) {
        // Never expose Platform Super-Admin login on tenant subdomains (e.g. auslob.marketing-ye.online/admin)
        window.history.replaceState(null, '', '/');
        setWorkspaceView('tenantHome');
        return;
      }
      if (!isWorkspaceAuthenticated) {
        setPendingAuthTarget({ view: 'admin' });
        setWorkspaceView('clientAuth');
        return;
      }
    }
    const target = parseWorkspaceUrlTarget(
      window.location.pathname,
      window.location.hash,
      allProductions.map((p) => p.slug),
      window.location.hostname,
      allProductions
    );
    if (!target) return;
    if (
      target.redirectToUrl &&
      (window.location.hostname.toLowerCase() === 'marketing-ye.online' ||
        window.location.hostname.toLowerCase() === 'www.marketing-ye.online')
    ) {
      window.location.replace(target.redirectToUrl);
      return;
    }
    // Never bounce an authenticated user out of an active workspace view back to home/tenantHome on root '/'
    const isRootWithoutHash =
      (!window.location.hash || window.location.hash === '#') &&
      (pathname === '/' || pathname === '' || pathname === '/index.html');
    if (
      isWorkspaceAuthenticated &&
      !isDirectCustomerSession &&
      !PUBLIC_OR_AUTH_VIEWS.has(workspaceViewRef.current) &&
      (target.view === 'home' || target.view === 'tenantHome') &&
      isRootWithoutHash
    ) {
      return;
    }
    requestWorkspaceNavigation(target.view, { tenantSlug: target.tenantSlug });
  };

  // Sync direct URL / hash / hostname changes ONLY on initial mount and real popstate/hashchange events
  // (never re-trigger on tenant list refreshes, brand saves, or auth state transitions)
  const syncFromUrlRef = useRef<() => void>(() => { });
  syncFromUrlRef.current = syncFromUrl;

  useEffect(() => {
    const runSync = () => syncFromUrlRef.current();
    runSync();
    window.addEventListener('popstate', runSync);
    window.addEventListener('hashchange', runSync);
    return () => {
      window.removeEventListener('popstate', runSync);
      window.removeEventListener('hashchange', runSync);
    };
  }, []);

  // Persist active non-public workspace view so refreshes and save callbacks never drop back to Home
  useEffect(() => {
    if (isWorkspaceAuthenticated && !isDirectCustomerSession && !PUBLIC_OR_AUTH_VIEWS.has(workspaceView)) {
      savePersistedWorkspaceView(workspaceView);
    }
  }, [isWorkspaceAuthenticated, isDirectCustomerSession, workspaceView]);

  // Reset transient drafts, overlays & selections cleanly across tenant switches, logouts & error recovery
  const resetTransientWorkspaceState = useCallback(() => {
    setActivePlan(null);
    setPendingGraphicSeed(null);
    setPendingAuthTarget(null);
    setCommandPaletteOpen(false);
    setConciergeDrawerOpen(false);
    setBillingModalOpen(false);
    setBillingGateMessage(null);
    setStrategistContext('');
    setBannerMessage(null);
    setBrandedFeedback(null);
  }, []);

  // Auto-enter requested workspace after valid authentication completes
  useEffect(() => {
    if (!isWorkspaceAuthenticated) return;
    if (isDirectCustomerSession) {
      if (lockedTenantSlug) {
        setSelectedSlug(lockedTenantSlug);
      }
      if (pendingAuthTarget) {
        setPendingAuthTarget(null);
      }
      if (workspaceView !== 'clientAuth') {
        setWorkspaceView('clientAuth');
      }
      if (typeof window !== 'undefined' && (window.location.hash || window.location.pathname !== '/client/portal')) {
        window.history.replaceState(null, '', '/client/portal');
      }
      return;
    }
    if (pendingAuthTarget) {
      const targetView: WorkspaceViewId =
        pendingAuthTarget.view === 'admin' && !isSuperAdmin
          ? 'overview'
          : pendingAuthTarget.view;
      if (pendingAuthTarget.view === 'admin' && !isSuperAdmin) {
        showBanner(
          'error',
          uiLang === 'ar'
            ? 'تم توجيهك إلى مساحة منشأتك — لوحة الإدارة مخصصة لمدير النظام العام.'
            : 'Redirected to your organization workspace — Admin Panel is restricted to Platform Super-Admin.'
        );
      }
      if (pendingAuthTarget.tenantSlug) {
        const reqSlug = pendingAuthTarget.tenantSlug.trim().toLowerCase();
        if (isSuperAdmin || reqSlug === lockedTenantSlug) {
          setSelectedSlug(reqSlug);
        } else if (lockedTenantSlug) {
          setSelectedSlug(lockedTenantSlug);
          showBanner(
            'error',
            uiLang === 'ar'
              ? `حسابك مقيّد بمنشأة (${lockedTenantSlug}) فقط.`
              : `Your account is restricted to workspace "${lockedTenantSlug}".`
          );
        }
      } else if (!isSuperAdmin && lockedTenantSlug) {
        setSelectedSlug(lockedTenantSlug);
      }
      if (pendingAuthTarget.graphicSeed) {
        setPendingGraphicSeed(pendingAuthTarget.graphicSeed);
      }
      setPendingAuthTarget(null);
      setWorkspaceView(targetView);
      return;
    }

    // If a platform super-admin signed in while on clientAuth, enter workspace
    // If a platform super-admin or hydrated session lands on clientAuth or public home with a persisted view, enter workspace cleanly
    if (workspaceView === 'clientAuth' && !clientUser) {
      if (!isSuperAdmin && lockedTenantSlug) {
        setSelectedSlug(lockedTenantSlug);
      }
      setWorkspaceView('e2ePlatform');
      setWorkspaceView(loadPersistedWorkspaceView(isSuperAdmin) || 'e2ePlatform');
      return;
    }

    if (authReady && !clientUser && (workspaceView === 'home' || workspaceView === 'tenantHome')) {
      const restored = loadPersistedWorkspaceView(isSuperAdmin);
      if (restored) {
        if (!isSuperAdmin && lockedTenantSlug) {
          setSelectedSlug(lockedTenantSlug);
        }
        setWorkspaceView(restored);
      }
    }
  }, [
    authReady,
    isWorkspaceAuthenticated,
    isSuperAdmin,
    isDirectCustomerSession,
    lockedTenantSlug,
    pendingAuthTarget,
    workspaceView,
    clientUser,
    showBanner,
    uiLang,
  ]);

  const handleSelectProduction = (prod: ProductionProfile) => {
    if (
      workspaceView !== 'home' &&
      workspaceView !== 'tenantHome' &&
      !isSuperAdmin &&
      lockedTenantSlug &&
      prod.slug !== lockedTenantSlug
    ) {
      showBanner(
        'error',
        uiLang === 'ar'
          ? `حسابك مقيّد بمساحة عمل المنشأة (${lockedTenantSlug}) فقط.`
          : `Your account is locked to workspace "${lockedTenantSlug}".`
      );
      return;
    }
    resetTransientWorkspaceState();
    setSelectedSlug(prod.slug);
    actionFeedback.showInfo(
      `Switched workspace to ${prod.nameEn}`,
      `تم التبديل إلى مساحة عمل ${prod.nameAr || prod.nameEn}`
    );
    if (
      isWorkspaceAuthenticated &&
      (workspaceView === 'library' || workspaceView === 'overview')
    ) {
      setWorkspaceView('studio');
    }
    setMonthlyBudgetUsd(prod.defaultBudgetUsd);
    setTargetMarketsText((Array.isArray(prod.targetMarkets) ? prod.targetMarkets : []).join(', '));

    const existingForProd = savedPlans.find((p) => p.productionSlug === prod.slug);
    if (existingForProd) {
      setActivePlan({
        id: existingForProd.id,
        productionSlug: existingForProd.productionSlug,
        productionNameEn: existingForProd.productionNameEn,
        productionNameAr: existingForProd.productionNameAr,
        productionUrl: existingForProd.productionUrl,
        titleEn: existingForProd.titleEn,
        titleAr: existingForProd.titleAr,
        campaignGoal: existingForProd.campaignGoal,
        monthlyBudgetUsd: existingForProd.monthlyBudgetUsd,
        timeframeDays: existingForProd.timeframeDays,
        targetMarkets: existingForProd.targetMarkets,
        status: existingForProd.status,
        notes: existingForProd.notes,
        liveAudit: existingForProd.liveAudit,
        planContent: existingForProd.planContent,
      });
      setCampaignGoal(existingForProd.campaignGoal);
      setMonthlyBudgetUsd(existingForProd.monthlyBudgetUsd);
      setTimeframeDays(existingForProd.timeframeDays);
      setTargetMarketsText(existingForProd.targetMarkets.join(', '));
    } else {
      setActivePlan(null);
    }
  };

  const handleSignIn = async (): Promise<PlatformUser | null> => {
    setBannerMessage(null);
    setGoogleAuthError(null);
    actionFeedback.showInfo('Opening sign-in dialog…', 'جاري فتح نافذة تسجيل الدخول…');
    requestPlatformLogin(); // opens the PostgreSQL login modal; result arrives via `eemp:auth-changed`
    return null;
  };

  const handleSignOut = async () => {
    const loadId = actionFeedback.showLoading('Signing out…', 'جاري تسجيل الخروج…', { mode: 'toast' });
    try {
      if (user) {
        await platformLogout();
      }
    } finally {
      actionFeedback.dismiss(loadId);
    }
    setLocalGuestActive(false);
    setPlatformSessionToken(null);
    setClientUser(null);
    setClientToken(null);
    setAdminToken(null);
    setIsTenantPortalScoped(false);
    savePersistedWorkspaceView(null);
    resetTransientWorkspaceState();
    setWorkspaceView('home');
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }
    actionFeedback.showSuccess('Signed out securely', 'تم تسجيل الخروج بنجاح');
    showBanner('success', uiLang === 'ar' ? 'تم تسجيل الخروج بنجاح.' : 'Signed out.');
  };

  const handleChangeViewMode = async (mode: ViewLanguageMode) => {
    setViewMode(mode);
    saveLocalViewMode(mode);
    if (user) {
      try {
        await updatePreferredViewMode(user.uid, mode);
      } catch {
        // Non-blocking preference update
      }
    }
  };

  const handleInspectProduction = async (
    prod: ProductionProfile,
    silent = false
  ): Promise<LiveSiteAudit | null> => {
    try {
      const inspectHeaders = buildWorkspaceAuthHeaders({
        tenantSlug: prod.slug,
        platformUser: user,
        platformSessionToken,
        clientUser,
        clientToken,
        isSuperAdmin,
        lockedTenantSlug,
      });
      const res = await fetch('/api/inspect-site', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...inspectHeaders },
        body: JSON.stringify({
          tenantSlug: prod.slug,
          clientId: (prod as WorkProduction).clientId,
          url: prod.url,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 402) {
          const msg402 = formatBilling402Context(data, uiLang === 'ar' ? 'فحص الموقع المباشر' : 'Inspect Live Site', uiLang === 'ar');
          openBillingGateModal(msg402);
          throw new Error(msg402);
        }
        const msg = extractApiErrorMessage(data, 'Site inspection failed.', uiLang === 'ar');
        throw new Error(msg);
      }
      const audit: LiveSiteAudit = data.audit;
      setAuditBySlug((prev) => ({ ...prev, [(prod as WorkProduction).auditKey || prod.slug]: audit }));
      const auditClientId = (prod as WorkProduction).clientId;
      if (auditClientId) {
        void saveClientDeliverable({
          headers: inspectHeaders,
          tenantSlug: prod.slug,
          clientId: auditClientId,
          kind: 'audit',
          title: `Live site audit · ${prod.nameEn}`,
          payload: { url: prod.url, audit },
        });
      }
      if (!silent) {
        if (audit.reachable) {
          showBanner(
            'success',
            `Live inspection completed for ${prod.nameEn} (HTTP ${audit.httpStatus ?? 200}, ${audit.responseTimeMs ?? 0}ms).`
          );
        } else {
          const reason = audit.note || `HTTP ${audit.httpStatus ?? 'unreachable'}`;
          showBanner(
            'error',
            uiLang === 'ar'
              ? `تعذر الوصول إلى ${prod.url}: ${reason}`
              : `Site inspection could not reach ${prod.url}: ${reason}`
          );
        }
      }
      return audit;
    } catch (err) {
      if (!silent) {
        showBanner('error', err instanceof Error ? err.message : 'Unable to inspect site.');
      }
      return null;
    }
  };

  const handleInspectSite = async (): Promise<LiveSiteAudit | null> => {
    if (activeClient && !workProduction.url) {
      actionFeedback.showError(
        'This client has no website URL saved. Add one first.',
        'لا يوجد موقع إلكتروني محفوظ لهذا العميل. أضف رابط الموقع أولاً.'
      );
      showBanner(
        'error',
        uiLang === 'ar'
          ? 'لا يوجد موقع إلكتروني محفوظ لهذا العميل. أضف رابط الموقع أولاً.'
          : 'This client has no website URL saved. Add one first.'
      );
      return null;
    }
    setIsAuditing(true);
    setBannerMessage(null);
    const overlayId = actionFeedback.showLoading(
      `Inspecting ${workProduction.nameEn}`,
      `جاري فحص موقع ${workProduction.nameAr || workProduction.nameEn}`,
      {
        mode: 'overlay',
        detailEn: `Analyzing live HTTP metadata, SEO tags, and performance for ${workProduction.url}`,
        detailAr: `تحليل استجابة الموقع ووسوم السيو والأداء للرابط ${workProduction.url}`,
      }
    );
    try {
      const audit = await handleInspectProduction(workProduction, false);
      actionFeedback.dismiss(overlayId);
      if (audit?.reachable) {
        actionFeedback.showSuccess(
          `Site inspection completed (${audit.responseTimeMs ?? 0}ms)`,
          `اكتمل فحص الموقع بنجاح (${audit.responseTimeMs ?? 0}ms)`
        );
      }
      return audit;
    } finally {
      actionFeedback.dismiss(overlayId);
      setIsAuditing(false);
    }
  };

  const handleBatchInspectAll = async () => {
    setIsBatchAuditing(true);
    setBannerMessage(null);
    try {
      const results = await Promise.all(
        allProductions.map((prod) => handleInspectProduction(prod, true))
      );
      const reachableCount = results.filter((a) => a?.reachable).length;
      showBanner(
        'success',
        `Batch live audit complete: ${reachableCount} of ${allProductions.length} domains responded live.`
      );
    } finally {
      setIsBatchAuditing(false);
    }
  };

  const handleUpdateSynergyReport = useCallback((report: PortfolioSynergyReport) => {
    setSynergyReport(report);
    try {
      localStorage.setItem(SYNERGY_STORAGE_KEY, JSON.stringify(report));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const handleOpenProductionMedia = (prod: ProductionProfile) => {
    handleSelectProduction(prod);
    setWorkspaceView('media');
  };

  const handleOpenProductionManual = (prod: ProductionProfile) => {
    handleSelectProduction(prod);
    setWorkspaceView('manual');
  };

  const handleGeneratePlan = async () => {
    await runGuarded('generate_marketing_plan', async () => {
      setIsGenerating(true);
      setBannerMessage(null);
      setWorkspaceView('studio');
      setBrandedFeedback({
        visible: true,
        phase: 'processing',
        titleEn: `Generating Bilingual Marketing Plan for ${workProduction.nameEn}`,
        titleAr: `جاري توليد الخطة التسويقية الثنائية لمنصة ${workProduction.nameAr}`,
        detailEn: 'Running live site audit, regional strategy, paid ad copy, and 30-day calendar.',
        detailAr: 'فحص الموقع المباشر وبناء الاستراتيجية الإقليمية ونصوص الإعلانات وخطة 30 يوماً.',
        progress: 64,
      });

      const parsedMarkets = targetMarketsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10);
      const effectiveMarkets =
        parsedMarkets.length > 0 ? parsedMarkets : workProduction.targetMarkets;

      try {
        const res = await fetch('/api/generate-plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...workspaceAuthHeaders },
          body: JSON.stringify({
            tenantSlug: workProduction.slug,
            clientId: workProduction.clientId,
            productionSlug: workProduction.slug,
            productionNameEn: workProduction.nameEn,
            productionNameAr: workProduction.nameAr,
            productionUrl: workProduction.url,
            sectorEn: workProduction.sectorEn,
            sectorAr: workProduction.sectorAr,
            summaryEn: workProduction.summaryEn,
            summaryAr: workProduction.summaryAr,
            campaignGoal,
            monthlyBudgetUsd,
            timeframeDays,
            targetMarkets: effectiveMarkets,
            strategistContext,
            liveAudit: auditBySlug[(workProduction.auditKey || workProduction.slug)] || null,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (
          res.status === 402 ||
          data?.detail?.code === 'BILLING_GATE_REQUIRED' ||
          data?.detail?.code === 'CREDITS_EXHAUSTED'
        ) {
          const gateText = formatBilling402Context(
            data,
            uiLang === 'ar' ? 'توليد الخطة التسويقية' : 'Generate Marketing Plan',
            uiLang === 'ar'
          );
          setBrandedFeedback(null);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('eemp:billing-402'));
          }
          setBillingGateMessage(gateText);
          setBillingModalInitialTab(data?.detail?.code === 'BILLING_GATE_REQUIRED' ? 'subscription' : 'credits');
          setBillingModalOpen(true);
          throw new Error(String(gateText));
        }
        if (!res.ok) {
          throw new Error(
            (typeof data?.detail === 'string'
              ? data.detail
              : data?.detail?.error || data?.detail?.message) ||
            data.error ||
            'Marketing plan generation failed.'
          );
        }

        const freshAudit: LiveSiteAudit = data.liveAudit;
        setAuditBySlug((prev) => ({ ...prev, [(workProduction.auditKey || workProduction.slug)]: freshAudit }));

        const draft: ActiveDraftPlan = {
          id: null,
          productionSlug: workProduction.slug,
          productionNameEn: workProduction.nameEn,
          productionNameAr: workProduction.nameAr,
          productionUrl: workProduction.url,
          titleEn: data.titleEn,
          titleAr: data.titleAr,
          campaignGoal,
          monthlyBudgetUsd,
          timeframeDays,
          targetMarkets: effectiveMarkets,
          status: 'draft',
          notes: strategistContext,
          liveAudit: freshAudit,
          planContent: data.planContent,
        };

        // Persist under the client (tenant DB, client_id-scoped) so the client can later see it once approved
        if (workProduction.clientId) {
          void saveClientDeliverable({
            headers: workspaceAuthHeaders,
            tenantSlug: workProduction.slug,
            clientId: workProduction.clientId,
            kind: 'plan',
            title: draft.titleEn || `Marketing plan · ${workProduction.nameEn}`,
            payload: draft,
          });
        }

        // Auto-save when signed in with an authenticated account
        if (user && !user.isAnonymous) {
          setIsSaving(true);
          try {
            const saved = await createMarketingPlan({
              ownerId: user.uid,
              production: workProduction,
              titleEn: draft.titleEn,
              titleAr: draft.titleAr,
              campaignGoal: draft.campaignGoal,
              monthlyBudgetUsd: draft.monthlyBudgetUsd,
              timeframeDays: draft.timeframeDays,
              targetMarkets: draft.targetMarkets,
              liveAudit: draft.liveAudit,
              planContent: draft.planContent,
              notes: draft.notes,
              clientId: workProduction.clientId,
            });
            setSavedPlans((prev) => [saved, ...prev]);
            setActivePlan({ ...draft, id: saved.id });
            showBanner(
              'success',
              `Bilingual plan generated and saved to PostgreSQL deliverables for ${workProduction.nameEn}.`
            );
          } finally {
            setIsSaving(false);
          }
        } else if (isClientAuthenticated) {
          const saved = createLocalPlan({
            production: workProduction,
            titleEn: draft.titleEn,
            titleAr: draft.titleAr,
            campaignGoal: draft.campaignGoal,
            monthlyBudgetUsd: draft.monthlyBudgetUsd,
            timeframeDays: draft.timeframeDays,
            targetMarkets: draft.targetMarkets,
            liveAudit: draft.liveAudit,
            planContent: draft.planContent,
            notes: draft.notes,
          });
          setSavedPlans((prev) => [saved, ...prev]);
          setActivePlan({ ...draft, id: saved.id });
          showBanner(
            'success',
            `Bilingual plan generated and saved in your agency workspace for ${workProduction.nameEn}.`
          );
        } else {
          setActivePlan(draft);
          showBanner(
            'success',
            `Bilingual plan generated for ${workProduction.nameEn}.`
          );
        }
      } catch (err) {
        showBanner('error', err instanceof Error ? err.message : 'Unable to generate marketing plan.');
      } finally {
        setIsGenerating(false);
        setBrandedFeedback(null);
      }
    });
  };

  const handleSaveCurrentPlan = async () => {
    if (!activePlan) return;
    if (!isWorkspaceAuthenticated) {
      setWorkspaceView('clientAuth');
      return;
    }

    setIsSaving(true);
    setBannerMessage(null);
    try {
      if (user && !user.isAnonymous) {
        const saved = await createMarketingPlan({
          ownerId: user.uid,
          production: selectedProduction,
          titleEn: activePlan.titleEn,
          titleAr: activePlan.titleAr,
          campaignGoal: activePlan.campaignGoal,
          monthlyBudgetUsd: activePlan.monthlyBudgetUsd,
          timeframeDays: activePlan.timeframeDays,
          targetMarkets: activePlan.targetMarkets,
          liveAudit: activePlan.liveAudit,
          planContent: activePlan.planContent,
          notes: activePlan.notes,
        });
        setSavedPlans((prev) => [saved, ...prev]);
        setActivePlan({ ...activePlan, id: saved.id });
        showBanner('success', 'Marketing plan saved to PostgreSQL deliverables.');
      } else {
        const saved = createLocalPlan({
          production: selectedProduction,
          titleEn: activePlan.titleEn,
          titleAr: activePlan.titleAr,
          campaignGoal: activePlan.campaignGoal,
          monthlyBudgetUsd: activePlan.monthlyBudgetUsd,
          timeframeDays: activePlan.timeframeDays,
          targetMarkets: activePlan.targetMarkets,
          liveAudit: activePlan.liveAudit,
          planContent: activePlan.planContent,
          notes: activePlan.notes,
        });
        setSavedPlans((prev) => [saved, ...prev]);
        setActivePlan({ ...activePlan, id: saved.id });
        showBanner('success', 'Marketing plan saved to your agency workspace.');
      }
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to save plan.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateStatus = async (nextStatus: PlanStatus) => {
    if (!activePlan?.id) return;
    setIsSaving(true);
    try {
      if (user) {
        await updatePlanStatus(activePlan.id, nextStatus);
      } else {
        updateLocalPlanStatus(activePlan.id, nextStatus);
      }
      setActivePlan((prev) => (prev ? { ...prev, status: nextStatus } : null));
      setSavedPlans((prev) =>
        prev.map((p) =>
          p.id === activePlan.id ? { ...p, status: nextStatus, updatedAtMs: Date.now() } : p
        )
      );
      showBanner('success', `Plan status updated to ${nextStatus}.`);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveNotesAndTitle = async (
    titleEn: string,
    titleAr: string,
    notes: string
  ) => {
    if (!activePlan?.id) return;
    try {
      if (user) {
        await updatePlanNotesAndTitle(activePlan.id, titleEn, titleAr, notes);
      } else {
        updateLocalPlanNotesAndTitle(activePlan.id, titleEn, titleAr, notes);
      }
      setActivePlan((prev) => (prev ? { ...prev, titleEn, titleAr, notes } : null));
      setSavedPlans((prev) =>
        prev.map((p) =>
          p.id === activePlan.id
            ? { ...p, titleEn, titleAr, notes, updatedAtMs: Date.now() }
            : p
        )
      );
      showBanner('success', 'Plan title and strategist notes saved.');
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to save notes.');
    }
  };

  const handleOpenSavedPlan = (plan: SavedMarketingPlan) => {
    setSelectedSlug(plan.productionSlug);
    setWorkspaceView('studio');
    setCampaignGoal(plan.campaignGoal);
    setMonthlyBudgetUsd(plan.monthlyBudgetUsd);
    setTimeframeDays(plan.timeframeDays);
    setTargetMarketsText(plan.targetMarkets.join(', '));
    setAuditBySlug((prev) => ({ ...prev, [plan.productionSlug]: plan.liveAudit }));
    setActivePlan({
      id: plan.id,
      productionSlug: plan.productionSlug,
      productionNameEn: plan.productionNameEn,
      productionNameAr: plan.productionNameAr,
      productionUrl: plan.productionUrl,
      titleEn: plan.titleEn,
      titleAr: plan.titleAr,
      campaignGoal: plan.campaignGoal,
      monthlyBudgetUsd: plan.monthlyBudgetUsd,
      timeframeDays: plan.timeframeDays,
      targetMarkets: plan.targetMarkets,
      status: plan.status,
      notes: plan.notes,
      liveAudit: plan.liveAudit,
      planContent: plan.planContent,
    });
  };

  const handleDeletePlan = async (planId: string) => {
    try {
      if (user) {
        await deleteMarketingPlan(planId);
      } else {
        deleteLocalPlan(planId);
      }
      setSavedPlans((prev) => prev.filter((p) => p.id !== planId));
      if (activePlan?.id === planId) {
        setActivePlan(null);
      }
      showBanner('success', 'Saved plan deleted.');
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to delete plan.');
    }
  };

  const handleAddProduction = async (
    prod: Omit<ProductionProfile, 'isCustom' | 'recordId'>
  ) => {
    setIsSaving(true);
    try {
      if (user) {
        const saved = await saveCustomProduction(user.uid, prod);
        setCustomProductions((prev) => [...prev, saved]);
        handleSelectProduction(saved);
        showBanner('success', `${saved.nameEn} added and synced to PostgreSQL workspace.`);
      } else {
        const savedLocal = saveLocalCustomProduction(prod);
        setCustomProductions((prev) => [...prev, savedLocal]);
        handleSelectProduction(savedLocal);
        showBanner('success', `${savedLocal.nameEn} added to your portfolio.`);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveCustomProduction = async (prod: ProductionProfile) => {
    if (prod.recordId && user) {
      await deleteCustomProduction(prod.recordId);
    } else {
      deleteLocalCustomProduction(prod.slug);
    }
    setCustomProductions((prev) => prev.filter((p) => p.slug !== prod.slug));
    if (selectedSlug === prod.slug) {
      handleSelectProduction(DEFAULT_PRODUCTIONS[0]);
    }
  };

  const handleUpdateMediaPackage = useCallback((pkg: MediaMarketingPackage) => {
    setMediaPackagesBySlug((prev) => {
      const next = { ...prev, [pkg.productionSlug]: pkg };
      try {
        localStorage.setItem(MEDIA_PACKAGES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleUpdateManual = useCallback((manual: GeneratedUserManual) => {
    setManualsBySlug((prev) => {
      const next = { ...prev, [manual.productionSlug]: manual };
      try {
        localStorage.setItem(MANUALS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleUpdateFunnelKit = useCallback((kit: GeneratedFunnelKit) => {
    setFunnelKitsBySlug((prev) => {
      const next = { ...prev, [kit.productionSlug]: kit };
      try {
        localStorage.setItem(FUNNELS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleSaveLeads = useCallback((leads: MarketingLead[]) => {
    setCrmLeads(leads);
    try {
      localStorage.setItem(CRM_LEADS_STORAGE_KEY, JSON.stringify(leads));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const handleUpdateMultiCampaign = useCallback((plan: GeneratedMultiCampaignPlan) => {
    setMultiCampaignPlan(plan);
    try {
      localStorage.setItem(MULTI_CAMPAIGN_STORAGE_KEY, JSON.stringify(plan));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const handleUpdateAdsKit = useCallback((kit: GeneratedPaidAdsKit) => {
    setAdsKitsBySlug((prev) => {
      const next = { ...prev, [kit.productionSlug]: kit };
      try {
        localStorage.setItem(ADS_KITS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleUpdateLearningHub = useCallback((hub: GeneratedLearningHub) => {
    setLearningHubsBySlug((prev) => {
      const next = { ...prev, [hub.productionSlug]: hub };
      try {
        localStorage.setItem(LEARNING_HUBS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleUpdateBrand = useCallback((brand: TenantBrandIdentity) => {
    setBrandsBySlug((prev) => {
      const next = { ...prev, [brand.tenantSlug]: brand };
      try {
        localStorage.setItem(BRANDS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleUpdatePortalState = useCallback((next: SalesClientPortalState) => {
    setPortalState(next);
    try {
      localStorage.setItem(PORTAL_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const handleUpdateAdminSettings = useCallback(
    (next: StudioAdminSettings) => {
      if (!isSuperAdmin) {
        showBanner(
          'error',
          uiLang === 'ar'
            ? 'يتطلب هذا الإجراء تسجيل الدخول بحساب مدير النظام العام.'
            : 'Platform Super-Admin authentication is required.'
        );
        return;
      }
      setAdminSettings(next);
      try {
        localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
    },
    [isSuperAdmin, showBanner, uiLang]
  );

  const activeTenantSlug = workspaceView === 'home' ? '_platform' : selectedProduction.slug;

  const workspaceAuthHeaders = useMemo(
    () =>
      buildWorkspaceAuthHeaders({
        tenantSlug: activeTenantSlug,
        platformUser: user,
        platformSessionToken,
        clientUser,
        clientToken,
        isSuperAdmin,
        lockedTenantSlug,
      }),
    [
      activeTenantSlug,
      user,
      platformSessionToken,
      clientUser,
      clientToken,
      isSuperAdmin,
      lockedTenantSlug,
    ]
  );

  // ---- Client context: workspace tools serve a tenant's CLIENTS (activeClientId), not the agency itself ----
  const isOperatorSession = !isDirectCustomerSession && isWorkspaceAuthenticated;
  const clientsEnabled =
    isOperatorSession && Object.keys(workspaceAuthHeaders).length > 0 && (!isSuperAdmin || selectedProduction.slug === 'eemp');
  const { clients: workspaceClients, loaded: workspaceClientsLoaded, reload: reloadWorkspaceClients } = useWorkspaceClients(
    selectedProduction.slug,
    workspaceAuthHeaders,
    clientsEnabled
  );
  const [activeClientId, setActiveClientIdState] = useState<string>('');
  useEffect(() => {
    if (!workspaceClientsLoaded) return;
    let stored = '';
    try {
      stored = localStorage.getItem(`eemp_active_client_${selectedProduction.slug}`) || '';
    } catch {
      /* ignore */
    }
    setActiveClientIdState((prev) => {
      if (prev === ADHOC_ID) return prev;
      if (stored === AGENCY_CONTEXT) return AGENCY_CONTEXT;
      if (stored && workspaceClients.some((c) => c.customerId === stored)) return stored;
      return workspaceClients[0]?.customerId || '';
    });
  }, [workspaceClientsLoaded, workspaceClients, selectedProduction.slug]);
  const setActiveClientId = useCallback(
    (id: string) => {
      setActiveClientIdState(id);
      if (id === ADHOC_ID) return;
      try {
        localStorage.setItem(`eemp_active_client_${selectedProduction.slug}`, id);
      } catch {
        /* ignore */
      }
    },
    [selectedProduction.slug]
  );
  const [adHocClient, setAdHocClient] = useState<WorkspaceClient | null>(null);
  const activeClient = useMemo(
    () =>
      activeClientId === ADHOC_ID
        ? adHocClient
        : activeClientId && activeClientId !== AGENCY_CONTEXT
          ? workspaceClients.find((c) => c.customerId === activeClientId) || null
          : null,
    [activeClientId, workspaceClients, adHocClient]
  );
  const workProduction: WorkProduction = useMemo(
    () => buildWorkProduction(selectedProduction, activeClient),
    [selectedProduction, activeClient]
  );
  // Per-client generator outputs (brand / media / ads / funnel / campaign) so clients never share state
  type ClientArtifacts = {
    brand?: TenantBrandIdentity;
    media?: MediaMarketingPackage;
    ads?: GeneratedPaidAdsKit;
    funnel?: GeneratedFunnelKit;
    campaign?: GeneratedMultiCampaignPlan;
  };
  const [clientArtifacts, setClientArtifacts] = useState<Record<string, ClientArtifacts>>(() => {
    try {
      return JSON.parse(localStorage.getItem('eemp_client_artifacts_v1') || '{}');
    } catch {
      return {};
    }
  });
  const clientKey = activeClient ? workProduction.auditKey || '' : '';
  const updateClientArtifact = useCallback(
    <K extends keyof ClientArtifacts>(
      key: string,
      field: K,
      value: NonNullable<ClientArtifacts[K]>,
      kind: 'brand_kit' | 'media' | 'campaign' | 'other',
      title: string
    ) => {
      setClientArtifacts((prev) => {
        const next = { ...prev, [key]: { ...(prev[key] || {}), [field]: value } };
        try {
          localStorage.setItem('eemp_client_artifacts_v1', JSON.stringify(next));
        } catch {
          // quota: keep in-memory copy only
        }
        return next;
      });
      if (workProduction.clientId) {
        void saveClientDeliverable({
          headers: workspaceAuthHeaders,
          tenantSlug: workProduction.slug,
          clientId: workProduction.clientId,
          kind,
          title,
          payload: value,
          slot: `latest_${String(field)}`,
        });
      }
    },
    [workProduction.clientId, workProduction.slug, workspaceAuthHeaders]
  );

  // Hydrate latest_* slot deliverables (latest_brand, latest_media, latest_ads, latest_funnel, latest_campaign)
  // directly from PostgreSQL eemp.client_deliverables so hard reloads (Ctrl+Shift+R) always restore saved state
  useEffect(() => {
    if (!clientsEnabled || !activeClient || activeClient.adHoc || !activeClient.customerId || !clientKey) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/workspace/clients/${encodeURIComponent(activeClient.customerId)}/deliverables?tenantSlug=${encodeURIComponent(selectedProduction.slug)}&includePayload=true`,
          {
            headers: {
              ...workspaceAuthHeaders,
              'X-Tenant-Slug': selectedProduction.slug,
            },
          }
        );
        if (!res.ok || cancelled) return;
        const data = await res.json().catch(() => ({}));
        const rows: Array<{ slot?: string; kind?: string; payload?: unknown }> = Array.isArray(data?.deliverables)
          ? data.deliverables
          : [];
        const slotMap: Record<string, keyof ClientArtifacts> = {
          latest_brand: 'brand',
          latest_media: 'media',
          latest_ads: 'ads',
          latest_funnel: 'funnel',
          latest_campaign: 'campaign',
        };
        const hydrated: Partial<ClientArtifacts> = {};
        for (const row of rows) {
          const field = row.slot ? slotMap[row.slot] : undefined;
          if (field && !hydrated[field] && row.payload && typeof row.payload === 'object') {
            hydrated[field] = row.payload as never;
          }
        }
        if (cancelled || Object.keys(hydrated).length === 0) return;
        setClientArtifacts((prev) => {
          const mergedForKey = { ...(prev[clientKey] || {}), ...hydrated };
          const next = { ...prev, [clientKey]: mergedForKey };
          try {
            localStorage.setItem('eemp_client_artifacts_v1', JSON.stringify(next));
          } catch {
            // quota
          }
          return next;
        });
      } catch {
        // non-blocking offline fallback to localStorage
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clientsEnabled, activeClient?.customerId, activeClient?.adHoc, selectedProduction.slug, clientKey, workspaceAuthHeaders]);

  // Default the brief (budget / markets / goal / horizon / notes) from the selected client, not the agency profile
  useEffect(() => {
    if (!workspaceClientsLoaded) return;
    const brief = activeClient?.brief;
    setCampaignGoal(brief?.goal || 'lead_gen');
    setTimeframeDays(90);
    setMonthlyBudgetUsd(workProduction.defaultBudgetUsd);
    setTargetMarketsText((Array.isArray(workProduction.targetMarkets) ? workProduction.targetMarkets : []).join(', '));
    setStrategistContext(
      activeClient
        ? [
          `Client: ${activeClient.companyName}${activeClient.industry ? ` (${activeClient.industry})` : ''}`,
          brief?.tone ? `Tone/brand direction: ${brief.tone}` : '',
          brief?.notes || '',
        ]
          .filter(Boolean)
          .join('\n')
        : ''
    );
    if (activeClient?.brief?.audit) {
      const key = workProduction.auditKey || workProduction.slug;
      setAuditBySlug((prev) => ({ ...prev, [key]: activeClient.brief!.audit as LiveSiteAudit }));
    }
    const existing = activeClient ? savedPlans.find((p) => p.clientId === activeClient.customerId) : undefined;
    if (existing) {
      setActivePlan({
        id: existing.id,
        productionSlug: existing.productionSlug,
        productionNameEn: existing.productionNameEn,
        productionNameAr: existing.productionNameAr,
        productionUrl: existing.productionUrl,
        titleEn: existing.titleEn,
        titleAr: existing.titleAr,
        campaignGoal: existing.campaignGoal,
        monthlyBudgetUsd: existing.monthlyBudgetUsd,
        timeframeDays: existing.timeframeDays,
        targetMarkets: existing.targetMarkets,
        status: existing.status,
        notes: existing.notes,
        liveAudit: existing.liveAudit,
        planContent: existing.planContent,
      });
      setCampaignGoal(existing.campaignGoal);
      setMonthlyBudgetUsd(existing.monthlyBudgetUsd);
      setTimeframeDays(existing.timeframeDays);
      setTargetMarketsText(existing.targetMarkets.join(', '));
    } else {
      setActivePlan(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeClientId, workspaceClientsLoaded, selectedProduction.slug, adHocClient]);

  const recordAuditEvent = useCallback(
    (action: string, details: string, severity: 'info' | 'warning' | 'critical' = 'info') => {
      const actor = clientUser?.email || user?.email || user?.displayName || 'Studio Operator';
      setAdminSettings((prev) => {
        const event = {
          id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestampMs: Date.now(),
          actor,
          role: isSuperAdmin ? ('super_admin' as const) : ('client_viewer' as const),
          tenantSlug: lockedTenantSlug || selectedSlug,
          action,
          details,
          severity,
        };
        const next: StudioAdminSettings = {
          ...prev,
          auditLogs: [event, ...prev.auditLogs].slice(0, 120),
        };
        try {
          localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });

      // Mirror non-blockingly to PostgreSQL History & Records Vault ONLY when authenticated agency/platform staff
      if (!isWorkspaceAuthenticated || isDirectCustomerSession || Object.keys(workspaceAuthHeaders).length === 0) {
        return;
      }
      const actionVerb = action.split('.')[1] || action;
      const mappedAction = actionVerb.includes('delete')
        ? 'delete'
        : actionVerb.includes('export')
          ? 'export'
          : actionVerb.includes('backup')
            ? 'backup'
            : actionVerb.includes('restore')
              ? 'restore'
              : actionVerb.includes('generate')
                ? 'generate'
                : actionVerb.includes('login') || actionVerb.includes('auth')
                  ? 'auth'
                  : 'update';
      fetch('/api/ops/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...workspaceAuthHeaders },
        body: JSON.stringify({
          tenantSlug: lockedTenantSlug || selectedSlug || '_platform',
          module: action.split('.')[0] || 'workspace',
          entityType: action.split('.')[0] || 'workspace',
          actionType: mappedAction,
          title: action,
          summary: details,
          actorName: actor,
          actorRole: isSuperAdmin ? 'admin' : 'tenant_member',
          severity,
        }),
      }).catch(() => {
        // Non-blocking audit mirror
      });
    },
    [
      user,
      clientUser,
      selectedSlug,
      lockedTenantSlug,
      isSuperAdmin,
      isDirectCustomerSession,
      isWorkspaceAuthenticated,
      workspaceAuthHeaders,
    ]
  );

  const handleExportFullBackup = useCallback(() => {
    if (!isSuperAdmin) {
      showBanner(
        'error',
        uiLang === 'ar'
          ? 'يتطلب تصدير النسخة الاحتياطية تسجيل الدخول بحساب مدير النظام العام.'
          : 'Platform Super-Admin authentication is required to export full backups.'
      );
      return;
    }
    const snapshot = {
      version: 1,
      exportedAt: new Date().toISOString(),
      uiLang,
      surfaceTheme,
      accentTheme,
      brandsBySlug,
      portalState,
      adminSettings,
      crmLeads,
      mediaPackagesBySlug,
      manualsBySlug,
      funnelKitsBySlug,
      adsKitsBySlug,
      learningHubsBySlug,
      multiCampaignPlan,
    };
    triggerTextDownload(
      `eemp-studio-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(snapshot, null, 2),
      'application/json;charset=utf-8'
    );
    recordAuditEvent(
      'backup.exported',
      'Exported full End-to-End Marketing Platform (EEMP) JSON backup snapshot.'
    );
    showBanner(
      'success',
      uiLang === 'ar'
        ? 'تم تحميل النسخة الاحتياطية الكاملة بصيغة JSON.'
        : 'Full studio backup JSON exported.'
    );
  }, [
    uiLang,
    surfaceTheme,
    accentTheme,
    brandsBySlug,
    portalState,
    adminSettings,
    crmLeads,
    mediaPackagesBySlug,
    manualsBySlug,
    funnelKitsBySlug,
    adsKitsBySlug,
    learningHubsBySlug,
    multiCampaignPlan,
    recordAuditEvent,
    showBanner,
    isSuperAdmin,
  ]);

  const handleImportFullBackup = useCallback(
    (jsonText: string) => {
      if (!isSuperAdmin) {
        showBanner(
          'error',
          uiLang === 'ar'
            ? 'يتطلب استيراد النسخة الاحتياطية تسجيل الدخول بحساب مدير النظام العام.'
            : 'Platform Super-Admin authentication is required to restore backups.'
        );
        return;
      }
      try {
        const parsed = JSON.parse(jsonText);
        if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
          throw new Error('Unrecognized backup format.');
        }
        if (parsed.brandsBySlug && typeof parsed.brandsBySlug === 'object') {
          setBrandsBySlug(parsed.brandsBySlug);
          localStorage.setItem(BRANDS_STORAGE_KEY, JSON.stringify(parsed.brandsBySlug));
        }
        if (parsed.portalState && Array.isArray(parsed.portalState.clients)) {
          handleUpdatePortalState(parsed.portalState);
        }
        if (parsed.adminSettings && parsed.adminSettings.rolePermissions) {
          handleUpdateAdminSettings(parsed.adminSettings);
        }
        if (Array.isArray(parsed.crmLeads)) {
          handleSaveLeads(parsed.crmLeads);
        }
        recordAuditEvent('backup.restored', 'Restored studio workspace from JSON backup.', 'warning');
        showBanner(
          'success',
          uiLang === 'ar'
            ? 'تمت استعادة النسخة الاحتياطية بنجاح.'
            : 'Workspace backup restored successfully.'
        );
      } catch (err) {
        showBanner(
          'error',
          err instanceof Error ? err.message : 'Invalid backup JSON file.'
        );
      }
    },
    [handleUpdatePortalState, handleUpdateAdminSettings, handleSaveLeads, recordAuditEvent, showBanner, uiLang, isSuperAdmin]
  );

  const handleSubmitSalesInquiry = useCallback(
    (payload: {
      companyName: string;
      contactName: string;
      email: string;
      whatsapp: string;
      tenantSlug: string;
      tier: ClientAccountTier;
      billingCycle: 'monthly' | 'annual';
      monthlyValueUsd: number;
      notes: string;
    }) => {
      const now = Date.now();
      const newLead: MarketingLead = {
        id: `lead_${now}_${Math.random().toString(36).slice(2, 6)}`,
        productionSlug: payload.tenantSlug,
        name: payload.contactName,
        company: payload.companyName,
        city: 'GCC / MENA',
        whatsapp: payload.whatsapp,
        channel: `Landing Sales Tier (${payload.tier}, ${payload.billingCycle})`,
        stage: 'new',
        dealValueUsd: payload.monthlyValueUsd,
        notes: `${payload.email}${payload.notes ? ` — ${payload.notes}` : ''}`,
        createdAtMs: now,
        updatedAtMs: now,
      };
      handleSaveLeads([newLead, ...crmLeads]);

      const codePrefix = payload.tenantSlug.slice(0, 4).toUpperCase().replace(/[^A-Z0-9]/g, 'M');
      const codeNum = Math.floor(1000 + Math.random() * 9000);
      const newClient: PortalClientAccount = {
        id: `client_${now}_${Math.random().toString(36).slice(2, 6)}`,
        tenantSlug: payload.tenantSlug,
        companyName: payload.companyName,
        contactName: payload.contactName,
        email: payload.email,
        whatsapp: payload.whatsapp,
        city: 'GCC / MENA',
        tier: payload.tier,
        status: 'onboarding',
        monthlyRetainerUsd: payload.monthlyValueUsd,
        portalAccessCode: `${codePrefix}-${codeNum}`,
        accountManager: 'EEMP Growth Desk',
        allowedModules: {
          marketingPlans: true,
          brandKit: true,
          mediaAssets: payload.tier !== 'starter',
          paidAds: payload.tier !== 'starter',
          invoices: true,
          learningAcademy: payload.tier === 'enterprise',
        },
        notes:
          payload.notes ||
          `Submitted from Home Landing Page (${payload.tier} · ${payload.billingCycle}).`,
        createdAtMs: now,
        updatedAtMs: now,
      };
      handleUpdatePortalState({
        ...portalState,
        clients: [newClient, ...portalState.clients],
      });

      recordAuditEvent(
        'sales_inquiry.received',
        `New ${payload.tier} (${payload.billingCycle}) inquiry from ${payload.companyName} ($${payload.monthlyValueUsd}/mo) — created CRM lead & onboarding client account.`
      );
      showBanner(
        'success',
        uiLang === 'ar'
          ? `تم تسجيل طلب ${payload.companyName} وإنشاء حساب تهيئة في بوابة المبيعات والعملاء.`
          : `Inquiry for ${payload.companyName} recorded in Lead CRM and added to the Sales & Client Portal.`
      );
    },
    [crmLeads, handleSaveLeads, portalState, handleUpdatePortalState, recordAuditEvent, showBanner, uiLang]
  );

  const handleClientAuthSuccess = useCallback(
    (portalUser: PortalRegisteredUser, token: string, isNewRegistration?: boolean) => {
      actionFeedback.showSuccess(
        isNewRegistration
          ? `Account created & signed in as ${portalUser.fullName || portalUser.email}`
          : `Welcome back, ${portalUser.fullName || portalUser.email}`,
        isNewRegistration
          ? `تم إنشاء الحساب وتسجيل الدخول: ${portalUser.fullName || portalUser.email}`
          : `مرحباً بعودتك، ${portalUser.fullName || portalUser.email}`
      );
      setClientUser(portalUser);
      setClientToken(token);
      const isClientRole = !AGENCY_STAFF_ROLES.has((portalUser.role || '').trim().toLowerCase());
      if (isClientRole) {
        setPendingAuthTarget(null);
        setCommandPaletteOpen(false);
        setConciergeDrawerOpen(false);
        setOnboardingWizardOpen(false);
        setWorkspaceView('clientAuth');
        if (typeof window !== 'undefined') {
          window.history.replaceState(null, '', '/client/portal');
        }
      } else {
        const pending = pendingAuthTargetRef.current;
        const staffTenantSlug = (portalUser.tenantSlug || '').trim().toLowerCase();
        if (staffTenantSlug && !isSuperAdmin) {
          setSelectedSlug(staffTenantSlug);
        } else if (pending?.tenantSlug) {
          setSelectedSlug(pending.tenantSlug.trim().toLowerCase());
        }
        if (pending?.graphicSeed) {
          setPendingGraphicSeed(pending.graphicSeed);
        }
        const nextView: WorkspaceViewId = pending
          ? pending.view === 'admin' && !isSuperAdmin
            ? 'overview'
            : pending.view
          : loadPersistedWorkspaceView(isSuperAdmin) || 'e2ePlatform';
        setPendingAuthTarget(null);
        setWorkspaceView(nextView);
      }
      const emailLower = portalUser.email.toLowerCase();
      const existingClient = portalState.clients.find(
        (c) => c.email.toLowerCase() === emailLower
      );
      if (isNewRegistration || !existingClient) {
        const now = Date.now();
        const codePrefix = (portalUser.tenantSlug || 'EEMP')
          .slice(0, 4)
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, 'M');
        const codeNum = Math.floor(1000 + Math.random() * 9000);
        const monthlyRetainerUsd =
          portalUser.tier === 'enterprise'
            ? 2400
            : portalUser.tier === 'growth'
              ? 1650
              : 890;
        const newClient: PortalClientAccount = {
          id: `client_reg_${now}_${Math.random().toString(36).slice(2, 6)}`,
          tenantSlug: portalUser.tenantSlug || allProductions[0]?.slug || 'oxengl',
          companyName: portalUser.companyName || portalUser.fullName,
          contactName: portalUser.fullName,
          email: portalUser.email,
          whatsapp: portalUser.whatsapp || '',
          city: portalUser.city || 'GCC / MENA',
          tier: portalUser.tier,
          status: 'active',
          monthlyRetainerUsd,
          portalAccessCode: `${codePrefix}-${codeNum}`,
          accountManager: activeAdminProfile.fullNameEn || 'EEMP Growth Desk',
          allowedModules: {
            marketingPlans: true,
            brandKit: true,
            mediaAssets: portalUser.tier !== 'starter',
            paidAds: portalUser.tier !== 'starter',
            invoices: true,
            learningAcademy: portalUser.tier === 'enterprise',
          },
          notes: `Self-registered via EEMP Client Portal (${portalUser.tier}).`,
          createdAtMs: now,
          updatedAtMs: now,
        };
        handleUpdatePortalState({
          ...portalState,
          clients: [newClient, ...portalState.clients],
        });
        recordAuditEvent(
          'client_portal.registered',
          `Public client portal registration: ${portalUser.fullName} (${portalUser.companyName}) linked to tenant ${newClient.tenantSlug}.`
        );
      } else {
        recordAuditEvent(
          'client_portal.signed_in',
          `Client portal sign-in: ${portalUser.fullName} (${portalUser.email}).`
        );
      }
    },
    [
      portalState,
      allProductions,
      activeAdminProfile.fullNameEn,
      handleUpdatePortalState,
      recordAuditEvent,
    ]
  );

  const handleClientLogout = useCallback(() => {
    setClientUser(null);
    setClientToken(null);
    savePersistedWorkspaceView(null);
    resetTransientWorkspaceState();
    if (!isSuperAdmin && !platformBoundTenantSlug) {
      setIsTenantPortalScoped(false);
      setWorkspaceView('home');
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.history.replaceState(null, '', '/');
      }
    }
  }, [isSuperAdmin, platformBoundTenantSlug, resetTransientWorkspaceState]);

  const handleTenantRegistered = useCallback(
    (newTenant: ProductionProfile, adminUser: PortalRegisteredUser, token: string) => {
      setRegisteredTenants((prev) => {
        const filtered = prev.filter((p) => p.slug !== newTenant.slug);
        return [newTenant, ...filtered];
      });
      setSelectedSlug(newTenant.slug);
      setIsTenantPortalScoped(true);
      handleClientAuthSuccess(adminUser, token, true);
      setWorkspaceView('e2ePlatform');
      setOnboardingWizardOpen(true);
    },
    [handleClientAuthSuccess]
  );

  const handleSaveGraphicAsset = useCallback((asset: GeneratedGraphicAsset) => {
    setSavedGraphics((prev) => {
      const next = [asset, ...prev.filter((g) => g.id !== asset.id)].slice(0, 24);
      // Gracefully fit within localStorage quota
      for (let limit = next.length; limit >= 1; limit -= 1) {
        try {
          localStorage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify(next.slice(0, limit)));
          break;
        } catch {
          // retry with fewer stored items
        }
      }
      return next;
    });
  }, []);

  const handleDeleteGraphicAsset = useCallback((assetId: string) => {
    setSavedGraphics((prev) => {
      const next = prev.filter((g) => g.id !== assetId);
      try {
        localStorage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const activeAudit = auditBySlug[workProduction.auditKey || workProduction.slug] || activePlan?.liveAudit || null;

  const refreshOpsSnapshot = useCallback(
    async (tenantSlug?: string, rangeDays = 30) => {
      if (!isWorkspaceAuthenticated || Object.keys(workspaceAuthHeaders).length === 0) return;
      const targetSlug =
        !isSuperAdmin && lockedTenantSlug ? lockedTenantSlug : tenantSlug || activeTenantSlug;
      try {
        const qs = new URLSearchParams({
          tenantSlug: targetSlug,
          rangeDays: String(rangeDays),
        });
        const res = await fetch(`/api/ops/overview?${qs.toString()}`, {
          headers: { ...workspaceAuthHeaders, 'X-Tenant-Slug': targetSlug },
        });
        if (res.ok) {
          const data = (await res.json()) as OpsSuiteSnapshot;
          if (data && data.analytics && Array.isArray(data.templates)) {
            setOpsSnapshot(data);
          }
        }
      } catch {
        // ignore transient refresh failure
      }
    },
    [activeTenantSlug, isWorkspaceAuthenticated, workspaceAuthHeaders, isSuperAdmin, lockedTenantSlug]
  );

  useEffect(() => {
    if (!isWorkspaceAuthenticated || isDirectCustomerSession || Object.keys(workspaceAuthHeaders).length === 0) {
      if (isDirectCustomerSession) {
        setBackendWorkspaceCustomers([]);
      }
      return;
    }
    let cancelled = false;
    const effectiveSlug =
      !isSuperAdmin && lockedTenantSlug ? lockedTenantSlug : activeTenantSlug;
    const tenantHeaders = { ...workspaceAuthHeaders, 'X-Tenant-Slug': effectiveSlug };
    const tenantParam = encodeURIComponent(effectiveSlug);

    const loadCommerce = () => {
      setCommerceLoadError(null);
      fetch(`/api/commerce/snapshot?tenantSlug=${tenantParam}`, { headers: tenantHeaders })
        .then(async (res) => {
          const data = await res.json().catch(() => null);
          if (!res.ok) {
            throw new Error((data && (data.detail || data.error)) || `HTTP ${res.status}`);
          }
          return data;
        })
        .then((data) => {
          const snap = data?.snapshot || data;
          if (!cancelled && snap && Array.isArray(snap.domains)) {
            setCommerceSnapshot(snap as CommerceAndAccountingSnapshot);
            setCommerceLoadError(null);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setCommerceLoadError(err instanceof Error ? err.message : 'Unable to load accounting snapshot.');
          }
        });
    };
    loadCommerce();

    fetch(`/api/platform/overview?tenantSlug=${tenantParam}`, { headers: tenantHeaders })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.tenants)) {
          setPlatformSnapshot(data as PlatformOpsSnapshot);
        }
      })
      .catch(() => {
        // Keep fallback platform snapshot if PostgreSQL is warming up
      });

    fetch(`/api/deals/overview?tenantSlug=${tenantParam}`, { headers: tenantHeaders })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.locations)) {
          setDealsSnapshot(data as DealsAndLocationsSnapshot);
        }
      })
      .catch(() => {
        // Keep fallback deals snapshot while PostgreSQL warms up
      });

    fetch(`/api/ops/overview?tenantSlug=${tenantParam}&rangeDays=30`, { headers: tenantHeaders })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && data.analytics && Array.isArray(data.templates)) {
          setOpsSnapshot(data as OpsSuiteSnapshot);
        }
      })
      .catch(() => {
        // Keep fallback ops snapshot while PostgreSQL warms up
      });

    if (!isSuperAdmin && effectiveSlug && effectiveSlug !== 'all' && effectiveSlug !== '_platform') {
      fetch(`/api/tenants/${tenantParam}/customers`, { headers: tenantHeaders })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !data || !Array.isArray(data.customers)) return;
          const mapped: PortalClientAccount[] = data.customers
            .filter(
              (row: Record<string, unknown>) =>
                String(row.tenantSlug || '').trim().toLowerCase() === effectiveSlug
            )
            .map((row: Record<string, unknown>) => ({
              id: String(row.customerId || `cust_${row.id}`),
              tenantSlug: effectiveSlug,
              companyName: String(row.companyName || ''),
              contactName: String(row.contactName || row.companyName || ''),
              email: String(row.email || ''),
              whatsapp: String(row.whatsapp || row.phone || ''),
              city: String(row.countryCity || ''),
              tier: 'growth',
              status: 'active',
              monthlyRetainerUsd: 0,
              portalAccessCode: String(row.customerId || '').slice(0, 12),
              accountManager: effectiveSlug,
              allowedModules: {
                marketingPlans: true,
                brandKit: true,
                mediaAssets: true,
                paidAds: true,
                invoices: true,
                learningAcademy: true,
              },
              notes: String(row.websiteUrl || row.industry || ''),
              createdAtMs: row.createdAt ? Date.parse(String(row.createdAt)) || Date.now() : Date.now(),
              updatedAtMs: row.createdAt ? Date.parse(String(row.createdAt)) || Date.now() : Date.now(),
            }));
          setBackendWorkspaceCustomers(mapped);
        })
        .catch(() => {
          if (!cancelled) setBackendWorkspaceCustomers([]);
        });
    } else {
      setBackendWorkspaceCustomers([]);
    }
    return () => {
      cancelled = true;
    };
  }, [activeTenantSlug, isWorkspaceAuthenticated, isDirectCustomerSession, workspaceAuthHeaders, isSuperAdmin, lockedTenantSlug]);

  // Lightweight live UI Visitor / Viewer telemetry tracker per EEMP & per tenant
  useEffect(() => {
    let sessionId = 'sess_web';
    try {
      const existing = sessionStorage.getItem('eemp_visitor_sid_v1');
      if (existing) {
        sessionId = existing;
      } else {
        sessionId = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        sessionStorage.setItem('eemp_visitor_sid_v1', sessionId);
      }
    } catch {
      // sessionStorage unavailable in restricted frames
    }
    const width = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const deviceType = width < 768 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop';
    const visitorType = clientUser
      ? 'client_portal'
      : workspaceView === 'home'
        ? 'public_visitor'
        : 'admin';
    const targetTenantSlug = workspaceView === 'home' ? '_platform' : selectedProduction.slug;

    fetch('/api/ops/analytics/track', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-Slug': targetTenantSlug,
      },
      body: JSON.stringify({
        tenantSlug: targetTenantSlug,
        sessionId,
        visitorType,
        pageView: workspaceView,
        referrer: typeof document !== 'undefined' && document.referrer ? document.referrer : 'direct',
        deviceType,
        locale: uiLang,
        durationSec: 45,
        converted: workspaceView === 'commerce' || workspaceView === 'proposalsHub',
      }),
    }).catch(() => {
      // Non-blocking analytics beacon
    });
  }, [workspaceView, selectedProduction.slug, uiLang, clientUser]);

  const handleLaunchAiTemplate = useCallback(
    (tpl: AiTemplateItem) => {
      const activePrompt = uiLang === 'ar' ? tpl.promptPresetAr : tpl.promptPresetEn;
      const activeTitle = uiLang === 'ar' ? tpl.titleAr : tpl.titleEn;

      if (tpl.generatorType === 'marketing_plan') {
        const cfg = tpl.config || {};
        if (typeof cfg.budgetUsd === 'number' && cfg.budgetUsd > 0) {
          setMonthlyBudgetUsd(cfg.budgetUsd);
        }
        if (typeof cfg.timeframeDays === 'number' && cfg.timeframeDays > 0) {
          setTimeframeDays(cfg.timeframeDays);
        }
        if (typeof cfg.goal === 'string') {
          setCampaignGoal(cfg.goal as CampaignGoal);
        }
        setStrategistContext(activePrompt);
        setWorkspaceView('studio');
      } else if (tpl.generatorType === 'graphic') {
        const cfg = tpl.config || {};
        const formatFromRatio: GraphicQuickSeed['formatId'] =
          cfg.aspectRatio === '9:16'
            ? 'story_reel'
            : cfg.aspectRatio === '16:9'
              ? 'web_hero'
              : cfg.aspectRatio === '4:5'
                ? 'ig_portrait'
                : cfg.aspectRatio === '3:4'
                  ? 'print_poster'
                  : 'social_square';
        setPendingGraphicSeed({
          title: activeTitle,
          brief: uiLang === 'ar' ? tpl.descriptionAr : tpl.descriptionEn,
          prompt: activePrompt,
          formatId: formatFromRatio,
          styleId: 'architectural_editorial',
          headlineEn: tpl.titleEn,
          headlineAr: tpl.titleAr,
          kickerEn: selectedProduction.nameEn,
          kickerAr: selectedProduction.nameAr,
          ctaEn: 'Explore Now',
          ctaAr: 'استكشف الآن',
        });
        setWorkspaceView('graphics');
      } else if (tpl.generatorType === 'brand') {
        setWorkspaceView('brand');
      } else if (tpl.generatorType === 'media_package') {
        setWorkspaceView('media');
      } else if (tpl.generatorType === 'campaigns_ads') {
        setWorkspaceView('campaigns');
      } else {
        setWorkspaceView('proposalsHub');
      }

      showBanner(
        'success',
        uiLang === 'ar'
          ? `تم تحميل القالب الجاهز «${tpl.titleAr}» في المولد المستهدف.`
          : `Ready template "${tpl.titleEn}" loaded into the target generator.`
      );
    },
    [selectedProduction.nameAr, selectedProduction.nameEn, showBanner, uiLang]
  );

  const refreshDealsSnapshot = useCallback(async () => {
    if (!isWorkspaceAuthenticated || Object.keys(workspaceAuthHeaders).length === 0) return;
    const effectiveSlug =
      !isSuperAdmin && lockedTenantSlug ? lockedTenantSlug : activeTenantSlug;
    try {
      const res = await fetch(
        `/api/deals/overview?tenantSlug=${encodeURIComponent(effectiveSlug)}`,
        { headers: { ...workspaceAuthHeaders, 'X-Tenant-Slug': effectiveSlug } }
      );
      if (res.ok) {
        const data = (await res.json()) as DealsAndLocationsSnapshot;
        if (Array.isArray(data.locations)) {
          setDealsSnapshot(data);
        }
      }
    } catch {
      // ignore transient refresh failure
    }
  }, [activeTenantSlug, isWorkspaceAuthenticated, workspaceAuthHeaders, isSuperAdmin, lockedTenantSlug]);

  // Google Maps Platform Demo Key runtime quota listener (Tier 1 + Tier 2)
  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Sync controlled transparent (liquid glass) UI theme tokens onto documentElement
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.glass = glassEnabled ? 'true' : 'false';
    const alpha = Math.max(0.48, Math.min(0.98, glassOpacity / 100));
    const blurPx = glassEnabled ? Math.round((1 - alpha) * 44 + 10) : 0;
    root.style.setProperty('--eemp-glass-alpha', String(alpha));
    root.style.setProperty('--eemp-glass-blur', `${blurPx}px`);
    try {
      localStorage.setItem('eemp_glass_enabled_v1', String(glassEnabled));
      localStorage.setItem('eemp_glass_opacity_v1', String(glassOpacity));
    } catch {
      // ignore storage errors
    }
  }, [glassEnabled, glassOpacity]);

  const activeTenantLightLineSetting: TenantLightLineSetting =
    tenantLightLineOverrides[selectedProduction.slug] || 'inherit';

  const effectiveLightLineMode: StudioLightLineMode =
    workspaceView === 'home'
      ? eempLightLineMode
      : activeTenantLightLineSetting === 'inherit'
        ? eempLightLineMode
        : activeTenantLightLineSetting;

  const handleChangeTenantLightLineMode = useCallback(
    (tenantSlug: string, setting: TenantLightLineSetting) => {
      setTenantLightLineOverrides((prev) => {
        const next = { ...prev };
        if (setting === 'inherit') {
          delete next[tenantSlug];
        } else {
          next[tenantSlug] = setting;
        }
        try {
          localStorage.setItem('eemp_tenant_light_line_v1', JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
        return next;
      });
    },
    []
  );

  // Sync optional Light-Hover & Cards Cycle Light-Line theme (EEMP + per-tenant override + tenant brand tint)
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.lightTheme = effectiveLightLineMode;
    try {
      localStorage.setItem('eemp_light_line_mode_v2', eempLightLineMode);
    } catch {
      // ignore storage errors
    }

    const tenantBrand = workspaceView === 'home' ? null : brandsBySlug[selectedProduction.slug];
    const primaryHex = tenantBrand?.palette?.[0]?.hex;
    const secondaryHex = tenantBrand?.palette?.[1]?.hex;
    if (primaryHex && /^#[0-9a-fA-F]{6}$/.test(primaryHex)) {
      root.style.setProperty('--eemp-light-accent', primaryHex);
    } else {
      root.style.removeProperty('--eemp-light-accent');
    }
    if (secondaryHex && /^#[0-9a-fA-F]{6}$/.test(secondaryHex)) {
      root.style.setProperty('--eemp-light-secondary', secondaryHex);
    } else {
      root.style.removeProperty('--eemp-light-secondary');
    }
  }, [effectiveLightLineMode, eempLightLineMode, workspaceView, selectedProduction.slug, brandsBySlug]);

  // Interactive cursor-tracking luminous border & light-line cards across EEMP & tenants (zero React re-renders)
  useEffect(() => {
    if (effectiveLightLineMode === 'off') return;
    const CARD_SELECTOR = [
      '.eemp-light-card',
      '[data-light-card="true"]',
      'main section.border[class*="rounded-"]',
      'main article.border[class*="rounded-"]',
      'main div.border.rounded-xl',
      'main div.border.rounded-2xl',
      '[data-eemp-landing="true"] section.border[class*="rounded-"]',
      '[data-eemp-landing="true"] article.border[class*="rounded-"]',
      '[data-eemp-landing="true"] div.border.rounded-xl',
      '[data-eemp-landing="true"] div.border.rounded-2xl',
    ].join(', ');
    let rafId: number | null = null;
    let lastEvent: PointerEvent | null = null;
    const onPointerMove = (e: PointerEvent) => {
      lastEvent = e;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        const ev = lastEvent;
        if (!ev) return;
        const target = ev.target instanceof Element ? ev.target.closest(CARD_SELECTOR) : null;
        if (
          target instanceof HTMLElement &&
          !target.classList.contains('no-light-card') &&
          !target.classList.contains('fixed') &&
          !target.classList.contains('absolute') &&
          !target.classList.contains('sticky')
        ) {
          const rect = target.getBoundingClientRect();
          target.style.setProperty('--eemp-mx', `${Math.round(ev.clientX - rect.left)}px`);
          target.style.setProperty('--eemp-my', `${Math.round(ev.clientY - rect.top)}px`);
        }
      });
    };
    document.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      document.removeEventListener('pointermove', onPointerMove);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [effectiveLightLineMode]);

  const handleConciergeNavigate = useCallback(
    (target: ConciergeActionTarget) => {
      setConciergeDrawerOpen(false);
      requestWorkspaceNavigation(target);
    },
    [requestWorkspaceNavigation]
  );

  const handleProvisionedFromCommerce = useCallback(
    (result: {
      tenantSlug: string;
      companyName: string;
      subdomain: string;
      engagementModel: EngagementModel;
      portalAuth?: { token: string; user: PortalRegisteredUser } | null;
    }) => {
      const exists = allProductions.some((p) => p.slug === result.tenantSlug);
      if (!exists) {
        const newTenantProfile: ProductionProfile = {
          slug: result.tenantSlug,
          nameEn: result.companyName,
          nameAr: result.companyName,
          url: `https://${result.subdomain}`,
          sectorEn:
            result.engagementModel === 'one_time'
              ? 'One-Time Client Production'
              : 'SaaS Agency Workspace',
          sectorAr:
            result.engagementModel === 'one_time'
              ? 'مشروع عميل لمرة واحدة'
              : 'منشأة عميل منصة SaaS',
          summaryEn: `Provisioned via EEMP Self-Registration (${result.engagementModel}) on ${result.subdomain}.`,
          summaryAr: `تمت التهيئة عبر محرك التسجيل الذاتي في EEMP على النطاق ${result.subdomain}.`,
          defaultBudgetUsd: result.engagementModel === 'one_time' ? 1500 : 1200,
          targetMarkets: ['MENA', 'GCC', 'Global'],
          isCustom: true,
        };
        setCustomProductions((prev) => [newTenantProfile, ...prev]);
        try {
          saveLocalCustomProduction(newTenantProfile);
        } catch {
          // ignore local cache failure
        }
      }
      setSelectedSlug(result.tenantSlug);

      if (result.portalAuth?.user && result.portalAuth?.token) {
        handleClientAuthSuccess(result.portalAuth.user, result.portalAuth.token, true);
      }

      recordAuditEvent(
        'commerce.self_registered',
        `Self-registered ${result.companyName} (${result.engagementModel}) with subdomain ${result.subdomain} and automatic accounting entries.`
      );
      showBanner(
        'success',
        uiLang === 'ar'
          ? `تم تفعيل ${result.companyName} على ${result.subdomain} وترحيل الفاتورة والقيود المحاسبية تلقائياً.`
          : `${result.companyName} provisioned on ${result.subdomain} with tax invoice and balanced ledger entries.`
      );
    },
    [allProductions, handleClientAuthSuccess, recordAuditEvent, showBanner, uiLang]
  );

  const renderGlobalConciergeOverlay = () => {
    if (workspaceView === 'concierge') return null;
    return (
      <div className="no-print">
        {!conciergeDrawerOpen && (
          <button
            type="button"
            data-testid="eemp-floating-ai-launcher"
            onClick={() => setConciergeDrawerOpen(true)}
            aria-label={
              uiLang === 'ar'
                ? 'فتح المساعد الذكي والصوتي'
                : 'Open AI & Voice Concierge'
            }
            className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] end-4 sm:end-6 z-40 group inline-flex items-center gap-2.5 p-2.5 md:px-3.5 md:py-2.5 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-teal-500/40 hover:border-teal-400/80 hover:scale-[1.02] active:scale-[0.98] rounded-2xl shadow-xl transition-all duration-200 cursor-pointer"
          >
            <span className="relative w-9 h-9 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md inline-flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
              <span className="absolute -top-1 -end-1 flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500 border border-white dark:border-slate-950" />
              </span>
            </span>
            <span className="hidden md:flex flex-col items-start text-start leading-tight">
              <span className="block text-xs font-extrabold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
                {uiLang === 'ar' ? 'المساعد الذكي والصوتي' : 'AI & Voice Concierge'}
              </span>
              <span className="block text-[10px] text-slate-500 dark:text-slate-400 whitespace-nowrap mt-0.5">
                {uiLang === 'ar' ? 'المعلم الذكي · دعم 24/7' : 'Teacher AI · 24/7 Care'}
              </span>
            </span>
            <Headphones className="w-4 h-4 text-teal-600 dark:text-teal-400 hidden md:block opacity-80 group-hover:opacity-100" />
          </button>
        )}

        {conciergeDrawerOpen && (
          <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-xs">
            <div
              className="flex-1"
              onClick={() => setConciergeDrawerOpen(false)}
              aria-hidden="true"
            />
            <div className="w-full max-w-[460px] h-full bg-white dark:bg-slate-950 border-s border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col">
              <AiConciergeHub
                mode="drawer"
                uiLang={uiLang}
                currentView={workspaceView}
                authHeaders={workspaceAuthHeaders}
                tenantName={
                  isIsolatedAgencyContext
                    ? uiLang === 'ar'
                      ? effectiveBrandSettings.brandNameAr
                      : effectiveBrandSettings.brandNameEn
                    : uiLang === 'ar'
                      ? selectedProduction.nameAr
                      : selectedProduction.nameEn
                }
                tenantSlug={selectedProduction.slug}
                rootDomain={commerceSnapshot.rootDomain}
                isVisitor={workspaceView === 'home' || !clientUser}
                totalTenants={allProductions.length}
                activeSubscriptions={
                  commerceSnapshot.subscriptions.filter((s) => s.status === 'active').length
                }
                activeOneTimeProjects={
                  commerceSnapshot.oneTimeProjects.filter((p) => p.status !== 'closed').length
                }
                onNavigateView={handleConciergeNavigate}
                onCloseDrawer={() => setConciergeDrawerOpen(false)}
              />
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderGmpQuotaBanner = () => {
    if (!gmpQuotaExceeded) return null;
    return (
      <div
        role="alert"
        className="sticky top-0 z-50 w-full bg-amber-50 dark:bg-amber-950/95 border-b border-amber-300 dark:border-amber-800 px-4 py-2 text-xs text-amber-900 dark:text-amber-100 flex items-center justify-between gap-3 no-print"
      >
        <span>
          {uiLang === 'ar'
            ? 'تم الوصول إلى الحد اليومي لحصة مفتاح خرائط Google التجريبي. لمتابعة الاستخدام بلا قيود راجع:'
            : 'Google Maps Platform Demo Key quota limit reached. Map or Places requests are temporarily throttled —'}{' '}
          <a
            href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-semibold text-amber-950 dark:text-amber-200 hover:opacity-80"
          >
            {uiLang === 'ar' ? 'دليل حل أخطاء الحصة' : 'Resolve quota exceeded errors'}
          </a>
        </span>
        <button
          type="button"
          onClick={() => setGmpQuotaExceeded(false)}
          aria-label={t.common.close}
          className="p-1 text-amber-800 dark:text-amber-200 hover:opacity-75 shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  // STRICT CLIENT SELF-SERVICE PORTAL MODE:
  // When authenticated as role === 'client', NEVER mount WorkspaceLauncherNav, agency stepper (مسار العمل),
  // Apps launcher (الوحدات), Open Agency Home (فتح صفحة الوكالة), CRM directory, or agency builders.
  if (isDirectCustomerSession && clientUser) {
    const handleClientDeliverableDecision = (
      deliverableId: string,
      status: 'approved' | 'changes_requested',
      comment?: string
    ) => {
      const ownDeliv = scopedPortalState.deliverables.find((d) => d.id === deliverableId);
      if (!ownDeliv) {
        showBanner(
          'error',
          uiLang === 'ar'
            ? 'لا يمكنك تعديل مخرجات غير مرتبطة بحسابك.'
            : 'You can only update deliverables assigned to your own account.'
        );
        return;
      }
      handleUpdatePortalState({
        ...portalState,
        deliverables: portalState.deliverables.map((d) =>
          d.id === deliverableId
            ? {
              ...d,
              status,
              clientComment: comment ?? d.clientComment,
              updatedAtMs: Date.now(),
            }
            : d
        ),
      });
      showBanner(
        'success',
        status === 'approved'
          ? uiLang === 'ar'
            ? 'تم اعتماد المخرج بنجاح.'
            : 'Deliverable approved.'
          : uiLang === 'ar'
            ? 'تم إرسال طلب التعديل إلى الوكالة.'
            : 'Revision request submitted.'
      );
    };

    return (
      <div
        data-eemp-client-portal-lock="true"
        className="relative min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col"
      >
        <EempAuroraBackdrop
          surfaceTheme={surfaceTheme}
          auroraPalette={auroraPalette}
          auroraMotion={auroraMotion}
          glassEnabled={glassEnabled}
        />
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 no-print">
          <div className="max-w-[1200px] mx-auto h-full flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <EempBrandMark brand={effectiveBrandSettings} uiLang={uiLang} size="sm" showTagline={false} />
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-full border bg-teal-50/90 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200 border-teal-200/80 dark:border-teal-800/80 truncate">
                <Lock className="w-3 h-3 shrink-0 opacity-80" />
                <span className="truncate">
                  {uiLang === 'ar' ? 'بوابة العميل الذاتية' : 'Client Self-Service Portal'}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {clientUser && clientToken && (
                <NotificationBell
                  lang={uiLang === 'ar' ? 'ar' : 'en'}
                  tenantSlug={clientUser.tenantSlug}
                  headers={{ Authorization: `Bearer ${clientToken}`, 'X-Tenant-Auth-Slug': clientUser.tenantSlug }}
                  onOpenNotification={(n) => {
                    const sp = (() => {
                      try {
                        return new URL(n.deepLink).searchParams;
                      } catch {
                        return new URLSearchParams();
                      }
                    })();
                    window.dispatchEvent(
                      new CustomEvent('eemp:portal-deeplink', {
                        detail: {
                          tab: sp.get('tab') || (n.refType === 'invoice' ? 'invoices' : n.refType === 'deliverable' ? 'deliverables' : 'rfp'),
                          thread: n.threadId || sp.get('thread') || '',
                          request: sp.get('request') || (n.refType === 'rfp' ? n.refId : ''),
                        },
                      })
                    );
                  }}
                />
              )}
              <button
                type="button"
                onClick={() => setUiLang(uiLang === 'ar' ? 'en' : 'ar')}
                aria-label={uiLang === 'ar' ? 'Switch to English' : 'التبديل للعربية'}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100/90 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
              >
                <Languages className="w-3.5 h-3.5" />
                <span>{uiLang === 'ar' ? 'EN' : 'عربي'}</span>
              </button>
              <button
                type="button"
                onClick={handleCycleNextGenTheme}
                aria-label={uiLang === 'ar' ? 'تبديل المظهر' : 'Toggle theme'}
                className="inline-flex items-center justify-center p-2 text-slate-700 dark:text-slate-100 bg-slate-100/90 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
              >
                {surfaceTheme === 'light' ? (
                  <Sun className="w-3.5 h-3.5 text-teal-700" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-teal-400" />
                )}
              </button>
              <button
                type="button"
                onClick={handleClientLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 rounded-lg transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{uiLang === 'ar' ? 'خروج' : 'Sign Out'}</span>
              </button>
            </div>
          </div>
        </header>

        <ErrorBoundary onReset={resetTransientWorkspaceState}>
          <main className="flex-1 px-4 sm:px-6 lg:px-8 pt-6 pb-16 max-w-[1200px] w-full mx-auto space-y-6">
            {bannerMessage && (
              <div
                role="status"
                className={`flex items-start justify-between gap-3 px-4 py-3 text-sm rounded-lg border no-print ${bannerMessage.type === 'error'
                  ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
                  : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                  }`}
              >
                <div className="flex items-start gap-2.5">
                  {bannerMessage.type === 'error' ? (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <span dir="auto">{bannerMessage.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBannerMessage(null)}
                  aria-label={t.common.close}
                  className="text-current opacity-60 hover:opacity-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <ClientPortalAccess
              brandSettings={effectiveBrandSettings}
              productions={accessibleProductions}
              portalState={scopedPortalState}
              locations={[]}
              activeTenant={selectedProduction}
              isTenantScopedContext={true}
              clientUser={clientUser}
              clientToken={clientToken}
              uiLang={uiLang}
              onChangeUiLang={setUiLang}
              onAuthSuccess={handleClientAuthSuccess}
              onUserUpdated={(updatedUser, nextToken) => {
                setClientUser(updatedUser);
                if (nextToken) setClientToken(nextToken);
              }}
              onLogout={handleClientLogout}
              onGoogleSignIn={handleSignIn}
              onOpenHome={() => requestWorkspaceNavigation('clientAuth')}
              onOpenSalesPortal={() => requestWorkspaceNavigation('clientAuth')}
              onOpenClientPaymentModal={() => {
                setBillingGateMessage(null);
                setBillingModalInitialTab('client_invoices');
                setBillingModalOpen(true);
              }}
              onUpdateDeliverableStatus={handleClientDeliverableDecision}
              onNotify={showBanner}
            />
          </main>
        </ErrorBoundary>

        <BillingPaymentModal
          isOpen={billingModalOpen}
          tenantSlug={selectedProduction.slug}
          tenantName={uiLang === 'ar' ? selectedProduction.nameAr : selectedProduction.nameEn}
          authHeaders={workspaceAuthHeaders}
          clientUser={clientUser}
          isSuperAdmin={false}
          uiLang={uiLang}
          initialTab="client_invoices"
          gateMessage={billingGateMessage}
          onClose={() => {
            setBillingModalOpen(false);
            setBillingGateMessage(null);
            setBillingModalInitialTab(undefined);
          }}
          onNotify={showBanner}
        />

        <BrandedFeedbackOverlay
          state={brandedFeedback}
          uiLang={uiLang}
          onDismiss={() => setBrandedFeedback(null)}
        />
      </div>
    );
  }

  if (authHydrating) {
    return (
      <div className="relative min-h-screen flex items-center justify-center bg-[#0e0d0b] text-white">
        <EempAuroraBackdrop
          surfaceTheme={surfaceTheme}
          auroraPalette={auroraPalette}
          auroraMotion={auroraMotion}
          glassEnabled={glassEnabled}
        />
        <div className="relative z-10 flex flex-col items-center gap-3 px-6 py-5 rounded-2xl border border-white/10 bg-black/40 backdrop-blur-md">
          <div className="h-7 w-7 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin" />
          <p className="text-xs font-medium tracking-wide text-slate-200">
            {uiLang === 'ar' ? 'جاري استعادة جلسة مساحة العمل…' : 'Restoring workspace session…'}
          </p>
        </div>
      </div>
    );
  }

  if (workspaceView === 'home' && !isIsolatedAgencyContext) {
    return (
      <>
        <EempAuroraBackdrop
          surfaceTheme={surfaceTheme}
          auroraPalette={auroraPalette}
          auroraMotion={auroraMotion}
          glassEnabled={glassEnabled}
        />
        {renderGmpQuotaBanner()}
        <StudioHomeLanding
          studioName={studioBrandLabel}
          brandSettings={activeBrandSettings}
          clientUser={clientUser}
          isAuthenticated={isWorkspaceAuthenticated}
          config={adminSettings.landingPageConfig || DEFAULT_LANDING_CONFIG}
          defaultCurrency={adminSettings.defaultCurrency}
          productions={allProductions}
          brandsBySlug={brandsBySlug}
          mediaPackagesBySlug={mediaPackagesBySlug}
          savedGraphics={isWorkspaceAuthenticated ? savedGraphics : []}
          locations={dealsSnapshot.locations}
          surfaceTheme={surfaceTheme}
          auroraPalette={auroraPalette}
          onCycleSurfaceTheme={handleCycleNextGenTheme}
          savedPlansCount={savedPlans.length}
          clientsCount={portalState.clients.length}
          uiLang={uiLang}
          onChangeUiLang={setUiLang}
          onEnterWorkspace={(targetView) => {
            if (targetView === 'clientAuth') {
              setPortalInitialTab('login');
              setIsTenantPortalScoped(false);
            }
            requestWorkspaceNavigation(targetView);
          }}
          onOpenTenantHome={(prod) => {
            requestWorkspaceNavigation('tenantHome', { tenantSlug: prod.slug });
          }}
          onOpenRegisterTenant={() => {
            setPortalInitialTab('register_tenant');
            setIsTenantPortalScoped(false);
            requestWorkspaceNavigation('clientAuth');
          }}
          onOpenSelfRegister={(model) => {
            setCommerceInitialModel(model);
            requestWorkspaceNavigation('commerce');
          }}
          onOpenAiConcierge={() => setConciergeDrawerOpen(true)}
          onOpenGraphicWithSeed={(seed) => {
            requestWorkspaceNavigation('graphics', { graphicSeed: seed });
          }}
          onOpenProduction={(prod, targetView) => {
            requestWorkspaceNavigation(targetView, { tenantSlug: prod.slug });
          }}
          onSubmitSalesInquiry={handleSubmitSalesInquiry}
        />
        {isSuperAdmin && (
          <AddProductionModal
            isOpen={addModalOpen}
            isSaving={isSaving}
            onClose={() => setAddModalOpen(false)}
            onAdd={handleAddProduction}
          />
        )}
        <UserProfileDrawer
          open={profileDrawerOpen}
          onClose={() => setProfileDrawerOpen(false)}
          initialTab={profileDrawerInitialTab}
          uiLang={uiLang}
          isSuperAdmin={isSuperAdmin}
          isSessionActive={isSessionActive}
          authLoading={authLoading}
          selectedProduction={selectedProduction}
          activeAdminProfile={activeAdminProfile}
          clientUser={clientUser}
          platformUserLabel={user?.displayName || user?.email || null}
          platformUserEmail={user?.email || null}
          authHeaders={workspaceAuthHeaders}
          surfaceTheme={surfaceTheme}
          accentTheme={accentTheme}
          accentOptions={ACCENT_THEMES}
          onChangeUiLang={setUiLang}
          onChangeSurfaceTheme={setSurfaceTheme}
          onChangeAccentTheme={setAccentTheme}
          onNavigateView={(nextView) => requestWorkspaceNavigation(nextView)}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onBrandUpdated={(saved) => {
            setLiveAgencyBrand(saved);
            refreshRegisteredTenants();
          }}
          onNotify={showBanner}
        />

        {renderGlobalConciergeOverlay()}
        <BrandedFeedbackOverlay
          state={brandedFeedback}
          uiLang={uiLang}
          onDismiss={() => setBrandedFeedback(null)}
        />
      </>
    );
  }

  if (workspaceView === 'tenantHome' || (workspaceView === 'home' && isIsolatedAgencyContext)) {
    const resolvedTenantForHome: ProductionProfile = (() => {
      if (isIsolatedAgencyContext && isolatedAgencySlug) {
        const matched = allProductions.find(
          (p) => p.slug.toLowerCase() === isolatedAgencySlug
        );
        if (matched) return matched;
        // Never fall back to EEMP while allProductions is still hydrating on a tenant host
        return {
          ...selectedProduction,
          id: `tenant-${isolatedAgencySlug}`,
          slug: isolatedAgencySlug,
          subdomain: isolatedAgencySlug,
          isPlatformTenant: false,
          nameEn: liveAgencyBrand?.nameEn || effectiveBrandSettings.brandNameEn || isolatedAgencySlug,
          nameAr: liveAgencyBrand?.nameAr || effectiveBrandSettings.brandNameAr || isolatedAgencySlug,
          url: `https://${isolatedAgencySlug}.marketing-ye.online/`,
        };
      }
      return selectedProduction;
    })();

    return (
      <>
        {renderGmpQuotaBanner()}
        <TenantHomeLanding
          tenant={resolvedTenantForHome}
          allTenants={isIsolatedAgencyContext ? [resolvedTenantForHome] : allProductions}
          tenantBrand={brandsBySlug[resolvedTenantForHome.slug]}
          brandSettings={effectiveBrandSettings}
          savedGraphics={
            isWorkspaceAuthenticated
              ? savedGraphics.filter((g) => g.tenantSlug === resolvedTenantForHome.slug)
              : []
          }
          locations={dealsSnapshot.locations.filter((l) =>
            resolvedTenantForHome.slug === 'eemp'
              ? l.tenantSlug === 'eemp' || l.tenantSlug === '_platform'
              : l.tenantSlug === resolvedTenantForHome.slug
          )}
          defaultCurrency={adminSettings.defaultCurrency}
          surfaceTheme={surfaceTheme}
          isAuthenticated={isWorkspaceAuthenticated}
          isSuperAdmin={isSuperAdmin}
          uiLang={uiLang}
          onChangeUiLang={setUiLang}
          onToggleSurfaceTheme={handleCycleNextGenTheme}
          onSwitchTenant={(prod) => {
            requestWorkspaceNavigation('tenantHome', { tenantSlug: prod.slug });
          }}
          onBackToEempHome={() => requestWorkspaceNavigation('home')}
          onOpenClientPortal={() => {
            setPortalInitialTab('login');
            setIsTenantPortalScoped(true);
            requestWorkspaceNavigation('clientAuth', { tenantSlug: resolvedTenantForHome.slug });
          }}
          onOpenTenantWorkspace={() =>
            requestWorkspaceNavigation('e2ePlatform', { tenantSlug: resolvedTenantForHome.slug })
          }
        />
        <UserProfileDrawer
          open={profileDrawerOpen}
          onClose={() => setProfileDrawerOpen(false)}
          initialTab={profileDrawerInitialTab}
          uiLang={uiLang}
          isSuperAdmin={isSuperAdmin}
          isSessionActive={isSessionActive}
          authLoading={authLoading}
          selectedProduction={selectedProduction}
          activeAdminProfile={activeAdminProfile}
          clientUser={clientUser}
          platformUserLabel={user?.displayName || user?.email || null}
          platformUserEmail={user?.email || null}
          authHeaders={workspaceAuthHeaders}
          surfaceTheme={surfaceTheme}
          accentTheme={accentTheme}
          accentOptions={ACCENT_THEMES}
          onChangeUiLang={setUiLang}
          onChangeSurfaceTheme={setSurfaceTheme}
          onChangeAccentTheme={setAccentTheme}
          onNavigateView={(nextView) => requestWorkspaceNavigation(nextView)}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onBrandUpdated={(saved) => {
            setLiveAgencyBrand(saved);
            refreshRegisteredTenants();
          }}
          onNotify={showBanner}
        />

        {renderGlobalConciergeOverlay()}
        <BrandedFeedbackOverlay
          state={brandedFeedback}
          uiLang={uiLang}
          onDismiss={() => setBrandedFeedback(null)}
        />
      </>
    );
  }

  // STRICT AUTH GATE: Never mount WorkspaceLauncherNav or any internal control panel before valid login
  if (!isWorkspaceAuthenticated || (workspaceView === 'clientAuth' && !clientUser)) {
    const currentPathname = typeof window !== 'undefined' ? window.location.pathname : '/';
    const isAdminRoutePath = currentPathname === '/admin' || currentPathname.startsWith('/admin/');
    const hostLower = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
    const isPlatformAdminHost =
      hostLower === 'marketing-ye.online' ||
      hostLower === 'www.marketing-ye.online' ||
      hostLower === 'eemp.marketing-ye.online' ||
      hostLower === 'localhost' ||
      hostLower === '127.0.0.1';

    if (isAdminRoutePath && isPlatformAdminHost && !isSuperAdmin) {
      return (
        <>
          <EempAuroraBackdrop
            surfaceTheme={surfaceTheme}
            auroraPalette={auroraPalette}
            auroraMotion={auroraMotion}
            glassEnabled={glassEnabled}
          />
          <PlatformLoginModal inline />
        </>
      );
    }

    const requestedTenantProfile = pendingAuthTarget?.tenantSlug
      ? allProductions.find((p) => p.slug === pendingAuthTarget.tenantSlug)
      : null;
    const authGateNotice = isUnauthorizedPlatformUser
      ? {
        unauthorizedEmail: user?.email || '',
      }
      : pendingAuthTarget
        ? {
          requestedView: pendingAuthTarget.view,
          requestedTenantName: requestedTenantProfile
            ? uiLang === 'ar'
              ? requestedTenantProfile.nameAr
              : requestedTenantProfile.nameEn
            : undefined,
        }
        : null;

    return (
      <>
        <EempAuroraBackdrop
          surfaceTheme={surfaceTheme}
          auroraPalette={auroraPalette}
          auroraMotion={auroraMotion}
          glassEnabled={glassEnabled}
        />
        {renderGmpQuotaBanner()}
        <ClientPortalAccess
          brandSettings={effectiveBrandSettings}
          productions={allProductions}
          portalState={
            isTenantPortalScoped || isIsolatedAgencyContext
              ? scopedPortalState
              : portalState
          }
          locations={dealsSnapshot.locations.filter((l) =>
            isTenantPortalScoped ? l.tenantSlug === selectedProduction.slug : true
          )}
          activeTenant={selectedProduction}
          isTenantScopedContext={isTenantPortalScoped}
          initialAuthTab={portalInitialTab}
          clientUser={clientUser}
          clientToken={clientToken}
          uiLang={uiLang}
          authGateNotice={authGateNotice}
          googleAuthError={googleAuthError}
          authLoading={authLoading}
          onClearGoogleAuthError={() => setGoogleAuthError(null)}
          onSignOutGoogle={handleSignOut}
          onChangeUiLang={setUiLang}
          onAuthSuccess={handleClientAuthSuccess}
          onTenantRegistered={handleTenantRegistered}
          onUserUpdated={(updatedUser, nextToken) => {
            setClientUser(updatedUser);
            if (nextToken) setClientToken(nextToken);
          }}
          onLogout={handleClientLogout}
          onGoogleSignIn={handleSignIn}
          onOpenHome={() =>
            isTenantPortalScoped
              ? requestWorkspaceNavigation('tenantHome', { tenantSlug: selectedProduction.slug })
              : requestWorkspaceNavigation('home')
          }
          onOpenSalesPortal={() => requestWorkspaceNavigation('portal')}
          onOpenProposalsHub={() => requestWorkspaceNavigation('proposalsHub')}
          onNotify={showBanner}
        />
      </>
    );
  }

  return (
    <div
      data-eemp-shell="true"
      className="relative min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col"
    >
      <EempAuroraBackdrop
        surfaceTheme={surfaceTheme}
        auroraPalette={auroraPalette}
        auroraMotion={auroraMotion}
        glassEnabled={glassEnabled}
      />
      {renderGmpQuotaBanner()}

      {/* Clean Modern Beam-Free 3-Zone Top Bar + Click-to-Open Studio Apps Mega-Menu */}
      <WorkspaceLauncherNav
        workspaceView={workspaceView}
        uiLang={uiLang}
        t={t}
        brandSettings={effectiveBrandSettings}
        productions={accessibleProductions}
        selectedProduction={selectedProduction}
        brandsBySlug={brandsBySlug}
        surfaceTheme={surfaceTheme}
        accentTheme={accentTheme}
        accentOptions={ACCENT_THEMES}
        glassEnabled={glassEnabled}
        glassOpacity={glassOpacity}
        auroraPalette={auroraPalette}
        auroraMotion={auroraMotion}
        eempLightLineMode={eempLightLineMode}
        activeTenantLightLineSetting={activeTenantLightLineSetting}
        effectiveLightLineMode={effectiveLightLineMode}
        isSessionActive={isSessionActive}
        canSwitchTenants={canSwitchTenants}
        isSuperAdmin={isSuperAdmin}
        authLoading={authLoading}
        isGenerating={isGenerating}
        activeAdminProfile={activeAdminProfile}
        clientUser={clientUser}
        platformUserLabel={user?.displayName || user?.email || null}
        onSelectView={(nextView) => requestWorkspaceNavigation(nextView)}
        onSelectProduction={handleSelectProduction}
        onAddProduction={() => {
          if (isSuperAdmin) setAddModalOpen(true);
        }}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onChangeUiLang={setUiLang}
        onChangeSurfaceTheme={setSurfaceTheme}
        onChangeAccentTheme={setAccentTheme}
        onChangeGlassEnabled={setGlassEnabled}
        onChangeGlassOpacity={setGlassOpacity}
        onChangeAuroraPalette={setAuroraPalette}
        onChangeAuroraMotion={setAuroraMotion}
        onCycleNextGenTheme={handleCycleNextGenTheme}
        onChangeEempLightLineMode={setEempLightLineMode}
        onChangeTenantLightLineMode={handleChangeTenantLightLineMode}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onOpenProfileDrawer={() => {
          setProfileDrawerInitialTab('identity');
          setProfileDrawerOpen(true);
        }}
        onOpenBrandControlPanel={() => {
          setProfileDrawerInitialTab('brand');
          setProfileDrawerOpen(true);
        }}
        onOpenAiAssistant={() => setConciergeDrawerOpen(true)}
        notificationSlot={
          isWorkspaceAuthenticated && Object.keys(workspaceAuthHeaders).length > 0 ? (
            <NotificationBell
              lang={uiLang === 'ar' ? 'ar' : 'en'}
              tenantSlug={selectedProduction.slug}
              headers={workspaceAuthHeaders}
              onOpenNotification={(n) => {
                setCommsFocus({ threadId: n.threadId, customerId: n.customerId, nonce: Date.now() });
                requestWorkspaceNavigation('proposalsHub');
              }}
            />
          ) : null
        }
        onPrimaryAction={
          workspaceView === 'studio'
            ? handleGeneratePlan
            : workspaceView === 'graphics' && isSuperAdmin
              ? () => setAddModalOpen(true)
              : () => requestWorkspaceNavigation('templatesHub')
        }
      />

      {/* Full-Width Modern Workspace Viewport (Zero Side or Top Stacked Beams, Safe-Area Bottom Clearance for Floating AI) */}
      <ErrorBoundary onReset={resetTransientWorkspaceState}>
        <main className="flex-1 px-4 sm:px-6 lg:px-8 pt-6 pb-28 sm:pb-32 max-w-[1400px] w-full mx-auto space-y-6">
          {/* Self-Guiding 4-Step Workflow Progress Bar */}
          {!guidedBarDismissed && (
            <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs no-print">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {uiLang === 'ar'
                    ? `مسار العمل · ${selectedProduction.slug}:`
                    : `Guided Workflow · ${selectedProduction.slug}:`}
                </span>
                {(
                  [
                    {
                      step: '1',
                      view: 'brand' as WorkspaceViewId,
                      en: 'Brand Kit & Setup',
                      ar: '1. الهوية البصرية',
                      done: Boolean(brandsBySlug[selectedProduction.slug]),
                    },
                    {
                      step: '2',
                      view: 'studio' as WorkspaceViewId,
                      en: 'Marketing Plan',
                      ar: '2. الخطة التسويقية',
                      done: savedPlans.some((p) => p.productionSlug === selectedProduction.slug) || Boolean(activePlan),
                    },
                    {
                      step: '3',
                      view: 'graphics' as WorkspaceViewId,
                      en: 'Creatives, Media & Ads',
                      ar: '3. الجرافيك والميديا والإعلانات',
                      done: savedGraphics.some((g) => g.tenantSlug === selectedProduction.slug),
                    },
                    {
                      step: '4',
                      view: 'portal' as WorkspaceViewId,
                      en: 'Client Portal & Home',
                      ar: '4. بوابة العملاء والصفحة الرئيسية',
                      done: portalState.clients.some((c) => c.tenantSlug === selectedProduction.slug),
                    },
                  ] as const
                ).map((item) => {
                  const isActive = workspaceView === item.view;
                  return (
                    <button
                      key={item.step}
                      type="button"
                      onClick={() => requestWorkspaceNavigation(item.view, { tenantSlug: selectedProduction.slug })}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors ${isActive
                        ? 'bg-teal-700 text-white border-teal-700 font-semibold'
                        : item.done
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-600'
                        }`}
                    >
                      <span className="font-mono-tabular font-bold">{item.done ? '✓' : item.step}</span>
                      <span>{uiLang === 'ar' ? item.ar : item.en}</span>
                    </button>
                  );
                })}
                {!isDirectCustomerSession && (
                  <button
                    type="button"
                    onClick={() => setOnboardingWizardOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800 hover:border-teal-500 font-semibold"
                  >
                    <span>{uiLang === 'ar' ? 'معالج التهيئة (6 خطوات)' : '6-Step Setup Wizard'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setBillingGateMessage(null);
                    setBillingModalInitialTab(isDirectCustomerSession ? 'client_invoices' : 'credits');
                    setBillingModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:border-indigo-500 font-semibold"
                >
                  <span>
                    {isDirectCustomerSession
                      ? uiLang === 'ar'
                        ? 'دفع الفواتير والإيصالات'
                        : 'Invoice Payments'
                      : uiLang === 'ar'
                        ? 'الرصيد والفوترة و PAYG'
                        : 'AI Credits, Billing & PAYG'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => requestWorkspaceNavigation('tenantHome', { tenantSlug: selectedProduction.slug })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:border-amber-500 font-medium"
                >
                  <span>{uiLang === 'ar' ? 'فتح صفحة الوكالة' : 'Open Agency Home'}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setGuidedBarDismissed(true)}
                aria-label="Dismiss workflow guide"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Client context switcher: operator tools serve the tenant's clients (or the agency itself, explicitly) */}
          {clientsEnabled &&
            ['studio', 'brand', 'graphics', 'media', 'campaigns', 'funnel', 'templatesHub'].includes(workspaceView) && (
              <ClientSwitcherBar
                lang={uiLang === 'ar' ? 'ar' : 'en'}
                tenantSlug={selectedProduction.slug}
                headers={workspaceAuthHeaders}
                clients={workspaceClients}
                loaded={workspaceClientsLoaded}
                activeClientId={activeClientId}
                adHocClient={adHocClient}
                defaultMarkets={selectedProduction.targetMarkets}
                defaultBudget={selectedProduction.defaultBudgetUsd}
                onSelect={setActiveClientId}
                onClientsChanged={reloadWorkspaceClients}
                onRunAdHoc={(c) => {
                  setAdHocClient(c);
                  setActiveClientId(ADHOC_ID);
                }}
                onSavedClient={(c) => setActiveClientId(c.customerId)}
                onBillingRequired={openBillingGateModal}
                onNotify={(t, m) => showBanner(t, m)}
              />
            )}

          {/* Status Notification Banner */}
          {bannerMessage && (
            <div
              role="status"
              className={`flex items-start justify-between gap-3 px-4 py-3 text-sm rounded-lg border no-print ${bannerMessage.type === 'error'
                ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
                : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                }`}
            >
              <div className="flex items-start gap-2.5">
                {bannerMessage.type === 'error' ? (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                )}
                <span>{bannerMessage.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setBannerMessage(null)}
                aria-label={t.common.close}
                className="text-current opacity-60 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Prepaid AI-API Payment & Credit Gate for Registered <slug> Agency Workspaces */}
          {!isSuperAdmin &&
            !isDirectCustomerSession &&
            selectedProduction.slug &&
            selectedProduction.slug !== 'eemp' &&
            ['studio', 'graphics', 'media', 'campaigns', 'e2ePlatform', 'commerce', 'brand'].includes(
              workspaceView
            ) && (
              <WorkspaceAiBillingGate
                workspaceSlug={selectedProduction.slug}
                workspaceLabel={uiLang === 'ar' ? selectedProduction.nameAr : selectedProduction.nameEn}
                uiLang={uiLang}
                authHeaders={workspaceAuthHeaders}
                compactWhenUnlocked={workspaceView !== 'commerce'}
                onOpenBillingModal={() => {
                  setBillingGateMessage(null);
                  setBillingModalInitialTab('credits');
                  setBillingModalOpen(true);
                }}
              />
            )}

          {workspaceView === 'overview' ? (
            <PortfolioCommandCenter
              productions={accessibleProductions}
              savedPlans={savedPlans}
              auditBySlug={auditBySlug}
              mediaPackagesBySlug={mediaPackagesBySlug}
              synergyReport={synergyReport}
              viewMode={viewMode}
              isBatchAuditing={isBatchAuditing}
              authHeaders={workspaceAuthHeaders}
              onBatchInspectAll={handleBatchInspectAll}
              onInspectSingle={async (prod) => {
                await handleInspectProduction(prod, false);
              }}
              onOpenProductionPlan={handleSelectProduction}
              onOpenProductionMedia={handleOpenProductionMedia}
              onOpenProductionManual={handleOpenProductionManual}
              onUpdateSynergyReport={handleUpdateSynergyReport}
              onNotify={showBanner}
            />
          ) : workspaceView === 'graphics' ? (
            <GraphicGeneratorStudio
              production={workProduction}
              allProductions={clientsEnabled && activeClient ? [workProduction] : accessibleProductions}
              brandIdentity={(clientKey ? clientArtifacts[clientKey]?.brand : brandsBySlug[selectedProduction.slug]) || null}
              eempBrand={effectiveBrandSettings}
              authHeaders={workspaceAuthHeaders}
              onBillingRequired={openBillingGateModal}
              savedGraphics={savedGraphics.filter(
                (g) => g.tenantSlug === selectedProduction.slug && (g.clientId || '') === (workProduction.clientId || (clientKey ? clientKey : ''))
              )}
              initialSeed={pendingGraphicSeed}
              uiLang={uiLang}
              hideProductionStrip={clientsEnabled}
              onSelectProduction={handleSelectProduction}
              onSaveGraphic={(asset) => {
                const tagged = clientKey ? { ...asset, clientId: workProduction.clientId || clientKey } : asset;
                handleSaveGraphicAsset(tagged);
                if (workProduction.clientId) {
                  void saveClientDeliverable({
                    headers: workspaceAuthHeaders,
                    tenantSlug: workProduction.slug,
                    clientId: workProduction.clientId,
                    kind: 'media',
                    title: `Graphic · ${asset.title}`,
                    payload: tagged,
                    slot: `graphic_${asset.id}`,
                  });
                }
              }}
              onDeleteGraphic={handleDeleteGraphicAsset}
              onConsumeSeed={() => setPendingGraphicSeed(null)}
              onAuditEvent={recordAuditEvent}
              onNotify={showBanner}
            />
          ) : workspaceView === 'brand' ? (
            <BrandIdentityStudio
              production={workProduction}
              allProductions={clientsEnabled && activeClient ? [workProduction] : accessibleProductions}
              brandIdentity={(clientKey ? clientArtifacts[clientKey]?.brand : brandsBySlug[selectedProduction.slug]) || null}
              brandsBySlug={brandsBySlug}
              authHeaders={workspaceAuthHeaders}
              onBillingRequired={openBillingGateModal}
              viewMode={viewMode}
              uiLang={uiLang}
              hideProductionStrip={clientsEnabled}
              clientDirection={[workProduction.tone, workProduction.notes, workProduction.themeColor ? `Brand colour hint: ${workProduction.themeColor}` : ''].filter(Boolean).join(' · ')}
              onSelectProduction={handleSelectProduction}
              onUpdateBrand={(b) =>
                clientKey
                  ? updateClientArtifact(clientKey, 'brand', b, 'brand_kit', `Brand kit · ${workProduction.nameEn}`)
                  : handleUpdateBrand(b)
              }
              onApplyAccentTheme={setAccentTheme}
              onAuditEvent={recordAuditEvent}
              onNotify={showBanner}
            />
          ) : workspaceView === 'portal' ? (
            <SalesClientPortal
              productions={accessibleProductions}
              selectedProduction={selectedProduction}
              scopedWorkspaceSlug={!isSuperAdmin ? selectedProduction.slug : undefined}
              tenantSlug={selectedProduction.slug}
              authHeaders={workspaceAuthHeaders}
              portalState={scopedPortalState}
              brandsBySlug={brandsBySlug}
              savedPlans={savedPlans}
              uiLang={uiLang}
              onUpdatePortalState={handleUpdatePortalState}
              onAuditEvent={recordAuditEvent}
              onNotify={showBanner}
              onOpenProposalsHub={() => requestWorkspaceNavigation('proposalsHub')}
              onOpenLocationsMap={() => requestWorkspaceNavigation('locationsMap')}
            />
          ) : workspaceView === 'clientAuth' ? (
            <ClientPortalAccess
              brandSettings={effectiveBrandSettings}
              productions={accessibleProductions}
              portalState={scopedPortalState}
              locations={dealsSnapshot.locations}
              activeTenant={selectedProduction}
              isTenantScopedContext={isIsolatedAgencyContext}
              clientUser={clientUser}
              clientToken={clientToken}
              uiLang={uiLang}
              onChangeUiLang={setUiLang}
              onAuthSuccess={handleClientAuthSuccess}
              onUserUpdated={(updatedUser, nextToken) => {
                setClientUser(updatedUser);
                if (nextToken) setClientToken(nextToken);
              }}
              onLogout={handleClientLogout}
              onGoogleSignIn={handleSignIn}
              onOpenHome={() =>
                requestWorkspaceNavigation(isIsolatedAgencyContext ? 'tenantHome' : 'home', {
                  tenantSlug: selectedProduction.slug,
                })
              }
              onOpenSalesPortal={() => requestWorkspaceNavigation('portal')}
              onOpenProposalsHub={() => requestWorkspaceNavigation('proposalsHub')}
              onNotify={showBanner}
            />
          ) : workspaceView === 'proposalsHub' ? (
            <ProposalsDealsHub
              snapshot={dealsSnapshot}
              productions={accessibleProductions}
              brandSettings={effectiveBrandSettings}
              activeTenantSlug={selectedProduction.slug}
              authHeaders={workspaceAuthHeaders}
              focusThread={commsFocus}
              uiLang={uiLang}
              onRefresh={refreshDealsSnapshot}
              onFeedback={setBrandedFeedback}
              onNotify={(type, msg) => showBanner(type === 'error' ? 'error' : 'success', msg)}
            />
          ) : workspaceView === 'locationsMap' ? (
            <GoogleMapsContactsSection
              locations={dealsSnapshot.locations}
              productions={accessibleProductions}
              uiLang={uiLang}
              mode="portal"
              defaultTenantSlug={selectedProduction.slug}
              onRefresh={refreshDealsSnapshot}
              onNotify={(type, msg) => showBanner(type === 'error' ? 'error' : 'success', msg)}
            />
          ) : workspaceView === 'analyticsHub' ? (
            <VisitorAnalyticsHub
              analytics={opsSnapshot.analytics}
              productions={accessibleProductions}
              activeTenantSlug={selectedProduction.slug}
              isolatedAgencySlug={isolatedAgencySlug}
              isSuperAdmin={isSuperAdmin}
              authHeaders={workspaceAuthHeaders}
              uiLang={uiLang}
              onRefresh={refreshOpsSnapshot}
              onFeedback={setBrandedFeedback}
              onNotify={showBanner}
            />
          ) : workspaceView === 'historyHub' ? (
            <HistoryRecordsHub
              records={opsSnapshot.history}
              productions={accessibleProductions}
              activeTenantSlug={selectedProduction.slug}
              isolatedAgencySlug={isolatedAgencySlug}
              isSuperAdmin={isSuperAdmin}
              uiLang={uiLang}
              onRefresh={() => refreshOpsSnapshot(selectedProduction.slug, 30)}
              onNotify={showBanner}
            />
          ) : workspaceView === 'backupsHub' ? (
            <BackupRetentionHub
              backups={opsSnapshot.backups}
              policies={opsSnapshot.backupPolicies}
              cleanerMeta={opsSnapshot.cleanerMeta}
              productions={accessibleProductions}
              activeTenantSlug={selectedProduction.slug}
              uiLang={uiLang}
              onRefresh={() => refreshOpsSnapshot(selectedProduction.slug, 30)}
              onFeedback={setBrandedFeedback}
              onNotify={showBanner}
            />
          ) : workspaceView === 'templatesHub' ? (
            <AiTemplatesHub
              templates={opsSnapshot.templates}
              productions={clientsEnabled && activeClient ? [workProduction] : accessibleProductions}
              selectedProduction={workProduction}
              uiLang={uiLang}
              hideProductionStrip={clientsEnabled}
              onSaveClientTemplate={(title, payload, slot) => {
                if (workProduction.clientId) {
                  void saveClientDeliverable({
                    headers: workspaceAuthHeaders,
                    tenantSlug: workProduction.slug,
                    clientId: workProduction.clientId,
                    kind: 'other',
                    title,
                    payload,
                    slot,
                  });
                }
              }}
              onLaunchTemplate={handleLaunchAiTemplate}
              onRefresh={() => refreshOpsSnapshot(selectedProduction.slug, 30)}
              onFeedback={setBrandedFeedback}
              onNotify={showBanner}
            />
          ) : workspaceView === 'e2ePlatform' ? (
            <EndToEndMarketingSuite
              uiLang={uiLang}
              selectedProduction={workProduction}
              authHeaders={workspaceAuthHeaders}
              onBillingRequired={openBillingGateModal}
              onNavigateView={(nextView) => requestWorkspaceNavigation(nextView)}
              onNotifyFeedback={setBrandedFeedback}
            />
          ) : workspaceView === 'directAgency' ? (
            <DirectMarketingAgencyHub
              uiLang={uiLang}
              activeTenantSlug={selectedProduction.slug}
              authHeaders={workspaceAuthHeaders}
              onOpenIdControlPanel={() => requestWorkspaceNavigation('idControlHub')}
              onNotifyFeedback={setBrandedFeedback}
            />
          ) : workspaceView === 'idControlHub' ? (
            <UniversalIdControlPanel
              uiLang={uiLang}
              activeTenantSlug={selectedProduction.slug}
              authHeaders={workspaceAuthHeaders}
              onOpenDirectAgency={() => requestWorkspaceNavigation('directAgency')}
              onNotifyFeedback={setBrandedFeedback}
            />
          ) : workspaceView === 'admin' ? (
            isSuperAdmin ? (
              <>
                <AdminControlPanel
                  productions={allProductions}
                  adminSettings={adminSettings}
                  portalState={portalState}
                  adminToken={adminToken}
                  authHeaders={workspaceAuthHeaders}
                  stats={{
                    savedPlans: savedPlans.length,
                    brands: Object.keys(brandsBySlug).length,
                    mediaKits: Object.keys(mediaPackagesBySlug).length,
                    adsKits: Object.keys(adsKitsBySlug).length,
                    funnels: Object.keys(funnelKitsBySlug).length,
                    leads: crmLeads.length,
                    learningHubs: Object.keys(learningHubsBySlug).length,
                    manuals: Object.keys(manualsBySlug).length,
                  }}
                  currentUserEmail={isSuperAdmin && user?.email ? user.email : ''}
                  isAuthenticatedAdmin={isSuperAdmin}
                  authUserEmail={user && !user.isAnonymous ? user.email || '' : ''}
                  isAnonymousSession={false}
                  authLoading={authLoading}
                  uiLang={uiLang}
                  surfaceTheme={surfaceTheme}
                  accentTheme={accentTheme}
                  accentOptions={ACCENT_THEMES}
                  eempLightLineMode={eempLightLineMode}
                  tenantLightLineOverrides={tenantLightLineOverrides}
                  onUpdateAdminSettings={handleUpdateAdminSettings}
                  onSetAdminToken={setAdminToken}
                  onSignInWithGoogle={handleSignIn}
                  onSignOut={handleSignOut}
                  onChangeUiLang={setUiLang}
                  onChangeSurfaceTheme={setSurfaceTheme}
                  onChangeAccentTheme={setAccentTheme}
                  onChangeEempLightLineMode={setEempLightLineMode}
                  onChangeTenantLightLineMode={handleChangeTenantLightLineMode}
                  onOpenAddProduction={() => setAddModalOpen(true)}
                  onOpenLandingPage={() => requestWorkspaceNavigation('home')}
                  onOpenDirectProviderTool={(toolView) =>
                    requestWorkspaceNavigation(toolView as WorkspaceViewId, { tenantSlug: 'eemp' })
                  }
                  onRefreshTenants={refreshRegisteredTenants}
                  onExportFullBackup={handleExportFullBackup}
                  onImportFullBackup={handleImportFullBackup}
                  onAuditEvent={recordAuditEvent}
                  onNotify={showBanner}
                />
                <div className="mt-6">
                  <PlatformEscalationPanel
                    lang={uiLang === 'ar' ? 'ar' : 'en'}
                    viewer="platform"
                    headers={workspaceAuthHeaders}
                    onNotify={(t, m) => showBanner(t === 'error' ? 'error' : 'success', m)}
                  />
                </div>
              </>
            ) : (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
                <div className="mx-auto w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 flex items-center justify-center">
                  <Shield className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {uiLang === 'ar'
                    ? 'لوحة الإدارة العامة مخصصة لمدير النظام فقط'
                    : 'Super-Admin Access Required'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                  {uiLang === 'ar'
                    ? 'يتطلب الدخول إلى لوحة التحكم الإدارية حساب مدير النظام العام.'
                    : 'The global Admin Control Panel is restricted to Platform Super-Admin.'}
                </p>
                <button
                  type="button"
                  onClick={() => requestWorkspaceNavigation('overview')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  {uiLang === 'ar' ? 'العودة لمساحة عملي' : 'Return to My Workspace'}
                </button>
              </section>
            )
          ) : workspaceView === 'library' ? (
            <SavedPlansView
              plans={savedPlans}
              productions={accessibleProductions}
              viewMode={viewMode}
              isSignedIn={isSessionActive}
              storageLabel={user ? 'PostgreSQL cloud sync' : 'Local workspace'}
              isLoading={loadingCloudData}
              onSignIn={handleSignIn}
              onOpenPlan={handleOpenSavedPlan}
              onDeletePlan={handleDeletePlan}
              onStartNewPlan={() => requestWorkspaceNavigation('studio')}
            />
          ) : workspaceView === 'campaigns' ? (
            <MultiCampaignAdsStudio
              production={workProduction}
              allProductions={clientsEnabled && activeClient ? [workProduction] : accessibleProductions}
              multiCampaignPlan={clientKey ? clientArtifacts[clientKey]?.campaign || null : multiCampaignPlan}
              adsKit={(clientKey ? clientArtifacts[clientKey]?.ads : adsKitsBySlug[selectedProduction.slug]) || null}
              viewMode={viewMode}
              hideProductionStrip={clientsEnabled}
              brandIdentity={(clientKey ? clientArtifacts[clientKey]?.brand : brandsBySlug[selectedProduction.slug]) || null}
              authHeaders={workspaceAuthHeaders}
              onBillingRequired={openBillingGateModal}
              uiLang={uiLang}
              onChangeViewMode={handleChangeViewMode}
              onUpdateMultiCampaign={(plan) =>
                clientKey
                  ? updateClientArtifact(clientKey, 'campaign', plan, 'campaign', `Campaigns · ${workProduction.nameEn}`)
                  : handleUpdateMultiCampaign(plan)
              }
              onUpdateAdsKit={(kit) =>
                clientKey
                  ? updateClientArtifact(clientKey, 'ads', kit, 'campaign', `Paid ads kit · ${workProduction.nameEn}`)
                  : handleUpdateAdsKit(kit)
              }
              onNotify={showBanner}
            />
          ) : workspaceView === 'media' ? (
            <MediaPackageStudio
              production={workProduction}
              brandIdentity={(clientKey ? clientArtifacts[clientKey]?.brand : brandsBySlug[selectedProduction.slug]) || null}
              authHeaders={workspaceAuthHeaders}
              onBillingRequired={openBillingGateModal}
              uiLang={uiLang}
              viewMode={viewMode}
              campaignGoal={campaignGoal}
              positioningHint={activePlan?.planContent?.positioningStatement?.en || workProduction.tone}
              mediaPackage={(clientKey ? clientArtifacts[clientKey]?.media : mediaPackagesBySlug[selectedProduction.slug]) || null}
              onChangeViewMode={handleChangeViewMode}
              onUpdatePackage={(pkg) =>
                clientKey
                  ? updateClientArtifact(clientKey, 'media', pkg, 'media', `Media package · ${workProduction.nameEn}`)
                  : handleUpdateMediaPackage(pkg)
              }
              onNotify={showBanner}
            />
          ) : workspaceView === 'funnel' ? (
            <EndToEndGrowthHub
              production={workProduction}
              allProductions={clientsEnabled && activeClient ? [workProduction] : accessibleProductions}
              funnelKit={(clientKey ? clientArtifacts[clientKey]?.funnel : funnelKitsBySlug[selectedProduction.slug]) || null}
              leads={crmLeads}
              viewMode={viewMode}
              hideProductionStrip={clientsEnabled}
              brandIdentity={(clientKey ? clientArtifacts[clientKey]?.brand : brandsBySlug[selectedProduction.slug]) || null}
              authHeaders={workspaceAuthHeaders}
              onBillingRequired={openBillingGateModal}
              uiLang={uiLang}
              onUpdateFunnelKit={(kit) =>
                clientKey
                  ? updateClientArtifact(clientKey, 'funnel', kit, 'campaign', `Funnel kit · ${workProduction.nameEn}`)
                  : handleUpdateFunnelKit(kit)
              }
              onSaveLeads={handleSaveLeads}
              onNotify={showBanner}
            />
          ) : workspaceView === 'siteCms' ? (
            <PublicSiteMediaCms
              tenantSlug={selectedProduction.slug}
              brandSettings={effectiveBrandSettings}
              authHeaders={workspaceAuthHeaders}
              uiLang={uiLang}
              showPackagesTab={true}
              onNotify={showBanner}
            />
          ) : workspaceView === 'learning' ? (
            <PublicLearningHub
              production={selectedProduction}
              learningHub={learningHubsBySlug[selectedProduction.slug] || null}
              viewMode={viewMode}
              onChangeViewMode={handleChangeViewMode}
              onUpdateLearningHub={handleUpdateLearningHub}
              onNotify={showBanner}
            />
          ) : workspaceView === 'manual' ? (
            <UserManualStudio
              production={selectedProduction}
              manual={manualsBySlug[selectedProduction.slug] || null}
              viewMode={viewMode}
              onChangeViewMode={handleChangeViewMode}
              onUpdateManual={handleUpdateManual}
              onNotify={showBanner}
            />
          ) : workspaceView === 'concierge' ? (
            <AiConciergeHub
              mode="page"
              uiLang={uiLang}
              currentView={workspaceView}
              authHeaders={workspaceAuthHeaders}
              tenantName={
                uiLang === 'ar' ? selectedProduction.nameAr : selectedProduction.nameEn
              }
              tenantSlug={selectedProduction.slug}
              rootDomain={commerceSnapshot.rootDomain}
              isVisitor={!isWorkspaceAuthenticated}
              totalTenants={accessibleProductions.length}
              activeSubscriptions={
                commerceSnapshot.subscriptions.filter((s) => s.status === 'active').length
              }
              activeOneTimeProjects={
                commerceSnapshot.oneTimeProjects.filter((p) => p.status !== 'closed').length
              }
              onNavigateView={handleConciergeNavigate}
            />
          ) : workspaceView === 'domains' ? (
            <DomainHierarchyStudio
              uiLang={uiLang}
              snapshot={commerceSnapshot}
              productions={accessibleProductions}
              selectedTenantSlug={selectedProduction.slug}
              authHeaders={workspaceAuthHeaders}
              onSnapshotUpdated={setCommerceSnapshot}
              onNavigateView={handleConciergeNavigate}
            />
          ) : workspaceView === 'commerce' ? (
            <CommerceRegistrationHub
              uiLang={uiLang}
              snapshot={commerceSnapshot}
              salesTiers={
                adminSettings.landingPageConfig?.salesTiers || DEFAULT_LANDING_CONFIG.salesTiers
              }
              initialModel={commerceInitialModel}
              onSnapshotUpdated={setCommerceSnapshot}
              onProvisionedComplete={handleProvisionedFromCommerce}
              onNavigateView={handleConciergeNavigate}
            />
          ) : workspaceView === 'accounting' ? (
            <AccountingSystemHub
              uiLang={uiLang}
              snapshot={commerceSnapshot}
              tenantSlug={selectedProduction.slug}
              authHeaders={workspaceAuthHeaders}
              studioNameEn={effectiveBrandSettings.brandNameEn || selectedProduction.nameEn}
              studioNameAr={effectiveBrandSettings.brandNameAr || selectedProduction.nameAr}
              loadError={commerceLoadError}
              onReloadSnapshot={() => {
                setCommerceLoadError(null);
                const slug = !isSuperAdmin && lockedTenantSlug ? lockedTenantSlug : activeTenantSlug;
                fetch(`/api/commerce/snapshot?tenantSlug=${encodeURIComponent(slug)}`, {
                  headers: { ...workspaceAuthHeaders, 'X-Tenant-Slug': slug },
                })
                  .then(async (res) => {
                    const data = await res.json().catch(() => null);
                    if (!res.ok) throw new Error((data && (data.detail || data.error)) || `HTTP ${res.status}`);
                    const snap = data?.snapshot || data;
                    if (snap && Array.isArray(snap.domains)) setCommerceSnapshot(snap as CommerceAndAccountingSnapshot);
                  })
                  .catch((err) =>
                    setCommerceLoadError(err instanceof Error ? err.message : 'Unable to load accounting snapshot.')
                  );
              }}
              onSnapshotUpdated={setCommerceSnapshot}
            />
          ) : workspaceView === 'commsInfra' ? (
            <CommsWebhookInfraHub
              uiLang={uiLang}
              snapshot={platformSnapshot}
              productions={accessibleProductions}
              selectedTenantSlug={selectedProduction.slug}
              isSuperAdmin={isSuperAdmin}
              authHeaders={workspaceAuthHeaders}
              onSnapshotUpdated={setPlatformSnapshot}
              onFeedback={setBrandedFeedback}
              onNotify={showBanner}
            />
          ) : workspaceView === 'docsCycle' ? (
            <DocumentCycleStudio
              uiLang={uiLang}
              platformSnapshot={platformSnapshot}
              commerceSnapshot={commerceSnapshot}
              selectedTenantSlug={selectedProduction.slug}
              isolatedAgencySlug={isolatedAgencySlug}
              isSuperAdmin={isSuperAdmin}
              onPlatformUpdated={setPlatformSnapshot}
              onFeedback={setBrandedFeedback}
              onNotify={showBanner}
            />
          ) : workspaceView === 'tenantUsers' ? (
            <TenantUsersHub
              uiLang={uiLang}
              snapshot={platformSnapshot}
              selectedTenantSlug={selectedProduction.slug}
              isolatedAgencySlug={isolatedAgencySlug}
              isSuperAdmin={isSuperAdmin}
              onSnapshotUpdated={setPlatformSnapshot}
              onFeedback={setBrandedFeedback}
              onNotify={showBanner}
            />
          ) : (
            <>
              <CampaignBriefPanel
                production={workProduction}
                viewMode={viewMode}
                liveAudit={activeAudit}
                isAuditing={isAuditing}
                isGenerating={isGenerating}
                campaignGoal={campaignGoal}
                monthlyBudgetUsd={monthlyBudgetUsd}
                timeframeDays={timeframeDays}
                targetMarketsText={targetMarketsText}
                strategistContext={strategistContext}
                onChangeGoal={setCampaignGoal}
                onChangeBudget={setMonthlyBudgetUsd}
                onChangeTimeframe={setTimeframeDays}
                onChangeTargetMarkets={setTargetMarketsText}
                onChangeContext={setStrategistContext}
                onInspectSite={handleInspectSite}
                onGeneratePlan={handleGeneratePlan}
                compact={Boolean(activePlan)}
              />

              {isGenerating ? (
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-5">
                  <div className="space-y-1.5">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {activeClient
                        ? uiLang === 'ar'
                          ? `جاري بناء خطة تسويقية ثنائية اللغة للعميل ${workProduction.nameAr}`
                          : `Building bilingual marketing plan for ${workProduction.nameEn}`
                        : `${t.common.buildingPlan} ${uiLang === 'ar' ? workProduction.nameAr : workProduction.nameEn}`}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {t.common.buildingPlanDesc}
                    </p>
                  </div>
                  <div className="space-y-3 pt-2">
                    <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-3/4 animate-pulse" />
                    <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-full animate-pulse" />
                    <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-5/6 animate-pulse" />
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3">
                      <div className="h-28 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
                      <div className="h-28 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
                    </div>
                  </div>
                </section>
              ) : activePlan ? (
                <PlanViewer
                  planId={activePlan.id}
                  productionSlug={activePlan.productionSlug}
                  productionNameEn={activePlan.productionNameEn}
                  productionNameAr={activePlan.productionNameAr}
                  productionUrl={activePlan.productionUrl}
                  sectorEn={workProduction.sectorEn}
                  summaryEn={workProduction.summaryEn}
                  titleEn={activePlan.titleEn}
                  titleAr={activePlan.titleAr}
                  campaignGoal={activePlan.campaignGoal}
                  monthlyBudgetUsd={activePlan.monthlyBudgetUsd}
                  timeframeDays={activePlan.timeframeDays}
                  targetMarkets={activePlan.targetMarkets}
                  status={activePlan.status}
                  notes={activePlan.notes}
                  liveAudit={activePlan.liveAudit}
                  planContent={activePlan.planContent}
                  viewMode={viewMode}
                  isSignedIn={isSessionActive}
                  isSaving={isSaving}
                  hasUnsavedChanges={!activePlan.id}
                  onChangeViewMode={handleChangeViewMode}
                  onSaveToCloud={handleSaveCurrentPlan}
                  onUpdateStatus={handleUpdateStatus}
                  onSaveNotesAndTitle={handleSaveNotesAndTitle}
                  onNavigateNext={(nextView) =>
                    requestWorkspaceNavigation(nextView, { tenantSlug: selectedProduction.slug })
                  }
                />
              ) : (() => {
                const targetUrl = (activeAudit?.url || workProduction.url || '').trim();
                const targetName = uiLang === 'ar' ? workProduction.nameAr : workProduction.nameEn;
                return (
                  <section
                    dir={uiLang === 'ar' ? 'rtl' : 'ltr'}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4"
                  >
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {activeClient
                        ? uiLang === 'ar'
                          ? `جاهز لإعداد خطة تسويقية ثنائية اللغة للعميل ${targetName}`
                          : `Ready to build a bilingual marketing plan for ${targetName}`
                        : `${t.common.readyTitle} ${targetName}`}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto leading-relaxed">
                      {targetUrl ? (
                        <>
                          {t.common.readyDescPrefix}{' '}
                          <span dir="ltr" className="font-mono-tabular text-teal-800 dark:text-teal-300 inline-block">
                            {targetUrl}
                          </span>{' '}
                          {t.common.readyDescSuffix}
                        </>
                      ) : uiLang === 'ar' ? (
                        'اضغط على توليد الخطة في الأعلى لإعداد استراتيجية تنفيذية شاملة بالعربية والإنجليزية تتضمن جدول 30 يوماً، ونصوص واتساب، والإعلانات، ومؤشرات الأداء.'
                      ) : (
                        'Click Generate Bilingual Plan above to build an executive Arabic & English marketing strategy including a 30-day execution calendar, WhatsApp scripts, ad angles, and KPIs.'
                      )}
                    </p>
                  </section>
                );
              })()}
            </>
          )}
        </main>
      </ErrorBoundary>

      {isSuperAdmin && (
        <AddProductionModal
          isOpen={addModalOpen}
          isSaving={isSaving}
          onClose={() => setAddModalOpen(false)}
          onAdd={handleAddProduction}
        />
      )}

      {!isDirectCustomerSession && (
        <TenantOnboardingWizard
          isOpen={onboardingWizardOpen}
          tenant={selectedProduction}
          authHeaders={workspaceAuthHeaders}
          uiLang={uiLang}
          onClose={() => setOnboardingWizardOpen(false)}
          onNavigateView={(v) => requestWorkspaceNavigation(v, { tenantSlug: selectedProduction.slug })}
          onNotify={showBanner}
          onTenantUpdated={refreshRegisteredTenants}
        />
      )}

      <BillingPaymentModal
        isOpen={billingModalOpen}
        tenantSlug={selectedProduction.slug}
        tenantName={uiLang === 'ar' ? selectedProduction.nameAr : selectedProduction.nameEn}
        authHeaders={workspaceAuthHeaders}
        clientUser={clientUser}
        isSuperAdmin={isSuperAdmin}
        uiLang={uiLang}
        initialTab={billingModalInitialTab}
        gateMessage={billingGateMessage}
        onClose={() => {
          setBillingModalOpen(false);
          setBillingGateMessage(null);
          setBillingModalInitialTab(undefined);
        }}
        onNotify={showBanner}
      />

      <SaasCommandPalette
        isOpen={commandPaletteOpen}
        uiLang={uiLang}
        productions={accessibleProductions}
        selectedSlug={selectedProduction.slug}
        navTargets={[
          ...(!isIsolatedAgencyContext
            ? [
              { id: 'home', label: t.nav.home, section: t.sections.studioCore, keywords: 'landing pricing showcase' },
              { id: 'overview', label: t.nav.overview, section: t.sections.studioCore, keywords: 'portfolio dashboard' },
            ]
            : [
              { id: 'tenantHome', label: uiLang === 'ar' ? 'الصفحة الرئيسية للوكالة' : 'Agency Home Page', section: t.sections.studioCore, keywords: 'agency home landing storefront' },
            ]),
          { id: 'e2ePlatform', label: t.nav.e2ePlatform, section: t.sections.studioCore, keywords: 'end to end marketing lifecycle calendar automation workflows competitor seo geo attribution roas ab test orchestrator' },
          { id: 'directAgency', label: t.nav.directAgency, section: t.sections.growthDelivery, keywords: 'direct customer price offer quote rfq non saas agency proposal per request chat customer id' },
          { id: 'idControlHub', label: t.nav.idControlHub, section: t.sections.operations, keywords: 'id engine registry control panel edit delete archive cancel restore tenant client request process operation creation generation' },
          { id: 'templatesHub', label: t.nav.templatesHub, section: t.sections.studioCore, keywords: 'ready ai templates presets brand marketing plan media graphic ads proposal' },
          { id: 'graphics', label: t.nav.graphics, section: t.sections.studioCore, keywords: 'poster design banner image png' },
          { id: 'studio', label: t.nav.studio, section: t.sections.studioCore, keywords: 'strategy marketing plan' },
          { id: 'brand', label: t.nav.brand, section: t.sections.studioCore, keywords: 'logo identity docs letterhead' },
          { id: 'campaigns', label: t.nav.campaigns, section: t.sections.growthDelivery, keywords: 'paid ads meta tiktok google' },
          { id: 'media', label: t.nav.media, section: t.sections.growthDelivery, keywords: 'video reels voice zip social' },
          { id: 'funnel', label: t.nav.funnel, section: t.sections.growthDelivery, keywords: 'crm leads drip' },
          { id: 'proposalsHub', label: t.nav.proposalsHub, section: t.sections.growthDelivery, keywords: 'proposal offer response quotation pdf excel whatsapp email rfp chat camera scanner contract esign sign' },
          { id: 'locationsMap', label: t.nav.locationsMap, section: t.sections.growthDelivery, keywords: 'google map contacts address branch office directions location places' },
          { id: 'portal', label: t.nav.portal, section: t.sections.growthDelivery, keywords: 'sales clients invoices tickets' },
          { id: 'clientAuth', label: t.nav.clientAuth, section: t.sections.growthDelivery, keywords: 'register login profile password' },
          { id: 'concierge', label: t.nav.concierge, section: t.sections.commerceInfra, keywords: 'ai customer service voice pdf camera subagent guider' },
          { id: 'commsInfra', label: t.nav.commsInfra, section: t.sections.commerceInfra, keywords: 'email whatsapp sms phone webhook postgresql custom domain marketing-ye.online' },
          { id: 'docsCycle', label: t.nav.docsCycle, section: t.sections.commerceInfra, keywords: 'pdf excel xlsx csv import export documents report' },
          { id: 'tenantUsers', label: t.nav.tenantUsers, section: t.sections.commerceInfra, keywords: 'users team rbac profile permissions mfa' },
          { id: 'domains', label: t.nav.domains, section: t.sections.commerceInfra, keywords: 'subdomain dns ssl hierarchy tree tenant' },
          { id: 'commerce', label: t.nav.commerce, section: t.sections.commerceInfra, keywords: 'self register checkout payment saas one time project mada stripe wire usdt' },
          { id: 'accounting', label: t.nav.accounting, section: t.sections.commerceInfra, keywords: 'double entry ledger journal trial balance pnl invoice vat expenses' },
          { id: 'analyticsHub', label: t.nav.analyticsHub, section: t.sections.operations, keywords: 'visitors viewers traffic analyzer telemetry report pdf excel ai' },
          { id: 'historyHub', label: t.nav.historyHub, section: t.sections.operations, keywords: 'history records audit log vault changes' },
          { id: 'backupsHub', label: t.nav.backupsHub, section: t.sections.operations, keywords: 'backup automatic manual snapshot 7 day 1 week cleaner restore' },
          { id: 'learning', label: t.nav.learning, section: t.sections.operations, keywords: 'academy courses lessons' },
          { id: 'manual', label: t.nav.manual, section: t.sections.operations, keywords: 'user guide manual docs' },
          { id: 'library', label: t.nav.library, section: t.sections.operations, keywords: 'saved archive' },
          ...(isSuperAdmin
            ? [{ id: 'admin', label: t.nav.admin, section: t.sections.operations, keywords: 'settings brand security vault' }]
            : []),
        ]}
        onClose={() => setCommandPaletteOpen(false)}
        onNavigate={(viewId) => requestWorkspaceNavigation(viewId as WorkspaceViewId)}
        onSelectProduction={handleSelectProduction}
        onToggleLanguage={() => setUiLang((prev) => (prev === 'en' ? 'ar' : 'en'))}
        onAddProduction={() => {
          if (isSuperAdmin) setAddModalOpen(true);
        }}
      />

      <UserProfileDrawer
        open={profileDrawerOpen}
        onClose={() => setProfileDrawerOpen(false)}
        initialTab={profileDrawerInitialTab}
        uiLang={uiLang}
        isSuperAdmin={isSuperAdmin}
        isSessionActive={isSessionActive}
        authLoading={authLoading}
        selectedProduction={selectedProduction}
        activeAdminProfile={activeAdminProfile}
        clientUser={clientUser}
        platformUserLabel={user?.displayName || user?.email || null}
        platformUserEmail={user?.email || null}
        authHeaders={workspaceAuthHeaders}
        surfaceTheme={surfaceTheme}
        accentTheme={accentTheme}
        accentOptions={ACCENT_THEMES}
        onChangeUiLang={setUiLang}
        onChangeSurfaceTheme={setSurfaceTheme}
        onChangeAccentTheme={setAccentTheme}
        onNavigateView={(nextView) => requestWorkspaceNavigation(nextView)}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onBrandUpdated={(saved) => {
          setLiveAgencyBrand(saved);
          refreshRegisteredTenants();
        }}
        onNotify={showBanner}
      />

      {renderGlobalConciergeOverlay()}
      <BrandedFeedbackOverlay
        state={brandedFeedback}
        uiLang={uiLang}
        onDismiss={() => setBrandedFeedback(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <BrandedActionFeedbackProvider>
      <React.Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-sm">
            Loading workspace module…
          </div>
        }
      >
        <AppContent />
      </React.Suspense>
    </BrandedActionFeedbackProvider>
  );
}
