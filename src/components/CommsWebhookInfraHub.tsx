import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  Globe,
  Loader2,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  Webhook,
  Zap,
} from 'lucide-react';
import { useActionGuard } from '../hooks/useActionGuard';
import { extractApiErrorMessage } from '../utils/authHeaders';
import type { ProductionProfile } from '../types/marketing';
import type {
  BrandedFeedbackState,
  CommChannelType,
  PlatformOpsSnapshot,
  WebhookEventType,
} from '../types/platformOps';
import type { UiLanguage } from '../i18n/uiStrings';
import { WorkspaceWebhooksDomainsPanel } from './WorkspaceWebhooksDomainsPanel';

interface CommsWebhookInfraHubProps {
  uiLang: UiLanguage;
  snapshot: PlatformOpsSnapshot;
  productions: ProductionProfile[];
  selectedTenantSlug: string;
  isSuperAdmin?: boolean;
  authHeaders?: Record<string, string>;
  onSnapshotUpdated: (next: PlatformOpsSnapshot) => void;
  onFeedback: (state: BrandedFeedbackState | null) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const ALL_WEBHOOK_EVENTS: Array<{ id: WebhookEventType; en: string; ar: string }> = [
  { id: 'client.registered', en: 'Client Registered', ar: 'تسجيل عميل جديد' },
  { id: 'invoice.paid', en: 'Invoice Paid', ar: 'سداد فاتورة' },
  { id: 'message.sent', en: 'Channel Message Sent', ar: 'إرسال رسالة قناة' },
  { id: 'document.imported', en: 'PDF/Excel Imported', ar: 'استيراد ملف' },
  { id: 'document.exported', en: 'PDF/Excel Exported', ar: 'تصدير ملف' },
  { id: 'domain.verified', en: 'Custom Domain Verified', ar: 'توثيق نطاق مخصص' },
  { id: 'user.created', en: 'Tenant User Created', ar: 'إضافة مستخدم' },
  { id: 'campaign.launched', en: 'Campaign Launched', ar: 'إطلاق حملة' },
];

const CHANNEL_META: Record<
  CommChannelType,
  { en: string; ar: string; icon: typeof Mail; placeholderRecipient: string }
> = {
  email: {
    en: 'Email (SMTP / Cloud)',
    ar: 'البريد الإلكتروني',
    icon: Mail,
    placeholderRecipient: 'client@company.com',
  },
  whatsapp: {
    en: 'WhatsApp Business',
    ar: 'واتساب الأعمال',
    icon: MessageSquare,
    placeholderRecipient: '+967770000101',
  },
  sms: {
    en: 'SMS Gateway',
    ar: 'الرسائل النصية SMS',
    icon: Smartphone,
    placeholderRecipient: '+966551204400',
  },
  phone: {
    en: 'Mobile Phone & Voice',
    ar: 'الهاتف والمكالمات الصوتية',
    icon: Phone,
    placeholderRecipient: '+967-1-440-880',
  },
};

export const CommsWebhookInfraHub: React.FC<CommsWebhookInfraHubProps> = ({
  uiLang,
  snapshot,
  productions,
  selectedTenantSlug,
  isSuperAdmin = false,
  authHeaders,
  onSnapshotUpdated,
  onFeedback,
  onNotify,
}) => {
  void productions;
  const isAr = uiLang === 'ar';
  const { runGuarded, isBusy } = useActionGuard();

  const [activeTab, setActiveTab] = useState<'channels' | 'webhooks' | 'postgres_domains' | 'production'>(
    'webhooks'
  );
  const scopeSlug = selectedTenantSlug || 'eemp';
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Channel Editor State
  const [editChannelType, setEditChannelType] = useState<CommChannelType>('whatsapp');
  const [chProvider, setChProvider] = useState('Meta WhatsApp Business Cloud');
  const [chDisplayName, setChDisplayName] = useState('');
  const [chSender, setChSender] = useState('');
  const [chCallback, setChCallback] = useState('');
  const [chQuota, setChQuota] = useState(5000);
  const [chEnabled, setChEnabled] = useState(true);

  // Live Multi-Channel Dispatch Composer
  const [sendChannel, setSendChannel] = useState<CommChannelType>('whatsapp');
  const [sendRecipient, setSendRecipient] = useState('');
  const [sendSubject, setSendSubject] = useState('');
  const [sendBody, setSendBody] = useState('');

  // Webhook Form State
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whRetry, setWhRetry] = useState<'none' | 'linear_2' | 'exponential_3'>('exponential_3');
  const [whEvents, setWhEvents] = useState<WebhookEventType[]>([
    'client.registered',
    'invoice.paid',
    'message.sent',
  ]);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);

  // PostgreSQL Tenant Provision & Custom Domain Form
  const [newTenantSlug, setNewTenantSlug] = useState(selectedTenantSlug || '');
  const [newTenantNameEn, setNewTenantNameEn] = useState('');
  const [newTenantNameAr, setNewTenantNameAr] = useState('');
  const [newTenantCustomDomain, setNewTenantCustomDomain] = useState('');
  const [customDomainEdits, setCustomDomainEdits] = useState<Record<string, string>>({});

  const scopedChannels = useMemo(
    () => snapshot.channels.filter((c) => c.tenantSlug === scopeSlug),
    [snapshot.channels, scopeSlug]
  );

  const scopedMessages = useMemo(
    () => snapshot.messages.filter((m) => scopeSlug === '_platform' || m.tenantSlug === scopeSlug),
    [snapshot.messages, scopeSlug]
  );

  const scopedWebhooks = useMemo(
    () => snapshot.webhooks.filter((w) => w.tenantSlug === scopeSlug),
    [snapshot.webhooks, scopeSlug]
  );

  const copyText = (id: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const selectChannelForEdit = (type: CommChannelType) => {
    setEditChannelType(type);
    const existing = scopedChannels.find((c) => c.channelType === type);
    if (existing) {
      setChProvider(existing.provider);
      setChDisplayName(existing.displayName);
      setChSender(existing.senderIdentity);
      setChCallback(existing.webhookCallbackUrl);
      setChQuota(existing.dailyQuota);
      setChEnabled(existing.isEnabled);
    } else {
      setChProvider(
        type === 'email'
          ? 'EEMP Enterprise SMTP / Resend'
          : type === 'whatsapp'
          ? 'Meta WhatsApp Business Cloud'
          : type === 'sms'
          ? 'MENA Direct SMS Gateway'
          : 'Cloud SIP / Voice AI Trunk'
      );
      setChDisplayName(`${scopeSlug === '_platform' ? 'EEMP' : scopeSlug} ${CHANNEL_META[type].en}`);
      setChSender(
        type === 'email'
          ? `${scopeSlug === '_platform' ? 'hello' : scopeSlug}@${snapshot.production.productionDomain}`
          : type === 'sms'
          ? 'EEMP-STUDIO'
          : '+967770000101'
      );
      setChCallback(
        `https://webhooks.${snapshot.production.productionDomain}/inbound/${scopeSlug}/${type}`
      );
      setChQuota(5000);
      setChEnabled(true);
    }
  };

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    await runGuarded('save_channel', async () => {
      onFeedback({
        visible: true,
        phase: 'saving',
        titleEn: 'Saving Communication Channel',
        titleAr: 'جاري حفظ إعدادات قناة التواصل',
        detailEn: `Persisting ${editChannelType.toUpperCase()} gateway for ${scopeSlug} in PostgreSQL.`,
        detailAr: `حفظ بوابة ${CHANNEL_META[editChannelType].ar} لنطاق ${scopeSlug} في قاعدة بيانات PostgreSQL.`,
        progress: 60,
      });
      try {
        const res = await fetch('/api/platform/channels', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(authHeaders || {}),
            'X-Tenant-Slug': scopeSlug,
          },
          body: JSON.stringify({
            tenantSlug: scopeSlug,
            channelType: editChannelType,
            provider: chProvider,
            displayName: chDisplayName || `${scopeSlug} ${CHANNEL_META[editChannelType].en}`,
            senderIdentity: chSender,
            webhookCallbackUrl: chCallback,
            dailyQuota: chQuota,
            isEnabled: chEnabled,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Failed to save channel.', isAr));
        onSnapshotUpdated(data.snapshot);
        onFeedback(null);
        onNotify(
          'success',
          isAr
            ? `تم حفظ قناة ${CHANNEL_META[editChannelType].ar} بنجاح.`
            : `${CHANNEL_META[editChannelType].en} channel configuration saved.`
        );
      } catch (err) {
        onFeedback({
          visible: true,
          phase: 'error',
          titleEn: 'Channel Update Failed',
          titleAr: 'تعذر حفظ القناة',
          detailEn: err instanceof Error ? err.message : 'Unable to save channel.',
        });
      }
    });
  };

  const handleDispatchMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendRecipient.trim() || !sendBody.trim()) return;
    await runGuarded('send_message', async () => {
      onFeedback({
        visible: true,
        phase: 'processing',
        titleEn: `Dispatching ${CHANNEL_META[sendChannel].en}`,
        titleAr: `جاري الإرسال عبر ${CHANNEL_META[sendChannel].ar}`,
        detailEn: `Routing message to ${sendRecipient} and recording delivery in PostgreSQL.`,
        detailAr: `توجيه الرسالة إلى ${sendRecipient} وتسجيل حالة التسليم في PostgreSQL.`,
        progress: 75,
      });
      try {
        const res = await fetch('/api/platform/channels/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authHeaders || {}),
            'X-Tenant-Slug': scopeSlug,
          },
          body: JSON.stringify({
            tenantSlug: scopeSlug,
            channelType: sendChannel,
            recipient: sendRecipient,
            subject: sendSubject,
            body: sendBody,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Dispatch failed.', isAr));
        onSnapshotUpdated(data.snapshot);
        setSendRecipient('');
        setSendSubject('');
        setSendBody('');
        onFeedback(null);
        onNotify(
          'success',
          isAr
            ? `تم إرسال الرسالة بنجاح (مرجع: ${data.providerRef}).`
            : `Message dispatched via ${sendChannel.toUpperCase()} (Ref: ${data.providerRef}).`
        );
      } catch (err) {
        onFeedback({
          visible: true,
          phase: 'error',
          titleEn: 'Dispatch Failed',
          titleAr: 'تعذر الإرسال',
          detailEn: err instanceof Error ? err.message : 'Message dispatch error.',
        });
      }
    });
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whName.trim() || !whUrl.trim() || whEvents.length === 0) return;
    await runGuarded('create_webhook', async () => {
      onFeedback({
        visible: true,
        phase: 'saving',
        titleEn: 'Registering Signed Webhook',
        titleAr: 'جاري تسجيل نقطة الويب هوك الموقعة',
        detailEn: 'Generating HMAC-SHA256 signing secret and validating destination.',
        detailAr: 'إنشاء مفتاح توقيع HMAC-SHA256 والتحقق من أمان العنوان المستهدف.',
        progress: 70,
      });
      try {
        const res = await fetch('/api/platform/webhooks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenantSlug: scopeSlug,
            name: whName,
            targetUrl: whUrl,
            events: whEvents,
            retryPolicy: whRetry,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Webhook registration failed.');
        onSnapshotUpdated(data.snapshot);
        setRevealedSecret(data.plainSecret || null);
        setWhName('');
        setWhUrl('');
        onFeedback(null);
        onNotify(
          'success',
          isAr
            ? 'تم إنشاء نقطة الويب هوك بنجاح. احفظ مفتاح التوقيع السري الآن.'
            : 'Webhook registered. Copy your one-time HMAC signing secret now.'
        );
      } catch (err) {
        onFeedback({
          visible: true,
          phase: 'error',
          titleEn: 'Webhook Registration Failed',
          titleAr: 'فشل تسجيل الويب هوك',
          detailEn: err instanceof Error ? err.message : 'Invalid webhook configuration.',
        });
      }
    });
  };

  const handleTestWebhook = async (id: number) => {
    await runGuarded(`test_wh_${id}`, async () => {
      onFeedback({
        visible: true,
        phase: 'processing',
        titleEn: 'Sending Signed Test Event',
        titleAr: 'جاري إرسال حدث اختباري موقع',
        detailEn: 'Signing payload with HMAC-SHA256 and recording response telemetry.',
        detailAr: 'توقيع الحدث برقمياً وتسجيل استجابة الخادم المستهدف.',
        progress: 72,
      });
      try {
        const res = await fetch(`/api/platform/webhooks/${id}/test`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventType: 'campaign.launched' }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Test failed.');
        onSnapshotUpdated(data.snapshot);
        onFeedback(null);
        onNotify(
          data.success ? 'success' : 'error',
          data.success
            ? isAr
              ? `تم تسليم الويب هوك بنجاح (HTTP ${data.responseStatus} خلال ${data.durationMs}ms).`
              : `Webhook delivered (HTTP ${data.responseStatus} in ${data.durationMs}ms).`
            : data.errorMessage || 'Endpoint did not return HTTP 2xx.'
        );
      } catch (err) {
        onFeedback(null);
        onNotify('error', err instanceof Error ? err.message : 'Test failed.');
      }
    });
  };

  const handleToggleWebhook = async (id: number, nextActive: boolean) => {
    await runGuarded(`toggle_wh_${id}`, async () => {
      const res = await fetch(`/api/platform/webhooks/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const data = await res.json();
      if (res.ok && data.snapshot) {
        onSnapshotUpdated(data.snapshot);
      }
    });
  };

  const handleDeleteWebhook = async (id: number) => {
    await runGuarded(`del_wh_${id}`, async () => {
      const res = await fetch(`/api/platform/webhooks/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok && data.snapshot) {
        onSnapshotUpdated(data.snapshot);
        onNotify('success', isAr ? 'تم حذف نقطة الويب هوك.' : 'Webhook endpoint removed.');
      }
    });
  };

  const handleProvisionTenantDb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTenantSlug.trim() || !newTenantNameEn.trim()) return;
    await runGuarded('provision_pg_tenant', async () => {
      onFeedback({
        visible: true,
        phase: 'saving',
        titleEn: 'Provisioning Isolated PostgreSQL Tenant DB',
        titleAr: 'جاري تهيئة قاعدة بيانات PostgreSQL معزولة للمنشأة',
        detailEn: `Allocating dedicated schema tenant_${newTenantSlug.toLowerCase()} and subdomain.`,
        detailAr: `إنشاء مخطط معزول tenant_${newTenantSlug.toLowerCase()} وربط النطاق الفرعي.`,
        progress: 78,
      });
      try {
        const res = await fetch('/api/platform/tenants', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            slug: newTenantSlug,
            nameEn: newTenantNameEn,
            nameAr: newTenantNameAr || newTenantNameEn,
            customDomain: newTenantCustomDomain,
            planTier: 'enterprise',
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Provisioning failed.');
        onSnapshotUpdated(data.snapshot);
        setNewTenantNameEn('');
        setNewTenantNameAr('');
        setNewTenantCustomDomain('');
        onFeedback(null);
        onNotify(
          'success',
          isAr
            ? `تم إنشاء مساحة PostgreSQL المعزولة (${data.tenant.pgSchemaName}) بنجاح.`
            : `Isolated PostgreSQL schema (${data.tenant.pgSchemaName}) provisioned.`
        );
      } catch (err) {
        onFeedback({
          visible: true,
          phase: 'error',
          titleEn: 'Provisioning Failed',
          titleAr: 'فشلت التهيئة',
          detailEn: err instanceof Error ? err.message : 'Database provisioning failed.',
        });
      }
    });
  };

  const handleSaveCustomDomain = async (slug: string) => {
    const domain = (customDomainEdits[slug] ?? '').trim();
    await runGuarded(`save_cd_${slug}`, async () => {
      onFeedback({
        visible: true,
        phase: 'saving',
        titleEn: 'Updating Tenant Custom Domain',
        titleAr: 'تحديث النطاق المخصص للمنشأة',
        progress: 65,
      });
      try {
        const res = await fetch(`/api/platform/tenants/${encodeURIComponent(slug)}/custom-domain`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ customDomain: domain }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save custom domain.');
        onSnapshotUpdated(data.snapshot);
        onFeedback(null);
        onNotify(
          'success',
          isAr ? 'تم حفظ النطاق المخصص للمنشأة.' : `Custom domain saved for ${slug}.`
        );
      } catch (err) {
        onFeedback(null);
        onNotify('error', err instanceof Error ? err.message : 'Unable to save custom domain.');
      }
    });
  };

  const handleVerifyCustomDomain = async (slug: string, customDomain: string) => {
    await runGuarded(`verify_cd_${slug}`, async () => {
      onFeedback({
        visible: true,
        phase: 'processing',
        titleEn: `Verifying DNS for ${customDomain}`,
        titleAr: `جاري التحقق من سجلات DNS للنطاق ${customDomain}`,
        progress: 70,
      });
      try {
        const res = await fetch(
          `/api/platform/tenants/${encodeURIComponent(slug)}/verify-custom-domain`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ customDomain }),
          }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Verification failed.');
        onSnapshotUpdated(data.snapshot);
        onFeedback(null);
        onNotify(data.verified ? 'success' : 'error', data.note);
      } catch (err) {
        onFeedback(null);
        onNotify('error', err instanceof Error ? err.message : 'DNS lookup failed.');
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Header + Tenant Scope Selector */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
            {isAr
              ? 'الاتصالات متعددة القنوات · الويب هوك · قواعد بيانات PostgreSQL المعزولة'
              : 'Omnichannel Comms · HMAC Webhooks · Isolated PostgreSQL & Custom Domains'}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {isAr
              ? 'مركز الاتصالات والبنية السحابية للمنصة والمنشآت'
              : 'Communications, Webhooks & PostgreSQL Infrastructure'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {isAr ? 'نطاق مساحة العمل المعزول:' : 'Isolated Workspace Scope:'}
          </span>
          <span className="px-3 py-1.5 text-xs font-mono font-semibold bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg text-teal-800 dark:text-teal-200">
            {isSuperAdmin ? (isAr ? 'حوكمة المنصة (مقيّد)' : 'Platform Governance (Restricted)') : scopeSlug}
          </span>
        </div>
      </div>

      {/* KPI Strip (Single Row, Tabular Figures, Luminous Hover) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: isAr ? 'القنوات النشطة' : 'Active Channels',
            value: `${snapshot.channels.filter((c) => c.isEnabled).length} / ${snapshot.channels.length}`,
            sub: 'Email · WhatsApp · SMS · Phone',
          },
          {
            label: isAr ? 'نقاط الويب هوك' : 'Webhook Endpoints',
            value: `${snapshot.webhooks.filter((w) => w.isActive).length}`,
            sub: isAr
              ? `${snapshot.deliveries.length} عملية تسليم مسجلة`
              : `${snapshot.deliveries.length} deliveries logged`,
          },
          {
            label: isAr ? 'قواعد بيانات المنشآت' : 'Isolated PostgreSQL Tenants',
            value: `${snapshot.tenants.length}`,
            sub: snapshot.production.databaseEngine,
          },
          {
            label: isAr ? 'نطاق الإنتاج المباشر' : 'Live Production Domain',
            value: snapshot.production.productionDomain,
            sub: `${snapshot.production.subdomains.length} TLS 1.3 subdomains`,
          },
        ].map((kpi, idx) => (
          <div
            key={idx}
            className="eemp-light-card eemp-glass-surface p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1"
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</p>
            <p className="text-xl font-bold font-mono-tabular text-slate-900 dark:text-slate-50 truncate">
              {kpi.value}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-fit">
        {(
          [
            { id: 'webhooks', icon: Webhook, en: 'Webhooks & Audit', ar: 'الويب هوك وسجل التدقيق' },
            {
              id: 'postgres_domains',
              icon: Database,
              en: 'Custom Domain Link/Unlink',
              ar: 'ربط وفك ربط النطاق المخصص',
            },
            {
              id: 'channels',
              icon: MessageSquare,
              en: 'Email · WhatsApp · SMS · Phone',
              ar: 'قنوات التواصل (إيميل · واتساب · SMS · هاتف)',
            },
            {
              id: 'production',
              icon: Globe,
              en: 'marketing-ye.online Production',
              ar: 'بيئة الإنتاج marketing-ye.online',
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{isAr ? tab.ar : tab.en}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: MULTI-CHANNEL COMMUNICATIONS */}
      {activeTab === 'channels' && (
        <div className="space-y-6">
          {/* 4 Interactive Channel Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {(['email', 'whatsapp', 'sms', 'phone'] as CommChannelType[]).map((chType) => {
              const meta = CHANNEL_META[chType];
              const Icon = meta.icon;
              const cfg = scopedChannels.find((c) => c.channelType === chType);
              const selected = editChannelType === chType;
              return (
                <button
                  key={chType}
                  type="button"
                  onClick={() => selectChannelForEdit(chType)}
                  className={`eemp-light-card eemp-glass-surface text-start p-5 rounded-xl border transition-colors space-y-3 ${
                    selected
                      ? 'bg-teal-50/60 dark:bg-teal-950/40 border-teal-500/70'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Icon className="w-5 h-5 text-teal-700 dark:text-teal-300" />
                    <span
                      className={`text-[11px] font-semibold ${
                        cfg?.isEnabled
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {cfg?.isEnabled
                        ? isAr
                          ? 'نشط'
                          : 'Active'
                        : isAr
                        ? 'غير مفعّل'
                        : 'Configure'}
                    </span>
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {isAr ? meta.ar : meta.en}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono-tabular">
                      {cfg?.senderIdentity || (isAr ? 'انقر للإعداد' : 'Click to configure')}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-tabular pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <span>{cfg?.provider?.split(' ')[0] || 'Ready'}</span>
                    <span>
                      {cfg ? `${cfg.usedToday}/${cfg.dailyQuota}` : '0/5000'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Channel Gateway Configuration Form */}
            <form
              onSubmit={handleSaveChannel}
              className="lg:col-span-6 eemp-light-card eemp-glass-surface p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isAr
                    ? `إعدادات بوابة ${CHANNEL_META[editChannelType].ar}`
                    : `Configure ${CHANNEL_META[editChannelType].en}`}
                </h2>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chEnabled}
                    onChange={(e) => setChEnabled(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-600"
                  />
                  <span>{isAr ? 'مفعّل' : 'Enabled'}</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {isAr ? 'مزود الخدمة' : 'Gateway Provider'}
                  </label>
                  <input
                    type="text"
                    required
                    value={chProvider}
                    onChange={(e) => setChProvider(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {isAr ? 'اسم القناة' : 'Display Name'}
                  </label>
                  <input
                    type="text"
                    required
                    value={chDisplayName}
                    onChange={(e) => setChDisplayName(e.target.value)}
                    placeholder="EEMP Official Channel"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {isAr ? 'هوية المرسل (بريد / رقم / اسم)' : 'Sender Identity (Email / Number / ID)'}
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={chSender}
                    onChange={(e) => setChSender(e.target.value)}
                    placeholder={CHANNEL_META[editChannelType].placeholderRecipient}
                    className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {isAr ? 'الحد اليومي للإرسال' : 'Daily Message Quota'}
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={1000000}
                    value={chQuota}
                    onChange={(e) => setChQuota(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {isAr ? 'رابط الويب هوك للردود الواردة' : 'Inbound Callback Webhook URL'}
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={chCallback}
                  onChange={(e) => setChCallback(e.target.value)}
                  placeholder={`https://webhooks.${snapshot.production.productionDomain}/inbound/${scopeSlug}/${editChannelType}`}
                  className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={isBusy('save_channel')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {isBusy('save_channel') ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>{isAr ? 'حفظ إعدادات القناة في PostgreSQL' : 'Save Channel to PostgreSQL'}</span>
              </button>
            </form>

            {/* Live Omnichannel Dispatch Composer */}
            <form
              onSubmit={handleDispatchMessage}
              className="lg:col-span-6 eemp-light-card eemp-glass-surface p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
            >
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isAr ? 'إرسال مباشر متعدد القنوات' : 'Live Omnichannel Dispatch'}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {isAr ? 'القناة' : 'Channel'}
                  </label>
                  <select
                    value={sendChannel}
                    onChange={(e) => setSendChannel(e.target.value as CommChannelType)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="whatsapp">WhatsApp Business</option>
                    <option value="email">Email (SMTP / Cloud)</option>
                    <option value="sms">SMS Gateway</option>
                    <option value="phone">Mobile Phone / Voice Callback</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {isAr ? 'المستلم' : 'Recipient'}
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={sendRecipient}
                    onChange={(e) => setSendRecipient(e.target.value)}
                    placeholder={CHANNEL_META[sendChannel].placeholderRecipient}
                    className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              {sendChannel === 'email' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {isAr ? 'عنوان الرسالة' : 'Email Subject'}
                  </label>
                  <input
                    type="text"
                    value={sendSubject}
                    onChange={(e) => setSendSubject(e.target.value)}
                    placeholder={isAr ? 'تحديث حملة التسويق الخاصة بك' : 'Your campaign launch brief is ready'}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {isAr ? 'نص الرسالة / نص المكالمة' : 'Message / Voice Script'}
                </label>
                <textarea
                  rows={3}
                  required
                  value={sendBody}
                  onChange={(e) => setSendBody(e.target.value)}
                  placeholder={
                    isAr
                      ? 'اكتب الرسالة التسويقية أو إشعار العميل...'
                      : 'Write campaign update, client onboarding welcome, or voice callback prompt...'
                  }
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={isBusy('send_message')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {isBusy('send_message') ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{isAr ? 'إرسال وتسجيل في السجل' : 'Dispatch & Log Message'}</span>
              </button>
            </form>
          </div>

          {/* Message Delivery Audit Table */}
          <div className="eemp-light-card eemp-glass-surface rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {isAr ? 'سجل الإرسال والاستقبال (PostgreSQL)' : 'Omnichannel Delivery Ledger'}
              </h3>
              <span className="text-[11px] font-mono-tabular text-slate-400">
                {scopedMessages.length} {isAr ? 'سجل' : 'records'}
              </span>
            </div>
            {scopedMessages.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">
                {isAr
                  ? 'لا توجد رسائل مسجلة بعد لهذا النطاق. استخدم نموذج الإرسال أعلاه.'
                  : 'No messages dispatched yet for this workspace. Send your first message above.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-start">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">{isAr ? 'القناة' : 'Channel'}</th>
                      <th className="py-2.5 px-4 font-semibold">{isAr ? 'المستلم' : 'Recipient'}</th>
                      <th className="py-2.5 px-4 font-semibold">{isAr ? 'المحتوى' : 'Message'}</th>
                      <th className="py-2.5 px-4 font-semibold">{isAr ? 'الحالة' : 'Status'}</th>
                      <th className="py-2.5 px-4 font-semibold">{isAr ? 'الوقت' : 'Timestamp'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {scopedMessages.slice(0, 15).map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-semibold uppercase font-mono-tabular text-teal-700 dark:text-teal-300">
                          {m.channelType}
                        </td>
                        <td className="py-2.5 px-4 font-mono-tabular" dir="ltr">
                          {m.recipient}
                        </td>
                        <td className="py-2.5 px-4 max-w-xs truncate text-slate-600 dark:text-slate-300">
                          {m.subject ? `${m.subject} — ` : ''}
                          {m.body}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-emerald-700 dark:text-emerald-400">
                          {m.status}
                        </td>
                        <td className="py-2.5 px-4 font-mono-tabular text-slate-400">
                          {new Date(m.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: WORKSPACE WEBHOOK MANAGER (HMAC-SHA256 + SSRF + TEST/RETRY + AUDIT) */}
      {activeTab === 'webhooks' && (
        <WorkspaceWebhooksDomainsPanel
          key={`wh_${scopeSlug}`}
          uiLang={uiLang}
          workspaceSlug={scopeSlug}
          isSuperAdmin={isSuperAdmin}
          authHeaders={authHeaders}
          initialSection="webhooks"
          onNotify={onNotify}
        />
      )}

      {/* TAB 3: CUSTOM DOMAIN LINK / UNLINK & DNS VERIFICATION */}
      {activeTab === 'postgres_domains' && (
        <WorkspaceWebhooksDomainsPanel
          key={`dom_${scopeSlug}`}
          uiLang={uiLang}
          workspaceSlug={scopeSlug}
          isSuperAdmin={isSuperAdmin}
          authHeaders={authHeaders}
          initialSection="domains"
          onNotify={onNotify}
        />
      )}

      {/* Legacy TAB 2/3 removed in favor of WorkspaceWebhooksDomainsPanel */}
      {false && (
        <div className="space-y-6">
          {/* Inbound Webhook Receiver Banner */}
          <div className="eemp-light-card eemp-glass-surface p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                {isAr ? 'رابط استقبال الويب هوك الوارد' : 'Inbound Webhook Receiver Endpoint'}
              </p>
              <p className="text-xs font-mono-tabular text-slate-700 dark:text-slate-200 break-all" dir="ltr">
                {`${snapshot.production.productionUrl}/api/platform/webhooks/inbound/${scopeSlug}`}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                copyText(
                  'inbound_wh',
                  `${snapshot.production.productionUrl}/api/platform/webhooks/inbound/${scopeSlug}`
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap shrink-0"
            >
              {copiedId === 'inbound_wh' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{isAr ? 'نسخ رابط الاستقبال' : 'Copy Inbound URL'}</span>
            </button>
          </div>

          {revealedSecret && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  {isAr
                    ? 'مفتاح التوقيع السري HMAC-SHA256 (يظهر مرة واحدة فقط)'
                    : 'One-Time HMAC-SHA256 Signing Secret'}
                </p>
                <p className="text-xs font-mono-tabular text-amber-800 dark:text-amber-300 break-all" dir="ltr">
                  {revealedSecret}
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText('wh_secret', revealedSecret || '')}
                className="px-3 py-1.5 text-xs font-semibold bg-amber-600 text-white rounded-lg whitespace-nowrap shrink-0"
              >
                {copiedId === 'wh_secret' ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ المفتاح' : 'Copy Secret'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Register Outbound Webhook */}
            <form
              onSubmit={handleCreateWebhook}
              className="lg:col-span-5 eemp-light-card eemp-glass-surface p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
            >
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isAr ? 'إضافة نقطة ويب هوك صادرة' : 'Register Outbound Webhook'}
              </h2>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {isAr ? 'اسم الويب هوك' : 'Endpoint Name'}
                </label>
                <input
                  type="text"
                  required
                  value={whName}
                  onChange={(e) => setWhName(e.target.value)}
                  placeholder="CRM & ERP Sync"
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {isAr ? 'العنوان المستهدف (HTTPS)' : 'Destination HTTPS URL'}
                </label>
                <input
                  type="url"
                  required
                  dir="ltr"
                  value={whUrl}
                  onChange={(e) => setWhUrl(e.target.value)}
                  placeholder="https://hooks.your-erp.com/eemp"
                  className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {isAr ? 'سياسة إعادة المحاولة' : 'Retry Policy'}
                </label>
                <select
                  value={whRetry}
                  onChange={(e) => setWhRetry(e.target.value as typeof whRetry)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="exponential_3">Exponential Backoff (3 attempts)</option>
                  <option value="linear_2">Linear Retry (2 attempts)</option>
                  <option value="none">No Automatic Retry</option>
                </select>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isAr ? 'الأحداث المشتركة' : 'Subscribed Events'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {ALL_WEBHOOK_EVENTS.map((ev) => {
                    const checked = whEvents.includes(ev.id);
                    return (
                      <label
                        key={ev.id}
                        className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setWhEvents((prev) =>
                              checked ? prev.filter((x) => x !== ev.id) : [...prev, ev.id]
                            )
                          }
                          className="rounded border-slate-300 text-teal-600"
                        />
                        <span className="truncate">{isAr ? ev.ar : ev.en}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <button
                type="submit"
                disabled={isBusy('create_webhook')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'إنشاء الويب هوك' : 'Create Signed Webhook'}</span>
              </button>
            </form>

            {/* Registered Webhooks & Delivery History */}
            <div className="lg:col-span-7 space-y-4">
              {scopedWebhooks.length === 0 ? (
                <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                  {isAr
                    ? 'لا توجد نقاط ويب هوك لهذه المنشأة بعد.'
                    : 'No outbound webhooks registered for this scope yet.'}
                </div>
              ) : (
                scopedWebhooks.map((w) => (
                  <div
                    key={w.id}
                    className="eemp-light-card eemp-glass-surface p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {w.name}
                        </h3>
                        <p className="text-xs font-mono-tabular text-slate-500 truncate" dir="ltr">
                          {w.targetUrl}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy(`test_wh_${w.id}`)}
                          onClick={() => handleTestWebhook(w.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>{isAr ? 'اختبار مباشر' : 'Test Ping'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleWebhook(w.id, !w.isActive)}
                          className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 rounded-lg"
                        >
                          {w.isActive ? (isAr ? 'تعطيل' : 'Pause') : isAr ? 'تفعيل' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteWebhook(w.id)}
                          aria-label="Delete webhook"
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 font-mono-tabular">
                      <span>Secret: {w.secretPrefix}…</span>
                      <span aria-hidden="true">·</span>
                      <span>{w.events.join(', ')}</span>
                      {w.lastStatusCode !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 dark:text-emerald-400">
                            Last HTTP {w.lastStatusCode}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}

              {/* Recent Deliveries */}
              {snapshot.deliveries.length > 0 && (
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">
                    {isAr ? 'سجل تسليم الويب هوك' : 'Recent Delivery Attempts'}
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {snapshot.deliveries.slice(0, 8).map((d) => (
                      <div
                        key={d.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="font-mono-tabular font-medium text-slate-800 dark:text-slate-200">
                          {d.eventType}
                        </span>
                        <span className="font-mono-tabular text-slate-400">
                          {d.durationMs}ms
                        </span>
                        <span
                          className={`font-mono-tabular font-semibold ${
                            d.success
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {d.responseStatus ? `HTTP ${d.responseStatus}` : d.errorMessage || 'Error'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Legacy TAB 3 replaced by WorkspaceWebhooksDomainsPanel */}
      {false && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleProvisionTenantDb}
            className="lg:col-span-4 eemp-light-card eemp-glass-surface p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 self-start"
          >
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isAr ? 'تهيئة قاعدة بيانات PostgreSQL معزولة للوكالة' : 'Provision Isolated Agency PostgreSQL DB'}
              </h2>
              <p className="text-xs text-slate-500">
                {isAr
                  ? 'يُنشئ مخطط PostgreSQL معزول لكل منشأة مع نطاق فرعي ونطاق مخصص اختياري.'
                  : 'Allocates an isolated PostgreSQL schema (tenant_<slug>), subdomain, and optional custom domain.'}
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'معرّف المنشأة (Slug)' : 'Tenant Slug'}
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={newTenantSlug}
                onChange={(e) => setNewTenantSlug(e.target.value)}
                placeholder="acme_growth"
                className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'اسم المنشأة (إنجليزي)' : 'Tenant Name (EN)'}
              </label>
              <input
                type="text"
                required
                value={newTenantNameEn}
                onChange={(e) => setNewTenantNameEn(e.target.value)}
                placeholder="Acme Regional Group"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'اسم المنشأة (عربي)' : 'Tenant Name (AR)'}
              </label>
              <input
                type="text"
                value={newTenantNameAr}
                onChange={(e) => setNewTenantNameAr(e.target.value)}
                placeholder="مجموعة أكمي الإقليمية"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'نطاق مخصص اختياري (Custom Domain)' : 'Optional Custom Domain'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={newTenantCustomDomain}
                onChange={(e) => setNewTenantCustomDomain(e.target.value)}
                placeholder="marketing.clientbrand.com"
                className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={isBusy('provision_pg_tenant')}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{isAr ? 'إنشاء قاعدة بيانات معزولة' : 'Provision PostgreSQL Schema'}</span>
            </button>
          </form>

          <div className="lg:col-span-8 space-y-4">
            {snapshot.tenants.map((tenant) => {
              const editVal = customDomainEdits[tenant.slug] ?? tenant.customDomain;
              return (
                <div
                  key={tenant.slug}
                  className="eemp-light-card eemp-glass-surface p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {isAr ? tenant.nameAr : tenant.nameEn}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular text-slate-500">
                        <span className="text-teal-700 dark:text-teal-300 font-semibold">
                          Schema: {tenant.pgSchemaName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{tenant.primarySubdomain}</span>
                        <span aria-hidden="true">·</span>
                        <span>{tenant.planTier}</span>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>
                        {tenant.schemaProvisioned
                          ? isAr
                            ? 'مخطط PostgreSQL معزول'
                            : 'Dedicated Schema Active'
                          : isAr
                          ? 'عزل منطقي مفعل'
                          : 'Tenant Isolation Active'}
                      </span>
                    </span>
                  </div>

                  {/* Optional Custom Domain Control per Tenant */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      {isAr ? 'النطاق المخصص الاختياري للمنشأة (CNAME -> ' : 'Optional Tenant Custom Domain (Point CNAME → '}
                      <span dir="ltr" className="font-mono-tabular">
                        {tenant.primarySubdomain}
                      </span>
                      {isAr ? ')' : ')'}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        dir="ltr"
                        value={editVal}
                        onChange={(e) =>
                          setCustomDomainEdits((prev) => ({
                            ...prev,
                            [tenant.slug]: e.target.value,
                          }))
                        }
                        placeholder="portal.yourcompany.com"
                        className="flex-1 min-w-[200px] px-3 py-1.5 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <button
                        type="button"
                        disabled={isBusy(`save_cd_${tenant.slug}`)}
                        onClick={() => handleSaveCustomDomain(tenant.slug)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap disabled:opacity-50"
                      >
                        {isAr ? 'حفظ النطاق' : 'Save Domain'}
                      </button>
                      {editVal.trim() && (
                        <button
                          type="button"
                          disabled={isBusy(`verify_cd_${tenant.slug}`)}
                          onClick={() => handleVerifyCustomDomain(tenant.slug, editVal.trim())}
                          className="px-3 py-1.5 text-xs font-semibold text-teal-700 dark:text-teal-300 border border-teal-300 dark:border-teal-800 hover:bg-teal-50 dark:hover:bg-teal-950/50 rounded-lg whitespace-nowrap disabled:opacity-50"
                        >
                          {isAr ? 'فحص DNS' : 'Verify DNS'}
                        </button>
                      )}
                    </div>
                    {tenant.customDomain && (
                      <p className="text-[11px] text-slate-500">
                        {tenant.customDomainVerified
                          ? isAr
                            ? `تم التحقق من ${tenant.customDomain} · شهادة SSL نشطة.`
                            : `${tenant.customDomain} verified · TLS 1.3 SSL active.`
                          : isAr
                          ? `بانتظار توجيه CNAME من ${tenant.customDomain} إلى ${tenant.primarySubdomain}.`
                          : `Pending CNAME record from ${tenant.customDomain} → ${tenant.primarySubdomain}.`}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: LIVE PRODUCTION ENVIRONMENT (https://marketing-ye.online) */}
      {activeTab === 'production' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 eemp-light-card eemp-glass-surface p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                {isAr ? 'بيئة الخادم الإنتاجي المباشر' : 'Live Production Server Environment'}
              </p>
              <h2 className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-50" dir="ltr">
                {snapshot.production.productionUrl}
              </h2>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {snapshot.production.subdomains.map((sub) => (
                <div
                  key={sub.hostname}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-white/70 dark:bg-slate-900/70 text-xs"
                >
                  <div>
                    <p className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100" dir="ltr">
                      https://{sub.hostname}
                    </p>
                    <p className="text-[11px] text-slate-500">{isAr ? sub.roleAr : sub.roleEn}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono-tabular text-emerald-700 dark:text-emerald-400">
                      {sub.ssl}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(sub.hostname, `https://${sub.hostname}`)}
                      className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-white rounded"
                      aria-label="Copy subdomain URL"
                    >
                      {copiedId === sub.hostname ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Live Social Sharing Card Preview (WhatsApp / X / LinkedIn / Slack) */}
          <div className="lg:col-span-5 eemp-light-card eemp-glass-surface p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isAr ? 'معاينة الشعار وبطاقة المشاركة للرابط' : 'Link Sharing Logo & OpenGraph Card'}
              </h3>
              <p className="text-xs text-slate-500">
                {isAr
                  ? 'مكوّنة في index.html لعرض الشعار تلقائياً عند مشاركة https://marketing-ye.online وأيقونة المتصفح.'
                  : 'Configured via og:image, twitter:image, and /favicon.svg so your crest displays in browser tabs and shared links.'}
              </p>
            </div>

            <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950">
              <img
                src="/og-marketing-ye.jpg"
                alt="End-to-End Marketing Platform (EEMP) social sharing card preview"
                referrerPolicy="no-referrer"
                className="w-full aspect-video object-cover"
              />
              <div className="p-4 bg-white dark:bg-slate-900 space-y-1">
                <p className="text-[11px] font-mono-tabular text-teal-700 dark:text-teal-300" dir="ltr">
                  marketing-ye.online
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  End-to-End Marketing Platform (EEMP)
                </p>
                <p className="text-xs text-slate-500 line-clamp-2">
                  Multi-tenant SaaS &amp; one-time client platform for AI graphics, campaigns,
                  omnichannel comms, webhooks, and double-entry accounting.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
