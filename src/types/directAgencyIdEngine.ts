export type UniversalIdEntityType =
  | 'tenant'
  | 'client'
  | 'request'
  | 'proposal'
  | 'process'
  | 'operation'
  | 'creation'
  | 'generation'
  | 'contract';

export type UniversalLifecycleStatus =
  | 'active'
  | 'in_progress'
  | 'on_hold'
  | 'completed'
  | 'archived'
  | 'cancelled';

export type UniversalPriority = 'low' | 'normal' | 'high' | 'critical';

export interface UniversalIdSequence {
  entityType: UniversalIdEntityType;
  prefix: string;
  lastNumber: number;
  updatedAt: string;
}

export interface UniversalIdRecord {
  id: number;
  entityId: string;
  entityType: UniversalIdEntityType;
  tenantSlug: string;
  parentEntityId: string;
  titleEn: string;
  titleAr: string;
  ownerName: string;
  ownerEmail: string;
  priority: UniversalPriority;
  lifecycleStatus: UniversalLifecycleStatus;
  stageLabel: string;
  notes: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface UniversalIdRegistrySnapshot {
  sequences: UniversalIdSequence[];
  records: UniversalIdRecord[];
  countsByType: Record<string, number>;
  countsByStatus: Record<string, number>;
}

export type DirectCustomerStatus = 'active' | 'archived' | 'cancelled';

export interface DirectCustomerRecord {
  id: number;
  customerId: string;
  accessCode: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  whatsapp: string;
  industry: string;
  countryCity: string;
  websiteUrl: string;
  status: DirectCustomerStatus;
  notes: string;
  tenantSlug?: string;
  tenantName?: string;
  requestCount?: number;
  createdAt: string;
  updatedAt: string;
}

export type DirectRequestStatus =
  | 'submitted'
  | 'reviewing'
  | 'proposal_submitted'
  | 'negotiating'
  | 'accepted'
  | 'archived'
  | 'cancelled';

export interface DirectProposalLineItem {
  id: string;
  titleEn: string;
  titleAr: string;
  quantity: number;
  unitPrice: number;
  total: number;
  billingType?: 'one_time' | 'monthly';
  includedIn360?: boolean;
}

export interface DirectQuoteBreakdownSnapshot {
  currency: 'USD' | 'SAR' | 'AED' | 'YER';
  bundle360Active: boolean;
  bundleDiscountUsd: number;
  bundleDiscountPercent: number;
  oneTimeSubtotalUsd: number;
  monthlySubtotalUsd: number;
  monthlyTotalUsd: number;
  firstMonthTotalUsd: number;
  subtotalBeforeDiscountUsd: number;
  pricingSource?: 'tenant_packages' | 'hybrid' | 'default_ranges';
  items: Array<{
    id: string;
    en: string;
    ar: string;
    billingType: 'one_time' | 'monthly';
    unitUsd: number;
    effectiveUsd: number;
    includedIn360: boolean;
    isBundle360: boolean;
    noteEn?: string;
    noteAr?: string;
  }>;
}

export interface DirectPriceRequestRecord {
  id: number;
  requestId: string;
  customerId: string;
  tenantSlug?: string;
  tenantName?: string;
  operationId: string;
  proposalId: string;
  projectTitle: string;
  serviceCategories: string[];
  selectedServices?: string[];
  estimatedUsd?: number;
  quoteBreakdown?: DirectQuoteBreakdownSnapshot;
  requirementsBrief: string;
  targetAudience: string;
  budgetRange: string;
  currency: 'USD' | 'SAR' | 'AED' | 'YER';
  deadlineDate: string;
  status: DirectRequestStatus;
  proposalTitleEn: string;
  proposalTitleAr: string;
  proposalSummaryEn: string;
  proposalSummaryAr: string;
  proposalLineItems: DirectProposalLineItem[];
  proposalDeliverables: string[];
  proposalSubtotal: number;
  proposalDiscount: number;
  proposalTax: number;
  proposalTotal: number;
  proposalValidUntil: string;
  proposalSubmittedAt: string | null;
  customerDecisionNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface DirectChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes?: number;
}

export interface DirectChatMessageRecord {
  id: number;
  messageId: string;
  customerId: string;
  requestId: string;
  chatScope: 'customer_general' | 'request_specific';
  senderRole: 'customer' | 'eemp_agency' | 'ai_assistant' | 'system';
  senderName: string;
  messageText: string;
  attachments: DirectChatAttachment[];
  createdAt: string;
}

export interface DirectAgencySnapshot {
  customers: DirectCustomerRecord[];
  requests: DirectPriceRequestRecord[];
  stats: {
    totalCustomers: number;
    activeRequests: number;
    proposalsSubmitted: number;
    acceptedProposals: number;
    totalQuotedValueUsd: number;
  };
}
