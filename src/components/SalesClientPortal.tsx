import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileCheck2,
  FileSignature,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  MapPin,
  MessageSquare,
  Plus,
  Receipt,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import type { ProductionProfile, SavedMarketingPlan } from '../types/marketing';
import type {
  ClientAccountStatus,
  ClientAccountTier,
  ClientDeliverableItem,
  ClientInvoiceRecord,
  ClientSupportTicket,
  DeliverableApprovalStatus,
  DeliverableType,
  InvoiceStatus,
  PortalClientAccount,
  SalesClientPortalState,
  TenantBrandIdentity,
  TicketPriority,
  TicketStatus,
} from '../types/enterpriseStudio';
import type { UiLanguage } from '../i18n/uiStrings';
import {
  buildBrandedInvoiceHtml,
  buildBrandGuidelinesHtml,
  getBrandPaletteColors,
  triggerTextDownload,
} from '../utils/brandDocExport';
import { extractApiErrorMessage } from '../utils/authHeaders';

interface SalesClientPortalProps {
  productions: ProductionProfile[];
  selectedProduction: ProductionProfile;
  scopedWorkspaceSlug?: string;
  tenantSlug?: string;
  authHeaders?: Record<string, string>;
  portalState: SalesClientPortalState;
  brandsBySlug: Record<string, TenantBrandIdentity>;
  savedPlans: SavedMarketingPlan[];
  uiLang: UiLanguage;
  onUpdatePortalState: (next: SalesClientPortalState) => void;
  onAuditEvent: (action: string, details: string) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onOpenProposalsHub?: () => void;
  onOpenLocationsMap?: () => void;
}

type PortalTab = 'clients' | 'deliverables' | 'invoices' | 'tickets' | 'client_preview';

