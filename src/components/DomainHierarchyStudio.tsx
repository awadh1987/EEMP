import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { ProductionProfile } from '../types/marketing';
import type {
  CommerceAndAccountingSnapshot,
  ConciergeActionTarget,
  DomainHierarchyNode,
  DomainNodeRole,
} from '../types/enterpriseOps';
import type { UiLanguage } from '../i18n/uiStrings';
import { extractApiErrorMessage } from '../utils/authHeaders';

interface DomainHierarchyStudioProps {
  uiLang: UiLanguage;
  snapshot: CommerceAndAccountingSnapshot;
  productions: ProductionProfile[];
  selectedTenantSlug: string;
  authHeaders?: Record<string, string>;
  onSnapshotUpdated: (next: CommerceAndAccountingSnapshot) => void;
  onNavigateView: (target: ConciergeActionTarget) => void;
}

const ROLE_LABELS: Record<DomainNodeRole, { en: string; ar: string }> = {
  platform_root: { en: 'Platform Root', ar: 'النطاق الجذري' },
  platform_service: { en: 'Platform Service', ar: 'خدمة المنصة' },
  tenant_root: { en: 'Tenant Root', ar: 'نطاق المنشأة' },
  tenant_portal: { en: 'Client Portal', ar: 'بوابة العملاء' },
  tenant_campaigns: { en: 'Campaigns & Funnels', ar: 'الحملات والأقماع' },
  tenant_media: { en: 'Media & Brand CDN', ar: 'الوسائط والهوية' },
  tenant_learning: { en: 'Academy & Manuals', ar: 'الأكاديمية والأدلة' },
  custom_domain: { en: 'Custom Domain', ar: 'نطاق مخصص' },
};

