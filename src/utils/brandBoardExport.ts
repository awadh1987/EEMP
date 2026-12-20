import { jsPDF } from 'jspdf';
import type { BrandLogoMarkStyle, TenantBrandIdentity } from '../types/enterpriseStudio';
import {
  cleanBrandWordmark,
  deriveSmartMonogram,
  getBrandPaletteColors,
} from './brandDocExport';

export type BrandBoardThemeId = 'editorial' | 'dark' | 'transparent' | 'sand' | 'cobalt';

export interface BrandBoardThemeConfig {
  id: BrandBoardThemeId;
  labelAr: string;
  labelEn: string;
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  border: string;
}

export const BRAND_BOARD_THEMES: BrandBoardThemeConfig[] = [
  {
    id: 'editorial',
    labelAr: 'التحريري الفاتح',
    labelEn: 'Editorial Light',
    bg: '#FFFFFF',
    surface: '#F4F2EE',
    ink: '#181617',
    muted: '#666062',
    border: '#DCD6D0',
  },
  {
    id: 'dark',
    labelAr: 'الداكن الأوبسيديان',
    labelEn: 'Dark Obsidian',
    bg: '#121011',
    surface: '#1D1A1C',
    ink: '#F2ECE8',
    muted: '#A69D98',
    border: '#342F32',
  },
  {
    id: 'transparent',
    labelAr: 'الشفاف الزجاجي',
    labelEn: 'Transparent Glass',
    bg: '#E9F0F7',
    surface: '#F6F9FD',
    ink: '#15202E',
    muted: '#4D5E73',
    border: '#C7D5E4',
  },
  {
    id: 'sand',
    labelAr: 'رمال الأتيليه',
    labelEn: 'Atelier Sand',
    bg: '#F6F0E6',
    surface: '#ECE2D4',
    ink: '#261D18',
    muted: '#6D5E54',
    border: '#D6C7B4',
  },
  {
    id: 'cobalt',
    labelAr: 'أزرق منتصف الليل',
    labelEn: 'Midnight Blueprint',
    bg: '#0B1323',
    surface: '#142138',
    ink: '#EFF4FA',
    muted: '#9AB0C9',
    border: '#24385A',
  },
];

/**
 * Selects an agency-appropriate default presentation board theme from client brief / sector cues.
 * Defaults to Dark Obsidian for luxury / executive / events briefs, or Atelier Sand for hospitality / heritage.
 */
export function resolveDefaultBoardTheme(
  directionHint?: string,
  sectorHint?: string
): BrandBoardThemeId {
  const combined = `${directionHint || ''} ${sectorHint || ''}`.toLowerCase();
  if (/(hospitality|hotel|resort|atelier|heritage|boutique|culinary|cafe|ضيافة|فندق|تراث|حرفي)/.test(combined)) {
    return 'sand';
  }
  if (/(luxury|executive|event|gala|vip|obsidian|premium|finance|ledger|فاخر|تنفيذي|فعاليات|مناسبات|نخبة)/.test(combined)) {
    return 'dark';
  }
  return 'editorial';
}

function getThemeById(themeId: BrandBoardThemeId): BrandBoardThemeConfig {
  return BRAND_BOARD_THEMES.find((t) => t.id === themeId) || BRAND_BOARD_THEMES[0];
}

function safeFileSlug(brand: TenantBrandIdentity): string {
  return (
    cleanBrandWordmark(brand.tenantNameEn || brand.tenantSlug || 'brand-kit')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'brand-kit'
  );
}

