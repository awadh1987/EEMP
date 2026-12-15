import type { User } from 'firebase/auth';
import type { PortalRegisteredUser } from '../types/enterpriseStudio';
import type { WorkspaceViewId } from '../components/WorkspaceLauncherNav';

export const PUBLIC_WORKSPACE_VIEWS: ReadonlySet<WorkspaceViewId> = new Set([
  'home',
  'tenantHome',
  'clientAuth',
]);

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
}

export function parseWorkspaceUrlTarget(
  pathname: string,
  hash: string,
  knownTenantSlugs: string[]
): ParsedUrlTarget | null {
  const knownSet = new Set(knownTenantSlugs.map((s) => s.trim().toLowerCase()));
  const cleanPath = pathname.replace(/^\/+|\/+$/g, '');
  const segments = cleanPath ? cleanPath.split('/').map((s) => decodeURIComponent(s).trim()) : [];
  const lowerFirst = (segments[0] || '').toLowerCase();
  const cleanHash = hash.replace(/^#\/?/, '').trim().toLowerCase();

  // Root path or index.html
  if (!lowerFirst || lowerFirst === 'index.html') {
    if (!cleanHash || PUBLIC_LANDING_HASHES.has(cleanHash)) {
      return null;
    }
    const hashBase = cleanHash.split('/')[0];
    const hashTarget = ROUTE_VIEW_MAP[hashBase];
    if (hashTarget) {
      return { view: hashTarget };
    }
    return null;
  }

  // Public tenant home: /tenant/<slug>
  if (lowerFirst === 'tenant' && segments[1]) {
    const slug = segments[1].toLowerCase();
    if (knownSet.has(slug)) {
      return { view: 'tenantHome', tenantSlug: slug };
    }
    return null;
  }

  // Protected tenant workspace: /workspace/<slug> or /tenant-workspace/<slug>
  if ((lowerFirst === 'workspace' || lowerFirst === 'tenant-workspace') && segments[1]) {
    const slug = segments[1].toLowerCase();
    if (knownSet.has(slug)) {
      return { view: 'overview', tenantSlug: slug };
    }
    return { view: 'overview' };
  }

  // Direct protected control-panel / auth paths (e.g. /admin, /admin#contacts-map, /studio, etc.)
  const matchedView = ROUTE_VIEW_MAP[lowerFirst];
  if (matchedView) {
    const secondSlug = segments[1] ? segments[1].toLowerCase() : undefined;
    if (secondSlug && knownSet.has(secondSlug)) {
      return { view: matchedView, tenantSlug: secondSlug };
    }
    return { view: matchedView };
  }

  return null;
}

export interface WorkspaceAuthHeaderParams {
  tenantSlug: string;
  firebaseUser: User | null;
  firebaseIdToken: string | null;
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
    firebaseUser,
    firebaseIdToken,
    clientUser,
    clientToken,
    isSuperAdmin,
    lockedTenantSlug,
  } = params;

  if (isSuperAdmin && firebaseUser?.email && firebaseIdToken) {
    return {
      Authorization: `Bearer ${firebaseIdToken}`,
      'X-Admin-Email': firebaseUser.email.trim().toLowerCase(),
      'X-Eemp-Scope': 'super_admin',
      'X-Tenant-Slug': tenantSlug || '_platform',
    };
  }

  if (clientUser && clientToken) {
    const boundSlug = clientUser.tenantSlug.trim().toLowerCase();
    return {
      Authorization: `Bearer ${clientToken}`,
      'X-Client-Email': clientUser.email.trim().toLowerCase(),
      'X-Tenant-Auth-Slug': boundSlug,
      'X-Tenant-Slug': boundSlug,
    };
  }

  if (
    firebaseUser &&
    !firebaseUser.isAnonymous &&
    firebaseUser.email &&
    firebaseIdToken &&
    lockedTenantSlug
  ) {
    const boundSlug = lockedTenantSlug.trim().toLowerCase();
    return {
      Authorization: `Bearer ${firebaseIdToken}`,
      'X-Client-Email': firebaseUser.email.trim().toLowerCase(),
      'X-Tenant-Auth-Slug': boundSlug,
      'X-Tenant-Slug': boundSlug,
    };
  }

  return {};
}
