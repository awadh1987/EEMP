import type { Express, Request, Response } from 'express';
import type { GoogleGenAI } from '@google/genai';

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/x-m4a',
]);

const MAX_ATTACHMENT_BASE64_LEN = 12_500_000; // ~9MB binary
const MAX_AUDIO_BASE64_LEN = 12_000_000;

const CONCIERGE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description:
        'Warm, humanized, executive customer service response in the user language (Arabic or English). Clear, helpful, empathetic, well-structured, and grounded in EEMP capabilities and any attached PDF/image/camera photo.',
    },
    speechFriendlyReply: {
      type: 'string',
      description:
        'Natural spoken version of the reply (2 to 4 warm, concise conversational sentences with zero markdown, bullets, or URLs) ready for text-to-speech playback.',
    },
    primarySubagent: {
      type: 'string',
      enum: [
        'concierge_guide',
        'sales_advisor',
        'domain_architect',
        'accounting_billing',
        'creative_media',
      ],
    },
    consultingSubagents: {
      type: 'array',
      items: {
        type: 'string',
        enum: [
          'concierge_guide',
          'sales_advisor',
          'domain_architect',
          'accounting_billing',
          'creative_media',
        ],
      },
      description: '0 to 2 secondary specialist subagents consulted to synthesize the answer.',
    },
    reasoningSummary: {
      type: 'string',
      description:
        'Concise 2-4 sentence transparent reasoning summary explaining how the orchestrator routed the request, what key signals were extracted from text/PDF/image/camera, and why this recommendation fits.',
    },
    confidenceNote: {
      type: 'string',
      description: 'Short factual note about next concrete step or verification needed.',
    },
    suggestedActions: {
      type: 'array',
      description: '1 to 3 clickable in-app navigation shortcuts that help the user take immediate action.',
      items: {
        type: 'object',
        properties: {
          labelEn: { type: 'string' },
          labelAr: { type: 'string' },
          targetView: {
            type: 'string',
            enum: [
              'home',
              'studio',
              'graphics',
              'brand',
              'campaigns',
              'media',
              'domains',
              'commerce',
              'accounting',
              'portal',
              'clientAuth',
              'admin',
              'concierge',
            ],
          },
          contextHint: { type: 'string' },
        },
        required: ['labelEn', 'labelAr', 'targetView'],
      },
    },
  },
  required: [
    'reply',
    'speechFriendlyReply',
    'primarySubagent',
    'consultingSubagents',
    'reasoningSummary',
    'suggestedActions',
  ],
};

