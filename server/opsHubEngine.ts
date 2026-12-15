import type { Express, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { optionalAuth, type AuthRequest } from '../src/middleware/auth.ts';
import {
  createBackupSnapshot,
  deleteAiTemplate,
  deleteBackupById,
  getAiTemplateById,
  getBackupPayloadForDownload,
  getOpsSuiteSnapshot,
  getVisitorAnalyticsSummary,
  incrementTemplateUsage,
  recordHistoryEntry,
  recordVisitorEvent,
  restoreBackupSnapshot,
  runAutoBackupCheckIfDue,
  runBackupSevenDayCleaner,
  upsertAiTemplate,
  upsertBackupPolicy,
} from '../src/db/opsSuiteRepo.ts';
import type {
  AiTemplateGeneratorType,
  DeviceType,
  HistoryActionType,
  HistorySeverity,
  VisitorType,
} from '../src/types/opsSuite';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    timeout: 120_000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const FAST_MODEL = 'gemini-4-hydrogen';

const VALID_VISITOR_TYPES = new Set<VisitorType>([
  'public_visitor',
  'client_portal',
  'tenant_member',
  'admin',
]);
const VALID_DEVICE_TYPES = new Set<DeviceType>(['desktop', 'mobile', 'tablet']);
const VALID_ACTIONS = new Set<HistoryActionType>([
  'create',
  'update',
  'delete',
  'generate',
  'export',
  'backup',
  'restore',
  'auth',
  'share',
]);
const VALID_SEVERITIES = new Set<HistorySeverity>(['info', 'warning', 'critical']);
const VALID_GENERATORS = new Set<AiTemplateGeneratorType>([
  'brand',
  'marketing_plan',
  'media_package',
  'graphic',
  'campaigns_ads',
  'proposal_contract',
]);

let hourlySchedulerStarted = false;

export function registerOpsHubRoutes(app: Express): void {
  // Start safe background 1-hour timer for auto-backups & 7-day cleaner (lazy: never runs eagerly at boot)
  if (!hourlySchedulerStarted) {
    hourlySchedulerStarted = true;
    const timer = setInterval(() => {
      runAutoBackupCheckIfDue().catch((err) => {
        console.error('[ops/scheduler] periodic check warning:', err instanceof Error ? err.message : err);
      });
    }, 60 * 60 * 1000);
    if (typeof timer.unref === 'function') timer.unref();
  }

  // 1. Unified Operations Overview (Analytics + History + Backups + Templates)
  app.get('/api/ops/overview', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug =
        typeof req.query.tenantSlug === 'string' ? req.query.tenantSlug.trim() : 'all';
      const rangeDays = Number.isFinite(Number(req.query.rangeDays))
        ? Math.min(365, Math.max(0, Number(req.query.rangeDays)))
        : 30;
      const snapshot = await getOpsSuiteSnapshot(tenantSlug, rangeDays);
      res.json(snapshot);
    } catch (error) {
      console.error('[ops/overview] error:', error);
      res.status(500).json({ error: 'Failed to load operations suite snapshot.' });
    }
  });

  // 2. Track Real UI Visitor / Viewer Event
  app.post('/api/ops/analytics/track', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const sessionId =
        typeof req.body?.sessionId === 'string' && req.body.sessionId.trim().length >= 4
          ? req.body.sessionId.trim().slice(0, 80)
          : '';
      const pageView =
        typeof req.body?.pageView === 'string' && req.body.pageView.trim()
          ? req.body.pageView.trim().slice(0, 80)
          : '';
      if (!sessionId || !pageView) {
        res.status(400).json({ error: 'sessionId and pageView are required.' });
        return;
      }

      const event = await recordVisitorEvent({
        tenantSlug: typeof req.body?.tenantSlug === 'string' ? req.body.tenantSlug : '_platform',
        sessionId,
        pageView,
        visitorType: VALID_VISITOR_TYPES.has(req.body?.visitorType)
          ? req.body.visitorType
          : 'public_visitor',
        deviceType: VALID_DEVICE_TYPES.has(req.body?.deviceType) ? req.body.deviceType : 'desktop',
        country: typeof req.body?.country === 'string' ? req.body.country : 'Yemen',
        city: typeof req.body?.city === 'string' ? req.body.city : "Sana'a",
        referrer: typeof req.body?.referrer === 'string' ? req.body.referrer : 'direct',
        locale: req.body?.locale === 'ar' ? 'ar' : 'en',
        durationSec: Number(req.body?.durationSec) || 35,
        converted: Boolean(req.body?.converted),
      });

      res.json({ ok: true, event });
    } catch (error) {
      console.error('[ops/analytics/track] error:', error);
      res.status(500).json({ error: 'Failed to track visitor event.' });
    }
  });

  // 3. AI Executive Visitor & Conversion Report (Gemini Interactions API)
  app.post('/api/ops/analytics/ai-report', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'Gemini API key is not configured.' });
        return;
      }
      const tenantSlug =
        typeof req.body?.tenantSlug === 'string' ? req.body.tenantSlug.trim() : 'all';
      const rangeDays = Number.isFinite(Number(req.body?.rangeDays))
        ? Math.min(365, Math.max(1, Number(req.body.rangeDays)))
        : 30;
      const summary = await getVisitorAnalyticsSummary(tenantSlug, rangeDays);

      const reportSchema = {
        type: 'object',
        properties: {
          headlineEn: { type: 'string' },
          headlineAr: { type: 'string' },
          executiveSummaryEn: { type: 'string' },
          executiveSummaryAr: { type: 'string' },
          keyFindings: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                titleEn: { type: 'string' },
                titleAr: { type: 'string' },
                metric: { type: 'string' },
                impact: { type: 'string', enum: ['high', 'medium'] },
              },
              required: ['titleEn', 'titleAr', 'metric', 'impact'],
            },
          },
          recommendations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                actionEn: { type: 'string' },
                actionAr: { type: 'string' },
                expectedLift: { type: 'string' },
              },
              required: ['actionEn', 'actionAr', 'expectedLift'],
            },
          },
        },
        required: [
          'headlineEn',
          'headlineAr',
          'executiveSummaryEn',
          'executiveSummaryAr',
          'keyFindings',
          'recommendations',
        ],
      };

      const interaction = await ai.interactions.create({
        model: FAST_MODEL,
        system_instruction:
          'You are a Principal SaaS Growth & Conversion Analyst for End-to-End Marketing Platform (EEMP). Analyze the real visitor metrics JSON and produce an executive bilingual (EN/AR) diagnostic report with 3–4 sharp findings and 3–4 high-impact conversion recommendations.',
        input: JSON.stringify({
          scope: tenantSlug === 'all' ? 'Full EEMP Platform' : tenantSlug,
          rangeDays,
          metrics: {
            totalViews: summary.totalViews,
            uniqueVisitors: summary.uniqueVisitors,
            avgDurationSec: summary.avgDurationSec,
            conversionRatePct: summary.conversionRatePct,
            arabicSharePct: summary.arabicSharePct,
            topPages: summary.topPages,
            byDevice: summary.byDevice,
            byCountry: summary.byCountry,
            byReferrer: summary.byReferrer,
            byTenant: summary.byTenant,
          },
        }),
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: reportSchema,
        },
        store: false,
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Empty AI analytics report response.' });
        return;
      }

      const parsed = JSON.parse(raw);
      await recordHistoryEntry({
        tenantSlug: tenantSlug === 'all' ? '_platform' : tenantSlug,
        module: 'analytics',
        actionType: 'generate',
        entityType: 'ai_analytics_report',
        entityId: `RPT-${Date.now()}`,
        title: `Generated AI Visitor & Conversion Report (${tenantSlug === 'all' ? 'EEMP Platform' : tenantSlug})`,
        summary: String(parsed.headlineEn || '').slice(0, 300),
        actorName: req.user?.name || req.user?.email || 'EEMP Strategist',
        actorEmail: req.user?.email || '',
        actorRole: 'admin',
        severity: 'info',
        snapshot: { rangeDays, totalViews: summary.totalViews, conversionRatePct: summary.conversionRatePct },
      });

      res.json({
        report: {
          ...parsed,
          generatedAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      console.error('[ops/analytics/ai-report] error:', error);
      res.status(500).json({ error: 'Failed to generate AI visitor analytics report.' });
    }
  });

  // 4. Record History / Audit Activity Entry
  app.post('/api/ops/history', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      if (!title) {
        res.status(400).json({ error: 'Record title is required.' });
        return;
      }
      const entry = await recordHistoryEntry({
        tenantSlug: typeof req.body?.tenantSlug === 'string' ? req.body.tenantSlug : '_platform',
        module: typeof req.body?.module === 'string' ? req.body.module : 'platform',
        actionType: VALID_ACTIONS.has(req.body?.actionType) ? req.body.actionType : 'update',
        entityType: typeof req.body?.entityType === 'string' ? req.body.entityType : 'manual_log',
        entityId: typeof req.body?.entityId === 'string' ? req.body.entityId : '',
        title,
        summary: typeof req.body?.summary === 'string' ? req.body.summary : '',
        actorName:
          typeof req.body?.actorName === 'string' && req.body.actorName.trim()
            ? req.body.actorName.trim()
            : req.user?.name || req.user?.email || 'EEMP Operator',
        actorEmail: req.user?.email || (typeof req.body?.actorEmail === 'string' ? req.body.actorEmail : ''),
        actorRole: typeof req.body?.actorRole === 'string' ? req.body.actorRole : 'admin',
        severity: VALID_SEVERITIES.has(req.body?.severity) ? req.body.severity : 'info',
        snapshot:
          req.body?.snapshot && typeof req.body.snapshot === 'object'
            ? (req.body.snapshot as Record<string, unknown>)
            : {},
      });
      res.json({ record: entry });
    } catch (error) {
      console.error('[ops/history] error:', error);
      res.status(500).json({ error: 'Failed to save history record.' });
    }
  });

  // 5. Create Manual or Auto Backup Snapshot
  app.post('/api/ops/backups', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug =
        typeof req.body?.tenantSlug === 'string' && req.body.tenantSlug.trim()
          ? req.body.tenantSlug.trim()
          : '_platform';
      const label = typeof req.body?.label === 'string' ? req.body.label.trim() : '';
      const backupType = req.body?.backupType === 'auto_scheduled' ? 'auto_scheduled' : 'manual';

      const backup = await createBackupSnapshot({
        tenantSlug,
        backupType,
        label: label || undefined,
        createdBy: req.user?.email || (typeof req.body?.createdBy === 'string' ? req.body.createdBy : 'EEMP Admin'),
      });
      res.json({ backup });
    } catch (error) {
      console.error('[ops/backups] error:', error);
      res.status(500).json({ error: 'Failed to create backup snapshot.' });
    }
  });

  // 6. Update Automatic Backup Policy (7-day retention enforced)
  app.put('/api/ops/backups/policy', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tenantSlug =
        typeof req.body?.tenantSlug === 'string' && req.body.tenantSlug.trim()
          ? req.body.tenantSlug.trim()
          : '_platform';
      const policy = await upsertBackupPolicy({
        tenantSlug,
        autoEnabled: Boolean(req.body?.autoEnabled),
        intervalHours: Number(req.body?.intervalHours) || 24,
      });
      res.json({ policy });
    } catch (error) {
      console.error('[ops/backups/policy] error:', error);
      res.status(500).json({ error: 'Failed to update backup policy.' });
    }
  });

  // 7. Run 1-Week (7-Day) Backup Cleaner & Due Auto-Backup Sweep Now
  app.post('/api/ops/backups/clean', optionalAuth, async (_req: AuthRequest, res: Response) => {
    try {
      const result = await runBackupSevenDayCleaner();
      const autoCreated = await runAutoBackupCheckIfDue();
      res.json({ ...result, autoCreated });
    } catch (error) {
      console.error('[ops/backups/clean] error:', error);
      res.status(500).json({ error: 'Failed to execute 7-day backup cleaner.' });
    }
  });

  // 8. Download & Verify Integrity of a Backup Snapshot
  app.get('/api/ops/backups/:id/download', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid backup ID.' });
        return;
      }
      const data = await getBackupPayloadForDownload(id);
      if (!data) {
        res.status(404).json({ error: 'Backup snapshot not found.' });
        return;
      }
      res.json(data);
    } catch (error) {
      console.error('[ops/backups/download] error:', error);
      res.status(500).json({ error: 'Failed to download backup snapshot.' });
    }
  });

  // 9. Restore Backup Snapshot (with SHA-256 check + Pre-Restore Safety Snapshot)
  app.post('/api/ops/backups/:id/restore', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid backup ID.' });
        return;
      }
      const result = await restoreBackupSnapshot(id, req.user?.email || 'EEMP Admin');
      res.json(result);
    } catch (error) {
      console.error('[ops/backups/restore] error:', error);
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Failed to restore backup snapshot.',
      });
    }
  });

  // 10. Delete Specific Backup Snapshot
  app.delete('/api/ops/backups/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid backup ID.' });
        return;
      }
      const deleted = await deleteBackupById(id);
      if (!deleted) {
        res.status(404).json({ error: 'Backup not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('[ops/backups/delete] error:', error);
      res.status(500).json({ error: 'Failed to delete backup snapshot.' });
    }
  });

  // 11. Save Custom AI Template (EEMP Global or Per-Tenant)
  app.post('/api/ops/templates', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const titleEn = typeof req.body?.titleEn === 'string' ? req.body.titleEn.trim() : '';
      const promptPresetEn =
        typeof req.body?.promptPresetEn === 'string' ? req.body.promptPresetEn.trim() : '';
      const generatorType: AiTemplateGeneratorType = VALID_GENERATORS.has(req.body?.generatorType)
        ? req.body.generatorType
        : 'marketing_plan';

      if (!titleEn || !promptPresetEn) {
        res.status(400).json({ error: 'Template title and prompt preset are required.' });
        return;
      }

      const saved = await upsertAiTemplate({
        id: Number.isFinite(Number(req.body?.id)) ? Number(req.body.id) : undefined,
        tenantSlug:
          typeof req.body?.tenantSlug === 'string' && req.body.tenantSlug.trim()
            ? req.body.tenantSlug.trim().slice(0, 64)
            : '_platform',
        generatorType,
        sector:
          typeof req.body?.sector === 'string' && req.body.sector.trim()
            ? req.body.sector.trim().slice(0, 80)
            : 'Custom Business',
        titleEn: titleEn.slice(0, 160),
        titleAr:
          typeof req.body?.titleAr === 'string' && req.body.titleAr.trim()
            ? req.body.titleAr.trim().slice(0, 160)
            : titleEn.slice(0, 160),
        descriptionEn:
          typeof req.body?.descriptionEn === 'string'
            ? req.body.descriptionEn.trim().slice(0, 500)
            : '',
        descriptionAr:
          typeof req.body?.descriptionAr === 'string'
            ? req.body.descriptionAr.trim().slice(0, 500)
            : '',
        promptPresetEn: promptPresetEn.slice(0, 2000),
        promptPresetAr:
          typeof req.body?.promptPresetAr === 'string' && req.body.promptPresetAr.trim()
            ? req.body.promptPresetAr.trim().slice(0, 2000)
            : promptPresetEn.slice(0, 2000),
        config:
          req.body?.config && typeof req.body.config === 'object' ? req.body.config : {},
        tags: Array.isArray(req.body?.tags)
          ? req.body.tags
              .filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
              .slice(0, 8)
          : [],
        isFeatured: Boolean(req.body?.isFeatured),
        createdBy: req.user?.email || 'EEMP Strategist',
      });

      res.json({ template: saved });
    } catch (error) {
      console.error('[ops/templates] error:', error);
      res.status(500).json({ error: 'Failed to save AI template.' });
    }
  });

  // 12. Record Template Usage Count
  app.post('/api/ops/templates/:id/use', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid template ID.' });
        return;
      }
      const updated = await incrementTemplateUsage(id);
      if (!updated) {
        res.status(404).json({ error: 'Template not found.' });
        return;
      }
      res.json({ template: updated });
    } catch (error) {
      console.error('[ops/templates/use] error:', error);
      res.status(500).json({ error: 'Failed to update template usage.' });
    }
  });

  // 13. AI Tailor Any Template for Active Tenant & Save Copy
  app.post(
    '/api/ops/templates/:id/ai-adapt',
    optionalAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        if (!process.env.GEMINI_API_KEY) {
          res.status(503).json({ error: 'Gemini API key is not configured.' });
          return;
        }
        const id = Number(req.params.id);
        const base = await getAiTemplateById(id);
        if (!base) {
          res.status(404).json({ error: 'Template not found.' });
          return;
        }
        const tenantSlug =
          typeof req.body?.tenantSlug === 'string' && req.body.tenantSlug.trim()
            ? req.body.tenantSlug.trim().slice(0, 64)
            : '_platform';
        const tenantNameEn =
          typeof req.body?.tenantNameEn === 'string' ? req.body.tenantNameEn.trim().slice(0, 120) : tenantSlug;
        const tenantSector =
          typeof req.body?.tenantSector === 'string' ? req.body.tenantSector.trim().slice(0, 120) : base.sector;
        const tenantUrl =
          typeof req.body?.tenantUrl === 'string' ? req.body.tenantUrl.trim().slice(0, 200) : '';

        const adaptSchema = {
          type: 'object',
          properties: {
            titleEn: { type: 'string' },
            titleAr: { type: 'string' },
            descriptionEn: { type: 'string' },
            descriptionAr: { type: 'string' },
            promptPresetEn: { type: 'string' },
            promptPresetAr: { type: 'string' },
            tags: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'titleEn',
            'titleAr',
            'descriptionEn',
            'descriptionAr',
            'promptPresetEn',
            'promptPresetAr',
            'tags',
          ],
        };

        const interaction = await ai.interactions.create({
          model: FAST_MODEL,
          system_instruction:
            'You are a Principal Brand & Marketing Prompt Architect for End-to-End Marketing Platform (EEMP). Adapt the base AI generator template specifically for the target tenant brand, sector, and URL in sharp executive English AND natural Modern Standard Arabic.',
          input: JSON.stringify({
            baseTemplate: {
              generatorType: base.generatorType,
              titleEn: base.titleEn,
              promptPresetEn: base.promptPresetEn,
              config: base.config,
            },
            targetTenant: { tenantSlug, tenantNameEn, tenantSector, tenantUrl },
          }),
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: adaptSchema,
          },
          store: false,
        });

        const raw = interaction.output_text?.trim();
        if (!raw) {
          res.status(502).json({ error: 'Empty AI template adaptation response.' });
          return;
        }
        const adapted = JSON.parse(raw);

        const saved = await upsertAiTemplate({
          tenantSlug,
          generatorType: base.generatorType,
          sector: tenantSector,
          titleEn: String(adapted.titleEn || `${tenantNameEn} — ${base.titleEn}`).slice(0, 160),
          titleAr: String(adapted.titleAr || base.titleAr).slice(0, 160),
          descriptionEn: String(adapted.descriptionEn || base.descriptionEn).slice(0, 500),
          descriptionAr: String(adapted.descriptionAr || base.descriptionAr).slice(0, 500),
          promptPresetEn: String(adapted.promptPresetEn || base.promptPresetEn).slice(0, 2000),
          promptPresetAr: String(adapted.promptPresetAr || base.promptPresetAr).slice(0, 2000),
          config: base.config,
          tags: Array.isArray(adapted.tags) ? adapted.tags.map(String).slice(0, 6) : base.tags,
          isFeatured: true,
          createdBy: req.user?.email || 'EEMP AI Template Tailor',
        });

        res.json({ template: saved });
      } catch (error) {
        console.error('[ops/templates/ai-adapt] error:', error);
        res.status(500).json({ error: 'Failed to AI-tailor template for tenant.' });
      }
    }
  );

  // 14. Delete Custom AI Template
  app.delete('/api/ops/templates/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid template ID.' });
        return;
      }
      const deleted = await deleteAiTemplate(id);
      if (!deleted) {
        res.status(404).json({ error: 'Template not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('[ops/templates/delete] error:', error);
      res.status(500).json({ error: 'Failed to delete AI template.' });
    }
  });
}
