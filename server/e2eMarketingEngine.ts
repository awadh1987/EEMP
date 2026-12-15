import type { Express, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { optionalAuth, type AuthRequest } from '../src/middleware/auth.ts';
import {
  createAutomationWorkflow,
  createCalendarPost,
  createMarketIntel,
  createMarketingExperiment,
  deleteAutomationWorkflow,
  deleteCalendarPost,
  deleteMarketIntel,
  deleteMarketingExperiment,
  executeAutomationWorkflowRun,
  getE2eMarketingSnapshot,
  updateAutomationWorkflowStatus,
  updateCalendarPost,
  updateMarketingExperiment,
  upsertChannelAttribution,
} from '../src/db/e2eMarketingRepo.ts';
import type {
  AiRoasRecommendation,
  AutomationWorkflowStep,
  ContentChannel,
  ContentStatus,
  ExperimentStatus,
  MarketIntelType,
  WorkflowStatus,
} from '../src/types/e2eMarketing.ts';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    timeout: 120_000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const MODEL_FAST = 'gemini-4-hydrogen';

const VALID_CHANNELS = new Set<ContentChannel>([
  'instagram',
  'tiktok',
  'linkedin',
  'x',
  'youtube',
  'whatsapp',
  'email',
  'blog_seo',
]);

const VALID_CONTENT_STATUSES = new Set<ContentStatus>([
  'draft',
  'in_review',
  'approved',
  'scheduled',
  'published',
]);

const VALID_WORKFLOW_STATUSES = new Set<WorkflowStatus>(['active', 'paused', 'draft']);
const VALID_INTEL_TYPES = new Set<MarketIntelType>(['competitor', 'persona', 'seo_geo_gap']);
const VALID_EXP_STATUSES = new Set<ExperimentStatus>(['running', 'winner_a', 'winner_b', 'paused']);
const VALID_ATTR_CHANNELS = new Set([
  'meta_ads',
  'google_search',
  'tiktok_ads',
  'whatsapp_crm',
  'email_automation',
  'organic_seo',
  'direct_referral',
]);

function cleanText(value: unknown, maxLen = 500): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function cleanTenantSlug(value: unknown): string | null {
  const raw = typeof value === 'string' ? value.trim() : '_platform';
  if (!raw) return '_platform';
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(raw)) return null;
  return raw;
}

function parsePositiveId(value: unknown): number | null {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

function sanitizeHttpUrl(value: unknown): string {
  const raw = cleanText(value, 500);
  if (!raw) return '';
  try {
    const u = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.toString();
  } catch {
    return '';
  }
}

function buildUtmLink(domain: string, channel: string, campaign: string): string {
  const base = sanitizeHttpUrl(domain) || 'https://marketing-ye.online';
  const safeCampaign = campaign
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40) || 'always_on';
  try {
    const u = new URL(base);
    u.searchParams.set('utm_source', channel);
    u.searchParams.set('utm_medium', channel === 'email' ? 'email' : channel === 'whatsapp' ? 'messaging' : 'social');
    u.searchParams.set('utm_campaign', safeCampaign);
    return u.toString();
  } catch {
    return base;
  }
}

