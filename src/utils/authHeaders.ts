import type { PlatformUser } from '../platformAuth';
import type { ProductionProfile } from '../types/marketing';
import type { PortalRegisteredUser } from '../types/enterpriseStudio';
import type { WorkspaceViewId } from '../components/WorkspaceLauncherNav';

export const PUBLIC_WORKSPACE_VIEWS: ReadonlySet<WorkspaceViewId> = new Set([
  'home',
  'tenantHome',
  'clientAuth',
]);

export const ROOT_PLATFORM_HOSTS = new Set([
  'marketing-ye.online',
  'www.marketing-ye.online',
  'localhost',
  '127.0.0.1',
]);

const RESERVED_SUBDOMAINS = new Set([
  'www',
  'app',
  'api',
  'portal',
  'webhooks',
  'cdn',
  'docs',
]);

const VALID_TENANT_SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;

const PUBLIC_LANDING_HASHES = new Set([
  '',
  'top',
  'request-offer',
  'ai-showcase',
  'media-studio',
  'portfolio',
  'sales-tiers',
  'contacts-map',
  'tenant-request-offer',
  'tenant-services',
  'tenant-contacts',
]);

const ROUTE_VIEW_MAP: Record<string, WorkspaceViewId> = {
  admin: 'admin',
  workspace: 'e2ePlatform',
  overview: 'overview',
  e2eplatform: 'e2ePlatform',
  e2e: 'e2ePlatform',
  directagency: 'directAgency',
  idcontrolhub: 'idControlHub',
  studio: 'studio',
  graphics: 'graphics',
  brand: 'brand',
  campaigns: 'campaigns',
  media: 'media',
  funnel: 'funnel',
  portal: 'portal',
  clientauth: 'clientAuth',
  'client-portal': 'clientAuth',
  login: 'clientAuth',
  auth: 'clientAuth',
  learning: 'learning',
  manual: 'manual',
  library: 'library',
  concierge: 'concierge',
  domains: 'domains',
  commerce: 'commerce',
  accounting: 'accounting',
  commsinfra: 'commsInfra',
  docscycle: 'docsCycle',
  tenantusers: 'tenantUsers',
  proposalshub: 'proposalsHub',
  locationsmap: 'locationsMap',
  analyticshub: 'analyticsHub',
  historyhub: 'historyHub',
  backupshub: 'backupsHub',
  templateshub: 'templatesHub',
};

export interface ParsedUrlTarget {
  view: WorkspaceViewId;
  tenantSlug?: string;
  portalScope?: string;
  offerFocused?: boolean;
  redirectToUrl?: string;
}

export interface CanonicalWorkspaceUrls {
  routingMode: 'custom_domain' | 'subdomain_prefix';
  host: string;
  homeUrl: string;
  clientPortalUrl: string;
  clientPortalScopeUrl: (scope: string) => string;
  offerUrl: string;
  workspaceUrl: string;
  homePath: string;
  clientPortalPath: string;
  offerPath: string;
  workspacePath: string;
}

export function buildWorkspaceUrls(agency: {
  slug: string;
  customDomain?: string | null;
  subdomain?: string | null;
}): CanonicalWorkspaceUrls {
  const slug = (agency.slug || 'eemp').trim().toLowerCase();
  const rootDomain = 'marketing-ye.online';
  const customHost = normalizeHost(agency.customDomain);
  const isRealCustom =
    Boolean(customHost) &&
    !ROOT_PLATFORM_HOSTS.has(customHost) &&
    !customHost.endsWith(`.${rootDomain}`);

  if (isRealCustom) {
    // Custom domain resolves directly WITHOUT prepending <slug>
    return {
      routingMode: 'custom_domain',
      host: customHost,
      homeUrl: `https://${customHost}/`,
      clientPortalUrl: `https://${customHost}/client/portal`,
      clientPortalScopeUrl: (scope: string) =>
        `https://${customHost}/client/portal/${encodeURIComponent(scope.trim().toLowerCase())}`,
      offerUrl: `https://${customHost}/offer`,
      workspaceUrl: `https://${customHost}/workspace`,
      homePath: '/',
      clientPortalPath: '/client/portal',
      offerPath: '/offer',
      workspacePath: '/workspace',
    };
  }

  const subHost = normalizeHost(agency.subdomain) || `${slug}.${rootDomain}`;
  return {
    routingMode: 'subdomain_prefix',
    host: subHost,
    homeUrl: `https://${subHost}/`,
    clientPortalUrl: `https://${subHost}/client/portal`,
    clientPortalScopeUrl: (scope: string) =>
      `https://${subHost}/client/portal/${encodeURIComponent(scope.trim().toLowerCase())}`,
    offerUrl: `https://${subHost}/offer`,
    workspaceUrl: `https://${subHost}/workspace`,
    homePath: '/',
    clientPortalPath: '/client/portal',
    offerPath: '/offer',
    workspacePath: '/workspace',
  };
}

