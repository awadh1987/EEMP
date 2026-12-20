import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Building2, ExternalLink, Globe, Loader2, Pencil, Play, Plus, Save, Trash2, UserRound, X } from 'lucide-react';
import { CAMPAIGN_GOALS } from '../data/productions';
import { extractApiErrorMessage, formatBilling402Context } from '../utils/authHeaders';
import { useActionFeedback } from './BrandedActionFeedback';
import type { CampaignGoal, LiveSiteAudit, ProductionProfile } from '../types/marketing';

/** Free-form brief the operator edits (auto-filled from the live-site inspection). */
export interface ClientBrief {
  tone: string;
  notes: string;
  goal: CampaignGoal;
  budgetUsd: number;
  markets: string[];
  themeColor?: string;
  siteName?: string;
  audit?: LiveSiteAudit | null;
}

export interface WorkspaceClient {
  customerId: string;
  companyName: string;
  contactName: string;
  email: string;
  websiteUrl: string;
  industry: string;
  countryCity: string;
  whatsapp: string;
  deliverables: number;
  archivedAt?: string | null;
  brief?: ClientBrief;
  /** true = run immediately without saving to direct_customers (nothing persisted server-side). */
  adHoc?: boolean;
}

export type WorkProduction = ProductionProfile & {
  clientId?: string;
  auditKey?: string;
  tone?: string;
  notes?: string;
  themeColor?: string;
};
export const AGENCY_CONTEXT = '__agency__';
export const ADHOC_ID = '__adhoc__';

type Hdrs = Record<string, string>;
const hdr = (h: Hdrs, slug: string): Hdrs => ({ 'Content-Type': 'application/json', ...h, 'X-Tenant-Slug': slug });

const briefKey = (tenant: string, id: string) => `eemp_client_brief_${tenant}_${id}`;
export function loadBrief(tenant: string, id: string): ClientBrief | undefined {
  try {
    const raw = localStorage.getItem(briefKey(tenant, id));
    return raw ? (JSON.parse(raw) as ClientBrief) : undefined;
  } catch {
    return undefined;
  }
}
export function storeBrief(tenant: string, id: string, brief: ClientBrief): void {
  try {
    localStorage.setItem(briefKey(tenant, id), JSON.stringify(brief));
  } catch {
    /* quota */
  }
}

/** Tenant clients (eemp.direct_customers) for the active workspace; free-form briefs are merged in. */
export function useWorkspaceClients(tenantSlug: string, headers: Hdrs, enabled: boolean) {
  const [clients, setClients] = useState<WorkspaceClient[]>([]);
  const [loaded, setLoaded] = useState(false);
  const hRef = useRef(headers);
  hRef.current = headers;
  const reload = useCallback(async () => {
    if (!enabled || !tenantSlug) return;
    try {
      const res = await fetch(`/api/workspace/clients?tenantSlug=${encodeURIComponent(tenantSlug)}`, {
        headers: hdr(hRef.current, tenantSlug),
      });
      if (res.ok) {
        const d = await res.json();
        const list: WorkspaceClient[] = Array.isArray(d.clients) ? d.clients : [];
        setClients(list.map((c) => ({ ...c, brief: loadBrief(tenantSlug, c.customerId) })));
      } else {
        setClients([]);
      }
    } catch {
      /* offline */
    } finally {
      setLoaded(true);
    }
  }, [enabled, tenantSlug]);
  useEffect(() => {
    setLoaded(false);
    setClients([]);
    void reload();
  }, [reload]);
  return { clients, loaded, reload };
}