function hexToRgbLabel(hex: string): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return 'RGB 15, 118, 110';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `RGB ${r}, ${g}, ${b}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): void {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  let line = '';
  let drawn = 0;
  for (let i = 0; i < words.length; i += 1) {
    const candidate = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(candidate).width > maxWidth && line) {
      ctx.fillText(line, x, y + drawn * lineHeight);
      drawn += 1;
      line = words[i];
      if (drawn >= maxLines - 1) break;
    } else {
      line = candidate;
    }
  }
  if (line && drawn < maxLines) {
    ctx.fillText(line, x, y + drawn * lineHeight);
  }
}

/**
 * Draws any of the 3 crisp vector mark styles onto a 2D canvas square (x, y, size)
 * matching buildVectorMarkInnerSvg in brandDocExport.ts with zero dot-in-square placeholders.
 */
function drawBrandMarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  style: BrandLogoMarkStyle,
  monogram: string,
  primaryHex: string,
  accentHex: string,
  industryHint = ''
): void {
  const s = size / 120;
  const px = (v: number) => x + v * s;
  const py = (v: number) => y + v * s;
  const hint = industryHint.toLowerCase();

  ctx.save();
  ctx.direction = 'ltr';
  drawRoundedRect(ctx, x, y, size, size, 22 * s);
  ctx.fillStyle = primaryHex;
  ctx.fill();

  if (style === 'emblem') {
    // Chamfered octagonal double-ring crest
    const drawOct = (pts: Array<[number, number]>, stroke: string, width: number, dash: number[] = []) => {
      ctx.save();
      ctx.beginPath();
      pts.forEach(([ox, oy], idx) => (idx === 0 ? ctx.moveTo(px(ox), py(oy)) : ctx.lineTo(px(ox), py(oy))));
      ctx.closePath();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width * s;
      ctx.setLineDash(dash.map((d) => d * s));
      ctx.stroke();
      ctx.restore();
    };
    drawOct(
      [[36, 12], [84, 12], [108, 36], [108, 84], [84, 108], [36, 108], [12, 84], [12, 36]],
      'rgba(255,255,255,0.88)',
      2.6
    );
    drawOct(
      [[40, 19], [80, 19], [101, 40], [101, 80], [80, 101], [40, 101], [19, 80], [19, 40]],
      'rgba(255,255,255,0.32)',
      1.2,
      [3, 3]
    );
    // Cardinal accent diamonds
    const drawDiamond = (cx: number, cy: number) => {
      ctx.beginPath();
      ctx.moveTo(px(cx), py(cy - 4));
      ctx.lineTo(px(cx + 4), py(cy));
      ctx.lineTo(px(cx), py(cy + 4));
      ctx.lineTo(px(cx - 4), py(cy));
      ctx.closePath();
      ctx.fillStyle = accentHex;
      ctx.fill();
    };
    drawDiamond(60, 12);
    drawDiamond(60, 108);
    drawDiamond(12, 60);
    drawDiamond(108, 60);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(34 * s)}px Georgia, 'Plus Jakarta Sans', serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(monogram, px(60), py(58));

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 2.4 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px(42), py(81));
    ctx.lineTo(px(78), py(81));
    ctx.stroke();
  } else if (style === 'symbol') {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (/(event|ledger|calendar|book|finance|account|ticket|audit|erp|invoice)/.test(hint)) {
      drawRoundedRect(ctx, px(24), py(26), 72 * s, 68 * s, 10 * s);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3.2 * s;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.72)';
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath();
      ctx.moveTo(px(24), py(46));
      ctx.lineTo(px(96), py(46));
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3.6 * s;
      ctx.beginPath();
      ctx.moveTo(px(42), py(18));
      ctx.lineTo(px(42), py(33));
      ctx.moveTo(px(78), py(18));
      ctx.lineTo(px(78), py(33));
      ctx.moveTo(px(38), py(61));
      ctx.lineTo(px(66), py(61));
      ctx.moveTo(px(38), py(74));
      ctx.lineTo(px(56), py(74));
      ctx.stroke();

      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.moveTo(px(72), py(56));
      ctx.lineTo(px(84), py(56));
      ctx.lineTo(px(84), py(84));
      ctx.lineTo(px(78), py(78));
      ctx.lineTo(px(72), py(84));
      ctx.closePath();
      ctx.fill();
    } else if (/(tech|ai|cloud|saas|data|soft|digital|cyber|platform|system)/.test(hint)) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4 * s;
      ctx.beginPath();
      ctx.moveTo(px(30), py(78));
      ctx.lineTo(px(60), py(24));
      ctx.lineTo(px(90), py(78));
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.moveTo(px(40), py(88));
      ctx.lineTo(px(60), py(52));
      ctx.lineTo(px(80), py(88));
      ctx.stroke();

      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.moveTo(px(60), py(64));
      ctx.lineTo(px(70), py(74));
      ctx.lineTo(px(60), py(84));
      ctx.lineTo(px(50), py(74));
      ctx.closePath();
      ctx.fill();
    } else if (/(hotel|hospitality|luxury|estate|arch|build|design|interior|property)/.test(hint)) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3.6 * s;
      ctx.beginPath();
      ctx.moveTo(px(28), py(94));
      ctx.lineTo(px(28), py(54));
      ctx.bezierCurveTo(px(28), py(36), px(42), py(24), px(60), py(24));
      ctx.bezierCurveTo(px(78), py(24), px(92), py(36), px(92), py(54));
      ctx.lineTo(px(92), py(94));
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.58)';
      ctx.lineWidth = 2.6 * s;
      ctx.beginPath();
      ctx.moveTo(px(42), py(94));
      ctx.lineTo(px(42), py(58));
      ctx.bezierCurveTo(px(42), py(47), px(50), py(39), px(60), py(39));
      ctx.bezierCurveTo(px(70), py(39), px(78), py(47), px(78), py(58));
      ctx.lineTo(px(78), py(94));
      ctx.stroke();

      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.moveTo(px(60), py(16));
      ctx.lineTo(px(66), py(26));
      ctx.lineTo(px(60), py(34));
      ctx.lineTo(px(54), py(26));
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.beginPath();
      ctx.moveTo(px(28), py(86));
      ctx.lineTo(px(46), py(28));
      ctx.lineTo(px(64), py(28));
      ctx.lineTo(px(46), py(86));
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.moveTo(px(56), py(92));
      ctx.lineTo(px(74), py(34));
      ctx.lineTo(px(92), py(34));
      ctx.lineTo(px(74), py(92));
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.moveTo(px(68), py(28));
      ctx.lineTo(px(92), py(28));
      ctx.lineTo(px(84), py(48));
      ctx.lineTo(px(60), py(48));
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Architectural / Geometric Monogram
    ctx.strokeStyle = 'rgba(255,255,255,0.48)';
    ctx.lineWidth = 2.4 * s;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(px(16), py(34));
    ctx.lineTo(px(16), py(16));
    ctx.lineTo(px(34), py(16));
    ctx.moveTo(px(86), py(16));
    ctx.lineTo(px(104), py(16));
    ctx.lineTo(px(104), py(34));
    ctx.moveTo(px(104), py(86));
    ctx.lineTo(px(104), py(104));
    ctx.lineTo(px(86), py(104));
    ctx.moveTo(px(34), py(104));
    ctx.lineTo(px(16), py(104));
    ctx.lineTo(px(16), py(86));
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.5 * s;
    ctx.beginPath();
    ctx.moveTo(px(24), py(94));
    ctx.lineTo(px(96), py(26));
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(42 * s)}px 'Plus Jakarta Sans', 'Helvetica Neue', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(monogram, px(60), py(58));

    drawRoundedRect(ctx, px(40), py(84), 40 * s, 4 * s, 2 * s);
    ctx.fillStyle = accentHex;
    ctx.fill();
  }

  ctx.restore();
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Pure 1600x900 2-page agency-grade Brand Presentation Board renderer.
 * Strictly separates Arabic (RTL) and English (LTR) lines so bidi reordering never scrambles punctuation.
 */
export function renderBrandBoardCanvas(
  canvas: HTMLCanvasElement,
  brand: TenantBrandIdentity,
  opts: {
    themeId: BrandBoardThemeId;
    page: 1 | 2;
    isAr: boolean;
    marketsLabel?: string;
    logoStyle?: BrandLogoMarkStyle;
    industryHint?: string;
  }
): void {
  const W = 1600;
  const H = 900;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pal = getThemeById(opts.themeId);
  const colors = getBrandPaletteColors(brand);
  const isAr = opts.isAr;
  const cleanEn = cleanBrandWordmark(brand.tenantNameEn);
  const cleanAr = cleanBrandWordmark(brand.tenantNameAr);
  const displayName = isAr ? cleanAr : cleanEn;
  const monogram = deriveSmartMonogram(brand.tenantNameEn, brand.tenantNameAr);
  const markStyle: BrandLogoMarkStyle = opts.logoStyle || brand.logoStyle || 'architectural';
  const industryHint = opts.industryHint || `${brand.archetype?.en || ''} ${brand.tenantNameEn || ''}`;

  const enDisplay = "'Plus Jakarta Sans', 'Helvetica Neue', sans-serif";
  const arFont = "'IBM Plex Sans Arabic', system-ui, sans-serif";
  const monoFont = "'JetBrains Mono', ui-monospace, monospace";
  const activeFont = isAr ? arFont : enDisplay;

  const pad = 72;
  const innerW = W - pad * 2;

  ctx.save();
  // Background & refined architectural outer border
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.25;
  ctx.strokeRect(48, 44, W - 96, H - 88);

  // Header strip — strictly single-language per draw call (no mixed bidi)
  const headerY = 92;
  ctx.fillStyle = pal.muted;
  ctx.font = `600 17px ${activeFont}`;
  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.textAlign = isAr ? 'right' : 'left';
  ctx.fillText(
    isAr ? `دليل الهوية البصرية — ${pal.labelAr}` : `BRAND IDENTITY SYSTEM  /  ${pal.labelEn.toUpperCase()}`,
    isAr ? W - pad : pad,
    headerY
  );

  // Sheet indicator on opposite edge (LTR clean numerals/label)
  ctx.direction = 'ltr';
  ctx.textAlign = isAr ? 'left' : 'right';
  ctx.font = `600 15px ${monoFont}`;
  ctx.fillText(
    opts.page === 1 ? 'SHEET 01 / 02 — IDENTITY & PALETTE' : 'SHEET 02 / 02 — TYPOGRAPHY & PILLARS',
    isAr ? pad : W - pad,
    headerY
  );

  ctx.strokeStyle = pal.border;
  ctx.beginPath();
  ctx.moveTo(pad, 114);
  ctx.lineTo(W - pad, 114);
  ctx.stroke();

  if (opts.page === 1) {
    // LEFT HERO BLOCK: Wordmark, Archetype, Tagline (generous whitespace)
    const leftX = pad;
    const heroW = 920;

    // Accent eyebrow bar
    drawRoundedRect(ctx, leftX, 156, 48, 5, 2.5);
    ctx.fillStyle = colors.accent;
    ctx.fill();

    // Primary clean wordmark (separated LTR/RTL)
    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.textAlign = isAr ? 'right' : 'left';
    const textEdge = isAr ? leftX + heroW : leftX;
    ctx.fillStyle = pal.ink;
    ctx.font = `800 62px ${activeFont}`;
    ctx.fillText(displayName.slice(0, 28), textEdge, 232);

    // Secondary language wordmark on its own dedicated line only if different
    let cursorY = 278;
    if (cleanEn.toLowerCase() !== cleanAr.toLowerCase()) {
      ctx.direction = isAr ? 'ltr' : 'rtl';
      ctx.textAlign = isAr ? 'left' : 'right';
      ctx.fillStyle = pal.muted;
      ctx.font = `600 24px ${isAr ? enDisplay : arFont}`;
      ctx.fillText((isAr ? cleanEn : cleanAr).slice(0, 34), isAr ? leftX : leftX + heroW, 274);
      cursorY = 316;
    }

    // Archetype line (single language)
    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.textAlign = isAr ? 'right' : 'left';
    ctx.fillStyle = colors.primary;
    ctx.font = `600 21px ${activeFont}`;
    ctx.fillText((isAr ? brand.archetype.ar : brand.archetype.en).slice(0, 62), textEdge, cursorY);

    // Tagline paragraph (single language, generous leading)
    ctx.fillStyle = pal.muted;
    ctx.font = `400 24px ${activeFont}`;
    wrapCanvasText(
      ctx,
      isAr ? brand.tagline.ar : brand.tagline.en,
      textEdge,
      cursorY + 46,
      heroW,
      36,
      2
    );

    // RIGHT BLOCK: Clear-Space & Logo Construction Preview Box
    const boxX = 1044;
    const boxY = 148;
    const boxW = W - pad - boxX; // 484
    const boxH = 310;

    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 16);
    ctx.fillStyle = pal.surface;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Box label (single language)
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.muted;
    ctx.font = `600 12px ${monoFont}`;
    ctx.fillText('CLEAR-SPACE & MARK CONSTRUCTION  (1x)', boxX + 22, boxY + 30);

    // Dashed clear-space frame around the 156x156 mark
    const markSize = 156;
    const markX = boxX + Math.round((boxW - markSize) / 2);
    const markY = boxY + 86;
    const clearPad = 32;

    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = colors.accent;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(markX - clearPad, markY - clearPad, markSize + clearPad * 2, markSize + clearPad * 2);
    ctx.restore();

    // Clear-space "x" measurement markers
    ctx.fillStyle = colors.accent;
    ctx.font = `700 12px ${monoFont}`;
    ctx.textAlign = 'center';
    ctx.fillText('1x', markX + markSize / 2, markY - clearPad - 8);
    ctx.fillText('1x', markX - clearPad - 16, markY + markSize / 2 + 4);

    // Render crisp active vector mark inside clear-space box
    drawBrandMarkOnCanvas(
      ctx,
      markX,
      markY,
      markSize,
      markStyle,
      monogram,
      colors.primary,
      colors.accent,
      industryHint
    );

    // Style caption at bottom of box
    ctx.fillStyle = pal.muted;
    ctx.font = `500 12px ${monoFont}`;
    ctx.textAlign = 'center';
    const styleCaption =
      markStyle === 'emblem'
        ? `STYLE: EMBLEM SEAL  ·  MONOGRAM: ${monogram}`
        : markStyle === 'symbol'
        ? `STYLE: ABSTRACT SYMBOL  ·  MONOGRAM: ${monogram}`
        : `STYLE: ARCHITECTURAL  ·  MONOGRAM: ${monogram}`;
    ctx.fillText(styleCaption, boxX + boxW / 2, boxY + boxH - 18);

    // BOTTOM SECTION: 6-Swatch Color System with HEX + RGB + Usage
    const swSectionY = 500;
    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.textAlign = isAr ? 'right' : 'left';
    ctx.fillStyle = pal.ink;
    ctx.font = `700 16px ${activeFont}`;
    ctx.fillText(
      isAr ? 'لوحة الألوان المعتمدة ومواصفات الاستخدام' : 'COLOR SYSTEM  —  HEX, RGB & USAGE ROLES',
      isAr ? W - pad : pad,
      swSectionY
    );

    const swatches = brand.palette.slice(0, 6);
    const swGap = 20;
    const swW = (innerW - swGap * (swatches.length - 1)) / Math.max(1, swatches.length);
    const swY = 524;
    const swH = 166;

    swatches.forEach((sw, idx) => {
      const sx = pad + idx * (swW + swGap);
      drawRoundedRect(ctx, sx, swY, swW, swH, 12);
      ctx.fillStyle = sw.hex;
      ctx.fill();
      ctx.strokeStyle = pal.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Swatch Name (single language)
      ctx.direction = isAr ? 'rtl' : 'ltr';
      ctx.textAlign = isAr ? 'right' : 'left';
      const labelEdge = isAr ? sx + swW : sx;
      ctx.fillStyle = pal.ink;
      ctx.font = `700 15px ${activeFont}`;
      ctx.fillText((isAr ? sw.nameAr : sw.nameEn).slice(0, 22), labelEdge, swY + swH + 28);

      // HEX + RGB (always LTR monospace for exact technical clarity)
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.fillStyle = pal.ink;
      ctx.font = `700 14px ${monoFont}`;
      ctx.fillText(sw.hex.toUpperCase(), sx, swY + swH + 54);

      ctx.fillStyle = pal.muted;
      ctx.font = `500 12px ${monoFont}`;
      ctx.fillText(hexToRgbLabel(sw.hex), sx, swY + swH + 74);

      // Short usage role (single language)
      ctx.direction = isAr ? 'rtl' : 'ltr';
      ctx.textAlign = isAr ? 'right' : 'left';
      ctx.fillStyle = pal.muted;
      ctx.font = `400 12.5px ${activeFont}`;
      wrapCanvasText(ctx, isAr ? sw.usageAr : sw.usageEn, labelEdge, swY + swH + 98, swW, 17, 2);
    });
  } else {
    // SHEET 2: Typography Hierarchy (strictly separated EN / AR / Mono rows) + Core Values + Messaging Pillars
    const leftX = pad;
    const colW = 680;
    const rightX = pad + colW + 56;
    const rightW = W - pad - rightX;

    // Section Title — Typography
    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.textAlign = isAr ? 'right' : 'left';
    ctx.fillStyle = pal.ink;
    ctx.font = `700 16px ${activeFont}`;
    ctx.fillText(
      isAr ? 'التسلسل الهرمي للخطوط (عربي وإنجليزي)' : 'TYPOGRAPHY HIERARCHY  —  DISPLAY / ARABIC / MONO',
      isAr ? leftX + colW : leftX,
      160
    );

    const typeBoxY = 182;
    const typeBoxH = 340;
    drawRoundedRect(ctx, leftX, typeBoxY, colW, typeBoxH, 14);
    ctx.fillStyle = pal.surface;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.stroke();

    // Row 1: Display English (strict LTR)
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = colors.primary;
    ctx.font = `700 11px ${monoFont}`;
    ctx.fillText(`01  DISPLAY & UI (EN)  —  ${brand.typography.displayEn} / ${brand.typography.bodyEn}`, leftX + 28, typeBoxY + 34);
    ctx.fillStyle = pal.ink;
    ctx.font = `800 42px ${enDisplay}`;
    ctx.fillText('Aa Bb Cc  123', leftX + 28, typeBoxY + 86);

    ctx.strokeStyle = pal.border;
    ctx.beginPath();
    ctx.moveTo(leftX + 28, typeBoxY + 112);
    ctx.lineTo(leftX + colW - 28, typeBoxY + 112);
    ctx.stroke();

    // Row 2: Arabic Primary (strict RTL in its own dedicated row — zero inline mixing!)
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = colors.primary;
    ctx.font = `700 11px ${monoFont}`;
    ctx.fillText(`02  ARABIC EDITORIAL (AR)  —  ${brand.typography.arabicFont}`, leftX + 28, typeBoxY + 140);

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = pal.ink;
    ctx.font = `700 38px ${arFont}`;
    ctx.fillText('أبجد هوز حطي كلمن', leftX + colW - 28, typeBoxY + 194);

    ctx.strokeStyle = pal.border;
    ctx.beginPath();
    ctx.moveTo(leftX + 28, typeBoxY + 224);
    ctx.lineTo(leftX + colW - 28, typeBoxY + 224);
    ctx.stroke();

    // Row 3: Mono / Tabular Data (strict LTR)
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = colors.primary;
    ctx.font = `700 11px ${monoFont}`;
    ctx.fillText(`03  MONO & DATA  —  ${brand.typography.monoFont}`, leftX + 28, typeBoxY + 254);
    ctx.fillStyle = pal.ink;
    ctx.font = `600 24px ${monoFont}`;
    ctx.fillText(`0123456789   ${colors.primary}   ${monogram}-2026`, leftX + 28, typeBoxY + 298);

    // Core Values 2x2 grid below Typography
    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.textAlign = isAr ? 'right' : 'left';
    ctx.fillStyle = pal.ink;
    ctx.font = `700 16px ${activeFont}`;
    ctx.fillText(
      isAr ? 'القيم الأساسية للعلامة التجارية' : 'CORE BRAND VALUES',
      isAr ? leftX + colW : leftX,
      572
    );

    const valGap = 16;
    const valW = (colW - valGap) / 2;
    brand.coreValues.slice(0, 4).forEach((val, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const vx = leftX + col * (valW + valGap);
      const vy = 594 + row * 102;
      drawRoundedRect(ctx, vx, vy, valW, 84, 10);
      ctx.fillStyle = pal.surface;
      ctx.fill();
      ctx.strokeStyle = pal.border;
      ctx.stroke();

      ctx.fillStyle = colors.primary;
      ctx.fillRect(isAr ? vx + valW - 5 : vx, vy + 14, 5, 56);

      ctx.direction = isAr ? 'rtl' : 'ltr';
      ctx.textAlign = isAr ? 'right' : 'left';
      ctx.fillStyle = pal.ink;
      ctx.font = `700 18px ${activeFont}`;
      ctx.fillText((isAr ? val.ar : val.en).slice(0, 28), isAr ? vx + valW - 22 : vx + 22, vy + 49);
    });

    // RIGHT COLUMN: Messaging Pillars & Proof Points
    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.textAlign = isAr ? 'right' : 'left';
    ctx.fillStyle = pal.ink;
    ctx.font = `700 16px ${activeFont}`;
    ctx.fillText(
      isAr ? 'الركائز التواصلية ونقاط الإثبات' : 'MESSAGING PILLARS & PROOF POINTS',
      isAr ? rightX + rightW : rightX,
      160
    );

    brand.messagingPillars.slice(0, 3).forEach((pillar, idx) => {
      const py = 182 + idx * 204;
      const ph = 184;
      drawRoundedRect(ctx, rightX, py, rightW, ph, 14);
      ctx.fillStyle = pal.surface;
      ctx.fill();
      ctx.strokeStyle = pal.border;
      ctx.stroke();

      // Index pill (LTR)
      ctx.direction = 'ltr';
      drawRoundedRect(ctx, rightX + 24, py + 22, 38, 24, 6);
      ctx.fillStyle = colors.primary;
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 12px ${monoFont}`;
      ctx.textAlign = 'center';
      ctx.fillText(`0${idx + 1}`, rightX + 43, py + 38);

      // Pillar title (single language)
      ctx.direction = isAr ? 'rtl' : 'ltr';
      ctx.textAlign = isAr ? 'right' : 'left';
      const pEdge = isAr ? rightX + rightW - 24 : rightX + 76;
      ctx.fillStyle = pal.ink;
      ctx.font = `700 20px ${activeFont}`;
      ctx.fillText((isAr ? pillar.pillar.ar : pillar.pillar.en).slice(0, 44), pEdge, py + 41);

      // Proof point (single language)
      ctx.fillStyle = pal.muted;
      ctx.font = `400 15.5px ${activeFont}`;
      wrapCanvasText(
        ctx,
        isAr ? pillar.proofPoint.ar : pillar.proofPoint.en,
        isAr ? rightX + rightW - 24 : rightX + 24,
        py + 82,
        rightW - 48,
        24,
        2
      );

      // Headline sample (single language, accent color)
      ctx.fillStyle = colors.accent;
      ctx.font = `600 15px ${activeFont}`;
      ctx.fillText(
        (isAr ? pillar.headlineSample.ar : pillar.headlineSample.en).slice(0, 54),
        isAr ? rightX + rightW - 24 : rightX + 24,
        py + 154
      );
    });
  }

  // Clean LTR technical footer bar (no mixed bidi, no hardcoded agency text)
  const hostClean = (brand.tenantUrl || '').replace(/^https?:\/\//i, '').replace(/\/$/, '');
  const footerParts = [
    cleanEn,
    `THEME: ${pal.labelEn.toUpperCase()}`,
    `PRIMARY: ${colors.primary}`,
    hostClean || opts.marketsLabel || '',
    new Date().toISOString().slice(0, 10),
  ].filter(Boolean);

  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.fillStyle = pal.muted;
  ctx.font = `500 12px ${monoFont}`;
  ctx.fillText(footerParts.join('   ·   ').slice(0, 130), pad, H - 62);
  ctx.restore();
}

