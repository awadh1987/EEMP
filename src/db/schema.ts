import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// 1. Multi-Tenant Registry & Per-Tenant PostgreSQL Isolation Catalog
export const eempTenants = pgTable('eemp_tenants', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  pgSchemaName: text('pg_schema_name').notNull().unique(),
  isolationMode: text('isolation_mode').notNull().default('dedicated_schema'),
  schemaProvisioned: boolean('schema_provisioned').notNull().default(false),
  planTier: text('plan_tier').notNull().default('growth'),
  primarySubdomain: text('primary_subdomain').notNull(),
  customDomain: text('custom_domain').notNull().default(''),
  customDomainVerified: boolean('custom_domain_verified').notNull().default(false),
  sslStatus: text('ssl_status').notNull().default('active'),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Multi-User RBAC Engine & User Profiles per EEMP Platform & Tenant
export const eempUsers = pgTable('eemp_users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('marketing_manager'),
  status: text('status').notNull().default('active'),
  phone: text('phone').notNull().default(''),
  whatsapp: text('whatsapp').notNull().default(''),
  jobTitle: text('job_title').notNull().default(''),
  department: text('department').notNull().default('Marketing'),
  locale: text('locale').notNull().default('en'),
  avatarUrl: text('avatar_url').notNull().default(''),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  permissionsJson: text('permissions_json').notNull().default('{}'),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 3. Multi-Communication Channels (Email, WhatsApp, SMS, Mobile Phone) per EEMP & Tenant
export const eempCommChannels = pgTable('eemp_comm_channels', {
  id: serial('id').primaryKey(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  channelType: text('channel_type').notNull(), // email | whatsapp | sms | phone
  provider: text('provider').notNull(),
  displayName: text('display_name').notNull(),
  senderIdentity: text('sender_identity').notNull(),
  webhookCallbackUrl: text('webhook_callback_url').notNull().default(''),
  isEnabled: boolean('is_enabled').notNull().default(true),
  dailyQuota: integer('daily_quota').notNull().default(5000),
  usedToday: integer('used_today').notNull().default(0),
  configJson: text('config_json').notNull().default('{}'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 4. Multi-Channel Dispatch & Inbound Conversation Log
export const eempCommMessages = pgTable('eemp_comm_messages', {
  id: serial('id').primaryKey(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  channelType: text('channel_type').notNull(),
  direction: text('direction').notNull().default('outbound'),
  recipient: text('recipient').notNull(),
  subject: text('subject').notNull().default(''),
  body: text('body').notNull(),
  status: text('status').notNull().default('sent'),
  providerRef: text('provider_ref').notNull().default(''),
  sentByEmail: text('sent_by_email').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. Webhook Endpoints System per EEMP & Tenant
export const eempWebhooks = pgTable('eemp_webhooks', {
  id: serial('id').primaryKey(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  name: text('name').notNull(),
  targetUrl: text('target_url').notNull(),
  eventsJson: text('events_json').notNull().default('[]'),
  signingSecretHash: text('signing_secret_hash').notNull(),
  secretPrefix: text('secret_prefix').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  retryPolicy: text('retry_policy').notNull().default('exponential_3'),
  lastStatusCode: integer('last_status_code'),
  lastTriggeredAt: timestamp('last_triggered_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. Webhook Delivery Audit Logs
export const eempWebhookDeliveries = pgTable('eemp_webhook_deliveries', {
  id: serial('id').primaryKey(),
  webhookId: integer('webhook_id')
    .references(() => eempWebhooks.id, { onDelete: 'cascade' })
    .notNull(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  eventType: text('event_type').notNull(),
  payloadJson: text('payload_json').notNull(),
  responseStatus: integer('response_status'),
  durationMs: integer('duration_ms').notNull().default(0),
  success: boolean('success').notNull().default(false),
  errorMessage: text('error_message').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. PDF & Excel Document Cycle Registry (Imports & Exports per Tenant)
export const eempDocuments = pgTable('eemp_documents', {
  id: serial('id').primaryKey(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  title: text('title').notNull(),
  docType: text('doc_type').notNull(), // pdf | excel | csv
  direction: text('direction').notNull(), // import | export
  category: text('category').notNull().default('general'),
  rowCount: integer('row_count').notNull().default(0),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  summaryJson: text('summary_json').notNull().default('{}'),
  createdBy: text('created_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 8. Marketing Proposals, Responses to Offer & Quotations (EEMP & Per-Tenant Client Portals)
export const eempProposals = pgTable('eemp_proposals', {
  id: serial('id').primaryKey(),
  proposalCode: text('proposal_code').notNull().unique(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  portalScope: text('portal_scope').notNull().default('eemp'), // eemp | tenant | client_portal
  recordType: text('record_type').notNull().default('proposal'), // proposal | offer_response | quotation
  title: text('title').notNull(),
  clientName: text('client_name').notNull(),
  clientCompany: text('client_company').notNull(),
  clientEmail: text('client_email').notNull().default(''),
  clientWhatsapp: text('client_whatsapp').notNull().default(''),
  currency: text('currency').notNull().default('USD'),
  executiveSummaryEn: text('executive_summary_en').notNull().default(''),
  executiveSummaryAr: text('executive_summary_ar').notNull().default(''),
  scopeDeliverablesJson: text('scope_deliverables_json').notNull().default('[]'),
  lineItemsJson: text('line_items_json').notNull().default('[]'),
  subtotalAmount: doublePrecision('subtotal_amount').notNull().default(0),
  discountPercent: doublePrecision('discount_percent').notNull().default(0),
  taxPercent: doublePrecision('tax_percent').notNull().default(0),
  totalAmount: doublePrecision('total_amount').notNull().default(0),
  validUntil: text('valid_until').notNull().default(''),
  paymentTerms: text('payment_terms').notNull().default('50% deposit upon approval, 50% upon delivery'),
  status: text('status').notNull().default('draft'), // draft | sent | negotiating | accepted | contracted | declined
  sharedViaEmailAt: timestamp('shared_via_email_at'),
  sharedViaWhatsappAt: timestamp('shared_via_whatsapp_at'),
  createdBy: text('created_by').notNull().default('EEMP Growth Desk'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 9. In-App RFP Chat Messages (with PDF, Pictures, Live Camera, Document Scanner & Contract Cards)
export const eempRfpMessages = pgTable('eemp_rfp_messages', {
  id: serial('id').primaryKey(),
  proposalId: integer('proposal_id')
    .references(() => eempProposals.id, { onDelete: 'cascade' })
    .notNull(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  senderRole: text('sender_role').notNull().default('eemp_agency'), // eemp_agency | tenant_team | client | ai_assistant | system
  senderName: text('sender_name').notNull(),
  senderEmail: text('sender_email').notNull().default(''),
  body: text('body').notNull(),
  attachmentsJson: text('attachments_json').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. AI-Rich Custom Contracts & Dual-Party E-Signatures Attached to Proposals & RFP Chat
export const eempContracts = pgTable('eemp_contracts', {
  id: serial('id').primaryKey(),
  contractCode: text('contract_code').notNull().unique(),
  proposalId: integer('proposal_id')
    .references(() => eempProposals.id, { onDelete: 'cascade' })
    .notNull(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  titleEn: text('title_en').notNull(),
  titleAr: text('title_ar').notNull().default(''),
  contractType: text('contract_type').notNull().default('Master Marketing Services Agreement'),
  jurisdiction: text('jurisdiction').notNull().default('International Commercial Arbitration / GCC & Yemen'),
  currency: text('currency').notNull().default('USD'),
  totalValue: doublePrecision('total_value').notNull().default(0),
  clausesJson: text('clauses_json').notNull().default('[]'),
  specialTerms: text('special_terms').notNull().default(''),
  status: text('status').notNull().default('draft'), // draft | awaiting_signatures | partially_signed | fully_signed
  agencySignerName: text('agency_signer_name').notNull().default(''),
  agencySignerTitle: text('agency_signer_title').notNull().default(''),
  agencySignatureDataUrl: text('agency_signature_data_url').notNull().default(''),
  agencySignedAt: timestamp('agency_signed_at'),
  clientSignerName: text('client_signer_name').notNull().default(''),
  clientSignerTitle: text('client_signer_title').notNull().default(''),
  clientSignatureDataUrl: text('client_signature_data_url').notNull().default(''),
  clientSignedAt: timestamp('client_signed_at'),
  verificationHash: text('verification_hash').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 11. Contact Details & Google Maps Locations (EEMP HQ, Tenant Offices, Client Portals)
export const eempLocations = pgTable('eemp_locations', {
  id: serial('id').primaryKey(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  portalScope: text('portal_scope').notNull().default('eemp'), // eemp | tenant | client_portal
  branchNameEn: text('branch_name_en').notNull(),
  branchNameAr: text('branch_name_ar').notNull().default(''),
  roleLabel: text('role_label').notNull().default('Headquarters'),
  addressLine: text('address_line').notNull(),
  city: text('city').notNull(),
  country: text('country').notNull(),
  phone: text('phone').notNull().default(''),
  whatsapp: text('whatsapp').notNull().default(''),
  email: text('email').notNull().default(''),
  workingHours: text('working_hours').notNull().default('Sun–Thu · 09:00–18:00'),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  placeId: text('place_id').notNull().default(''),
  isPrimary: boolean('is_primary').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 12. UI Visitors & Viewers Analyzer (EEMP Platform & Per-Tenant Traffic Telemetry)
export const eempVisitorEvents = pgTable('eemp_visitor_events', {
  id: serial('id').primaryKey(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  sessionId: text('session_id').notNull(),
  pageView: text('page_view').notNull(),
  visitorType: text('visitor_type').notNull().default('public_visitor'), // public_visitor | client_portal | tenant_member | admin
  deviceType: text('device_type').notNull().default('desktop'), // desktop | mobile | tablet
  country: text('country').notNull().default('Yemen'),
  city: text('city').notNull().default("Sana'a"),
  referrer: text('referrer').notNull().default('direct'),
  locale: text('locale').notNull().default('en'),
  durationSec: integer('duration_sec').notNull().default(45),
  converted: boolean('converted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 13. Immutable History & Activity Records System (EEMP Platform & Per-Tenant)
export const eempHistoryRecords = pgTable('eemp_history_records', {
  id: serial('id').primaryKey(),
  recordCode: text('record_code').notNull().unique(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  module: text('module').notNull().default('platform'),
  actionType: text('action_type').notNull().default('update'), // create | update | delete | generate | export | backup | restore | auth | share
  entityType: text('entity_type').notNull().default('record'),
  entityId: text('entity_id').notNull().default(''),
  title: text('title').notNull(),
  summary: text('summary').notNull().default(''),
  actorName: text('actor_name').notNull().default('EEMP System'),
  actorEmail: text('actor_email').notNull().default(''),
  actorRole: text('actor_role').notNull().default('admin'),
  severity: text('severity').notNull().default('info'), // info | warning | critical
  snapshotJson: text('snapshot_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 14. Automatic & Manual Backup Snapshots with 7-Day (1-Week) Auto-Cleaner
export const eempBackups = pgTable('eemp_backups', {
  id: serial('id').primaryKey(),
  backupCode: text('backup_code').notNull().unique(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  backupType: text('backup_type').notNull().default('manual'), // auto_scheduled | manual | pre_restore
  label: text('label').notNull(),
  tablesIncludedJson: text('tables_included_json').notNull().default('[]'),
  recordCountsJson: text('record_counts_json').notNull().default('{}'),
  sizeBytes: integer('size_bytes').notNull().default(0),
  checksumSha256: text('checksum_sha256').notNull().default(''),
  payloadJson: text('payload_json').notNull().default('{}'),
  status: text('status').notNull().default('active'), // active | restored
  createdBy: text('created_by').notNull().default('EEMP Scheduler'),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 15. Per-Scope Backup Policy & 1-Week Retention Scheduler State
export const eempBackupPolicies = pgTable('eemp_backup_policies', {
  id: serial('id').primaryKey(),
  tenantSlug: text('tenant_slug').notNull().unique(),
  autoEnabled: boolean('auto_enabled').notNull().default(true),
  intervalHours: integer('interval_hours').notNull().default(24),
  retentionDays: integer('retention_days').notNull().default(7),
  lastAutoBackupAt: timestamp('last_auto_backup_at'),
  lastCleanupAt: timestamp('last_cleanup_at'),
  lastPurgedCount: integer('last_purged_count').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 16. Rich Ready AI Templates Library per Generator (EEMP & Per-Tenant)
export const eempAiTemplates = pgTable('eemp_ai_templates', {
  id: serial('id').primaryKey(),
  templateCode: text('template_code').notNull().unique(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  generatorType: text('generator_type').notNull(), // brand | marketing_plan | media_package | graphic | campaigns_ads | proposal_contract
  sector: text('sector').notNull().default('General Business'),
  titleEn: text('title_en').notNull(),
  titleAr: text('title_ar').notNull(),
  descriptionEn: text('description_en').notNull().default(''),
  descriptionAr: text('description_ar').notNull().default(''),
  promptPresetEn: text('prompt_preset_en').notNull(),
  promptPresetAr: text('prompt_preset_ar').notNull(),
  configJson: text('config_json').notNull().default('{}'),
  tagsJson: text('tags_json').notNull().default('[]'),
  usageCount: integer('usage_count').notNull().default(0),
  isFeatured: boolean('is_featured').notNull().default(false),
  isSystem: boolean('is_system').notNull().default(true),
  createdBy: text('created_by').notNull().default('EEMP Studio'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 17. End-to-End Omni-Channel Content Calendar & Publishing Queue
export const eempContentCalendar = pgTable('eemp_content_calendar', {
  id: serial('id').primaryKey(),
  postCode: text('post_code').notNull().unique(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  channel: text('channel').notNull().default('instagram'), // instagram | tiktok | linkedin | x | youtube | whatsapp | email | blog_seo
  campaignName: text('campaign_name').notNull().default('Always-On Growth'),
  titleEn: text('title_en').notNull(),
  titleAr: text('title_ar').notNull().default(''),
  captionEn: text('caption_en').notNull().default(''),
  captionAr: text('caption_ar').notNull().default(''),
  mediaPrompt: text('media_prompt').notNull().default(''),
  utmLink: text('utm_link').notNull().default(''),
  scheduledAt: timestamp('scheduled_at').defaultNow().notNull(),
  status: text('status').notNull().default('draft'), // draft | in_review | approved | scheduled | published
  approvalBy: text('approval_by').notNull().default(''),
  engagementScore: integer('engagement_score').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 18. Marketing Automation & Customer Journey Workflows
export const eempAutomationWorkflows = pgTable('eemp_automation_workflows', {
  id: serial('id').primaryKey(),
  workflowCode: text('workflow_code').notNull().unique(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull().default(''),
  triggerEvent: text('trigger_event').notNull().default('new_lead_captured'),
  audienceSegment: text('audience_segment').notNull().default('All Active Leads'),
  stepsJson: text('steps_json').notNull().default('[]'),
  channelMix: text('channel_mix').notNull().default('WhatsApp + Email'),
  status: text('status').notNull().default('active'), // active | paused | draft
  runsCount: integer('runs_count').notNull().default(0),
  conversionsCount: integer('conversions_count').notNull().default(0),
  revenueAttributedUsd: doublePrecision('revenue_attributed_usd').notNull().default(0),
  lastRunAt: timestamp('last_run_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 19. Competitor Intelligence, ICP Personas & SEO/GEO Opportunity Radar
export const eempMarketIntel = pgTable('eemp_market_intel', {
  id: serial('id').primaryKey(),
  intelCode: text('intel_code').notNull().unique(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  intelType: text('intel_type').notNull().default('competitor'), // competitor | persona | seo_geo_gap
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull().default(''),
  domainUrl: text('domain_url').notNull().default(''),
  summaryEn: text('summary_en').notNull().default(''),
  summaryAr: text('summary_ar').notNull().default(''),
  strengthScore: integer('strength_score').notNull().default(75),
  opportunitiesJson: text('opportunities_json').notNull().default('[]'),
  keywordsJson: text('keywords_json').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 20. A/B Split Experiments & Conversion Optimization Lab
export const eempMarketingExperiments = pgTable('eemp_marketing_experiments', {
  id: serial('id').primaryKey(),
  expCode: text('exp_code').notNull().unique(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull().default(''),
  channel: text('channel').notNull().default('meta_ads'),
  hypothesisEn: text('hypothesis_en').notNull().default(''),
  hypothesisAr: text('hypothesis_ar').notNull().default(''),
  variantALabel: text('variant_a_label').notNull().default('Control A'),
  variantBLabel: text('variant_b_label').notNull().default('Challenger B'),
  variantAConversionPct: doublePrecision('variant_a_conversion_pct').notNull().default(2.4),
  variantBConversionPct: doublePrecision('variant_b_conversion_pct').notNull().default(3.8),
  spendUsd: doublePrecision('spend_usd').notNull().default(0),
  revenueUsd: doublePrecision('revenue_usd').notNull().default(0),
  status: text('status').notNull().default('running'), // running | winner_a | winner_b | paused
  winnerNotes: text('winner_notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 21. Multi-Touch Channel Revenue Attribution & ROAS Ledger
export const eempChannelAttribution = pgTable('eemp_channel_attribution', {
  id: serial('id').primaryKey(),
  tenantSlug: text('tenant_slug').notNull().default('_platform'),
  periodMonth: text('period_month').notNull().default('2026-12'),
  channel: text('channel').notNull(), // meta_ads | google_search | tiktok_ads | whatsapp_crm | email_automation | organic_seo | direct_referral
  spendUsd: doublePrecision('spend_usd').notNull().default(0),
  impressions: integer('impressions').notNull().default(0),
  clicks: integer('clicks').notNull().default(0),
  leads: integer('leads').notNull().default(0),
  dealsWon: integer('deals_won').notNull().default(0),
  revenueUsd: doublePrecision('revenue_usd').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 22. Universal Enterprise ID Engine Sequences (TNT, CUS, REQ, PRP, PRC, OPR, CRT, GEN, CNT)
export const eempIdSequences = pgTable('eemp_id_sequences', {
  id: serial('id').primaryKey(),
  entityType: text('entity_type').notNull().unique(), // tenant | client | request | proposal | process | operation | creation | generation | contract
  prefix: text('prefix').notNull(), // TNT | CUS | REQ | PRP | PRC | OPR | CRT | GEN | CNT
  lastNumber: integer('last_number').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 23. Universal ID Master Registry & Full Control Panel per Item / Process / Operation / Generation
export const eempIdRegistry = pgTable('eemp_id_registry', {
  id: serial('id').primaryKey(),
  entityId: text('entity_id').notNull().unique(), // e.g., CUS-2026-0001, REQ-2026-0001, OPR-2026-0001
  entityType: text('entity_type').notNull(), // tenant | client | request | proposal | process | operation | creation | generation | contract
  tenantSlug: text('tenant_slug').notNull().default('_platform'), // '_platform' | 'direct_customer' | tenant slug
  parentEntityId: text('parent_entity_id').notNull().default(''),
  titleEn: text('title_en').notNull(),
  titleAr: text('title_ar').notNull().default(''),
  ownerName: text('owner_name').notNull().default('EEMP Operations'),
  ownerEmail: text('owner_email').notNull().default(''),
  priority: text('priority').notNull().default('normal'), // low | normal | high | critical
  lifecycleStatus: text('lifecycle_status').notNull().default('active'), // active | in_progress | on_hold | completed | archived | cancelled
  stageLabel: text('stage_label').notNull().default('Initialized'),
  notes: text('notes').notNull().default(''),
  metadataJson: text('metadata_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 24. Direct Marketing Customers (No SaaS / No Tenant Registration Required)
export const eempDirectCustomers = pgTable('eemp_direct_customers', {
  id: serial('id').primaryKey(),
  customerId: text('customer_id').notNull().unique(), // CUS-2026-0001
  accessCode: text('access_code').notNull(), // Direct customer tracking PIN/code
  companyName: text('company_name').notNull(),
  contactName: text('contact_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  whatsapp: text('whatsapp').notNull().default(''),
  industry: text('industry').notNull().default('General Commercial'),
  countryCity: text('country_city').notNull().default(''),
  websiteUrl: text('website_url').notNull().default(''),
  status: text('status').notNull().default('active'), // active | archived | cancelled
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 25. Direct Marketing Price Offer Requests & EEMP Agency Proposals (Many Requests per Same Customer ID)
export const eempDirectPriceRequests = pgTable('eemp_direct_price_requests', {
  id: serial('id').primaryKey(),
  requestId: text('request_id').notNull().unique(), // REQ-2026-0001
  customerId: text('customer_id').notNull(), // CUS-2026-0001 (same customer can own many requests)
  operationId: text('operation_id').notNull().default(''), // OPR-2026-0001
  proposalId: text('proposal_id').notNull().default(''), // PRP-2026-0001 once EEMP responds
  projectTitle: text('project_title').notNull(),
  serviceCategoriesJson: text('service_categories_json').notNull().default('[]'),
  requirementsBrief: text('requirements_brief').notNull().default(''),
  targetAudience: text('target_audience').notNull().default(''),
  budgetRange: text('budget_range').notNull().default('$2,000 - $5,000'),
  currency: text('currency').notNull().default('USD'),
  deadlineDate: text('deadline_date').notNull().default(''),
  status: text('status').notNull().default('submitted'), // submitted | reviewing | proposal_submitted | negotiating | accepted | archived | cancelled
  // EEMP Agency Direct Proposal Response Fields
  proposalTitleEn: text('proposal_title_en').notNull().default(''),
  proposalTitleAr: text('proposal_title_ar').notNull().default(''),
  proposalSummaryEn: text('proposal_summary_en').notNull().default(''),
  proposalSummaryAr: text('proposal_summary_ar').notNull().default(''),
  proposalLineItemsJson: text('proposal_line_items_json').notNull().default('[]'),
  proposalDeliverablesJson: text('proposal_deliverables_json').notNull().default('[]'),
  proposalSubtotal: doublePrecision('proposal_subtotal').notNull().default(0),
  proposalDiscount: doublePrecision('proposal_discount').notNull().default(0),
  proposalTax: doublePrecision('proposal_tax').notNull().default(0),
  proposalTotal: doublePrecision('proposal_total').notNull().default(0),
  proposalValidUntil: text('proposal_valid_until').notNull().default(''),
  proposalSubmittedAt: timestamp('proposal_submitted_at'),
  customerDecisionNotes: text('customer_decision_notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 26. Direct Customer In-App Chat (Supports BOTH Customer-General Chat AND Request-Specific Chat per Same Customer ID)
export const eempDirectChatMessages = pgTable('eemp_direct_chat_messages', {
  id: serial('id').primaryKey(),
  messageId: text('message_id').notNull().unique(),
  customerId: text('customer_id').notNull(), // CUS-2026-0001
  requestId: text('request_id').notNull().default(''), // '' for customer_general, 'REQ-...' for request_specific
  chatScope: text('chat_scope').notNull().default('request_specific'), // customer_general | request_specific
  senderRole: text('sender_role').notNull().default('customer'), // customer | eemp_agency | ai_assistant | system
  senderName: text('sender_name').notNull(),
  messageText: text('message_text').notNull().default(''),
  attachmentsJson: text('attachments_json').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});



