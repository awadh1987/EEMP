import type { Express, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { optionalAuth, type AuthRequest } from '../src/middleware/auth.ts';
import { recordCommMessage } from '../src/db/platformRepo.ts';
import {
  addRfpChatMessage,
  createContractRecord,
  deleteOfficeLocation,
  deleteProposalRecord,
  getDealsAndLocationsSnapshot,
  getProposalById,
  getRfpMessagesForProposal,
  markProposalShared,
  signContractParty,
  updateContractContent,
  upsertOfficeLocation,
  upsertProposalRecord,
} from '../src/db/dealsMapsRepo.ts';
import type {
  ContractClause,
  PortalScope,
  ProposalDeliverable,
  ProposalRecordType,
  ProposalStatus,
  QuotationLineItem,
  RfpChatAttachment,
  RfpSenderRole,
} from '../src/types/dealsMaps';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    timeout: 120_000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const MODEL_FAST = 'gemini-4-hydrogen';
const MODEL_PRO = 'gemini-4-neon';

const VALID_SCOPES = new Set<PortalScope>(['eemp', 'tenant', 'client_portal']);
const VALID_RECORD_TYPES = new Set<ProposalRecordType>(['proposal', 'offer_response', 'quotation']);
const VALID_STATUSES = new Set<ProposalStatus>([
  'draft',
  'sent',
  'negotiating',
  'accepted',
  'contracted',
  'declined',
]);
const VALID_CURRENCIES = new Set(['USD', 'SAR', 'AED', 'YER']);
const VALID_SENDER_ROLES = new Set<RfpSenderRole>([
  'eemp_agency',
  'tenant_team',
  'client',
  'ai_assistant',
  'system',
]);

const ALLOWED_ATTACHMENT_DATA_PREFIXES = [
  'data:image/png;base64,',
  'data:image/jpeg;base64,',
  'data:image/jpg;base64,',
  'data:image/webp;base64,',
  'data:application/pdf;base64,',
];

function sanitizeAttachments(raw: unknown): RfpChatAttachment[] {
  if (!Array.isArray(raw)) return [];
  const safe: RfpChatAttachment[] = [];
  for (const item of raw.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const kind =
      obj.kind === 'pdf' ||
      obj.kind === 'image' ||
      obj.kind === 'camera' ||
      obj.kind === 'scan' ||
      obj.kind === 'contract'
        ? obj.kind
        : 'image';
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 140) : 'attachment';
    const mimeType = typeof obj.mimeType === 'string' ? obj.mimeType.trim().slice(0, 80) : '';
    const dataUrl = typeof obj.dataUrl === 'string' ? obj.dataUrl.trim() : '';

    if (kind !== 'contract') {
      const hasValidPrefix = ALLOWED_ATTACHMENT_DATA_PREFIXES.some((p) =>
        dataUrl.toLowerCase().startsWith(p)
      );
      if (!hasValidPrefix || dataUrl.length > 6_500_000) {
        continue;
      }
    }

    safe.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 64)
          : `att_${Date.now()}_${safe.length}`,
      kind,
      name,
      mimeType,
      sizeBytes: Number.isFinite(Number(obj.sizeBytes)) ? Math.max(0, Number(obj.sizeBytes)) : 0,
      dataUrl: kind === 'contract' ? '' : dataUrl,
      contractId: Number.isFinite(Number(obj.contractId)) ? Number(obj.contractId) : undefined,
      scannedFilter:
        obj.scannedFilter === 'high_contrast' ||
        obj.scannedFilter === 'grayscale' ||
        obj.scannedFilter === 'original'
          ? obj.scannedFilter
          : undefined,
    });
  }
  return safe;
}

function sanitizeLineItems(raw: unknown): QuotationLineItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).map((item, idx) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `li_${idx + 1}`,
      category: typeof obj.category === 'string' ? obj.category.trim().slice(0, 80) : 'Marketing',
      description:
        typeof obj.description === 'string'
          ? obj.description.trim().slice(0, 300)
          : 'Service Item',
      unit: typeof obj.unit === 'string' ? obj.unit.trim().slice(0, 40) : 'Package',
      qty: Math.max(0, Number(obj.qty) || 1),
      unitPrice: Math.max(0, Number(obj.unitPrice) || 0),
      discountPercent: Math.min(100, Math.max(0, Number(obj.discountPercent) || 0)),
    };
  });
}

