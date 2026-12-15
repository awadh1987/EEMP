import type { BilingualText } from './marketing';

export type StudioSurfaceTheme =
  | 'aurora_glass'
  | 'nebula_spectrum'
  | 'emerald_glass'
  | 'obsidian'
  | 'dark'
  | 'light'
  | 'sand';
export type StudioLightLineMode =
  | 'off'
  | 'hover_spotlight'
  | 'cycle_hover'
  | 'cycle_always'
  | 'prism_spectrum';
export type StudioAuroraPalette =
  | 'prism_aurora'
  | 'ocean_emerald'
  | 'sunset_silk'
  | 'royal_nebula'
  | 'gold_obsidian'
  | 'crimson_cobalt';
export type TenantLightLineSetting = 'inherit' | StudioLightLineMode;
export type StudioAccentTheme =
  | 'teal'
  | 'emerald'
  | 'cobalt'
  | 'amber'
  | 'crimson'
  | 'indigo'
  | 'forest'
  | 'terracotta'
  | 'slate'
  | 'plum';

export type ManualAudience = 'end_users' | 'sales_team' | 'admins' | 'all_in_one';

export interface ManualQuickStartStep {
  stepNumber: number;
  title: BilingualText;
  action: BilingualText;
  expectedResult: BilingualText;
}

export interface ManualChapter {
  chapterNumber: number;
  title: BilingualText;
  purpose: BilingualText;
  procedures: BilingualText[];
  proTip: BilingualText;
}

export interface ManualTroubleshootingItem {
  issue: BilingualText;
  cause: BilingualText;
  resolution: BilingualText;
}

export interface ManualGlossaryItem {
  term: BilingualText;
  definition: BilingualText;
}

export interface GeneratedUserManual {
  productionSlug: string;
  productionNameEn: string;
  productionNameAr: string;
  productionUrl: string;
  audience: ManualAudience;
  generatedAt: string;
  documentTitle: BilingualText;
  versionLabel: string;
  audienceSummary: BilingualText;
  overview: BilingualText;
  prerequisites: BilingualText[];
  quickStartSteps: ManualQuickStartStep[];
  chapters: ManualChapter[];
  troubleshooting: ManualTroubleshootingItem[];
  glossary: ManualGlossaryItem[];
  whatsappOnboardingMsgEn: string;
  whatsappOnboardingMsgAr: string;
}

export interface FunnelLandingBlueprint {
  heroEyebrow: BilingualText;
  heroHeadline: BilingualText;
  heroSubheadline: BilingualText;
  primaryCta: BilingualText;
  trustMarkers: BilingualText[];
  painToSolution: Array<{
    pain: BilingualText;
    solution: BilingualText;
  }>;
  leadMagnetOffer: BilingualText;
  formFields: string[];
  faqs: Array<{
    question: BilingualText;
    answer: BilingualText;
  }>;
}

export interface DripStep {
  dayOffset: number;
  channel: 'whatsapp' | 'email' | 'sms_call';
  goal: BilingualText;
  subjectOrHook: BilingualText;
  bodyEn: string;
  bodyAr: string;
}

export interface GeneratedFunnelKit {
  productionSlug: string;
  productionNameEn: string;
  productionNameAr: string;
  productionUrl: string;
  generatedAt: string;
  landingPage: FunnelLandingBlueprint;
  dripSequence: DripStep[];
}

export type LeadStage =
  | 'new'
  | 'contacted'
  | 'demo_booked'
  | 'proposal'
  | 'won'
  | 'lost';

export interface MarketingLead {
  id: string;
  productionSlug: string;
  name: string;
  company: string;
  city: string;
  whatsapp: string;
  channel: string;
  stage: LeadStage;
  dealValueUsd: number;
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
}