export function renderTransparentMonogramCanvas(
  brand: TenantBrandIdentity,
  logoStyle?: BrandLogoMarkStyle,
  industryHint?: string
): HTMLCanvasElement {
  const colors = getBrandPaletteColors(brand);
  const monogram = deriveSmartMonogram(brand.tenantNameEn, brand.tenantNameAr);
  const style: BrandLogoMarkStyle = logoStyle || brand.logoStyle || 'architectural';
  const hint = industryHint || `${brand.archetype?.en || ''} ${brand.tenantNameEn || ''}`;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 1024, 1024);
    drawBrandMarkOnCanvas(ctx, 88, 88, 848, style, monogram, colors.primary, colors.accent, hint);
  }
  return canvas;
}

export async function downloadBrandBoardPng(
  brand: TenantBrandIdentity,
  themeId: BrandBoardThemeId,
  page: 1 | 2,
  isAr: boolean,
  marketsLabel?: string,
  logoStyle?: BrandLogoMarkStyle,
  industryHint?: string
): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 900;
  renderBrandBoardCanvas(canvas, brand, { themeId, page, isAr, marketsLabel, logoStyle, industryHint });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Unable to export brand board PNG.');
  triggerBlobDownload(blob, `${safeFileSlug(brand)}-brand-board-p${page}.png`);
}

