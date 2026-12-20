import type { BilingualText } from './marketing';
import type { StudioAccentTheme, StudioSurfaceTheme } from './endToEnd';
import type { UiLanguage } from '../i18n/uiStrings';

/* ============================================================================
 * 1. FULL BRAND GENERATOR & BRANDED DOCUMENTS PER TENANT
 * ========================================================================== */

export interface BrandColorSwatch {
  role: 'primary' | 'secondary' | 'accent' | 'surfaceLight' | 'surfaceDark' | 'neutralMuted';
  nameEn: string;
  nameAr: string;
  hex: string;
  usageEn: string;
  usageAr: string;
}

export interface BrandTypographyPair {
  displayEn: string;
  bodyEn: string;
  arabicFont: string;
  monoFont: string;
  rationale: BilingualText;
}

export interface BrandMessagingPillar {
  pillar: BilingualText;
  proofPoint: BilingualText;
  headlineSample: BilingualText;
}

export interface BrandedDocumentTemplates {
  letterhead: {
    departmentLine: BilingualText;
    defaultSubject: BilingualText;
    salutation: BilingualText;
    openingParagraph: BilingualText;
    bodyParagraph: BilingualText;
    closingLine: BilingualText;
    signatoryName: string;
    signatoryTitle: BilingualText;
    footerAddress: BilingualText;
  };
  proposal: {
    documentTitle: BilingualText;
    executiveSummary: BilingualText;
    scopeDeliverables: BilingualText[];
    timelineWeeks: number;
    investmentItems: Array<{
      item: BilingualText;
      amountUsd: number;
    }>;
    paymentTerms: BilingualText;
  };
  invoice: {
    invoicePrefix: string;
    paymentInstructions: BilingualText;
    taxNote: BilingualText;
    defaultLineItems: Array<{
      description: BilingualText;
      qty: number;
      unitPriceUsd: number;
    }>;
  };
  emailSignature: {
    fullName: string;
    roleTitle: BilingualText;
    phone: string;
    email: string;
    website: string;
    ctaLine: BilingualText;
  };
  pitchDeckSlides: Array<{
    slideNumber: number;
    title: BilingualText;
    keyMessage: BilingualText;
    visualNote: string;
  }>;
}

export type BrandLogoMarkStyle = 'architectural' | 'emblem' | 'symbol';

export interface TenantBrandIdentity {
  tenantSlug: string;
  tenantNameEn: string;
  tenantNameAr: string;
  tenantUrl: string;
  generatedAt: string;
  archetype: BilingualText;
  brandStory: BilingualText;
  mission: BilingualText;
  vision: BilingualText;
  tagline: BilingualText;
  elevatorPitch: BilingualText;
  coreValues: BilingualText[];
  voiceAttributes: BilingualText[];
  messagingPillars: BrandMessagingPillar[];
  usageDos: BilingualText[];
  usageDonts: BilingualText[];
  monogram: string;
  logoStyle?: BrandLogoMarkStyle;
  svgInnerElements: string;
  palette: BrandColorSwatch[];
  typography: BrandTypographyPair;
  brandedDocs: BrandedDocumentTemplates;
  aiHeroMockupUrl?: string;
  aiStationeryMockupUrl?: string;
  linkedAccentTheme?: StudioAccentTheme;
}

/* ============================================================================
 * 2. SALES & CLIENT PORTAL (PER TENANT / PER CLIENT CONTROL PANEL)
 * ========================================================================== */

export type ClientAccountTier = 'free' | 'starter' | 'growth' | 'enterprise';
export type ClientAccountStatus = 'onboarding' | 'active' | 'renewal_due' | 'paused';