export const DomainHierarchyStudio: React.FC<DomainHierarchyStudioProps> = ({
  uiLang,
  snapshot,
  productions,
  selectedTenantSlug,
  authHeaders,
  onSnapshotUpdated,
  onNavigateView,
}) => {
  const isAr = uiLang === 'ar';
  const activeSlug = selectedTenantSlug || 'eemp';
  const domainReqHeaders = useMemo(
    () => ({
      'Content-Type': 'application/json',
      ...(authHeaders || {}),
      'X-Tenant-Slug': activeSlug,
    }),
    [authHeaders, activeSlug]
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string>(
    snapshot.domains[0]?.id || 'dom_platform_root'
  );
  const [filterScope, setFilterScope] = useState<'all' | 'platform' | string>('all');
  const [rootDomainInput, setRootDomainInput] = useState(snapshot.rootDomain);
  const [savingRoot, setSavingRoot] = useState(false);

  // Add new domain/subdomain form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newHostname, setNewHostname] = useState('');
  const [newLabelEn, setNewLabelEn] = useState('');
  const [newRole, setNewRole] = useState<DomainNodeRole>('custom_domain');
  const [newTenantSlug, setNewTenantSlug] = useState<string>(selectedTenantSlug || '');
  const [addingDomain, setAddingDomain] = useState(false);

  useEffect(() => {
    setNewTenantSlug(selectedTenantSlug || '');
  }, [selectedTenantSlug]);

  // Live DNS verification & copy feedback
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [lastDnsOutput, setLastDnsOutput] = useState<{
    hostname: string;
    verified: boolean;
    records: string[];
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [provisioningSlug, setProvisioningSlug] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selectedNode: DomainHierarchyNode | undefined = useMemo(
    () => snapshot.domains.find((d) => d.id === selectedNodeId) || snapshot.domains[0],
    [snapshot.domains, selectedNodeId]
  );

  const rootNode = useMemo(
    () => snapshot.domains.find((d) => d.role === 'platform_root') || snapshot.domains[0],
    [snapshot.domains]
  );

  const platformServiceNodes = useMemo(
    () => snapshot.domains.filter((d) => d.role === 'platform_service'),
    [snapshot.domains]
  );

  const tenantGroups = useMemo(() => {
    const map = new Map<string, DomainHierarchyNode[]>();
    for (const node of snapshot.domains) {
      if (!node.tenantSlug) continue;
      const list = map.get(node.tenantSlug) || [];
      list.push(node);
      map.set(node.tenantSlug, list);
    }
    return Array.from(map.entries());
  }, [snapshot.domains]);

  const unprovisionedTenants = useMemo(() => {
    const provisionedSlugs = new Set(tenantGroups.map(([slug]) => slug));
    return productions.filter((p) => !provisionedSlugs.has(p.slug));
  }, [productions, tenantGroups]);

  const handleCopy = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleUpdateRootDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rootDomainInput.trim() || rootDomainInput.trim().toLowerCase() === snapshot.rootDomain) return;
    setSavingRoot(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/commerce/settings', {
        method: 'PUT',
        headers: domainReqHeaders,
        body: JSON.stringify({ tenantSlug: activeSlug, rootDomain: rootDomainInput.trim().toLowerCase() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Failed to update root domain.', isAr));
      onSnapshotUpdated(data);
      setFeedback({
        type: 'ok',
        text: isAr
          ? `تم تحديث النطاق الجذري إلى ${data.rootDomain} وتحديث جميع النطاقات الفرعية تلقائياً.`
          : `Root domain updated to ${data.rootDomain} and cascaded across all managed subdomains.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setSavingRoot(false);
    }
  };

  const handleProvisionTenantTree = async (prod: ProductionProfile) => {
    setProvisioningSlug(prod.slug);
    setFeedback(null);
    try {
      const res = await fetch('/api/commerce/domains/provision-tenant', {
        method: 'POST',
        headers: { ...domainReqHeaders, 'X-Tenant-Slug': prod.slug },
        body: JSON.stringify({
          tenantSlug: prod.slug,
          tenantNameEn: prod.nameEn,
          tenantNameAr: prod.nameAr,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Provisioning failed.', isAr));
      onSnapshotUpdated(data.snapshot);
      setFeedback({
        type: 'ok',
        text: isAr
          ? `تم إنشاء شجرة النطاقات الفرعية (5 عقد) للمنشأة ${prod.nameAr}.`
          : `Provisioned 5-node subdomain hierarchy for ${prod.nameEn}.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Provisioning failed.' });
    } finally {
      setProvisioningSlug(null);
    }
  };

  const handleAddDomainNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHostname.trim()) return;
    setAddingDomain(true);
    setFeedback(null);
    try {
      const parentNode = newTenantSlug
        ? snapshot.domains.find((d) => d.role === 'tenant_root' && d.tenantSlug === newTenantSlug)
        : rootNode;
      const res = await fetch('/api/commerce/domains', {
        method: 'POST',
        headers: { ...domainReqHeaders, 'X-Tenant-Slug': newTenantSlug || activeSlug },
        body: JSON.stringify({
          hostname: newHostname.trim().toLowerCase(),
          labelEn: newLabelEn.trim() || newHostname.trim(),
          labelAr: newLabelEn.trim() || newHostname.trim(),
          role: newRole,
          tenantSlug: newTenantSlug || null,
          parentId: parentNode?.id || rootNode?.id || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Unable to add domain.', isAr));
      onSnapshotUpdated(data.snapshot);
      setSelectedNodeId(data.node.id);
      setNewHostname('');
      setNewLabelEn('');
      setShowAddForm(false);
      setFeedback({
        type: 'ok',
        text: isAr
          ? `تمت إضافة النطاق ${data.node.hostname} وتوليد سجلات DNS المطلوبة.`
          : `Added ${data.node.hostname} with generated CNAME and TXT verification records.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to add domain.' });
    } finally {
      setAddingDomain(false);
    }
  };

  const handleVerifyDns = async (node: DomainHierarchyNode) => {
    setVerifyingId(node.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/commerce/domains/${node.id}/verify`, {
        method: 'POST',
        headers: { ...(authHeaders || {}), 'X-Tenant-Slug': node.tenantSlug || activeSlug },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Verification failed.', isAr));
      onSnapshotUpdated(data.snapshot);
      setLastDnsOutput({
        hostname: node.hostname,
        verified: Boolean(data.verified),
        records: Array.isArray(data.resolvedRecords) ? data.resolvedRecords : [],
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'DNS check failed.' });
    } finally {
      setVerifyingId(null);
    }
  };

  const handleDeleteNode = async (node: DomainHierarchyNode) => {
    if (node.role === 'platform_root') return;
    setFeedback(null);
    try {
      const res = await fetch(`/api/commerce/domains/${node.id}`, {
        method: 'DELETE',
        headers: { ...(authHeaders || {}), 'X-Tenant-Slug': node.tenantSlug || activeSlug },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Delete failed.', isAr));
      onSnapshotUpdated(data.snapshot);
      if (selectedNodeId === node.id) {
        setSelectedNodeId(data.snapshot.domains[0]?.id || '');
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to remove node.' });
    }
  };

  const totalActiveSsl = snapshot.domains.filter((d) => d.sslStatus === 'active').length;
  const totalCustom = snapshot.domains.filter((d) => d.isCustom).length;

  return (
    <div className="space-y-6">
      {/* Header & Root Domain Control */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-teal-700 dark:text-teal-300">
              {isAr
                ? 'هندسة النطاقات متعددة المنشآت · DNS · SSL'
                : 'Multi-Tenant Domain Architecture · DNS & Wildcard SSL'}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
              {isAr
                ? 'الهيكل الشجري للنطاقات والنطاقات الفرعية (EEMP والمنشآت)'
                : 'Structured Domain & Subdomain Hierarchy'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              {isAr
                ? 'إدارة النطاق الجذري لمنصة EEMP ونطاقات الخدمات الأساسية وشجرة النطاقات الفرعية المعزولة لكل منشأة مع ربط النطاقات المخصصة والتحقق المباشر من DNS.'
                : 'Manage the EEMP platform root domain, core service subdomains, isolated per-tenant subdomain trees, and custom branded domains with live DNS record verification.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? 'إضافة نطاق أو نطاق فرعي' : 'Add Domain / Subdomain'}</span>
          </button>
        </div>

        {/* Summary KPI Bar + Root Domain Editor */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800 items-center">
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <p className="text-[11px] text-slate-500">{isAr ? 'إجمالي العقد' : 'Total Hostnames'}</p>
              <p className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                {snapshot.domains.length}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">{isAr ? 'شهادات SSL نشطة' : 'Active SSL'}</p>
              <p className="text-lg font-bold font-mono-tabular text-emerald-700 dark:text-emerald-400">
                {totalActiveSsl}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">{isAr ? 'منشآت مرتبطة' : 'Tenant Trees'}</p>
              <p className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                {tenantGroups.length}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">{isAr ? 'نطاقات مخصصة' : 'Custom Domains'}</p>
              <p className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                {totalCustom}
              </p>
            </div>
          </div>

          <form onSubmit={handleUpdateRootDomain} className="lg:col-span-5 flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <label className="block text-[11px] text-slate-500 mb-1">
                {isAr ? 'النطاق الجذري لـ EEMP' : 'EEMP Platform Root Domain'}
              </label>
              <input
                type="text"
                value={rootDomainInput}
                onChange={(e) => setRootDomainInput(e.target.value)}
                placeholder="marketing-ye.online"
                className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              disabled={savingRoot}
              className="mt-4 px-3 py-1.5 text-xs font-semibold bg-slate-900 dark:bg-teal-700 text-white rounded-lg hover:opacity-90 whitespace-nowrap shrink-0"
            >
              {savingRoot ? (isAr ? 'حفظ...' : 'Saving...') : isAr ? 'تحديث الجذر' : 'Update Root'}
            </button>
          </form>
        </div>

        {feedback && (
          <div
            className={`px-3.5 py-2.5 rounded-lg text-xs border ${feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
              }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Inline Add Domain Form */}
        {showAddForm && (
          <form
            onSubmit={handleAddDomainNode}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isAr ? 'النطاق أو النطاق الفرعي الكامل' : 'Hostname (Subdomain or Custom Domain)'}
              </label>
              <input
                type="text"
                required
                value={newHostname}
                onChange={(e) => setNewHostname(e.target.value)}
                placeholder={`promo.${selectedTenantSlug || 'client'}.${snapshot.rootDomain}`}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isAr ? 'الوصف' : 'Label'}
              </label>
              <input
                type="text"
                value={newLabelEn}
                onChange={(e) => setNewLabelEn(e.target.value)}
                placeholder={isAr ? 'بوابة الحملات' : 'Campaign Microsite'}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isAr ? 'الدور والمنشأة' : 'Role & Tenant'}
              </label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as DomainNodeRole)}
                className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="custom_domain">{isAr ? 'نطاق مخصص' : 'Custom Domain'}</option>
                <option value="tenant_portal">{isAr ? 'بوابة عملاء' : 'Tenant Portal'}</option>
                <option value="tenant_campaigns">{isAr ? 'حملات وأقماع' : 'Tenant Campaigns'}</option>
                <option value="tenant_media">{isAr ? 'وسائط CDN' : 'Tenant Media CDN'}</option>
                <option value="platform_service">{isAr ? 'خدمة منصة EEMP' : 'Platform Service'}</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={newTenantSlug}
                onChange={(e) => setNewTenantSlug(e.target.value)}
                aria-label="Tenant"
                className="flex-1 px-2 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg min-w-0"
              >
                <option value="">{isAr ? 'منصة EEMP' : 'EEMP Platform'}</option>
                {productions.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.slug}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={addingDomain}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
              >
                {addingDomain ? '...' : isAr ? 'حفظ' : 'Create'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Unprovisioned Tenants Quick Action */}
      {unprovisionedTenants.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-700 dark:text-slate-300">
            <span className="font-semibold">
              {isAr ? 'منشآت بدون شجرة نطاقات فرعية بعد: ' : 'Tenants ready for auto-subdomain tree: '}
            </span>
            {unprovisionedTenants.map((p) => (isAr ? p.nameAr : p.nameEn)).join(' · ')}
          </div>
          <div className="flex flex-wrap gap-2">
            {unprovisionedTenants.map((prod) => (
              <button
                key={prod.slug}
                type="button"
                onClick={() => void handleProvisionTenantTree(prod)}
                disabled={provisioningSlug === prod.slug}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/50"
              >
                {provisioningSlug === prod.slug ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Layers className="w-3.5 h-3.5" />
                )}
                <span>
                  {isAr ? `توليد شجرة ${prod.slug}` : `Provision ${prod.slug}.${snapshot.rootDomain}`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 12-Column Split: Hierarchy Tree (7 cols) + Live DNS & SSL Inspector (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Structured Tree View */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          {/* Scope Filter Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setFilterScope('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${filterScope === 'all'
                ? 'bg-slate-900 dark:bg-teal-700 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
            >
              {isAr ? 'الهيكل الكامل' : 'Full Hierarchy'}
            </button>
            <button
              type="button"
              onClick={() => setFilterScope('platform')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${filterScope === 'platform'
                ? 'bg-slate-900 dark:bg-teal-700 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
            >
              {isAr ? 'خدمات EEMP الأساسية' : 'EEMP Core Services'}
            </button>
            {tenantGroups.map(([slug]) => (
              <button
                key={slug}
                type="button"
                onClick={() => setFilterScope(slug)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${filterScope === slug
                  ? 'bg-slate-900 dark:bg-teal-700 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
              >
                {slug}
              </button>
            ))}
          </div>

          {/* Level 0: EEMP Platform Root */}
          {rootNode && (filterScope === 'all' || filterScope === 'platform') && (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setSelectedNodeId(rootNode.id)}
                className={`w-full text-start p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 ${selectedNode?.id === rootNode.id
                  ? 'bg-slate-900 dark:bg-teal-900/40 text-white dark:text-slate-50 border-slate-900 dark:border-teal-600'
                  : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 hover:border-teal-600/50'
                  }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Globe className="w-4 h-4 shrink-0 text-teal-500" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold font-mono truncate">{rootNode.hostname}</p>
                    <p
                      className={`text-xs truncate ${selectedNode?.id === rootNode.id ? 'text-slate-300' : 'text-slate-500'
                        }`}
                    >
                      {isAr ? rootNode.labelAr : rootNode.labelEn}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-medium whitespace-nowrap shrink-0 text-emerald-500">
                  TLS 1.3 · Active
                </span>
              </button>

              {/* Level 1: Platform Service Subdomains */}
              <div className="ps-5 sm:ps-7 space-y-1.5 border-s border-slate-200 dark:border-slate-800 ms-4">
                {platformServiceNodes.map((node) => {
                  const selected = selectedNode?.id === node.id;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => setSelectedNodeId(node.id)}
                      className={`w-full text-start px-3.5 py-2.5 rounded-lg border transition-colors flex items-center justify-between gap-3 ${selected
                        ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-600 text-slate-900 dark:text-slate-50'
                        : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold font-mono text-slate-900 dark:text-slate-100 truncate">
                          {node.hostname}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {isAr ? node.labelAr : node.labelEn}
                        </p>
                      </div>
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                        {isAr ? 'نشط' : 'SSL Active'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Level 2 & 3: Per-Tenant Subdomain Hierarchies + Custom Domains */}
          {tenantGroups
            .filter(([slug]) => filterScope === 'all' || filterScope === slug)
            .map(([slug, nodes]) => {
              const tenantRoot = nodes.find((n) => n.role === 'tenant_root') || nodes[0];
              const children = nodes.filter((n) => n.id !== tenantRoot.id);
              return (
                <div
                  key={slug}
                  className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {isAr ? `شجرة المنشأة: ${slug}` : `Tenant Tree · ${slug}`}
                    </span>
                    <span className="font-mono-tabular">
                      {nodes.length} {isAr ? 'نطاقات' : 'nodes'}
                    </span>
                  </div>

                  {/* Tenant Root */}
                  <button
                    type="button"
                    onClick={() => setSelectedNodeId(tenantRoot.id)}
                    className={`w-full text-start px-3.5 py-2.5 rounded-lg border transition-colors flex items-center justify-between gap-3 ${selectedNode?.id === tenantRoot.id
                      ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-600'
                      : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 hover:border-teal-600/50'
                      }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold font-mono text-slate-900 dark:text-slate-100 truncate">
                        {tenantRoot.hostname}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {isAr ? tenantRoot.labelAr : tenantRoot.labelEn}
                      </p>
                    </div>
                    <span className="text-[11px] font-medium text-teal-700 dark:text-teal-300 whitespace-nowrap shrink-0">
                      {isAr ? ROLE_LABELS[tenantRoot.role].ar : ROLE_LABELS[tenantRoot.role].en}
                    </span>
                  </button>

                  {/* Tenant Functional Subdomains & Custom Branded Domains */}
                  <div className="ps-5 sm:ps-7 space-y-1.5 border-s border-slate-200 dark:border-slate-800 ms-4">
                    {children.map((child) => {
                      const selected = selectedNode?.id === child.id;
                      return (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => setSelectedNodeId(child.id)}
                          className={`w-full text-start px-3 py-2 rounded-lg border transition-colors flex items-center justify-between gap-3 ${selected
                            ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-600'
                            : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                            }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                              {child.hostname}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {isAr ? ROLE_LABELS[child.role].ar : ROLE_LABELS[child.role].en}
                              {' · '}
                              {child.isCustom
                                ? isAr
                                  ? 'نطاق مخصص'
                                  : 'Custom Apex/Sub'
                                : isAr
                                  ? 'مُدار بواسطة EEMP'
                                  : 'EEMP Managed'}
                            </p>
                          </div>
                          <span
                            className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${child.sslStatus === 'active'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                              }`}
                          >
                            {child.sslStatus === 'active'
                              ? isAr
                                ? 'SSL نشط'
                                : 'Active'
                              : isAr
                                ? 'بانتظار DNS'
                                : 'Pending DNS'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
        </div>

        {/* Right: Selected Hostname DNS & SSL Inspector */}
        {selectedNode && (
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5 sticky top-20">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="min-w-0 space-y-1">
                <p className="text-[11px] font-medium text-teal-700 dark:text-teal-300">
                  {isAr ? ROLE_LABELS[selectedNode.role].ar : ROLE_LABELS[selectedNode.role].en}
                  {selectedNode.tenantSlug ? ` · ${selectedNode.tenantSlug}` : ' · EEMP Core'}
                </p>
                <h2 className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 break-all">
                  https://{selectedNode.hostname}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isAr ? selectedNode.labelAr : selectedNode.labelEn}
                </p>
              </div>
              {selectedNode.role !== 'platform_root' && (
                <button
                  type="button"
                  onClick={() => void handleDeleteNode(selectedNode)}
                  title={isAr ? 'حذف النطاق' : 'Remove Domain'}
                  className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* SSL & Live Routing Status */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">{isAr ? 'حالة شهادة SSL' : 'SSL Certificate'}</p>
                <p className="font-semibold mt-1 flex items-center gap-1.5 text-slate-900 dark:text-slate-100">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {selectedNode.sslStatus === 'active'
                      ? isAr
                        ? 'مفعّل (TLS 1.3)'
                        : 'Active (TLS 1.3)'
                      : isAr
                        ? 'بانتظار تحقق DNS'
                        : 'Pending DNS'}
                  </span>
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">{isAr ? 'الوحدة المستهدفة' : 'Routed Module'}</p>
                <button
                  type="button"
                  onClick={() => onNavigateView(selectedNode.targetModule)}
                  className="font-semibold mt-1 inline-flex items-center gap-1 text-teal-700 dark:text-teal-300 hover:underline"
                >
                  <span>{selectedNode.targetModule}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* DNS Records Table */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {isAr ? 'سجلات DNS المطلوبة' : 'Required DNS Records'}
                </h3>
                <button
                  type="button"
                  onClick={() => void handleVerifyDns(selectedNode)}
                  disabled={verifyingId === selectedNode.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-md hover:bg-teal-100 dark:hover:bg-teal-900/50"
                >
                  {verifyingId === selectedNode.id ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3" />
                  )}
                  <span>{isAr ? 'فحص DNS مباشر' : 'Verify DNS Now'}</span>
                </button>
              </div>

              <div className="space-y-2">
                {selectedNode.dnsRecords.map((rec, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {rec.type} · {rec.host}
                      </span>
                      <span
                        className={`text-[11px] font-medium ${rec.verified
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                          }`}
                      >
                        {rec.verified ? (isAr ? 'موثّق' : 'Verified') : isAr ? 'قيد الانتظار' : 'Pending'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <code className="text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all">
                        {rec.value}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(`${selectedNode.id}_${idx}`, rec.value)}
                        className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 shrink-0"
                        title={isAr ? 'نسخ القيمة' : 'Copy value'}
                      >
                        {copiedKey === `${selectedNode.id}_${idx}` ? (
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

            {/* Live DNS Lookup Output */}
            {lastDnsOutput && lastDnsOutput.hostname === selectedNode.hostname && (
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                <p className="font-semibold flex items-center gap-1.5 text-slate-900 dark:text-slate-100">
                  <CheckCircle2
                    className={`w-4 h-4 ${lastDnsOutput.verified ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                  />
                  <span>
                    {lastDnsOutput.verified
                      ? isAr
                        ? 'تم التحقق بنجاح وتفعيل SSL'
                        : 'DNS Verified & SSL Active'
                      : isAr
                        ? 'لم يتم رصد سجلات DNS العامة بعد'
                        : 'Public DNS propagation not detected yet'}
                  </span>
                </p>
                {lastDnsOutput.records.length > 0 && (
                  <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300 break-all">
                    {lastDnsOutput.records.join(', ')}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