export async function downloadTransparentMonogramPng(
  brand: TenantBrandIdentity,
  logoStyle?: BrandLogoMarkStyle,
  industryHint?: string
): Promise<void> {
  const canvas = renderTransparentMonogramCanvas(brand, logoStyle, industryHint);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Unable to export monogram PNG.');
  triggerBlobDownload(blob, `${safeFileSlug(brand)}-monogram-transparent-1024.png`);
}

export async function downloadBrandKitPdf(
  brand: TenantBrandIdentity,
  themeId: BrandBoardThemeId,
  isAr: boolean,
  marketsLabel?: string,
  logoStyle?: BrandLogoMarkStyle,
  industryHint?: string
): Promise<void> {
  const c1 = document.createElement('canvas');
  c1.width = 1600;
  c1.height = 900;
  renderBrandBoardCanvas(c1, brand, { themeId, page: 1, isAr, marketsLabel, logoStyle, industryHint });

  const c2 = document.createElement('canvas');
  c2.width = 1600;
  c2.height = 900;
  renderBrandBoardCanvas(c2, brand, { themeId, page: 2, isAr, marketsLabel, logoStyle, industryHint });

  const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [1600, 900] });
  pdf.addImage(c1.toDataURL('image/png'), 'PNG', 0, 0, 1600, 900);
  pdf.addPage([1600, 900], 'landscape');
  pdf.addImage(c2.toDataURL('image/png'), 'PNG', 0, 0, 1600, 900);
  pdf.save(`${safeFileSlug(brand)}-brand-kit.pdf`);
}

export function buildBrandBoardZipAssets(
  brand: TenantBrandIdentity,
  themeId: BrandBoardThemeId = 'editorial',
  isAr = false,
  marketsLabel?: string,
  logoStyle?: BrandLogoMarkStyle,
  industryHint?: string
): { coverPngBase64: string; systemPngBase64: string; monogramPngBase64: string } {
  const c1 = document.createElement('canvas');
  c1.width = 1600;
  c1.height = 900;
  renderBrandBoardCanvas(c1, brand, { themeId, page: 1, isAr, marketsLabel, logoStyle, industryHint });

  const c2 = document.createElement('canvas');
  c2.width = 1600;
  c2.height = 900;
  renderBrandBoardCanvas(c2, brand, { themeId, page: 2, isAr, marketsLabel, logoStyle, industryHint });

  const mono = renderTransparentMonogramCanvas(brand, logoStyle, industryHint);

  return {
    coverPngBase64: c1.toDataURL('image/png').replace(/^data:image\/png;base64,/, ''),
    systemPngBase64: c2.toDataURL('image/png').replace(/^data:image\/png;base64,/, ''),
    monogramPngBase64: mono.toDataURL('image/png').replace(/^data:image\/png;base64,/, ''),
  };
}
