export type PortalScope = 'eemp' | 'tenant' | 'client_portal';

export type ProposalRecordType = 'proposal' | 'offer_response' | 'quotation';

export type ProposalStatus =
  | 'draft'
  | 'sent'
  | 'negotiating'
  | 'accepted'
  | 'contracted'
  | 'declined';

export interface QuotationLineItem {
  id: string;
  category: string;
  description: string;
  unit: string;
  qty: number;
  unitPrice: number;
  discountPercent: number;
}

export interface ProposalDeliverable {
  id: string;
  titleEn: string;
  titleAr: string;
  timeline: string;
}

export interface ProposalRecord {
  id: number;
  proposalCode: string;
  tenantSlug: string;
  portalScope: PortalScope;
  recordType: ProposalRecordType;
  title: string;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  clientWhatsapp: string;
  currency: 'USD' | 'SAR' | 'AED' | 'YER';
  executiveSummaryEn: string;
  executiveSummaryAr: string;
  scopeDeliverables: ProposalDeliverable[];
  lineItems: QuotationLineItem[];
  subtotalAmount: number;
  discountPercent: number;
  taxPercent: number;
  totalAmount: number;
  validUntil: string;
  paymentTerms: string;
  status: ProposalStatus;
  sharedViaEmailAt: string | null;
  sharedViaWhatsappAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type RfpSenderRole = 'eemp_agency' | 'tenant_team' | 'client' | 'ai_assistant' | 'system';

export interface RfpChatAttachment {
  id: string;
  kind: 'pdf' | 'image' | 'camera' | 'scan' | 'contract';
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  contractId?: number;
  scannedFilter?: 'original' | 'high_contrast' | 'grayscale';
}

export interface RfpChatMessage {
  id: number;
  proposalId: number;
  tenantSlug: string;
  senderRole: RfpSenderRole;
  senderName: string;
  senderEmail: string;
  body: string;
  attachments: RfpChatAttachment[];
  createdAt: string;
}

export interface ContractClause {
  id: string;
  number: string;
  headingEn: string;
  headingAr: string;
  bodyEn: string;
  bodyAr: string;
}

export type ContractStatus = 'draft' | 'awaiting_signatures' | 'partially_signed' | 'fully_signed';

export interface ContractRecord {
  id: number;
  contractCode: string;
  proposalId: number;
  tenantSlug: string;
  titleEn: string;
  titleAr: string;
  contractType: string;
  jurisdiction: string;
  currency: 'USD' | 'SAR' | 'AED' | 'YER';
  totalValue: number;
  clauses: ContractClause[];
  specialTerms: string;
  status: ContractStatus;
  agencySignerName: string;
  agencySignerTitle: string;
  agencySignatureDataUrl: string;
  agencySignedAt: string | null;
  clientSignerName: string;
  clientSignerTitle: string;
  clientSignatureDataUrl: string;
  clientSignedAt: string | null;
  verificationHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface OfficeLocationRecord {
  id: number;
  tenantSlug: string;
  portalScope: PortalScope;
  branchNameEn: string;
  branchNameAr: string;
  roleLabel: string;
  addressLine: string;
  city: string;
  country: string;
  phone: string;
  whatsapp: string;
  email: string;
  workingHours: string;
  lat: number;
  lng: number;
  placeId: string;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DealsAndLocationsSnapshot {
  proposals: ProposalRecord[];
  messages: RfpChatMessage[];
  contracts: ContractRecord[];
  locations: OfficeLocationRecord[];
}
