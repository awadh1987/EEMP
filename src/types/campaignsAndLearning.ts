import type { BilingualText } from './marketing';

export type CampaignFunnelStage = 'awareness' | 'consideration' | 'conversion' | 'retention';

export interface MultiCampaignItem {
  campaignCode: string;
  name: BilingualText;
  platformsInvolved: string[];
  funnelStage: CampaignFunnelStage;
  budgetSharePercent: number;
  budgetUsd: number;
  durationDays: number;
  coreHook: BilingualText;
  targetAudience: BilingualText;
  channels: string[];
  kpiTarget: BilingualText;
  creativeVisualPrompt: string;
  promoVideoPrompt: string;
  voiceoverScriptEn: string;
  voiceoverScriptAr: string;
}

export interface LaunchWaveItem {
  waveNumber: number;
  timeframeLabel: string;
  focusTitle: BilingualText;
  actions: BilingualText;
}

export interface GeneratedMultiCampaignPlan {
  id: string;
  generatedAt: string;
  selectedSlugs: string[];
  totalBudgetUsd: number;
  durationDays: number;
  programTitle: BilingualText;
  executiveOverview: BilingualText;
  sharedAudienceThesis: BilingualText;
  campaigns: MultiCampaignItem[];
  launchTimeline: LaunchWaveItem[];
}

export type PaidAdPlatformId =
  | 'meta'
  | 'tiktok'
  | 'google_search'
  | 'x'
  | 'snapchat'
  | 'linkedin'
  | 'whatsapp_ctwa';

export interface PaidAdVariation {
  variantLabel: string;
  hookEn: string;
  hookAr: string;
  primaryTextEn: string;
  primaryTextAr: string;
  ctaEn: string;
  ctaAr: string;
}

export interface PaidAdSet {
  platform: PaidAdPlatformId;
  platformLabel: string;
  objective: string;
  audienceTargeting: BilingualText;
  dailyBudgetUsd: number;
  estimatedCtr: string;
  estimatedCplUsd: string;
  variations: PaidAdVariation[];
  visualPrompt: string;
  videoPrompt: string;
  voiceoverEn: string;
  voiceoverAr: string;
}

export interface GeneratedPaidAdsKit {
  productionSlug: string;
  productionNameEn: string;
  productionNameAr: string;
  productionUrl: string;
  generatedAt: string;
  campaignOffer: string;
  monthlyBudgetUsd: number;
  campaignStructureSummary: BilingualText;
  biddingStrategy: BilingualText;
  retargetingRules: BilingualText;
  negativeKeywords: string[];
  adSets: PaidAdSet[];
}

export type LearningAudienceLevel =
  | 'public_customers'
  | 'daily_operators'
  | 'sales_partners'
  | 'complete_academy';

export interface LearningModuleItem {
  moduleNumber: number;
  title: BilingualText;
  durationMinutes: number;
  learningObjective: BilingualText;
  stepByStepGuide: BilingualText[];
  visualInstructionPrompt: string;
  videoWalkthroughPrompt: string;
  voiceNarrationEn: string;
  voiceNarrationAr: string;
}

export interface PodcastDialogueTurn {
  speaker: 'Host' | 'Specialist';
  textEn: string;
  textAr: string;
}

export interface LearningQuizQuestion {
  question: BilingualText;
  options: BilingualText[];
  correctIndex: number;
  explanation: BilingualText;
}

export interface GeneratedLearningHub {
  productionSlug: string;
  productionNameEn: string;
  productionNameAr: string;
  productionUrl: string;
  audienceLevel: LearningAudienceLevel;
  generatedAt: string;
  academyTitle: BilingualText;
  welcomePitch: BilingualText;
  estimatedMinutes: number;
  modules: LearningModuleItem[];
  podcastExplainer: {
    episodeTitle: BilingualText;
    hostName: string;
    specialistName: string;
    turns: PodcastDialogueTurn[];
  };
  knowledgeQuiz: LearningQuizQuestion[];
}