function parseBase64Payload(dataUrlOrRaw: string): { mime: string; base64: string } | null {
  if (typeof dataUrlOrRaw !== 'string' || !dataUrlOrRaw.trim()) return null;
  const trimmed = dataUrlOrRaw.trim();
  const match = trimmed.match(/^data:([a-zA-Z0-9.+/-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const base64 = match[2].replace(/\s+/g, '');
  if (!base64 || base64.length > MAX_ATTACHMENT_BASE64_LEN) return null;
  return { mime, base64 };
}

export function registerAiConciergeRoutes(
  app: Express,
  deps: {
    ai: GoogleGenAI;
    audioAi: GoogleGenAI;
    fastModel: string;
    proModel: string;
    ttsModel: string;
    createInteractionWithRetry: <T>(fn: () => Promise<T>, maxRetries?: number) => Promise<T>;
  }
): void {
  const { ai, audioAi, fastModel, proModel, ttsModel, createInteractionWithRetry } = deps;

  // 1. Interactive Reasoning Multi-Subagent AI Customer Service (Text + PDF + Image + Camera)
  app.post('/api/ai/concierge-chat', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    try {
      const body = req.body ?? {};
      const message =
        typeof body.message === 'string' ? body.message.trim().slice(0, 4000) : '';
      const uiLang = body.uiLang === 'ar' ? 'ar' : 'en';
      const reasoningMode = body.reasoningMode === 'deep' ? 'deep' : 'balanced';
      const preferredSubagent =
        typeof body.preferredSubagent === 'string' ? body.preferredSubagent.trim() : 'auto';
      const rawHistory = Array.isArray(body.history) ? body.history.slice(-8) : [];
      const rawAttachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 3) : [];
      const ctx = body.context && typeof body.context === 'object' ? body.context : {};

      if (!message && rawAttachments.length === 0) {
        res.status(400).json({ error: 'Please enter a message or attach a PDF, image, or camera capture.' });
        return;
      }

      const contentBlocks: Array<Record<string, unknown>> = [];

      for (const att of rawAttachments) {
        if (!att || typeof att.dataUrl !== 'string') continue;
        const parsed = parseBase64Payload(att.dataUrl);
        if (!parsed) {
          res.status(400).json({
            error: 'Attachment must be a valid PDF, PNG, JPEG, or WebP file under 9MB.',
          });
          return;
        }
        if (parsed.mime === 'application/pdf') {
          contentBlocks.push({
            type: 'document',
            mime_type: 'application/pdf',
            data: parsed.base64,
          });
        } else if (ALLOWED_IMAGE_MIMES.has(parsed.mime)) {
          contentBlocks.push({
            type: 'image',
            mime_type: parsed.mime,
            data: parsed.base64,
          });
        } else {
          res.status(400).json({
            error: `Unsupported file type (${parsed.mime}). Allowed: PDF, PNG, JPEG, WebP.`,
          });
          return;
        }
      }

      const historySummary = rawHistory
        .filter(
          (h: unknown): h is { role: string; text: string } =>
            Boolean(h && typeof h === 'object' && typeof (h as { text?: unknown }).text === 'string')
        )
        .map((h: { role: string; text: string }) =>
          `${h.role === 'assistant' ? 'EEMP Concierge' : 'User'}: ${h.text.slice(0, 600)}`
        )
        .join('\n');

      const promptLines = [
        `UI Language Preference: ${uiLang === 'ar' ? 'Arabic (العربية)' : 'English'} (always reply in the language the user wrote in; if they attached a file with no text, reply in the UI language).`,
        `Preferred Specialist Subagent Override: ${preferredSubagent}`,
        `Active Workspace Context: ${JSON.stringify({
          currentView: typeof ctx.currentView === 'string' ? ctx.currentView.slice(0, 40) : 'home',
          tenantName: typeof ctx.tenantName === 'string' ? ctx.tenantName.slice(0, 100) : 'EEMP Platform',
          tenantSlug: typeof ctx.tenantSlug === 'string' ? ctx.tenantSlug.slice(0, 64) : 'oxengl',
          rootDomain: typeof ctx.rootDomain === 'string' ? ctx.rootDomain.slice(0, 100) : 'marketing-ye.online',
          isVisitor: Boolean(ctx.isVisitor),
          totalTenants: Number(ctx.totalTenants) || 4,
          activeSubscriptions: Number(ctx.activeSubscriptions) || 0,
          activeOneTimeProjects: Number(ctx.activeOneTimeProjects) || 0,
        })}`,
      ];

      if (historySummary) {
        promptLines.push(`Recent Conversation:\n${historySummary}`);
      }

      promptLines.push(
        `User Request: ${
          message ||
          'Please carefully analyze the attached PDF/image/camera capture and advise me on next steps inside End-to-End Marketing Platform (EEMP).'
        }`
      );

      contentBlocks.push({
        type: 'text',
        text: promptLines.join('\n\n'),
      });

      const systemInstruction = `You are the warm, deeply humanized, reasoning AI Customer Service Orchestrator for **End-to-End Marketing Platform (EEMP)** — an enterprise bilingual (Arabic & English) multi-tenant SaaS & One-Time Agency platform.

You lead 5 specialist subagents and route every visitor or client inquiry transparently:
1. "concierge_guide" (Visitor & User Guider): Welcomes new visitors and logged-in users, gives crystal-clear step-by-step walkthroughs of EEMP modules (Marketing Plans, Graphic Generator, Brand & Docs, Multi-Campaigns & Ads, Media Kit & Video, Domains & Subdomains, Self-Registration, Accounting), and provides direct clickable shortcuts.
2. "sales_advisor" (SaaS & One-Time Package Advisor): Explains the difference between recurring EEMP SaaS Plans (Starter $490/mo, Growth $1,450/mo, Enterprise $3,200/mo — 20% off annual) AND One-Time Client Project Packages (Brand Kit $1,250, 30-Day Launch & Media $1,850, Website Audit & Manual $890, Turnkey Enterprise $3,600, or custom quotes) across USD, SAR, AED, and YER.
3. "domain_architect" (Domains & Subdomains Architect): Guides EEMP and tenant subdomain hierarchies (e.g. www/app/portal/pay/api/docs under root domain, plus <tenant>.marketing-ye.online, portal.<tenant>, campaigns.<tenant>, media.<tenant>, learn.<tenant> and custom domains with CNAME/A/TXT DNS records and SSL).
4. "accounting_billing" (Accounting, Payments & Tax Specialist): Explains payment methods (Card, Mada/Apple Pay, Bank Wire / Al-Kuraimi / Al-Rajhi, USDT TRC-20, Corporate Net-15 PO), tax invoices, double-entry general ledger entries, P&L, and receivables.
5. "creative_media" (Multimodal PDF, Image & Camera Analyst): Inspects uploaded PDFs (briefs, contracts, invoices, brochures), images (designs, logos, ads, screenshots), and live camera captures (physical products, packaging, receipts, business cards) with concrete, actionable creative, marketing, or billing takeaways.

Tone & Craft:
- Sound genuinely human, warm, clear, respectful, and executive — never robotic or generic.
- If a PDF, image, or camera capture is attached, reference specific real details observed in it (text, layout, numbers, colors, product cues, or invoice line items).
- Always provide 1 to 3 helpful, directly relevant suggestedActions with exact EEMP targetView IDs so the user can jump straight to the right tool.`;

      const selectedModel = reasoningMode === 'deep' || rawAttachments.length > 0 ? proModel : fastModel;
      const thinkingLevel = reasoningMode === 'deep' ? 'medium' : 'low';

      const interaction = await createInteractionWithRetry(() =>
        ai.interactions.create({
          model: selectedModel,
          system_instruction: systemInstruction,
          input: contentBlocks as never,
          generation_config: { thinking_level: thinkingLevel },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: CONCIERGE_RESPONSE_SCHEMA,
          },
          store: false,
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'AI concierge returned an empty response.' });
        return;
      }

      const parsed = JSON.parse(rawJson);
      res.json({
        ...parsed,
        modelUsed: selectedModel,
        reasoningMode,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'AI concierge request failed.';
      res.status(500).json({ error: `AI concierge failed: ${msg}` });
    }
  });

  // 2. Voice Input Transcription using gemini-3.5-transcribe (v1beta audioAi)
  app.post('/api/ai/concierge-transcribe', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    try {
      const body = req.body ?? {};
      const audioDataUrl = typeof body.audioDataUrl === 'string' ? body.audioDataUrl.trim() : '';
      const uiLang = body.uiLang === 'ar' ? 'ar' : 'en';

      const match = audioDataUrl.match(/^data:([a-zA-Z0-9.+/-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/);
      if (!match) {
        res.status(400).json({ error: 'Valid base64 audio recording is required.' });
        return;
      }
      const mimeType = match[1].toLowerCase();
      const base64Audio = match[2].replace(/\s+/g, '');
      if (!ALLOWED_AUDIO_MIMES.has(mimeType) || base64Audio.length > MAX_AUDIO_BASE64_LEN) {
        res.status(400).json({ error: 'Unsupported audio format or recording exceeds 9MB limit.' });
        return;
      }

      const interaction = await createInteractionWithRetry(() =>
        audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: base64Audio,
              mime_type: mimeType,
            },
            {
              type: 'text',
              text:
                uiLang === 'ar'
                  ? 'Transcribe this spoken customer query accurately in its original spoken language (Arabic or English). Output only the clean transcript text.'
                  : 'Transcribe this spoken customer query accurately in its original spoken language (English or Arabic). Output only the clean transcript text.',
            },
          ],
          store: false,
        })
      );

      const transcript = (interaction.output_text || '').trim();
      res.json({ transcript });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Audio transcription failed.';
      res.status(500).json({ error: `Voice transcription failed: ${msg}` });
    }
  });

  // 3. Humanized Voice Output (TTS) using gemini-3.8-flash-lite-tts (v1beta audioAi)
  app.post('/api/ai/concierge-tts', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    try {
      const body = req.body ?? {};
      const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1200) : '';
      const voice = ['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir'].includes(body.voice)
        ? body.voice
        : 'Kore';
      const isArabicText = /[\u0600-\u06FF]/.test(text);
      const language = isArabicText ? 'ar-EG' : 'en-US';

      if (!text) {
        res.status(400).json({ error: 'Text is required for voice synthesis.' });
        return;
      }

      const interaction = await createInteractionWithRetry(() =>
        audioAi.interactions.create({
          model: ttsModel,
          input: [
            {
              type: 'text',
              text,
              annotations: [
                {
                  type: 'speech_metadata',
                  style: isArabicText
                    ? 'Warm, reassuring, natural human customer concierge speaking clear modern Arabic'
                    : 'Warm, empathetic, articulate human customer concierge with natural conversational pacing',
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [
              {
                language,
                voice,
              },
            ],
          },
          store: false,
        })
      );

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'Voice synthesizer returned empty audio.' });
        return;
      }

      // Unary Gemini 3.8 TTS returns a complete RIFF WAV file directly.
      res.json({
        audioDataUrl: `data:audio/wav;base64,${audio.data}`,
        mimeType: 'audio/wav',
        voice,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Voice synthesis failed.';
      res.status(500).json({ error: `Voice synthesis failed: ${msg}` });
    }
  });
}
