import 'dotenv/config';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { registerPortalAuthRoutes } from './server/portalAuth';
import { registerAiConciergeRoutes } from './server/aiConcierge';
import { registerCommerceEngineRoutes } from './server/commerceEngine';
import { registerPlatformEngineRoutes } from './server/platformEngine.ts';
import { registerDealsMapsRoutes } from './server/dealsMapsEngine.ts';
import { registerOpsHubRoutes } from './server/opsHubEngine.ts';
import { registerE2eMarketingRoutes } from './server/e2eMarketingEngine.ts';
import { registerDirectAgencyIdRoutes } from './server/directAgencyIdEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared server-side Gemini clients (GEMINI_API_KEY never exposed to browser)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    timeout: 120_000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client for Omni Flash video generation
const mediaBetaAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    timeout: 300_000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client for Gemini 3.8 TTS single & dual-speaker voice generation
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    timeout: 120_000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const MODEL_NAME = 'gemini-4-hydrogen';
const PRO_MODEL_NAME = 'gemini-4-neon';
const IMAGE_MODEL_STANDARD = 'gemini-3.1-flash-lite-image';
const IMAGE_MODEL_PRO = 'gemini-nano-banana-3';
const VIDEO_MODEL = 'gemini-omni-1.2-flash';
const TTS_MODEL_SINGLE = 'gemini-3.8-flash-lite-tts';
const TTS_MODEL_DIALOGUE = 'gemini-3.8-flash-tts';

const ALLOWED_GOALS = new Set([
  'launch',
  'lead_gen',
  'brand_trust',
  'retention',
  'gcc_expansion',
]);

// ---------- SSRF Validation Helpers ----------

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateIp(ip: string): boolean {
  const ipVersion = net.isIP(ip);
  if (ipVersion === 4) {
    return isPrivateIpv4(ip);
  }
  if (ipVersion === 6) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA fc00::/7
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice(7);
      if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
    }
    return false;
  }
  return true;
}

async function validatePublicUrl(rawUrl: string): Promise<URL> {
  if (typeof rawUrl !== 'string' || rawUrl.length < 8 || rawUrl.length > 300) {
    throw new Error('Invalid URL length.');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Malformed URL.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http and https URLs are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Credentials in URL are not allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Internal hostnames are not permitted.');
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Private or loopback IP addresses are not permitted.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Hostname could not be resolved.');
  }
  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error('Resolved address is private or loopback.');
    }
  }
  return parsed;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractHtmlSummary(html: string) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]).slice(0, 180) : '';

  const metaDescMatch =
    html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i) ||
    html.match(/<meta[^>]*content=["']([\s\S]*?)["'][^>]*name=["']description["'][^>]*>/i);
  const metaDescription = metaDescMatch ? decodeHtmlEntities(metaDescMatch[1]).slice(0, 320) : '';

  const hasOpenGraph = /<meta[^>]*property=["']og:(title|description|image)["']/i.test(html);

  const langMatch = html.match(/<html[^>]*lang=["']([^"']+)["']/i);
  const detectedLanguage = langMatch ? langMatch[1].trim().slice(0, 20) : 'unspecified';

  const headingMatches = [...html.matchAll(/<h[1-2][^>]*>([\s\S]*?)<\/h[1-2]>/gi)];
  const headings = headingMatches
    .map((m) => decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' ')))
    .filter((h) => h.length >= 2)
    .slice(0, 8);

  const cleanedBody = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  const textSnippet = decodeHtmlEntities(cleanedBody).slice(0, 900);

  return {
    pageTitle,
    metaDescription,
    hasOpenGraph,
    detectedLanguage,
    headings,
    textSnippet,
  };
}

async function fetchSiteSafely(rawUrl: string) {
  const start = Date.now();
  let currentUrl = await validatePublicUrl(rawUrl);

  let response: Response | null = null;
  for (let hop = 0; hop < 4; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'MarketingCustomStudioBot/1.0 (+live-audit)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
          'Accept-Language': 'ar,en;q=0.9',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) break;
      const nextRaw = new URL(location, currentUrl).toString();
      currentUrl = await validatePublicUrl(nextRaw);
      continue;
    }
    break;
  }

  const responseTimeMs = Date.now() - start;
  if (!response) {
    throw new Error('No response received from site.');
  }

  // Cap downloaded bytes at 250KB
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  const maxBytes = 250_000;
  if (reader) {
    while (totalBytes < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      totalBytes += value.byteLength;
    }
    try {
      await reader.cancel();
    } catch {
      // ignore cancel errors
    }
  }

  const html = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
  const parsed = extractHtmlSummary(html);

  return {
    url: currentUrl.toString(),
    reachable: response.status >= 200 && response.status < 400,
    httpStatus: response.status,
    responseTimeMs,
    pageTitle: parsed.pageTitle || currentUrl.hostname,
    metaDescription: parsed.metaDescription,
    detectedLanguage: parsed.detectedLanguage,
    headings: parsed.headings,
    textSnippet: parsed.textSnippet,
    hasSsl: currentUrl.protocol === 'https:',
    hasMetaDescription: parsed.metaDescription.length > 0,
    hasOpenGraph: parsed.hasOpenGraph,
    auditedAt: new Date().toISOString(),
  };
}

// ---------- Gemini JSON Schema for Bilingual Marketing Plan ----------

const bilingualTextSchema = {
  type: 'object',
  properties: {
    en: { type: 'string', description: 'Executive English copy.' },
    ar: { type: 'string', description: 'Natural, executive Modern Standard Arabic copy suited to Yemen and Gulf B2B/B2C audiences.' },
  },
  required: ['en', 'ar'],
};

const marketingPlanSchema = {
  type: 'object',
  properties: {
    titleEn: { type: 'string', description: 'Concise campaign plan title in English (max 120 chars).' },
    titleAr: { type: 'string', description: 'Concise campaign plan title in Arabic (max 120 chars).' },
    executiveSummary: bilingualTextSchema,
    positioningStatement: bilingualTextSchema,
    uniqueValueProps: {
      type: 'array',
      items: bilingualTextSchema,
      description: '3 to 4 sharp value propositions.',
    },
    siteAuditFindings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          area: bilingualTextSchema,
          observation: bilingualTextSchema,
          action: bilingualTextSchema,
          priority: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
        required: ['area', 'observation', 'action', 'priority'],
      },
      description: '4 concrete SEO, trust, UX, and conversion audit findings grounded in the live site scan.',
    },
    icpPersonas: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          role: bilingualTextSchema,
          painPoints: bilingualTextSchema,
          buyingTrigger: bilingualTextSchema,
          bestChannel: bilingualTextSchema,
        },
        required: ['role', 'painPoints', 'buyingTrigger', 'bestChannel'],
      },
      description: '3 realistic buyer personas for Yemen and/or GCC markets.',
    },
    channelStrategy: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          channel: { type: 'string', description: 'Channel name (e.g. WhatsApp Business & Direct Outreach, Meta Ads (Facebook/Instagram), TikTok & Short Video, Google Search & SEO, Field Sales & Trade Associations).' },
          objective: bilingualTextSchema,
          tactics: bilingualTextSchema,
          cadence: bilingualTextSchema,
          budgetSharePercent: { type: 'number', description: 'Percentage of marketing budget (all items sum to 100).' },
        },
        required: ['channel', 'objective', 'tactics', 'cadence', 'budgetSharePercent'],
      },
      description: '4 to 5 prioritized acquisition channels.',
    },
    contentCalendar: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          weekNumber: { type: 'integer' },
          theme: bilingualTextSchema,
          deliverables: bilingualTextSchema,
          primaryCta: bilingualTextSchema,
          channelFocus: { type: 'string' },
        },
        required: ['weekNumber', 'theme', 'deliverables', 'primaryCta', 'channelFocus'],
      },
      description: '4 weekly sprints covering a 30-day execution calendar.',
    },
    whatsappScripts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          scenario: bilingualTextSchema,
          messageEn: { type: 'string' },
          messageAr: { type: 'string' },
        },
        required: ['scenario', 'messageEn', 'messageAr'],
      },
      description: '3 ready-to-send WhatsApp Business outreach / follow-up scripts in EN and AR.',
    },
    adCopies: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          platform: { type: 'string' },
          headlineEn: { type: 'string' },
          headlineAr: { type: 'string' },
          bodyEn: { type: 'string' },
          bodyAr: { type: 'string' },
          ctaEn: { type: 'string' },
          ctaAr: { type: 'string' },
        },
        required: ['platform', 'headlineEn', 'headlineAr', 'bodyEn', 'bodyAr', 'ctaEn', 'ctaAr'],
      },
      description: '3 ready-to-launch paid ad creatives (Meta, Google Search, LinkedIn/TikTok).',
    },
    videoHooks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          format: { type: 'string' },
          hookEn: { type: 'string' },
          hookAr: { type: 'string' },
          storyboardEn: { type: 'string' },
          storyboardAr: { type: 'string' },
        },
        required: ['format', 'hookEn', 'hookAr', 'storyboardEn', 'storyboardAr'],
      },
      description: '2 high-retention short-form video / reel scripts (30-45 sec).',
    },
    budgetAllocation: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: bilingualTextSchema,
          percent: { type: 'number' },
          amountUsd: { type: 'number' },
          rationale: bilingualTextSchema,
        },
        required: ['category', 'percent', 'amountUsd', 'rationale'],
      },
      description: '4 to 5 budget buckets summing to the requested monthly budget in USD.',
    },
    kpiTargets: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          metric: bilingualTextSchema,
          target30d: { type: 'string' },
          target90d: { type: 'string' },
          measurement: bilingualTextSchema,
        },
        required: ['metric', 'target30d', 'target90d', 'measurement'],
      },
      description: '5 measurable commercial KPIs with 30-day and 90-day targets.',
    },
  },
  required: [
    'titleEn',
    'titleAr',
    'executiveSummary',
    'positioningStatement',
    'uniqueValueProps',
    'siteAuditFindings',
    'icpPersonas',
    'channelStrategy',
    'contentCalendar',
    'whatsappScripts',
    'adCopies',
    'videoHooks',
    'budgetAllocation',
    'kpiTargets',
  ],
};

async function createInteractionWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('429') || msg.includes('503') || msg.includes('UNAVAILABLE');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 900 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

