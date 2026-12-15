import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eraser,
  FileSignature,
  PenTool,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import type { BrandedFeedbackState } from '../types/platformOps';
import type { ContractClause, ContractRecord, ProposalRecord } from '../types/dealsMaps';
import { useActionGuard } from '../hooks/useActionGuard';
import { exportSignedContractToPdf } from '../utils/proposalContractExport';

interface ContractEsignStudioProps {
  proposal: ProposalRecord;
  contracts: ContractRecord[];
  activeContractId?: number | null;
  agencyBrandName: string;
  brandPrimaryHex?: string;
  uiLang: UiLanguage;
  onContractChanged: (contract: ContractRecord, refreshNeeded?: boolean) => void;
  onFeedback: (state: BrandedFeedbackState | null) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const ContractEsignStudio: React.FC<ContractEsignStudioProps> = ({
  proposal,
  contracts,
  activeContractId,
  agencyBrandName,
  brandPrimaryHex = '#0f766e',
  uiLang,
  onContractChanged,
  onFeedback,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const { isBusy, runGuarded } = useActionGuard();

  const [selectedId, setSelectedId] = useState<number | null>(
    activeContractId || contracts[0]?.id || null
  );

  useEffect(() => {
    if (activeContractId) {
      setSelectedId(activeContractId);
    } else if (contracts.length > 0 && !contracts.some((c) => c.id === selectedId)) {
      setSelectedId(contracts[0].id);
    }
  }, [activeContractId, contracts, selectedId]);

  const activeContract = contracts.find((c) => c.id === selectedId) || contracts[0] || null;

  // AI Generator options
  const [contractType, setContractType] = useState('Master Marketing & Media Services Agreement');
  const [jurisdiction, setJurisdiction] = useState(
    'International Commercial Arbitration / GCC & Yemen'
  );
  const [specialTermsInput, setSpecialTermsInput] = useState('');

  // Editable clauses state
  const [editableClauses, setEditableClauses] = useState<ContractClause[]>([]);
  const [editableSpecialTerms, setEditableSpecialTerms] = useState('');

  useEffect(() => {
    if (activeContract) {
      setEditableClauses(activeContract.clauses);
      setEditableSpecialTerms(activeContract.specialTerms);
    }
  }, [activeContract]);

  // Dual-Party E-Signature Pad
  const [signParty, setSignParty] = useState<'agency' | 'client'>('agency');
  const [signerName, setSignerName] = useState('');
  const [signerTitle, setSignerTitle] = useState('');
  const [hasDrawn, setHasDrawn] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    if (signParty === 'client') {
      setSignerName(proposal.clientName);
      setSignerTitle('Authorized Client Signatory');
    } else {
      setSignerName(`${agencyBrandName} Executive Director`);
      setSignerTitle('Managing Partner / Agency Signatory');
    }
  }, [signParty, proposal.clientName, agencyBrandName]);

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPointerPos(e);
    drawingRef.current = true;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPointerPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasDrawn(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const renderTypedSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas || !signerName.trim()) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'italic 30px Georgia, serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(signerName.trim(), 22, canvas.height / 2);
    ctx.strokeStyle = '#0f766e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(20, canvas.height / 2 + 20);
    ctx.lineTo(Math.min(canvas.width - 20, 40 + signerName.length * 14), canvas.height / 2 + 16);
    ctx.stroke();
    setHasDrawn(true);
  };

  const handleAiGenerateContract = async () => {
    await runGuarded(`ai_gen_contract_${proposal.id}`, async () => {
      onFeedback({
        visible: true,
        phase: 'processing',
        titleEn: 'AI Drafting Custom Bilingual Contract',
        titleAr: 'الذكاء الاصطناعي يصوغ عقداً مخصصاً ثنائي اللغة',
        detailEn: `Aligning clauses with ${proposal.proposalCode}, line items, and RFP chat terms...`,
        detailAr: `مواءمة البنود مع العرض ${proposal.proposalCode} وجدول الأسعار وملاحظات المحادثة...`,
        progress: 62,
      });
      try {
        const res = await fetch('/api/deals/contracts/ai-generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            proposalId: proposal.id,
            contractType,
            jurisdiction,
            specialTerms: specialTermsInput,
            agencyName: agencyBrandName,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Contract generation failed.');
        onContractChanged(data.contract, true);
        setSelectedId(data.contract.id);
        onFeedback(null);
        onNotify(
          'success',
          isAr
            ? `تم إنشاء العقد ${data.contract.contractCode} وإرفاقه تلقائياً بمحادثة طلب العرض.`
            : `Contract ${data.contract.contractCode} generated & attached to the RFP Chat room.`
        );
      } catch (err) {
        onFeedback(null);
        onNotify('error', err instanceof Error ? err.message : 'Contract generation failed.');
      }
    });
  };

  const handleSaveClauses = async () => {
    if (!activeContract) return;
    await runGuarded(`save_contract_${activeContract.id}`, async () => {
      try {
        const res = await fetch(`/api/deals/contracts/${activeContract.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clauses: editableClauses,
            specialTerms: editableSpecialTerms,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save clauses.');
        onContractChanged(data.contract, false);
        onNotify('success', isAr ? 'تم حفظ تعديلات العقد بنجاح.' : 'Contract clauses updated.');
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Failed to save clauses.');
      }
    });
  };

  const handleSignContract = async () => {
    if (!activeContract) return;
    if (!signerName.trim()) {
      onNotify('error', isAr ? 'يرجى إدخال اسم الموقع الكامل.' : 'Signer full name is required.');
      return;
    }
    if (!hasDrawn || !canvasRef.current) {
      onNotify(
        'error',
        isAr ? 'يرجى رسم التوقيع أو توليد التوقيع النصي أولاً.' : 'Please draw or generate your signature first.'
      );
      return;
    }

    const signatureDataUrl = canvasRef.current.toDataURL('image/png');
    await runGuarded(`sign_contract_${activeContract.id}_${signParty}`, async () => {
      onFeedback({
        visible: true,
        phase: 'saving',
        titleEn: 'Sealing Digital E-Signature',
        titleAr: 'توثيق وختم التوقيع الإلكتروني',
        detailEn: 'Computing SHA-256 integrity seal and posting certificate to RFP chat...',
        detailAr: 'إنشاء ختم SHA-256 الرقمي وإرفاق شهادة التوقيع بغرفة المحادثة...',
        progress: 80,
      });
      try {
        const res = await fetch(`/api/deals/contracts/${activeContract.id}/sign`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            party: signParty,
            signerName: signerName.trim(),
            signerTitle: signerTitle.trim(),
            signatureDataUrl,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to sign contract.');
        onContractChanged(data.contract, true);
        clearCanvas();
        onFeedback(null);
        onNotify(
          'success',
          isAr
            ? 'تم اعتماد التوقيع الإلكتروني وتحديث حالة العقد في غرفة المحادثة.'
            : 'Digital signature sealed & posted to the RFP Deal Room.'
        );
      } catch (err) {
        onFeedback(null);
        onNotify('error', err instanceof Error ? err.message : 'Signing failed.');
      }
    });
  };

  const handleDownloadPdf = async () => {
    if (!activeContract) return;
    await runGuarded(`pdf_contract_${activeContract.id}`, async () => {
      const file = await exportSignedContractToPdf(
        activeContract,
        proposal,
        agencyBrandName,
        brandPrimaryHex
      );
      onNotify('success', isAr ? `تم تنزيل العقد: ${file}` : `Contract exported: ${file}`);
    });
  };

  return (
    <div className="space-y-5">
      {/* AI Contract Generator Card */}
      <div className="eemp-light-card eemp-glass-surface rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <FileSignature className="w-4 h-4 text-teal-600" />
              <span>
                {isAr
                  ? 'مولد العقود الذكي المخصص (مرتبط بطلب العرض والمحادثة)'
                  : 'AI Custom Contract Generator (Linked to RFP & In-App Chat)'}
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isAr
                ? 'يصوغ الذكاء الاصطناعي عقداً ثنائي اللغة مخصصاً ببنود الدفع والملكية الفكرية ويُرفقه تلقائياً في محادثة العميل للتوقيع الإلكتروني.'
                : 'Generates a bespoke bilingual contract from your quotation & RFP chat notes, auto-attaches it to the chat room, and seals dual-party e-signatures.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleAiGenerateContract()}
            disabled={isBusy(`ai_gen_contract_${proposal.id}`)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {isBusy(`ai_gen_contract_${proposal.id}`)
                ? isAr
                  ? 'جاري الصياغة...'
                  : 'Generating...'
                : isAr
                ? 'إنشاء عقد مخصص بالذكاء الاصطناعي'
                : 'Generate Custom AI Contract'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isAr ? 'نوع العقد' : 'Contract Template'}
            </label>
            <select
              value={contractType}
              onChange={(e) => setContractType(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            >
              <option value="Master Marketing & Media Services Agreement">
                Master Marketing & Media Services Agreement
              </option>
              <option value="Performance Ads & Growth Retainer Contract">
                Performance Ads & Growth Retainer Contract
              </option>
              <option value="Brand Identity & Creative Production Agreement">
                Brand Identity & Creative Production Agreement
              </option>
              <option value="SaaS White-Label Tenant License Agreement">
                SaaS White-Label Tenant License Agreement
              </option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isAr ? 'الاختصاص القانوني' : 'Governing Jurisdiction'}
            </label>
            <input
              type="text"
              value={jurisdiction}
              onChange={(e) => setJurisdiction(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isAr ? 'شروط خاصة أو بنود إضافية' : 'Special Commercial Clauses'}
            </label>
            <input
              type="text"
              value={specialTermsInput}
              onChange={(e) => setSpecialTermsInput(e.target.value)}
              placeholder={
                isAr ? 'مثال: تقارير KPI أسبوعية + نقل كامل لحقوق المصدر' : 'e.g., Weekly KPI reporting + full source ownership'
              }
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* Contract Selector & Active Document */}
      {activeContract ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Clauses & Editor */}
          <div className="lg:col-span-7 eemp-light-card eemp-glass-surface rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-[11px] font-mono-tabular font-semibold text-teal-700 dark:text-teal-300">
                  {activeContract.contractCode} · {activeContract.status.replace('_', ' ').toUpperCase()}
                </p>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                  {isAr && activeContract.titleAr ? activeContract.titleAr : activeContract.titleEn}
                </h4>
              </div>

              <div className="flex items-center gap-2">
                {contracts.length > 1 && (
                  <select
                    value={activeContract.id}
                    onChange={(e) => setSelectedId(Number(e.target.value))}
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    {contracts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.contractCode}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => void handleSaveClauses()}
                  disabled={isBusy(`save_contract_${activeContract.id}`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isAr ? 'حفظ البنود' : 'Save Clauses'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadPdf()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isAr ? 'PDF العقد' : 'Contract PDF'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-3 max-h-[460px] overflow-y-auto pe-1">
              {editableClauses.map((clause, idx) => (
                <div
                  key={clause.id}
                  className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={isAr && clause.headingAr ? clause.headingAr : clause.headingEn}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditableClauses((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? isAr
                                ? { ...item, headingAr: val }
                                : { ...item, headingEn: val }
                              : item
                          )
                        );
                      }}
                      className="flex-1 text-xs font-bold bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditableClauses((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={isAr && clause.bodyAr ? clause.bodyAr : clause.bodyEn}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditableClauses((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? isAr
                              ? { ...item, bodyAr: val }
                              : { ...item, bodyEn: val }
                            : item
                        )
                      );
                    }}
                    className="w-full text-xs leading-relaxed bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 text-slate-700 dark:text-slate-300"
                  />
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                setEditableClauses((prev) => [
                  ...prev,
                  {
                    id: `cl_custom_${Date.now()}`,
                    number: String(prev.length + 1),
                    headingEn: 'Additional Custom Clause',
                    headingAr: 'بند مخصص إضافي',
                    bodyEn: 'Enter custom commercial terms here.',
                    bodyAr: 'أدخل تفاصيل البند الإضافي هنا.',
                  },
                ])
              }
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'إضافة بند جديد' : 'Add Custom Clause'}</span>
            </button>
          </div>

          {/* Dual-Party E-Signature Desk */}
          <div className="lg:col-span-5 eemp-light-card eemp-glass-surface rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                <PenTool className="w-4 h-4 text-teal-600" />
                <span>{isAr ? 'منصة التوقيع الإلكتروني المزدوج' : 'Dual-Party E-Signature Desk'}</span>
              </h4>
              {activeContract.status === 'fully_signed' && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{isAr ? 'موثق وموقع' : 'Fully Executed'}</span>
                </span>
              )}
            </div>

            {/* Signature Status Cards */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-500">
                  {isAr ? 'الطرف الأول (الوكالة / المنشأة)' : 'Agency / Tenant Party'}
                </p>
                {activeContract.agencySignatureDataUrl ? (
                  <>
                    <img
                      src={activeContract.agencySignatureDataUrl}
                      alt="Agency signature"
                      referrerPolicy="no-referrer"
                      className="h-12 w-full object-contain bg-white rounded border border-slate-200 p-1"
                    />
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 truncate flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      <span>{activeContract.agencySignerName}</span>
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-amber-600 dark:text-amber-400 py-3">
                    {isAr ? 'بانتظار التوقيع' : 'Awaiting signature'}
                  </p>
                )}
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-500">
                  {isAr ? 'الطرف الثاني (العميل)' : 'Client Authorized Party'}
                </p>
                {activeContract.clientSignatureDataUrl ? (
                  <>
                    <img
                      src={activeContract.clientSignatureDataUrl}
                      alt="Client signature"
                      referrerPolicy="no-referrer"
                      className="h-12 w-full object-contain bg-white rounded border border-slate-200 p-1"
                    />
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 truncate flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      <span>{activeContract.clientSignerName}</span>
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-amber-600 dark:text-amber-400 py-3">
                    {isAr ? 'بانتظار توقيع العميل' : 'Awaiting client'}
                  </p>
                )}
              </div>
            </div>

            {/* Active Party Sign Form */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSignParty('agency')}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                  signParty === 'agency'
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {isAr ? 'توقيع الوكالة / المنشأة' : 'Sign as Agency / Tenant'}
              </button>
              <button
                type="button"
                onClick={() => setSignParty('client')}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                  signParty === 'client'
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {isAr ? 'توقيع العميل' : 'Sign as Client'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                placeholder={isAr ? 'الاسم الكامل للموقع' : 'Authorized Signer Full Name'}
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={signerTitle}
                onChange={(e) => setSignerTitle(e.target.value)}
                placeholder={isAr ? 'الصفة الوظيفية' : 'Title / Role'}
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            {/* HTML5 Signature Canvas */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  {isAr ? 'ارسم توقيعك بالماوس أو اللمس أدناه' : 'Draw signature below (mouse or touch)'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={renderTypedSignature}
                    className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-300 font-semibold hover:underline"
                  >
                    <Type className="w-3 h-3" />
                    <span>{isAr ? 'توقيع نصي' : 'Typed Script'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={clearCanvas}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-500"
                  >
                    <Eraser className="w-3 h-3" />
                    <span>{isAr ? 'مسح' : 'Clear'}</span>
                  </button>
                </div>
              </div>
              <canvas
                ref={canvasRef}
                width={420}
                height={130}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="w-full h-[130px] rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white touch-none cursor-crosshair"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleSignContract()}
              disabled={isBusy(`sign_contract_${activeContract.id}_${signParty}`)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {isAr
                  ? 'اعتماد وختم التوقيع الإلكتروني (SHA-256)'
                  : 'Apply & Seal Digital E-Signature (SHA-256)'}
              </span>
            </button>

            {activeContract.verificationHash && (
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-[11px] text-emerald-900 dark:text-emerald-200 break-all font-mono-tabular">
                <span className="font-bold">SHA-256 Seal:</span> {activeContract.verificationHash}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-xs text-slate-500">
          {isAr
            ? 'لا يوجد عقد مرتبط بهذا العرض بعد — اضغط "إنشاء عقد مخصص بالذكاء الاصطناعي" أعلاه لتوليد العقد وربطه فوراً بغرفة المحادثة.'
            : 'No contract attached to this proposal yet — click "Generate Custom AI Contract" above to draft & link one to the RFP chat room.'}
        </div>
      )}
    </div>
  );
};
