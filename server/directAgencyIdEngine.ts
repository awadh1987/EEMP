import type { Express, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { optionalAuth, type AuthRequest } from '../src/middleware/auth.ts';
import {
  deleteDirectPriceRequest,
  deleteUniversalIdRecord,
  getDirectAgencySnapshot,
  getDirectChatMessages,
  getUniversalIdRegistrySnapshot,
  lookupDirectCustomerByCodeOrEmail,
  postDirectChatMessage,
  registerUniversalIdRecord,
  submitDirectPriceOfferRequest,
  submitEempProposalForDirectRequest,
  updateDirectCustomer,
  updateDirectPriceRequest,
  updateUniversalIdRecord,
} from '../src/db/directAgencyIdRepo.ts';
import type {
  DirectChatAttachment,
  DirectCustomerStatus,
  DirectProposalLineItem,
  DirectRequestStatus,
  UniversalIdEntityType,
  UniversalLifecycleStatus,
  UniversalPriority,
} from '../src/types/directAgencyIdEngine.ts';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    timeout: 120_000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const MODEL_FAST = 'gemini-4-hydrogen';

const VALID_ENTITY_TYPES = new Set<UniversalIdEntityType>([
  'tenant',
  'client',
  'request',
  'proposal',
  'process',
  'operation',
  'creation',
  'generation',
  'contract',
]);

const VALID_LIFECYCLE_STATUSES = new Set<UniversalLifecycleStatus>([
  'active',
  'in_progress',
  'on_hold',
  'completed',
  'archived',
  'cancelled',
]);

const VALID_PRIORITIES = new Set<UniversalPriority>(['low', 'normal', 'high', 'critical']);
const VALID_CUST_STATUSES = new Set<DirectCustomerStatus>(['active', 'archived', 'cancelled']);
const VALID_REQ_STATUSES = new Set<DirectRequestStatus>([
  'submitted',
  'reviewing',
  'proposal_submitted',
  'negotiating',
  'accepted',
  'archived',
  'cancelled',
]);
const VALID_CURRENCIES = new Set(['USD', 'SAR', 'AED', 'YER']);
const VALID_SENDER_ROLES = new Set(['customer', 'eemp_agency', 'ai_assistant', 'system']);

const ALLOWED_DATA_PREFIXES = [
  'data:image/png;base64,',
  'data:image/jpeg;base64,',
  'data:image/jpg;base64,',
  'data:image/webp;base64,',
  'data:application/pdf;base64,',
];

function cleanText(value: unknown, maxLen = 600): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function parsePositiveId(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function cleanCode(value: unknown): string {
  const s = cleanText(value, 60).toUpperCase();
  if (!s) return '';
  if (!/^[A-Z0-9_-]{2,48}$/.test(s)) return '';
  return s;
}

function sanitizeHttpUrl(value: unknown): string {
  const raw = cleanText(value, 400);
  if (!raw) return '';
  try {
    const u = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.toString();
  } catch {
    return '';
  }
}

function sanitizeAttachments(raw: unknown): DirectChatAttachment[] {
  if (!Array.isArray(raw)) return [];
  const safe: DirectChatAttachment[] = [];
  for (const item of raw.slice(0, 4)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const dataUrl = typeof obj.dataUrl === 'string' ? obj.dataUrl.trim() : '';
    if (!ALLOWED_DATA_PREFIXES.some((p) => dataUrl.startsWith(p))) continue;
    if (dataUrl.length > 5_000_000) continue; // ~3.5MB max per attachment
    safe.push({
      id: cleanText(obj.id, 60) || `att-${safe.length + 1}`,
      name: cleanText(obj.name, 140) || 'attachment',
      mimeType: cleanText(obj.mimeType, 80) || 'application/octet-stream',
      dataUrl,
      sizeBytes: typeof obj.sizeBytes === 'number' ? obj.sizeBytes : dataUrl.length,
    });
  }
  return safe;
}

export function registerDirectAgencyIdRoutes(app: Express): void {
  // =========================================================================
  // 1. DIRECT MARKETING CUSTOMERS & PRICE OFFER REQUESTS (NON-SAAS / DIRECT)
  // =========================================================================

  app.get('/api/direct/overview', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const customerId = req.query.customerId ? cleanCode(req.query.customerId) : undefined;
      const tenantSlug = req.query.tenantSlug ? cleanText(req.query.tenantSlug, 80) : undefined;
      if (req.query.customerId && !customerId) {
        res.status(400).json({ error: 'Invalid customerId format.' });
        return;
      }
      const snapshot = await getDirectAgencySnapshot(customerId, tenantSlug);
      res.json(snapshot);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to load direct agency overview.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/direct/lookup', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const query = cleanText(req.query.query, 160);
      if (!query) {
        res.status(400).json({ error: 'Provide Customer ID, Access Code, or Email.' });
        return;
      }
      const result = await lookupDirectCustomerByCodeOrEmail(query);
      if (!result) {
        res.status(404).json({ error: 'No direct customer found matching that ID, access code, or email.' });
        return;
      }
      res.json(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Lookup failed.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/direct/requests', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const existingCustomerId = cleanCode(req.body?.existingCustomerId);
      const companyName = cleanText(req.body?.companyName, 180);
      const contactName = cleanText(req.body?.contactName, 140);
      const email = cleanText(req.body?.email, 180);
      const projectTitle = cleanText(req.body?.projectTitle, 220);
      const requirementsBrief = cleanText(req.body?.requirementsBrief, 3000);

      if (!projectTitle || !requirementsBrief) {
        res.status(400).json({ error: 'projectTitle and requirementsBrief are required.' });
        return;
      }
      if (!existingCustomerId && (!companyName || !contactName || !email || !email.includes('@'))) {
        res.status(400).json({
          error: 'New direct customers must provide companyName, contactName, and a valid email (or supply an existingCustomerId).',
        });
        return;
      }

      const currencyRaw = cleanText(req.body?.currency, 10).toUpperCase() || 'USD';
      const currency = (VALID_CURRENCIES.has(currencyRaw) ? currencyRaw : 'USD') as
        | 'USD'
        | 'SAR'
        | 'AED'
        | 'YER';

      const serviceCategories = Array.isArray(req.body?.serviceCategories)
        ? req.body.serviceCategories.map((s: unknown) => cleanText(s, 80)).filter(Boolean).slice(0, 12)
        : [];

      const created = await submitDirectPriceOfferRequest({
        existingCustomerId: existingCustomerId || undefined,
        tenantSlug: cleanText(req.body?.tenantSlug, 80) || '_platform',
        tenantName: cleanText(req.body?.tenantName, 140) || 'EEMP',
        companyName: companyName || 'Direct Customer',
        contactName: contactName || 'Client Contact',
        email,
        phone: cleanText(req.body?.phone, 60),
        whatsapp: cleanText(req.body?.whatsapp, 60),
        industry: cleanText(req.body?.industry, 120) || 'General Commercial',
        countryCity: cleanText(req.body?.countryCity, 120),
        websiteUrl: sanitizeHttpUrl(req.body?.websiteUrl),
        projectTitle,
        serviceCategories: serviceCategories.length ? serviceCategories : ['Full Marketing Package'],
        requirementsBrief,
        targetAudience: cleanText(req.body?.targetAudience, 300),
        budgetRange: cleanText(req.body?.budgetRange, 100) || '$2,000 - $5,000',
        currency,
        deadlineDate: cleanText(req.body?.deadlineDate, 40),
      });

      res.status(201).json(created);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to submit direct price offer request.';
      res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/direct/requests/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid request record id.' });
        return;
      }
      const status = req.body?.status ? (cleanText(req.body.status, 40) as DirectRequestStatus) : undefined;
      if (status && !VALID_REQ_STATUSES.has(status)) {
        res.status(400).json({ error: 'Invalid request status.' });
        return;
      }
      const updated = await updateDirectPriceRequest(id, {
        projectTitle: req.body?.projectTitle !== undefined ? cleanText(req.body.projectTitle, 220) : undefined,
        requirementsBrief:
          req.body?.requirementsBrief !== undefined ? cleanText(req.body.requirementsBrief, 3000) : undefined,
        budgetRange: req.body?.budgetRange !== undefined ? cleanText(req.body.budgetRange, 100) : undefined,
        deadlineDate: req.body?.deadlineDate !== undefined ? cleanText(req.body.deadlineDate, 40) : undefined,
        status,
        customerDecisionNotes:
          req.body?.customerDecisionNotes !== undefined
            ? cleanText(req.body.customerDecisionNotes, 1000)
            : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: 'Direct price request not found.' });
        return;
      }
      res.json({ request: updated });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update direct request.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/direct/requests/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid request id.' });
        return;
      }
      const ok = await deleteDirectPriceRequest(id);
      if (!ok) {
        res.status(404).json({ error: 'Direct price request not found.' });
        return;
      }
      res.json({ deleted: true, id });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to delete direct request.';
      res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/direct/customers/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid customer record id.' });
        return;
      }
      const status = req.body?.status ? (cleanText(req.body.status, 30) as DirectCustomerStatus) : undefined;
      if (status && !VALID_CUST_STATUSES.has(status)) {
        res.status(400).json({ error: 'Invalid customer status.' });
        return;
      }
      const updated = await updateDirectCustomer(id, {
        companyName: req.body?.companyName !== undefined ? cleanText(req.body.companyName, 180) : undefined,
        contactName: req.body?.contactName !== undefined ? cleanText(req.body.contactName, 140) : undefined,
        email: req.body?.email !== undefined ? cleanText(req.body.email, 180) : undefined,
        phone: req.body?.phone !== undefined ? cleanText(req.body.phone, 60) : undefined,
        whatsapp: req.body?.whatsapp !== undefined ? cleanText(req.body.whatsapp, 60) : undefined,
        industry: req.body?.industry !== undefined ? cleanText(req.body.industry, 120) : undefined,
        status,
        notes: req.body?.notes !== undefined ? cleanText(req.body.notes, 1000) : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: 'Direct customer not found.' });
        return;
      }
      res.json({ customer: updated });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update direct customer.';
      res.status(500).json({ error: msg });
    }
  });

  // Submit EEMP Official Proposal directly to a Direct Customer's Price Offer Request
  app.post('/api/direct/requests/:requestId/proposal', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const requestId = cleanCode(req.params.requestId);
      if (!requestId) {
        res.status(400).json({ error: 'Invalid requestId.' });
        return;
      }
      const proposalTitleEn = cleanText(req.body?.proposalTitleEn, 240);
      const proposalSummaryEn = cleanText(req.body?.proposalSummaryEn, 3000);
      if (!proposalTitleEn || !proposalSummaryEn) {
        res.status(400).json({ error: 'proposalTitleEn and proposalSummaryEn are required.' });
        return;
      }

      const rawItems = Array.isArray(req.body?.proposalLineItems) ? req.body.proposalLineItems : [];
      const proposalLineItems: DirectProposalLineItem[] = rawItems
        .slice(0, 20)
        .map((it: Record<string, unknown>, idx: number) => {
          const qty = Math.max(1, Number(it.quantity || 1));
          const unitPrice = Math.max(0, Number(it.unitPrice || 0));
          return {
            id: cleanText(it.id, 40) || `li-${idx + 1}`,
            titleEn: cleanText(it.titleEn, 200) || `Marketing Deliverable ${idx + 1}`,
            titleAr: cleanText(it.titleAr, 200) || cleanText(it.titleEn, 200) || `بند تسويقي ${idx + 1}`,
            quantity: qty,
            unitPrice,
            total: Number((qty * unitPrice).toFixed(2)),
          };
        });

      if (proposalLineItems.length === 0) {
        res.status(400).json({ error: 'At least one pricing line item is required.' });
        return;
      }

      const proposalDeliverables = Array.isArray(req.body?.proposalDeliverables)
        ? req.body.proposalDeliverables.map((d: unknown) => cleanText(d, 240)).filter(Boolean).slice(0, 15)
        : [];

      const currencyRaw = cleanText(req.body?.currency, 10).toUpperCase() || 'USD';
      const currency = (VALID_CURRENCIES.has(currencyRaw) ? currencyRaw : 'USD') as
        | 'USD'
        | 'SAR'
        | 'AED'
        | 'YER';

      const updated = await submitEempProposalForDirectRequest(requestId, {
        proposalTitleEn,
        proposalTitleAr: cleanText(req.body?.proposalTitleAr, 240) || proposalTitleEn,
        proposalSummaryEn,
        proposalSummaryAr: cleanText(req.body?.proposalSummaryAr, 3000) || proposalSummaryEn,
        proposalLineItems,
        proposalDeliverables,
        proposalDiscount: Math.max(0, Number(req.body?.proposalDiscount || 0)),
        proposalTax: Math.max(0, Number(req.body?.proposalTax || 0)),
        proposalValidUntil: cleanText(req.body?.proposalValidUntil, 40) || '2027-01-31',
        currency,
        submittedBy: req.user?.email || cleanText(req.body?.submittedBy, 120) || 'EEMP Agency Desk',
      });

      if (!updated) {
        res.status(404).json({ error: 'Direct price request not found.' });
        return;
      }
      res.json({ request: updated });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to submit proposal.';
      res.status(500).json({ error: msg });
    }
  });

  // AI Draft Proposal for Direct Customer Price Offer Request
  app.post('/api/direct/requests/:requestId/ai-draft-proposal', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const requestId = cleanCode(req.params.requestId);
      if (!requestId) {
        res.status(400).json({ error: 'Invalid requestId.' });
        return;
      }
      const snapshot = await getDirectAgencySnapshot();
      const targetReq = snapshot.requests.find((r) => r.requestId === requestId);
      if (!targetReq) {
        res.status(404).json({ error: 'Direct price request not found.' });
        return;
      }
      const customer = snapshot.customers.find((c) => c.customerId === targetReq.customerId);

      const schema = {
        type: 'object',
        properties: {
          proposalTitleEn: { type: 'string' },
          proposalTitleAr: { type: 'string' },
          proposalSummaryEn: { type: 'string' },
          proposalSummaryAr: { type: 'string' },
          proposalLineItems: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                titleEn: { type: 'string' },
                titleAr: { type: 'string' },
                quantity: { type: 'integer' },
                unitPrice: { type: 'number' },
              },
              required: ['titleEn', 'titleAr', 'quantity', 'unitPrice'],
            },
          },
          proposalDeliverables: { type: 'array', items: { type: 'string' } },
          proposalDiscount: { type: 'number' },
        },
        required: [
          'proposalTitleEn',
          'proposalTitleAr',
          'proposalSummaryEn',
          'proposalSummaryAr',
          'proposalLineItems',
          'proposalDeliverables',
          'proposalDiscount',
        ],
      };

      let draft: {
        proposalTitleEn: string;
        proposalTitleAr: string;
        proposalSummaryEn: string;
        proposalSummaryAr: string;
        proposalLineItems: Array<{ titleEn: string; titleAr: string; quantity: number; unitPrice: number }>;
        proposalDeliverables: string[];
        proposalDiscount: number;
      };

      try {
        const interaction = await ai.interactions.create({
          model: MODEL_FAST,
          system_instruction:
            'You are a Senior Agency Account Director at End-to-End Marketing Platform (EEMP). Draft a persuasive, commercial, itemized bilingual (EN/AR) direct-service marketing proposal & quotation for a non-SaaS direct client. Keep pricing realistic within the client budget range.',
          input: JSON.stringify({
            companyName: customer?.companyName || 'Direct Client',
            industry: customer?.industry || 'Commercial',
            projectTitle: targetReq.projectTitle,
            services: targetReq.serviceCategories,
            brief: targetReq.requirementsBrief,
            targetAudience: targetReq.targetAudience,
            budgetRange: targetReq.budgetRange,
            currency: targetReq.currency,
          }),
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema,
          },
          store: false,
        });
        const text = interaction.output_text?.trim();
        if (!text) throw new Error('Empty AI draft');
        draft = JSON.parse(text);
      } catch {
        draft = {
          proposalTitleEn: `EEMP Turnkey Proposal: ${targetReq.projectTitle}`,
          proposalTitleAr: `عرض EEMP المتكامل: ${targetReq.projectTitle}`,
          proposalSummaryEn: `Dedicated end-to-end agency delivery by End-to-End Marketing Platform for ${customer?.companyName || 'your company'} covering strategy, bilingual creatives, campaign launch, and measurable ROI reporting—no SaaS subscription required.`,
          proposalSummaryAr: `تنفيذ تسويقي متكامل ومباشر من استوديو EEMP لصالح ${customer?.companyName || 'شركتكم'} يشمل الاستراتيجية والتصاميم ثنائية اللغة وإطلاق الحملات وتقارير العائد دون الحاجة لأي اشتراك SaaS.`,
          proposalLineItems: [
            {
              titleEn: 'Strategy, Positioning & Bilingual Campaign Blueprint',
              titleAr: 'الاستراتيجية وخطة الحملة التسويقية ثنائية اللغة',
              quantity: 1,
              unitPrice: 950,
            },
            {
              titleEn: 'Creative Production Pack (2K Posters, Reels & Copywriting)',
              titleAr: 'حزمة الإنتاج الإبداعي (تصاميم 2K وفيديوهات ومحتوى)',
              quantity: 1,
              unitPrice: 1450,
            },
            {
              titleEn: 'Multi-Channel Paid Media & WhatsApp Conversion Setup',
              titleAr: 'إطلاق الحملات المدفوعة وإعداد التحويل عبر واتساب',
              quantity: 1,
              unitPrice: 1100,
            },
          ],
          proposalDeliverables: [
            'Bilingual creative assets & master print/social files',
            'Managed campaign setup & weekly performance dashboard',
            'Direct account manager via EEMP in-app chat & WhatsApp',
          ],
          proposalDiscount: 250,
        };
      }

      // Register this AI generation inside the Universal ID Engine!
      await registerUniversalIdRecord({
        entityType: 'generation',
        tenantSlug: 'direct_customer',
        parentEntityId: targetReq.requestId,
        titleEn: `AI Proposal Draft for ${targetReq.requestId}`,
        titleAr: `توليد ذكي لمسودة العرض ${targetReq.requestId}`,
        ownerName: 'EEMP AI Proposal Architect',
        priority: 'normal',
        lifecycleStatus: 'completed',
        stageLabel: 'Draft Ready for Review',
      });

      const normalizedItems: DirectProposalLineItem[] = (draft.proposalLineItems || []).map((it, idx) => ({
        id: `ai-li-${idx + 1}`,
        titleEn: it.titleEn,
        titleAr: it.titleAr,
        quantity: Math.max(1, Number(it.quantity || 1)),
        unitPrice: Math.max(0, Number(it.unitPrice || 0)),
        total: Number((Math.max(1, Number(it.quantity || 1)) * Math.max(0, Number(it.unitPrice || 0))).toFixed(2)),
      }));

      res.json({
        draft: {
          ...draft,
          proposalLineItems: normalizedItems,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to AI-draft proposal.';
      res.status(500).json({ error: msg });
    }
  });

  // =========================================================================
  // 2. DUAL-SCOPE DIRECT IN-APP CHAT (PER CUSTOMER & PER REQUEST)
  // =========================================================================

  app.get('/api/direct/chat', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const customerId = cleanCode(req.query.customerId);
      if (!customerId) {
        res.status(400).json({ error: 'Valid customerId is required.' });
        return;
      }
      const chatScope =
        req.query.chatScope === 'customer_general' ? 'customer_general' : 'request_specific';
      const requestId = chatScope === 'request_specific' ? cleanCode(req.query.requestId) : '';
      if (chatScope === 'request_specific' && !requestId) {
        res.status(400).json({ error: 'requestId is required for request_specific chat.' });
        return;
      }
      const messages = await getDirectChatMessages({ customerId, chatScope, requestId });
      res.json({ messages });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to load chat messages.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/direct/chat', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const customerId = cleanCode(req.body?.customerId);
      if (!customerId) {
        res.status(400).json({ error: 'Valid customerId is required.' });
        return;
      }
      const chatScope =
        req.body?.chatScope === 'customer_general' ? 'customer_general' : 'request_specific';
      const requestId = chatScope === 'request_specific' ? cleanCode(req.body?.requestId) : '';
      if (chatScope === 'request_specific' && !requestId) {
        res.status(400).json({ error: 'requestId is required for request_specific chat.' });
        return;
      }

      const senderRoleRaw = cleanText(req.body?.senderRole, 30) || 'customer';
      if (!VALID_SENDER_ROLES.has(senderRoleRaw)) {
        res.status(400).json({ error: 'Invalid senderRole.' });
        return;
      }
      const messageText = cleanText(req.body?.messageText, 3000);
      const attachments = sanitizeAttachments(req.body?.attachments);
      if (!messageText && attachments.length === 0) {
        res.status(400).json({ error: 'Provide messageText or at least one valid attachment.' });
        return;
      }

      const message = await postDirectChatMessage({
        customerId,
        chatScope,
        requestId,
        senderRole: senderRoleRaw as 'customer' | 'eemp_agency' | 'ai_assistant' | 'system',
        senderName: cleanText(req.body?.senderName, 120) || (senderRoleRaw === 'customer' ? 'Direct Customer' : 'EEMP Team'),
        messageText,
        attachments,
      });

      res.status(201).json({ message });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to post chat message.';
      res.status(500).json({ error: msg });
    }
  });

  // =========================================================================
  // 3. UNIVERSAL ID ENGINE & FULL LIFECYCLE CONTROL PANEL
  // =========================================================================

  app.get('/api/id-engine/registry', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const entityType = cleanText(req.query.entityType, 30) || 'all';
      const status = cleanText(req.query.status, 30) || 'all';
      const search = cleanText(req.query.search, 120);
      const snapshot = await getUniversalIdRegistrySnapshot({ entityType, status, search });
      res.json(snapshot);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to load Universal ID registry.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/id-engine/mint', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const entityType = cleanText(req.body?.entityType, 30) as UniversalIdEntityType;
      if (!VALID_ENTITY_TYPES.has(entityType)) {
        res.status(400).json({ error: 'Invalid entityType.' });
        return;
      }
      const titleEn = cleanText(req.body?.titleEn, 240);
      if (!titleEn) {
        res.status(400).json({ error: 'titleEn is required.' });
        return;
      }
      const priorityRaw = (cleanText(req.body?.priority, 20) || 'normal') as UniversalPriority;
      const priority = VALID_PRIORITIES.has(priorityRaw) ? priorityRaw : 'normal';
      const statusRaw = (cleanText(req.body?.lifecycleStatus, 30) || 'active') as UniversalLifecycleStatus;
      const lifecycleStatus = VALID_LIFECYCLE_STATUSES.has(statusRaw) ? statusRaw : 'active';

      const record = await registerUniversalIdRecord({
        entityType,
        tenantSlug: cleanText(req.body?.tenantSlug, 64) || '_platform',
        parentEntityId: cleanCode(req.body?.parentEntityId),
        titleEn,
        titleAr: cleanText(req.body?.titleAr, 240) || titleEn,
        ownerName: cleanText(req.body?.ownerName, 140) || req.user?.email || 'EEMP Operations',
        ownerEmail: cleanText(req.body?.ownerEmail, 160),
        priority,
        lifecycleStatus,
        stageLabel: cleanText(req.body?.stageLabel, 100) || 'Initialized',
        notes: cleanText(req.body?.notes, 1500),
      });

      res.status(201).json({ record });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to mint enterprise ID.';
      res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/id-engine/registry/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid registry record id.' });
        return;
      }
      const priority = req.body?.priority ? (cleanText(req.body.priority, 20) as UniversalPriority) : undefined;
      if (priority && !VALID_PRIORITIES.has(priority)) {
        res.status(400).json({ error: 'Invalid priority value.' });
        return;
      }
      const lifecycleStatus = req.body?.lifecycleStatus
        ? (cleanText(req.body.lifecycleStatus, 30) as UniversalLifecycleStatus)
        : undefined;
      if (lifecycleStatus && !VALID_LIFECYCLE_STATUSES.has(lifecycleStatus)) {
        res.status(400).json({ error: 'Invalid lifecycleStatus value.' });
        return;
      }

      const updated = await updateUniversalIdRecord(id, {
        titleEn: req.body?.titleEn !== undefined ? cleanText(req.body.titleEn, 240) : undefined,
        titleAr: req.body?.titleAr !== undefined ? cleanText(req.body.titleAr, 240) : undefined,
        ownerName: req.body?.ownerName !== undefined ? cleanText(req.body.ownerName, 140) : undefined,
        ownerEmail: req.body?.ownerEmail !== undefined ? cleanText(req.body.ownerEmail, 160) : undefined,
        priority,
        lifecycleStatus,
        stageLabel: req.body?.stageLabel !== undefined ? cleanText(req.body.stageLabel, 100) : undefined,
        notes: req.body?.notes !== undefined ? cleanText(req.body.notes, 1500) : undefined,
      });

      if (!updated) {
        res.status(404).json({ error: 'ID registry record not found.' });
        return;
      }
      res.json({ record: updated });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update ID registry record.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/id-engine/registry/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid registry record id.' });
        return;
      }
      const removed = await deleteUniversalIdRecord(id);
      if (!removed) {
        res.status(404).json({ error: 'ID registry record not found.' });
        return;
      }
      res.json({ deleted: true, id });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to delete ID registry record.';
      res.status(500).json({ error: msg });
    }
  });
}