// ---------- Express App Setup ----------

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  const multimodalJsonParser = express.json({ limit: '18mb' });
  app.use('/api/ai/concierge-chat', multimodalJsonParser);
  app.use('/api/ai/concierge-transcribe', multimodalJsonParser);
  app.use('/api/ai/edit-graphic', multimodalJsonParser);
  app.use('/api/platform/documents', multimodalJsonParser);
  app.use('/api/platform/users', multimodalJsonParser);
  app.use('/api/deals', multimodalJsonParser);
  app.use(express.json({ limit: '512kb' }));
  app.use(express.static(path.resolve(__dirname, 'public')));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, model: MODEL_NAME });
  });

  // Live Site Inspection endpoint (SSRF-hardened)
  app.post('/api/inspect-site', async (req, res) => {
    const rawUrl = req.body?.url;
    if (typeof rawUrl !== 'string' || rawUrl.trim().length < 8) {
      res.status(400).json({ error: 'A valid public https:// or http:// URL is required.' });
      return;
    }

    try {
      const audit = await fetchSiteSafely(rawUrl);
      res.json({ audit });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to reach site.';
      // Distinguish blocked/invalid URLs from unreachable live public domains
      if (
        message.includes('not permitted') ||
        message.includes('not allowed') ||
        message.includes('Malformed') ||
        message.includes('Only http') ||
        message.includes('Invalid URL')
      ) {
        res.status(400).json({ error: message });
        return;
      }

      res.json({
        audit: {
          url: rawUrl.trim(),
          reachable: false,
          httpStatus: null,
          responseTimeMs: null,
          pageTitle: '',
          metaDescription: '',
          detectedLanguage: 'unknown',
          headings: [],
          textSnippet: '',
          hasSsl: rawUrl.trim().startsWith('https://'),
          hasMetaDescription: false,
          hasOpenGraph: false,
          auditedAt: new Date().toISOString(),
          note: `Live fetch note: ${message}`,
        },
      });
    }
  });

  // Generate comprehensive bilingual (AR/EN) marketing plan via Gemini Interactions API
  app.post('/api/generate-plan', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const productionNameEn = typeof body.productionNameEn === 'string' ? body.productionNameEn.trim().slice(0, 120) : '';
    const productionNameAr = typeof body.productionNameAr === 'string' ? body.productionNameAr.trim().slice(0, 120) : '';
    const productionUrl = typeof body.productionUrl === 'string' ? body.productionUrl.trim().slice(0, 300) : '';
    const sectorEn = typeof body.sectorEn === 'string' ? body.sectorEn.trim().slice(0, 120) : '';
    const sectorAr = typeof body.sectorAr === 'string' ? body.sectorAr.trim().slice(0, 120) : '';
    const summaryEn = typeof body.summaryEn === 'string' ? body.summaryEn.trim().slice(0, 1200) : '';
    const summaryAr = typeof body.summaryAr === 'string' ? body.summaryAr.trim().slice(0, 1200) : '';
    const campaignGoal = ALLOWED_GOALS.has(body.campaignGoal) ? body.campaignGoal : 'lead_gen';
    const monthlyBudgetUsd =
      typeof body.monthlyBudgetUsd === 'number' && Number.isFinite(body.monthlyBudgetUsd)
        ? Math.max(100, Math.min(1000000, Math.round(body.monthlyBudgetUsd)))
        : 1500;
    const timeframeDays =
      typeof body.timeframeDays === 'number' && Number.isFinite(body.timeframeDays)
        ? Math.max(7, Math.min(365, Math.round(body.timeframeDays)))
        : 90;
    const targetMarkets = Array.isArray(body.targetMarkets)
      ? body.targetMarkets.filter((m: unknown): m is string => typeof m === 'string' && m.trim().length > 0).slice(0, 10)
      : ["Sana'a", 'Aden'];
    const strategistContext =
      typeof body.strategistContext === 'string' ? body.strategistContext.trim().slice(0, 1000) : '';

    if (!productionNameEn || !productionUrl) {
      res.status(400).json({ error: 'Production name and URL are required.' });
      return;
    }

    // Perform live site audit if client didn't provide a fresh one
    let liveAudit = body.liveAudit;
    if (!liveAudit || typeof liveAudit !== 'object' || typeof liveAudit.auditedAt !== 'string') {
      try {
        liveAudit = await fetchSiteSafely(productionUrl);
      } catch (err) {
        liveAudit = {
          url: productionUrl,
          reachable: false,
          httpStatus: null,
          responseTimeMs: null,
          pageTitle: '',
          metaDescription: '',
          detectedLanguage: 'unknown',
          headings: [],
          textSnippet: '',
          hasSsl: productionUrl.startsWith('https://'),
          hasMetaDescription: false,
          hasOpenGraph: false,
          auditedAt: new Date().toISOString(),
          note: err instanceof Error ? err.message : 'Site unreachable during generation.',
        };
      }
    }

    const systemInstruction = `You are a Principal B2B & Digital Growth Strategist specializing in Yemen, Saudi Arabia (GCC), and MENA digital platforms, SaaS, ERP, and vertical marketplaces.
Your task is to create an executive, deeply practical, bilingual (English AND Arabic) marketing plan grounded in the real live site inspection and regional market realities:
- Respect real local dynamics in Yemen & GCC: WhatsApp Business is the #1 B2B conversion engine, Facebook/Instagram/TikTok dominate discovery, offline trust/field demos & trade associations close high-ticket ERP/fleet/hall deals, and SEO/Google indexing + verified trust signals are crucial for newer .online/.services/.me domains.
- Write idiomatic, authoritative business Arabic (Modern Standard Arabic with natural Gulf/Yemeni commercial clarity—never robotic literal translations) paired with crisp executive English.
- Budget items in budgetAllocation MUST sum exactly to ${monthlyBudgetUsd} USD and percentages MUST sum to 100.
- Channel budgetSharePercent items MUST sum to 100.
- Keep copy sharp, concrete, and immediately usable by a founder or marketing team (real WhatsApp scripts with placeholders like [Client Name], real ad headlines, specific cities and buyer roles).`;

    const promptInput = JSON.stringify(
      {
        production: {
          nameEn: productionNameEn,
          nameAr: productionNameAr,
          url: productionUrl,
          sectorEn,
          sectorAr,
          summaryEn,
          summaryAr,
        },
        campaignParameters: {
          goal: campaignGoal,
          monthlyBudgetUsd,
          timeframeDays,
          targetMarkets,
          additionalContext: strategistContext || 'None specified',
        },
        liveSiteInspection: {
          reachable: Boolean(liveAudit.reachable),
          httpStatus: liveAudit.httpStatus ?? null,
          responseTimeMs: liveAudit.responseTimeMs ?? null,
          pageTitle: String(liveAudit.pageTitle || '').slice(0, 180),
          metaDescription: String(liveAudit.metaDescription || '').slice(0, 320),
          detectedLanguage: String(liveAudit.detectedLanguage || 'unknown'),
          hasSsl: Boolean(liveAudit.hasSsl),
          hasMetaDescription: Boolean(liveAudit.hasMetaDescription),
          hasOpenGraph: Boolean(liveAudit.hasOpenGraph),
          headings: Array.isArray(liveAudit.headings) ? liveAudit.headings.slice(0, 8) : [],
          textSnippet: String(liveAudit.textSnippet || '').slice(0, 700),
          note: liveAudit.note ? String(liveAudit.note).slice(0, 200) : '',
        },
      },
      null,
      2
    );

    try {
      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: systemInstruction,
          input: `Generate a complete bilingual (EN/AR) marketing plan for this live production based on the data below:\n\n${promptInput}`,
          generation_config: {
            thinking_level: 'medium',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: marketingPlanSchema,
          },
          store: false,
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
        return;
      }

      const parsed = JSON.parse(rawJson);
      const { titleEn, titleAr, ...planContent } = parsed;

      res.json({
        titleEn: String(titleEn || `${productionNameEn} Growth Plan`).slice(0, 180),
        titleAr: String(titleAr || `خطة نمو ${productionNameAr || productionNameEn}`).slice(0, 180),
        liveAudit,
        planContent,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to generate marketing plan.';
      console.error('Gemini generation error:', message);
      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error: 'API key authentication failed. Please verify your GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'Rate limit reached on Gemini API. Wait a moment and try again, or upgrade your API key tier in Settings > Secrets.',
        });
        return;
      }
      res.status(500).json({ error: `Plan generation failed: ${message}` });
    }
  });

  // ---------- Media Marketing Package Generation (Free-tier gemini-4-hydrogen) ----------

  const SAFE_HEX = /^#[0-9a-fA-F]{6}$/;
  function safeHex(val: unknown, fallback: string): string {
    return typeof val === 'string' && SAFE_HEX.test(val.trim()) ? val.trim() : fallback;
  }

  function sanitizeSvgElements(raw: unknown): string {
    if (typeof raw !== 'string') {
      return '<rect x="20" y="20" width="80" height="80" rx="18" fill="none" stroke="currentColor" stroke-width="8" /><circle cx="60" cy="60" r="18" fill="currentColor" />';
    }
    // Strip any script/style/event handlers or disallowed tags; permit only clean geometric primitives
    const allowedTags = new Set(['path', 'rect', 'circle', 'polygon', 'line', 'polyline']);
    const allowedAttrs = new Set([
      'd', 'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r',
      'points', 'x1', 'y1', 'x2', 'y2', 'fill', 'stroke', 'stroke-width',
      'stroke-linecap', 'stroke-linejoin', 'opacity',
    ]);
    const cleanedElements: string[] = [];
    const tagRegex = /<([a-zA-Z]+)\s+([^>]*?)\/?>(?:<\/\1>)?/g;
    let match: RegExpExecArray | null;
    while ((match = tagRegex.exec(raw)) !== null && cleanedElements.length < 12) {
      const tag = match[1].toLowerCase();
      if (!allowedTags.has(tag)) continue;
      const attrsStr = match[2];
      const safeAttrPairs: string[] = [];
      const attrRegex = /([a-zA-Z-]+)\s*=\s*"([^"]*)"/g;
      let attrMatch: RegExpExecArray | null;
      while ((attrMatch = attrRegex.exec(attrsStr)) !== null) {
        const attrName = attrMatch[1].toLowerCase();
        const attrVal = attrMatch[2].trim();
        if (!allowedAttrs.has(attrName)) continue;
        if (/javascript:|url\(|expression\(|data:/i.test(attrVal)) continue;
        if (attrVal.length > 260) continue;
        // Ensure strictly safe characters for SVG geometry & color values
        if (!/^[a-zA-Z0-9#.,\s\-+/%()]+$/.test(attrVal)) continue;
        safeAttrPairs.push(`${attrName}="${attrVal}"`);
      }
      if (safeAttrPairs.length > 0) {
        cleanedElements.push(`<${tag} ${safeAttrPairs.join(' ')} />`);
      }
    }
    if (cleanedElements.length === 0) {
      return '<rect x="18" y="18" width="84" height="84" rx="20" fill="none" stroke="#FFFFFF" stroke-width="7" /><path d="M40 76 L60 36 L80 76 Z" fill="#FFFFFF" />';
    }
    return cleanedElements.join('');
  }

  function buildUtmUrl(baseUrl: string, platform: string, slug: string): string {
    try {
      const u = new URL(baseUrl);
      u.searchParams.set('utm_source', platform);
      u.searchParams.set('utm_medium', 'social');
      u.searchParams.set('utm_campaign', `${slug}_launch`);
      return u.toString();
    } catch {
      return baseUrl;
    }
  }

  const mediaPackageSchema = {
    type: 'object',
    properties: {
      brand: {
        type: 'object',
        properties: {
          tagline: bilingualTextSchema,
          palette: {
            type: 'object',
            properties: {
              primary: { type: 'string', description: 'Primary brand hex color e.g. #0F766E' },
              secondary: { type: 'string', description: 'Secondary complementary hex color e.g. #134E4A' },
              accent: { type: 'string', description: 'High-contrast accent hex color e.g. #D97706' },
              darkBg: { type: 'string', description: 'Deep dark canvas hex color e.g. #0F172A' },
              lightBg: { type: 'string', description: 'Clean off-white hex color e.g. #F8FAFC' },
            },
            required: ['primary', 'secondary', 'accent', 'darkBg', 'lightBg'],
          },
          monogram: { type: 'string', description: '1-2 uppercase letter brand monogram e.g. OX, QW, EL' },
          svgInnerElements: {
            type: 'string',
            description: 'Clean geometric SVG inner elements (<path>, <rect>, <circle>, <polygon>, <line>) designed for viewBox="0 0 120 120" using #FFFFFF and accent hex colors. No <svg> wrapper tag.',
          },
          ogTitleEn: { type: 'string' },
          ogTitleAr: { type: 'string' },
          ogDescriptionEn: { type: 'string' },
          ogDescriptionAr: { type: 'string' },
        },
        required: [
          'tagline',
          'palette',
          'monogram',
          'svgInnerElements',
          'ogTitleEn',
          'ogTitleAr',
          'ogDescriptionEn',
          'ogDescriptionAr',
        ],
      },
      imageSpecs: {
        type: 'array',
        description: 'Exactly 4 multi-format marketing visual specs: square_feed, portrait_feed, story_vertical, wide_banner.',
        items: {
          type: 'object',
          properties: {
            kind: {
              type: 'string',
              enum: ['square_feed', 'portrait_feed', 'story_vertical', 'wide_banner'],
            },
            kicker: bilingualTextSchema,
            headline: bilingualTextSchema,
            subheadline: bilingualTextSchema,
            cta: bilingualTextSchema,
            highlights: {
              type: 'array',
              items: bilingualTextSchema,
              description: '3 crisp short benefit bullets (max 6 words each).',
            },
          },
          required: ['kind', 'kicker', 'headline', 'subheadline', 'cta', 'highlights'],
        },
      },
      videoScenes: {
        type: 'array',
        description: 'Exactly 4 kinetic promo video scenes totaling 12 seconds (3 seconds each): Hook, Solution, Capabilities, Brand CTA.',
        items: {
          type: 'object',
          properties: {
            sceneNumber: { type: 'integer' },
            durationSec: { type: 'number' },
            kicker: bilingualTextSchema,
            headline: bilingualTextSchema,
            body: bilingualTextSchema,
            accentStyle: { type: 'string', enum: ['primary', 'accent', 'dark'] },
          },
          required: ['sceneNumber', 'durationSec', 'kicker', 'headline', 'body', 'accentStyle'],
        },
      },
      socialPosts: {
        type: 'array',
        description: 'Exactly 6 platform-native social posts for x, whatsapp, facebook, instagram, tiktok, linkedin.',
        items: {
          type: 'object',
          properties: {
            platform: {
              type: 'string',
              enum: ['x', 'whatsapp', 'facebook', 'instagram', 'tiktok', 'linkedin'],
            },
            bestTimeMena: { type: 'string', description: 'Optimal posting time in Arabia Standard Time (AST / GMT+3).' },
            recommendedAsset: { type: 'string' },
            captionEn: { type: 'string' },
            captionAr: { type: 'string' },
            hashtagsEn: { type: 'array', items: { type: 'string' } },
            hashtagsAr: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'platform',
            'bestTimeMena',
            'recommendedAsset',
            'captionEn',
            'captionAr',
            'hashtagsEn',
            'hashtagsAr',
          ],
        },
      },
    },
    required: ['brand', 'imageSpecs', 'videoScenes', 'socialPosts'],
  };

  app.post('/api/generate-media-pack', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const productionSlug = typeof body.productionSlug === 'string' ? body.productionSlug.trim().slice(0, 64) : 'platform';
    const productionNameEn = typeof body.productionNameEn === 'string' ? body.productionNameEn.trim().slice(0, 120) : '';
    const productionNameAr = typeof body.productionNameAr === 'string' ? body.productionNameAr.trim().slice(0, 120) : '';
    const productionUrl = typeof body.productionUrl === 'string' ? body.productionUrl.trim().slice(0, 300) : '';
    const sectorEn = typeof body.sectorEn === 'string' ? body.sectorEn.trim().slice(0, 120) : '';
    const sectorAr = typeof body.sectorAr === 'string' ? body.sectorAr.trim().slice(0, 120) : '';
    const summaryEn = typeof body.summaryEn === 'string' ? body.summaryEn.trim().slice(0, 1200) : '';
    const summaryAr = typeof body.summaryAr === 'string' ? body.summaryAr.trim().slice(0, 1200) : '';
    const targetMarkets = Array.isArray(body.targetMarkets)
      ? body.targetMarkets.filter((m: unknown): m is string => typeof m === 'string').slice(0, 10)
      : ["Sana'a", 'Aden'];
    const campaignGoal = ALLOWED_GOALS.has(body.campaignGoal) ? body.campaignGoal : 'lead_gen';
    const positioningHint = typeof body.positioningHint === 'string' ? body.positioningHint.trim().slice(0, 600) : '';

    if (!productionNameEn || !productionUrl) {
      res.status(400).json({ error: 'Production name and URL are required.' });
      return;
    }

    const systemInstruction = `You are a Principal Brand Creative Director & Social Media Growth Strategist specializing in Yemen, Saudi Arabia (GCC), and MENA digital platforms.
Produce a sharp, executive bilingual (English + Arabic) Media Marketing Package specification:
- Brand Palette: Choose authoritative, domain-native hex colors (no generic purple gradients).
- SVG Emblem: Craft 3 to 6 clean, bold geometric SVG primitives (<path>, <rect>, <circle>, <polygon>, <line>) centered in a 120x120 viewBox that symbolize the platform's exact industry (e.g. industrial prism/shield for OxenGL ERP, leaf/grid for Qat World agri, archway/calendar for EventLedger, logistics chevron/wheel for Trucker YE, gear/bolt for SpareParts YE, commerce cube/node for Trading YE). Use #FFFFFF and your accent hex color.
- Image Headlines: Keep headlines punchy (4-8 words max) so they render cleanly at large display typography sizes on 1080x1080, 1080x1350, 1080x1920, and 1200x630 creatives.
- Video Scenes: Exactly 4 scenes of 3 seconds each (12s total) with ultra-scannable headlines (3-6 words) and 1-sentence body copy.
- Social Posts: Tailor tone natively for X (concise <= 220 chars), WhatsApp Business (conversational B2B message with clear call-to-action), Facebook (engaging community/business post), Instagram (visual-first with spacing), TikTok (hook-driven short caption), and LinkedIn (executive B2B positioning). Write idiomatic Modern Standard Arabic paired with crisp English.`;

    try {
      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: systemInstruction,
          input: `Generate a complete bilingual Media Marketing Package for:\n${JSON.stringify(
            {
              productionNameEn,
              productionNameAr,
              productionUrl,
              sectorEn,
              sectorAr,
              summaryEn,
              summaryAr,
              targetMarkets,
              campaignGoal,
              positioningHint,
            },
            null,
            2
          )}`,
          generation_config: { thinking_level: 'medium' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: mediaPackageSchema,
          },
          store: false,
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty media specification.' });
        return;
      }

      const parsed = JSON.parse(rawJson);

      const dimensionsMap: Record<string, { w: number; h: number; labelEn: string; labelAr: string }> = {
        square_feed: { w: 1080, h: 1080, labelEn: 'Instagram & Facebook Square (1:1)', labelAr: 'منشور مربع إنستغرام وفيسبوك' },
        portrait_feed: { w: 1080, h: 1350, labelEn: 'Feed Portrait Carousel (4:5)', labelAr: 'تصميم طولي للخلاصة' },
        story_vertical: { w: 1080, h: 1920, labelEn: 'TikTok, Reels & WhatsApp Status (9:16)', labelAr: 'ستوري ريلز وتيك توك وحالة واتساب' },
        wide_banner: { w: 1200, h: 630, labelEn: 'X, LinkedIn & OpenGraph Banner (16:9)', labelAr: 'بانر إكس ولينكدإن ومعاينة الروابط' },
      };

      const platformLabels: Record<string, string> = {
        x: 'X (Twitter)',
        whatsapp: 'WhatsApp Business',
        facebook: 'Facebook',
        instagram: 'Instagram',
        tiktok: 'TikTok',
        linkedin: 'LinkedIn',
      };

      const palette = {
        primary: safeHex(parsed.brand?.palette?.primary, '#0F766E'),
        secondary: safeHex(parsed.brand?.palette?.secondary, '#134E4A'),
        accent: safeHex(parsed.brand?.palette?.accent, '#D97706'),
        darkBg: safeHex(parsed.brand?.palette?.darkBg, '#0F172A'),
        lightBg: safeHex(parsed.brand?.palette?.lightBg, '#F8FAFC'),
      };

      const imageSpecs = (Array.isArray(parsed.imageSpecs) ? parsed.imageSpecs : []).map(
        (spec: Record<string, unknown>) => {
          const kind = typeof spec.kind === 'string' && dimensionsMap[spec.kind] ? spec.kind : 'square_feed';
          const dims = dimensionsMap[kind];
          return {
            kind,
            labelEn: dims.labelEn,
            labelAr: dims.labelAr,
            width: dims.w,
            height: dims.h,
            kicker: spec.kicker,
            headline: spec.headline,
            subheadline: spec.subheadline,
            cta: spec.cta,
            highlights: Array.isArray(spec.highlights) ? spec.highlights.slice(0, 3) : [],
          };
        }
      );

      const socialPosts = (Array.isArray(parsed.socialPosts) ? parsed.socialPosts : []).map(
        (post: Record<string, unknown>) => {
          const platform = typeof post.platform === 'string' && platformLabels[post.platform] ? post.platform : 'x';
          return {
            platform,
            platformLabel: platformLabels[platform],
            bestTimeMena: String(post.bestTimeMena || '7:30 PM AST'),
            recommendedAsset: String(post.recommendedAsset || 'Square 1:1 / Video'),
            captionEn: String(post.captionEn || ''),
            captionAr: String(post.captionAr || ''),
            hashtagsEn: Array.isArray(post.hashtagsEn) ? post.hashtagsEn.map(String).slice(0, 8) : [],
            hashtagsAr: Array.isArray(post.hashtagsAr) ? post.hashtagsAr.map(String).slice(0, 8) : [],
            utmUrl: buildUtmUrl(productionUrl, platform, productionSlug),
          };
        }
      );

      const videoScenes = (Array.isArray(parsed.videoScenes) ? parsed.videoScenes : [])
        .slice(0, 4)
        .map((scene: Record<string, unknown>, idx: number) => ({
          sceneNumber: idx + 1,
          durationSec: 3,
          kicker: scene.kicker,
          headline: scene.headline,
          body: scene.body,
          accentStyle:
            scene.accentStyle === 'accent' || scene.accentStyle === 'dark' ? scene.accentStyle : 'primary',
        }));

      res.json({
        mediaPackage: {
          productionSlug,
          productionNameEn,
          productionNameAr,
          productionUrl,
          generatedAt: new Date().toISOString(),
          brand: {
            brandNameEn: productionNameEn,
            brandNameAr: productionNameAr || productionNameEn,
            tagline: parsed.brand?.tagline || { en: sectorEn, ar: sectorAr },
            palette,
            monogram: String(parsed.brand?.monogram || productionNameEn.slice(0, 2)).toUpperCase().slice(0, 2),
            svgInnerElements: sanitizeSvgElements(parsed.brand?.svgInnerElements),
            ogTitleEn: String(parsed.brand?.ogTitleEn || productionNameEn).slice(0, 140),
            ogTitleAr: String(parsed.brand?.ogTitleAr || productionNameAr || productionNameEn).slice(0, 140),
            ogDescriptionEn: String(parsed.brand?.ogDescriptionEn || summaryEn).slice(0, 240),
            ogDescriptionAr: String(parsed.brand?.ogDescriptionAr || summaryAr || summaryEn).slice(0, 240),
          },
          imageSpecs,
          videoScenes,
          socialPosts,
          publishedPlatforms: {},
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to generate media package.';
      console.error('Media package generation error:', message);
      res.status(500).json({ error: `Media package generation failed: ${message}` });
    }
  });

  // SSRF-hardened Webhook Auto-Publish endpoint (Make.com, Zapier, n8n, Buffer, custom CMS)
  app.post('/api/publish-webhook', async (req, res) => {
    const webhookUrl = req.body?.webhookUrl;
    const payload = req.body?.payload;

    if (typeof webhookUrl !== 'string' || !webhookUrl.trim().startsWith('https://')) {
      res.status(400).json({ error: 'A valid public https:// webhook URL is required.' });
      return;
    }

    if (!payload || typeof payload !== 'object') {
      res.status(400).json({ error: 'Publish payload is required.' });
      return;
    }

    try {
      const validated = await validatePublicUrl(webhookUrl);
      if (validated.protocol !== 'https:') {
        res.status(400).json({ error: 'Only HTTPS webhook endpoints are allowed.' });
        return;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      let upstream: Response;
      try {
        upstream = await fetch(validated.toString(), {
          method: 'POST',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'MarketingCustomStudio/1.0',
          },
          body: JSON.stringify(payload),
        });
      } finally {
        clearTimeout(timer);
      }

      if (!upstream.ok && (upstream.status < 200 || upstream.status >= 300)) {
        res.status(502).json({
          error: `Webhook endpoint responded with HTTP ${upstream.status}. Verify your Make/Zapier/n8n webhook URL.`,
        });
        return;
      }

      res.json({
        ok: true,
        status: upstream.status,
        deliveredAt: new Date().toISOString(),
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Webhook delivery failed.';
      res.status(400).json({ error: msg });
    }
  });

  // ---------- Portfolio Ecosystem Synergy Endpoint ----------

  const portfolioSynergySchema = {
    type: 'object',
    properties: {
      executiveThesis: bilingualTextSchema,
      bundles: {
        type: 'array',
        description: '3 to 4 concrete cross-selling product bundles combining 2 or more of the user’s live platforms.',
        items: {
          type: 'object',
          properties: {
            bundleName: bilingualTextSchema,
            platformsInvolved: { type: 'array', items: { type: 'string' } },
            targetCustomer: bilingualTextSchema,
            valuePitch: bilingualTextSchema,
            whatsappCrossSellEn: { type: 'string' },
            whatsappCrossSellAr: { type: 'string' },
            estimatedLift: { type: 'string', description: 'Short realistic commercial lift metric e.g. +25-35% LTV' },
          },
          required: [
            'bundleName',
            'platformsInvolved',
            'targetCustomer',
            'valuePitch',
            'whatsappCrossSellEn',
            'whatsappCrossSellAr',
            'estimatedLift',
          ],
        },
      },
      sharedGrowthPlays: {
        type: 'array',
        description: '3 shared marketing & distribution advantages across all platforms (e.g. unified WhatsApp CRM, cross-domain SEO authority, shared B2B field sales team).',
        items: {
          type: 'object',
          properties: {
            playTitle: bilingualTextSchema,
            execution: bilingualTextSchema,
            impact: bilingualTextSchema,
          },
          required: ['playTitle', 'execution', 'impact'],
        },
      },
    },
    required: ['executiveThesis', 'bundles', 'sharedGrowthPlays'],
  };

  app.post('/api/portfolio-synergy', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const rawProductions = Array.isArray(req.body?.productions) ? req.body.productions.slice(0, 12) : [];
    if (rawProductions.length < 2) {
      res.status(400).json({ error: 'At least two productions are required to analyze portfolio synergy.' });
      return;
    }

    const compactProds = rawProductions.map((p: Record<string, unknown>) => ({
      nameEn: String(p.nameEn || '').slice(0, 100),
      url: String(p.url || '').slice(0, 160),
      sectorEn: String(p.sectorEn || '').slice(0, 100),
      summaryEn: String(p.summaryEn || '').slice(0, 400),
    }));

    try {
      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: `You are a Venture Portfolio Growth Director specializing in multi-product B2B SaaS and digital commerce ecosystems in Yemen and the GCC.
Analyze the founder's portfolio of live productions and uncover real, high-margin cross-selling bundles and shared acquisition engines in authoritative bilingual English and Modern Standard Arabic.`,
          input: `Analyze cross-platform growth synergies and concrete commercial bundles across these live platforms:\n${JSON.stringify(compactProds, null, 2)}`,
          generation_config: { thinking_level: 'medium' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: portfolioSynergySchema,
          },
          store: false,
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty synergy report.' });
        return;
      }

      const parsed = JSON.parse(rawJson);
      res.json({
        report: {
          generatedAt: new Date().toISOString(),
          ...parsed,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Synergy analysis failed.';
      res.status(500).json({ error: `Portfolio synergy analysis failed: ${msg}` });
    }
  });

  // ---------- Competitor Battlecard & B2B Objection Playbook Endpoint ----------

  const battlecardSchema = {
    type: 'object',
    properties: {
      competitors: {
        type: 'array',
        description: '3 to 4 realistic local/regional alternatives (including status-quo Excel/paper/WhatsApp manual workflows, legacy desktop ERP, or regional competitors).',
        items: {
          type: 'object',
          properties: {
            alternative: bilingualTextSchema,
            theirStrength: bilingualTextSchema,
            theirGap: bilingualTextSchema,
            ourWinningEdge: bilingualTextSchema,
          },
          required: ['alternative', 'theirStrength', 'theirGap', 'ourWinningEdge'],
        },
      },
      objections: {
        type: 'array',
        description: '5 realistic Yemen/GCC buyer objections with word-for-word copyable WhatsApp/call rebuttal scripts in EN and AR.',
        items: {
          type: 'object',
          properties: {
            objection: bilingualTextSchema,
            rebuttalEn: { type: 'string' },
            rebuttalAr: { type: 'string' },
            proofPoint: bilingualTextSchema,
          },
          required: ['objection', 'rebuttalEn', 'rebuttalAr', 'proofPoint'],
        },
      },
      offerTiers: {
        type: 'array',
        description: '3 commercially realistic pricing/offer packages (Starter, Growth, Enterprise) suited to Yemen/GCC buyers.',
        items: {
          type: 'object',
          properties: {
            tierName: bilingualTextSchema,
            idealFor: bilingualTextSchema,
            suggestedPriceRange: { type: 'string', description: 'Clear USD/SAR monthly or annual price range.' },
            keyInclusions: bilingualTextSchema,
            closingHook: bilingualTextSchema,
          },
          required: ['tierName', 'idealFor', 'suggestedPriceRange', 'keyInclusions', 'closingHook'],
        },
      },
    },
    required: ['competitors', 'objections', 'offerTiers'],
  };

  app.post('/api/generate-battlecard', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const productionSlug = typeof body.productionSlug === 'string' ? body.productionSlug.slice(0, 64) : 'platform';
    const productionNameEn = typeof body.productionNameEn === 'string' ? body.productionNameEn.trim().slice(0, 120) : '';
    const productionNameAr = typeof body.productionNameAr === 'string' ? body.productionNameAr.trim().slice(0, 120) : '';
    const productionUrl = typeof body.productionUrl === 'string' ? body.productionUrl.trim().slice(0, 300) : '';
    const sectorEn = typeof body.sectorEn === 'string' ? body.sectorEn.trim().slice(0, 120) : '';
    const summaryEn = typeof body.summaryEn === 'string' ? body.summaryEn.trim().slice(0, 1200) : '';
    const targetMarkets = Array.isArray(body.targetMarkets) ? body.targetMarkets.slice(0, 10) : [];

    if (!productionNameEn) {
      res.status(400).json({ error: 'Production name is required.' });
      return;
    }

    try {
      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: `You are a B2B Enterprise Sales Enablement Director operating across Yemen and Saudi Arabia/GCC.
Produce a razor-sharp bilingual (EN + AR) Sales Battlecard covering real local alternatives, field-tested buyer objections (internet connectivity, data sovereignty, switching from Excel/paper, staff onboarding, pricing trust), and 3 practical commercial offer tiers.`,
          input: `Generate a bilingual Sales & Competitor Battlecard for:\n${JSON.stringify(
            { productionNameEn, productionNameAr, productionUrl, sectorEn, summaryEn, targetMarkets },
            null,
            2
          )}`,
          generation_config: { thinking_level: 'medium' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: battlecardSchema,
          },
          store: false,
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty battlecard.' });
        return;
      }

      const parsed = JSON.parse(rawJson);
      res.json({
        battlecard: {
          productionSlug,
          generatedAt: new Date().toISOString(),
          ...parsed,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Battlecard generation failed.';
      res.status(500).json({ error: `Sales battlecard generation failed: ${msg}` });
    }
  });

  // ---------- On-Demand Bilingual Campaign Copy Refiner ----------

  const refinedCopySchema = {
    type: 'object',
    properties: {
      whatsappBroadcast: bilingualTextSchema,
      socialPost: bilingualTextSchema,
      salesCallOpener: bilingualTextSchema,
      promoHook: bilingualTextSchema,
    },
    required: ['whatsappBroadcast', 'socialPost', 'salesCallOpener', 'promoHook'],
  };

  app.post('/api/refine-campaign-copy', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const productionNameEn = typeof body.productionNameEn === 'string' ? body.productionNameEn.trim().slice(0, 120) : '';
    const productionUrl = typeof body.productionUrl === 'string' ? body.productionUrl.trim().slice(0, 300) : '';
    const summaryEn = typeof body.summaryEn === 'string' ? body.summaryEn.trim().slice(0, 1000) : '';
    const instruction = typeof body.instruction === 'string' ? body.instruction.trim().slice(0, 500) : '';

    if (!productionNameEn || !instruction) {
      res.status(400).json({ error: 'Production name and refinement instruction are required.' });
      return;
    }

    try {
      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: `You are a bilingual (Arabic + English) conversion copywriter for Yemen and GCC digital platforms.
Write immediately usable, idiomatic Arabic and crisp English campaign variations tailored strictly to the user's custom brief (e.g., Ramadan offer, trade expo launch, city-specific push, or VIP executive pitch).`,
          input: `Platform: ${productionNameEn} (${productionUrl})\nContext: ${summaryEn}\nCustom Angle / Refinement Instruction: ${instruction}`,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: refinedCopySchema,
          },
          store: false,
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty copy variation.' });
        return;
      }

      const parsed = JSON.parse(rawJson);
      res.json({
        refined: {
          instruction,
          generatedAt: new Date().toISOString(),
          ...parsed,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Copy refinement failed.';
      res.status(500).json({ error: `Copy refinement failed: ${msg}` });
    }
  });

  // ---------- Bilingual User Manual & Product Onboarding Guide Generator ----------

  const ALLOWED_MANUAL_AUDIENCES = new Set([
    'end_users',
    'sales_team',
    'admins',
    'all_in_one',
  ]);

  const userManualSchema = {
    type: 'object',
    properties: {
      documentTitle: bilingualTextSchema,
      versionLabel: { type: 'string', description: 'Short version string e.g. v1.0 · Operations Edition' },
      audienceSummary: bilingualTextSchema,
      overview: bilingualTextSchema,
      prerequisites: {
        type: 'array',
        items: bilingualTextSchema,
        description: '4 to 5 clear system, account, or connectivity prerequisites.',
      },
      quickStartSteps: {
        type: 'array',
        description: '5 sequential first-time onboarding steps to get live in under 15 minutes.',
        items: {
          type: 'object',
          properties: {
            stepNumber: { type: 'integer' },
            title: bilingualTextSchema,
            action: bilingualTextSchema,
            expectedResult: bilingualTextSchema,
          },
          required: ['stepNumber', 'title', 'action', 'expectedResult'],
        },
      },
      chapters: {
        type: 'array',
        description: '4 to 5 structured operational chapters covering the platform’s core workflows.',
        items: {
          type: 'object',
          properties: {
            chapterNumber: { type: 'integer' },
            title: bilingualTextSchema,
            purpose: bilingualTextSchema,
            procedures: {
              type: 'array',
              items: bilingualTextSchema,
              description: '3 to 4 concrete numbered procedures inside this chapter.',
            },
            proTip: bilingualTextSchema,
          },
          required: ['chapterNumber', 'title', 'purpose', 'procedures', 'proTip'],
        },
      },
      troubleshooting: {
        type: 'array',
        description: '4 to 5 realistic troubleshooting & FAQ items with root cause and exact resolution.',
        items: {
          type: 'object',
          properties: {
            issue: bilingualTextSchema,
            cause: bilingualTextSchema,
            resolution: bilingualTextSchema,
          },
          required: ['issue', 'cause', 'resolution'],
        },
      },
      glossary: {
        type: 'array',
        description: '5 to 6 key domain & platform terms explained simply in EN and AR.',
        items: {
          type: 'object',
          properties: {
            term: bilingualTextSchema,
            definition: bilingualTextSchema,
          },
          required: ['term', 'definition'],
        },
      },
      whatsappOnboardingMsgEn: {
        type: 'string',
        description: 'Short welcome & quick-start WhatsApp message to send new clients alongside this manual.',
      },
      whatsappOnboardingMsgAr: {
        type: 'string',
        description: 'Short natural Arabic welcome & quick-start WhatsApp message for new clients.',
      },
    },
    required: [
      'documentTitle',
      'versionLabel',
      'audienceSummary',
      'overview',
      'prerequisites',
      'quickStartSteps',
      'chapters',
      'troubleshooting',
      'glossary',
      'whatsappOnboardingMsgEn',
      'whatsappOnboardingMsgAr',
    ],
  };

  app.post('/api/generate-user-manual', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const productionSlug = typeof body.productionSlug === 'string' ? body.productionSlug.trim().slice(0, 64) : 'platform';
    const productionNameEn = typeof body.productionNameEn === 'string' ? body.productionNameEn.trim().slice(0, 120) : '';
    const productionNameAr = typeof body.productionNameAr === 'string' ? body.productionNameAr.trim().slice(0, 120) : '';
    const productionUrl = typeof body.productionUrl === 'string' ? body.productionUrl.trim().slice(0, 300) : '';
    const sectorEn = typeof body.sectorEn === 'string' ? body.sectorEn.trim().slice(0, 120) : '';
    const summaryEn = typeof body.summaryEn === 'string' ? body.summaryEn.trim().slice(0, 1200) : '';
    const summaryAr = typeof body.summaryAr === 'string' ? body.summaryAr.trim().slice(0, 1200) : '';
    const audience = ALLOWED_MANUAL_AUDIENCES.has(body.audience) ? body.audience : 'end_users';
    const focusNotes = typeof body.focusNotes === 'string' ? body.focusNotes.trim().slice(0, 800) : '';

    if (!productionNameEn || !productionUrl) {
      res.status(400).json({ error: 'Production name and URL are required.' });
      return;
    }

    try {
      const parsedUrl = new URL(productionUrl);
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        res.status(400).json({ error: 'Production URL must use http:// or https://.' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'Invalid production URL.' });
      return;
    }

    const audienceMap: Record<string, string> = {
      end_users: 'End Users, Customers & Daily Operators',
      sales_team: 'Sales Representatives, Field Agents & Account Managers',
      admins: 'System Administrators, Branch Managers & IT Leads',
      all_in_one: 'Complete All-in-One Handbook (Customers, Operators & Admins)',
    };

    try {
      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: `You are a Principal Technical Writer & Customer Onboarding Director for MENA B2B SaaS, ERP, and digital commerce platforms.
Produce a crystal-clear, thorough, bilingual (English AND Modern Standard Arabic) User Manual & Operations Handbook.
- Ground every chapter in the actual domain workflows of the platform (e.g., weighbridge/ZATCA/accounting for OxenGL, agri trade/agency portals for Qat World, hall booking/event schedules for EventLedger, wholesale catalogs for Trading YE, OEM part search/orders for SpareParts YE, dispatch/fleet tracking for Trucker YE).
- Write actionable, jargon-free procedures that a first-time user in Yemen or the GCC can follow immediately on desktop or mobile.
- Keep Arabic phrasing natural, professional, and consistent with enterprise Arabic UI conventions.`,
          input: JSON.stringify(
            {
              productionNameEn,
              productionNameAr,
              productionUrl,
              sectorEn,
              summaryEn,
              summaryAr,
              targetAudience: audienceMap[audience],
              customFocusNotes: focusNotes || 'Standard complete onboarding & daily operations manual',
            },
            null,
            2
          ),
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: userManualSchema,
          },
          store: false,
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty user manual.' });
        return;
      }

      const parsed = JSON.parse(rawJson);
      res.json({
        manual: {
          productionSlug,
          productionNameEn,
          productionNameAr: productionNameAr || productionNameEn,
          productionUrl,
          audience,
          generatedAt: new Date().toISOString(),
          ...parsed,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'User manual generation failed.';
      res.status(500).json({ error: `User manual generation failed: ${msg}` });
    }
  });

  // ---------- End-to-End Landing Page Blueprint & Automated Drip Sequence Generator ----------

  const funnelKitSchema = {
    type: 'object',
    properties: {
      landingPage: {
        type: 'object',
        properties: {
          heroEyebrow: bilingualTextSchema,
          heroHeadline: bilingualTextSchema,
          heroSubheadline: bilingualTextSchema,
          primaryCta: bilingualTextSchema,
          trustMarkers: {
            type: 'array',
            items: bilingualTextSchema,
            description: '3 to 4 realistic trust & proof points (e.g. Arabic/English UI, WhatsApp support, cloud uptime).',
          },
          painToSolution: {
            type: 'array',
            description: '3 sharp problem-to-solution conversion blocks.',
            items: {
              type: 'object',
              properties: {
                pain: bilingualTextSchema,
                solution: bilingualTextSchema,
              },
              required: ['pain', 'solution'],
            },
          },
          leadMagnetOffer: bilingualTextSchema,
          formFields: {
            type: 'array',
            items: { type: 'string' },
            description: '4 to 5 optimal low-friction lead form fields (e.g. Full Name, Company, City, WhatsApp Number).',
          },
          faqs: {
            type: 'array',
            description: '3 conversion-focused FAQs for the landing page.',
            items: {
              type: 'object',
              properties: {
                question: bilingualTextSchema,
                answer: bilingualTextSchema,
              },
              required: ['question', 'answer'],
            },
          },
        },
        required: [
          'heroEyebrow',
          'heroHeadline',
          'heroSubheadline',
          'primaryCta',
          'trustMarkers',
          'painToSolution',
          'leadMagnetOffer',
          'formFields',
          'faqs',
        ],
      },
      dripSequence: {
        type: 'array',
        description: '5-step automated multi-channel nurture sequence across 14 days (Day 0, Day 2, Day 5, Day 9, Day 14).',
        items: {
          type: 'object',
          properties: {
            dayOffset: { type: 'integer' },
            channel: { type: 'string', enum: ['whatsapp', 'email', 'sms_call'] },
            goal: bilingualTextSchema,
            subjectOrHook: bilingualTextSchema,
            bodyEn: { type: 'string' },
            bodyAr: { type: 'string' },
          },
          required: ['dayOffset', 'channel', 'goal', 'subjectOrHook', 'bodyEn', 'bodyAr'],
        },
      },
    },
    required: ['landingPage', 'dripSequence'],
  };

  app.post('/api/generate-funnel-kit', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const productionSlug = typeof body.productionSlug === 'string' ? body.productionSlug.trim().slice(0, 64) : 'platform';
    const productionNameEn = typeof body.productionNameEn === 'string' ? body.productionNameEn.trim().slice(0, 120) : '';
    const productionNameAr = typeof body.productionNameAr === 'string' ? body.productionNameAr.trim().slice(0, 120) : '';
    const productionUrl = typeof body.productionUrl === 'string' ? body.productionUrl.trim().slice(0, 300) : '';
    const sectorEn = typeof body.sectorEn === 'string' ? body.sectorEn.trim().slice(0, 120) : '';
    const summaryEn = typeof body.summaryEn === 'string' ? body.summaryEn.trim().slice(0, 1200) : '';
    const targetMarkets = Array.isArray(body.targetMarkets) ? body.targetMarkets.slice(0, 10) : [];
    const campaignOffer = typeof body.campaignOffer === 'string' ? body.campaignOffer.trim().slice(0, 400) : '';

    if (!productionNameEn || !productionUrl) {
      res.status(400).json({ error: 'Production name and URL are required.' });
      return;
    }

    try {
      const parsedUrl = new URL(productionUrl);
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        res.status(400).json({ error: 'Production URL must use http:// or https://.' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'Invalid production URL.' });
      return;
    }

    try {
      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: `You are a Conversion Rate Optimization (CRO) & Lifecycle Marketing Architect specializing in Yemen & GCC digital platforms.
Design a complete bilingual (EN + AR) high-converting Landing Page copy blueprint and a 5-touch 14-day WhatsApp/Email Lead Nurture Drip Sequence that turns cold clicks into demos and paid accounts.`,
          input: JSON.stringify(
            {
              productionNameEn,
              productionNameAr,
              productionUrl,
              sectorEn,
              summaryEn,
              targetMarkets,
              campaignOffer: campaignOffer || 'Free live 15-minute walkthrough & setup consultation',
            },
            null,
            2
          ),
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: funnelKitSchema,
          },
          store: false,
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty funnel kit.' });
        return;
      }

      const parsed = JSON.parse(rawJson);
      res.json({
        funnelKit: {
          productionSlug,
          productionNameEn,
          productionNameAr: productionNameAr || productionNameEn,
          productionUrl,
          generatedAt: new Date().toISOString(),
          ...parsed,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Funnel kit generation failed.';
      res.status(500).json({ error: `Funnel kit generation failed: ${msg}` });
    }
  });

  // ---------- Paid-Tier AI Multimodal Generation Endpoints (Image, Video, Voice) ----------

  const ALLOWED_IMAGE_RATIOS = new Set([
    '1:1',
    '4:5',
    '9:16',
    '16:9',
    '4:3',
    '3:4',
    '21:9',
    '3:2',
    '2:3',
  ]);
  const ALLOWED_VIDEO_RATIOS = new Set(['16:9', '9:16']);
  const ALLOWED_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);

  app.post('/api/ai/generate-image', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 1800) : '';
    const aspectRatio = ALLOWED_IMAGE_RATIOS.has(body.aspectRatio) ? body.aspectRatio : '1:1';
    const quality = body.quality === 'pro' || body.quality === 'pro_2k' ? body.quality : 'standard';
    const isPro = quality === 'pro' || quality === 'pro_2k';

    if (!prompt || prompt.length < 6) {
      res.status(400).json({ error: 'A descriptive image prompt is required.' });
      return;
    }

    const chosenModel = isPro ? IMAGE_MODEL_PRO : IMAGE_MODEL_STANDARD;

    try {
      const responseFormat: Record<string, string> = {
        type: 'image',
        aspect_ratio: aspectRatio,
      };
      if (isPro) {
        responseFormat.image_size = quality === 'pro_2k' ? '2K' : '1K';
      }

      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: chosenModel,
          input: prompt,
          response_format: responseFormat as unknown as {
            type: 'image';
            aspect_ratio?: string;
            image_size?: string;
          },
          store: false,
        })
      );

      let imgData = interaction.output_image?.data;
      let mimeType = interaction.output_image?.mime_type || 'image/png';

      if (!imgData && Array.isArray(interaction.steps)) {
        for (const step of interaction.steps) {
          if (step.type === 'model_output' && Array.isArray(step.content)) {
            for (const block of step.content) {
              if (block.type === 'image' && 'data' in block && block.data) {
                imgData = block.data;
                mimeType = ('mime_type' in block && block.mime_type) || 'image/png';
                break;
              }
            }
          }
          if (imgData) break;
        }
      }

      if (!imgData) {
        res.status(502).json({ error: 'Image model returned no image output. Try refining the prompt.' });
        return;
      }

      res.json({
        imageDataUrl: `data:${mimeType};base64,${imgData}`,
        mimeType,
        model: chosenModel,
        aspectRatio,
        resolution: quality === 'pro_2k' ? '2K' : isPro ? '1K' : 'standard',
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'AI image generation failed.';
      console.error('AI image generation error:', msg);
      res.status(500).json({ error: `AI image generation failed: ${msg}` });
    }
  });

  app.post('/api/ai/edit-graphic', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
    const instruction = typeof body.instruction === 'string' ? body.instruction.trim().slice(0, 1200) : '';
    const aspectRatio = ALLOWED_IMAGE_RATIOS.has(body.aspectRatio) ? body.aspectRatio : '1:1';
    const quality = body.quality === 'pro' || body.quality === 'pro_2k' ? body.quality : 'standard';
    const isPro = quality === 'pro' || quality === 'pro_2k';

    if (!instruction || instruction.length < 4) {
      res.status(400).json({ error: 'Please describe the visual edit or remix instruction.' });
      return;
    }

    const dataMatch = imageDataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!dataMatch || dataMatch[2].length > 8_000_000) {
      res.status(400).json({ error: 'A valid PNG, JPEG, or WebP base artwork is required for AI remixing.' });
      return;
    }

    const sourceMime = dataMatch[1];
    const sourceBase64 = dataMatch[2];
    const chosenModel = isPro ? IMAGE_MODEL_PRO : IMAGE_MODEL_STANDARD;

    try {
      const responseFormat: Record<string, string> = {
        type: 'image',
        aspect_ratio: aspectRatio,
      };
      if (isPro) {
        responseFormat.image_size = quality === 'pro_2k' ? '2K' : '1K';
      }

      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: chosenModel,
          input: [
            {
              type: 'image',
              mime_type: sourceMime,
              data: sourceBase64,
            },
            {
              type: 'text',
              text: `Edit and refine this marketing graphic cleanly without adding gibberish text: ${instruction}`,
            },
          ],
          response_format: responseFormat as unknown as {
            type: 'image';
            aspect_ratio?: string;
            image_size?: string;
          },
          store: false,
        })
      );

      let imgData = interaction.output_image?.data;
      let mimeType = interaction.output_image?.mime_type || 'image/png';

      if (!imgData && Array.isArray(interaction.steps)) {
        for (const step of interaction.steps) {
          if (step.type === 'model_output' && Array.isArray(step.content)) {
            for (const block of step.content) {
              if (block.type === 'image' && 'data' in block && block.data) {
                imgData = block.data;
                mimeType = ('mime_type' in block && block.mime_type) || 'image/png';
                break;
              }
            }
          }
          if (imgData) break;
        }
      }

      if (!imgData) {
        res.status(502).json({ error: 'Image remix returned no output. Try a clearer instruction.' });
        return;
      }

      res.json({
        imageDataUrl: `data:${mimeType};base64,${imgData}`,
        mimeType,
        model: chosenModel,
        aspectRatio,
        resolution: quality === 'pro_2k' ? '2K' : isPro ? '1K' : 'standard',
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'AI graphic remix failed.';
      console.error('AI graphic remix error:', msg);
      res.status(500).json({ error: `AI graphic remix failed: ${msg}` });
    }
  });

  app.post('/api/ai/enhance-graphic-brief', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const brief = typeof body.brief === 'string' ? body.brief.trim().slice(0, 800) : '';
    const formatLabel = typeof body.formatLabel === 'string' ? body.formatLabel.trim().slice(0, 120) : 'Social Ad Banner';
    const styleLabel = typeof body.styleLabel === 'string' ? body.styleLabel.trim().slice(0, 120) : 'Architectural Editorial';
    const brandNameEn = typeof body.brandNameEn === 'string' ? body.brandNameEn.trim().slice(0, 120) : 'End-to-End Marketing Platform';
    const brandNameAr = typeof body.brandNameAr === 'string' ? body.brandNameAr.trim().slice(0, 120) : 'منصة التسويق المتكاملة';
    const primaryHex = typeof body.primaryHex === 'string' ? body.primaryHex.trim().slice(0, 16) : '#0f766e';
    const secondaryHex = typeof body.secondaryHex === 'string' ? body.secondaryHex.trim().slice(0, 16) : '#0f172a';

    if (!brief || brief.length < 4) {
      res.status(400).json({ error: 'Please enter a short graphic concept or campaign brief.' });
      return;
    }

    try {
      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction:
            'You are a Senior Creative Director for a luxury bilingual (Arabic & English) SaaS marketing studio. Turn a short marketing brief into: (1) a crisp, high-craft visual art-direction prompt for image generation with ZERO text inside the generated image (because typography will be overlaid cleanly in our compositor), specifying composition, subject, lighting, materials, negative space for text, and brand color palette accents; and (2) punchy, non-cliché English & Arabic poster overlay copy (kicker, headline, CTA).',
          input: `Brand: ${brandNameEn} / ${brandNameAr}\nBrand Palette: Primary ${primaryHex}, Secondary ${secondaryHex}\nFormat: ${formatLabel}\nArt Direction Style: ${styleLabel}\nCampaign Brief: ${brief}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string', description: 'Short 3-6 word design title.' },
                artDirectionPrompt: {
                  type: 'string',
                  description:
                    'Detailed photographic or graphic art direction prompt (60-110 words), explicitly stating clean negative space for typography and no embedded text.',
                },
                kickerEn: { type: 'string', description: 'Short 2-4 word English kicker.' },
                kickerAr: { type: 'string', description: 'Short 2-4 word Arabic kicker.' },
                headlineEn: { type: 'string', description: 'Bold 4-8 word English headline.' },
                headlineAr: { type: 'string', description: 'Bold 4-8 word Arabic headline.' },
                ctaEn: { type: 'string', description: '2-3 word English CTA label.' },
                ctaAr: { type: 'string', description: '2-3 word Arabic CTA label.' },
              },
              required: [
                'title',
                'artDirectionPrompt',
                'kickerEn',
                'kickerAr',
                'headlineEn',
                'headlineAr',
                'ctaEn',
                'ctaAr',
              ],
            },
          },
          store: false,
        })
      );

      const rawText = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Art direction enhancement failed.';
      console.error('Graphic brief enhancement error:', msg);
      res.status(500).json({ error: `Art direction enhancement failed: ${msg}` });
    }
  });

  app.post('/api/ai/generate-video', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 1400) : '';
    const aspectRatio = ALLOWED_VIDEO_RATIOS.has(body.aspectRatio) ? body.aspectRatio : '16:9';
    const rawDuration = Number(body.durationSec);
    const clampedDuration = Number.isFinite(rawDuration)
      ? Math.max(4, Math.min(10, Math.round(rawDuration)))
      : 6;

    if (!prompt || prompt.length < 6) {
      res.status(400).json({ error: 'A descriptive video prompt is required.' });
      return;
    }

    try {
      const interaction = await mediaBetaAi.interactions.create(
        {
          model: VIDEO_MODEL,
          input: prompt,
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: aspectRatio as '16:9' | '9:16',
            duration: `${clampedDuration}s`,
            resolution: '720p',
          },
        },
        { timeout: 300_000 }
      );

      const videoPart = interaction.output_video;
      let videoBuffer: Buffer | null = null;
      const mimeType = videoPart?.mime_type || 'video/mp4';

      if (videoPart?.data) {
        videoBuffer = Buffer.from(videoPart.data, 'base64');
      } else if (videoPart?.uri) {
        const parsedUri = new URL(videoPart.uri);
        if (
          parsedUri.protocol !== 'https:' ||
          parsedUri.hostname !== 'generativelanguage.googleapis.com'
        ) {
          throw new Error(`Unexpected video output host: ${parsedUri.origin}`);
        }
        const upstream = await fetch(parsedUri, {
          headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
        });
        if (!upstream.ok) {
          throw new Error(`Video download failed: HTTP ${upstream.status}`);
        }
        videoBuffer = Buffer.from(await upstream.arrayBuffer());
      }

      if (!videoBuffer) {
        res.status(502).json({
          error: `No video output returned (status: ${interaction.status ?? 'unknown'}).`,
        });
        return;
      }

      res.json({
        videoDataUrl: `data:${mimeType};base64,${videoBuffer.toString('base64')}`,
        mimeType,
        durationSec: clampedDuration,
        aspectRatio,
        model: VIDEO_MODEL,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'AI video generation failed.';
      console.error('AI video generation error:', msg);
      res.status(500).json({ error: `AI video generation failed: ${msg}` });
    }
  });

  app.post('/api/ai/generate-voice', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const mode = body.mode === 'dialogue' ? 'dialogue' : 'single';
    const language = body.language === 'ar' ? 'ar-XA' : 'en-US';
    const voice = ALLOWED_VOICES.has(body.voice) ? body.voice : 'Kore';
    const style =
      typeof body.style === 'string' && body.style.trim()
        ? body.style.trim().slice(0, 160)
        : 'Clear, authoritative, warm commercial educator';

    try {
      if (mode === 'dialogue') {
        const rawTurns = Array.isArray(body.turns) ? body.turns.slice(0, 10) : [];
        if (rawTurns.length < 2) {
          res.status(400).json({ error: 'At least 2 dialogue turns are required.' });
          return;
        }

        const inputBlocks = rawTurns.map((t: Record<string, unknown>) => {
          const speaker = t.speaker === 'Specialist' ? 'Specialist' : 'Host';
          const text = String(t.text || '').trim().slice(0, 600);
          return {
            type: 'text' as const,
            text: `${speaker}: ${text}`,
            annotations: [
              {
                type: 'speech_metadata' as const,
                speaker,
                style:
                  speaker === 'Host'
                    ? 'Warm, engaging host guiding new users clearly'
                    : 'Knowledgeable, reassuring product specialist',
              },
            ],
          };
        });

        const interaction = await createInteractionWithRetry(() =>
          audioAi.interactions.create({
            model: TTS_MODEL_DIALOGUE,
            input: inputBlocks as unknown as string,
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: {
                speakers: [
                  { speaker: 'Host', voice: 'Puck' },
                  { speaker: 'Specialist', voice: 'Kore' },
                ],
              },
            } as unknown as Record<string, unknown>,
            store: false,
          })
        );

        const audio = interaction.output_audio;
        if (!audio?.data) {
          res.status(502).json({ error: 'Voice model returned no audio output.' });
          return;
        }

        res.json({
          audioDataUrl: `data:audio/wav;base64,${audio.data}`,
          mimeType: 'audio/wav',
          model: TTS_MODEL_DIALOGUE,
        });
        return;
      }

      const text = typeof body.text === 'string' ? body.text.trim().slice(0, 2000) : '';
      if (!text || text.length < 4) {
        res.status(400).json({ error: 'Narration text is required.' });
        return;
      }

      const interaction = await createInteractionWithRetry(() =>
        audioAi.interactions.create({
          model: TTS_MODEL_SINGLE,
          input: [
            {
              type: 'text',
              text,
              annotations: [
                {
                  type: 'speech_metadata',
                  style,
                },
              ],
            },
          ] as unknown as string,
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [
              {
                language,
                voice,
              },
            ],
          } as unknown as Record<string, unknown>,
          store: false,
        })
      );

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'Voice model returned no audio output.' });
        return;
      }

      res.json({
        audioDataUrl: `data:audio/wav;base64,${audio.data}`,
        mimeType: 'audio/wav',
        model: TTS_MODEL_SINGLE,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'AI voice generation failed.';
      console.error('AI voice generation error:', msg);
      res.status(500).json({ error: `AI voice generation failed: ${msg}` });
    }
  });

  // ---------- Full Multi-Campaigns Portfolio Orchestrator Endpoint ----------

  const multiCampaignSchema = {
    type: 'object',
    properties: {
      programTitle: bilingualTextSchema,
      executiveOverview: bilingualTextSchema,
      sharedAudienceThesis: bilingualTextSchema,
      campaigns: {
        type: 'array',
        description: '4 coordinated marketing campaigns across the selected live productions.',
        items: {
          type: 'object',
          properties: {
            campaignCode: { type: 'string', description: 'Short ID e.g. CMP-01' },
            name: bilingualTextSchema,
            platformsInvolved: { type: 'array', items: { type: 'string' } },
            funnelStage: {
              type: 'string',
              enum: ['awareness', 'consideration', 'conversion', 'retention'],
            },
            budgetSharePercent: { type: 'number' },
            budgetUsd: { type: 'number' },
            durationDays: { type: 'integer' },
            coreHook: bilingualTextSchema,
            targetAudience: bilingualTextSchema,
            channels: { type: 'array', items: { type: 'string' } },
            kpiTarget: bilingualTextSchema,
            creativeVisualPrompt: {
              type: 'string',
              description: 'Detailed English prompt to generate an editorial commercial marketing image for this campaign.',
            },
            promoVideoPrompt: {
              type: 'string',
              description: 'Detailed English 6-second commercial motion video prompt for Gemini Omni Flash.',
            },
            voiceoverScriptEn: {
              type: 'string',
              description: 'Crisp 25-35 word commercial voiceover script in English.',
            },
            voiceoverScriptAr: {
              type: 'string',
              description: 'Crisp 25-35 word natural Arabic commercial voiceover script.',
            },
          },
          required: [
            'campaignCode',
            'name',
            'platformsInvolved',
            'funnelStage',
            'budgetSharePercent',
            'budgetUsd',
            'durationDays',
            'coreHook',
            'targetAudience',
            'channels',
            'kpiTarget',
            'creativeVisualPrompt',
            'promoVideoPrompt',
            'voiceoverScriptEn',
            'voiceoverScriptAr',
          ],
        },
      },
      launchTimeline: {
        type: 'array',
        description: '4 chronological rollout waves coordinating all campaigns.',
        items: {
          type: 'object',
          properties: {
            waveNumber: { type: 'integer' },
            timeframeLabel: { type: 'string' },
            focusTitle: bilingualTextSchema,
            actions: bilingualTextSchema,
          },
          required: ['waveNumber', 'timeframeLabel', 'focusTitle', 'actions'],
        },
      },
    },
    required: [
      'programTitle',
      'executiveOverview',
      'sharedAudienceThesis',
      'campaigns',
      'launchTimeline',
    ],
  };

  app.post('/api/generate-multi-campaign', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const rawProductions = Array.isArray(body.productions) ? body.productions.slice(0, 12) : [];
    const totalBudgetUsd = Math.max(500, Math.min(500000, Number(body.totalBudgetUsd) || 6000));
    const durationDays = Math.max(14, Math.min(180, Number(body.durationDays) || 60));
    const primaryObjective =
      typeof body.primaryObjective === 'string'
        ? body.primaryObjective.trim().slice(0, 240)
        : 'Multi-platform B2B lead generation and cross-selling growth';
    const targetMarkets =
      typeof body.targetMarkets === 'string'
        ? body.targetMarkets.trim().slice(0, 300)
        : "Sana'a, Aden, Taiz, Riyadh, Jeddah";
    const briefNotes =
      typeof body.briefNotes === 'string' ? body.briefNotes.trim().slice(0, 800) : '';

    if (rawProductions.length < 1) {
      res.status(400).json({ error: 'Select at least one live production.' });
      return;
    }

    const compactProds = rawProductions.map((p: Record<string, unknown>) => ({
      slug: String(p.slug || '').slice(0, 64),
      nameEn: String(p.nameEn || '').slice(0, 120),
      url: String(p.url || '').slice(0, 200),
      sectorEn: String(p.sectorEn || '').slice(0, 120),
      summaryEn: String(p.summaryEn || '').slice(0, 350),
    }));

    try {
      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: PRO_MODEL_NAME,
          system_instruction: `You are a Chief Marketing Officer orchestrating a multi-campaign growth program across a portfolio of live digital productions in Yemen and the GCC.
Produce a sharp, practical bilingual (EN + AR) Multi-Campaign Master Plan with 4 synchronized campaigns whose budgetSharePercent sums to 100 and budgetUsd sums to totalBudgetUsd.
Ensure every campaign includes vivid, brand-safe English prompts for commercial AI photography (creativeVisualPrompt) and 6-second promo video (promoVideoPrompt), plus punchy voiceover scripts in English and natural Arabic.`,
          input: JSON.stringify(
            {
              productions: compactProds,
              totalBudgetUsd,
              durationDays,
              primaryObjective,
              targetMarkets,
              briefNotes,
            },
            null,
            2
          ),
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: multiCampaignSchema,
          },
          store: false,
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty multi-campaign plan.' });
        return;
      }

      const parsed = JSON.parse(rawJson);
      res.json({
        plan: {
          id: `mc-${Date.now()}`,
          generatedAt: new Date().toISOString(),
          selectedSlugs: compactProds.map((p: { slug: string }) => p.slug),
          totalBudgetUsd,
          durationDays,
          ...parsed,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Multi-campaign generation failed.';
      res.status(500).json({ error: `Multi-campaign generation failed: ${msg}` });
    }
  });

  // ---------- Paid Ads Matrix Generator Endpoint ----------

  const ALLOWED_AD_PLATFORMS = new Set([
    'meta',
    'tiktok',
    'google_search',
    'x',
    'snapchat',
    'linkedin',
    'whatsapp_ctwa',
  ]);

  const paidAdsKitSchema = {
    type: 'object',
    properties: {
      campaignStructureSummary: bilingualTextSchema,
      biddingStrategy: bilingualTextSchema,
      retargetingRules: bilingualTextSchema,
      negativeKeywords: {
        type: 'array',
        items: { type: 'string' },
        description: '8 to 10 high-waste negative keywords in EN/AR to protect ad spend.',
      },
      adSets: {
        type: 'array',
        description: 'One complete ad set per requested ad platform.',
        items: {
          type: 'object',
          properties: {
            platform: {
              type: 'string',
              enum: [
                'meta',
                'tiktok',
                'google_search',
                'x',
                'snapchat',
                'linkedin',
                'whatsapp_ctwa',
              ],
            },
            platformLabel: { type: 'string' },
            objective: { type: 'string' },
            audienceTargeting: bilingualTextSchema,
            dailyBudgetUsd: { type: 'number' },
            estimatedCtr: { type: 'string' },
            estimatedCplUsd: { type: 'string' },
            variations: {
              type: 'array',
              description: '2 A/B test ad variations (Variant A: Direct Benefit, Variant B: Pain-Point / Social Proof).',
              items: {
                type: 'object',
                properties: {
                  variantLabel: { type: 'string' },
                  hookEn: { type: 'string' },
                  hookAr: { type: 'string' },
                  primaryTextEn: { type: 'string' },
                  primaryTextAr: { type: 'string' },
                  ctaEn: { type: 'string' },
                  ctaAr: { type: 'string' },
                },
                required: [
                  'variantLabel',
                  'hookEn',
                  'hookAr',
                  'primaryTextEn',
                  'primaryTextAr',
                  'ctaEn',
                  'ctaAr',
                ],
              },
            },
            visualPrompt: {
              type: 'string',
              description: 'Detailed English prompt for a high-converting commercial ad image without cluttered text.',
            },
            videoPrompt: {
              type: 'string',
              description: 'Detailed English prompt for a scroll-stopping 6-second ad video.',
            },
            voiceoverEn: { type: 'string' },
            voiceoverAr: { type: 'string' },
          },
          required: [
            'platform',
            'platformLabel',
            'objective',
            'audienceTargeting',
            'dailyBudgetUsd',
            'estimatedCtr',
            'estimatedCplUsd',
            'variations',
            'visualPrompt',
            'videoPrompt',
            'voiceoverEn',
            'voiceoverAr',
          ],
        },
      },
    },
    required: [
      'campaignStructureSummary',
      'biddingStrategy',
      'retargetingRules',
      'negativeKeywords',
      'adSets',
    ],
  };

  app.post('/api/generate-ads-kit', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const productionSlug = typeof body.productionSlug === 'string' ? body.productionSlug.trim().slice(0, 64) : 'platform';
    const productionNameEn = typeof body.productionNameEn === 'string' ? body.productionNameEn.trim().slice(0, 120) : '';
    const productionNameAr = typeof body.productionNameAr === 'string' ? body.productionNameAr.trim().slice(0, 120) : '';
    const productionUrl = typeof body.productionUrl === 'string' ? body.productionUrl.trim().slice(0, 300) : '';
    const sectorEn = typeof body.sectorEn === 'string' ? body.sectorEn.trim().slice(0, 120) : '';
    const summaryEn = typeof body.summaryEn === 'string' ? body.summaryEn.trim().slice(0, 1000) : '';
    const campaignOffer = typeof body.campaignOffer === 'string' ? body.campaignOffer.trim().slice(0, 400) : 'Free live demo & setup';
    const monthlyBudgetUsd = Math.max(200, Math.min(250000, Number(body.monthlyBudgetUsd) || 1500));
    const targetMarkets = Array.isArray(body.targetMarkets) ? body.targetMarkets.slice(0, 10) : ["Sana'a", 'Aden'];
    const rawPlatforms = Array.isArray(body.platforms)
      ? body.platforms.filter((p: unknown): p is string => typeof p === 'string' && ALLOWED_AD_PLATFORMS.has(p))
      : ['meta', 'tiktok', 'google_search', 'whatsapp_ctwa'];
    const platforms = rawPlatforms.length > 0 ? rawPlatforms.slice(0, 7) : ['meta', 'whatsapp_ctwa'];

    if (!productionNameEn || !productionUrl) {
      res.status(400).json({ error: 'Production name and URL are required.' });
      return;
    }

    try {
      const parsedUrl = new URL(productionUrl);
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        res.status(400).json({ error: 'Production URL must use http:// or https://.' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'Invalid production URL.' });
      return;
    }

    try {
      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: `You are a Principal Performance Media Buyer specializing in Meta Ads, TikTok Ads, Google Search, Snapchat, X, LinkedIn, and WhatsApp Click-to-Chat (CTWA) across Yemen and the GCC.
Generate a high-ROAS bilingual (EN + AR) Paid Ads Kit with realistic regional CPL/CTR estimates, A/B test ad variations, negative keywords, and ready-to-generate AI visual, video, and voiceover prompts for each selected platform.`,
          input: JSON.stringify(
            {
              productionNameEn,
              productionNameAr,
              productionUrl,
              sectorEn,
              summaryEn,
              campaignOffer,
              monthlyBudgetUsd,
              targetMarkets,
              selectedPlatforms: platforms,
            },
            null,
            2
          ),
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: paidAdsKitSchema,
          },
          store: false,
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty Paid Ads kit.' });
        return;
      }

      const parsed = JSON.parse(rawJson);
      res.json({
        adsKit: {
          productionSlug,
          productionNameEn,
          productionNameAr: productionNameAr || productionNameEn,
          productionUrl,
          generatedAt: new Date().toISOString(),
          campaignOffer,
          monthlyBudgetUsd,
          ...parsed,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Paid Ads generation failed.';
      res.status(500).json({ error: `Paid Ads generation failed: ${msg}` });
    }
  });

  // ---------- Public Learning & Multimodal User Instructions Hub Endpoint ----------

  const ALLOWED_LEARNING_LEVELS = new Set([
    'public_customers',
    'daily_operators',
    'sales_partners',
    'complete_academy',
  ]);

  const learningHubSchema = {
    type: 'object',
    properties: {
      academyTitle: bilingualTextSchema,
      welcomePitch: bilingualTextSchema,
      estimatedMinutes: { type: 'integer' },
      modules: {
        type: 'array',
        description: '4 structured step-by-step multimodal learning lessons with image, video, and voice instruction prompts.',
        items: {
          type: 'object',
          properties: {
            moduleNumber: { type: 'integer' },
            title: bilingualTextSchema,
            durationMinutes: { type: 'integer' },
            learningObjective: bilingualTextSchema,
            stepByStepGuide: {
              type: 'array',
              items: bilingualTextSchema,
              description: '3 to 4 crisp, actionable steps.',
            },
            visualInstructionPrompt: {
              type: 'string',
              description: 'Clean English prompt to generate an editorial step-by-step instructional illustration/infographic scene.',
            },
            videoWalkthroughPrompt: {
              type: 'string',
              description: 'Clean English prompt to generate a 6-second instructional walkthrough motion video.',
            },
            voiceNarrationEn: {
              type: 'string',
              description: 'Clear 45-65 word spoken English instruction script for TTS voiceover.',
            },
            voiceNarrationAr: {
              type: 'string',
              description: 'Clear 45-65 word spoken Modern Standard Arabic instruction script for TTS voiceover.',
            },
          },
          required: [
            'moduleNumber',
            'title',
            'durationMinutes',
            'learningObjective',
            'stepByStepGuide',
            'visualInstructionPrompt',
            'videoWalkthroughPrompt',
            'voiceNarrationEn',
            'voiceNarrationAr',
          ],
        },
      },
      podcastExplainer: {
        type: 'object',
        properties: {
          episodeTitle: bilingualTextSchema,
          hostName: { type: 'string' },
          specialistName: { type: 'string' },
          turns: {
            type: 'array',
            description: '4 natural conversational turns alternating between Host and Specialist explaining how to get started fast.',
            items: {
              type: 'object',
              properties: {
                speaker: { type: 'string', enum: ['Host', 'Specialist'] },
                textEn: { type: 'string' },
                textAr: { type: 'string' },
              },
              required: ['speaker', 'textEn', 'textAr'],
            },
          },
        },
        required: ['episodeTitle', 'hostName', 'specialistName', 'turns'],
      },
      knowledgeQuiz: {
        type: 'array',
        description: '4 practical multiple-choice comprehension questions in EN & AR.',
        items: {
          type: 'object',
          properties: {
            question: bilingualTextSchema,
            options: {
              type: 'array',
              items: bilingualTextSchema,
              description: 'Exactly 3 answer choices.',
            },
            correctIndex: { type: 'integer' },
            explanation: bilingualTextSchema,
          },
          required: ['question', 'options', 'correctIndex', 'explanation'],
        },
      },
    },
    required: ['academyTitle', 'welcomePitch', 'estimatedMinutes', 'modules', 'podcastExplainer', 'knowledgeQuiz'],
  };

  app.post('/api/generate-learning-hub', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const productionSlug = typeof body.productionSlug === 'string' ? body.productionSlug.trim().slice(0, 64) : 'platform';
    const productionNameEn = typeof body.productionNameEn === 'string' ? body.productionNameEn.trim().slice(0, 120) : '';
    const productionNameAr = typeof body.productionNameAr === 'string' ? body.productionNameAr.trim().slice(0, 120) : '';
    const productionUrl = typeof body.productionUrl === 'string' ? body.productionUrl.trim().slice(0, 300) : '';
    const sectorEn = typeof body.sectorEn === 'string' ? body.sectorEn.trim().slice(0, 120) : '';
    const summaryEn = typeof body.summaryEn === 'string' ? body.summaryEn.trim().slice(0, 1000) : '';
    const summaryAr = typeof body.summaryAr === 'string' ? body.summaryAr.trim().slice(0, 1000) : '';
    const audienceLevel = ALLOWED_LEARNING_LEVELS.has(body.audienceLevel)
      ? body.audienceLevel
      : 'public_customers';
    const focusTopics = typeof body.focusTopics === 'string' ? body.focusTopics.trim().slice(0, 600) : '';

    if (!productionNameEn || !productionUrl) {
      res.status(400).json({ error: 'Production name and URL are required.' });
      return;
    }

    try {
      const parsedUrl = new URL(productionUrl);
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        res.status(400).json({ error: 'Production URL must use http:// or https://.' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'Invalid production URL.' });
      return;
    }

    try {
      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: `You are a Head of Public Learning & Customer Education designing a bilingual (English + Modern Standard Arabic) Multimodal User Instructions Academy.
Build 4 clear, accessible lessons that teach everyday users and teams how to use the platform via written steps, visual instruction scenes, short instructional videos, spoken voice narration, a 2-host audio explainer, and an interactive quiz.`,
          input: JSON.stringify(
            {
              productionNameEn,
              productionNameAr,
              productionUrl,
              sectorEn,
              summaryEn,
              summaryAr,
              audienceLevel,
              focusTopics: focusTopics || 'Getting started, core daily tasks, mobile usage, and support',
            },
            null,
            2
          ),
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: learningHubSchema,
          },
          store: false,
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty public learning curriculum.' });
        return;
      }

      const parsed = JSON.parse(rawJson);
      res.json({
        learningHub: {
          productionSlug,
          productionNameEn,
          productionNameAr: productionNameAr || productionNameEn,
          productionUrl,
          audienceLevel,
          generatedAt: new Date().toISOString(),
          ...parsed,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Learning hub generation failed.';
      res.status(500).json({ error: `Learning hub generation failed: ${msg}` });
    }
  });

  // ---------- Full Brand Identity & Branded Documents Endpoint ----------

  const brandIdentitySchema = {
    type: 'object',
    properties: {
      archetype: bilingualTextSchema,
      brandStory: bilingualTextSchema,
      mission: bilingualTextSchema,
      vision: bilingualTextSchema,
      tagline: bilingualTextSchema,
      elevatorPitch: bilingualTextSchema,
      coreValues: {
        type: 'array',
        items: bilingualTextSchema,
        description: '4 core brand values.',
      },
      voiceAttributes: {
        type: 'array',
        items: bilingualTextSchema,
        description: '4 tone-of-voice descriptors.',
      },
      messagingPillars: {
        type: 'array',
        description: '3 strategic messaging pillars with proof points and headline samples.',
        items: {
          type: 'object',
          properties: {
            pillar: bilingualTextSchema,
            proofPoint: bilingualTextSchema,
            headlineSample: bilingualTextSchema,
          },
          required: ['pillar', 'proofPoint', 'headlineSample'],
        },
      },
      usageDos: {
        type: 'array',
        items: bilingualTextSchema,
        description: '4 brand usage rules to follow.',
      },
      usageDonts: {
        type: 'array',
        items: bilingualTextSchema,
        description: '4 brand usage mistakes to avoid.',
      },
      monogram: {
        type: 'string',
        description: '2-letter uppercase monogram.',
      },
      svgInnerElements: {
        type: 'string',
        description:
          '3 to 6 clean geometric SVG primitives (<path>, <rect>, <circle>, <polygon>, <line>) centered inside a 120x120 viewBox using #FFFFFF and the brand accent hex.',
      },
      palette: {
        type: 'array',
        description:
          'Exactly 6 brand swatches covering roles: primary, secondary, accent, surfaceLight, surfaceDark, neutralMuted.',
        items: {
          type: 'object',
          properties: {
            role: {
              type: 'string',
              enum: [
                'primary',
                'secondary',
                'accent',
                'surfaceLight',
                'surfaceDark',
                'neutralMuted',
              ],
            },
            nameEn: { type: 'string' },
            nameAr: { type: 'string' },
            hex: { type: 'string' },
            usageEn: { type: 'string' },
            usageAr: { type: 'string' },
          },
          required: ['role', 'nameEn', 'nameAr', 'hex', 'usageEn', 'usageAr'],
        },
      },
      typography: {
        type: 'object',
        properties: {
          displayEn: { type: 'string' },
          bodyEn: { type: 'string' },
          arabicFont: { type: 'string' },
          monoFont: { type: 'string' },
          rationale: bilingualTextSchema,
        },
        required: ['displayEn', 'bodyEn', 'arabicFont', 'monoFont', 'rationale'],
      },
      brandedDocs: {
        type: 'object',
        properties: {
          letterhead: {
            type: 'object',
            properties: {
              departmentLine: bilingualTextSchema,
              defaultSubject: bilingualTextSchema,
              salutation: bilingualTextSchema,
              openingParagraph: bilingualTextSchema,
              bodyParagraph: bilingualTextSchema,
              closingLine: bilingualTextSchema,
              signatoryName: { type: 'string' },
              signatoryTitle: bilingualTextSchema,
              footerAddress: bilingualTextSchema,
            },
            required: [
              'departmentLine',
              'defaultSubject',
              'salutation',
              'openingParagraph',
              'bodyParagraph',
              'closingLine',
              'signatoryName',
              'signatoryTitle',
              'footerAddress',
            ],
          },
          proposal: {
            type: 'object',
            properties: {
              documentTitle: bilingualTextSchema,
              executiveSummary: bilingualTextSchema,
              scopeDeliverables: {
                type: 'array',
                items: bilingualTextSchema,
                description: '5 concrete commercial deliverables.',
              },
              timelineWeeks: { type: 'integer' },
              investmentItems: {
                type: 'array',
                description: '4 priced line items in USD.',
                items: {
                  type: 'object',
                  properties: {
                    item: bilingualTextSchema,
                    amountUsd: { type: 'number' },
                  },
                  required: ['item', 'amountUsd'],
                },
              },
              paymentTerms: bilingualTextSchema,
            },
            required: [
              'documentTitle',
              'executiveSummary',
              'scopeDeliverables',
              'timelineWeeks',
              'investmentItems',
              'paymentTerms',
            ],
          },
          invoice: {
            type: 'object',
            properties: {
              invoicePrefix: { type: 'string' },
              paymentInstructions: bilingualTextSchema,
              taxNote: bilingualTextSchema,
              defaultLineItems: {
                type: 'array',
                description: '3 realistic invoice line items.',
                items: {
                  type: 'object',
                  properties: {
                    description: bilingualTextSchema,
                    qty: { type: 'integer' },
                    unitPriceUsd: { type: 'number' },
                  },
                  required: ['description', 'qty', 'unitPriceUsd'],
                },
              },
            },
            required: ['invoicePrefix', 'paymentInstructions', 'taxNote', 'defaultLineItems'],
          },
          emailSignature: {
            type: 'object',
            properties: {
              fullName: { type: 'string' },
              roleTitle: bilingualTextSchema,
              phone: { type: 'string' },
              email: { type: 'string' },
              website: { type: 'string' },
              ctaLine: bilingualTextSchema,
            },
            required: ['fullName', 'roleTitle', 'phone', 'email', 'website', 'ctaLine'],
          },
          pitchDeckSlides: {
            type: 'array',
            description: '8 executive slide blueprints (Cover through Closing CTA).',
            items: {
              type: 'object',
              properties: {
                slideNumber: { type: 'integer' },
                title: bilingualTextSchema,
                keyMessage: bilingualTextSchema,
                visualNote: { type: 'string' },
              },
              required: ['slideNumber', 'title', 'keyMessage', 'visualNote'],
            },
          },
        },
        required: ['letterhead', 'proposal', 'invoice', 'emailSignature', 'pitchDeckSlides'],
      },
    },
    required: [
      'archetype',
      'brandStory',
      'mission',
      'vision',
      'tagline',
      'elevatorPitch',
      'coreValues',
      'voiceAttributes',
      'messagingPillars',
      'usageDos',
      'usageDonts',
      'monogram',
      'svgInnerElements',
      'palette',
      'typography',
      'brandedDocs',
    ],
  };

  app.post('/api/generate-brand-identity', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const tenantSlug =
      typeof body.tenantSlug === 'string' ? body.tenantSlug.trim().slice(0, 64) : 'tenant';
    const tenantNameEn =
      typeof body.tenantNameEn === 'string' ? body.tenantNameEn.trim().slice(0, 120) : '';
    const tenantNameAr =
      typeof body.tenantNameAr === 'string' ? body.tenantNameAr.trim().slice(0, 120) : '';
    const tenantUrl =
      typeof body.tenantUrl === 'string' ? body.tenantUrl.trim().slice(0, 300) : '';
    const sectorEn =
      typeof body.sectorEn === 'string' ? body.sectorEn.trim().slice(0, 120) : '';
    const summaryEn =
      typeof body.summaryEn === 'string' ? body.summaryEn.trim().slice(0, 1200) : '';
    const summaryAr =
      typeof body.summaryAr === 'string' ? body.summaryAr.trim().slice(0, 1200) : '';
    const personalityNotes =
      typeof body.personalityNotes === 'string' ? body.personalityNotes.trim().slice(0, 500) : '';
    const targetMarkets = Array.isArray(body.targetMarkets)
      ? body.targetMarkets.filter((m: unknown): m is string => typeof m === 'string').slice(0, 10)
      : ["Sana'a", 'Aden', 'Riyadh'];

    if (!tenantNameEn || !tenantUrl) {
      res.status(400).json({ error: 'Tenant name and URL are required.' });
      return;
    }

    try {
      const parsedUrl = new URL(tenantUrl);
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        res.status(400).json({ error: 'Tenant URL must use http:// or https://.' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'Invalid tenant URL.' });
      return;
    }

    try {
      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: `You are a Principal Brand Identity Director & Corporate Stationery Architect serving Yemen, Saudi Arabia (GCC), and MENA enterprises.
Design a complete, authoritative bilingual (English + Modern Standard Arabic) Brand Identity System & Branded Document Suite tailored specifically to the tenant platform:
- Avoid generic purple/neon clichés; choose domain-authentic editorial palettes with strong WCAG AA contrast.
- Craft 3 to 6 clean geometric SVG primitives inside a 120x120 viewBox symbolizing the exact industry.
- Populate realistic, immediately usable Branded Corporate Letterhead, Commercial Proposal/SOW, Invoice template, Email Signature, and 8-slide Executive Pitch Deck copy in both English and Arabic.`,
          input: JSON.stringify(
            {
              tenantNameEn,
              tenantNameAr: tenantNameAr || tenantNameEn,
              tenantUrl,
              sectorEn,
              summaryEn,
              summaryAr,
              targetMarkets,
              personalityNotes,
            },
            null,
            2
          ),
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: brandIdentitySchema,
          },
          store: false,
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty brand identity specification.' });
        return;
      }

      const parsed = JSON.parse(rawJson);
      const fallbackColors: Record<string, string> = {
        primary: '#0F766E',
        secondary: '#134E4A',
        accent: '#D97706',
        surfaceLight: '#F8FAFC',
        surfaceDark: '#0F172A',
        neutralMuted: '#475569',
      };

      const sanitizedPalette = (Array.isArray(parsed.palette) ? parsed.palette : [])
        .slice(0, 6)
        .map((s: Record<string, unknown>) => {
          const role =
            typeof s.role === 'string' && fallbackColors[s.role] ? s.role : 'primary';
          return {
            role,
            nameEn: String(s.nameEn || role).slice(0, 60),
            nameAr: String(s.nameAr || role).slice(0, 60),
            hex: safeHex(s.hex, fallbackColors[role]),
            usageEn: String(s.usageEn || '').slice(0, 180),
            usageAr: String(s.usageAr || '').slice(0, 180),
          };
        });

      res.json({
        brandIdentity: {
          tenantSlug,
          tenantNameEn,
          tenantNameAr: tenantNameAr || tenantNameEn,
          tenantUrl,
          generatedAt: new Date().toISOString(),
          ...parsed,
          monogram: String(parsed.monogram || tenantNameEn.slice(0, 2))
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '')
            .slice(0, 2) || 'MS',
          svgInnerElements: sanitizeSvgElements(parsed.svgInnerElements),
          palette: sanitizedPalette,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Brand identity generation failed.';
      res.status(500).json({ error: `Brand identity generation failed: ${msg}` });
    }
  });

  // ---------- Sales-Client Portal Bilingual Proposal Generator ----------

  const salesProposalSchema = {
    type: 'object',
    properties: {
      titleEn: { type: 'string' },
      titleAr: { type: 'string' },
      summary: bilingualTextSchema,
      deliverables: {
        type: 'array',
        items: bilingualTextSchema,
        description: '4 clear deliverables for this client engagement.',
      },
      lineItems: {
        type: 'array',
        description: '3 priced invoice/retainer line items in USD.',
        items: {
          type: 'object',
          properties: {
            description: { type: 'string' },
            qty: { type: 'integer' },
            unitPriceUsd: { type: 'number' },
          },
          required: ['description', 'qty', 'unitPriceUsd'],
        },
      },
      whatsappMessageEn: { type: 'string' },
      whatsappMessageAr: { type: 'string' },
    },
    required: [
      'titleEn',
      'titleAr',
      'summary',
      'deliverables',
      'lineItems',
      'whatsappMessageEn',
      'whatsappMessageAr',
    ],
  };

  app.post('/api/generate-sales-proposal', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const body = req.body ?? {};
    const clientCompany =
      typeof body.clientCompany === 'string' ? body.clientCompany.trim().slice(0, 120) : '';
    const tenantNameEn =
      typeof body.tenantNameEn === 'string' ? body.tenantNameEn.trim().slice(0, 120) : '';
    const tenantUrl =
      typeof body.tenantUrl === 'string' ? body.tenantUrl.trim().slice(0, 300) : '';
    const tier = typeof body.tier === 'string' ? body.tier.trim().slice(0, 32) : 'growth';
    const retainerUsd = Math.max(100, Math.min(200000, Number(body.retainerUsd) || 1500));

    if (!clientCompany || !tenantNameEn || !tenantUrl) {
      res.status(400).json({ error: 'Client company, tenant name, and URL are required.' });
      return;
    }

    try {
      const parsedUrl = new URL(tenantUrl);
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        res.status(400).json({ error: 'Tenant URL must use http:// or https://.' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'Invalid tenant URL.' });
      return;
    }

    try {
      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction:
            'You are a Senior B2B Marketing Agency Account Director in MENA. Write a concise, high-trust bilingual (EN/AR) client retainer proposal and invoice breakdown plus ready-to-send WhatsApp Business follow-up messages.',
          input: JSON.stringify({ clientCompany, tenantNameEn, tenantUrl, tier, retainerUsd }),
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: salesProposalSchema,
          },
          store: false,
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Empty sales proposal response.' });
        return;
      }

      res.json({ proposal: JSON.parse(rawJson) });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Proposal generation failed.';
      res.status(500).json({ error: `Proposal generation failed: ${msg}` });
    }
  });

  // Register Client Portal & Admin Security Auth routes
  const portalAuthBridge = registerPortalAuthRoutes(app, __dirname);

  // Register AI Customer Service (Multimodal PDF/Image/Camera + Reasoning Subagents + Voice AI)
  registerAiConciergeRoutes(app, {
    ai,
    audioAi,
    fastModel: MODEL_NAME,
    proModel: PRO_MODEL_NAME,
    ttsModel: TTS_MODEL_SINGLE,
    createInteractionWithRetry,
  });

  // Register Structured Domains/Subdomains, SaaS + One-Time Commerce, Payments & Double-Entry Accounting
  registerCommerceEngineRoutes(app, __dirname, portalAuthBridge.createPortalUserProgrammatic);

  // Register PostgreSQL Multi-Tenant Engine (Channels, Webhooks, Custom Domains, Users RBAC, PDF/Excel Docs)
  registerPlatformEngineRoutes(app);

  // Register Proposals, Quotations, RFP Chat (PDF/Camera/Scanner), AI Contracts E-Sign & Google Maps Locations
  registerDealsMapsRoutes(app);

  // Register Visitor Analytics, History & Records, Auto/Manual Backups (7-Day Cleaner) & Ready AI Templates
  registerOpsHubRoutes(app);

  // Register Commercial End-to-End Marketing Platform (Lifecycle, Calendar, Automation, Intel, A/B & Attribution)
  registerE2eMarketingRoutes(app);

  // Register Direct Marketing Customer Quotes, Dual-Scope Chat & Universal Enterprise ID Engine
  registerDirectAgencyIdRoutes(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`End-to-End Marketing Platform (EEMP) listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
