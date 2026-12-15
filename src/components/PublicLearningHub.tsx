import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  GraduationCap,
  Headphones,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Volume2,
  XCircle,
} from 'lucide-react';
import { BilingualBlock } from './BilingualBlock';
import { triggerDownload } from '../utils/manualExport';
import { triggerDataUrlDownload } from '../utils/packageZip';
import type { ProductionProfile, ViewLanguageMode } from '../types/marketing';
import type {
  GeneratedLearningHub,
  LearningAudienceLevel,
} from '../types/campaignsAndLearning';

interface PublicLearningHubProps {
  production: ProductionProfile;
  learningHub: GeneratedLearningHub | null;
  viewMode: ViewLanguageMode;
  onChangeViewMode: (mode: ViewLanguageMode) => void;
  onUpdateLearningHub: (hub: GeneratedLearningHub) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const AUDIENCE_LEVELS: { id: LearningAudienceLevel; labelEn: string; labelAr: string }[] = [
  { id: 'public_customers', labelEn: 'Public Customers', labelAr: 'الجمهور والعملاء' },
  { id: 'daily_operators', labelEn: 'Daily Operators', labelAr: 'المستخدمون اليوميون' },
  { id: 'sales_partners', labelEn: 'Sales & Partners', labelAr: 'المبيعات والشركاء' },
  { id: 'complete_academy', labelEn: 'Complete Public Academy', labelAr: 'الأكاديمية العامة الشاملة' },
];

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildStandaloneAcademyHtml(
  hub: GeneratedLearningHub,
  imagesByModule: Record<number, string>
): string {
  const safeUrl = /^https?:\/\//i.test(hub.productionUrl) ? hub.productionUrl : '#';
  const modulesHtml = hub.modules
    .map((m) => {
      const imgTag = imagesByModule[m.moduleNumber]
        ? `<img src="${imagesByModule[m.moduleNumber]}" alt="${escapeHtml(m.title.en)}" style="width:100%;max-height:360px;object-fit:cover;border-radius:10px;margin:14px 0;border:1px solid #e2e8f0;" />`
        : '';
      const stepsHtml = m.stepByStepGuide
        .map(
          (step, idx) =>
            `<li style="margin-bottom:10px;"><div><strong>${idx + 1}.</strong> ${escapeHtml(step.en)}</div><div dir="rtl" style="font-family:'IBM Plex Sans Arabic',sans-serif;color:#334155;margin-top:2px;">${escapeHtml(step.ar)}</div></li>`
        )
        .join('');
      return `
        <section style="background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:24px;margin-bottom:20px;">
          <div style="font-size:12px;font-weight:700;color:#0f766e;text-transform:uppercase;">Module 0${m.moduleNumber} · ${m.durationMinutes} min</div>
          <h2 style="margin:6px 0 4px;font-size:20px;color:#0f172a;">${escapeHtml(m.title.en)}</h2>
          <h3 dir="rtl" style="margin:0 0 12px;font-size:17px;color:#334155;font-family:'IBM Plex Sans Arabic',sans-serif;">${escapeHtml(m.title.ar)}</h3>
          <p style="font-size:14px;color:#475569;margin-bottom:8px;">${escapeHtml(m.learningObjective.en)}</p>
          <p dir="rtl" style="font-size:14px;color:#475569;font-family:'IBM Plex Sans Arabic',sans-serif;margin-bottom:14px;">${escapeHtml(m.learningObjective.ar)}</p>
          ${imgTag}
          <ol style="padding-left:18px;font-size:14px;color:#1e293b;line-height:1.6;">${stepsHtml}</ol>
        </section>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(hub.academyTitle.en)} — ${escapeHtml(hub.productionNameEn)}</title>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap" rel="stylesheet" />
</head>
<body style="margin:0;background:#f8fafc;color:#0f172a;font-family:'Plus Jakarta Sans',sans-serif;">
  <main style="max-width:920px;margin:0 auto;padding:40px 20px;">
    <header style="background:#0f172a;color:#fff;padding:32px;border-radius:16px;margin-bottom:28px;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#5eead4;font-weight:700;">Public Learning Academy · ${hub.estimatedMinutes} min</div>
      <h1 style="margin:10px 0 6px;font-size:28px;">${escapeHtml(hub.academyTitle.en)}</h1>
      <h2 dir="rtl" style="margin:0 0 14px;font-size:22px;font-family:'IBM Plex Sans Arabic',sans-serif;color:#cbd5e1;">${escapeHtml(hub.academyTitle.ar)}</h2>
      <p style="margin:0 0 14px;color:#cbd5e1;font-size:15px;line-height:1.6;">${escapeHtml(hub.welcomePitch.en)}</p>
      <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:13px;font-weight:600;">Launch ${escapeHtml(hub.productionNameEn)}</a>
    </header>
    ${modulesHtml}
  </main>
</body>
</html>`;
}

export const PublicLearningHub: React.FC<PublicLearningHubProps> = ({
  production,
  learningHub,
  viewMode,
  onChangeViewMode,
  onUpdateLearningHub,
  onNotify,
}) => {
  const [audienceLevel, setAudienceLevel] = useState<LearningAudienceLevel>(
    learningHub?.audienceLevel || 'public_customers'
  );
  const [focusTopics, setFocusTopics] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [activeTab, setActiveTab] = useState<'lessons' | 'podcast' | 'quiz'>('lessons');

  // Multimodal media per module (Image, Video, Voice EN/AR) + Dual-speaker Podcast
  const [moduleImages, setModuleImages] = useState<Record<number, string>>({});
  const [moduleVideos, setModuleVideos] = useState<Record<number, string>>({});
  const [moduleVoices, setModuleVoices] = useState<Record<string, string>>({});
  const [podcastAudio, setPodcastAudio] = useState<{ en?: string; ar?: string }>({});
  const [loadingKey, setLoadingKey] = useState<string | null>(null);

  // Interactive Quiz State
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});

  const handleGenerateAcademy = async () => {
    setIsGenerating(true);
    setSelectedAnswers({});
    try {
      const res = await fetch('/api/generate-learning-hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productionSlug: production.slug,
          productionNameEn: production.nameEn,
          productionNameAr: production.nameAr,
          productionUrl: production.url,
          sectorEn: production.sectorEn,
          summaryEn: production.summaryEn,
          summaryAr: production.summaryAr,
          audienceLevel,
          focusTopics,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate public learning hub.');
      onUpdateLearningHub(data.learningHub);
      onNotify(
        'success',
        `Public Learning & Multimodal User Instructions Hub created for ${production.nameEn}.`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Unable to generate public learning academy.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateModuleImage = async (moduleNumber: number, prompt: string) => {
    const key = `img-${moduleNumber}`;
    setLoadingKey(key);
    try {
      const res = await fetch('/api/ai/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: `Clean modern educational user-instruction diagram and editorial workspace illustration for ${production.nameEn}: ${prompt}. Clear visual hierarchy, friendly enterprise lighting, zero garbled text.`,
          aspectRatio: '16:9',
          quality: 'standard',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Visual instruction image failed.');
      setModuleImages((prev) => ({ ...prev, [moduleNumber]: data.imageDataUrl }));
      onNotify('success', `Visual instruction image created for Module 0${moduleNumber}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Visual instruction failed.');
    } finally {
      setLoadingKey(null);
    }
  };

  const handleGenerateModuleVideo = async (moduleNumber: number, prompt: string) => {
    const key = `vid-${moduleNumber}`;
    setLoadingKey(key);
    try {
      const res = await fetch('/api/ai/generate-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: `Smooth, helpful step-by-step product walkthrough demonstration video for ${production.nameEn}: ${prompt}. Bright modern office and tablet/desktop interface context, calm instructional motion.`,
          aspectRatio: '16:9',
          durationSec: 6,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Video instruction generation failed.');
      setModuleVideos((prev) => ({ ...prev, [moduleNumber]: data.videoDataUrl }));
      onNotify('success', `AI Video walkthrough created for Module 0${moduleNumber}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Video instruction failed.');
    } finally {
      setLoadingKey(null);
    }
  };

  const handleGenerateModuleVoice = async (
    moduleNumber: number,
    text: string,
    lang: 'en' | 'ar'
  ) => {
    const key = `aud-${moduleNumber}-${lang}`;
    setLoadingKey(key);
    try {
      const res = await fetch('/api/ai/generate-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'single',
          language: lang,
          voice: lang === 'ar' ? 'Zephyr' : 'Kore',
          style: 'Patient, articulate onboarding instructor guiding a new user step by step',
          text,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Voice instruction failed.');
      setModuleVoices((prev) => ({ ...prev, [`${moduleNumber}-${lang}`]: data.audioDataUrl }));
      onNotify(
        'success',
        `${lang === 'ar' ? 'Arabic' : 'English'} AI voice instruction generated for Module 0${moduleNumber}.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Voice instruction failed.');
    } finally {
      setLoadingKey(null);
    }
  };

  const handleGeneratePodcastDialogue = async (lang: 'en' | 'ar') => {
    if (!learningHub) return;
    const key = `podcast-${lang}`;
    setLoadingKey(key);
    try {
      const turns = learningHub.podcastExplainer.turns.map((t) => ({
        speaker: t.speaker,
        text: lang === 'ar' ? t.textAr : t.textEn,
      }));
      const res = await fetch('/api/ai/generate-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'dialogue',
          language: lang,
          turns,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Dual-speaker audio explainer failed.');
      setPodcastAudio((prev) => ({ ...prev, [lang]: data.audioDataUrl }));
      onNotify(
        'success',
        `2-speaker ${lang === 'ar' ? 'Arabic' : 'English'} audio lesson synthesized (.WAV).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Podcast audio generation failed.');
    } finally {
      setLoadingKey(null);
    }
  };

  const handleExportPublicPortal = () => {
    if (!learningHub) return;
    const html = buildStandaloneAcademyHtml(learningHub, moduleImages);
    triggerDownload(
      `${learningHub.productionSlug}-public-learning-academy.html`,
      html,
      'text/html;charset=utf-8'
    );
    onNotify('success', 'Standalone Public Learning Portal (.HTML) exported.');
  };

  const quizScore = learningHub
    ? learningHub.knowledgeQuiz.reduce(
        (acc, q, idx) => (selectedAnswers[idx] === q.correctIndex ? acc + 1 : acc),
        0
      )
    : 0;

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="p-6 border-b border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Public Learning &amp; Multimodal User Instructions — {production.nameEn}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Create public customer academies with bilingual written guides, AI visual diagrams, AI Arabic/English spoken voice lessons, AI walkthrough videos, dual-speaker audio explainers, and interactive quizzes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'bilingual', label: 'AR + EN' },
                  { id: 'ar', label: 'العربية' },
                  { id: 'en', label: 'English' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeViewMode(opt.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewMode === opt.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {learningHub && (
              <button
                type="button"
                onClick={handleExportPublicPortal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300" />
                <span>Export Public Academy (.HTML)</span>
              </button>
            )}
          </div>
        </div>

        {/* Audience & Focus Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
          <div className="lg:col-span-6 flex flex-wrap gap-1.5">
            {AUDIENCE_LEVELS.map((lvl) => {
              const active = audienceLevel === lvl.id;
              return (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => setAudienceLevel(lvl.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                    active
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {lvl.labelEn}{' '}
                  <span className="font-arabic opacity-80">· {lvl.labelAr}</span>
                </button>
              );
            })}
          </div>
          <div className="lg:col-span-4">
            <input
              type="text"
              value={focusTopics}
              onChange={(e) => setFocusTopics(e.target.value)}
              placeholder="Optional topics (e.g. mobile signup, invoicing, fleet dispatch)..."
              className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="lg:col-span-2">
            <button
              type="button"
              onClick={handleGenerateAcademy}
              disabled={isGenerating}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {isGenerating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{learningHub ? 'Regenerate' : 'Build Academy'}</span>
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        {learningHub && (
          <nav className="flex items-center gap-1 overflow-x-auto pb-1 -mb-1">
            {(
              [
                { id: 'lessons', label: 'Multimodal Lessons (Voice / Video / Visual)', icon: GraduationCap },
                { id: 'podcast', label: '2-Host Audio Explainer', icon: Headphones },
                { id: 'quiz', label: 'Interactive Public Quiz', icon: CheckCircle2 },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 dark:bg-teal-700 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Body */}
      {isGenerating ? (
        <div className="p-8 space-y-4">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Designing bilingual Public Learning Academy &amp; multimodal user instructions for {production.nameEn}...
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-36 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse" />
            ))}
          </div>
        </div>
      ) : !learningHub ? (
        <div className="p-10 text-center space-y-4">
          <div className="max-w-xl mx-auto space-y-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Launch a Public Learning &amp; Multimodal Instructions Hub for {production.nameEn}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Generate 4 structured Arabic &amp; English onboarding lessons where every lesson can synthesize AI instructional illustrations, AI 6-second walkthrough videos, and AI spoken voice instructions—plus a 2-speaker audio explainer and an interactive public quiz.
            </p>
            <p dir="rtl" className="font-arabic text-sm text-slate-500 dark:text-slate-400">
              أنشئ أكاديمية تعليم عام متكاملة للمستخدمين باللغتين العربية والإنجليزية تشمل شروحات مصوّرة، وتعليمات صوتية، وفيديوهات توضيحية، واختباراً تفاعلياً قابلاً للتصدير.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerateAcademy}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
          >
            <GraduationCap className="w-4 h-4" />
            <span>Build Public Learning Hub</span>
          </button>
        </div>
      ) : (
        <div className="p-6 space-y-6">
          {/* Academy Banner */}
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <BilingualBlock
                text={learningHub.academyTitle}
                viewMode={viewMode}
                as="h3"
                className="text-lg font-bold text-slate-900 dark:text-slate-100"
              />
              <span className="font-mono-tabular text-xs font-semibold text-teal-700 dark:text-teal-300">
                {learningHub.modules.length} Modules · ~{learningHub.estimatedMinutes} min
              </span>
            </div>
            <BilingualBlock
              text={learningHub.welcomePitch}
              viewMode={viewMode}
              className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
            />
          </div>

          {/* TAB 1: MULTIMODAL LESSONS */}
          {activeTab === 'lessons' && (
            <div className="space-y-5">
              {learningHub.modules.map((mod) => {
                const modImg = moduleImages[mod.moduleNumber];
                const modVid = moduleVideos[mod.moduleNumber];
                const modVoiceEn = moduleVoices[`${mod.moduleNumber}-en`];
                const modVoiceAr = moduleVoices[`${mod.moduleNumber}-ar`];

                return (
                  <article
                    key={mod.moduleNumber}
                    className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 bg-white dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-mono-tabular text-xs font-semibold text-teal-700 dark:text-teal-300">
                        Lesson 0{mod.moduleNumber} · {mod.durationMinutes} min
                      </span>
                    </div>

                    <BilingualBlock
                      text={mod.title}
                      viewMode={viewMode}
                      as="h3"
                      className="text-base font-bold text-slate-900 dark:text-slate-100"
                    />
                    <BilingualBlock
                      text={mod.learningObjective}
                      viewMode={viewMode}
                      className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed"
                    />

                    <ol className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {mod.stepByStepGuide.map((step, sIdx) => (
                        <li key={sIdx} className="flex items-start gap-2.5 text-sm">
                          <span className="font-mono-tabular text-xs font-semibold text-teal-700 dark:text-teal-300 mt-0.5 shrink-0">
                            0{sIdx + 1}.
                          </span>
                          <div className="flex-1 min-w-0">
                            <BilingualBlock
                              text={step}
                              viewMode={viewMode}
                              className="text-slate-800 dark:text-slate-200 leading-relaxed"
                            />
                          </div>
                        </li>
                      ))}
                    </ol>

                    {/* Multimodal Instruction Generator Controls (Images, Video, Voice EN/AR) */}
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleGenerateModuleImage(mod.moduleNumber, mod.visualInstructionPrompt)
                        }
                        disabled={Boolean(loadingKey)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                      >
                        {loadingKey === `img-${mod.moduleNumber}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ImageIcon className="w-3.5 h-3.5" />
                        )}
                        <span>{modImg ? 'Regen Visual Guide' : 'AI Visual Guide'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleGenerateModuleVideo(mod.moduleNumber, mod.videoWalkthroughPrompt)
                        }
                        disabled={Boolean(loadingKey)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg disabled:opacity-50"
                      >
                        {loadingKey === `vid-${mod.moduleNumber}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Film className="w-3.5 h-3.5" />
                        )}
                        <span>{modVid ? 'Regen Video Guide (6s)' : 'AI Video Guide (6s)'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleGenerateModuleVoice(mod.moduleNumber, mod.voiceNarrationEn, 'en')
                        }
                        disabled={Boolean(loadingKey)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50"
                      >
                        {loadingKey === `aud-${mod.moduleNumber}-en` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                        <span>Voice Lesson EN</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleGenerateModuleVoice(mod.moduleNumber, mod.voiceNarrationAr, 'ar')
                        }
                        disabled={Boolean(loadingKey)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium font-arabic text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50"
                      >
                        {loadingKey === `aud-${mod.moduleNumber}-ar` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                        <span>شرح صوتي عربي</span>
                      </button>
                    </div>

                    {/* Generated Multimodal Media Preview */}
                    {(modImg || modVid || modVoiceEn || modVoiceAr) && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
                        {modImg && (
                          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-700 dark:text-slate-300">
                                Visual Instruction Diagram
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  triggerDataUrlDownload(
                                    modImg,
                                    `${production.slug}-lesson-0${mod.moduleNumber}.png`
                                  )
                                }
                                className="text-teal-700 dark:text-teal-300 hover:underline"
                              >
                                Download PNG
                              </button>
                            </div>
                            <img
                              src={modImg}
                              alt={mod.title.en}
                              className="w-full h-auto rounded-md border border-slate-200 dark:border-slate-800"
                            />
                          </div>
                        )}

                        {modVid && (
                          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-700 dark:text-slate-300">
                                AI Video Walkthrough (6s · 720p)
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  triggerDataUrlDownload(
                                    modVid,
                                    `${production.slug}-lesson-0${mod.moduleNumber}.mp4`
                                  )
                                }
                                className="text-teal-700 dark:text-teal-300 hover:underline"
                              >
                                Download MP4
                              </button>
                            </div>
                            <video
                              src={modVid}
                              controls
                              playsInline
                              className="w-full rounded-md bg-slate-950"
                            />
                          </div>
                        )}

                        {modVoiceEn && (
                          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-700 dark:text-slate-300">
                                Spoken Instruction (English .WAV)
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  triggerDataUrlDownload(
                                    modVoiceEn,
                                    `${production.slug}-lesson-0${mod.moduleNumber}-en.wav`
                                  )
                                }
                                className="text-teal-700 dark:text-teal-300 hover:underline"
                              >
                                Download
                              </button>
                            </div>
                            <audio controls src={modVoiceEn} className="w-full h-9" />
                          </div>
                        )}

                        {modVoiceAr && (
                          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-700 dark:text-slate-300">
                                Spoken Instruction (Arabic .WAV)
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  triggerDataUrlDownload(
                                    modVoiceAr,
                                    `${production.slug}-lesson-0${mod.moduleNumber}-ar.wav`
                                  )
                                }
                                className="text-teal-700 dark:text-teal-300 hover:underline"
                              >
                                Download
                              </button>
                            </div>
                            <audio controls src={modVoiceAr} className="w-full h-9" />
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {/* TAB 2: 2-HOST AUDIO EXPLAINER */}
          {activeTab === 'podcast' && (
            <div className="space-y-5">
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div className="space-y-1">
                  <BilingualBlock
                    text={learningHub.podcastExplainer.episodeTitle}
                    viewMode={viewMode}
                    as="h3"
                    className="text-base font-bold text-slate-900 dark:text-slate-100"
                  />
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Dual-speaker conversational onboarding audio between {learningHub.podcastExplainer.hostName} (Host) &amp; {learningHub.podcastExplainer.specialistName} (Specialist).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleGeneratePodcastDialogue('en')}
                    disabled={Boolean(loadingKey)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                  >
                    {loadingKey === 'podcast-en' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Headphones className="w-3.5 h-3.5" />
                    )}
                    <span>Synthesize EN Episode</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGeneratePodcastDialogue('ar')}
                    disabled={Boolean(loadingKey)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium font-arabic text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50"
                  >
                    {loadingKey === 'podcast-ar' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Headphones className="w-3.5 h-3.5" />
                    )}
                    <span>توليد حلقة صوتية عربية</span>
                  </button>
                </div>
              </div>

              {(podcastAudio.en || podcastAudio.ar) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {podcastAudio.en && (
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>English 2-Speaker Explainer (.WAV)</span>
                        <button
                          type="button"
                          onClick={() =>
                            triggerDataUrlDownload(
                              podcastAudio.en!,
                              `${production.slug}-audio-explainer-en.wav`
                            )
                          }
                          className="text-teal-700 dark:text-teal-300 hover:underline"
                        >
                          Download
                        </button>
                      </div>
                      <audio controls src={podcastAudio.en} className="w-full" />
                    </div>
                  )}
                  {podcastAudio.ar && (
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>Arabic 2-Speaker Explainer (.WAV)</span>
                        <button
                          type="button"
                          onClick={() =>
                            triggerDataUrlDownload(
                              podcastAudio.ar!,
                              `${production.slug}-audio-explainer-ar.wav`
                            )
                          }
                          className="text-teal-700 dark:text-teal-300 hover:underline"
                        >
                          Download
                        </button>
                      </div>
                      <audio controls src={podcastAudio.ar} className="w-full" />
                    </div>
                  )}
                </div>
              )}

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {learningHub.podcastExplainer.turns.map((turn, idx) => (
                  <div key={idx} className="p-4 space-y-1.5">
                    <span className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                      {turn.speaker === 'Host'
                        ? `${learningHub.podcastExplainer.hostName} (Host)`
                        : `${learningHub.podcastExplainer.specialistName} (Specialist)`}
                    </span>
                    <BilingualBlock
                      text={{ en: turn.textEn, ar: turn.textAr }}
                      viewMode={viewMode}
                      className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: INTERACTIVE PUBLIC QUIZ */}
          {activeTab === 'quiz' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Interactive Public Knowledge Check — click an option to test user comprehension
                </span>
                <span className="font-mono-tabular text-sm font-bold text-teal-700 dark:text-teal-300">
                  Score: {quizScore} / {learningHub.knowledgeQuiz.length}
                </span>
              </div>

              <div className="space-y-4">
                {learningHub.knowledgeQuiz.map((item, qIdx) => {
                  const chosen = selectedAnswers[qIdx];
                  const answered = chosen !== undefined;
                  const isCorrect = chosen === item.correctIndex;

                  return (
                    <div
                      key={qIdx}
                      className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                    >
                      <div className="text-xs font-mono-tabular font-semibold text-teal-700 dark:text-teal-300">
                        Question 0{qIdx + 1}
                      </div>
                      <BilingualBlock
                        text={item.question}
                        viewMode={viewMode}
                        as="h4"
                        className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                      />
                      <div className="space-y-2">
                        {item.options.map((opt, optIdx) => {
                          const isPicked = chosen === optIdx;
                          const isRightChoice = optIdx === item.correctIndex;
                          let style =
                            'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800';
                          if (answered && isRightChoice) {
                            style =
                              'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-700';
                          } else if (answered && isPicked && !isRightChoice) {
                            style = 'bg-red-50 dark:bg-red-950/50 border-red-400 dark:border-red-700';
                          }
                          return (
                            <button
                              key={optIdx}
                              type="button"
                              onClick={() =>
                                setSelectedAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
                              }
                              className={`w-full text-left p-3 rounded-lg border transition-colors ${style}`}
                            >
                              <BilingualBlock
                                text={opt}
                                viewMode={viewMode}
                                className="text-xs text-slate-800 dark:text-slate-200"
                              />
                            </button>
                          );
                        })}
                      </div>

                      {answered && (
                        <div
                          className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                            isCorrect
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                          }`}
                        >
                          {isCorrect ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
                          ) : (
                            <XCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                          )}
                          <BilingualBlock
                            text={item.explanation}
                            viewMode={viewMode}
                            className="leading-relaxed"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