export function normalizeHost(rawHost: string | undefined | null): string {
  if (!rawHost) return '';
  return rawHost
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split(':')[0]
    .replace(/\.+$/, '');
}

export function resolveTenantSlugFromHostname(
  hostname: string | undefined | null,
  tenants: Array<Pick<ProductionProfile, 'slug' | 'url' | 'customDomain' | 'subdomain'>>
): string | null {
  const host = normalizeHost(hostname);
  if (!host || ROOT_PLATFORM_HOSTS.has(host)) return null;
  const strippedWww = host.startsWith('www.') ? host.slice(4) : host;

  // 1. Subdomain prefix pattern on EEMP platform domain: <slug>.marketing-ye.online
  if (host.endsWith('.marketing-ye.online')) {
    const sub = host.slice(0, -'.marketing-ye.online'.length);
    if (sub && !RESERVED_SUBDOMAINS.has(sub) && VALID_TENANT_SLUG_RE.test(sub)) {
      return sub;
    }
    return null;
  }

  // 2. Direct exact match for configured customDomain (WITHOUT prepending <slug>)
  for (const t of tenants) {
    if (!t || !t.slug) continue;
    const customHost = normalizeHost(t.customDomain);
    if (customHost && (customHost === host || customHost === strippedWww)) {
      return t.slug.toLowerCase();
    }
    const subHost = normalizeHost(t.subdomain);
    if (subHost && subHost === host) return t.slug.toLowerCase();
    const urlHost = normalizeHost(t.url);
    if (urlHost && !ROOT_PLATFORM_HOSTS.has(urlHost) && (urlHost === host || urlHost === strippedWww)) {
      return t.slug.toLowerCase();
    }
  }
  return null;
}

const RESERVED_ROOT_PATHS = new Set([
  'api',
  'health',
  'assets',
  'static',
  'favicon.ico',
  'robots.txt',
  'sitemap.xml',
]);