async function runGeminiJson<T>(systemInstruction: string, input: string, schema: Record<string, unknown>): Promise<T> {
  const interaction = await ai.interactions.create({
    model: MODEL_FAST,
    system_instruction: systemInstruction,
    input,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Empty AI response.');
  }
  return JSON.parse(text) as T;
}

export function registerE2eMarketingRoutes(app: Express): void {
  // 1. Unified End-to-End Marketing Overview Snapshot
  app.get('/api/e2e/overview', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug = cleanTenantSlug(req.query.tenantSlug);
      if (!tenantSlug) {
        res.status(400).json({ error: 'Invalid tenantSlug format.' });
        return;
      }
      const snapshot = await getE2eMarketingSnapshot(tenantSlug);
      res.json(snapshot);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to load E2E overview.';
      res.status(500).json({ error: msg });
    }
  });

  // 2. Content Calendar CRUD
  app.post('/api/e2e/calendar', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug = cleanTenantSlug(req.body?.tenantSlug);
      if (!tenantSlug) {
        res.status(400).json({ error: 'Invalid tenantSlug.' });
        return;
      }
      const channel = cleanText(req.body?.channel, 30) as ContentChannel;
      if (!VALID_CHANNELS.has(channel)) {
        res.status(400).json({ error: 'Unsupported content channel.' });
        return;
      }
      const titleEn = cleanText(req.body?.titleEn, 220);
      if (!titleEn) {
        res.status(400).json({ error: 'titleEn is required.' });
        return;
      }
      const statusRaw = (cleanText(req.body?.status, 30) || 'draft') as ContentStatus;
      if (!VALID_CONTENT_STATUSES.has(statusRaw)) {
        res.status(400).json({ error: 'Invalid content status.' });
        return;
      }
      const campaignName = cleanText(req.body?.campaignName, 140) || 'Always-On Growth';
      const utmLink =
        sanitizeHttpUrl(req.body?.utmLink) ||
        buildUtmLink(
          cleanText(req.body?.domainUrl, 240) || 'https://marketing-ye.online',
          channel,
          campaignName
        );

      const post = await createCalendarPost({
        tenantSlug,
        channel,
        campaignName,
        titleEn,
        titleAr: cleanText(req.body?.titleAr, 220) || titleEn,
        captionEn: cleanText(req.body?.captionEn, 1800),
        captionAr: cleanText(req.body?.captionAr, 1800),
        mediaPrompt: cleanText(req.body?.mediaPrompt, 600),
        utmLink,
        scheduledAt: cleanText(req.body?.scheduledAt, 60) || undefined,
        status: statusRaw,
        approvalBy: cleanText(req.body?.approvalBy, 120) || req.user?.email || '',
      });
      res.status(201).json({ post });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to create calendar post.';
      res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/e2e/calendar/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid post id.' });
        return;
      }
      const status = req.body?.status ? (cleanText(req.body.status, 30) as ContentStatus) : undefined;
      if (status && !VALID_CONTENT_STATUSES.has(status)) {
        res.status(400).json({ error: 'Invalid content status.' });
        return;
      }
      const updated = await updateCalendarPost(id, {
        status,
        approvalBy:
          req.body?.approvalBy !== undefined
            ? cleanText(req.body.approvalBy, 120)
            : status === 'approved' || status === 'published'
            ? req.user?.email || 'Marketing Director'
            : undefined,
        scheduledAt: req.body?.scheduledAt ? cleanText(req.body.scheduledAt, 60) : undefined,
        titleEn: req.body?.titleEn ? cleanText(req.body.titleEn, 220) : undefined,
        titleAr: req.body?.titleAr ? cleanText(req.body.titleAr, 220) : undefined,
        captionEn: req.body?.captionEn !== undefined ? cleanText(req.body.captionEn, 1800) : undefined,
        captionAr: req.body?.captionAr !== undefined ? cleanText(req.body.captionAr, 1800) : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: 'Calendar post not found.' });
        return;
      }
      res.json({ post: updated });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update calendar post.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/e2e/calendar/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid post id.' });
        return;
      }
      const removed = await deleteCalendarPost(id);
      if (!removed) {
        res.status(404).json({ error: 'Calendar post not found.' });
        return;
      }
      res.json({ deleted: true, id });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to delete calendar post.';
      res.status(500).json({ error: msg });
    }
  });

  // 3. AI Multi-Channel Weekly Content Calendar Generator
  app.post('/api/e2e/calendar/ai-generate', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug = cleanTenantSlug(req.body?.tenantSlug);
      if (!tenantSlug) {
        res.status(400).json({ error: 'Invalid tenantSlug.' });
        return;
      }
      const brandName = cleanText(req.body?.brandName, 160) || 'End-to-End Marketing Platform';
      const campaignGoal = cleanText(req.body?.campaignGoal, 300) || 'Generate high-intent B2B and direct client inquiries';
      const domainUrl = sanitizeHttpUrl(req.body?.domainUrl) || 'https://marketing-ye.online';

      const schema = {
        type: 'object',
        properties: {
          posts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                channel: { type: 'string', enum: ['instagram', 'tiktok', 'linkedin', 'whatsapp', 'email', 'blog_seo'] },
                campaignName: { type: 'string' },
                titleEn: { type: 'string' },
                titleAr: { type: 'string' },
                captionEn: { type: 'string' },
                captionAr: { type: 'string' },
                mediaPrompt: { type: 'string' },
                dayOffset: { type: 'integer' },
              },
              required: ['channel', 'campaignName', 'titleEn', 'titleAr', 'captionEn', 'captionAr', 'mediaPrompt', 'dayOffset'],
            },
          },
        },
        required: ['posts'],
      };

      let generatedPosts: Array<{
        channel: ContentChannel;
        campaignName: string;
        titleEn: string;
        titleAr: string;
        captionEn: string;
        captionAr: string;
        mediaPrompt: string;
        dayOffset: number;
      }> = [];

      try {
        const aiResult = await runGeminiJson<{ posts: typeof generatedPosts }>(
          'You are a Chief Marketing Officer & Bilingual Content Director (EN/AR). Generate 4 high-converting, platform-native commercial posts spanning Instagram, WhatsApp, LinkedIn, and TikTok/Email with crisp Arabic and English copy and commercial art direction prompts.',
          JSON.stringify({ brandName, campaignGoal, domainUrl }),
          schema
        );
        generatedPosts = Array.isArray(aiResult.posts) ? aiResult.posts.slice(0, 5) : [];
      } catch {
        generatedPosts = [
          {
            channel: 'instagram',
            campaignName: 'AI Sprint Launch',
            titleEn: `${brandName}: End-to-End Growth Blueprint`,
            titleAr: `${brandName}: خارطة النمو التسويقي المتكامل`,
            captionEn: `Turn attention into measurable revenue with ${brandName}. ${campaignGoal}. Book your tailored proposal today.`,
            captionAr: `حوّل التفاعل إلى إيرادات قابلة للقياس مع ${brandName}. اطلب عرضك التسويقي المخصص اليوم.`,
            mediaPrompt: `Minimal luxury commercial campaign visual for ${brandName}, high-contrast editorial lighting`,
            dayOffset: 1,
          },
          {
            channel: 'whatsapp',
            campaignName: 'AI Sprint Launch',
            titleEn: `${brandName}: Fast-Track Executive Offer`,
            titleAr: `${brandName}: العرض التنفيذي السريع`,
            captionEn: `Ready to scale? Reply YES to get your custom bilingual package & ROI projection from ${brandName}.`,
            captionAr: `مستعد للتوسع؟ أرسل "نعم" لاستلام الباقة المخصصة وتوقعات العائد من ${brandName}.`,
            mediaPrompt: `Clean WhatsApp offer banner with crisp typography and emerald/indigo studio accent`,
            dayOffset: 2,
          },
          {
            channel: 'linkedin',
            campaignName: 'AI Sprint Launch',
            titleEn: `Why Full-Funnel Execution Beats Isolated Ads`,
            titleAr: `لماذا يتفوق التسويق المتكامل على الإعلانات المنفردة`,
            captionEn: `Connecting market intel, creative velocity, WhatsApp automation, and ROAS attribution in one operating system for ${brandName}.`,
            captionAr: `ربط ذكاء السوق وسرعة المحتوى وأتمتة واتساب وقياس العائد في منصة واحدة لعملاء ${brandName}.`,
            mediaPrompt: `B2B executive strategy visual showing 7 connected growth pillars`,
            dayOffset: 3,
          },
          {
            channel: 'email',
            campaignName: 'AI Sprint Launch',
            titleEn: `Your 30-Day Growth Roadmap with ${brandName}`,
            titleAr: `خارطة طريق النمو لـ 30 يوماً مع ${brandName}`,
            captionEn: `Inside: our benchmark conversion benchmarks, campaign calendar, and instant quote calculator.`,
            captionAr: `في الداخل: مؤشرات التحويل المرجعية وجدول الحملات وحاسبة التسعير الفوري.`,
            mediaPrompt: `Newsletter hero header with clean modern SaaS marketing dashboard framing`,
            dayOffset: 5,
          },
        ];
      }

      const created = [];
      for (const item of generatedPosts) {
        const ch = VALID_CHANNELS.has(item.channel) ? item.channel : 'instagram';
        const sched = new Date(Date.now() + Math.max(1, Number(item.dayOffset || 1)) * 86400000);
        const post = await createCalendarPost({
          tenantSlug,
          channel: ch,
          campaignName: cleanText(item.campaignName, 120) || 'AI Weekly Sprint',
          titleEn: cleanText(item.titleEn, 220),
          titleAr: cleanText(item.titleAr, 220),
          captionEn: cleanText(item.captionEn, 1800),
          captionAr: cleanText(item.captionAr, 1800),
          mediaPrompt: cleanText(item.mediaPrompt, 600),
          utmLink: buildUtmLink(domainUrl, ch, item.campaignName || 'ai_sprint'),
          scheduledAt: sched.toISOString(),
          status: 'scheduled',
          approvalBy: 'AI Content Director',
        });
        created.push(post);
      }

      res.status(201).json({ posts: created });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to generate AI calendar.';
      res.status(500).json({ error: msg });
    }
  });

  // 4. Marketing Automation Workflows CRUD & Execution
  app.post('/api/e2e/workflows', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug = cleanTenantSlug(req.body?.tenantSlug);
      if (!tenantSlug) {
        res.status(400).json({ error: 'Invalid tenantSlug.' });
        return;
      }
      const nameEn = cleanText(req.body?.nameEn, 200);
      const triggerEvent = cleanText(req.body?.triggerEvent, 100);
      if (!nameEn || !triggerEvent) {
        res.status(400).json({ error: 'nameEn and triggerEvent are required.' });
        return;
      }
      const status = (cleanText(req.body?.status, 30) || 'active') as WorkflowStatus;
      if (!VALID_WORKFLOW_STATUSES.has(status)) {
        res.status(400).json({ error: 'Invalid workflow status.' });
        return;
      }

      const rawSteps = Array.isArray(req.body?.steps) ? req.body.steps : [];
      const steps: AutomationWorkflowStep[] = rawSteps.slice(0, 8).map((s: Record<string, unknown>, idx: number) => ({
        order: idx + 1,
        channel: cleanText(s.channel, 60) || 'WhatsApp',
        delayLabel: cleanText(s.delayLabel, 40) || 'Instant',
        actionEn: cleanText(s.actionEn, 300) || 'Send automated follow-up',
        actionAr: cleanText(s.actionAr, 300) || cleanText(s.actionEn, 300) || 'إرسال متابعة تلقائية',
      }));

      const workflow = await createAutomationWorkflow({
        tenantSlug,
        nameEn,
        nameAr: cleanText(req.body?.nameAr, 200) || nameEn,
        triggerEvent,
        audienceSegment: cleanText(req.body?.audienceSegment, 160) || 'All Active Leads',
        steps:
          steps.length > 0
            ? steps
            : [
                {
                  order: 1,
                  channel: 'WhatsApp',
                  delayLabel: 'Instant (0m)',
                  actionEn: 'Send personalized confirmation + interactive quote link',
                  actionAr: 'إرسال تأكيد مخصص مع رابط عرض السعر التفاعلي',
                },
              ],
        channelMix: cleanText(req.body?.channelMix, 120) || 'WhatsApp + Email',
        status,
      });

      res.status(201).json({ workflow });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to create workflow.';
      res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/e2e/workflows/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid workflow id.' });
        return;
      }
      const status = cleanText(req.body?.status, 30) as WorkflowStatus;
      if (!VALID_WORKFLOW_STATUSES.has(status)) {
        res.status(400).json({ error: 'Invalid workflow status.' });
        return;
      }
      const updated = await updateAutomationWorkflowStatus(id, status);
      if (!updated) {
        res.status(404).json({ error: 'Workflow not found.' });
        return;
      }
      res.json({ workflow: updated });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update workflow.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/e2e/workflows/:id/run', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid workflow id.' });
        return;
      }
      const updated = await executeAutomationWorkflowRun(id, req.user?.email || 'EEMP Operator');
      if (!updated) {
        res.status(404).json({ error: 'Workflow not found.' });
        return;
      }
      res.json({ workflow: updated });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to execute workflow.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/e2e/workflows/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid workflow id.' });
        return;
      }
      const removed = await deleteAutomationWorkflow(id);
      if (!removed) {
        res.status(404).json({ error: 'Workflow not found.' });
        return;
      }
      res.json({ deleted: true, id });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to delete workflow.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/e2e/workflows/ai-build', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug = cleanTenantSlug(req.body?.tenantSlug);
      if (!tenantSlug) {
        res.status(400).json({ error: 'Invalid tenantSlug.' });
        return;
      }
      const brandName = cleanText(req.body?.brandName, 160) || 'End-to-End Marketing Platform';
      const goal = cleanText(req.body?.goal, 280) || 'Convert pricing visitors into signed contracts';

      const schema = {
        type: 'object',
        properties: {
          nameEn: { type: 'string' },
          nameAr: { type: 'string' },
          triggerEvent: { type: 'string' },
          audienceSegment: { type: 'string' },
          channelMix: { type: 'string' },
          steps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                order: { type: 'integer' },
                channel: { type: 'string' },
                delayLabel: { type: 'string' },
                actionEn: { type: 'string' },
                actionAr: { type: 'string' },
              },
              required: ['order', 'channel', 'delayLabel', 'actionEn', 'actionAr'],
            },
          },
        },
        required: ['nameEn', 'nameAr', 'triggerEvent', 'audienceSegment', 'channelMix', 'steps'],
      };

      let built: {
        nameEn: string;
        nameAr: string;
        triggerEvent: string;
        audienceSegment: string;
        channelMix: string;
        steps: AutomationWorkflowStep[];
      };

      try {
        built = await runGeminiJson(
          'You are a Lifecycle Marketing Automation Architect. Design a high-converting 3-step bilingual (EN/AR) multi-channel customer journey using WhatsApp, Email, CRM, and Webhooks.',
          JSON.stringify({ brandName, goal }),
          schema
        );
      } catch {
        built = {
          nameEn: `${brandName}: AI Conversion Accelerator`,
          nameAr: `${brandName}: مسرّع التحويل الذكي`,
          triggerEvent: 'visitor_pricing_intent',
          audienceSegment: 'High-Intent Pricing & Quote Visitors',
          channelMix: 'WhatsApp + Email + CRM',
          steps: [
            {
              order: 1,
              channel: 'WhatsApp',
              delayLabel: 'Instant (0m)',
              actionEn: `Send instant bilingual ROI calculator & custom quote prompt for ${brandName}`,
              actionAr: `إرسال حاسبة العائد الفورية ودعوة تسعير مخصصة من ${brandName}`,
            },
            {
              order: 2,
              channel: 'Email',
              delayLabel: '+3 hours',
              actionEn: 'Deliver relevant client case study PDF + direct calendar booking link',
              actionAr: 'إرسال دراسة حالة عملاء بصيغة PDF مع رابط حجز مباشر',
            },
            {
              order: 3,
              channel: 'CRM + Webhook',
              delayLabel: '+24 hours',
              actionEn: 'Alert account executive with intent score and open RFP chat room',
              actionAr: 'تنبيه مدير الحساب بمؤشر الجدية وفتح غرفة محادثة طلب العرض',
            },
          ],
        };
      }

      const workflow = await createAutomationWorkflow({
        tenantSlug,
        nameEn: cleanText(built.nameEn, 200),
        nameAr: cleanText(built.nameAr, 200),
        triggerEvent: cleanText(built.triggerEvent, 100) || 'visitor_pricing_intent',
        audienceSegment: cleanText(built.audienceSegment, 160),
        channelMix: cleanText(built.channelMix, 120),
        steps: built.steps.slice(0, 5),
        status: 'active',
      });

      res.status(201).json({ workflow });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to AI-build workflow.';
      res.status(500).json({ error: msg });
    }
  });

  // 5. Market Intelligence, Personas & SEO/GEO Radar
  app.post('/api/e2e/intel', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug = cleanTenantSlug(req.body?.tenantSlug);
      if (!tenantSlug) {
        res.status(400).json({ error: 'Invalid tenantSlug.' });
        return;
      }
      const intelType = cleanText(req.body?.intelType, 30) as MarketIntelType;
      if (!VALID_INTEL_TYPES.has(intelType)) {
        res.status(400).json({ error: 'Invalid intelType.' });
        return;
      }
      const nameEn = cleanText(req.body?.nameEn, 200);
      if (!nameEn) {
        res.status(400).json({ error: 'nameEn is required.' });
        return;
      }

      const opportunities = Array.isArray(req.body?.opportunities)
        ? req.body.opportunities.map((o: unknown) => cleanText(o, 220)).filter(Boolean).slice(0, 8)
        : [];
      const keywords = Array.isArray(req.body?.keywords)
        ? req.body.keywords.map((k: unknown) => cleanText(k, 80)).filter(Boolean).slice(0, 12)
        : [];

      const item = await createMarketIntel({
        tenantSlug,
        intelType,
        nameEn,
        nameAr: cleanText(req.body?.nameAr, 200) || nameEn,
        domainUrl: sanitizeHttpUrl(req.body?.domainUrl),
        summaryEn: cleanText(req.body?.summaryEn, 1000),
        summaryAr: cleanText(req.body?.summaryAr, 1000),
        strengthScore: Number(req.body?.strengthScore ?? 80),
        opportunities,
        keywords,
      });

      res.status(201).json({ item });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to create market intel.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/e2e/intel/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid intel id.' });
        return;
      }
      const removed = await deleteMarketIntel(id);
      if (!removed) {
        res.status(404).json({ error: 'Market intel item not found.' });
        return;
      }
      res.json({ deleted: true, id });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to delete market intel.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/e2e/intel/ai-analyze', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug = cleanTenantSlug(req.body?.tenantSlug);
      if (!tenantSlug) {
        res.status(400).json({ error: 'Invalid tenantSlug.' });
        return;
      }
      const brandName = cleanText(req.body?.brandName, 160) || 'End-to-End Marketing Platform';
      const sector = cleanText(req.body?.sector, 160) || 'Commercial SaaS & Digital Marketing';
      const domainUrl = sanitizeHttpUrl(req.body?.domainUrl) || 'https://marketing-ye.online';

      const schema = {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                intelType: { type: 'string', enum: ['competitor', 'persona', 'seo_geo_gap'] },
                nameEn: { type: 'string' },
                nameAr: { type: 'string' },
                summaryEn: { type: 'string' },
                summaryAr: { type: 'string' },
                strengthScore: { type: 'integer' },
                opportunities: { type: 'array', items: { type: 'string' } },
                keywords: { type: 'array', items: { type: 'string' } },
              },
              required: [
                'intelType',
                'nameEn',
                'nameAr',
                'summaryEn',
                'summaryAr',
                'strengthScore',
                'opportunities',
                'keywords',
              ],
            },
          },
        },
        required: ['items'],
      };

      let items: Array<{
        intelType: MarketIntelType;
        nameEn: string;
        nameAr: string;
        summaryEn: string;
        summaryAr: string;
        strengthScore: number;
        opportunities: string[];
        keywords: string[];
      }> = [];

      try {
        const result = await runGeminiJson<{ items: typeof items }>(
          'You are a Senior Competitive Strategy & SEO/GEO Analyst in MENA. Produce 3 crisp bilingual (EN/AR) market intelligence cards: 1 competitor battlecard, 1 high-value ICP buyer persona, and 1 high-intent SEO/AI-Search (GEO) keyword opportunity gap.',
          JSON.stringify({ brandName, sector, domainUrl }),
          schema
        );
        items = Array.isArray(result.items) ? result.items.slice(0, 3) : [];
      } catch {
        items = [
          {
            intelType: 'competitor',
            nameEn: `Fragmented Point-Solution Tools in ${sector}`,
            nameAr: `الأدوات التسويقية المتفرقة في قطاع ${sector}`,
            summaryEn:
              'Competitors force companies to stitch 6+ disconnected subscriptions without Arabic/English parity or unified revenue attribution.',
            summaryAr:
              'يجبر المنافسون الشركات على ربط أكثر من 6 اشتراكات متفرقة دون تكامل حقيقي بالعربية والإنجليزية أو قياس دقيق للعائد.',
            strengthScore: 74,
            opportunities: [
              'Position as single end-to-end commercial operating system',
              'Offer zero-friction migration with ready AI templates',
            ],
            keywords: ['all-in-one marketing', 'unified CRM ROAS', sector],
          },
          {
            intelType: 'seo_geo_gap',
            nameEn: `High-Intent Commercial Comparison Cluster (${brandName})`,
            nameAr: `مجموعة كلمات المقارنة التجارية عالية النية (${brandName})`,
            summaryEn:
              'Direct buyer queries comparing agency retainers vs. automated end-to-end platforms have high conversion rates and low structured Arabic content.',
            summaryAr:
              'عمليات البحث التجارية التي تقارن بين الوكالات التقليدية والمنصات المتكاملة تحقق أعلى تحويل مع منافسة منخفضة في المحتوى العربي المنظم.',
            strengthScore: 89,
            opportunities: [
              'Publish bilingual pricing & ROI calculator landing pages',
              'Embed structured FAQ schema for AI search citations',
            ],
            keywords: ['best marketing platform', 'أفضل منصة تسويق متكاملة', 'ROI marketing pricing'],
          },
        ];
      }

      const created = [];
      for (const it of items) {
        const validType = VALID_INTEL_TYPES.has(it.intelType) ? it.intelType : 'competitor';
        const row = await createMarketIntel({
          tenantSlug,
          intelType: validType,
          nameEn: cleanText(it.nameEn, 200),
          nameAr: cleanText(it.nameAr, 200),
          domainUrl,
          summaryEn: cleanText(it.summaryEn, 1000),
          summaryAr: cleanText(it.summaryAr, 1000),
          strengthScore: Number(it.strengthScore ?? 82),
          opportunities: (it.opportunities || []).slice(0, 5),
          keywords: (it.keywords || []).slice(0, 8),
        });
        created.push(row);
      }

      res.status(201).json({ items: created });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to run AI market scan.';
      res.status(500).json({ error: msg });
    }
  });

  // 6. A/B Split Experiments Lab
  app.post('/api/e2e/experiments', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug = cleanTenantSlug(req.body?.tenantSlug);
      if (!tenantSlug) {
        res.status(400).json({ error: 'Invalid tenantSlug.' });
        return;
      }
      const nameEn = cleanText(req.body?.nameEn, 200);
      if (!nameEn) {
        res.status(400).json({ error: 'nameEn is required.' });
        return;
      }
      const channel = cleanText(req.body?.channel, 40) || 'meta_ads';
      const exp = await createMarketingExperiment({
        tenantSlug,
        nameEn,
        nameAr: cleanText(req.body?.nameAr, 200) || nameEn,
        channel,
        hypothesisEn: cleanText(req.body?.hypothesisEn, 500),
        hypothesisAr: cleanText(req.body?.hypothesisAr, 500),
        variantALabel: cleanText(req.body?.variantALabel, 120) || 'Control A',
        variantBLabel: cleanText(req.body?.variantBLabel, 120) || 'Challenger B',
        variantAConversionPct: Number(req.body?.variantAConversionPct ?? 2.4),
        variantBConversionPct: Number(req.body?.variantBConversionPct ?? 3.6),
        spendUsd: Math.max(0, Number(req.body?.spendUsd ?? 500)),
        revenueUsd: Math.max(0, Number(req.body?.revenueUsd ?? 2200)),
      });
      res.status(201).json({ experiment: exp });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to create experiment.';
      res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/e2e/experiments/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid experiment id.' });
        return;
      }
      const status = req.body?.status ? (cleanText(req.body.status, 30) as ExperimentStatus) : undefined;
      if (status && !VALID_EXP_STATUSES.has(status)) {
        res.status(400).json({ error: 'Invalid experiment status.' });
        return;
      }
      const updated = await updateMarketingExperiment(id, {
        status,
        variantAConversionPct:
          req.body?.variantAConversionPct !== undefined ? Number(req.body.variantAConversionPct) : undefined,
        variantBConversionPct:
          req.body?.variantBConversionPct !== undefined ? Number(req.body.variantBConversionPct) : undefined,
        spendUsd: req.body?.spendUsd !== undefined ? Math.max(0, Number(req.body.spendUsd)) : undefined,
        revenueUsd: req.body?.revenueUsd !== undefined ? Math.max(0, Number(req.body.revenueUsd)) : undefined,
        winnerNotes: req.body?.winnerNotes !== undefined ? cleanText(req.body.winnerNotes, 500) : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: 'Experiment not found.' });
        return;
      }
      res.json({ experiment: updated });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update experiment.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/e2e/experiments/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid experiment id.' });
        return;
      }
      const removed = await deleteMarketingExperiment(id);
      if (!removed) {
        res.status(404).json({ error: 'Experiment not found.' });
        return;
      }
      res.json({ deleted: true, id });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to delete experiment.';
      res.status(500).json({ error: msg });
    }
  });

  // 7. Multi-Touch Channel Attribution & AI ROAS Budget Optimizer
  app.post('/api/e2e/attribution', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug = cleanTenantSlug(req.body?.tenantSlug);
      if (!tenantSlug) {
        res.status(400).json({ error: 'Invalid tenantSlug.' });
        return;
      }
      const channel = cleanText(req.body?.channel, 40);
      if (!VALID_ATTR_CHANNELS.has(channel)) {
        res.status(400).json({ error: 'Unsupported attribution channel.' });
        return;
      }
      const periodMonth = cleanText(req.body?.periodMonth, 20) || '2026-12';
      const spendUsd = Number(req.body?.spendUsd);
      const revenueUsd = Number(req.body?.revenueUsd);
      if (Number.isNaN(spendUsd) || spendUsd < 0 || Number.isNaN(revenueUsd) || revenueUsd < 0) {
        res.status(400).json({ error: 'spendUsd and revenueUsd must be non-negative numbers.' });
        return;
      }

      const record = await upsertChannelAttribution({
        tenantSlug,
        periodMonth,
        channel,
        spendUsd,
        impressions: Math.max(0, Number(req.body?.impressions ?? 10000)),
        clicks: Math.max(0, Number(req.body?.clicks ?? 450)),
        leads: Math.max(0, Number(req.body?.leads ?? 25)),
        dealsWon: Math.max(0, Number(req.body?.dealsWon ?? 4)),
        revenueUsd,
      });

      res.status(201).json({ attribution: record });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to save attribution record.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/e2e/attribution/ai-optimize', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug = cleanTenantSlug(req.body?.tenantSlug);
      if (!tenantSlug) {
        res.status(400).json({ error: 'Invalid tenantSlug.' });
        return;
      }
      const snapshot = await getE2eMarketingSnapshot(tenantSlug);

      const schema = {
        type: 'object',
        properties: {
          headlineEn: { type: 'string' },
          headlineAr: { type: 'string' },
          projectedRoasLift: { type: 'string' },
          reallocationPlan: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                channel: { type: 'string' },
                action: { type: 'string', enum: ['scale', 'hold', 'reallocate'] },
                deltaPct: { type: 'integer' },
                reasonEn: { type: 'string' },
                reasonAr: { type: 'string' },
              },
              required: ['channel', 'action', 'deltaPct', 'reasonEn', 'reasonAr'],
            },
          },
          next30DayPrioritiesEn: { type: 'array', items: { type: 'string' } },
          next30DayPrioritiesAr: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'headlineEn',
          'headlineAr',
          'projectedRoasLift',
          'reallocationPlan',
          'next30DayPrioritiesEn',
          'next30DayPrioritiesAr',
        ],
      };

      let recommendation: AiRoasRecommendation;
      try {
        recommendation = await runGeminiJson<AiRoasRecommendation>(
          'You are a Chief Revenue & Performance Marketing Officer. Analyze the multi-touch channel attribution data and return a concrete budget reallocation plan to maximize blended ROAS and lower CAC.',
          JSON.stringify({
            tenantSlug,
            summary: snapshot.summary,
            channels: snapshot.attribution.map((c) => ({
              channel: c.channel,
              spendUsd: c.spendUsd,
              revenueUsd: c.revenueUsd,
              roas: c.roas,
              cacUsd: c.cacUsd,
              leads: c.leads,
              dealsWon: c.dealsWon,
            })),
          }),
          schema
        );
      } catch {
        const sorted = [...snapshot.attribution].sort((a, b) => b.roas - a.roas);
        const top = sorted[0];
        const bottom = sorted[sorted.length - 1];
        recommendation = {
          headlineEn: `Reallocate 20% budget toward top-ROAS channels (${top?.channel || 'whatsapp_crm'}) for +1.4x blended lift`,
          headlineAr: `إعادة توجيه 20% من الميزانية نحو القنوات الأعلى عائداً (${top?.channel || 'whatsapp_crm'}) لرفع العائد بمقدار +1.4x`,
          projectedRoasLift: '+18% to +26% Net Revenue Lift',
          reallocationPlan: sorted.slice(0, 4).map((c, idx) => ({
            channel: c.channel,
            action: idx < 2 ? 'scale' : c.channel === bottom?.channel ? 'reallocate' : 'hold',
            deltaPct: idx === 0 ? 25 : idx === 1 ? 15 : c.channel === bottom?.channel ? -20 : 0,
            reasonEn:
              idx < 2
                ? `High efficiency at ${c.roas}x ROAS and $${c.cacUsd} CAC—increase daily budget cap.`
                : `Optimize landing offer and shift underperforming spend into WhatsApp + Google high-intent.`,
            reasonAr:
              idx < 2
                ? `كفاءة عالية بعائد ${c.roas}x وتكلفة استحواذ $${c.cacUsd}—يُنصح برفع السقف اليومي.`
                : `تحسين صفحة العرض وتحويل الإنفاق الأضعف نحو قنوات النية الشرائية العالية.`,
          })),
          next30DayPrioritiesEn: [
            'Scale winning WhatsApp Instant Quote CTA across all paid social ad sets',
            'Launch bilingual SEO/GEO comparison pages to lower blended acquisition cost',
            'Automate 24-hour proposal follow-up reminders to increase deal close rate',
          ],
          next30DayPrioritiesAr: [
            'تعميم زر التسعير الفوري عبر واتساب الفائز على جميع حملات الإعلانات المدفوعة',
            'نشر صفحات المقارنة ثنائية اللغة لتحسين الظهور العضوي وخفض تكلفة الاستحواذ',
            'أتمتة متابعة العروض خلال 24 ساعة لرفع نسبة إغلاق الصفقات',
          ],
        };
      }

      res.json({ recommendation });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to generate ROAS recommendation.';
      res.status(500).json({ error: msg });
    }
  });

  // 8. One-Click Full End-to-End Go-To-Market Auto-Orchestrator
  app.post('/api/e2e/orchestrate-launch', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug = cleanTenantSlug(req.body?.tenantSlug);
      if (!tenantSlug) {
        res.status(400).json({ error: 'Invalid tenantSlug.' });
        return;
      }
      const brandName = cleanText(req.body?.brandName, 160) || 'End-to-End Marketing Platform';
      const goal = cleanText(req.body?.goal, 280) || 'Launch flagship commercial offer and double qualified pipeline in 30 days';
      const domainUrl = sanitizeHttpUrl(req.body?.domainUrl) || 'https://marketing-ye.online';

      const schema = {
        type: 'object',
        properties: {
          campaignName: { type: 'string' },
          postTitleEn: { type: 'string' },
          postTitleAr: { type: 'string' },
          postCaptionEn: { type: 'string' },
          postCaptionAr: { type: 'string' },
          workflowNameEn: { type: 'string' },
          workflowNameAr: { type: 'string' },
          intelTitleEn: { type: 'string' },
          intelTitleAr: { type: 'string' },
          intelSummaryEn: { type: 'string' },
          intelSummaryAr: { type: 'string' },
          expNameEn: { type: 'string' },
          expNameAr: { type: 'string' },
          expHypothesisEn: { type: 'string' },
          expHypothesisAr: { type: 'string' },
        },
        required: [
          'campaignName',
          'postTitleEn',
          'postTitleAr',
          'postCaptionEn',
          'postCaptionAr',
          'workflowNameEn',
          'workflowNameAr',
          'intelTitleEn',
          'intelTitleAr',
          'intelSummaryEn',
          'intelSummaryAr',
          'expNameEn',
          'expNameAr',
          'expHypothesisEn',
          'expHypothesisAr',
        ],
      };

      let bundle: {
        campaignName: string;
        postTitleEn: string;
        postTitleAr: string;
        postCaptionEn: string;
        postCaptionAr: string;
        workflowNameEn: string;
        workflowNameAr: string;
        intelTitleEn: string;
        intelTitleAr: string;
        intelSummaryEn: string;
        intelSummaryAr: string;
        expNameEn: string;
        expNameAr: string;
        expHypothesisEn: string;
        expHypothesisAr: string;
      };

      try {
        bundle = await runGeminiJson(
          'You are an End-to-End Commercial Growth Orchestrator. Generate one tightly coordinated bilingual (EN/AR) launch kit connecting a flagship content post, an automated lead-closing journey, a high-intent SEO/GEO market gap, and a conversion A/B test.',
          JSON.stringify({ brandName, goal, domainUrl }),
          schema
        );
      } catch {
        bundle = {
          campaignName: `${brandName} 30-Day Growth Launch`,
          postTitleEn: `${brandName}: End-to-End Commercial Offer`,
          postTitleAr: `${brandName}: العرض التجاري المتكامل`,
          postCaptionEn: `${goal}. Get your branded proposal and fast-track implementation directly from ${brandName}.`,
          postCaptionAr: `انطلق بنمو قابل للقياس مع ${brandName}. احصل على عرضك المخصص وخطة التنفيذ الفورية الآن.`,
          workflowNameEn: `${brandName}: 30-Day Launch Lead Closer`,
          workflowNameAr: `${brandName}: محرك إغلاق عملاء الإطلاق`,
          intelTitleEn: `${brandName}: High-Intent Commercial Opportunity Cluster`,
          intelTitleAr: `${brandName}: فجوة الطلب التجاري عالي النية`,
          intelSummaryEn: `Immediate share-of-voice upside for ${brandName} via bilingual landing pages and WhatsApp instant quoting.`,
          intelSummaryAr: `فرصة نمو فورية لـ ${brandName} عبر صفحات هبوط ثنائية اللغة والتسعير الفوري عبر واتساب.`,
          expNameEn: `${brandName}: Instant Quote Landing vs. Standard Brochure`,
          expNameAr: `${brandName}: صفحة التسعير الفوري مقابل الكتيب التقليدي`,
          expHypothesisEn: 'Showing transparent tier ROI + instant WhatsApp quote lifts qualified deal starts by 35%.',
          expHypothesisAr: 'عرض العائد المتوقع مع زر تسعير واتساب فوري يرفع الصفقات المؤهلة بنسبة 35%.',
        };
      }

      await Promise.all([
        createCalendarPost({
          tenantSlug,
          channel: 'instagram',
          campaignName: cleanText(bundle.campaignName, 140),
          titleEn: cleanText(bundle.postTitleEn, 220),
          titleAr: cleanText(bundle.postTitleAr, 220),
          captionEn: cleanText(bundle.postCaptionEn, 1800),
          captionAr: cleanText(bundle.postCaptionAr, 1800),
          mediaPrompt: `Flagship editorial launch visual for ${brandName}: ${bundle.campaignName}`,
          utmLink: buildUtmLink(domainUrl, 'instagram', bundle.campaignName),
          scheduledAt: new Date(Date.now() + 86400000).toISOString(),
          status: 'scheduled',
          approvalBy: 'E2E Auto-Orchestrator',
        }),
        createAutomationWorkflow({
          tenantSlug,
          nameEn: cleanText(bundle.workflowNameEn, 200),
          nameAr: cleanText(bundle.workflowNameAr, 200),
          triggerEvent: 'new_lead_captured',
          audienceSegment: 'Launch Campaign Leads',
          channelMix: 'WhatsApp + Email + Proposals',
          steps: [
            {
              order: 1,
              channel: 'WhatsApp',
              delayLabel: 'Instant (0m)',
              actionEn: `Deliver ${bundle.campaignName} offer deck & instant quote link`,
              actionAr: `إرسال ملف عرض ${bundle.campaignName} مع رابط التسعير الفوري`,
            },
            {
              order: 2,
              channel: 'Email + Proposals',
              delayLabel: '+2 hours',
              actionEn: 'Auto-open tailored proposal + RFP chat room for immediate closing',
              actionAr: 'فتح عرض سعر مخصص وغرفة محادثة RFP لإغلاق الصفقة بسرعة',
            },
          ],
          status: 'active',
        }),
        createMarketIntel({
          tenantSlug,
          intelType: 'seo_geo_gap',
          nameEn: cleanText(bundle.intelTitleEn, 200),
          nameAr: cleanText(bundle.intelTitleAr, 200),
          domainUrl,
          summaryEn: cleanText(bundle.intelSummaryEn, 900),
          summaryAr: cleanText(bundle.intelSummaryAr, 900),
          strengthScore: 88,
          opportunities: [
            `Launch dedicated ${bundle.campaignName} bilingual landing page`,
            'Connect Google Maps local proof + client e-sign conversion flow',
          ],
          keywords: [brandName, bundle.campaignName, 'end-to-end marketing'],
        }),
        createMarketingExperiment({
          tenantSlug,
          nameEn: cleanText(bundle.expNameEn, 200),
          nameAr: cleanText(bundle.expNameAr, 200),
          channel: 'meta_ads',
          hypothesisEn: cleanText(bundle.expHypothesisEn, 500),
          hypothesisAr: cleanText(bundle.expHypothesisAr, 500),
          variantALabel: 'Control A: Classic Offer',
          variantBLabel: 'Challenger B: Instant Quote + ROI Proof',
          variantAConversionPct: 2.7,
          variantBConversionPct: 4.1,
          spendUsd: 800,
          revenueUsd: 4200,
        }),
      ]);

      const snapshot = await getE2eMarketingSnapshot(tenantSlug);
      res.status(201).json({ orchestrated: true, campaignName: bundle.campaignName, snapshot });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to orchestrate end-to-end launch.';
      res.status(500).json({ error: msg });
    }
  });
}
