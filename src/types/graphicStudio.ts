export type GraphicFormatId =
  | 'social_square'
  | 'ig_portrait'
  | 'story_reel'
  | 'web_hero'
  | 'print_poster'
  | 'product_showcase'
  | 'widescreen_billboard'
  | 'video_thumbnail';

export type GraphicStyleId =
  | 'architectural_editorial'
  | 'luxury_product'
  | 'swiss_geometric'
  | 'isometric_minimal'
  | 'gulf_heritage_modern'
  | 'documentary_contrast'
  | 'saas_tech_clean'
  | 'warm_matte_packaging';

export type GraphicOverlayLayout = 'bottom_editorial' | 'center_hero' | 'top_minimal' | 'split_band';

export interface GraphicOverlayConfig {
  enabled: boolean;
  language: 'en' | 'ar';
  layout: GraphicOverlayLayout;
  kickerEn: string;
  kickerAr: string;
  headlineEn: string;
  headlineAr: string;
  ctaEn: string;
  ctaAr: string;
  showBrandMark: boolean;
  scrimOpacity: number; // 0 to 0.9
  accentHex: string;
}

export interface GeneratedGraphicAsset {
  id: string;
  tenantSlug: string;
  title: string;
  formatId: GraphicFormatId;
  aspectRatio: '1:1' | '4:5' | '9:16' | '16:9' | '3:4' | '4:3' | '21:9';
  styleId: GraphicStyleId;
  prompt: string;
  brief: string;
  imageDataUrl: string;
  model: string;
  resolution: 'standard' | '1K' | '2K';
  overlay: GraphicOverlayConfig;
  /** Saved client this asset was produced for (absent = agency itself / ad-hoc). */
  clientId?: string;
  createdAtMs: number;
}

export interface GraphicQuickSeed {
  title: string;
  brief: string;
  prompt: string;
  formatId: GraphicFormatId;
  styleId: GraphicStyleId;
  headlineEn: string;
  headlineAr: string;
  kickerEn: string;
  kickerAr: string;
  ctaEn: string;
  ctaAr: string;
}
