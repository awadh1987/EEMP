import React, { useEffect, useState } from 'react';
import { Lock, LogIn, X } from 'lucide-react';
import { formatAuthError, platformLogin } from '../platformAuth';

/**
 * Platform administration sign-in form.
 * - Modal mode (default, mounted in main.tsx): opened by the `eemp:open-login` window event.
 * - Inline mode (`inline={true}`, rendered at `/admin` on marketing-ye.online / eemp.marketing-ye.online):
 *   renders directly as a centered full-page card.
 * Success broadcasts `eemp:auth-changed`.
 */
export const PlatformLoginModal: React.FC<{ inline?: boolean }> = ({ inline = false }) => {
  const [open, setOpen] = useState(inline);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState<'ar' | 'en'>(() => {
    try {
      return typeof window !== 'undefined' && localStorage.getItem('mada_studio_ui_lang_v1') === 'ar' ? 'ar' : 'en';
    } catch {
      return 'en';
    }
  });
  const isAr = lang === 'ar';

  useEffect(() => {
    if (inline) {
      setOpen(true);
      return;
    }
    const onOpen = () => {
      try {
        setLang(localStorage.getItem('mada_studio_ui_lang_v1') === 'ar' ? 'ar' : 'en');
      } catch {
        setLang('en');
      }
      setError(null);
      setPassword('');
      setOpen(true);
    };
    window.addEventListener('eemp:open-login', onOpen);
    return () => window.removeEventListener('eemp:open-login', onOpen);
  }, [inline]);

  useEffect(() => {
    if (inline || !open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inline, open]);

  if (!inline && !open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await platformLogin(email.trim(), password);
      setPassword('');
      if (!inline) setOpen(false);
    } catch (err) {
      setError(formatAuthError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const wrapperClass = inline
    ? 'relative z-10 min-h-screen flex items-center justify-center p-4'
    : 'fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4';

  return (
    <div
      className={wrapperClass}
      dir={isAr ? 'rtl' : 'ltr'}
      role={inline ? undefined : 'dialog'}
      aria-modal={inline ? undefined : 'true'}
      aria-label={isAr ? 'تسجيل دخول إدارة المنصة' : 'Platform administration sign-in'}
    >
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Lock className="w-4 h-4 text-brand-primary" />
            {isAr ? 'تسجيل دخول إدارة المنصة' : 'Platform administration sign-in'}
          </h2>
          {!inline && (
            <button type="button" onClick={() => setOpen(false)} aria-label="close" className="p-1 text-slate-500">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
          {isAr ? 'البريد الإلكتروني' : 'Email'}
          <input
            type="email"
            dir="ltr"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </label>
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
          {isAr ? 'كلمة المرور' : 'Password'}
          <input
            type="password"
            dir="ltr"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </label>
        {error && (
          <p role="alert" dir="auto" className="text-xs text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || !email || !password}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold btn-brand-primary rounded-lg disabled:opacity-60"
        >
          <LogIn className="w-4 h-4" />
          {isAr ? 'دخول' : 'Sign in'}
        </button>
      </form>
    </div>
  );
};