function sanitizeDeliverables(raw: unknown): ProposalDeliverable[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 20).map((item, idx) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `del_${idx + 1}`,
      titleEn: typeof obj.titleEn === 'string' ? obj.titleEn.trim().slice(0, 240) : '',
      titleAr: typeof obj.titleAr === 'string' ? obj.titleAr.trim().slice(0, 240) : '',
      timeline: typeof obj.timeline === 'string' ? obj.timeline.trim().slice(0, 60) : 'Week 1–2',
    };
  });
}

export function registerDealsMapsRoutes(app: Express): void {
  // 1. Unified Overview (Proposals, RFP Chat Messages, AI Contracts, Google Maps Locations)
  app.get('/api/deals/overview', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug =
        typeof req.query.tenantSlug === 'string' ? req.query.tenantSlug.trim() : undefined;
      const snapshot = await getDealsAndLocationsSnapshot(tenantSlug);
      res.json(snapshot);
    } catch (error: unknown) {
      console.error('[deals/overview] error:', error);
      res.status(500).json({ error: 'Failed to load proposals, contracts, and locations.' });
    }
  });

  // 2. Create or Update Marketing Proposal / Offer Response / Quotation
  app.post('/api/deals/proposals', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number.isFinite(Number(req.body?.id)) ? Number(req.body.id) : undefined;
      const tenantSlug =
        typeof req.body?.tenantSlug === 'string' && req.body.tenantSlug.trim()
          ? req.body.tenantSlug.trim().slice(0, 60)
          : '_platform';
      const portalScope: PortalScope = VALID_SCOPES.has(req.body?.portalScope)
        ? req.body.portalScope
        : tenantSlug === '_platform'
        ? 'eemp'
        : 'tenant';
      const recordType: ProposalRecordType = VALID_RECORD_TYPES.has(req.body?.recordType)
        ? req.body.recordType
        : 'proposal';
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : '';
      const clientName =
        typeof req.body?.clientName === 'string' ? req.body.clientName.trim().slice(0, 140) : '';
      const clientCompany =
        typeof req.body?.clientCompany === 'string'
          ? req.body.clientCompany.trim().slice(0, 160)
          : '';
      const clientEmail =
        typeof req.body?.clientEmail === 'string' ? req.body.clientEmail.trim().slice(0, 160) : '';
      const clientWhatsapp =
        typeof req.body?.clientWhatsapp === 'string'
          ? req.body.clientWhatsapp.trim().slice(0, 40)
          : '';
      const currency = (
        VALID_CURRENCIES.has(req.body?.currency) ? req.body.currency : 'USD'
      ) as 'USD' | 'SAR' | 'AED' | 'YER';
      const status: ProposalStatus = VALID_STATUSES.has(req.body?.status)
        ? req.body.status
        : 'draft';

      if (!title || !clientName || !clientCompany) {
        res.status(400).json({ error: 'Title, client name, and company name are required.' });
        return;
      }

      const lineItems = sanitizeLineItems(req.body?.lineItems);
      const scopeDeliverables = sanitizeDeliverables(req.body?.scopeDeliverables);

      const saved = await upsertProposalRecord({
        id,
        tenantSlug,
        portalScope,
        recordType,
        title,
        clientName,
        clientCompany,
        clientEmail,
        clientWhatsapp,
        currency,
        executiveSummaryEn:
          typeof req.body?.executiveSummaryEn === 'string'
            ? req.body.executiveSummaryEn.trim().slice(0, 2500)
            : '',
        executiveSummaryAr:
          typeof req.body?.executiveSummaryAr === 'string'
            ? req.body.executiveSummaryAr.trim().slice(0, 2500)
            : '',
        scopeDeliverables,
        lineItems,
        discountPercent: Math.min(100, Math.max(0, Number(req.body?.discountPercent) || 0)),
        taxPercent: Math.min(50, Math.max(0, Number(req.body?.taxPercent) || 0)),
        validUntil:
          typeof req.body?.validUntil === 'string' && req.body.validUntil.trim()
            ? req.body.validUntil.trim().slice(0, 30)
            : new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        paymentTerms:
          typeof req.body?.paymentTerms === 'string' && req.body.paymentTerms.trim()
            ? req.body.paymentTerms.trim().slice(0, 300)
            : '50% deposit upon approval, 50% upon delivery',
        status,
        createdBy: req.user?.email || 'EEMP Growth Desk',
      });

      res.json({ proposal: saved });
    } catch (error: unknown) {
      console.error('[deals/proposals] error:', error);
      res.status(500).json({ error: 'Failed to save proposal/quotation.' });
    }
  });

  app.delete('/api/deals/proposals/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid proposal ID.' });
        return;
      }
      const deleted = await deleteProposalRecord(id);
      if (!deleted) {
        res.status(404).json({ error: 'Proposal not found.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error: unknown) {
      console.error('[deals/proposals delete] error:', error);
      res.status(500).json({ error: 'Failed to delete proposal.' });
    }
  });

  // 3. AI Marketing Proposal / Response-to-Offer / Quotation Drafting (Gemini Interactions API)
  app.post('/api/deals/proposals/ai-draft', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
        return;
      }
      const recordType = VALID_RECORD_TYPES.has(req.body?.recordType)
        ? req.body.recordType
        : 'proposal';
      const clientCompany = String(req.body?.clientCompany || '').trim();
      const clientBrief = String(req.body?.brief || '').trim();
      const budgetHint = String(req.body?.budgetHint || '').trim();
      const currency = VALID_CURRENCIES.has(req.body?.currency) ? req.body.currency : 'USD';
      const agencyName = String(req.body?.agencyName || 'End-to-End Marketing Platform (EEMP)').trim();

      if (!clientCompany || !clientBrief) {
        res.status(400).json({ error: 'Client company and brief/RFP summary are required.' });
        return;
      }

      const interaction = await ai.interactions.create({
        model: MODEL_FAST,
        store: false,
        system_instruction:
          'You are an executive B2B marketing proposal architect and commercial pricing director for End-to-End Marketing Platform (EEMP) and its white-label SaaS tenants. Return structured, realistic, executive-grade bilingual (English & Arabic) proposals, RFP offer responses, and itemized commercial quotations.',
        input: `Draft a complete ${recordType.replace('_', ' ')} prepared by ${agencyName} for client "${clientCompany}".
Currency: ${currency}. Budget guidance: ${budgetHint || 'Mid-market enterprise package'}.
Client Brief / RFP Requirements:
${clientBrief}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              executiveSummaryEn: { type: 'string' },
              executiveSummaryAr: { type: 'string' },
              paymentTerms: { type: 'string' },
              scopeDeliverables: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    titleEn: { type: 'string' },
                    titleAr: { type: 'string' },
                    timeline: { type: 'string' },
                  },
                  required: ['titleEn', 'titleAr', 'timeline'],
                },
              },
              lineItems: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    category: { type: 'string' },
                    description: { type: 'string' },
                    unit: { type: 'string' },
                    qty: { type: 'number' },
                    unitPrice: { type: 'number' },
                    discountPercent: { type: 'number' },
                  },
                  required: ['category', 'description', 'unit', 'qty', 'unitPrice', 'discountPercent'],
                },
              },
            },
            required: [
              'title',
              'executiveSummaryEn',
              'executiveSummaryAr',
              'paymentTerms',
              'scopeDeliverables',
              'lineItems',
            ],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
      res.json({ draft: parsed });
    } catch (error: unknown) {
      console.error('[deals/proposals/ai-draft] error:', error);
      res.status(500).json({ error: 'AI proposal drafting failed. Please try again.' });
    }
  });

  // 4. Share Proposal / Quotation via Email & WhatsApp (Wired to PostgreSQL Comms Engine + RFP Chat)
  app.post('/api/deals/proposals/:id/share', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid proposal ID.' });
        return;
      }
      const proposal = await getProposalById(id);
      if (!proposal) {
        res.status(404).json({ error: 'Proposal not found.' });
        return;
      }

      const channel =
        req.body?.channel === 'email' ||
        req.body?.channel === 'whatsapp' ||
        req.body?.channel === 'both'
          ? req.body.channel
          : 'both';
      const customNote = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 600) : '';
      const portalUrl =
        proposal.tenantSlug === '_platform'
          ? 'https://portal.marketing-ye.online'
          : `https://${proposal.tenantSlug}.marketing-ye.online`;

      const summaryBody = [
        `Dear ${proposal.clientName} (${proposal.clientCompany}),`,
        `Please review your ${proposal.recordType.replace('_', ' ')} (${proposal.proposalCode}): "${proposal.title}".`,
        `Total Commercial Value: ${proposal.currency} ${proposal.totalAmount.toLocaleString()} | Valid Until: ${proposal.validUntil}.`,
        customNote ? `Note: ${customNote}` : '',
        `Review, chat in real time, and e-sign online: ${portalUrl}`,
      ]
        .filter(Boolean)
        .join('\n');

      const dispatches: string[] = [];

      if ((channel === 'email' || channel === 'both') && proposal.clientEmail) {
        await recordCommMessage({
          tenantSlug: proposal.tenantSlug,
          channelType: 'email',
          recipient: proposal.clientEmail,
          subject: `${proposal.proposalCode}: ${proposal.title}`,
          body: summaryBody,
          status: 'sent',
          providerRef: `eemp_prop_email_${Date.now()}`,
          sentByEmail: req.user?.email || 'sales@marketing-ye.online',
        });
        dispatches.push(`Email (${proposal.clientEmail})`);
      }

      if ((channel === 'whatsapp' || channel === 'both') && proposal.clientWhatsapp) {
        await recordCommMessage({
          tenantSlug: proposal.tenantSlug,
          channelType: 'whatsapp',
          recipient: proposal.clientWhatsapp,
          subject: proposal.proposalCode,
          body: summaryBody,
          status: 'sent',
          providerRef: `eemp_prop_wa_${Date.now()}`,
          sentByEmail: req.user?.email || 'sales@marketing-ye.online',
        });
        dispatches.push(`WhatsApp (${proposal.clientWhatsapp})`);
      }

      if (dispatches.length === 0) {
        res.status(400).json({
          error: 'Add a client email or WhatsApp number to this proposal before sharing.',
        });
        return;
      }

      const updated = await markProposalShared(id, channel);
      const chatEntry = await addRfpChatMessage({
        proposalId: id,
        tenantSlug: proposal.tenantSlug,
        senderRole: 'system',
        senderName: 'EEMP Dispatch Engine',
        senderEmail: '',
        body: `Proposal ${proposal.proposalCode} shared with ${proposal.clientName} via ${dispatches.join(' & ')}.`,
        attachments: [],
      });

      const waDigits = proposal.clientWhatsapp.replace(/[^0-9]/g, '');
      res.json({
        proposal: updated,
        chatMessage: chatEntry,
        dispatches,
        whatsappLaunchUrl: waDigits
          ? `https://wa.me/${waDigits}?text=${encodeURIComponent(summaryBody)}`
          : null,
        mailtoUrl: proposal.clientEmail
          ? `mailto:${encodeURIComponent(proposal.clientEmail)}?subject=${encodeURIComponent(
              `${proposal.proposalCode}: ${proposal.title}`
            )}&body=${encodeURIComponent(summaryBody)}`
          : null,
      });
    } catch (error: unknown) {
      console.error('[deals/proposals/share] error:', error);
      res.status(500).json({ error: 'Failed to share proposal.' });
    }
  });

  // 5. Post In-App RFP Chat Message (PDF, Pictures, Camera, Document Scanner)
  app.post('/api/deals/proposals/:id/messages', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const proposalId = Number(req.params.id);
      if (!Number.isFinite(proposalId)) {
        res.status(400).json({ error: 'Invalid proposal ID.' });
        return;
      }
      const proposal = await getProposalById(proposalId);
      if (!proposal) {
        res.status(404).json({ error: 'Proposal not found.' });
        return;
      }

      const senderRole: RfpSenderRole = VALID_SENDER_ROLES.has(req.body?.senderRole)
        ? req.body.senderRole
        : 'eemp_agency';
      const senderName =
        typeof req.body?.senderName === 'string' && req.body.senderName.trim()
          ? req.body.senderName.trim().slice(0, 120)
          : senderRole === 'client'
          ? proposal.clientName
          : 'EEMP Account Lead';
      const body = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 4000) : '';
      const attachments = sanitizeAttachments(req.body?.attachments);

      if (!body && attachments.length === 0) {
        res.status(400).json({ error: 'Message text or at least one valid attachment is required.' });
        return;
      }

      const message = await addRfpChatMessage({
        proposalId,
        tenantSlug: proposal.tenantSlug,
        senderRole,
        senderName,
        senderEmail: req.user?.email || '',
        body: body || `Shared ${attachments.length} attachment(s).`,
        attachments,
      });

      res.json({ message });
    } catch (error: unknown) {
      console.error('[deals/messages] error:', error);
      res.status(500).json({ error: 'Failed to post RFP chat message.' });
    }
  });

  // 6. AI Deal Copilot inside RFP Chat
  app.post(
    '/api/deals/proposals/:id/ai-chat-assist',
    optionalAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        if (!process.env.GEMINI_API_KEY) {
          res.status(503).json({ error: 'Gemini API key is not configured.' });
          return;
        }
        const proposalId = Number(req.params.id);
        const proposal = await getProposalById(proposalId);
        if (!proposal) {
          res.status(404).json({ error: 'Proposal not found.' });
          return;
        }
        const history = await getRfpMessagesForProposal(proposalId);
        const lang = req.body?.lang === 'ar' ? 'Arabic' : 'English';
        const recentTranscript = history
          .slice(-8)
          .map((m) => `[${m.senderRole}] ${m.senderName}: ${m.body}`)
          .join('\n');

        const interaction = await ai.interactions.create({
          model: MODEL_FAST,
          store: false,
          system_instruction:
            'You are an executive B2B deal strategist embedded inside an RFP negotiation chat room. Draft a concise, warm, commercially decisive next reply in the requested language that moves the client smoothly toward proposal approval and contract e-signature.',
          input: `Language: ${lang}
Proposal: ${proposal.proposalCode} — ${proposal.title}
Client: ${proposal.clientName} (${proposal.clientCompany})
Total Value: ${proposal.currency} ${proposal.totalAmount}
Payment Terms: ${proposal.paymentTerms}
Recent Chat Thread:
${recentTranscript || 'No messages yet.'}

Write a ready-to-send reply (2–4 concise sentences, no markdown headings).`,
        });

        res.json({ suggestedReply: interaction.output_text?.trim() || '' });
      } catch (error: unknown) {
        console.error('[deals/ai-chat-assist] error:', error);
        res.status(500).json({ error: 'Failed to draft AI chat suggestion.' });
      }
    }
  );

  // 7. AI-Rich Custom Contract Generator Attached to Proposal & RFP Chat
  app.post('/api/deals/contracts/ai-generate', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'Gemini API key is not configured.' });
        return;
      }
      const proposalId = Number(req.body?.proposalId);
      const proposal = await getProposalById(proposalId);
      if (!proposal) {
        res.status(404).json({ error: 'Linked proposal not found.' });
        return;
      }
      const contractType =
        typeof req.body?.contractType === 'string' && req.body.contractType.trim()
          ? req.body.contractType.trim().slice(0, 120)
          : 'Master Marketing & Media Services Agreement';
      const jurisdiction =
        typeof req.body?.jurisdiction === 'string' && req.body.jurisdiction.trim()
          ? req.body.jurisdiction.trim().slice(0, 140)
          : 'International Commercial Arbitration / GCC & Yemen';
      const specialTerms =
        typeof req.body?.specialTerms === 'string' ? req.body.specialTerms.trim().slice(0, 1500) : '';
      const agencyName =
        typeof req.body?.agencyName === 'string' && req.body.agencyName.trim()
          ? req.body.agencyName.trim()
          : 'End-to-End Marketing Platform (EEMP)';

      const history = await getRfpMessagesForProposal(proposalId);
      const chatContext = history
        .slice(-6)
        .map((m) => `${m.senderName}: ${m.body}`)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: MODEL_PRO,
        store: false,
        system_instruction:
          'You are a senior commercial contracts counsel drafting clear, enforceable, bilingual (English & Arabic) marketing, SaaS, and agency service contracts. Produce clean numbered clauses covering Scope & Deliverables, Commercial Fees & Payment Milestones, Client Approvals & SLAs, Intellectual Property Rights, Confidentiality & Data Protection, Term & Termination, and Governing Law.',
        input: `Generate a custom bilingual contract of type "${contractType}".
Provider / Agency: ${agencyName} (Tenant: ${proposal.tenantSlug})
Client: ${proposal.clientName}, ${proposal.clientCompany}
Linked Proposal: ${proposal.proposalCode} — ${proposal.title}
Total Value: ${proposal.currency} ${proposal.totalAmount}
Payment Terms: ${proposal.paymentTerms}
Jurisdiction: ${jurisdiction}
Line Items: ${proposal.lineItems.map((i) => `${i.description} (${i.qty} x ${i.unitPrice})`).join('; ')}
Special Instructions: ${specialTerms || 'Standard commercial SLA & mutual NDA.'}
RFP Chat Notes: ${chatContext || 'None'}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              titleEn: { type: 'string' },
              titleAr: { type: 'string' },
              clauses: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    number: { type: 'string' },
                    headingEn: { type: 'string' },
                    headingAr: { type: 'string' },
                    bodyEn: { type: 'string' },
                    bodyAr: { type: 'string' },
                  },
                  required: ['number', 'headingEn', 'headingAr', 'bodyEn', 'bodyAr'],
                },
              },
            },
            required: ['titleEn', 'titleAr', 'clauses'],
          },
        },
      });

      const generated = JSON.parse(interaction.output_text?.trim() || '{}');
      const clauses: ContractClause[] = Array.isArray(generated.clauses)
        ? generated.clauses.map((c: Record<string, unknown>, i: number) => ({
            id: `cl_${Date.now()}_${i + 1}`,
            number: String(c.number || i + 1),
            headingEn: String(c.headingEn || `Clause ${i + 1}`),
            headingAr: String(c.headingAr || `البند ${i + 1}`),
            bodyEn: String(c.bodyEn || ''),
            bodyAr: String(c.bodyAr || ''),
          }))
        : [];

      const contract = await createContractRecord({
        proposalId: proposal.id,
        tenantSlug: proposal.tenantSlug,
        titleEn: String(generated.titleEn || contractType),
        titleAr: String(generated.titleAr || 'اتفاقية خدمات تسويقية مخصصة'),
        contractType,
        jurisdiction,
        currency: proposal.currency,
        totalValue: proposal.totalAmount,
        clauses,
        specialTerms,
      });

      res.json({ contract });
    } catch (error: unknown) {
      console.error('[deals/contracts/ai-generate] error:', error);
      res.status(500).json({ error: 'AI contract generation failed. Please try again.' });
    }
  });

  // 8. Edit Contract Clauses / Special Terms before Signing
  app.patch('/api/deals/contracts/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid contract ID.' });
        return;
      }
      const updated = await updateContractContent(id, {
        titleEn: typeof req.body?.titleEn === 'string' ? req.body.titleEn.trim() : undefined,
        titleAr: typeof req.body?.titleAr === 'string' ? req.body.titleAr.trim() : undefined,
        jurisdiction:
          typeof req.body?.jurisdiction === 'string' ? req.body.jurisdiction.trim() : undefined,
        specialTerms:
          typeof req.body?.specialTerms === 'string' ? req.body.specialTerms.trim() : undefined,
        clauses: Array.isArray(req.body?.clauses) ? req.body.clauses : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: 'Contract not found.' });
        return;
      }
      res.json({ contract: updated });
    } catch (error: unknown) {
      console.error('[deals/contracts patch] error:', error);
      res.status(500).json({ error: 'Failed to update contract.' });
    }
  });

  // 9. Sign Contract (Dual-Party Digital Signature + SHA-256 Seal)
  app.post('/api/deals/contracts/:id/sign', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid contract ID.' });
        return;
      }
      const party = req.body?.party === 'client' ? 'client' : req.body?.party === 'agency' ? 'agency' : null;
      const signerName = typeof req.body?.signerName === 'string' ? req.body.signerName.trim().slice(0, 120) : '';
      const signerTitle =
        typeof req.body?.signerTitle === 'string' ? req.body.signerTitle.trim().slice(0, 120) : '';
      const signatureDataUrl =
        typeof req.body?.signatureDataUrl === 'string' ? req.body.signatureDataUrl.trim() : '';

      if (!party || !signerName) {
        res.status(400).json({ error: 'Party and signer full name are required.' });
        return;
      }
      if (!signatureDataUrl.startsWith('data:image/png;base64,') || signatureDataUrl.length > 1_200_000) {
        res.status(400).json({ error: 'Valid drawn PNG signature is required.' });
        return;
      }

      const signed = await signContractParty(id, {
        party,
        signerName,
        signerTitle,
        signatureDataUrl,
      });
      if (!signed) {
        res.status(404).json({ error: 'Contract not found.' });
        return;
      }

      res.json({ contract: signed });
    } catch (error: unknown) {
      console.error('[deals/contracts sign] error:', error);
      res.status(500).json({ error: 'Failed to sign contract.' });
    }
  });

  // 10. Office Locations & Contact Details CRUD (EEMP Home, Tenants, Client Portals)
  app.post('/api/deals/locations', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number.isFinite(Number(req.body?.id)) ? Number(req.body.id) : undefined;
      const tenantSlug =
        typeof req.body?.tenantSlug === 'string' && req.body.tenantSlug.trim()
          ? req.body.tenantSlug.trim().slice(0, 60)
          : '_platform';
      const portalScope: PortalScope = VALID_SCOPES.has(req.body?.portalScope)
        ? req.body.portalScope
        : tenantSlug === '_platform'
        ? 'eemp'
        : 'tenant';
      const branchNameEn =
        typeof req.body?.branchNameEn === 'string' ? req.body.branchNameEn.trim().slice(0, 160) : '';
      const branchNameAr =
        typeof req.body?.branchNameAr === 'string' ? req.body.branchNameAr.trim().slice(0, 160) : '';
      const addressLine =
        typeof req.body?.addressLine === 'string' ? req.body.addressLine.trim().slice(0, 260) : '';
      const city = typeof req.body?.city === 'string' ? req.body.city.trim().slice(0, 100) : '';
      const country =
        typeof req.body?.country === 'string' ? req.body.country.trim().slice(0, 100) : '';
      const lat = Number(req.body?.lat);
      const lng = Number(req.body?.lng);

      if (!branchNameEn || !addressLine || !city || !country) {
        res.status(400).json({ error: 'Branch name, address, city, and country are required.' });
        return;
      }
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
        return;
      }

      const saved = await upsertOfficeLocation({
        id,
        tenantSlug,
        portalScope,
        branchNameEn,
        branchNameAr: branchNameAr || branchNameEn,
        roleLabel:
          typeof req.body?.roleLabel === 'string' && req.body.roleLabel.trim()
            ? req.body.roleLabel.trim().slice(0, 80)
            : 'Branch Office',
        addressLine,
        city,
        country,
        phone: typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 40) : '',
        whatsapp: typeof req.body?.whatsapp === 'string' ? req.body.whatsapp.trim().slice(0, 40) : '',
        email: typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 140) : '',
        workingHours:
          typeof req.body?.workingHours === 'string' && req.body.workingHours.trim()
            ? req.body.workingHours.trim().slice(0, 100)
            : 'Sun–Thu · 09:00–18:00',
        lat,
        lng,
        placeId: typeof req.body?.placeId === 'string' ? req.body.placeId.trim().slice(0, 160) : '',
        isPrimary: Boolean(req.body?.isPrimary),
      });

      res.json({ location: saved });
    } catch (error: unknown) {
      console.error('[deals/locations] error:', error);
      res.status(500).json({ error: 'Failed to save contact location.' });
    }
  });

  app.delete('/api/deals/locations/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid location ID.' });
        return;
      }
      const deleted = await deleteOfficeLocation(id);
      if (!deleted) {
        res.status(404).json({ error: 'Location not found.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error: unknown) {
      console.error('[deals/locations delete] error:', error);
      res.status(500).json({ error: 'Failed to delete location.' });
    }
  });
}
