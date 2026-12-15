import React, { useEffect, useRef, useState } from 'react';
import jsPDF from 'jspdf';
import {
  Camera,
  Download,
  FileSignature,
  FileText,
  Image as ImageIcon,
  Paperclip,
  ScanLine,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import type {
  ProposalRecord,
  RfpChatAttachment,
  RfpChatMessage,
  RfpSenderRole,
} from '../types/dealsMaps';
import { useActionGuard } from '../hooks/useActionGuard';

interface RfpChatCameraScannerProps {
  proposal: ProposalRecord;
  messages: RfpChatMessage[];
  uiLang: UiLanguage;
  defaultRole?: RfpSenderRole;
  defaultSenderName?: string;
  onMessagePosted: (msg: RfpChatMessage) => void;
  onOpenContractTab: (contractId?: number) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const RfpChatCameraScanner: React.FC<RfpChatCameraScannerProps> = ({
  proposal,
  messages,
  uiLang,
  defaultRole = 'eemp_agency',
  defaultSenderName,
  onMessagePosted,
  onOpenContractTab,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const { isBusy, runGuarded } = useActionGuard();

  const [senderRole, setSenderRole] = useState<RfpSenderRole>(defaultRole);
  const [senderName, setSenderName] = useState(
    defaultSenderName ||
      (defaultRole === 'client' ? proposal.clientName : 'EEMP Deal Strategist')
  );
  const [draftText, setDraftText] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<RfpChatAttachment[]>([]);

  // Live Camera & Document Scanner modal state
  const [captureMode, setCaptureMode] = useState<'camera' | 'scanner' | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [rawScanSource, setRawScanSource] = useState<string>('');
  const [scanFilter, setScanFilter] = useState<'high_contrast' | 'grayscale' | 'original'>(
    'high_contrast'
  );
  const [scanContrast, setScanContrast] = useState(1.45);
  const [processedScanUrl, setProcessedScanUrl] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scanFileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    if (senderRole === 'client') {
      setSenderName(proposal.clientName);
    } else if (senderRole === 'tenant_team') {
      setSenderName(`${proposal.tenantSlug === '_platform' ? 'EEMP' : proposal.tenantSlug} Account Desk`);
    } else {
      setSenderName(defaultSenderName || 'EEMP Deal Strategist');
    }
  }, [senderRole, proposal.clientName, proposal.tenantSlug, defaultSenderName]);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopCameraStream();
  }, []);

  const openCamera = async (mode: 'camera' | 'scanner') => {
    setCaptureMode(mode);
    setCameraError('');
    setRawScanSource('');
    setProcessedScanUrl('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setCameraError(
        isAr
          ? 'تعذر الوصول إلى الكاميرا المباشرة — يمكنك رفع صورة مستند مباشرة لمعالجتها بالماسح الضوئي.'
          : 'Live camera unavailable in this browser context — upload a photo below to scan & enhance it.'
      );
    }
  };

  const closeCaptureModal = () => {
    stopCameraStream();
    setCaptureMode(null);
    setRawScanSource('');
    setProcessedScanUrl('');
    setCameraError('');
  };

  // Run HTML5 Canvas Document Scanner Enhancement
  useEffect(() => {
    if (!rawScanSource || !scanCanvasRef.current) return;
    const img = new Image();
    img.onload = () => {
      const canvas = scanCanvasRef.current;
      if (!canvas) return;
      const maxDim = 1100;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      if (scanFilter !== 'original') {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imgData.data;
        const factor = scanContrast;
        for (let i = 0; i < data.length; i += 4) {
          const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          let v = (gray - 128) * factor + 138;
          if (scanFilter === 'high_contrast') {
            v = v > 152 ? 255 : v < 95 ? 18 : v;
          }
          const clamped = Math.max(0, Math.min(255, Math.round(v)));
          data[i] = clamped;
          data[i + 1] = clamped;
          data[i + 2] = clamped;
        }
        ctx.putImageData(imgData, 0, 0);
      }

      setProcessedScanUrl(canvas.toDataURL('image/jpeg', 0.88));
    };
    img.src = rawScanSource;
  }, [rawScanSource, scanFilter, scanContrast]);

  const snapFromLiveVideo = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);

    if (captureMode === 'camera') {
      setPendingAttachments((prev) => [
        ...prev,
        {
          id: `cam_${Date.now()}`,
          kind: 'camera',
          name: `Camera_Shot_${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.jpg`,
          mimeType: 'image/jpeg',
          sizeBytes: Math.round(dataUrl.length * 0.75),
          dataUrl,
        },
      ]);
      closeCaptureModal();
    } else {
      setRawScanSource(dataUrl);
      stopCameraStream();
    }
  };

  const attachScannedOutput = (asPdf: boolean) => {
    if (!processedScanUrl) return;
    if (asPdf) {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
      pdf.addImage(processedScanUrl, 'JPEG', 28, 28, 539, 760, undefined, 'FAST');
      const pdfDataUrl = pdf.output('datauristring');
      setPendingAttachments((prev) => [
        ...prev,
        {
          id: `scan_pdf_${Date.now()}`,
          kind: 'pdf',
          name: `Scanned_Doc_${proposal.proposalCode}.pdf`,
          mimeType: 'application/pdf',
          sizeBytes: Math.round(pdfDataUrl.length * 0.75),
          dataUrl: pdfDataUrl,
          scannedFilter: scanFilter,
        },
      ]);
    } else {
      setPendingAttachments((prev) => [
        ...prev,
        {
          id: `scan_img_${Date.now()}`,
          kind: 'scan',
          name: `Scanned_Page_${Date.now().toString().slice(-4)}.jpg`,
          mimeType: 'image/jpeg',
          sizeBytes: Math.round(processedScanUrl.length * 0.75),
          dataUrl: processedScanUrl,
          scannedFilter: scanFilter,
        },
      ]);
    }
    closeCaptureModal();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, toScanner = false) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 4.5 * 1024 * 1024) {
      onNotify('error', isAr ? 'الحد الأقصى للملف هو 4.5 ميجابايت.' : 'Max attachment size is 4.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      if (toScanner && file.type.startsWith('image/')) {
        setRawScanSource(dataUrl);
        stopCameraStream();
        return;
      }
      const isPdf = file.type === 'application/pdf';
      setPendingAttachments((prev) => [
        ...prev,
        {
          id: `file_${Date.now()}`,
          kind: isPdf ? 'pdf' : 'image',
          name: file.name,
          mimeType: file.type || (isPdf ? 'application/pdf' : 'image/jpeg'),
          sizeBytes: file.size,
          dataUrl,
        },
      ]);
    };
    reader.readAsDataURL(file);
  };

  const handleSendMessage = async () => {
    if (!draftText.trim() && pendingAttachments.length === 0) return;
    await runGuarded(`send_rfp_msg_${proposal.id}`, async () => {
      try {
        const res = await fetch(`/api/deals/proposals/${proposal.id}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            senderRole,
            senderName,
            body: draftText.trim(),
            attachments: pendingAttachments,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to send message.');
        onMessagePosted(data.message);
        setDraftText('');
        setPendingAttachments([]);
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Failed to send message.');
      }
    });
  };

  const handleAiSuggestReply = async () => {
    await runGuarded(`ai_suggest_${proposal.id}`, async () => {
      try {
        const res = await fetch(`/api/deals/proposals/${proposal.id}/ai-chat-assist`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lang: uiLang }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'AI assist failed.');
        if (data.suggestedReply) {
          setDraftText(data.suggestedReply);
        }
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'AI assist failed.');
      }
    });
  };

  return (
    <div className="eemp-light-card eemp-glass-surface rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
      {/* Chat Header */}
      <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
            {isAr
              ? `غرفة محادثة طلب العرض: ${proposal.proposalCode}`
              : `RFP Deal Room Chat · ${proposal.proposalCode}`}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isAr
              ? 'محادثة مباشرة تدعم ملفات PDF والصور والكاميرا والماسح الضوئي وربط العقود'
              : 'Live negotiation thread with PDF uploads, pictures, camera capture, document scanner & contracts'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={senderRole}
            onChange={(e) => setSenderRole(e.target.value as RfpSenderRole)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
          >
            <option value="eemp_agency">{isAr ? 'تحدث كـ: وكالة EEMP' : 'Speak as: EEMP Agency'}</option>
            <option value="tenant_team">{isAr ? 'تحدث كـ: فريق المنشأة' : 'Speak as: Tenant Team'}</option>
            <option value="client">{isAr ? 'تحدث كـ: العميل' : 'Speak as: Client'}</option>
          </select>

          <button
            type="button"
            onClick={handleAiSuggestReply}
            disabled={isBusy(`ai_suggest_${proposal.id}`)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-teal-500/40 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 transition-colors disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {isBusy(`ai_suggest_${proposal.id}`)
                ? isAr
                  ? 'جاري الاقتراح...'
                  : 'Drafting...'
                : isAr
                ? 'اقتراح رد ذكي (AI)'
                : 'AI Smart Reply'}
            </span>
          </button>
        </div>
      </div>

      {/* Messages Timeline */}
      <div className="p-5 space-y-3.5 max-h-[430px] overflow-y-auto bg-slate-50/60 dark:bg-slate-950/40">
        {messages.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">
            {isAr
              ? 'ابدأ المحادثة حول العرض أو أرفق ملفات PDF أو امسح مستنداً ضوئياً.'
              : 'Start collaborating on this RFP — upload PDFs, snap photos, or scan signed pages.'}
          </p>
        ) : (
          messages.map((m) => {
            const isClient = m.senderRole === 'client';
            const isSystem = m.senderRole === 'system';
            return (
              <div
                key={m.id}
                className={`flex flex-col ${
                  isSystem ? 'items-center' : isClient ? 'items-start' : 'items-end'
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-xs border ${
                    isSystem
                      ? 'bg-teal-50/70 dark:bg-teal-950/40 border-teal-200/80 dark:border-teal-800/70 text-teal-900 dark:text-teal-100 text-center'
                      : isClient
                      ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100'
                      : 'bg-slate-900 dark:bg-teal-900/50 border-slate-800 dark:border-teal-700/60 text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4 mb-1 opacity-75 text-[11px]">
                    <span className="font-semibold">{m.senderName}</span>
                    <span className="font-mono-tabular">
                      {new Date(m.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">{m.body}</p>

                  {m.attachments.length > 0 && (
                    <div className="mt-2.5 space-y-2">
                      {m.attachments.map((att) => (
                        <div
                          key={att.id}
                          className="rounded-lg border border-slate-200/40 dark:border-slate-700/70 bg-black/5 dark:bg-black/25 p-2.5"
                        >
                          {att.kind === 'contract' ? (
                            <button
                              type="button"
                              onClick={() => onOpenContractTab(att.contractId)}
                              className="w-full flex items-center justify-between gap-3 text-start hover:underline"
                            >
                              <span className="inline-flex items-center gap-2 font-semibold">
                                <FileSignature className="w-4 h-4 text-teal-500 shrink-0" />
                                <span>{att.name}</span>
                              </span>
                              <span className="text-[11px] font-semibold text-teal-500 shrink-0">
                                {isAr ? 'فتح وتوقيع العقد' : 'Open & Sign'}
                              </span>
                            </button>
                          ) : att.kind === 'pdf' ? (
                            <div className="flex items-center justify-between gap-3">
                              <span className="inline-flex items-center gap-2 truncate">
                                <FileText className="w-4 h-4 text-rose-400 shrink-0" />
                                <span className="truncate font-medium">{att.name}</span>
                              </span>
                              {att.dataUrl && (
                                <a
                                  href={att.dataUrl}
                                  download={att.name}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-400 hover:underline shrink-0"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>{isAr ? 'تحميل PDF' : 'Download PDF'}</span>
                                </a>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              {att.dataUrl && (
                                <img
                                  src={att.dataUrl}
                                  alt={att.name}
                                  referrerPolicy="no-referrer"
                                  className="max-h-48 rounded-md object-contain bg-slate-950/30"
                                />
                              )}
                              <div className="flex items-center justify-between gap-2 text-[11px] opacity-80">
                                <span className="truncate">{att.name}</span>
                                {att.dataUrl && (
                                  <a
                                    href={att.dataUrl}
                                    download={att.name}
                                    className="inline-flex items-center gap-1 hover:underline shrink-0"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>{isAr ? 'حفظ' : 'Save'}</span>
                                  </a>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Pending Attachments Preview */}
      {pendingAttachments.length > 0 && (
        <div className="px-5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-950/60 flex flex-wrap gap-2">
          {pendingAttachments.map((att) => (
            <div
              key={att.id}
              className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            >
              {att.kind === 'pdf' ? (
                <FileText className="w-3.5 h-3.5 text-rose-500" />
              ) : att.kind === 'scan' ? (
                <ScanLine className="w-3.5 h-3.5 text-teal-600" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5 text-sky-500" />
              )}
              <span className="max-w-[160px] truncate text-slate-800 dark:text-slate-100">
                {att.name}
              </span>
              <button
                type="button"
                onClick={() =>
                  setPendingAttachments((prev) => prev.filter((item) => item.id !== att.id))
                }
                className="text-slate-400 hover:text-rose-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Composer Bar */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            onChange={(e) => handleFileUpload(e, false)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Paperclip className="w-3.5 h-3.5" />
            <span>{isAr ? 'رفع PDF / صورة' : 'PDF / Picture'}</span>
          </button>

          <button
            type="button"
            onClick={() => void openCamera('camera')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{isAr ? 'كاميرا مباشرة' : 'Live Camera'}</span>
          </button>

          <button
            type="button"
            onClick={() => void openCamera('scanner')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-teal-500/40 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors"
          >
            <ScanLine className="w-3.5 h-3.5" />
            <span>{isAr ? 'ماسح المستندات الضوئي' : 'Document Scanner'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenContractTab()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors ms-auto"
          >
            <FileSignature className="w-3.5 h-3.5 text-teal-600" />
            <span>{isAr ? 'إرفاق / توقيع عقد' : 'Attach / Sign Contract'}</span>
          </button>
        </div>

        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSendMessage();
              }
            }}
            placeholder={
              isAr
                ? 'اكتب ردك على طلب العرض أو ملاحظات التفاوض...'
                : 'Type your RFP message, negotiation note, or approval comment...'
            }
            className="flex-1 px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 resize-none focus:outline-none focus:ring-2 focus:ring-teal-500/40"
          />
          <button
            type="button"
            onClick={() => void handleSendMessage()}
            disabled={isBusy(`send_rfp_msg_${proposal.id}`)}
            className="inline-flex items-center gap-1.5 px-4 py-3 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors disabled:opacity-50 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{isAr ? 'إرسال' : 'Send'}</span>
          </button>
        </div>
      </div>

      {/* Live Camera & Document Scanner Modal */}
      {captureMode && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {captureMode === 'scanner' ? (
                  <ScanLine className="w-4 h-4 text-teal-600" />
                ) : (
                  <Camera className="w-4 h-4 text-teal-600" />
                )}
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                  {captureMode === 'scanner'
                    ? isAr
                      ? 'الماسح الضوئي الذكي للمستندات (تحسين تباين وتصدير PDF)'
                      : 'Smart Document Scanner (Auto-Contrast & PDF Export)'
                    : isAr
                    ? 'التقاط صورة مباشرة عبر الكاميرا'
                    : 'Live Camera Capture'}
                </h4>
              </div>
              <button
                type="button"
                onClick={closeCaptureModal}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {!rawScanSource ? (
                <>
                  {cameraError ? (
                    <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                      {cameraError}
                    </div>
                  ) : (
                    <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-800">
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />
                      {captureMode === 'scanner' && (
                        <div className="pointer-events-none absolute inset-6 border-2 border-dashed border-teal-400/80 rounded-lg" />
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <input
                        ref={scanFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => handleFileUpload(e, captureMode === 'scanner')}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => scanFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>
                          {isAr ? 'أو اختر صورة من الجهاز للمسح' : 'Or Pick Image from Device'}
                        </span>
                      </button>
                    </div>

                    {!cameraError && (
                      <button
                        type="button"
                        onClick={snapFromLiveVideo}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>
                          {captureMode === 'scanner'
                            ? isAr
                              ? 'التقاط الصفحة للمعالجة'
                              : 'Capture Page to Scan'
                            : isAr
                            ? 'التقاط وإرفاق بالمحادثة'
                            : 'Snap & Attach'}
                        </span>
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  <canvas ref={scanCanvasRef} className="hidden" />
                  <div className="max-h-72 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
                    {processedScanUrl && (
                      <img
                        src={processedScanUrl}
                        alt="Scanned preview"
                        referrerPolicy="no-referrer"
                        className="max-h-72 object-contain"
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { id: 'high_contrast', labelEn: 'Crisp B&W Scan', labelAr: 'مسح أبيض وأسود' },
                          { id: 'grayscale', labelEn: 'Grayscale', labelAr: 'رمادي نقي' },
                          { id: 'original', labelEn: 'Original Color', labelAr: 'ألوان أصلية' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setScanFilter(f.id)}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                            scanFilter === f.id
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {isAr ? f.labelAr : f.labelEn}
                        </button>
                      ))}
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <span>{isAr ? 'التباين' : 'Contrast'}</span>
                      <input
                        type="range"
                        min={1}
                        max={2.4}
                        step={0.1}
                        value={scanContrast}
                        onChange={(e) => setScanContrast(Number(e.target.value))}
                        className="w-24 accent-teal-600"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setRawScanSource('')}
                      className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                    >
                      {isAr ? 'إعادة الالتقاط' : 'Retake'}
                    </button>
                    <button
                      type="button"
                      onClick={() => attachScannedOutput(false)}
                      className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                    >
                      {isAr ? 'إرفاق كصورة ممسوحة' : 'Attach Scanned Image'}
                    </button>
                    <button
                      type="button"
                      onClick={() => attachScannedOutput(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تحويل وإرفاق كملف PDF' : 'Convert & Attach as PDF'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
