import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  Copy,
  FileText,
  Link2,
  Lock,
  Mail,
  Mic,
  MessageCircle,
  Paperclip,
  Printer,
  RefreshCw,
  Reply,
  Send,
  Share2,
  Square,
  X,
} from 'lucide-react';

type Lang = 'ar' | 'en';
type Notify = (type: 'success' | 'error', msg: string) => void;
type Hdrs = Record<string, string>;

const withTenant = (url: string, tenantSlug: string) =>
  `${url}${url.includes('?') ? '&' : '?'}tenantSlug=${encodeURIComponent(tenantSlug)}`;

const jsonHeaders = (h: Hdrs, tenantSlug: string): Hdrs => ({
  'Content-Type': 'application/json',
  'X-Tenant-Slug': tenantSlug,
  ...h,
});

/* ------------------------------------------------------------------ Bell */

export interface CommsNotification {
  id: number;
  kind: string;
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
  deepLink: string;
  refType: string;
  refId: string;
  threadId: string;
  customerId: string;
  isRead: boolean;
  createdAt: string | null;
}

export function NotificationBell(props: {
  lang: Lang;
  tenantSlug: string;
  headers: Hdrs;
  enabled?: boolean;
  onOpenNotification: (n: CommsNotification) => void;
}) {
  const { lang, tenantSlug, headers, enabled = true, onOpenNotification } = props;
  const isAr = lang === 'ar';
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<CommsNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const headersRef = useRef(headers);
  headersRef.current = headers;
  const deniedRef = useRef(false);

  const load = useCallback(async () => {
    if (!enabled || !tenantSlug || deniedRef.current) return;
    try {
      const res = await fetch(withTenant('/api/notifications?limit=30', tenantSlug), {
        headers: { 'X-Tenant-Slug': tenantSlug, ...headersRef.current },
      });
      if (res.status === 401 || res.status === 403) {
        deniedRef.current = true;
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setItems(Array.isArray(data.notifications) ? data.notifications : []);
      setUnread(Number(data.unread || 0));
    } catch {
      /* offline */
    }
  }, [enabled, tenantSlug]);

  useEffect(() => {
    if (!enabled) return undefined;
    void load();
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      const delay = document.hidden ? 30000 : open ? 5000 : 15000;
      timer = window.setTimeout(async () => {
        await load();
        schedule();
      }, delay);
    };
    schedule();
    const onVis = () => {
      if (!document.hidden) void load();
      schedule();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [enabled, load, open]);

  const markRead = async (body: Record<string, unknown>) => {
    await fetch('/api/notifications/read', {
      method: 'POST',
      headers: jsonHeaders(headersRef.current, tenantSlug),
      body: JSON.stringify({ tenantSlug, ...body }),
    }).catch(() => undefined);
    await load();
  };

  if (!enabled) return null;
  return (
    <div className="relative" dir={isAr ? 'rtl' : 'ltr'}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={isAr ? 'مركز الإشعارات' : 'Notification center'}
        className="relative inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
      >
        <Bell className="w-4 h-4" />
        {unread > 0 && (
          <span className="absolute -top-1.5 -end-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute z-50 mt-2 end-0 w-[min(92vw,22rem)] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-slate-800">
            <span className="text-xs font-bold text-slate-900 dark:text-white">
              {isAr ? 'الإشعارات' : 'Notifications'} ({unread})
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void markRead({ all: true })}
                disabled={unread === 0}
                className="inline-flex items-center gap-1 text-[11px] text-teal-700 dark:text-teal-300 disabled:opacity-40"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {isAr ? 'تحديد الكل كمقروء' : 'Mark all read'}
              </button>
              <button type="button" onClick={() => setOpen(false)} aria-label="close" className="p-1 text-slate-500">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {items.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">{isAr ? 'لا توجد إشعارات.' : 'No notifications yet.'}</p>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={async () => {
                    if (!n.isRead) await markRead({ ids: [n.id] });
                    setOpen(false);
                    onOpenNotification(n);
                  }}
                  className={`w-full text-start px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                    n.isRead ? '' : 'bg-teal-50/60 dark:bg-teal-950/30'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {!n.isRead && <span className="mt-1.5 w-2 h-2 rounded-full bg-teal-600 shrink-0" />}
                    <div className="min-w-0 flex-1">
                      <div dir="auto" className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {isAr ? n.titleAr || n.titleEn : n.titleEn || n.titleAr}
                      </div>
                      <div dir="auto" className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                        {isAr ? n.bodyAr || n.bodyEn : n.bodyEn || n.bodyAr}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {n.createdAt ? new Date(n.createdAt).toLocaleString() : ''}
                      </div>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- Share */

export function ShareMenu(props: {
  lang: Lang;
  tenantSlug: string;
  headers: Hdrs;
  refType: 'rfp' | 'thread' | 'offer' | 'contract' | 'deliverable' | 'invoice';
  refId?: string;
  threadId?: string;
  customerId?: string;
  summary?: string;
  extra?: Record<string, string>;
  onNotify: Notify;
  compact?: boolean;
}) {
  const { lang, tenantSlug, headers, refType, refId = '', threadId = '', customerId = '', summary = '', onNotify } = props;
  const isAr = lang === 'ar';
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const build = async (sendEmail = false) => {
    const res = await fetch('/api/comms/share', {
      method: 'POST',
      headers: jsonHeaders(headers, tenantSlug),
      body: JSON.stringify({ tenantSlug, refType, refId, threadId, customerId, summary, sendEmail, ...(props.extra || {}) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || data.error || 'Share failed');
    return data as {
      deepLink: string;
      whatsappUrl: string;
      mailtoUrl: string;
      emailQueued: boolean;
      smtpConfigured: boolean;
    };
  };

  const run = async (kind: 'wa' | 'mail' | 'copy' | 'print') => {
    setBusy(true);
    try {
      if (kind === 'print') {
        const qs = new URLSearchParams({ refType, refId, threadId, customerId, lang, tenantSlug });
        const res = await fetch(`/api/comms/summary?${qs.toString()}`, { headers: { 'X-Tenant-Slug': tenantSlug, ...headers } });
        if (!res.ok) throw new Error(isAr ? 'تعذر تجهيز الملخص' : 'Could not build summary');
        const html = await res.text();
        const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
        const w = window.open(url, '_blank', 'noopener,noreferrer');
        if (!w) onNotify('error', isAr ? 'اسمح بالنوافذ المنبثقة للطباعة.' : 'Allow pop-ups to print.');
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else {
        const d = await build(kind === 'mail');
        if (kind === 'wa' && /^https:\/\//i.test(String(d.whatsappUrl || ''))) {
          window.open(d.whatsappUrl, '_blank', 'noopener,noreferrer');
        }
        if (kind === 'mail') {
          if (!d.emailQueued) window.location.href = d.mailtoUrl;
          onNotify(
            'success',
            d.emailQueued
              ? isAr ? 'تم إدراج البريد في طابور الإرسال.' : 'Email queued for delivery.'
              : isAr ? 'تم فتح تطبيق البريد (SMTP غير مفعّل).' : 'Opened your mail app (SMTP not configured).'
          );
        }
        if (kind === 'copy') {
          try {
            await navigator.clipboard.writeText(d.deepLink);
            onNotify('success', isAr ? 'تم نسخ الرابط المباشر.' : 'Direct link copied.');
          } catch {
            onNotify('error', isAr ? `تعذر النسخ التلقائي — الرابط: ${d.deepLink}` : `Clipboard unavailable — link: ${d.deepLink}`);
          }
        }
      }
      setOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Share failed');
    } finally {
      setBusy(false);
    }
  };

  const item = 'w-full flex items-center gap-2 px-3 py-2 text-xs text-start hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50';
  return (
    <div className="relative inline-block" dir={isAr ? 'rtl' : 'ltr'}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
      >
        <Share2 className="w-3.5 h-3.5" />
        {!props.compact && <span>{isAr ? 'مشاركة / إرسال خارجي' : 'Share / Send externally'}</span>}
      </button>
      {open && (
        <div className="absolute z-40 mt-1 end-0 w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
          <button type="button" disabled={busy} className={item} onClick={() => void run('wa')}>
            <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
            {isAr ? 'مشاركة عبر واتساب' : 'Share via WhatsApp'}
          </button>
          <button type="button" disabled={busy} className={item} onClick={() => void run('mail')}>
            <Mail className="w-3.5 h-3.5 text-sky-600" />
            {isAr ? 'إرسال بالبريد' : 'Send by email'}
          </button>
          <button type="button" disabled={busy} className={item} onClick={() => void run('copy')}>
            <Link2 className="w-3.5 h-3.5 text-indigo-600" />
            {isAr ? 'نسخ الرابط المباشر' : 'Copy direct link'}
          </button>
          <button type="button" disabled={busy} className={item} onClick={() => void run('print')}>
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            {isAr ? 'تنزيل / طباعة الملخص' : 'Download / Print summary'}
          </button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Chat */

export interface CommsMessage {
  id: number;
  senderRole: string;
  senderName: string;
  senderBadge: 'client' | 'agency';
  body: string;
  createdAt: string;
  status: 'sent' | 'delivered' | 'read';
  isInternal: boolean;
  refType: string;
  refId: string;
  replyToId: number | null;
  attachments: Array<{ id: string; name: string; mimeType: string; kind?: string; url?: string; dataUrl?: string }>;
}

interface QuickReply {
  id: string;
  labelAr: string;
  labelEn: string;
  bodyAr: string;
  bodyEn: string;
}

const fileToDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(new Error('read failed'));
    r.readAsDataURL(file);
  });

export function CommsChatPanel(props: {
  lang: Lang;
  viewer: 'client' | 'agency';
  tenantSlug: string;
  headers: Hdrs;
  customerId: string;
  threadId?: string;
  requestId?: string;
  contactName?: string;
  onNotify: Notify;
  onUnreadChange?: (n: number) => void;
  onActivity?: () => void;
  maxHeightClass?: string;
}) {
  const { lang, viewer, tenantSlug, headers, customerId, threadId = '', requestId = '', contactName = '', onNotify } = props;
  const isAr = lang === 'ar';
  const isAgency = viewer === 'agency';
  const effThread = threadId || requestId || (customerId ? `GEN-${customerId}` : '');
  const [messages, setMessages] = useState<CommsMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [internal, setInternal] = useState(false);
  const [replyTo, setReplyTo] = useState<CommsMessage | null>(null);
  const [refType, setRefType] = useState('');
  const [refId, setRefId] = useState('');
  const [files, setFiles] = useState<Array<{ name: string; dataUrl: string; mimeType: string }>>([]);
  const [recording, setRecording] = useState(false);
  const [templates, setTemplates] = useState<QuickReply[]>([]);
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const recRef = useRef<MediaRecorder | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const sigRef = useRef('');
  const hdrRef = useRef(headers);
  hdrRef.current = headers;
  const cbRef = useRef({ onUnreadChange: props.onUnreadChange, onActivity: props.onActivity });
  cbRef.current = { onUnreadChange: props.onUnreadChange, onActivity: props.onActivity };

  const fetchMessages = useCallback(
    async (manual = false) => {
      if (!customerId && !isAgency) {
        // client without a linked customer yet: first message auto-creates one
      }
      if (!customerId && isAgency) return;
      if (manual) setRefreshing(true);
      try {
        const qs = new URLSearchParams({ tenantSlug });
        if (customerId) qs.set('customerId', customerId);
        if (effThread) qs.set('threadId', effThread);
        const res = await fetch(`/api/direct/chat?${qs.toString()}`, {
          headers: { 'X-Tenant-Slug': tenantSlug, ...hdrRef.current },
        });
        if (!res.ok) return;
        const data = await res.json();
        const list: CommsMessage[] = Array.isArray(data.messages) ? data.messages : [];
        const sig = list.map((m) => `${m.id}:${m.status}`).join(',');
        if (sig !== sigRef.current) {
          sigRef.current = sig;
          setMessages(list);
        }
        cbRef.current.onUnreadChange?.(Number(data.unread || 0));
        if (Number(data.unread || 0) > 0 && !document.hidden && customerId && effThread) {
          await fetch('/api/direct/chat/read', {
            method: 'POST',
            headers: jsonHeaders(hdrRef.current, tenantSlug),
            body: JSON.stringify({ tenantSlug, customerId, threadId: effThread }),
          }).catch(() => undefined);
          cbRef.current.onUnreadChange?.(0);
          cbRef.current.onActivity?.();
        }
      } catch {
        /* offline */
      } finally {
        if (manual) setRefreshing(false);
      }
    },
    [customerId, effThread, isAgency, tenantSlug]
  );

  // Adaptive polling: 4s while visible (chat open), 15s in a background tab.
  useEffect(() => {
    sigRef.current = '';
    setMessages([]);
    void fetchMessages();
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        await fetchMessages();
        schedule();
      }, document.hidden ? 15000 : 4000);
    };
    schedule();
    const onVis = () => {
      if (!document.hidden) void fetchMessages();
      schedule();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [fetchMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  useEffect(() => {
    if (!isAgency) return;
    fetch(withTenant('/api/direct/chat/quick-replies', tenantSlug), { headers: { 'X-Tenant-Slug': tenantSlug, ...headers } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && Array.isArray(d.templates) && setTemplates(d.templates))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAgency, tenantSlug]);

  const onPickFiles = async (list: FileList | null) => {
    if (!list) return;
    const next: typeof files = [];
    for (const f of Array.from(list).slice(0, 5)) {
      if (f.size > 8_000_000) {
        onNotify('error', isAr ? `الملف كبير جداً: ${f.name}` : `File too large: ${f.name}`);
        continue;
      }
      next.push({ name: f.name, mimeType: f.type, dataUrl: await fileToDataUrl(f) });
    }
    setFiles((p) => [...p, ...next].slice(0, 5));
  };

  const toggleRecording = async () => {
    if (recording) {
      recRef.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const ext = (rec.mimeType || 'audio/webm').includes('ogg') ? 'ogg' : 'webm';
        const dataUrl = await fileToDataUrl(blob);
        setFiles((p) => [...p, { name: `voice-note.${ext}`, mimeType: blob.type, dataUrl }].slice(0, 5));
      };
      recRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      onNotify('error', isAr ? 'تعذر الوصول للميكروفون.' : 'Microphone unavailable.');
    }
  };

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (sending || (!draft.trim() && files.length === 0)) return;
    setSending(true);
    try {
      const res = await fetch('/api/direct/chat', {
        method: 'POST',
        headers: jsonHeaders(headers, tenantSlug),
        body: JSON.stringify({
          tenantSlug,
          customerId,
          threadId: effThread && !effThread.startsWith('GEN-') ? effThread : '',
          requestId: requestId || (effThread && !effThread.startsWith('GEN-') ? effThread : ''),
          body: draft.trim(),
          attachments: files,
          isInternal: isAgency && internal,
          replyToId: replyTo?.id ?? null,
          refType,
          refId: refType ? refId.trim() : '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || data.error || 'Send failed');
      setDraft('');
      setFiles([]);
      setReplyTo(null);
      setRefId('');
      setRefType('');
      sigRef.current = '';
      await fetchMessages();
      props.onActivity?.();
      onNotify(
        'success',
        internal && isAgency
          ? isAr ? 'تم حفظ الملاحظة الداخلية.' : 'Internal note saved.'
          : isAr ? 'تم إرسال الرسالة.' : 'Message sent.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Send failed');
    } finally {
      setSending(false);
    }
  };

  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const fillTemplate = (t: QuickReply) => {
    const name = contactName || (isAr ? 'عميلنا العزيز' : 'there');
    setDraft((isAr ? t.bodyAr : t.bodyEn).replace('{name}', name));
  };

  const Tick = ({ m }: { m: CommsMessage }) =>
    m.status === 'read' ? (
      <CheckCheck className="w-3 h-3 text-teal-500" aria-label="read" />
    ) : m.status === 'delivered' ? (
      <CheckCheck className="w-3 h-3 text-slate-400" aria-label="delivered" />
    ) : (
      <Check className="w-3 h-3 text-slate-400" aria-label="sent" />
    );

  return (
    <div className="flex flex-col gap-2" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-tabular text-[11px] text-slate-500 truncate">{effThread}</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void fetchMessages(true)}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
          >
            <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
            {isAr ? 'تحديث' : 'Refresh'}
          </button>
          {customerId && (
            <ShareMenu
              lang={lang}
              tenantSlug={tenantSlug}
              headers={headers}
              refType="thread"
              threadId={effThread}
              customerId={customerId}
              onNotify={onNotify}
              compact
            />
          )}
        </div>
      </div>

      <div className={`space-y-2 overflow-y-auto ${props.maxHeightClass || 'max-h-80'} pe-1`}>
        {messages.length === 0 ? (
          <p className="text-xs text-slate-500">
            {isAr ? 'لا توجد رسائل بعد — ابدأ المحادثة.' : 'No messages yet — start the conversation.'}
          </p>
        ) : (
          messages.map((m) => {
            const mine = isAgency ? m.senderBadge === 'agency' : m.senderBadge === 'client';
            const parent = m.replyToId ? byId.get(m.replyToId) : undefined;
            return (
              <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[88%] p-2.5 rounded-xl text-xs space-y-1 border ${
                    m.isInternal
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700'
                      : mine
                        ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800'
                        : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center flex-wrap gap-1.5 text-[11px]">
                    <span dir="auto" className="font-semibold text-slate-800 dark:text-slate-100">{m.senderName}</span>
                    <span
                      className={`px-1.5 rounded-md text-[10px] font-bold ${
                        m.senderBadge === 'client'
                          ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-200'
                          : 'bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-200'
                      }`}
                    >
                      {m.senderBadge === 'client' ? 'عميل' : 'فريق الوكالة'}
                    </span>
                    {m.isInternal && (
                      <span className="inline-flex items-center gap-1 px-1.5 rounded-md text-[10px] font-bold bg-amber-200 text-amber-900">
                        <Lock className="w-2.5 h-2.5" />
                        {isAr ? 'داخلي' : 'Internal'}
                      </span>
                    )}
                    <span className="text-slate-400">{new Date(m.createdAt).toLocaleString()}</span>
                  </div>
                  {parent && (
                    <div className="border-s-2 border-teal-500 ps-2 text-[11px] text-slate-500 line-clamp-2" dir="auto">
                      {parent.body || '📎'}
                    </div>
                  )}
                  {m.refType && (
                    <div className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/70">
                      <FileText className="w-3 h-3" />
                      {m.refType}: {m.refId}
                    </div>
                  )}
                  {m.body && (
                    <p dir="auto" className="text-slate-800 dark:text-slate-100 whitespace-pre-wrap">{m.body}</p>
                  )}
                  {m.attachments.map((a, i) => {
                    const src = a.url || a.dataUrl || '';
                    if (!src) return null;
                    if ((a.mimeType || '').startsWith('image/'))
                      return <img key={a.id || i} src={src} alt={a.name} className="max-h-40 rounded-lg border border-slate-200" />;
                    if ((a.mimeType || '').startsWith('audio/'))
                      return <audio key={a.id || i} controls src={src} className="max-w-full h-8" />;
                    return (
                      <a key={a.id || i} href={src} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline text-[11px]">
                        <Paperclip className="w-3 h-3" />
                        {a.name}
                      </a>
                    );
                  })}
                  <div className="flex items-center justify-between gap-2">
                    <button type="button" onClick={() => setReplyTo(m)} className="inline-flex items-center gap-1 text-[10px] text-slate-500 hover:text-teal-700">
                      <Reply className="w-3 h-3" />
                      {isAr ? 'رد' : 'Reply'}
                    </button>
                    {mine && !m.isInternal && <Tick m={m} />}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {isAgency && templates.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {templates.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => fillTemplate(t)}
              className="px-2 py-1 text-[10px] rounded-full border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {isAr ? t.labelAr : t.labelEn}
            </button>
          ))}
        </div>
      )}

      {replyTo && (
        <div className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          <span dir="auto" className="truncate">
            {isAr ? 'رداً على: ' : 'Replying to: '}
            {replyTo.body || '📎'}
          </span>
          <button type="button" onClick={() => setReplyTo(null)} aria-label="cancel reply"><X className="w-3 h-3" /></button>
        </div>
      )}

      {files.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {files.map((f, i) => (
            <span key={i} className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800">
              <Paperclip className="w-3 h-3" />
              {f.name}
              <button type="button" onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} aria-label="remove"><X className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
      )}

      <form onSubmit={send} className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
        {isAgency && (
          <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-amber-800 dark:text-amber-300 cursor-pointer">
            <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
            <Lock className="w-3 h-3" />
            {isAr ? 'ملاحظة داخلية للفريق فقط' : 'Internal agency-only note'}
          </label>
        )}
        <div className="flex items-center gap-2">
          <input
            type="text"
            dir="auto"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              internal && isAgency
                ? isAr ? 'ملاحظة لا يراها العميل...' : 'Note the client will never see...'
                : isAr ? 'اكتب رسالتك...' : 'Write your message...'
            }
            className={`flex-1 px-3 py-2 text-xs border rounded-lg bg-slate-50 dark:bg-slate-950 ${
              internal && isAgency ? 'border-amber-400' : 'border-slate-200 dark:border-slate-700'
            }`}
          />
          <label className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer" title={isAr ? 'إرفاق ملف/صورة' : 'Attach file/image'}>
            <Paperclip className="w-3.5 h-3.5" />
            <input
              type="file"
              hidden
              multiple
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,audio/*"
              onChange={(e) => {
                void onPickFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => void toggleRecording()}
            className={`p-2 rounded-lg border ${recording ? 'border-rose-500 text-rose-600 animate-pulse' : 'border-slate-200 dark:border-slate-700'}`}
            title={isAr ? 'رسالة صوتية' : 'Voice note'}
          >
            {recording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          </button>
          <button
            type="submit"
            disabled={sending || (!draft.trim() && files.length === 0)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            {isAr ? 'إرسال' : 'Send'}
          </button>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          <span>{isAr ? 'ربط بـ:' : 'Link to:'}</span>
          <select
            value={refType}
            onChange={(e) => setRefType(e.target.value)}
            className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-transparent"
          >
            <option value="">{isAr ? 'بدون' : 'None'}</option>
            <option value="offer">{isAr ? 'عرض' : 'Offer'}</option>
            <option value="deliverable">{isAr ? 'مخرج' : 'Deliverable'}</option>
            <option value="invoice">{isAr ? 'فاتورة' : 'Invoice'}</option>
          </select>
          {refType && (
            <input
              value={refId}
              onChange={(e) => setRefId(e.target.value)}
              placeholder={isAr ? 'رقم المرجع' : 'Reference ID'}
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-transparent w-32"
            />
          )}
        </div>
      </form>
    </div>
  );
}

/* ---------------------------------------------------------- Agency inbox */

export interface CommsThreadSummary {
  threadId: string;
  customerId: string;
  requestId: string;
  kind: string;
  title: string;
  contactName: string;
  companyName: string;
  unread: number;
  lastMessage: string;
  lastMessageAt: string | null;
}

/** Polls the unified thread list (shared by both sides) and returns the unread total. */
export function useCommsThreads(tenantSlug: string, headers: Hdrs, enabled: boolean) {
  const [threads, setThreads] = useState<CommsThreadSummary[]>([]);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const hdrRef = useRef(headers);
  hdrRef.current = headers;
  const deniedRef = useRef(false);
  const load = useCallback(async () => {
    if (!enabled || !tenantSlug || deniedRef.current) return;
    try {
      const res = await fetch(withTenant('/api/direct/chat/threads', tenantSlug), {
        headers: { 'X-Tenant-Slug': tenantSlug, ...hdrRef.current },
      });
      if (res.status === 401 || res.status === 403) {
        deniedRef.current = true;
        return;
      }
      if (!res.ok) return;
      const d = await res.json();
      setThreads(Array.isArray(d.threads) ? d.threads : []);
      setUnreadTotal(Number(d.unreadTotal || 0));
    } catch {
      /* offline */
    }
  }, [enabled, tenantSlug]);
  useEffect(() => {
    if (!enabled) return undefined;
    void load();
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        await load();
        schedule();
      }, document.hidden ? 15000 : 5000);
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [enabled, load]);
  return { threads, unreadTotal, reload: load };
}

export function AgencyCommsInbox(props: {
  lang: Lang;
  tenantSlug: string;
  headers: Hdrs;
  onNotify: Notify;
  focusThreadId?: string;
  focusCustomerId?: string;
}) {
  const { lang, tenantSlug, headers, onNotify } = props;
  const isAr = lang === 'ar';
  const { threads, unreadTotal, reload } = useCommsThreads(tenantSlug, headers, true);
  const [sel, setSel] = useState<{ customerId: string; threadId: string } | null>(null);

  useEffect(() => {
    if (props.focusThreadId && props.focusCustomerId) {
      setSel({ customerId: props.focusCustomerId, threadId: props.focusThreadId });
    }
  }, [props.focusThreadId, props.focusCustomerId]);

  useEffect(() => {
    if (!sel && threads.length > 0) setSel({ customerId: threads[0].customerId, threadId: threads[0].threadId });
  }, [threads, sel]);

  const active = threads.find((t) => sel && t.threadId === sel.threadId && t.customerId === sel.customerId);
  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="grid grid-cols-1 lg:grid-cols-12 gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
    >
      <div className="lg:col-span-4 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {isAr ? 'محادثة الطلب والمسح — صندوق العملاء' : 'Client inbox (RFP chat & scan)'}
          </h3>
          {unreadTotal > 0 && (
            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-bold inline-flex items-center justify-center">
              {unreadTotal}
            </span>
          )}
        </div>
        <div className="space-y-1.5 max-h-[26rem] overflow-y-auto">
          {threads.length === 0 ? (
            <p className="text-xs text-slate-500">{isAr ? 'لا توجد محادثات عملاء بعد.' : 'No client threads yet.'}</p>
          ) : (
            threads.map((t) => {
              const on = sel?.threadId === t.threadId && sel?.customerId === t.customerId;
              return (
                <button
                  key={`${t.customerId}:${t.threadId}`}
                  type="button"
                  onClick={() => setSel({ customerId: t.customerId, threadId: t.threadId })}
                  className={`w-full text-start p-2.5 rounded-xl border ${
                    on ? 'border-teal-600 bg-teal-50/60 dark:bg-teal-950/30' : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span dir="auto" className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {t.contactName || t.companyName || t.customerId}
                    </span>
                    {t.unread > 0 && (
                      <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold inline-flex items-center justify-center">
                        {t.unread}
                      </span>
                    )}
                  </div>
                  <div className="font-mono-tabular text-[10px] text-slate-500 truncate">
                    {t.kind === 'general' ? (isAr ? 'استفسار عام' : 'General inquiry') : t.threadId} · {t.customerId}
                  </div>
                  <div dir="auto" className="text-[11px] text-slate-500 line-clamp-1">{t.lastMessage}</div>
                </button>
              );
            })
          )}
        </div>
      </div>
      <div className="lg:col-span-8">
        {sel ? (
          <CommsChatPanel
            key={`${sel.customerId}:${sel.threadId}`}
            lang={lang}
            viewer="agency"
            tenantSlug={tenantSlug}
            headers={headers}
            customerId={sel.customerId}
            threadId={sel.threadId}
            requestId={active?.requestId || ''}
            contactName={active?.contactName || ''}
            onNotify={onNotify}
            onActivity={() => void reload()}
            onUnreadChange={() => void 0}
            maxHeightClass="max-h-[24rem]"
          />
        ) : (
          <p className="text-xs text-slate-500">{isAr ? 'اختر محادثة.' : 'Select a thread.'}</p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------- Tenant <-> EEMP escalations */

interface EscMessage {
  id: number;
  senderRole: string;
  senderName: string;
  body: string;
  createdAt: string;
  status: 'sent' | 'delivered' | 'read';
  isInternal: boolean;
  refId: string;
}

export function PlatformEscalationPanel(props: {
  lang: Lang;
  viewer: 'tenant' | 'platform';
  tenantSlug?: string; // tenant viewer: own slug
  headers: Hdrs;
  onNotify: Notify;
}) {
  const { lang, viewer, headers, onNotify } = props;
  const isAr = lang === 'ar';
  const [slug, setSlug] = useState(props.tenantSlug || '');
  const [threads, setThreads] = useState<Array<{ tenantSlug: string; unread: number; lastMessage: string }>>([]);
  const [messages, setMessages] = useState<EscMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [category, setCategory] = useState('support');
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const hdrRef = useRef(headers);
  hdrRef.current = headers;

  const h = (): Hdrs => ({ 'Content-Type': 'application/json', ...(slug ? { 'X-Tenant-Slug': slug } : {}), ...hdrRef.current });

  const load = useCallback(async () => {
    try {
      if (viewer === 'platform') {
        const t = await fetch('/api/platform/escalations/threads', { headers: hdrRef.current });
        if (t.ok) setThreads((await t.json()).threads || []);
      }
      if (!slug) return;
      const res = await fetch(`/api/platform/escalations?tenantSlug=${encodeURIComponent(slug)}`, { headers: h() });
      if (!res.ok) return;
      const d = await res.json();
      setMessages(d.messages || []);
      if (Number(d.unread || 0) > 0 && !document.hidden) {
        await fetch('/api/platform/escalations/read', { method: 'POST', headers: h(), body: JSON.stringify({ tenantSlug: slug }) });
      }
    } catch {
      /* offline */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, viewer]);

  useEffect(() => {
    void load();
    let timer: number | undefined;
    const tick = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        await load();
        tick();
      }, document.hidden ? 15000 : 5000);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [load]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || !slug) return;
    setBusy(true);
    try {
      const res = await fetch('/api/platform/escalations', {
        method: 'POST',
        headers: h(),
        body: JSON.stringify({ tenantSlug: slug, body: draft.trim(), category, isInternal: viewer === 'platform' && internal }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.detail || d.error || 'Failed');
      setDraft('');
      await load();
      onNotify('success', isAr ? 'تم الإرسال.' : 'Sent.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
        {viewer === 'tenant'
          ? isAr ? 'تواصل مع عمليات المنصة (دعم / مراجعة فوترة / قوالب)' : 'Contact platform operations (support / billing review / templates)'
          : isAr ? 'تصعيدات المنشآت' : 'Tenant escalations'}
      </h3>
      {viewer === 'tenant' && (
        <p className="text-[11px] text-slate-500">
          {isAr ? 'يتم إخفاء البريد وأرقام الهاتف تلقائياً — لا تُرسل بيانات العملاء.' : 'E-mails and phone numbers are masked automatically — do not send client data.'}
        </p>
      )}
      {viewer === 'platform' && (
        <div className="flex flex-wrap gap-1.5">
          {threads.map((t) => (
            <button key={t.tenantSlug} type="button" onClick={() => setSlug(t.tenantSlug)}
              className={`px-2.5 py-1 text-[11px] rounded-full border ${slug === t.tenantSlug ? 'bg-teal-700 text-white border-teal-700' : 'border-slate-200 dark:border-slate-700'}`}>
              {t.tenantSlug}{t.unread > 0 ? ` (${t.unread})` : ''}
            </button>
          ))}
          {threads.length === 0 && <span className="text-xs text-slate-500">{isAr ? 'لا توجد تصعيدات.' : 'No escalations yet.'}</span>}
        </div>
      )}
      <div className="space-y-2 max-h-72 overflow-y-auto">
        {messages.map((m) => {
          const mine = viewer === 'tenant' ? m.senderRole === 'tenant_admin' : m.senderRole === 'platform';
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[88%] p-2.5 rounded-xl text-xs border ${m.isInternal ? 'bg-amber-50 border-amber-300 dark:bg-amber-950/40' : mine ? 'bg-teal-50 border-teal-200 dark:bg-teal-950/50 dark:border-teal-800' : 'bg-slate-50 border-slate-200 dark:bg-slate-800/70 dark:border-slate-700'}`}>
                <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <b dir="auto" className="text-slate-800 dark:text-slate-100">{m.senderName}</b>
                  <span className="px-1.5 rounded bg-slate-200/70 dark:bg-slate-700">{m.senderRole === 'platform' ? (isAr ? 'عمليات المنصة' : 'Platform ops') : (isAr ? 'فريق الوكالة' : 'Agency team')}</span>
                  {m.isInternal && <Lock className="w-3 h-3 text-amber-700" />}
                  {m.refId && <span>#{m.refId}</span>}
                </div>
                <p dir="auto" className="whitespace-pre-wrap mt-1 text-slate-800 dark:text-slate-100">{m.body}</p>
                {mine && !m.isInternal && (
                  <div className="flex justify-end">
                    {m.status === 'sent' ? <Check className="w-3 h-3 text-slate-400" /> : <CheckCheck className={`w-3 h-3 ${m.status === 'read' ? 'text-teal-500' : 'text-slate-400'}`} />}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <form onSubmit={send} className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {viewer === 'tenant' && (
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent">
              <option value="support">{isAr ? 'دعم فني' : 'Support'}</option>
              <option value="billing_review">{isAr ? 'مراجعة الفوترة / 402' : 'Billing / 402 review'}</option>
              <option value="template_request">{isAr ? 'طلب قوالب مشتركة' : 'Shared templates'}</option>
              <option value="other">{isAr ? 'أخرى' : 'Other'}</option>
            </select>
          )}
          {viewer === 'platform' && (
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-800">
              <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
              <Lock className="w-3 h-3" />
              {isAr ? 'ملاحظة داخلية لـ EEMP فقط' : 'EEMP-internal note'}
            </label>
          )}
          <input dir="auto" value={draft} onChange={(e) => setDraft(e.target.value)} disabled={!slug}
            placeholder={isAr ? 'اكتب رسالتك...' : 'Write your message...'}
            className="flex-1 min-w-[180px] px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
          <button type="submit" disabled={busy || !draft.trim() || !slug}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg disabled:opacity-60">
            <Send className="w-3.5 h-3.5" />
            {isAr ? 'إرسال' : 'Send'}
          </button>
        </div>
      </form>
    </div>
  );
}
