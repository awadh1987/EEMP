import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  Globe,
  History,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlink,
  Webhook,
  X,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';

interface WorkspaceWebhookRecord {
  id: string;
  workspaceSlug: string;
  name: string;
  description: string;
  url: string;
  events: string[];
  maskedSecret: string;
  plainSecret?: string;
  isEnabled: boolean;
  retryPolicy: string;
  lastStatusCode: number | null;
  lastLatencyMs: number | null;
  lastError: string;
  lastTriggeredAt: string | null;
  createdBy: string;
  createdAt: string | null;
  updatedAt: string | null;
}

interface WorkspaceWebhookDelivery {
  id: string;
  deliveryId: string;
  webhookId: string;
  workspaceSlug: string;
  eventType: string;
  responseStatus: number | null;
  latencyMs: number | null;
  errorMessage: string;
  attemptCount: number;
  status: string;
  createdAt: string | null;
}

interface WorkspaceDomainState {
  workspaceSlug: string;
  primaryPlatformDomain: string;
  subdomain: string;
  customDomain: string;
  dnsStatus: string;
  sslStatus: string;
  primaryProtected: boolean;
  verificationToken: string;
  dnsRecords: Array<{ type: string; host: string; value: string; ttl: string }>;
  nginxNote: string;
  resolvedIps?: string[];
  txtMatched?: boolean;
  note?: string;
}

interface GovernanceAuditLogItem {
  id: string;
  workspaceSlug: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details: Record<string, unknown>;
  ipAddress: string;
  createdAt: string | null;
}

interface WorkspaceWebhooksDomainsPanelProps {
  uiLang: UiLanguage;
  workspaceSlug: string;
  isSuperAdmin?: boolean;
  authHeaders?: Record<string, string>;
  initialSection?: 'webhooks' | 'domains' | 'audit';
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const WEBHOOK_EVENTS = [
  { id: 'client.registered', en: 'Client Registered', ar: 'تسجيل عميل جديد' },
  { id: 'invoice.paid', en: 'Invoice Paid', ar: 'سداد فاتورة' },
  { id: 'message.sent', en: 'Channel Message Sent', ar: 'إرسال رسالة قناة' },
  { id: 'document.imported', en: 'Document Imported', ar: 'استيراد مستند' },
  { id: 'document.exported', en: 'Document Exported', ar: 'تصدير مستند' },
  { id: 'domain.linked', en: 'Custom Domain Linked', ar: 'ربط نطاق مخصص' },
  { id: 'domain.verified', en: 'Custom Domain Verified', ar: 'توثيق نطاق مخصص' },
  { id: 'domain.unlinked', en: 'Custom Domain Unlinked', ar: 'فك ربط نطاق مخصص' },
  { id: 'user.created', en: 'Workspace User Created', ar: 'إضافة مستخدم' },
  { id: 'campaign.launched', en: 'Campaign Launched', ar: 'إطلاق حملة' },
];

export const WorkspaceWebhooksDomainsPanel: React.FC<WorkspaceWebhooksDomainsPanelProps> = ({
  uiLang,
  workspaceSlug,
  isSuperAdmin = false,
  authHeaders,
  initialSection = 'webhooks',
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const [section, setSection] = useState<'webhooks' | 'domains' | 'audit'>(initialSection);
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Webhooks state
  const [webhooks, setWebhooks] = useState<WorkspaceWebhookRecord[]>([]);
  const [deliveries, setDeliveries] = useState<WorkspaceWebhookDelivery[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [whName, setWhName] = useState('');
  const [whDescription, setWhDescription] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState<string[]>(['client.registered', 'invoice.paid']);
  const [whEnabled, setWhEnabled] = useState(true);
  const [savingWh, setSavingWh] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [retryingDeliveryId, setRetryingDeliveryId] = useState<string | null>(null);
  const [oneTimeSecret, setOneTimeSecret] = useState<{ webhookName: string; secret: string } | null>(null);
  const [rotateConfirmWh, setRotateConfirmWh] = useState<WorkspaceWebhookRecord | null>(null);

  // Domains state
  const [domainState, setDomainState] = useState<WorkspaceDomainState | null>(null);
  const [linkDomainInput, setLinkDomainInput] = useState('');
  const [linkingDomain, setLinkingDomain] = useState(false);
  const [verifyingDomain, setVerifyingDomain] = useState(false);
  const [unlinkingDomain, setUnlinkingDomain] = useState(false);
  const [unlinkConfirmOpen, setUnlinkConfirmOpen] = useState(false);

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<GovernanceAuditLogItem[]>([]);

  const slug = (workspaceSlug || 'eemp').trim().toLowerCase();

  const buildHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      ...(authHeaders || {}),
      'X-Workspace-Slug': slug,
      'X-Tenant-Slug': slug,
    }),
    [authHeaders, slug]
  );