/** The production profile every generator receives: the active client's brief (or the agency itself). */
export function buildWorkProduction(agency: ProductionProfile, client: WorkspaceClient | null): WorkProduction {
  if (!client) return agency;
  const b = client.brief;
  const markets =
    (b?.markets && b.markets.length > 0 ? b.markets : null) ||
    (client.countryCity ? client.countryCity.split(/[,/·|]/).map((s) => s.trim()).filter(Boolean).slice(0, 10) : null) ||
    agency.targetMarkets;
  const direction = [b?.tone ? `Tone/brand direction: ${b.tone}` : '', b?.notes || ''].filter(Boolean).join(' · ');
  return {
    ...agency,
    nameEn: client.companyName,
    nameAr: client.companyName,
    url: client.websiteUrl,
    sectorEn: client.industry || 'Client business',
    sectorAr: client.industry || 'نشاط العميل',
    summaryEn: `Client of ${agency.nameEn}: ${client.companyName}${client.industry ? ` — ${client.industry}` : ''}.${direction ? ` ${direction}` : ''}`.slice(0, 900),
    summaryAr: `عميل لدى ${agency.nameAr}: ${client.companyName}${client.industry ? ` — ${client.industry}` : ''}.${direction ? ` ${direction}` : ''}`.slice(0, 900),
    targetMarkets: markets,
    defaultBudgetUsd: b?.budgetUsd && b.budgetUsd > 0 ? b.budgetUsd : agency.defaultBudgetUsd,
    clientId: client.adHoc ? undefined : client.customerId,
    auditKey: `${agency.slug}::${client.customerId}`,
    tone: b?.tone,
    notes: b?.notes,
    themeColor: b?.themeColor,
    isCustom: false,
    recordId: undefined,
  };
}

/** Drops very large strings (e.g. inline images) so payloads fit the server limit. */
export function trimPayload<T>(value: T, max = 60000): T {
  return JSON.parse(
    JSON.stringify(value, (_k, v) => (typeof v === 'string' && v.length > max ? '[omitted: large binary]' : v))
  ) as T;
}

