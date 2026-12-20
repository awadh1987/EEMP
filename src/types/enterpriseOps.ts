export type ConciergeSubagentId =
  | 'concierge_guide'
  | 'sales_advisor'
  | 'domain_architect'
  | 'accounting_billing'
  | 'creative_media';

export type ConciergeActionTarget =
  | 'home'
  | 'studio'
  | 'graphics'
  | 'brand'
  | 'campaigns'
  | 'media'
  | 'domains'
  | 'commerce'
  | 'accounting'
  | 'portal'
  | 'clientAuth'
  | 'commsInfra'
  | 'admin'
  | 'concierge';

export interface ConciergeSuggestedAction {
  labelEn: string;
  labelAr: string;
  targetView: ConciergeActionTarget;
  contextHint?: string;
}

export interface ConciergeAttachment {
  id: string;
  kind: 'pdf' | 'image' | 'camera';
  name: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes: number;
}

export interface ConciergeMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestampMs: number;
  attachments?: Array<{
    kind: 'pdf' | 'image' | 'camera';
    name: string;
    mimeType: string;
    previewUrl?: string;
  }>;
  primarySubagent?: ConciergeSubagentId;
  consultingSubagents?: ConciergeSubagentId[];
  reasoningSummary?: string;
  suggestedActions?: ConciergeSuggestedAction[];
  voiceAudioDataUrl?: string;
  confidenceNote?: string;
}

export type DomainNodeRole =
  | 'platform_root'
  | 'platform_service'
  | 'tenant_root'
  | 'tenant_portal'
  | 'tenant_campaigns'
  | 'tenant_media'
  | 'tenant_learning'
  | 'custom_domain';

export type DomainSslStatus = 'active' | 'provisioning' | 'pending_dns';

export interface DomainDnsRecord {
  type: 'A' | 'CNAME' | 'TXT' | 'MX';
  host: string;
  value: string;
  ttl: string;
  verified: boolean;
}

export interface DomainHierarchyNode {
  id: string;
  hostname: string;
  labelEn: string;
  labelAr: string;
  role: DomainNodeRole;
  parentId: string | null;
  tenantSlug: string | null;
  targetModule: ConciergeActionTarget;
  sslStatus: DomainSslStatus;
  verifiedAtMs: number | null;
  isCustom: boolean;
  dnsRecords: DomainDnsRecord[];
  createdAtMs: number;
}

export type EngagementModel = 'saas' | 'one_time';

export type PaymentMethodId =
  | 'card_gateway'
  | 'bank_transfer'
  | 'mada_apple_pay'
  | 'usdt_trc20'
  | 'corporate_po';

export interface PaymentMethodConfig {
  id: PaymentMethodId;
  nameEn: string;
  nameAr: string;
  subtitleEn: string;
  subtitleAr: string;
  settlementWindowEn: string;
  settlementWindowAr: string;
  feePercent: number;
  enabled: boolean;
  instructionsEn: string;
  instructionsAr: string;
}

export interface OneTimePackageCatalogItem {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  taglineEn: string;
  taglineAr: string;
  priceUsd: number;
  deliveryDays: number;
  depositPercent: number;
  deliverablesEn: string[];
  deliverablesAr: string[];
  highlighted?: boolean;
}

export interface OneTimeProjectMilestone {
  id: string;
  titleEn: string;
  titleAr: string;
  percentOfTotal: number;
  status: 'pending' | 'in_progress' | 'completed';
  dueDate: string;
}

