import type { BilingualText } from './marketing';

export type SocialPlatformId =
  | 'x'
  | 'whatsapp'
  | 'facebook'
  | 'instagram'
  | 'tiktok'
  | 'linkedin';

export type ImageAssetKind =
  | 'square_feed'
  | 'portrait_feed'
  | 'story_vertical'
  | 'wide_banner';

export type VideoAspectRatio = '9:16' | '16:9';

export interface BrandPalette {
  primary: string;
  secondary: string;
  accent: string;
  darkBg: string;
  lightBg: string;
}

export interface BrandIdentitySpec {
  brandNameEn: string;
  brandNameAr: string;
  tagline: BilingualText;
  palette: BrandPalette;
  svgInnerElements: string; // Strictly sanitized geometric SVG shapes inside 0 0 120 120
  monogram: string;
  ogTitleEn: string;
  ogTitleAr: string;
  ogDescriptionEn: string;
  ogDescriptionAr: string;
}

export interface ImageCreativeSpec {
  kind: ImageAssetKind;
  labelEn: string;
  labelAr: string;
  width: number;
  height: number;
  kicker: BilingualText;
  headline: BilingualText;
  subheadline: BilingualText;
  cta: BilingualText;
  highlights: BilingualText[];
}

export interface VideoSceneSpec {
  sceneNumber: number;
  durationSec: number;
  kicker: BilingualText;
  headline: BilingualText;
  body: BilingualText;
  accentStyle: 'primary' | 'accent' | 'dark';
}

export interface SocialPostSpec {
  platform: SocialPlatformId;
  platformLabel: string;
  bestTimeMena: string;
  recommendedAsset: string;
  captionEn: string;
  captionAr: string;
  hashtagsEn: string[];
  hashtagsAr: string[];
  utmUrl: string;
}

export interface MediaMarketingPackage {
  productionSlug: string;
  productionNameEn: string;
  productionNameAr: string;
  productionUrl: string;
  generatedAt: string;
  brand: BrandIdentitySpec;
  imageSpecs: ImageCreativeSpec[];
  videoScenes: VideoSceneSpec[];
  socialPosts: SocialPostSpec[];
  publishedPlatforms: Partial<Record<SocialPlatformId, string>>;
}

export interface RenderedImageAsset {
  kind: ImageAssetKind;
  filename: string;
  labelEn: string;
  labelAr: string;
  width: number;
  height: number;
  dataUrl: string;
}

export interface RenderedFaviconAsset {
  size: number;
  filename: string;
  label: string;
  dataUrl: string;
}

export interface RenderedBrandAssets {
  logoMarkSvg: string;
  logoMarkPng512: string;
  logoWordmarkPng: string;
  favicons: RenderedFaviconAsset[];
  headHtmlSnippet: string;
  manifestJson: string;
}

export interface RenderedVideoAsset {
  aspectRatio: VideoAspectRatio;
  width: number;
  height: number;
  durationSec: number;
  mimeType: string;
  extension: string;
  filename: string;
  blobUrl: string;
  blob: Blob;
}