  const copyText = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedId(key);
    setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1800);
  };

  const refreshAll = useCallback(async () => {
    if (isSuperAdmin && slug !== 'eemp') return;
    setLoading(true);
    try {
      const hdrs = buildHeaders();
      const [whRes, domRes, audRes] = await Promise.all([
        fetch(`/api/workspaces/${encodeURIComponent(slug)}/webhooks`, { headers: hdrs }),
        fetch(`/api/workspaces/${encodeURIComponent(slug)}/domains`, { headers: hdrs }),
        fetch(`/api/workspaces/${encodeURIComponent(slug)}/audit-logs?limit=40`, { headers: hdrs }),
      ]);
      if (whRes.ok) {
        const wd = await whRes.json();
        setWebhooks(Array.isArray(wd.webhooks) ? wd.webhooks : []);
        setDeliveries(Array.isArray(wd.deliveries) ? wd.deliveries : []);
      }
      if (domRes.ok) {
        const dd = await domRes.json();
        if (dd.domain) {
          setDomainState(dd.domain);
          if (dd.domain.customDomain) setLinkDomainInput(dd.domain.customDomain);
        }
      }
      if (audRes.ok) {
        const ad = await audRes.json();
        setAuditLogs(Array.isArray(ad.logs) ? ad.logs : []);
      }
    } catch {
      // ignore transient network errors on initial load
    } finally {
      setLoading(false);
    }
  }, [buildHeaders, isSuperAdmin, slug]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  // Strict Super Admin Isolation View — ZERO non-eemp workspace secrets exposed
  if (isSuperAdmin && slug !== 'eemp') {
    return (
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-6 space-y-3"
      >
        <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-200 font-bold text-sm">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <span>
            {isAr
              ? 'عزل صارم مفعّل — إعدادات الويب هوك والنطاق المخصص محجوبة عن مدير المنصة العام'
              : 'Strict Isolation Enforced — Workspace Webhooks & Custom Domain Controls Are Restricted'}
          </span>
        </div>
        <p
          dir="auto"
          style={{ unicodeBidi: 'plaintext' }}
          className="text-xs text-amber-800/90 dark:text-amber-200/80 leading-relaxed"
        >
          {isAr
            ? 'لحماية خصوصية الوكالات ومفاتيح التوقيع السرية (HMAC-SHA256)، لا يملك مدير المنصة العام أي صلاحية لعرض أو تعديل نقاط الويب هوك أو النطاقات الخاصة بأي مساحة عمل. تُدار هذه الإعدادات حصرياً من قِبل مشرف مساحة العمل داخل نطاقه المعزول.'
            : 'To guarantee strict workspace privacy and zero access to agency signing secrets (HMAC-SHA256), Platform Super Admin cannot view, test, rotate, or modify workspace webhooks or custom domain bindings. Each workspace admin manages these exclusively inside their isolated workspace.'}
        </p>
      </div>
    );
  }

  const toggleEvent = (eventId: string) => {
    setWhEvents((prev) =>
      prev.includes(eventId) ? prev.filter((e) => e !== eventId) : [...prev, eventId]
    );
  };

  const resetForm = () => {
    setEditingId(null);
    setWhName('');
    setWhDescription('');
    setWhUrl('');
    setWhEvents(['client.registered', 'invoice.paid']);
    setWhEnabled(true);
  };

  const startEditWebhook = (wh: WorkspaceWebhookRecord) => {
    setEditingId(wh.id);
    setWhName(wh.name);
    setWhDescription(wh.description || '');
    setWhUrl(wh.url);
    setWhEvents(wh.events.length > 0 ? wh.events : ['client.registered']);
    setWhEnabled(wh.isEnabled);
  };

  const handleSaveWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whUrl.trim()) return;
    setSavingWh(true);
    try {
      const endpoint = editingId
        ? `/api/workspaces/${encodeURIComponent(slug)}/webhooks/${encodeURIComponent(editingId)}`
        : `/api/workspaces/${encodeURIComponent(slug)}/webhooks`;
      const res = await fetch(endpoint, {
        method: editingId ? 'PATCH' : 'POST',
        headers: buildHeaders(),
        body: JSON.stringify({
          name: whName.trim(),
          description: whDescription.trim(),
          url: whUrl.trim(),
          events: whEvents,
          isEnabled: whEnabled,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('error', data.detail || data.error || (isAr ? 'تعذر حفظ نقطة الويب هوك.' : 'Failed to save webhook.'));
        return;
      }
      if (!editingId && data.webhook?.plainSecret) {
        setOneTimeSecret({ webhookName: data.webhook.name, secret: data.webhook.plainSecret });
      }
      onNotify(
        'success',
        editingId
          ? isAr
            ? 'تم تحديث نقطة الويب هوك بنجاح.'
            : 'Webhook endpoint updated.'
          : isAr
          ? 'تم إنشاء نقطة الويب هوك وتوليد مفتاح التوقيع HMAC-SHA256.'
          : 'Webhook created with auto-generated HMAC-SHA256 signing secret.'
      );
      resetForm();
      await refreshAll();
    } catch {
      onNotify('error', isAr ? 'تعذر الاتصال بالخادم.' : 'Network error.');
    } finally {
      setSavingWh(false);
    }
  };

  const handleToggleWebhookEnabled = async (wh: WorkspaceWebhookRecord) => {
    try {
      const res = await fetch(
        `/api/workspaces/${encodeURIComponent(slug)}/webhooks/${encodeURIComponent(wh.id)}`,
        {
          method: 'PATCH',
          headers: buildHeaders(),
          body: JSON.stringify({ isEnabled: !wh.isEnabled }),
        }
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        onNotify('error', d.detail || 'Update failed');
        return;
      }
      onNotify(
        'success',
        !wh.isEnabled
          ? isAr
            ? 'تم تفعيل نقطة الويب هوك.'
            : 'Webhook enabled.'
          : isAr
          ? 'تم تعطيل نقطة الويب هوك.'
          : 'Webhook disabled.'
      );
      await refreshAll();
    } catch {
      onNotify('error', isAr ? 'تعذر تحديث الحالة.' : 'Failed to toggle webhook.');
    }
  };

  const handleRotateSecret = async (wh: WorkspaceWebhookRecord) => {
    setRotateConfirmWh(null);
    try {
      const res = await fetch(
        `/api/workspaces/${encodeURIComponent(slug)}/webhooks/${encodeURIComponent(wh.id)}/rotate-secret`,
        { method: 'POST', headers: buildHeaders() }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('error', data.detail || 'Failed to rotate secret.');
        return;
      }
      if (data.webhook?.plainSecret) {
        setOneTimeSecret({ webhookName: wh.name, secret: data.webhook.plainSecret });
      }
      onNotify(
        'success',
        isAr
          ? 'تم تدوير مفتاح التوقيع HMAC-SHA256 بنجاح. انسخه الآن.'
          : 'Signing secret rotated. Copy the new secret now.'
      );
      await refreshAll();
    } catch {
      onNotify('error', isAr ? 'تعذر تدوير المفتاح.' : 'Failed to rotate secret.');
    }
  };

  const handleDeleteWebhook = async (wh: WorkspaceWebhookRecord) => {
    try {
      const res = await fetch(
        `/api/workspaces/${encodeURIComponent(slug)}/webhooks/${encodeURIComponent(wh.id)}`,
        { method: 'DELETE', headers: buildHeaders() }
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        onNotify('error', d.detail || 'Delete failed');
        return;
      }
      onNotify('success', isAr ? 'تم حذف نقطة الويب هوك.' : 'Webhook endpoint deleted.');
      if (editingId === wh.id) resetForm();
      await refreshAll();
    } catch {
      onNotify('error', isAr ? 'تعذر حذف نقطة الويب هوك.' : 'Failed to delete webhook.');
    }
  };

  const handleSendTestEvent = async (wh: WorkspaceWebhookRecord) => {
    setTestingId(wh.id);
    try {
      const res = await fetch(
        `/api/workspaces/${encodeURIComponent(slug)}/webhooks/${encodeURIComponent(wh.id)}/test`,
        {
          method: 'POST',
          headers: buildHeaders(),
          body: JSON.stringify({ event: 'webhook.test' }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('error', data.detail || 'Test dispatch rejected.');
        return;
      }
      if (data.delivered) {
        onNotify(
          'success',
          isAr
            ? `تم تسليم الحدث التجريبي بنجاح (HTTP ${data.delivery?.responseStatus} · ${data.delivery?.latencyMs}ms).`
            : `Test event delivered (HTTP ${data.delivery?.responseStatus} · ${data.delivery?.latencyMs}ms).`
        );
      } else {
        onNotify(
          'error',
          isAr
            ? `فشل تسليم الحدث التجريبي: ${data.delivery?.errorMessage || 'خطأ في الاستجابة'}`
            : `Test delivery failed: ${data.delivery?.errorMessage || 'Non-2xx response'}`
        );
      }
      await refreshAll();
    } catch {
      onNotify('error', isAr ? 'تعذر إرسال الحدث التجريبي.' : 'Failed to send test event.');
    } finally {
      setTestingId(null);
    }
  };

  const handleRetryDelivery = async (del: WorkspaceWebhookDelivery) => {
    setRetryingDeliveryId(del.id);
    try {
      const res = await fetch(
        `/api/workspaces/${encodeURIComponent(slug)}/webhooks/${encodeURIComponent(del.webhookId)}/deliveries/${encodeURIComponent(del.deliveryId)}/retry`,
        { method: 'POST', headers: buildHeaders() }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('error', data.detail || 'Retry failed');
        return;
      }
      onNotify(
        data.delivered ? 'success' : 'error',
        data.delivered
          ? isAr
            ? `نجحت إعادة المحاولة (HTTP ${data.delivery?.responseStatus}).`
            : `Retry succeeded (HTTP ${data.delivery?.responseStatus}).`
          : isAr
          ? `فشلت إعادة المحاولة: ${data.delivery?.errorMessage || 'خطأ'}`
          : `Retry failed: ${data.delivery?.errorMessage || 'Error'}`
      );
      await refreshAll();
    } catch {
      onNotify('error', isAr ? 'تعذر إعادة المحاولة.' : 'Retry request failed.');
    } finally {
      setRetryingDeliveryId(null);
    }
  };

  const handleLinkDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkDomainInput.trim()) return;
    setLinkingDomain(true);
    try {
      const res = await fetch(`/api/workspaces/${encodeURIComponent(slug)}/domains/link`, {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify({ domain: linkDomainInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('error', data.detail || data.error || 'Failed to link domain.');
        return;
      }
      setDomainState(data.domain);
      onNotify(
        'success',
        isAr
          ? 'تم ربط النطاق المخصص بنجاح. أضف سجلات DNS ثم اضغط "التحقق من DNS".'
          : 'Custom domain linked. Configure the DNS records below and click Verify DNS.'
      );
      await refreshAll();
    } catch {
      onNotify('error', isAr ? 'تعذر ربط النطاق.' : 'Network error linking domain.');
    } finally {
      setLinkingDomain(false);
    }
  };

  const handleVerifyDomain = async () => {
    setVerifyingDomain(true);
    try {
      const res = await fetch(`/api/workspaces/${encodeURIComponent(slug)}/domains/verify`, {
        method: 'POST',
        headers: buildHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('error', data.detail || 'Verification failed.');
        return;
      }
      setDomainState(data.domain);
      onNotify('success', data.domain?.note || (isAr ? 'تم فحص DNS بنجاح.' : 'DNS check completed.'));
      await refreshAll();
    } catch {
      onNotify('error', isAr ? 'تعذر فحص سجلات DNS.' : 'Failed to verify DNS.');
    } finally {
      setVerifyingDomain(false);
    }
  };

  const handleUnlinkDomain = async () => {
    setUnlinkConfirmOpen(false);
    setUnlinkingDomain(true);
    try {
      const res = await fetch(`/api/workspaces/${encodeURIComponent(slug)}/domains/unlink`, {
        method: 'DELETE',
        headers: buildHeaders(),
        body: JSON.stringify({ domain: domainState?.customDomain || '' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('error', data.detail || 'Failed to unlink domain.');
        return;
      }
      setDomainState(data.domain);
      setLinkDomainInput('');
      onNotify('success', isAr ? 'تم فك ربط النطاق المخصص بأمان.' : 'Custom domain safely unlinked.');
      await refreshAll();
    } catch {
      onNotify('error', isAr ? 'تعذر فك ربط النطاق.' : 'Failed to unlink domain.');
    } finally {
      setUnlinkingDomain(false);
    }
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-5">
      {/* Header & Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-800">
              <Lock className="w-3 h-3" />
              <span>{slug}</span>
            </span>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {isAr
                ? 'لوحة تحكم مساحة العمل — الويب هوك والنطاق المخصص'
                : 'Workspace Admin Controls — Webhooks & Custom Domain'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isAr
              ? 'إعدادات معزولة بالكامل لمساحة عملك مع توقيع HMAC-SHA256 وحماية SSRF وسجل تدقيق كامل.'
              : 'Strictly scoped to your active workspace with HMAC-SHA256 signing, SSRF protection, and audit logging.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'webhooks', icon: Webhook, en: `Webhooks (${webhooks.length})`, ar: `الويب هوك (${webhooks.length})` },
              { id: 'domains', icon: Globe, en: 'Custom Domain', ar: 'النطاق المخصص' },
              { id: 'audit', icon: History, en: `Audit Trail (${auditLogs.length})`, ar: `سجل التدقيق (${auditLogs.length})` },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{isAr ? tab.ar : tab.en}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={loading}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            title={isAr ? 'تحديث' : 'Refresh'}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* One-Time Revealed Signing Secret Banner */}
      {oneTimeSecret && (
        <div className="rounded-2xl border-2 border-emerald-400 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>
                {isAr
                  ? `مفتاح التوقيع السري (يُعرض مرة واحدة فقط) — ${oneTimeSecret.webhookName}`
                  : `HMAC-SHA256 Signing Secret (Shown Once) — ${oneTimeSecret.webhookName}`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOneTimeSecret(null)}
              className="p-1 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-xs font-mono text-emerald-900 dark:text-emerald-200 break-all">
              {oneTimeSecret.secret}
            </code>
            <button
              type="button"
              onClick={() => copyText('onetime_secret', oneTimeSecret.secret)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
            >
              {copiedId === 'onetime_secret' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === 'onetime_secret' ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ المفتاح' : 'Copy Secret'}</span>
            </button>
          </div>
          <p className="text-[11px] text-emerald-800/90 dark:text-emerald-200/80">
            {isAr
              ? 'تحقق من التوقيع باستخدام الترويسة X-Platform-Signature (t=<timestamp>,v1=<hmac_sha256>) و X-Platform-Timestamp و X-Platform-Delivery-Id.'
              : 'Verify payloads with X-Platform-Signature (t=<timestamp>,v1=<hmac_sha256>), X-Platform-Timestamp, and X-Platform-Delivery-Id.'}
          </p>
        </div>
      )}

      {/* SECTION 1: WEBHOOKS MANAGER */}
      {section === 'webhooks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Create / Edit Webhook Form */}
          <form
            onSubmit={handleSaveWebhook}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 h-fit"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-teal-600" />
                <span>
                  {editingId
                    ? isAr
                      ? 'تعديل نقطة الويب هوك'
                      : 'Edit Webhook Endpoint'
                    : isAr
                    ? 'إضافة نقطة ويب هوك جديدة'
                    : 'Create Webhook Endpoint'}
                </span>
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {isAr ? 'إلغاء التعديل' : 'Cancel'}
                </button>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'الاسم' : 'Endpoint Name'}
                </label>
                <input
                  type="text"
                  dir="auto"
                  required
                  value={whName}
                  onChange={(e) => setWhName(e.target.value)}
                  placeholder={isAr ? 'مثال: ربط نظام CRM' : 'e.g., CRM Sync Receiver'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'رابط الاستقبال (HTTPS العام)' : 'Target URL (Public HTTPS)'}
                </label>
                <input
                  type="url"
                  dir="ltr"
                  required
                  value={whUrl}
                  onChange={(e) => setWhUrl(e.target.value)}
                  placeholder="https://hooks.example.com/eemp"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  {isAr
                    ? 'حماية SSRF: يتم رفض localhost والعناوين الخاصة تلقائياً.'
                    : 'SSRF guardrail: localhost & private IP ranges are strictly rejected.'}
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'الوصف' : 'Description'}
                </label>
                <input
                  type="text"
                  dir="auto"
                  value={whDescription}
                  onChange={(e) => setWhDescription(e.target.value)}
                  placeholder={isAr ? 'وصف مختصر لغرض الربط' : 'Short note about what consumes this webhook'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {isAr ? 'الأحداث المشتركة' : 'Subscribed Events'}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {WEBHOOK_EVENTS.map((ev) => {
                    const checked = whEvents.includes(ev.id);
                    return (
                      <label
                        key={ev.id}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                          checked
                            ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200 font-semibold'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleEvent(ev.id)}
                          className="rounded border-slate-300 text-teal-600"
                        />
                        <span className="truncate">{isAr ? ev.ar : ev.en}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={whEnabled}
                  onChange={(e) => setWhEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600"
                />
                <span>{isAr ? 'تفعيل نقطة الويب هوك فوراً' : 'Endpoint enabled'}</span>
              </label>

              <button
                type="submit"
                disabled={savingWh}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold disabled:opacity-60"
              >
                {savingWh ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>
                  {editingId
                    ? isAr
                      ? 'حفظ التعديلات'
                      : 'Update Webhook'
                    : isAr
                    ? 'إنشاء نقطة الويب هوك'
                    : 'Create Webhook'}
                </span>
              </button>
            </div>
          </form>

          {/* Active Endpoints & Recent Deliveries */}
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                {isAr ? 'نقاط الويب هوك المسجلة' : 'Configured Endpoints'} ({webhooks.length})
              </h3>
              {webhooks.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  {isAr
                    ? 'لا توجد نقاط ويب هوك بعد. أنشئ أول نقطة لاستلام أحداث مساحة العمل الموقّعة بـ HMAC-SHA256.'
                    : 'No webhook endpoints configured yet. Add one to receive HMAC-SHA256 signed workspace events.'}
                </div>
              ) : (
                <div className="space-y-3">
                  {webhooks.map((wh) => (
                    <div
                      key={wh.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5 bg-slate-50/50 dark:bg-slate-950/50"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              dir="auto"
                              style={{ unicodeBidi: 'plaintext' }}
                              className="text-xs font-bold text-slate-900 dark:text-white truncate"
                            >
                              {wh.name}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                wh.isEnabled
                                  ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {wh.isEnabled ? (isAr ? 'مفعّل' : 'Active') : isAr ? 'معطّل' : 'Disabled'}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all mt-0.5">
                            {wh.url}
                          </div>
                          {wh.description && (
                            <p dir="auto" style={{ unicodeBidi: 'plaintext' }} className="text-[11px] text-slate-500 mt-0.5">
                              {wh.description}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={testingId === wh.id}
                            onClick={() => void handleSendTestEvent(wh)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold disabled:opacity-60"
                          >
                            {testingId === wh.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Send className="w-3 h-3" />
                            )}
                            <span>{isAr ? 'اختبار' : 'Send Test'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setRotateConfirmWh(wh)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold"
                            title={isAr ? 'تدوير مفتاح التوقيع' : 'Rotate Signing Secret'}
                          >
                            <KeyRound className="w-3 h-3" />
                            <span>{isAr ? 'تدوير المفتاح' : 'Rotate'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleWebhookEnabled(wh)}
                            className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            {wh.isEnabled ? (isAr ? 'تعطيل' : 'Disable') : isAr ? 'تفعيل' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditWebhook(wh)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title={isAr ? 'تعديل' : 'Edit'}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteWebhook(wh)}
                            className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                            title={isAr ? 'حذف' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                        <div className="flex items-center gap-2">
                          <span>{isAr ? 'المفتاح:' : 'Secret:'}</span>
                          <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono text-[10px] text-slate-700 dark:text-slate-300">
                            {wh.maskedSecret}
                          </code>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {wh.events.slice(0, 4).map((ev) => (
                            <span
                              key={ev}
                              className="px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 text-[10px] font-mono"
                            >
                              {ev}
                            </span>
                          ))}
                          {wh.events.length > 4 && (
                            <span className="text-[10px] text-slate-400">+{wh.events.length - 4}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Delivery History */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-teal-600" />
                <span>{isAr ? 'سجل التسليمات الأخيرة' : 'Recent Delivery History'}</span>
              </h3>
              {deliveries.length === 0 ? (
                <div className="text-xs text-slate-500 py-4 text-center">
                  {isAr ? 'لا توجد تسليمات مسجلة بعد.' : 'No deliveries recorded yet. Send a test event above.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px]">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-start">
                        <th className="py-2 pe-2 text-start">{isAr ? 'الحدث' : 'Event'}</th>
                        <th className="py-2 pe-2 text-start">{isAr ? 'الحالة' : 'HTTP'}</th>
                        <th className="py-2 pe-2 text-start">{isAr ? 'الزمن' : 'Latency'}</th>
                        <th className="py-2 pe-2 text-start">{isAr ? 'الخطأ' : 'Last Error'}</th>
                        <th className="py-2 text-end">{isAr ? 'إعادة' : 'Retry'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {deliveries.map((d) => (
                        <tr key={d.id}>
                          <td className="py-2 pe-2 font-mono text-slate-800 dark:text-slate-200">
                            <div>{d.eventType}</div>
                            <div className="text-[10px] text-slate-400">{d.deliveryId}</div>
                          </td>
                          <td className="py-2 pe-2">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                d.status === 'delivered'
                                  ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                                  : 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300'
                              }`}
                            >
                              {d.responseStatus ? `HTTP ${d.responseStatus}` : d.status}
                            </span>
                          </td>
                          <td className="py-2 pe-2 font-mono text-slate-600 dark:text-slate-300">
                            {d.latencyMs !== null ? `${d.latencyMs}ms` : '—'}
                          </td>
                          <td className="py-2 pe-2 text-rose-600 dark:text-rose-400 max-w-[180px] truncate" title={d.errorMessage}>
                            {d.errorMessage || '—'}
                          </td>
                          <td className="py-2 text-end">
                            <button
                              type="button"
                              disabled={retryingDeliveryId === d.id}
                              onClick={() => void handleRetryDelivery(d)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold disabled:opacity-50"
                            >
                              <RotateCcw className={`w-3 h-3 ${retryingDeliveryId === d.id ? 'animate-spin' : ''}`} />
                              <span>{isAr ? 'إعادة' : 'Retry'}</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: CUSTOM DOMAIN LINK / UNLINK */}
      {section === 'domains' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Link2 className="w-4 h-4 text-teal-600" />
              <span>{isAr ? 'ربط / فك ربط النطاق المخصص' : 'Link / Unlink Custom Domain'}</span>
            </h3>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-1 text-xs">
              <div className="text-[11px] text-slate-500">
                {isAr ? 'النطاق الفرعي المحمي الافتراضي:' : 'Protected Default Subdomain:'}
              </div>
              <div className="font-mono font-semibold text-teal-700 dark:text-teal-300">
                {domainState?.subdomain || `${slug}.marketing-ye.online`}
              </div>
            </div>

            <form onSubmit={handleLinkDomain} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'اسم النطاق المخصص' : 'Custom Domain Hostname'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={linkDomainInput}
                  onChange={(e) => setLinkDomainInput(e.target.value)}
                  placeholder="agency.yourdomain.com"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={linkingDomain || !linkDomainInput.trim()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold disabled:opacity-60"
                >
                  {linkingDomain ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
                  <span>{isAr ? 'ربط النطاق' : 'Link Domain'}</span>
                </button>
                {domainState?.customDomain && (
                  <button
                    type="button"
                    disabled={unlinkingDomain}
                    onClick={() => setUnlinkConfirmOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-xs font-semibold disabled:opacity-60"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>{isAr ? 'فك الربط' : 'Unlink'}</span>
                  </button>
                )}
              </div>
            </form>

            {domainState && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">{isAr ? 'حالة DNS:' : 'DNS Status:'}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      domainState.dnsStatus === 'verified'
                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                        : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {domainState.dnsStatus === 'verified'
                      ? isAr
                        ? 'موثّق (Verified)'
                        : 'Verified'
                      : isAr
                      ? 'بانتظار DNS (Pending DNS)'
                      : 'Pending DNS'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">{isAr ? 'حالة شهادة SSL:' : 'SSL Status:'}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    {domainState.sslStatus === 'active'
                      ? isAr
                        ? 'نشطة (SSL Active)'
                        : 'SSL Active'
                      : domainState.sslStatus === 'ssl_pending'
                      ? isAr
                        ? 'بانتظار شهادة SSL (SSL Pending)'
                        : 'SSL Pending'
                      : isAr
                      ? 'بانتظار DNS'
                      : 'Pending DNS'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={verifyingDomain}
                  onClick={() => void handleVerifyDomain()}
                  className="w-full mt-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-teal-600 text-teal-800 dark:text-teal-200 hover:bg-teal-50 dark:hover:bg-teal-950/50 text-xs font-semibold disabled:opacity-60"
                >
                  {verifyingDomain ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>{isAr ? 'فحص وتوثيق DNS الآن' : 'Verify DNS Now'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">
              {isAr ? 'إرشادات سجلات DNS (CNAME / A / TXT)' : 'DNS Configuration Instructions (CNAME / A / TXT)'}
            </h3>

            <div className="space-y-2.5">
              {(domainState?.dnsRecords || []).map((rec) => (
                <div
                  key={`${rec.type}_${rec.host}`}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-950/50"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-teal-700 text-white text-[10px] font-mono font-bold">
                        {rec.type}
                      </span>
                      <code className="text-[11px] font-mono text-slate-800 dark:text-slate-200 break-all">
                        {rec.host}
                      </code>
                    </div>
                    <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 break-all">
                      → {rec.value} <span className="opacity-60">(TTL: {rec.ttl})</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(`dns_${rec.type}`, rec.value)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {copiedId === `dns_${rec.type}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedId === `dns_${rec.type}` ? (isAr ? 'تم' : 'Copied') : isAr ? 'نسخ' : 'Copy'}</span>
                  </button>
                </div>
              ))}
            </div>

            {domainState?.nginxNote && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                <strong>{isAr ? 'ملاحظة الخادم وSSL:' : 'Server & SSL Note:'}</strong> {domainState.nginxNote}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: GOVERNANCE AUDIT TRAIL */}
      {section === 'audit' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <History className="w-4 h-4 text-teal-600" />
            <span>{isAr ? 'سجل تدقيق الويب هوك والنطاقات' : 'Workspace Webhooks & Domains Audit Trail'}</span>
          </h3>
          {auditLogs.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">
              {isAr ? 'لا توجد أحداث تدقيق مسجلة بعد.' : 'No governance audit events recorded yet.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-start">
                    <th className="py-2 pe-3 text-start">{isAr ? 'الوقت' : 'Timestamp'}</th>
                    <th className="py-2 pe-3 text-start">{isAr ? 'الإجراء' : 'Action'}</th>
                    <th className="py-2 pe-3 text-start">{isAr ? 'المنفّذ' : 'Actor'}</th>
                    <th className="py-2 pe-3 text-start">{isAr ? 'المورد' : 'Resource'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 pe-3 font-mono text-slate-500 whitespace-nowrap">
                        {log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}
                      </td>
                      <td className="py-2 pe-3 font-mono font-semibold text-teal-700 dark:text-teal-300">
                        {log.action}
                      </td>
                      <td className="py-2 pe-3 text-slate-700 dark:text-slate-300">
                        {log.actorEmail || 'workspace_admin'} ({log.actorRole})
                      </td>
                      <td className="py-2 pe-3 font-mono text-slate-600 dark:text-slate-400">
                        {log.resourceType}:{log.resourceId}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Rotate Secret Confirmation Modal */}
      {rotateConfirmWh && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
              <span>{isAr ? 'تأكيد تدوير مفتاح التوقيع السري' : 'Confirm Signing Secret Rotation'}</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isAr
                ? `سيتم إلغاء المفتاح السابق لنقطة "${rotateConfirmWh.name}" فوراً وتوليد مفتاح HMAC-SHA256 جديد. تأكد من تحديث مستقبل الويب هوك لديك.`
                : `Rotating the signing secret for "${rotateConfirmWh.name}" immediately invalidates the old secret. Be ready to update your receiver with the newly generated HMAC-SHA256 secret.`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRotateConfirmWh(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void handleRotateSecret(rotateConfirmWh)}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                {isAr ? 'تأكيد التدوير' : 'Rotate Secret'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unlink Domain Confirmation Modal */}
      {unlinkConfirmOpen && domainState?.customDomain && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Unlink className="w-5 h-5 text-rose-500 shrink-0" />
              <span>{isAr ? 'تأكيد فك ربط النطاق المخصص' : 'Confirm Custom Domain Unlink'}</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isAr
                ? `سيتم فك ربط النطاق "${domainState.customDomain}" بأمان والعودة إلى النطاق الفرعي المحمي (${domainState.subdomain}).`
                : `This will safely detach "${domainState.customDomain}" and fall back to your protected default subdomain (${domainState.subdomain}).`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnlinkConfirmOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void handleUnlinkDomain()}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                {isAr ? 'تأكيد فك الربط' : 'Unlink Domain'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