export interface OneTimeClientProject {
  id: string;
  projectCode: string;
  clientName: string;
  companyName: string;
  email: string;
  whatsapp: string;
  tenantSlug: string;
  subdomain: string;
  packageId: string;
  packageNameEn: string;
  packageNameAr: string;
  totalUsd: number;
  paidUsd: number;
  currency: 'USD' | 'SAR' | 'AED' | 'YER';
  paymentMethod: PaymentMethodId;
  paymentReference: string;
  status: 'scoped' | 'deposit_paid' | 'in_production' | 'delivered' | 'closed';
  milestones: OneTimeProjectMilestone[];
  invoiceId: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SaasSubscriptionRecord {
  id: string;
  subscriptionCode: string;
  clientName: string;
  companyName: string;
  email: string;
  whatsapp: string;
  tenantSlug: string;
  subdomain: string;
  tierKey: 'starter' | 'growth' | 'enterprise';
  billingCycle: 'monthly' | 'annual';
  amountUsd: number;
  mrrUsd: number;
  currency: 'USD' | 'SAR' | 'AED' | 'YER';
  paymentMethod: PaymentMethodId;
  status: 'active' | 'past_due' | 'paused' | 'cancelled';
  nextBillingDate: string;
  invoiceId: string;
  createdAtMs: number;
}

export interface AccountingInvoiceLineItem {
  description: string;
  qty: number;
  unitPriceUsd: number;
}

export interface AccountingInvoice {
  id: string;
  invoiceNumber: string;
  engagementModel: EngagementModel;
  tenantSlug: string;
  clientName: string;
  companyName: string;
  email: string;
  currency: 'USD' | 'SAR' | 'AED' | 'YER';
  subtotalUsd: number;
  taxRatePercent: number;
  taxAmountUsd: number;
  totalUsd: number;
  paidUsd: number;
  status: 'draft' | 'issued' | 'partial' | 'paid' | 'void';
  paymentMethod: PaymentMethodId;
  paymentReference: string;
  issuedDate: string;
  dueDate: string;
  paidAtMs: number | null;
  lineItems: AccountingInvoiceLineItem[];
  notes: string;
  createdAtMs: number;
}

export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export interface ChartOfAccountItem {
  code: string;
  nameEn: string;
  nameAr: string;
  type: AccountType;
  normalSide: 'debit' | 'credit';
}

export interface JournalEntryLine {
  accountCode: string;
  accountName: string;
  debitUsd: number;
  creditUsd: number;
}

export interface AccountingJournalEntry {
  id: string;
  entryNumber: string;
  date: string;
  description: string;
  sourceType:
    | 'saas_checkout'
    | 'saas_deferred'
    | 'one_time_project'
    | 'invoice_payment'
    | 'expense'
    | 'manual'
    | 'reversal'
    | 'year_end_close'
    | 'revenue_recognition'
    | 'client_payment'
    | 'subscription_payment'
    | 'vendor_bill'
    | 'vendor_bill_payment'
    | string;
  sourceRef: string;
  tenantSlug: string;
  lines: JournalEntryLine[];
  createdAtMs: number;
  status?: 'posted' | 'pending_approval' | string;
  createdBy?: string;
  approvedBy?: string;
  reversedEntryId?: string;
}

export interface AccountingExpenseRecord {
  id: string;
  date: string;
  vendor: string;
  category: 'ai_compute' | 'cloud_domains' | 'media_spend' | 'contractors' | 'payment_fees' | 'operations';
  accountCode: string;
  amountUsd: number;
  tenantSlug: string;
  paymentMethod: PaymentMethodId;
  reference: string;
  notes: string;
  createdAtMs: number;
}

export interface ServerTrialBalanceRow extends ChartOfAccountItem {
  totalDebit: number;
  totalCredit: number;
  balanceUsd: number;
}

export interface ServerTrialBalanceReport {
  rows: ServerTrialBalanceRow[];
  grandDebits: number;
  grandCredits: number;
  isBalanced: boolean;
  entryCount?: number;
  computedOnServer?: boolean;
  fromDate?: string | null;
  toDate?: string | null;
}

export interface ServerProfitAndLossReport {
  saasRevenueUsd: number;
  oneTimeRevenueUsd: number;
  totalRevenueUsd: number;
  expenses: ServerTrialBalanceRow[];
  totalExpensesUsd: number;
  netProfitUsd: number;
  fromDate?: string | null;
  toDate?: string | null;
}

export interface ServerBalanceSheetReport {
  assets: ServerTrialBalanceRow[];
  liabilities: ServerTrialBalanceRow[];
  equity: ServerTrialBalanceRow[];
  totalAssetsUsd: number;
  totalLiabilitiesUsd: number;
  currentPeriodNetIncomeUsd: number;
  totalEquityUsd: number;
  liabilitiesAndEquityUsd: number;
  isBalanced: boolean;
  asOfDate?: string | null;
}

export interface ServerCashFlowActivity {
  inflowsUsd: number;
  outflowsUsd: number;
  netUsd: number;
}

export interface ServerCashFlowReport {
  standard: string;
  method: string;
  fromDate?: string | null;
  toDate?: string | null;
  operating: ServerCashFlowActivity;
  investing: ServerCashFlowActivity;
  financing: ServerCashFlowActivity;
  netCashChangeUsd: number;
  endingCashUsd: number;
  endingCashByAccount: Record<string, number>;
  computedOnServer?: boolean;
}

export interface AccountingPeriodItem {
  id: string;
  fiscalYear: number;
  periodYm: string;
  status: 'open' | 'closed' | 'locked';
  closedBy: string;
  closedAtMs: number | null;
  updatedAtMs: number;
}

export interface YearEndClosingPreview {
  tenantSlug: string;
  fiscalYear: number;
  fromDate: string;
  toDate: string;
  alreadyClosed: boolean;
  existingClosingEntryNumber: string | null;
  netIncomeUsd: number;
  retainedEarningsAccount: string;
  lines: JournalEntryLine[];
}

export interface ApBillItem {
  id: string;
  billNumber: string;
  vendor: string;
  category: string;
  accountCode: string;
  totalUsd: number;
  paidUsd: number;
  remainingUsd: number;
  status: 'open' | 'partial' | 'paid';
  issuedDate: string;
  dueDate: string;
  daysPastDue: number;
  agingBucket: string;
}

export interface ApAgingReport {
  tenantSlug: string;
  asOfDate: string;
  totalPayableUsd: number;
  bucketsUsd: {
    current: number;
    days_1_30: number;
    days_31_60: number;
    days_61_90: number;
    days_90_plus: number;
  };
  bills: ApBillItem[];
}

export interface BankReconciliationReport {
  tenantSlug: string;
  accountCode: string;
  bookBalanceUsd: number;
  statementBalanceUsd: number;
  matchedTotalUsd: number;
  varianceUsd: number;
  isReconciled: boolean;
  unreconciledBookLines: Array<{
    journalLineId: number;
    entryNumber: string;
    date: string;
    description: string;
    amountUsd: number;
  }>;
  unreconciledBankLines: Array<{
    id: string;
    statementDate: string;
    description: string;
    reference: string;
    amountUsd: number;
  }>;
}

export interface FxRateItem {
  id: string;
  currency: string;
  rateToUsd: number;
  effectiveDate: string;
  source: string;
  createdBy: string;
}

export interface FxUnrealizedReport {
  tenantSlug: string;
  standard: string;
  asOfDate: string;
  totalUnrealizedFxDiffUsd: number;
  missingRates: string[];
  items: Array<{
    invoiceId: string;
    invoiceNumber: string;
    companyName: string;
    currency: string;
    bookedRateToUsd: number;
    closingRateToUsd: number;
    bookedRemainingUsd: number;
    revaluedRemainingUsd: number;
    unrealizedFxDiffUsd: number;
  }>;
}

export interface GovernanceAuditLogItem {
  id: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  createdAt: string;
}

export interface CommerceAndAccountingSnapshot {
  rootDomain: string;
  defaultTaxRatePercent: number;
  paymentMethods: PaymentMethodConfig[];
  domains: DomainHierarchyNode[];
  subscriptions: SaasSubscriptionRecord[];
  oneTimeProjects: OneTimeClientProject[];
  invoices: AccountingInvoice[];
  journalEntries: AccountingJournalEntry[];
  expenses: AccountingExpenseRecord[];
  chartOfAccounts: ChartOfAccountItem[];
  periods?: AccountingPeriodItem[];
  trialBalance?: ServerTrialBalanceReport;
  profitAndLoss?: ServerProfitAndLossReport;
  balanceSheet?: ServerBalanceSheetReport;
  cashFlow?: ServerCashFlowReport;
}