export async function saveClientDeliverable(args: {
  headers: Hdrs;
  tenantSlug: string;
  clientId: string;
  kind: 'audit' | 'plan' | 'brand_kit' | 'media' | 'campaign' | 'other';
  title: string;
  payload: unknown;
  status?: 'draft' | 'approved';
  /** autosave slot: the latest draft for (client, kind, slot) is refreshed instead of appended */
  slot?: string;
}): Promise<boolean> {
  try {
    const res = await fetch(`/api/workspace/clients/${encodeURIComponent(args.clientId)}/deliverables`, {
      method: 'POST',
      headers: hdr(args.headers, args.tenantSlug),
      body: JSON.stringify({
        tenantSlug: args.tenantSlug,
        kind: args.kind,
        title: args.title,
        payload: trimPayload(args.payload),
        status: args.status || 'draft',
        slot: args.slot || '',
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

const emptyForm = {
  websiteUrl: '',
  companyName: '',
  industry: '',
  markets: '',
  budget: 0,
  goal: 'lead_gen' as CampaignGoal,
  tone: '',
  notes: '',
  themeColor: '',
  contactName: '',
  email: '',
};

export const ClientSwitcherBar: React.FC<{
  lang: 'ar' | 'en';
  tenantSlug: string;
  headers: Hdrs;
  clients: WorkspaceClient[];
  loaded: boolean;
  activeClientId: string;
  adHocClient: WorkspaceClient | null;
  defaultMarkets: string[];
  defaultBudget: number;
  onSelect: (id: string) => void;
  onClientsChanged: () => Promise<void> | void;
  onRunAdHoc: (client: WorkspaceClient) => void;
  onSavedClient: (client: WorkspaceClient) => void;
  onBillingRequired?: (message: string) => void;
  onNotify: (type: 'success' | 'error', msg: string) => void;
}> = ({
  lang,
  tenantSlug,
  headers,
  clients,
  loaded,
  activeClientId,
  adHocClient,
  defaultMarkets,
  defaultBudget,
  onSelect,
  onClientsChanged,
  onRunAdHoc,
  onSavedClient,
  onBillingRequired,
  onNotify,
}) => {
  const isAr = lang === 'ar';
  const actionFeedback = useActionFeedback();
  const [panel, setPanel] = useState(false);
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [mutatingAction, setMutatingAction] = useState<'archive' | 'delete' | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ ...emptyForm });
  const [audit, setAudit] = useState<LiveSiteAudit | null>(null);
  const touched = useRef<Set<string>>(new Set());
  const active = useMemo(
    () => (activeClientId === ADHOC_ID ? adHocClient : clients.find((c) => c.customerId === activeClientId) || null),
    [clients, activeClientId, adHocClient]
  );
  const canManageActive = Boolean(
    active && !active.adHoc && activeClientId && activeClientId !== AGENCY_CONTEXT && activeClientId !== ADHOC_ID
  );

  const setField = (k: keyof typeof emptyForm, v: string | number) => {
    touched.current.add(k);
    setForm((f) => ({ ...f, [k]: v }));
  };

  const openPanel = () => {
    setEditingClientId(null);
    touched.current = new Set();
    setAudit(null);
    setForm({ ...emptyForm, markets: defaultMarkets.join(', '), budget: defaultBudget });
    setPanel(true);
  };

  const openEditPanel = (client: WorkspaceClient) => {
    setEditingClientId(client.customerId);
    touched.current = new Set();
    setAudit(client.brief?.audit || null);
    setForm({
      websiteUrl: client.websiteUrl || '',
      companyName: client.companyName || '',
      industry: client.industry || '',
      markets: (client.brief?.markets && client.brief.markets.length > 0 ? client.brief.markets.join(', ') : client.countryCity) || defaultMarkets.join(', '),
      budget: client.brief?.budgetUsd ?? defaultBudget,
      goal: client.brief?.goal || 'lead_gen',
      tone: client.brief?.tone || '',
      notes: client.brief?.notes || '',
      themeColor: client.brief?.themeColor || '',
      contactName: client.contactName || '',
      email: client.email || '',
    });
    setPanel(true);
  };

  const closePanel = () => {
    setPanel(false);
    setEditingClientId(null);
  };

  const inspect = async () => {
    const url = form.websiteUrl.trim();
    if (!url) {
      actionFeedback.showError('Enter a website URL first.', 'أدخل رابط الموقع أولاً.');
      onNotify('error', isAr ? 'أدخل رابط الموقع أولاً.' : 'Enter a website URL first.');
      return;
    }
    setInspecting(true);
    const loadId = actionFeedback.showLoading(
      'Inspecting client website…',
      'جاري فحص موقع العميل…',
      { mode: 'overlay', detailEn: url, detailAr: url }
    );
    try {
      const full = /^https?:\/\//i.test(url) ? url : `https://${url}`;
      const res = await fetch('/api/inspect-site', {
        method: 'POST',
        headers: hdr(headers, tenantSlug),
        body: JSON.stringify({ tenantSlug, url: full }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        actionFeedback.dismiss(loadId);
        if (res.status === 402) {
          const msg402 = formatBilling402Context(d, isAr ? 'فحص الموقع المباشر' : 'Inspect Live Site', isAr);
          onBillingRequired?.(msg402);
          throw new Error(msg402);
        }
        const msg = extractApiErrorMessage(d, isAr ? 'تعذر فحص الموقع.' : 'Site inspection failed.', isAr);
        actionFeedback.showError(msg, msg);
        throw new Error(msg);
      }
      const a: LiveSiteAudit = d.audit;
      actionFeedback.dismiss(loadId);
      actionFeedback.showSuccess('Website inspected & fields pre-filled', 'تم فحص الموقع وتعبئة الحقول تلقائياً');
      setAudit(a);
      const host = (() => {
        try {
          return new URL(a.url).hostname.replace(/^www\./, '');
        } catch {
          return '';
        }
      })();
      const titleName = (a.pageTitle || '').split(/\s[|\-–—·:]\s/)[0].trim();
      const derived: Partial<typeof emptyForm> = {
        websiteUrl: a.url || full,
        companyName: a.siteName || titleName || host,
        industry: (a.metaDescription || a.headings?.[0] || '').slice(0, 90),
        tone:
          a.detectedLanguage === 'ar'
            ? 'احترافي، عربي أولاً، موثوق'
            : a.detectedLanguage === 'bilingual'
              ? 'Professional, bilingual (AR/EN), trustworthy'
              : 'Professional, modern, trustworthy',
        notes: [a.metaDescription, (a.headings || []).slice(0, 4).join(' · ')].filter(Boolean).join('\n').slice(0, 600),
        themeColor: a.themeColor || '',
      };
      setForm((f) => {
        const next = { ...f };
        (Object.keys(derived) as Array<keyof typeof emptyForm>).forEach((k) => {
          if (!touched.current.has(k) || k === 'websiteUrl') (next as Record<string, unknown>)[k] = derived[k] as never;
        });
        return next;
      });
      if (a.reachable) {
        onNotify(
          'success',
          isAr
            ? `تم فحص الموقع (HTTP ${a.httpStatus ?? '—'}) وتعبئة الملخص تلقائياً — عدّل ما تشاء.`
            : `Site inspected (HTTP ${a.httpStatus ?? '—'}); brief auto-filled — edit anything.`
        );
      } else {
        const reason = a.note || (a.httpStatus ? `HTTP ${a.httpStatus}` : isAr ? 'لم يستجب الخادم' : 'Remote host unreachable');
        onNotify(
          'error',
          isAr ? `تعذر الوصول للموقع: ${reason}` : `Site unreachable: ${reason}`
        );
      }
    } catch (err) {
      actionFeedback.dismiss(loadId);
      onNotify('error', err instanceof Error ? err.message : 'Inspection failed');
    } finally {
      actionFeedback.dismiss(loadId);
      setInspecting(false);
    }
  };

  const toBrief = (): ClientBrief => ({
    tone: form.tone.trim(),
    notes: form.notes.trim(),
    goal: form.goal,
    budgetUsd: Math.max(0, Number(form.budget) || 0),
    markets: form.markets.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10),
    themeColor: form.themeColor || undefined,
    siteName: audit?.siteName,
    audit,
  });

  const toClient = (id: string, adHoc: boolean): WorkspaceClient => ({
    customerId: id,
    companyName: form.companyName.trim() || (adHoc ? 'Ad-hoc client' : ''),
    contactName: form.contactName.trim() || form.companyName.trim(),
    email: form.email.trim(),
    websiteUrl: form.websiteUrl.trim(),
    industry: form.industry.trim(),
    countryCity: form.markets.trim(),
    whatsapp: '',
    deliverables: 0,
    brief: toBrief(),
    adHoc,
  });

  const runAdHoc = () => {
    if (!form.companyName.trim() && !form.websiteUrl.trim()) {
      onNotify('error', isAr ? 'أدخل اسم العميل أو رابط الموقع.' : 'Enter a client name or website URL.');
      return;
    }
    onRunAdHoc(toClient(ADHOC_ID, true));
    setPanel(false);
    onNotify('success', isAr ? 'تم التشغيل الفوري — لن يُحفظ العميل.' : 'Running ad-hoc — the client is not saved.');
  };

  const saveClient = async () => {
    if (!form.companyName.trim()) {
      onNotify('error', isAr ? 'اسم العميل مطلوب للحفظ.' : 'Client name is required to save.');
      return;
    }
    setSaving(true);
    try {
      const isEdit = Boolean(editingClientId);
      const url = isEdit
        ? `/api/workspace/clients/${encodeURIComponent(editingClientId as string)}`
        : '/api/workspace/clients';
      const res = await fetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: hdr(headers, tenantSlug),
        body: JSON.stringify({
          tenantSlug,
          companyName: form.companyName,
          websiteUrl: form.websiteUrl,
          contactName: form.contactName,
          email: form.email,
          industry: form.industry,
          countryCity: form.markets,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 402) {
          const msg402 = formatBilling402Context(d, isAr ? 'إضافة عميل جديد' : 'Add Workspace Client', isAr);
          onBillingRequired?.(msg402);
          throw new Error(msg402);
        }
        const msg = extractApiErrorMessage(d, isEdit ? 'Failed to update client' : 'Failed to save client', isAr);
        throw new Error(msg);
      }
      const saved: WorkspaceClient = { ...d.client, brief: toBrief() };
      storeBrief(tenantSlug, saved.customerId, saved.brief as ClientBrief);
      // keep the free-form brief + inspection in history too (isolated per client_id)
      void saveClientDeliverable({
        headers,
        tenantSlug,
        clientId: saved.customerId,
        kind: 'other',
        title: 'Client brief',
        payload: saved.brief,
        slot: 'client_brief',
      });
      if (audit) {
        void saveClientDeliverable({
          headers,
          tenantSlug,
          clientId: saved.customerId,
          kind: 'audit',
          title: `Live site audit · ${saved.companyName}`,
          payload: { url: audit.url, audit },
        });
      }
      await onClientsChanged();
      onSavedClient(saved);
      closePanel();
      onNotify(
        'success',
        isEdit
          ? isAr
            ? 'تم تحديث بيانات العميل.'
            : 'Client updated.'
          : isAr
            ? 'تم حفظ العميل وتفعيله.'
            : 'Client saved and activated.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save client');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveClient = async (client: WorkspaceClient) => {
    setMutatingAction('archive');
    try {
      const res = await fetch(
        `/api/workspace/clients/${encodeURIComponent(client.customerId)}?tenantSlug=${encodeURIComponent(tenantSlug)}`,
        {
          method: 'DELETE',
          headers: hdr(headers, tenantSlug),
        }
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.detail || d.error || 'Failed to archive client');
      const remaining = clients.filter((c) => c.customerId !== client.customerId);
      await onClientsChanged();
      onSelect(remaining[0]?.customerId || '');
      if (editingClientId === client.customerId) closePanel();
      onNotify(
        'success',
        isAr
          ? `تمت أرشفة العميل "${client.companyName}" مع الاحتفاظ بسجل المخرجات.`
          : `Archived client "${client.companyName}" (deliverables & history preserved).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to archive client');
    } finally {
      setMutatingAction(null);
    }
  };

  const handleDeleteClient = async (client: WorkspaceClient) => {
    const confirmed = window.confirm(
      isAr
        ? `حذف ملف العميل "${client.companyName}" نهائياً من القائمة؟ (ستبقى المخرجات والسجلات محفوظة في قاعدة البيانات.)`
        : `Permanently delete client "${client.companyName}" from the active roster? (Deliverables and history remain preserved.)`
    );
    if (!confirmed) return;
    setMutatingAction('delete');
    try {
      const res = await fetch(
        `/api/workspace/clients/${encodeURIComponent(client.customerId)}?tenantSlug=${encodeURIComponent(tenantSlug)}&hard=true`,
        {
          method: 'DELETE',
          headers: hdr(headers, tenantSlug),
        }
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.detail || d.error || 'Failed to delete client');
      const remaining = clients.filter((c) => c.customerId !== client.customerId);
      await onClientsChanged();
      onSelect(remaining[0]?.customerId || '');
      if (editingClientId === client.customerId) closePanel();
      onNotify(
        'success',
        isAr
          ? `تم حذف العميل "${client.companyName}".`
          : `Deleted client "${client.companyName}".`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete client');
    } finally {
      setMutatingAction(null);
    }
  };

  const field = 'px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 w-full';
  const lbl = 'block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5';
  return (
    <section dir={isAr ? 'rtl' : 'ltr'} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-3 no-print">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
          <UserRound className="w-4 h-4 text-teal-700" />
          {isAr ? 'العميل النشط' : 'Active client'}
        </span>
        <select
          value={activeClientId}
          onChange={(e) => onSelect(e.target.value)}
          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 min-w-[220px]"
          aria-label={isAr ? 'اختيار العميل' : 'Select client'}
        >
          {clients.length === 0 && !adHocClient && <option value="">{isAr ? '— اختر أو أضف عميلاً —' : '— pick or add a client —'}</option>}
          {adHocClient && (
            <option value={ADHOC_ID}>
              {(isAr ? 'تشغيل فوري: ' : 'Ad-hoc: ') + (adHocClient.companyName || adHocClient.websiteUrl)}
            </option>
          )}
          {clients.map((c) => (
            <option key={c.customerId} value={c.customerId}>
              {c.companyName}
              {c.websiteUrl ? ` · ${c.websiteUrl.replace(/^https?:\/\//, '')}` : ''}
            </option>
          ))}
          <option value={AGENCY_CONTEXT}>{isAr ? 'تشغيل للوكالة نفسها (اختياري)' : 'Run for agency itself (optional)'}</option>
        </select>
        <button
          type="button"
          onClick={() => (panel ? closePanel() : openPanel())}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
        >
          {panel ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          {panel ? (isAr ? 'إغلاق' : 'Close') : isAr ? 'عميل جديد / فحص موقع مباشر' : 'New Client / Inspect Site'}
        </button>
        {canManageActive && active && (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => openEditPanel(active)}
              disabled={mutatingAction !== null}
              title={isAr ? 'تعديل بيانات العميل النشط' : 'Edit active client'}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg disabled:opacity-50"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{isAr ? 'تعديل' : 'Edit'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleArchiveClient(active)}
              disabled={mutatingAction !== null}
              title={isAr ? 'أرشفة العميل (مع حفظ المخرجات)' : 'Archive client (preserves deliverables)'}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 border border-amber-200/70 dark:border-amber-900 rounded-lg disabled:opacity-50"
            >
              {mutatingAction === 'archive' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
              <span>{isAr ? 'أرشفة' : 'Archive'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDeleteClient(active)}
              disabled={mutatingAction !== null}
              title={isAr ? 'حذف العميل من القائمة' : 'Delete client from roster'}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 border border-rose-200/70 dark:border-rose-900 rounded-lg disabled:opacity-50"
            >
              {mutatingAction === 'delete' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              <span>{isAr ? 'حذف' : 'Delete'}</span>
            </button>
          </div>
        )}
        {active?.websiteUrl && /^https?:\/\//i.test(active.websiteUrl) && (
          <a href={active.websiteUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-teal-700 dark:text-teal-300 font-mono-tabular hover:underline">
            {active.websiteUrl.replace(/^https?:\/\//, '')}
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
        {active?.adHoc && (
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200">
            {isAr ? 'غير محفوظ (تشغيل فوري)' : 'Not saved (ad-hoc)'}
          </span>
        )}
        {activeClientId === AGENCY_CONTEXT && (
          <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
            <Building2 className="w-3 h-3" />
            {isAr ? 'الأدوات تعمل لبيانات الوكالة' : 'Tools run for the agency profile'}
          </span>
        )}
        {loaded && clients.length === 0 && !adHocClient && activeClientId !== AGENCY_CONTEXT && !panel && (
          <span className="text-[11px] text-slate-500">
            {isAr ? 'ابدأ برابط موقع العميل لفحصه وتعبئة الملخص تلقائياً.' : "Start with the client's website URL to inspect it and auto-fill the brief."}
          </span>
        )}
      </div>

      {panel && (
        <div className="rounded-lg border border-teal-200 dark:border-teal-900 bg-teal-50/40 dark:bg-teal-950/20 p-3 space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[240px]">
              <label className={lbl}>{isAr ? 'رابط موقع العميل' : 'Client website URL'}</label>
              <input dir="ltr" className={field} placeholder="https://client-site.com" value={form.websiteUrl} onChange={(e) => setField('websiteUrl', e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), void inspect())} />
            </div>
            <button type="button" onClick={() => void inspect()} disabled={inspecting} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg disabled:opacity-60">
              {inspecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
              {inspecting ? (isAr ? 'جارٍ الفحص...' : 'Inspecting...') : 'Inspect Live Site'}
            </button>
          </div>
          {audit && (
            <p dir="auto" className={`text-[11px] ${audit.reachable ? 'text-slate-600 dark:text-slate-300' : 'text-red-600 dark:text-red-400'}`}>
              HTTP {audit.httpStatus ?? '—'} · {audit.detectedLanguage} · {audit.pageTitle || audit.url}
              {audit.note ? ` · ${audit.note}` : ''}
              {audit.themeColor && (
                <span className="inline-flex items-center gap-1 ms-2">
                  <span className="w-3 h-3 rounded border border-slate-300" style={{ backgroundColor: audit.themeColor }} />
                  {audit.themeColor}
                </span>
              )}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div><label className={lbl}>{isAr ? 'اسم العميل / العلامة' : 'Client / brand name'}</label><input dir="auto" className={field} value={form.companyName} onChange={(e) => setField('companyName', e.target.value)} /></div>
            <div><label className={lbl}>{isAr ? 'المجال / القطاع' : 'Industry / niche'}</label><input dir="auto" className={field} value={form.industry} onChange={(e) => setField('industry', e.target.value)} /></div>
            <div><label className={lbl}>{isAr ? 'الأسواق المستهدفة (مفصولة بفاصلة)' : 'Target markets (comma-separated)'}</label><input dir="auto" className={field} value={form.markets} onChange={(e) => setField('markets', e.target.value)} /></div>
            <div><label className={lbl}>{isAr ? 'الميزانية الشهرية (USD)' : 'Monthly budget (USD)'}</label><input type="number" min={0} dir="ltr" className={field} value={form.budget} onChange={(e) => setField('budget', Number(e.target.value))} /></div>
            <div>
              <label className={lbl}>{isAr ? 'الهدف' : 'Goal'}</label>
              <select className={field} value={form.goal} onChange={(e) => setField('goal', e.target.value)}>
                {CAMPAIGN_GOALS.map((g) => (<option key={g.value} value={g.value}>{isAr ? g.labelAr : g.labelEn}</option>))}
              </select>
            </div>
            <div><label className={lbl}>{isAr ? 'النبرة / اتجاه الهوية' : 'Tone / brand direction'}</label><input dir="auto" className={field} value={form.tone} onChange={(e) => setField('tone', e.target.value)} /></div>
            <div className="sm:col-span-2"><label className={lbl}>{isAr ? 'ملاحظات' : 'Notes'}</label><textarea dir="auto" rows={2} className={field} value={form.notes} onChange={(e) => setField('notes', e.target.value)} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={lbl}>{isAr ? 'جهة الاتصال' : 'Contact'}</label><input dir="auto" className={field} value={form.contactName} onChange={(e) => setField('contactName', e.target.value)} /></div>
              <div><label className={lbl}>{isAr ? 'لون العلامة' : 'Brand colour'}</label><input dir="ltr" className={field} placeholder="#0f766e" value={form.themeColor} onChange={(e) => setField('themeColor', e.target.value)} /></div>
              <div className="col-span-2"><label className={lbl}>{isAr ? 'البريد (اختياري)' : 'Email (optional)'}</label><input type="email" dir="ltr" className={field} value={form.email} onChange={(e) => setField('email', e.target.value)} /></div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {!editingClientId && (
              <button type="button" onClick={runAdHoc} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-slate-700 rounded-lg">
                <Play className="w-3.5 h-3.5" />
                {isAr ? 'تشغيل فوري (بدون حفظ)' : 'Run Immediately (Ad-hoc)'}
              </button>
            )}
            <button type="button" onClick={() => void saveClient()} disabled={saving} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {editingClientId
                ? isAr
                  ? 'حفظ التعديلات'
                  : 'Save Changes'
                : isAr
                  ? 'حفظ كعميل'
                  : 'Save as Client'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
