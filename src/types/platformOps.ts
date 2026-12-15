export type CommChannelType = 'email' | 'whatsapp' | 'sms' | 'phone';

export type TenantUserRole =
  | 'super_admin'
  | 'tenant_owner'
  | 'marketing_manager'
  | 'finance_officer'
  | 'support_agent'
  | 'client_viewer';

export type WebhookEventType =
  | 'client.registered'
  | 'invoice.paid'
  | 'message.sent'
  | 'document.imported'
  | 'document.exported'
  | 'domain.verified'
  | 'user.created'
  | 'campaign.launched';

export interface PlatformTenantRecord {
  id: number;
  slug: string;
  nameEn: string;
  nameAr: string;
  pgSchemaName: string;
  isolationMode: string;
  schemaProvisioned: boolean;
  planTier: string;
  primarySubdomain: string;
  customDomain: string;
  customDomainVerified: boolean;
  sslStatus: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserRolePermissions {
  canManageUsers: boolean;
  canManageChannels: boolean;
  canManageWebhooks: boolean;
  canManageDomains: boolean;
  canImportExportDocs: boolean;
  canViewAccounting: boolean;
  canLaunchCampaigns: boolean;
}

export interface PlatformUserProfile {
  id: number;
  uid: string;
  tenantSlug: string;
  email: string;
  fullName: string;
  role: TenantUserRole;
  status: 'active' | 'invited' | 'suspended';
  phone: string;
  whatsapp: string;
  jobTitle: string;
  department: string;
  locale: 'en' | 'ar';
  avatarUrl: string;
  mfaEnabled: boolean;
  permissions: UserRolePermissions;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommChannelConfig {
  id: number;
  tenantSlug: string;
  channelType: CommChannelType;
  provider: string;
  displayName: string;
  senderIdentity: string;
  webhookCallbackUrl: string;
  isEnabled: boolean;
  dailyQuota: number;
  usedToday: number;
  config: Record<string, string | boolean | number>;
  updatedAt: string;
}

export interface CommMessageLog {
  id: number;
  tenantSlug: string;
  channelType: CommChannelType;
  direction: 'outbound' | 'inbound';
  recipient: string;
  subject: string;
  body: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed';
  providerRef: string;
  sentByEmail: string;
  createdAt: string;
}

export interface PlatformWebhookEndpoint {
  id: number;
  tenantSlug: string;
  name: string;
  targetUrl: string;
  events: WebhookEventType[];
  secretPrefix: string;
  isActive: boolean;
  retryPolicy: 'none' | 'linear_2' | 'exponential_3';
  lastStatusCode: number | null;
  lastTriggeredAt: string | null;
  createdAt: string;
}

export interface PlatformWebhookDelivery {
  id: number;
  webhookId: number;
  tenantSlug: string;
  eventType: string;
  payloadJson: string;
  responseStatus: number | null;
  durationMs: number;
  success: boolean;
  errorMessage: string;
  createdAt: string;
}

export interface PlatformDocumentRecord {
  id: number;
  tenantSlug: string;
  title: string;
  docType: 'pdf' | 'excel' | 'csv';
  direction: 'import' | 'export';
  category:
    | 'leads'
    | 'invoices'
    | 'campaigns'
    | 'users'
    | 'ledger'
    | 'brand_report'
    | 'general';
  rowCount: number;
  fileSizeBytes: number;
  summary: Record<string, unknown>;
  createdBy: string;
  createdAt: string;
}

export interface ProductionDomainConfig {
  productionDomain: string;
  productionUrl: string;
  inboundWebhookBase: string;
  subdomains: Array<{
    hostname: string;
    roleEn: string;
    roleAr: string;
    ssl: string;
  }>;
  databaseEngine: 'PostgreSQL (Cloud SQL)';
  isolationStrategy: 'Dedicated per-tenant schema + tenant-scoped tables';
}

export interface PlatformOpsSnapshot {
  production: ProductionDomainConfig;
  tenants: PlatformTenantRecord[];
  users: PlatformUserProfile[];
  channels: CommChannelConfig[];
  messages: CommMessageLog[];
  webhooks: PlatformWebhookEndpoint[];
  deliveries: PlatformWebhookDelivery[];
  documents: PlatformDocumentRecord[];
}

export interface BrandedFeedbackState {
  visible: boolean;
  phase: 'processing' | 'loading' | 'saving' | 'success' | 'error';
  titleEn: string;
  titleAr: string;
  detailEn?: string;
  detailAr?: string;
  progress?: number;
}
