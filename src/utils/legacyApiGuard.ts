/**
 * Canonical registry of unmigrated legacy Express (`server.ts` / `server/*.ts`) API routes
 * that return HTTP 404 on the production Python FastAPI backend (`eemp_api.py`).
 * Tracks finding EEMP-XSY-001 so UI callers receive an explicit structured 501 response
 * with migration hints instead of an opaque raw 404.
 */
interface LegacyRouteRule {
  pattern: RegExp;
  replacement?: string;
}

const LEGACY_UNMIGRATED_ROUTES: readonly LegacyRouteRule[] = [
  { pattern: /^\/api\/admin-auth\/(login|claim|change-passcode|logout)$/, replacement: '/api/auth/*' },
  { pattern: /^\/api\/ai\/concierge-transcribe$/ },
  { pattern: /^\/api\/commerce\/settings$/, replacement: '/api/tenants/{slug}/settings' },
  { pattern: /^\/api\/commerce\/domains(\/[^/]+(\/verify)?)?$/, replacement: '/api/workspaces/{slug}/domains*' },
  { pattern: /^\/api\/commerce\/domains\/provision-tenant$/, replacement: '/api/tenants/register' },
  { pattern: /^\/api\/commerce\/self-register$/, replacement: '/api/tenants/register' },
  { pattern: /^\/api\/commerce\/one-time-projects\/[^/]+$/, replacement: '/api/commerce/invoices' },
  { pattern: /^\/api\/deals\/contracts(\/ai-generate|\/[^/]+(\/sign)?)?$/ },
  { pattern: /^\/api\/deals\/locations(\/[^/]+)?$/ },
  { pattern: /^\/api\/deals\/proposals(\/ai-draft|\/[^/]+(\/(share|messages|ai-chat-assist))?)?$/ },
  { pattern: /^\/api\/generate-(battlecard|learning-hub|sales-proposal|user-manual)$/ },
  { pattern: /^\/api\/refine-campaign-copy$/ },
  { pattern: /^\/api\/id-engine\/(mint|registry\/[^/]+)$/, replacement: '/api/id-engine/registry' },
  { pattern: /^\/api\/ops\/analytics\/ai-report$/ },
  { pattern: /^\/api\/ops\/backups(\/clean|\/policy|\/[^/]+(\/(download|restore))?)?$/ },
  { pattern: /^\/api\/ops\/templates(\/[^/]+(\/(ai-adapt|use))?)?$/ },
  { pattern: /^\/api\/platform\/documents(\/[^/]+)?$/ },
  { pattern: /^\/api\/platform\/users(\/[^/]+)?$/, replacement: '/api/tenants/{slug}/users*' },
  { pattern: /^\/api\/platform\/webhooks(\/[^/]+(\/test)?)?$/, replacement: '/api/workspaces/{slug}/webhooks*' },
];

export function matchLegacyUnmigratedRoute(rawUrl: string): LegacyRouteRule | null {
  let pathname = rawUrl;
  try {
    pathname = new URL(rawUrl, typeof window !== 'undefined' ? window.location.origin : 'https://marketing-ye.online').pathname;
  } catch {
    pathname = rawUrl.split('?')[0];
  }
  pathname = pathname.replace(/\/+$/, '');
  for (const rule of LEGACY_UNMIGRATED_ROUTES) {
    if (rule.pattern.test(pathname)) return rule;
  }
  return null;
}

export function wrapLegacy404Response(rawUrl: string, res: Response): Response {
  if (res.status !== 404) return res;
  const rule = matchLegacyUnmigratedRoute(rawUrl);
  if (!rule) return res;
  const hint = rule.replacement ? ` Use ${rule.replacement}.` : '';
  const body = {
    code: 'LEGACY_ENDPOINT_NOT_MIGRATED',
    error: `This feature endpoint has not yet been migrated to the FastAPI backend.${hint} / لم يتم ترحيل نقطة النهاية هذه بعد إلى الخادم الجديد.`,
    replacement: rule.replacement || null,
  };
  return new Response(JSON.stringify(body), {
    status: 501,
    statusText: 'Not Implemented',
    headers: { 'Content-Type': 'application/json' },
  });
}
