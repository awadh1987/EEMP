import type { BilingualText } from './marketing';

export interface SynergyBundle {
  bundleName: BilingualText;
  platformsInvolved: string[];
  targetCustomer: BilingualText;
  valuePitch: BilingualText;
  whatsappCrossSellEn: string;
  whatsappCrossSellAr: string;
  estimatedLift: string;
}

export interface PortfolioSynergyReport {
  generatedAt: string;
  executiveThesis: BilingualText;
  bundles: SynergyBundle[];
  sharedGrowthPlays: {
    playTitle: BilingualText;
    execution: BilingualText;
    impact: BilingualText;
  }[];
}

export interface CompetitorRow {
  alternative: BilingualText;
  theirStrength: BilingualText;
  theirGap: BilingualText;
  ourWinningEdge: BilingualText;
}

export interface ObjectionHandler {
  objection: BilingualText;
  rebuttalEn: string;
  rebuttalAr: string;
  proofPoint: BilingualText;
}

export interface OfferTier {
  tierName: BilingualText;
  idealFor: BilingualText;
  suggestedPriceRange: string;
  keyInclusions: BilingualText;
  closingHook: BilingualText;
}

export interface SalesBattlecard {
  productionSlug: string;
  generatedAt: string;
  competitors: CompetitorRow[];
  objections: ObjectionHandler[];
  offerTiers: OfferTier[];
}

export interface RefinedCopyPack {
  instruction: string;
  generatedAt: string;
  whatsappBroadcast: BilingualText;
  socialPost: BilingualText;
  salesCallOpener: BilingualText;
  promoHook: BilingualText;
}

export interface ChecklistTask {
  id: string;
  phase: 'seo_trust' | 'week_1' | 'week_2' | 'week_3' | 'week_4' | 'custom';
  titleEn: string;
  titleAr: string;
  completed: boolean;
}