export function parseWorkspaceUrlTarget(
  pathname: string,
  hash: string,
  knownTenantSlugs: string[],
  hostname?: string,
  tenants?: Array<Pick<ProductionProfile, 'slug' | 'url' | 'customDomain' | 'subdomain'>>
): ParsedUrlTarget | null {
  const knownSet = new Set(knownTenantSlugs.map((s) => s.trim().toLowerCase()));
  const cleanPath = (pathname || '').replace(/^\/+|\/+$/g, '');
  const segments = cleanPath
    ? cleanPath.split('/').map((s) => {
      try {
        return decodeURIComponent(s).trim();
      } catch {
        return s.trim();
      }
    })
    : [];
  const lowerFirst = (segments[0] || '').toLowerCase();
  const lowerSecond = (segments[1] || '').toLowerCase();
  const lowerThird = (segments[2] || '').toLowerCase();
  const cleanHash = (hash || '').replace(/^#\/?/, '').trim().toLowerCase();

  const hostTenantSlug =
    hostname && tenants ? resolveTenantSlugFromHostname(hostname, tenants) : null;

  // Root path or index.html
  if (!lowerFirst || lowerFirst === 'index.html') {
    if (!cleanHash || PUBLIC_LANDING_HASHES.has(cleanHash)) {
      if (hostTenantSlug) {
        return { view: 'tenantHome', tenantSlug: hostTenantSlug };
      }
      return null;
    }
    const hashBase = cleanHash.split('/')[0];
    const hashTarget = ROUTE_VIEW_MAP[hashBase];
    if (hashTarget) {
      return { view: hashTarget, tenantSlug: hostTenantSlug || undefined };
    }
    if (hostTenantSlug) {
      return { view: 'tenantHome', tenantSlug: hostTenantSlug };
    }
    return null;
  }

  // Clean paths on a custom domain OR <slug>.marketing-ye.online (no <slug> in path)
  if (hostTenantSlug) {
    if (lowerFirst === 'client' && lowerSecond === 'portal') {
      return {
        view: 'clientAuth',
        tenantSlug: hostTenantSlug,
        portalScope: lowerThird || undefined,
      };
    }
    if (lowerFirst === 'offer' || lowerFirst === 'quote') {
      return { view: 'tenantHome', tenantSlug: hostTenantSlug, offerFocused: true };
    }
    if (lowerFirst === 'workspace' || lowerFirst === 'studio') {
      return {
        view: lowerFirst === 'studio' ? 'studio' : 'e2ePlatform',
        tenantSlug: hostTenantSlug,
      };
    }
  }

  // Direct /client/portal[/<scope>] on root domain (defaults to EEMP direct client portal)
  if (lowerFirst === 'client' && lowerSecond === 'portal') {
    return {
      view: 'clientAuth',
      tenantSlug: hostTenantSlug || 'eemp',
      portalScope: lowerThird || undefined,
    };
  }

  // Legacy /tenants/<slug>[/rest] on root domain -> redirect to https://<slug>.marketing-ye.online/<rest>
  if ((lowerFirst === 'tenants' || lowerFirst === 'tenant') && segments[1]) {
    const slug = segments[1].toLowerCase();
    if (knownSet.has(slug) || VALID_TENANT_SLUG_RE.test(slug)) {
      const rest = segments.slice(2).join('/');
      const normRest = rest === 'portal' ? 'client/portal' : rest;
      const targetAgency = tenants?.find((t) => t.slug.toLowerCase() === slug);
      const urls = buildWorkspaceUrls({
        slug,
        customDomain: targetAgency?.customDomain,
        subdomain: targetAgency?.subdomain,
      });
      return {
        view: 'home',
        redirectToUrl: normRest ? `${urls.homeUrl}${normRest}` : urls.homeUrl,
      };
    }
    return null;
  }

  // Protected workspace: /workspace/<slug>
  if ((lowerFirst === 'workspace' || lowerFirst === 'tenant-workspace') && segments[1]) {
    const slug = segments[1].toLowerCase();
    if (knownSet.has(slug) || VALID_TENANT_SLUG_RE.test(slug)) {
      return { view: 'e2ePlatform', tenantSlug: slug };
    }
    return { view: 'e2ePlatform' };
  }

  // Direct protected control-panel / auth paths (e.g. /admin, /studio, /portal)
  const matchedView = ROUTE_VIEW_MAP[lowerFirst];
  if (matchedView) {
    const secondSlug = segments[1] ? segments[1].toLowerCase() : undefined;
    if (secondSlug && (knownSet.has(secondSlug) || VALID_TENANT_SLUG_RE.test(secondSlug))) {
      return { view: matchedView, tenantSlug: secondSlug };
    }
    return { view: matchedView, tenantSlug: hostTenantSlug || undefined };
  }

  // Enforce <slug>.marketing-ye.online hierarchy: NEVER serve /<slug> as an agency page on marketing-ye.online;
  // redirect known agency slugs cleanly to https://<slug>.marketing-ye.online (or custom domain)
  if (!RESERVED_ROOT_PATHS.has(lowerFirst) && knownSet.has(lowerFirst)) {
    const slug = lowerFirst;
    const rest = segments.slice(1).join('/');
    const normRest = rest === 'portal' ? 'client/portal' : rest;
    const targetAgency = tenants?.find((t) => t.slug.toLowerCase() === slug);
    const urls = buildWorkspaceUrls({
      slug,
      customDomain: targetAgency?.customDomain,
      subdomain: targetAgency?.subdomain,
    });
    return {
      view: 'home',
      redirectToUrl: normRest ? `${urls.homeUrl}${normRest}` : urls.homeUrl,
    };
  }

  if (hostTenantSlug) {
    return { view: 'tenantHome', tenantSlug: hostTenantSlug };
  }

  return null;
}

export interface WorkspaceAuthHeaderParams {
  tenantSlug: string;
  platformUser: PlatformUser | null;
  platformSessionToken: string | null;
  clientUser: PortalRegisteredUser | null;
  clientToken: string | null;
  isSuperAdmin: boolean;
  lockedTenantSlug: string | null;
}

export function buildWorkspaceAuthHeaders(
  params: WorkspaceAuthHeaderParams
): Record<string, string> {
  const {
    tenantSlug,
    platformUser,
    platformSessionToken,
    clientUser,
    clientToken,
    isSuperAdmin,
    lockedTenantSlug,
  } = params;

  if (isSuperAdmin && platformUser?.email && platformSessionToken) {
    // Cookie session (HttpOnly) authenticates; enforce lockedTenantSlug when provided.
    const effectiveSlug = (lockedTenantSlug || tenantSlug || '_platform').trim().toLowerCase();
    return {
      'X-Admin-Email': platformUser.email.trim().toLowerCase(),
      'X-Eemp-Scope': 'super_admin',
      'X-Tenant-Slug': effectiveSlug,
    };
  }

  if (clientUser && clientToken) {
    const boundSlug = (clientUser.tenantSlug || 'eemp').trim().toLowerCase();
    return {
      Authorization: `Bearer ${clientToken}`,
      'X-Client-Email': clientUser.email.trim().toLowerCase(),
      'X-Tenant-Auth-Slug': boundSlug,
      'X-Tenant-Slug': boundSlug,
    };
  }

  return {};
}

/**
 * Safely extract a human-readable error message from any FastAPI / Express error JSON
 * (handling both string `detail` and structured object `detail` like HTTP 402 credit gates),
 * never returning `"[object Object]"`.
 */
export function extractApiErrorMessage(
  data: unknown,
  fallback: string,
  isAr = false
): string {
  if (!data || typeof data !== 'object') return fallback;
  const obj = data as Record<string, unknown>;
  const detail = obj.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim();
  }
  if (detail && typeof detail === 'object') {
    const d = detail as Record<string, unknown>;
    const localized = isAr
      ? d.messageAr || d.messageEn || d.error || d.message
      : d.messageEn || d.messageAr || d.error || d.message;
    if (typeof localized === 'string' && localized.trim()) {
      return localized.trim();
    }
  }
  if (typeof obj.error === 'string' && obj.error.trim()) {
    return obj.error.trim();
  }
  if (typeof obj.message === 'string' && obj.message.trim()) {
    return obj.message.trim();
  }
  return fallback;
}