function genId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function genAccessCode(slug: string): string {
  const clean = slug.replace(/[^a-z0-9]/gi, '').slice(0, 4).toUpperCase() || 'EEMP';
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${clean}-${num}`;
}

export const SalesClientPortal: React.FC<SalesClientPortalProps> = ({
  productions,
  selectedProduction,
  scopedWorkspaceSlug,
  tenantSlug,
  authHeaders,
  portalState,
  brandsBySlug,
  savedPlans,
  uiLang,
  onUpdatePortalState,
  onAuditEvent,
  onNotify,
  onOpenProposalsHub,
  onOpenLocationsMap,
}) => {
  const isAr = uiLang === 'ar';
  const lockedSlug = (
    scopedWorkspaceSlug ||
    (productions.length <= 1 ? selectedProduction.slug : '')
  )
    .trim()
    .toLowerCase();
  const isSingleWorkspaceScoped = Boolean(lockedSlug);
  const [tenantFilter, setTenantFilter] = useState<string>(lockedSlug || 'all');
  const [activeTab, setActiveTab] = useState<PortalTab>('clients');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isGeneratingProposal, setIsGeneratingProposal] = useState(false);

  // Add Client Form
  const [showAddClient, setShowAddClient] = useState(false);
  const [newCompany, setNewCompany] = useState('');
  const [newContact, setNewContact] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newWhatsapp, setNewWhatsapp] = useState('');
  const [newCity, setNewCity] = useState("Sana'a");
  const [newTenantSlug, setNewTenantSlug] = useState(lockedSlug || selectedProduction.slug);
  const [newTier, setNewTier] = useState<ClientAccountTier>('growth');
  const [newRetainer, setNewRetainer] = useState(1800);

  useEffect(() => {
    if (lockedSlug) {
      setTenantFilter(lockedSlug);
      setNewTenantSlug(lockedSlug);
    }
  }, [lockedSlug]);

  // Add Deliverable Form
  const [delivTitleEn, setDelivTitleEn] = useState('');
  const [delivTitleAr, setDelivTitleAr] = useState('');
  const [delivType, setDelivType] = useState<DeliverableType>('marketing_plan');
  const [delivSummary, setDelivSummary] = useState('');

  // Add Invoice Form
  const [invTitle, setInvTitle] = useState('');
  const [invAmount, setInvAmount] = useState(1500);
  const [invDueDate, setInvDueDate] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );

  // Add Ticket / Reply Form
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] =
    useState<ClientSupportTicket['category']>('campaign');
  const [ticketPriority, setTicketPriority] = useState<TicketPriority>('normal');
  const [ticketMessage, setTicketMessage] = useState('');
  const [replyDraftByTicket, setReplyDraftByTicket] = useState<Record<string, string>>({});

  // Strictly filtered clients by active workspace scope (NEVER leak other workspaces' clients)
  const effectiveFilter = lockedSlug || tenantFilter;
  const visibleClients = useMemo(() => {
    if (!isSingleWorkspaceScoped && effectiveFilter === 'all') {
      return portalState.clients;
    }
    return portalState.clients.filter(
      (c) => (c.tenantSlug || '').trim().toLowerCase() === effectiveFilter
    );
  }, [portalState.clients, effectiveFilter, isSingleWorkspaceScoped]);

  const activeClient = useMemo(() => {
    return (
      visibleClients.find((c) => c.id === selectedClientId) ||
      visibleClients[0] ||
      null
    );
  }, [visibleClients, selectedClientId]);

  const activeClientTenant = useMemo(() => {
    if (!activeClient) return selectedProduction;
    return productions.find((p) => p.slug === activeClient.tenantSlug) || selectedProduction;
  }, [activeClient, productions, selectedProduction]);

  const activeTenantBrand = brandsBySlug[activeClientTenant.slug] || null;
  const activeBrandColors = useMemo(
    () =>
      activeTenantBrand
        ? getBrandPaletteColors(activeTenantBrand)
        : {
            primary: '#0F766E',
            secondary: '#134E4A',
            accent: '#D97706',
            surfaceLight: '#F8FAFC',
            surfaceDark: '#0F172A',
            neutralMuted: '#475569',
          },
    [activeTenantBrand]
  );

  // KPIs
  const metrics = useMemo(() => {
    const clients = visibleClients;
    const clientIds = new Set(clients.map((c) => c.id));
    const activeMrr = clients
      .filter((c) => c.status === 'active' || c.status === 'renewal_due')
      .reduce((sum, c) => sum + (Number(c.monthlyRetainerUsd) || 0), 0);
    const invs = portalState.invoices.filter((i) => clientIds.has(i.clientId));
    const paidUsd = invs
      .filter((i) => i.status === 'paid')
      .reduce((s, i) => s + (Number(i.amountUsd) || 0), 0);
    const pendingUsd = invs
      .filter((i) => i.status === 'sent' || i.status === 'overdue')
      .reduce((s, i) => s + (Number(i.amountUsd) || 0), 0);
    const pendingApprovals = portalState.deliverables.filter(
      (d) => clientIds.has(d.clientId) && d.status === 'pending_review'
    ).length;
    const openTickets = portalState.tickets.filter(
      (t) => clientIds.has(t.clientId) && t.status !== 'resolved'
    ).length;

    return { activeMrr, paidUsd, pendingUsd, pendingApprovals, openTickets };
  }, [visibleClients, portalState]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      onNotify('error', isAr ? 'تعذر النسخ.' : 'Copy failed.');
    }
  };

  const handleCreateClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompany.trim() || !newContact.trim()) {
      onNotify(
        'error',
        isAr ? 'اسم الشركة واسم جهة الاتصال مطلوبان.' : 'Company name and contact name are required.'
      );
      return;
    }
    const targetSlug = lockedSlug || newTenantSlug;
    const created: PortalClientAccount = {
      id: genId('client'),
      tenantSlug: targetSlug,
      companyName: newCompany.trim(),
      contactName: newContact.trim(),
      email: newEmail.trim(),
      whatsapp: newWhatsapp.trim(),
      city: newCity.trim() || "Sana'a",
      tier: newTier,
      status: 'active',
      monthlyRetainerUsd: Math.max(0, Number(newRetainer) || 0),
      portalAccessCode: genAccessCode(targetSlug),
      accountManager: isSingleWorkspaceScoped
        ? isAr
          ? selectedProduction.nameAr
          : selectedProduction.nameEn
        : 'Agency Growth Desk',
      allowedModules: {
        marketingPlans: true,
        brandKit: true,
        mediaAssets: true,
        paidAds: newTier !== 'starter',
        invoices: true,
        learningAcademy: true,
      },
      notes: '',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
    onUpdatePortalState({
      ...portalState,
      clients: [created, ...portalState.clients],
    });
    setSelectedClientId(created.id);
    setShowAddClient(false);
    setNewCompany('');
    setNewContact('');
    setNewEmail('');
    setNewWhatsapp('');
    onAuditEvent('client.created', `Created client account ${created.companyName} (${created.tenantSlug})`);
    onNotify(
      'success',
      isAr ? `تمت إضافة العميل ${created.companyName} بنجاح.` : `Client ${created.companyName} added.`
    );
  };

  const handleToggleClientModule = (
    client: PortalClientAccount,
    key: keyof PortalClientAccount['allowedModules']
  ) => {
    const nextClients = portalState.clients.map((c) =>
      c.id === client.id
        ? {
            ...c,
            allowedModules: { ...c.allowedModules, [key]: !c.allowedModules[key] },
            updatedAtMs: Date.now(),
          }
        : c
    );
    onUpdatePortalState({ ...portalState, clients: nextClients });
  };

  const handleUpdateClientStatus = (clientId: string, status: ClientAccountStatus) => {
    const nextClients = portalState.clients.map((c) =>
      c.id === clientId ? { ...c, status, updatedAtMs: Date.now() } : c
    );
    onUpdatePortalState({ ...portalState, clients: nextClients });
    onAuditEvent('client.status_updated', `Updated client ${clientId} status to ${status}`);
  };

  const handleDeleteClient = (client: PortalClientAccount) => {
    onUpdatePortalState({
      clients: portalState.clients.filter((c) => c.id !== client.id),
      deliverables: portalState.deliverables.filter((d) => d.clientId !== client.id),
      invoices: portalState.invoices.filter((i) => i.clientId !== client.id),
      tickets: portalState.tickets.filter((t) => t.clientId !== client.id),
    });
    onAuditEvent('client.deleted', `Removed client ${client.companyName}`);
    onNotify('success', isAr ? 'تم حذف حساب العميل.' : 'Client account removed.');
  };

  const handleGenerateAiProposalForClient = async (client: PortalClientAccount) => {
    const tenant = productions.find((p) => p.slug === client.tenantSlug) || selectedProduction;
    setIsGeneratingProposal(true);
    try {
      const effectiveSlug = tenantSlug || tenant.slug || selectedProduction.slug;
      const res = await fetch('/api/generate-sales-proposal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': effectiveSlug },
        body: JSON.stringify({
          tenantSlug: effectiveSlug,
          clientCompany: client.companyName,
          tenantNameEn: tenant.nameEn,
          tenantUrl: tenant.url,
          tier: client.tier,
          retainerUsd: client.monthlyRetainerUsd || 1500,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(extractApiErrorMessage(data, 'Proposal generation failed.', isAr));
      const prop = data.proposal;

      const newDeliv: ClientDeliverableItem = {
        id: genId('deliv'),
        clientId: client.id,
        tenantSlug: client.tenantSlug,
        type: 'proposal',
        titleEn: prop.titleEn,
        titleAr: prop.titleAr,
        summary: `${prop.summary.en}\n\n${prop.summary.ar}`,
        status: 'pending_review',
        clientComment: '',
        updatedAtMs: Date.now(),
      };

      const totalAmount = (prop.lineItems || []).reduce(
        (s: number, i: { qty: number; unitPriceUsd: number }) =>
          s + (Number(i.qty) || 1) * (Number(i.unitPriceUsd) || 0),
        0
      );

      const newInv: ClientInvoiceRecord = {
        id: genId('inv'),
        invoiceNumber: `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
        clientId: client.id,
        tenantSlug: client.tenantSlug,
        title: prop.titleEn,
        amountUsd: totalAmount || client.monthlyRetainerUsd,
        dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        status: 'sent',
        items: prop.lineItems || [
          { description: `${tenant.nameEn} Retainer`, qty: 1, unitPriceUsd: client.monthlyRetainerUsd },
        ],
        createdAtMs: Date.now(),
      };

      onUpdatePortalState({
        ...portalState,
        deliverables: [newDeliv, ...portalState.deliverables],
        invoices: [newInv, ...portalState.invoices],
      });
      onAuditEvent(
        'proposal.generated',
        `Generated AI commercial proposal & invoice ${newInv.invoiceNumber} for ${client.companyName}`
      );
      onNotify(
        'success',
        isAr
          ? `تم توليد العرض التجاري والفاتورة ${newInv.invoiceNumber} للعميل ${client.companyName}.`
          : `AI proposal & invoice ${newInv.invoiceNumber} created for ${client.companyName}.`
      );
      setActiveTab('invoices');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to generate proposal.');
    } finally {
      setIsGeneratingProposal(false);
    }
  };

  const handleAddDeliverable = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClient || !delivTitleEn.trim()) return;
    const item: ClientDeliverableItem = {
      id: genId('deliv'),
      clientId: activeClient.id,
      tenantSlug: activeClient.tenantSlug,
      type: delivType,
      titleEn: delivTitleEn.trim(),
      titleAr: delivTitleAr.trim() || delivTitleEn.trim(),
      summary: delivSummary.trim() || 'Ready for executive review and approval.',
      status: 'pending_review',
      clientComment: '',
      updatedAtMs: Date.now(),
    };
    onUpdatePortalState({
      ...portalState,
      deliverables: [item, ...portalState.deliverables],
    });
    setDelivTitleEn('');
    setDelivTitleAr('');
    setDelivSummary('');
    onAuditEvent('deliverable.published', `Published ${item.titleEn} to ${activeClient.companyName}`);
    onNotify('success', isAr ? 'تم إرسال المخرج لاعتماد العميل.' : 'Deliverable published to client portal.');
  };

  const handlePushExistingPlan = (plan: SavedMarketingPlan) => {
    if (!activeClient) return;
    const item: ClientDeliverableItem = {
      id: genId('deliv'),
      clientId: activeClient.id,
      tenantSlug: plan.productionSlug,
      type: 'marketing_plan',
      titleEn: plan.titleEn,
      titleAr: plan.titleAr,
      summary: `Budget: $${plan.monthlyBudgetUsd.toLocaleString()}/mo · ${plan.timeframeDays} days · ${plan.targetMarkets.join(', ')}`,
      status: 'pending_review',
      clientComment: '',
      updatedAtMs: Date.now(),
    };
    onUpdatePortalState({
      ...portalState,
      deliverables: [item, ...portalState.deliverables],
    });
    onNotify('success', isAr ? 'تم دفع خطة التسويق إلى بوابة العميل.' : 'Marketing plan pushed to client approval queue.');
  };

  const handleUpdateDeliverableStatus = (
    id: string,
    status: DeliverableApprovalStatus,
    comment?: string
  ) => {
    const next = portalState.deliverables.map((d) =>
      d.id === id
        ? {
            ...d,
            status,
            clientComment: comment !== undefined ? comment : d.clientComment,
            updatedAtMs: Date.now(),
          }
        : d
    );
    onUpdatePortalState({ ...portalState, deliverables: next });
    onAuditEvent('deliverable.status', `Deliverable ${id} marked as ${status}`);
  };

  const handleCreateInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClient || !invTitle.trim()) return;
    const amount = Math.max(0, Number(invAmount) || 0);
    const inv: ClientInvoiceRecord = {
      id: genId('inv'),
      invoiceNumber: `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      clientId: activeClient.id,
      tenantSlug: activeClient.tenantSlug,
      title: invTitle.trim(),
      amountUsd: amount,
      dueDate: invDueDate,
      status: 'sent',
      items: [{ description: invTitle.trim(), qty: 1, unitPriceUsd: amount }],
      createdAtMs: Date.now(),
    };
    onUpdatePortalState({ ...portalState, invoices: [inv, ...portalState.invoices] });
    setInvTitle('');
    onAuditEvent('invoice.created', `Issued invoice ${inv.invoiceNumber} ($${amount}) for ${activeClient.companyName}`);
    onNotify('success', isAr ? `تم إصدار الفاتورة ${inv.invoiceNumber}.` : `Invoice ${inv.invoiceNumber} issued.`);
  };

  const handleUpdateInvoiceStatus = (id: string, status: InvoiceStatus) => {
    const next = portalState.invoices.map((i) => (i.id === id ? { ...i, status } : i));
    onUpdatePortalState({ ...portalState, invoices: next });
    onAuditEvent('invoice.status', `Invoice ${id} marked as ${status}`);
  };

  const handleCreateTicket = (e: React.FormEvent, sender: 'agency' | 'client' = 'agency') => {
    e.preventDefault();
    if (!activeClient || !ticketSubject.trim() || !ticketMessage.trim()) return;
    const ticket: ClientSupportTicket = {
      id: genId('tkt'),
      clientId: activeClient.id,
      tenantSlug: activeClient.tenantSlug,
      subject: ticketSubject.trim(),
      category: ticketCategory,
      priority: ticketPriority,
      status: 'open',
      requesterName: sender === 'client' ? activeClient.contactName : 'Account Manager',
      messages: [
        {
          sender,
          author: sender === 'client' ? activeClient.contactName : 'EEMP Growth Desk',
          body: ticketMessage.trim(),
          atMs: Date.now(),
        },
      ],
      updatedAtMs: Date.now(),
    };
    onUpdatePortalState({ ...portalState, tickets: [ticket, ...portalState.tickets] });
    setTicketSubject('');
    setTicketMessage('');
    onAuditEvent('ticket.created', `Opened request "${ticket.subject}" for ${activeClient.companyName}`);
    onNotify('success', isAr ? 'تم فتح التذكرة بنجاح.' : 'Request ticket opened.');
  };

  const handleReplyTicket = (ticketId: string, sender: 'agency' | 'client') => {
    const body = (replyDraftByTicket[ticketId] || '').trim();
    if (!body || !activeClient) return;
    const next = portalState.tickets.map((t) =>
      t.id === ticketId
        ? {
            ...t,
            status: (sender === 'agency' ? 'in_progress' : 'open') as TicketStatus,
            messages: [
              ...t.messages,
              {
                sender,
                author: sender === 'client' ? activeClient.contactName : 'EEMP Growth Desk',
                body,
                atMs: Date.now(),
              },
            ],
            updatedAtMs: Date.now(),
          }
        : t
    );
    onUpdatePortalState({ ...portalState, tickets: next });
    setReplyDraftByTicket((prev) => ({ ...prev, [ticketId]: '' }));
  };

  const handleUpdateTicketStatus = (ticketId: string, status: TicketStatus) => {
    const next = portalState.tickets.map((t) =>
      t.id === ticketId ? { ...t, status, updatedAtMs: Date.now() } : t
    );
    onUpdatePortalState({ ...portalState, tickets: next });
  };

  const clientDeliverables = useMemo(
    () => (activeClient ? portalState.deliverables.filter((d) => d.clientId === activeClient.id) : []),
    [portalState.deliverables, activeClient]
  );

  const clientInvoices = useMemo(
    () => (activeClient ? portalState.invoices.filter((i) => i.clientId === activeClient.id) : []),
    [portalState.invoices, activeClient]
  );

  const clientTickets = useMemo(
    () => (activeClient ? portalState.tickets.filter((t) => t.clientId === activeClient.id) : []),
    [portalState.tickets, activeClient]
  );

  return (
    <div className="space-y-6">
      {/* Header & KPI Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr
                ? 'بوابة المبيعات وحسابات العملاء متعددة المنشآت'
                : 'Multi-Tenant Sales & White-Label Client Portal'}
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {isAr ? 'لوحة تحكم المبيعات وبوابة العملاء' : 'Sales & Client Control Panel'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isAr
                ? 'إدارة العملاء لكل منشأة، الصلاحيات، اعتماد المخرجات، العروض والفواتير الرسمية، والتذاكر مع معاينة حية لبوابة العميل.'
                : 'Manage client accounts per tenant, granular module access, deliverable sign-offs, branded proposals & invoices, support tickets, and live white-label portal previews.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddClient((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'إضافة عميل جديد' : 'Add Client Account'}</span>
            </button>
            {onOpenProposalsHub && (
              <button
                type="button"
                onClick={onOpenProposalsHub}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors whitespace-nowrap"
              >
                <FileSignature className="w-3.5 h-3.5" />
                <span>{isAr ? 'العروض ومحادثة RFP والعقود' : 'Proposals, RFP Chat & E-Sign'}</span>
              </button>
            )}
            {onOpenLocationsMap && (
              <button
                type="button"
                onClick={onOpenLocationsMap}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>{isAr ? 'الفروع وخرائط Google' : 'Contacts & Google Map'}</span>
              </button>
            )}
            {activeClient && (
              <button
                type="button"
                onClick={() => setActiveTab('client_preview')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{isAr ? 'معاينة بوابة العميل' : 'Preview Client Portal'}</span>
              </button>
            )}
          </div>
        </div>

        {/* KPI Bar */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'إجمالي العملاء' : 'Clients'}
            </div>
            <div className="text-xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-0.5">
              {visibleClients.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'الإيراد الشهري المتكرر' : 'Active MRR'}
            </div>
            <div className="text-xl font-bold font-mono-tabular text-teal-700 dark:text-teal-300 mt-0.5">
              ${metrics.activeMrr.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'الفواتير المحصّلة' : 'Collected'}
            </div>
            <div className="text-xl font-bold font-mono-tabular text-emerald-700 dark:text-emerald-400 mt-0.5">
              ${metrics.paidUsd.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'مستحقات معلّقة' : 'Pending Invoices'}
            </div>
            <div className="text-xl font-bold font-mono-tabular text-amber-700 dark:text-amber-400 mt-0.5">
              ${metrics.pendingUsd.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'اعتمادات / تذاكر مفتوحة' : 'Approvals / Tickets'}
            </div>
            <div className="text-xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-0.5">
              {metrics.pendingApprovals} / {metrics.openTickets}
            </div>
          </div>
        </div>

        {/* Workspace Filter Bar (hidden/locked when scoped to a single isolated agency workspace) */}
        {!isSingleWorkspaceScoped && (
          <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setTenantFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                tenantFilter === 'all'
                  ? 'bg-slate-900 dark:bg-teal-700 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {isAr ? 'كل مساحات العمل' : 'All Workspaces'} ({portalState.clients.length})
            </button>
            {productions.map((prod) => {
              const count = portalState.clients.filter((c) => c.tenantSlug === prod.slug).length;
              const active = tenantFilter === prod.slug;
              return (
                <button
                  key={prod.slug}
                  type="button"
                  onClick={() => setTenantFilter(prod.slug)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 dark:bg-teal-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {isAr ? prod.nameAr : prod.nameEn} ({count})
                </button>
              );
            })}
          </div>
        )}

        {/* Add Client Inline Form */}
        {showAddClient && (
          <form
            onSubmit={handleCreateClient}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {isAr ? 'تسجيل حساب عميل جديد ضمن منشأة' : 'Provision New Client Account'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={newCompany}
                onChange={(e) => setNewCompany(e.target.value)}
                placeholder={isAr ? 'اسم الشركة / العميل *' : 'Client Company Name *'}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <input
                type="text"
                required
                value={newContact}
                onChange={(e) => setNewContact(e.target.value)}
                placeholder={isAr ? 'اسم المسؤول *' : 'Primary Contact Name *'}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder={isAr ? 'البريد الإلكتروني' : 'Email Address'}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <input
                type="text"
                value={newWhatsapp}
                onChange={(e) => setNewWhatsapp(e.target.value)}
                placeholder={isAr ? 'رقم واتساب' : 'WhatsApp (+967 / +966)'}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              {!isSingleWorkspaceScoped && (
                <select
                  value={newTenantSlug}
                  onChange={(e) => setNewTenantSlug(e.target.value)}
                  className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  {productions.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {isAr ? p.nameAr : p.nameEn}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={newTier}
                onChange={(e) => setNewTier(e.target.value as ClientAccountTier)}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="starter">{isAr ? 'باقة البداية (Starter)' : 'Starter Tier'}</option>
                <option value="growth">{isAr ? 'باقة النمو (Growth)' : 'Growth Tier'}</option>
                <option value="enterprise">
                  {isAr ? 'باقة المؤسسات (Enterprise)' : 'Enterprise Tier'}
                </option>
              </select>
              <input
                type="number"
                min={0}
                value={newRetainer}
                onChange={(e) => setNewRetainer(Number(e.target.value))}
                placeholder="Monthly Retainer USD"
                className="px-3 py-2 text-xs font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <input
                type="text"
                value={newCity}
                onChange={(e) => setNewCity(e.target.value)}
                placeholder={isAr ? 'المدينة' : 'City'}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddClient(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                {isAr ? 'حفظ حساب العميل' : 'Save Client Account'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Main Split: Client Selector + Active Client Control Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List: Clients */}
        <aside className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {isAr ? 'دليل العملاء والمنشآت' : 'Client Accounts Directory'}
            </span>
            <span className="font-mono-tabular text-xs text-slate-500">{visibleClients.length}</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[600px] overflow-y-auto">
            {visibleClients.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                {isAr ? 'لا يوجد عملاء مسجّلون لهذه الوكالة بعد.' : 'No clients registered for this workspace yet.'}
              </div>
            ) : (
              visibleClients.map((client) => {
                const selected = activeClient?.id === client.id;
                const tenant = productions.find((p) => p.slug === client.tenantSlug);
                return (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => setSelectedClientId(client.id)}
                    className={`w-full text-start px-4 py-3.5 transition-colors ${
                      selected
                        ? 'bg-teal-50/80 dark:bg-teal-950/50'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {client.companyName}
                      </span>
                      <span className="font-mono-tabular text-xs font-semibold text-teal-700 dark:text-teal-300 shrink-0">
                        ${client.monthlyRetainerUsd.toLocaleString()}/mo
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="truncate">{client.contactName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">
                        {tenant ? (isAr ? tenant.nameAr : tenant.nameEn) : client.tenantSlug}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                      <span>{client.tier}</span>
                      <span aria-hidden="true">·</span>
                      <span>{client.status}</span>
                      <span aria-hidden="true">·</span>
                      <span>{client.portalAccessCode}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Workspace: Selected Client Control Panel */}
        <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {!activeClient ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {isAr ? 'اختر عميلاً أو أضف عميلاً جديداً للبدء.' : 'Select or add a client account to manage.'}
            </div>
          ) : (
            <>
              {/* Sub-Tabs */}
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'clients', icon: Building2, en: 'Control Panel', ar: 'لوحة العميل' },
                      {
                        id: 'deliverables',
                        icon: FileCheck2,
                        en: `Approvals (${clientDeliverables.length})`,
                        ar: `الاعتمادات (${clientDeliverables.length})`,
                      },
                      {
                        id: 'invoices',
                        icon: Receipt,
                        en: `Invoices (${clientInvoices.length})`,
                        ar: `الفواتير (${clientInvoices.length})`,
                      },
                      {
                        id: 'tickets',
                        icon: MessageSquare,
                        en: `Requests (${clientTickets.length})`,
                        ar: `التذاكر (${clientTickets.length})`,
                      },
                      {
                        id: 'client_preview',
                        icon: Eye,
                        en: 'Client View',
                        ar: 'واجهة العميل',
                      },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    const active = activeTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveTab(t.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-slate-900 dark:bg-teal-700 text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{isAr ? t.ar : t.en}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-6 space-y-6">
                {/* TAB 1: CLIENT CONTROL PANEL */}
                {activeTab === 'clients' && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                      <div className="space-y-1">
                        <div className="text-xs text-teal-700 dark:text-teal-300 font-medium">
                          {isAr ? activeClientTenant.nameAr : activeClientTenant.nameEn} ·{' '}
                          <span className="font-mono-tabular" dir="ltr">
                            {activeClientTenant.url}
                          </span>
                        </div>
                        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                          {activeClient.companyName}
                        </h2>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {activeClient.contactName} · {activeClient.email || '—'} ·{' '}
                          <span dir="ltr">{activeClient.whatsapp || '—'}</span> · {activeClient.city}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={activeClient.status}
                          onChange={(e) =>
                            handleUpdateClientStatus(
                              activeClient.id,
                              e.target.value as ClientAccountStatus
                            )
                          }
                          className="px-2.5 py-1.5 text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          <option value="onboarding">Onboarding</option>
                          <option value="active">Active</option>
                          <option value="renewal_due">Renewal Due</option>
                          <option value="paused">Paused</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleGenerateAiProposalForClient(activeClient)}
                          disabled={isGeneratingProposal}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
                        >
                          {isGeneratingProposal ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isAr ? 'توليد عرض وفاتورة بالذكاء الاصطناعي' : 'AI Proposal & Invoice'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteClient(activeClient)}
                          aria-label="Delete client"
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Portal Access Credentials */}
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <KeyRound className="w-4 h-4 text-teal-700 dark:text-teal-300" />
                        <div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {isAr ? 'رمز دخول بوابة العميل' : 'Dedicated Client Portal Access Code'}
                          </div>
                          <div className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                            {activeClient.portalAccessCode} · {activeClient.tier.toUpperCase()} · $
                            {activeClient.monthlyRetainerUsd.toLocaleString()}/mo
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            `code-${activeClient.id}`,
                            `Portal Access for ${activeClient.companyName} (${activeClientTenant.nameEn})\nAccess Code: ${activeClient.portalAccessCode}\nURL: ${window.location.origin}`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      >
                        {copiedId === `code-${activeClient.id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{isAr ? 'نسخ دعوة البوابة' : 'Copy Portal Invite'}</span>
                      </button>
                    </div>

                    {/* Per-Client Module Permissions Matrix */}
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-300" />
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {isAr
                            ? 'صلاحيات الوحدات المفعّلة لهذا العميل'
                            : 'Per-Client Portal Module Controls'}
                        </h3>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                        {(
                          [
                            ['marketingPlans', 'Marketing Plans', 'خطط التسويق'],
                            ['brandKit', 'Brand Identity & Docs', 'الهوية والوثائق'],
                            ['mediaAssets', 'Media Assets', 'الميديا والفيديو'],
                            ['paidAds', 'Paid Ads Reports', 'تقارير الإعلانات'],
                            ['invoices', 'Billing & Invoices', 'الفواتير والعقود'],
                            ['learningAcademy', 'Learning Academy', 'الأكاديمية والأدلة'],
                          ] as const
                        ).map(([key, en, ar]) => {
                          const enabled = activeClient.allowedModules[key];
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => handleToggleClientModule(activeClient, key)}
                              className={`flex items-center justify-between px-3.5 py-2.5 rounded-lg border text-xs font-medium transition-colors ${
                                enabled
                                  ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-100'
                                  : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              <span>{isAr ? ar : en}</span>
                              <span className="font-mono-tabular text-[11px]">
                                {enabled ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: DELIVERABLES & SIGN-OFFS */}
                {activeTab === 'deliverables' && (
                  <div className="space-y-5">
                    {/* Quick Push from Saved Plans */}
                    {savedPlans.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                          {isAr
                            ? 'دفع خطة محفوظة مباشرة لاعتماد العميل:'
                            : 'Push a saved Marketing Plan to client approval queue:'}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {savedPlans.slice(0, 4).map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handlePushExistingPlan(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:border-teal-600"
                            >
                              <Plus className="w-3 h-3 text-teal-700" />
                              <span className="truncate max-w-[200px]">
                                {isAr ? p.titleAr : p.titleEn}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Custom Deliverable Form */}
                    <form
                      onSubmit={handleAddDeliverable}
                      className="grid grid-cols-1 md:grid-cols-4 gap-2.5"
                    >
                      <select
                        value={delivType}
                        onChange={(e) => setDelivType(e.target.value as DeliverableType)}
                        className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      >
                        <option value="marketing_plan">Marketing Plan</option>
                        <option value="brand_identity">Brand Identity</option>
                        <option value="media_package">Media Package</option>
                        <option value="paid_ads">Paid Ads Kit</option>
                        <option value="user_manual">User Manual</option>
                        <option value="proposal">Commercial Proposal</option>
                      </select>
                      <input
                        type="text"
                        required
                        value={delivTitleEn}
                        onChange={(e) => setDelivTitleEn(e.target.value)}
                        placeholder={isAr ? 'عنوان المخرج (EN)' : 'Deliverable Title (EN)'}
                        className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <input
                        type="text"
                        dir="rtl"
                        value={delivTitleAr}
                        onChange={(e) => setDelivTitleAr(e.target.value)}
                        placeholder={isAr ? 'عنوان المخرج (AR)' : 'Title (Arabic)'}
                        className="px-3 py-2 text-xs font-arabic bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <button
                        type="submit"
                        className="px-3 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                      >
                        {isAr ? 'إرسال للاعتماد' : 'Publish Deliverable'}
                      </button>
                    </form>

                    {/* Deliverable Queue */}
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                      {clientDeliverables.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                          {isAr ? 'لا توجد مخرجات مرسلة لهذا العميل بعد.' : 'No deliverables published yet.'}
                        </div>
                      ) : (
                        clientDeliverables.map((d) => (
                          <div key={d.id} className="p-4 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {d.titleEn} · <span className="font-arabic">{d.titleAr}</span>
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400">
                                  {d.type} ·{' '}
                                  <span
                                    className={
                                      d.status === 'approved'
                                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                        : d.status === 'changes_requested'
                                        ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                        : 'text-slate-600 dark:text-slate-300 font-medium'
                                    }
                                  >
                                    {d.status.replace('_', ' ')}
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateDeliverableStatus(d.id, 'approved')}
                                  className="px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 rounded-md"
                                >
                                  {isAr ? 'اعتماد' : 'Approve'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateDeliverableStatus(d.id, 'changes_requested')
                                  }
                                  className="px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 rounded-md"
                                >
                                  {isAr ? 'طلب تعديل' : 'Request Changes'}
                                </button>
                              </div>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 whitespace-pre-line">
                              {d.summary}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 3: INVOICES & RETAINERS */}
                {activeTab === 'invoices' && (
                  <div className="space-y-5">
                    <form
                      onSubmit={handleCreateInvoice}
                      className="grid grid-cols-1 md:grid-cols-4 gap-2.5"
                    >
                      <input
                        type="text"
                        required
                        value={invTitle}
                        onChange={(e) => setInvTitle(e.target.value)}
                        placeholder={isAr ? 'وصف الفاتورة / العقد' : 'Invoice / Retainer Description'}
                        className="md:col-span-2 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <input
                        type="number"
                        min={0}
                        value={invAmount}
                        onChange={(e) => setInvAmount(Number(e.target.value))}
                        placeholder="USD"
                        className="px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <button
                        type="submit"
                        className="px-3 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                      >
                        {isAr ? 'إصدار فاتورة' : 'Issue Invoice'}
                      </button>
                    </form>

                    <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                      <table className="w-full text-xs text-start">
                        <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="py-2.5 px-3 font-medium text-start">
                              {isAr ? 'رقم الفاتورة' : 'Invoice #'}
                            </th>
                            <th className="py-2.5 px-3 font-medium text-start">
                              {isAr ? 'الوصف' : 'Title'}
                            </th>
                            <th className="py-2.5 px-3 font-medium text-end">
                              {isAr ? 'المبلغ' : 'Amount'}
                            </th>
                            <th className="py-2.5 px-3 font-medium text-start">
                              {isAr ? 'الحالة' : 'Status'}
                            </th>
                            <th className="py-2.5 px-3 font-medium text-end">
                              {isAr ? 'تصدير' : 'Document'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {clientInvoices.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="p-6 text-center text-slate-500">
                                {isAr ? 'لا توجد فواتير بعد.' : 'No invoices issued yet.'}
                              </td>
                            </tr>
                          ) : (
                            clientInvoices.map((inv) => (
                              <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                <td className="py-2.5 px-3 font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                                  {inv.invoiceNumber}
                                </td>
                                <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                                  <div>{inv.title}</div>
                                  <div className="text-[11px] text-slate-400 font-mono-tabular">
                                    Due {inv.dueDate}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-end font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                                  ${inv.amountUsd.toLocaleString()}
                                </td>
                                <td className="py-2.5 px-3">
                                  <select
                                    value={inv.status}
                                    onChange={(e) =>
                                      handleUpdateInvoiceStatus(
                                        inv.id,
                                        e.target.value as InvoiceStatus
                                      )
                                    }
                                    className="px-2 py-1 text-xs bg-slate-100 dark:bg-slate-800 rounded"
                                  >
                                    <option value="draft">Draft</option>
                                    <option value="sent">Sent</option>
                                    <option value="paid">Paid</option>
                                    <option value="overdue">Overdue</option>
                                  </select>
                                </td>
                                <td className="py-2.5 px-3 text-end">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      triggerTextDownload(
                                        `${inv.invoiceNumber}.html`,
                                        buildBrandedInvoiceHtml(activeTenantBrand, {
                                          tenantNameEn: activeClientTenant.nameEn,
                                          tenantNameAr: activeClientTenant.nameAr,
                                          tenantUrl: activeClientTenant.url,
                                          invoice: inv,
                                          client: activeClient,
                                        })
                                      )
                                    }
                                    className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-300 hover:underline font-medium"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>HTML</span>
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* TAB 4: SUPPORT TICKETS & REQUESTS */}
                {activeTab === 'tickets' && (
                  <div className="space-y-5">
                    <form
                      onSubmit={(e) => handleCreateTicket(e, 'agency')}
                      className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          required
                          value={ticketSubject}
                          onChange={(e) => setTicketSubject(e.target.value)}
                          placeholder={isAr ? 'عنوان الطلب / التذكرة' : 'Request / Ticket Subject'}
                          className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                        <select
                          value={ticketCategory}
                          onChange={(e) =>
                            setTicketCategory(e.target.value as ClientSupportTicket['category'])
                          }
                          className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          <option value="campaign">Campaign</option>
                          <option value="brand_creative">Brand & Creative</option>
                          <option value="billing">Billing</option>
                          <option value="technical">Technical</option>
                        </select>
                        <select
                          value={ticketPriority}
                          onChange={(e) => setTicketPriority(e.target.value as TicketPriority)}
                          className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          <option value="normal">Normal Priority</option>
                          <option value="high">High Priority</option>
                          <option value="urgent">Urgent</option>
                        </select>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          required
                          value={ticketMessage}
                          onChange={(e) => setTicketMessage(e.target.value)}
                          placeholder={isAr ? 'تفاصيل الطلب...' : 'Write request details...'}
                          className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{isAr ? 'فتح تذكرة' : 'Open Ticket'}</span>
                        </button>
                      </div>
                    </form>

                    <div className="space-y-3">
                      {clientTickets.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500 border border-slate-200 dark:border-slate-800 rounded-xl">
                          {isAr ? 'لا توجد تذاكر دعم مفتوحة.' : 'No tickets for this client.'}
                        </div>
                      ) : (
                        clientTickets.map((t) => (
                          <div
                            key={t.id}
                            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {t.subject}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {t.category} · {t.priority} · {t.requesterName}
                                </div>
                              </div>
                              <select
                                value={t.status}
                                onChange={(e) =>
                                  handleUpdateTicketStatus(t.id, e.target.value as TicketStatus)
                                }
                                className="px-2 py-1 text-xs bg-slate-100 dark:bg-slate-800 rounded"
                              >
                                <option value="open">Open</option>
                                <option value="in_progress">In Progress</option>
                                <option value="resolved">Resolved</option>
                              </select>
                            </div>
                            <div className="space-y-1.5">
                              {t.messages.map((m, i) => (
                                <div
                                  key={i}
                                  className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 text-xs"
                                >
                                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                                    {m.author}:{' '}
                                  </span>
                                  <span className="text-slate-700 dark:text-slate-300">{m.body}</span>
                                </div>
                              ))}
                            </div>
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={replyDraftByTicket[t.id] || ''}
                                onChange={(e) =>
                                  setReplyDraftByTicket((prev) => ({
                                    ...prev,
                                    [t.id]: e.target.value,
                                  }))
                                }
                                placeholder={isAr ? 'إضافة رد...' : 'Write a reply...'}
                                className="flex-1 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                              />
                              <button
                                type="button"
                                onClick={() => handleReplyTicket(t.id, 'agency')}
                                className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-teal-700 rounded-lg"
                              >
                                {isAr ? 'رد' : 'Reply'}
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 5: LIVE WHITE-LABEL CLIENT PORTAL PREVIEW */}
                {activeTab === 'client_preview' && (
                  <div className="space-y-5">
                    <div
                      className="rounded-xl p-6 text-white space-y-2"
                      style={{
                        backgroundColor: activeBrandColors.surfaceDark,
                        borderBottom: `4px solid ${activeBrandColors.accent}`,
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                        <span>
                          {isAr ? 'معاينة بوابة العميل الخاصة (White-Label)' : 'White-Label Client Portal Preview'}
                        </span>
                        <span className="font-mono-tabular">{activeClient.portalAccessCode}</span>
                      </div>
                      <h3 className="text-xl font-bold">
                        {isAr
                          ? `مرحباً ${activeClient.contactName} — ${activeClient.companyName}`
                          : `Welcome, ${activeClient.contactName} — ${activeClient.companyName}`}
                      </h3>
                      <p className="text-xs text-slate-300">
                        {activeClientTenant.nameEn} · {activeClientTenant.nameAr} ·{' '}
                        {activeClientTenant.url}
                      </p>
                    </div>

                    {/* Client Quick Downloads (Brand Kit + Invoices) */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {activeClient.allowedModules.brandKit && (
                        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {isAr ? 'دليل الهوية والوثائق' : 'Brand Guidelines & Docs'}
                            </div>
                            <div className="text-xs text-slate-500">
                              {activeTenantBrand
                                ? isAr
                                  ? 'جاهز للتحميل الفوري'
                                  : 'Ready for instant download'
                                : isAr
                                ? 'لم يتم توليد الهوية بعد'
                                : 'Generate in Brand Studio first'}
                            </div>
                          </div>
                          {activeTenantBrand && (
                            <button
                              type="button"
                              onClick={() =>
                                triggerTextDownload(
                                  `${activeTenantBrand.tenantSlug}-brand-guidelines.html`,
                                  buildBrandGuidelinesHtml(activeTenantBrand)
                                )
                              }
                              className="px-3 py-1.5 text-xs font-medium text-white rounded-lg"
                              style={{ backgroundColor: activeBrandColors.primary }}
                            >
                              {isAr ? 'تحميل' : 'Download'}
                            </button>
                          )}
                        </div>
                      )}

                      {activeClient.allowedModules.invoices && (
                        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {isAr ? 'حالة الفواتير والعقد' : 'Active Retainer & Billing'}
                            </div>
                            <div className="text-xs font-mono-tabular text-slate-500">
                              ${activeClient.monthlyRetainerUsd.toLocaleString()}/mo ·{' '}
                              {clientInvoices.length} {isAr ? 'فواتير' : 'invoices'}
                            </div>
                          </div>
                          <FileSpreadsheet className="w-5 h-5 text-slate-400" />
                        </div>
                      )}
                    </div>

                    {/* Deliverables awaiting client sign-off */}
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {isAr ? 'المخرجات بانتظار اعتمادك' : 'Deliverables Awaiting Your Sign-Off'}
                      </h4>
                      {clientDeliverables.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          {isAr ? 'كل المخرجات معتمدة.' : 'All deliverables are up to date.'}
                        </p>
                      ) : (
                        clientDeliverables.map((d) => (
                          <div
                            key={d.id}
                            className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div>
                              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                                {isAr ? d.titleAr : d.titleEn}
                              </div>
                              <div className="text-xs text-slate-500">{d.status.replace('_', ' ')}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                handleUpdateDeliverableStatus(d.id, 'approved');
                                onNotify(
                                  'success',
                                  isAr ? 'تم تسجيل اعتماد العميل بنجاح.' : 'Client approval recorded.'
                                );
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white rounded-lg"
                              style={{ backgroundColor: activeBrandColors.primary }}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{isAr ? 'اعتماد الآن' : 'Sign Off & Approve'}</span>
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