export interface PortalClientAccount {
  id: string;
  tenantSlug: string;
  companyName: string;
  contactName: string;
  email: string;
  whatsapp: string;
  city: string;
  tier: ClientAccountTier;
  status: ClientAccountStatus;
  monthlyRetainerUsd: number;
  portalAccessCode: string;
  accountManager: string;
  allowedModules: {
    marketingPlans: boolean;
    brandKit: boolean;
    mediaAssets: boolean;
    paidAds: boolean;
    invoices: boolean;
    learningAcademy: boolean;
  };
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type DeliverableType =
  | 'marketing_plan'
  | 'brand_identity'
  | 'media_package'
  | 'paid_ads'
  | 'user_manual'
  | 'proposal';

export type DeliverableApprovalStatus = 'pending_review' | 'approved' | 'changes_requested';

export interface ClientDeliverableItem {
  id: string;
  clientId: string;
  tenantSlug: string;
  type: DeliverableType;
  titleEn: string;
  titleAr: string;
  summary: string;
  status: DeliverableApprovalStatus;
  clientComment: string;
  updatedAtMs: number;
}

export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'overdue';

export interface ClientInvoiceRecord {
  id: string;
  invoiceNumber: string;
  clientId: string;
  tenantSlug: string;
  title: string;
  amountUsd: number;
  dueDate: string;
  status: InvoiceStatus;
  items: Array<{ description: string; qty: number; unitPriceUsd: number }>;
  createdAtMs: number;
}

export type TicketPriority = 'normal' | 'high' | 'urgent';
export type TicketStatus = 'open' | 'in_progress' | 'resolved';

export interface ClientSupportTicket {
  id: string;
  clientId: string;
  tenantSlug: string;
  subject: string;
  category: 'campaign' | 'brand_creative' | 'billing' | 'technical';
  priority: TicketPriority;
  status: TicketStatus;
  requesterName: string;
  messages: Array<{
    sender: 'client' | 'agency';
    author: string;
    body: string;
    atMs: number;
  }>;
  updatedAtMs: number;
}

export interface SalesClientPortalState {
  clients: PortalClientAccount[];
  deliverables: ClientDeliverableItem[];
  invoices: ClientInvoiceRecord[];
  tickets: ClientSupportTicket[];
}

/* ============================================================================
 * 3. FULL ADMIN CONTROL PANEL (RBAC, TENANT GOVERNANCE, AUDIT LOGS, SETTINGS)
 * ========================================================================== */

export type StudioRole =
  | 'super_admin'
  | 'marketing_strategist'
  | 'sales_manager'
  | 'brand_designer'
  | 'client_viewer';

export interface StudioTeamMember {
  id: string;
  name: string;
  email: string;
  role: StudioRole;
  assignedTenants: string[]; // ['*'] for all tenants
  active: boolean;
  lastActiveMs: number;
}

export interface TenantGovernanceConfig {
  tenantSlug: string;
  enabled: boolean;
  planTier: ClientAccountTier;
  monthlyAiQuota: number;
  aiCallsUsed: number;
  customDomain: string;
  modules: {
    marketingPlans: boolean;
    brandGenerator: boolean;
    multiCampaignsAds: boolean;
    mediaVideoAi: boolean;
    funnelsCrm: boolean;
    salesClientPortal: boolean;
    publicLearning: boolean;
    userManuals: boolean;
  };
}

export interface StudioAuditEvent {
  id: string;
  timestampMs: number;
  actor: string;
  role: StudioRole;
  tenantSlug: string;
  action: string;
  details: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface SalesTierPackage {
  id: string;
  tierKey: ClientAccountTier;
  nameEn: string;
  nameAr: string;
  audienceEn: string;
  audienceAr: string;
  monthlyPriceUsd: number;
  featured: boolean;
  ctaLabelEn: string;
  ctaLabelAr: string;
  limits: {
    tenants: string;
    aiCreditsPerMonth: string;
    videoExportsPerMonth: string;
    clientPortals: string;
  };
  featuresEn: string[];
  featuresAr: string[];
}

export interface LandingPageCmsConfig {
  enabled: boolean;
  showMediaShowcase: boolean;
  showLivePortfolio: boolean;
  showSalesTiers: boolean;
  showLeadCapture: boolean;
  heroEyebrowEn: string;
  heroEyebrowAr: string;
  heroHeadlineEn: string;
  heroHeadlineAr: string;
  heroSubheadlineEn: string;
  heroSubheadlineAr: string;
  primaryCtaEn: string;
  primaryCtaAr: string;
  secondaryCtaEn: string;
  secondaryCtaAr: string;
  whatsappNumber: string;
  contactEmail: string;
  annualDiscountPercent: number;
  salesTiers: SalesTierPackage[];
}

export type EempLogoStyle = 'monogram_square' | 'editorial_emblem' | 'geometric_hex' | 'custom_image';
export type EempRadiusScale = 'sharp' | 'balanced' | 'soft';
export type EempFontPreset = 'jakarta_plex' | 'inter_plex' | 'editorial_serif';

export interface EempBrandSettings {
  brandNameEn: string;
  brandNameAr: string;
  shortCode: string;
  taglineEn: string;
  taglineAr: string;
  logoStyle: EempLogoStyle;
  customLogoDataUrl: string;
  primaryColorHex: string;
  secondaryColorHex: string;
  radiusScale: EempRadiusScale;
  fontPreset: EempFontPreset;
  websiteUrl: string;
  supportEmail: string;
  salesWhatsapp: string;
  footerCopyrightEn: string;
  footerCopyrightAr: string;
  portalWelcomeEn: string;
  portalWelcomeAr: string;
  showExportWatermark: boolean;
}

export interface AdminUserProfile {
  fullNameEn: string;
  fullNameAr: string;
  titleEn: string;
  titleAr: string;
  email: string;
  phone: string;
  whatsapp: string;
  location: string;
  bioEn: string;
  bioAr: string;
  avatarDataUrl: string;
  digitalSignature: string;
  availability: 'available' | 'in_review' | 'dnd';
  twoFactorEnforced: boolean;
  sessionTimeoutMinutes: number;
  notifyOnNewRegistration: boolean;
  notifyOnSalesInquiry: boolean;
  notifyOnDeliverableApproval: boolean;
  lastUpdatedMs: number;
}

export interface PortalRegisteredUser {
  id: string;
  email: string;
  fullName: string;
  fullNameAr?: string;
  jobTitle: string;
  companyName: string;
  phone?: string;
  whatsapp: string;
  city: string;
  tenantSlug: string;
  tier: ClientAccountTier;
  avatarDataUrl: string;
  bio: string;
  preferredLang: UiLanguage;
  preferredCurrency?: 'USD' | 'SAR' | 'AED' | 'YER';
  customerId?: string;
  securityQuestion: string;
  notifications: {
    emailUpdates: boolean;
    whatsappAlerts: boolean;
    invoiceReminders: boolean;
    campaignReports: boolean;
  };
  status: 'active' | 'suspended' | 'pending_approval';
  role?: 'client' | 'tenant_admin' | string;
  dbName?: string;
  createdAtMs: number;
  lastLoginAtMs: number;
}

export interface StudioAdminSettings {
  studioNameEn: string;
  studioNameAr: string;
  defaultCurrency: 'USD' | 'SAR' | 'AED' | 'YER';
  defaultUiLanguage: UiLanguage;
  defaultSurfaceTheme: StudioSurfaceTheme;
  defaultAccentTheme: StudioAccentTheme;
  allowPasswordlessGuest: boolean;
  enablePaidVideoAi: boolean;
  enableWebhookAutoPublish: boolean;
  clientPortalWhiteLabel: boolean;
  brandSettings: EempBrandSettings;
  adminProfile: AdminUserProfile;
  landingPageConfig: LandingPageCmsConfig;
  rolePermissions: Record<
    StudioRole,
    {
      generateAi: boolean;
      manageBrands: boolean;
      publishSocial: boolean;
      manageClientsBilling: boolean;
      accessAdminPanel: boolean;
    }
  >;
  teamMembers: StudioTeamMember[];
  tenantConfigs: Record<string, TenantGovernanceConfig>;
  auditLogs: StudioAuditEvent[];
}