/**
 * Formats an actionable, localized HTTP 402 billing gate message containing the
 * blocked action/tool name, required credit cost (when present), reason code
 * (AI_CREDITS_REQUIRED | FREE_CLIENT_QUOTA_EXCEEDED | POSTPAID_CREDIT_LIMIT_EXCEEDED | BILLING_SUSPENDED),
 * and server-provided explanation.
 */
export function formatBilling402Context(
  data: unknown,
  actionLabel: string,
  isAr = false
): string {
  const baseMsg = extractApiErrorMessage(
    data,
    isAr
      ? 'يلزم رصيد ذكاء اصطناعي أو تسوية الفوترة لإتمام هذا الإجراء.'
      : 'AI credits or billing settlement are required for this action.',
    isAr
  );
  const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const detail = obj.detail && typeof obj.detail === 'object' ? (obj.detail as Record<string, unknown>) : obj;
  const code = typeof detail.code === 'string' ? detail.code : '';
  const toolLabel = isAr
    ? (typeof detail.toolLabelAr === 'string' && detail.toolLabelAr) || actionLabel
    : (typeof detail.toolLabelEn === 'string' && detail.toolLabelEn) || actionLabel;
  const reqCredits = typeof detail.requiredCredits === 'number' && detail.requiredCredits > 0 ? detail.requiredCredits : null;

  const parts: string[] = [];
  if (toolLabel) parts.push(toolLabel);
  if (reqCredits !== null) {
    parts.push(isAr ? `${reqCredits} رصيد` : `${reqCredits} credits`);
  }
  if (code) parts.push(code);
  const prefix = parts.length > 0 ? `[${parts.join(' · ')}] ` : '';
  return `${prefix}${baseMsg}`;
}

/**
 * Returns true only on EEMP root platform hosts (marketing-ye.online,
 * www.marketing-ye.online, eemp.marketing-ye.online, and localhost/127.0.0.1).
 * Any tenant subdomain (e.g. auslob.marketing-ye.online) or custom domain returns false.
 */
export function isEempRootPlatformHost(hostname?: string): boolean {
  const h = normalizeHost(
    hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '')
  );
  if (!h) return true;
  return ROOT_PLATFORM_HOSTS.has(h) || h === 'eemp.marketing-ye.online';
}

export interface TenantScopePolicy {
  /** True only on EEMP root hosts for authenticated super_admin sessions with no isolatedAgencySlug */
  canSwitchTenants: boolean;
  /** Non-null when the UI must be strictly locked to a single tenant slug */
  lockedSlug: string | null;
}

/**
 * Enforces strict tenant-host isolation for scope/tenant selectors:
 * - On tenant subdomains / custom domains / isolatedAgencySlug / non-super_admin sessions:
 *   locks scope strictly to the active tenant slug and forbids `_platform` or cross-tenant switching.
 * - On EEMP root hosts (marketing-ye.online, eemp.marketing-ye.online) for authenticated super_admin:
 *   allows `_platform` and multi-tenant switching.
 */
export function resolveTenantScopePolicy(opts: {
  isolatedAgencySlug?: string | null;
  isSuperAdmin?: boolean;
  activeTenantSlug?: string | null;
  hostname?: string;
}): TenantScopePolicy {
  const isRootHost = isEempRootPlatformHost(opts.hostname);
  const isolated = (opts.isolatedAgencySlug || '').trim().toLowerCase();
  const active = (opts.activeTenantSlug || '').trim().toLowerCase();

  if (!isRootHost || Boolean(isolated) || !opts.isSuperAdmin) {
    const locked =
      isolated ||
      (active && active !== '_platform' && active !== 'all' ? active : '') ||
      'eemp';
    return { canSwitchTenants: false, lockedSlug: locked };
  }

  return { canSwitchTenants: true, lockedSlug: null };
}
