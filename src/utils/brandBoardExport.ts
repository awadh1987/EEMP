import { jsPDF } from 'jspdf';
import type { TenantBrandIdentity } from '../types/enterpriseStudio';
import { getBrandPaletteColors } from './brandDocExport';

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
    surface: '#F1EFEA',
    ink: '#1E1B1C',
    muted: '#665F61',
    border: '#D6D0CB',
  },
  {
    id: 'dark',
    labelAr: 'الداكن الأوبسيديان',
    labelEn: 'Dark Obsidian',
    bg: '#141213',
    surface: '#221E20',
    ink: '#EFE8E4',
    muted: '#ABA29D',
    border: '#3A3437',
  },
  {
    id: 'transparent',
    labelAr: 'الشفاف الزجاجي',
    labelEn: 'Transparent Glass',
    bg: '#E8EFF6',
    surface: '#F5F8FC',
    ink: '#16202E',
    muted: '#4E5D70',
    border: '#C5D3E3',
  },
  {
    id: 'sand',
    labelAr: 'رمال الأتيليه',
    labelEn: 'Atelier Sand',
    bg: '#F5EFE6',
    surface: '#EAE0D2',
    ink: '#291F1A',
    muted: '#6E5E54',
    border: '#D5C6B3',
  },
  {
    id: 'cobalt',
    labelAr: 'أزرق منتصف الليل',
    labelEn: 'Midnight Blueprint',
    bg: '#0C1424',
    surface: '#16233B',
    ink: '#EEF3FA',
    muted: '#9FB1C8',
    border: '#263B5E',
  },
];

function getThemeById(themeId: BrandBoardThemeId): BrandBoardThemeConfig {
  return BRAND_BOARD_THEMES.find((t) => t.id === themeId) || BRAND_BOARD_THEMES[0];
}

function safeFileSlug(brand: TenantBrandIdentity): string {
  return (brand.tenantNameEn || brand.tenantSlug || 'brand-kit')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'brand-kit';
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
 * Pure 1600x900 2-page client-scoped Brand Presentation Board renderer.
 * Supports full RTL/LTR directionality, 5 editorial board themes, and live brand palette swatches.
 */
export function renderBrandBoardCanvas(
  canvas: HTMLCanvasElement,
  brand: TenantBrandIdentity,
  opts: {
    themeId: BrandBoardThemeId;
    page: 1 | 2;
    isAr: boolean;
    marketsLabel?: string;
  }
): void {
  const W = canvas.width || 1600;
  const H = canvas.height || 900;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pal = getThemeById(opts.themeId);
  const colors = getBrandPaletteColors(brand);
  const isAr = opts.isAr;
  const displayName = (isAr ? brand.tenantNameAr : brand.tenantNameEn) || brand.tenantNameEn;
  const archetype = isAr ? brand.archetype.ar : brand.archetype.en;
  const tagline = isAr ? brand.tagline.ar : brand.tagline.en;
  const monogram = (brand.monogram || displayName.slice(0, 2) || 'BR').toUpperCase();
  const displayFont = isAr
    ? "'IBM Plex Sans Arabic', Georgia, serif"
    : "'Plus Jakarta Sans', Georgia, serif";
  const sansFont = isAr
    ? "'IBM Plex Sans Arabic', system-ui, sans-serif"
    : "'Plus Jakarta Sans', system-ui, sans-serif";
  const hostClean = (brand.tenantUrl || '')
    .replace(/^https?:\/\//i, '')
    .replace(/\/$/, '');
  const metaRight =
    opts.page === 1
      ? [opts.marketsLabel, hostClean].filter(Boolean).join(' · ') || pal.labelEn.toUpperCase()
      : isAr
      ? 'اللوحة 02 / 02 · الخطوط والرسائل المحورية'
      : 'SHEET 02 / 02 · TYPOGRAPHY & MESSAGING PILLARS';
  const metaLeft = isAr
    ? `دليل الهوية البصرية · ${pal.labelAr}`
    : `BRAND IDENTITY BOARD · ${pal.labelEn.toUpperCase()}`;

  ctx.save();
  ctx.direction = isAr ? 'rtl' : 'ltr';

  // Background & architectural frame
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = Math.max(1, W / 1600);
  ctx.strokeRect(W * 0.04, H * 0.06, W * 0.92, H * 0.88);

  // Header strip
  const startEdge = isAr ? W * 0.935 : W * 0.065;
  const endEdge = isAr ? W * 0.065 : W * 0.935;
  ctx.fillStyle = pal.muted;
  ctx.font = `600 ${Math.round(W * 0.0125)}px ${sansFont}`;
  ctx.textAlign = isAr ? 'right' : 'left';
  ctx.fillText(metaLeft, startEdge, H * 0.115);
  ctx.textAlign = isAr ? 'left' : 'right';
  ctx.fillText(metaRight.slice(0, 64), endEdge, H * 0.115);

  ctx.beginPath();
  ctx.moveTo(W * 0.065, H * 0.14);
  ctx.lineTo(W * 0.935, H * 0.14);
  ctx.stroke();

  if (opts.page === 1) {
    // Monogram tile
    const mSize = Math.round(W * 0.125);
    const mX = isAr ? W * 0.935 - mSize : W * 0.065;
    const mY = H * 0.2;
    drawRoundedRect(ctx, mX, mY, mSize, mSize, 16);
    ctx.fillStyle = colors.primary;
    ctx.fill();

    drawRoundedRect(ctx, mX + 12, mY + 12, mSize - 24, mSize - 24, 10);
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(mSize * 0.38)}px ${displayFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(monogram, mX + mSize / 2, mY + mSize * 0.52);
    ctx.textBaseline = 'alphabetic';

    // Brand name, archetype & tagline
    const textAnchor = isAr ? mX - W * 0.032 : mX + mSize + W * 0.032;
    ctx.textAlign = isAr ? 'right' : 'left';
    ctx.fillStyle = pal.ink;
    ctx.font = `700 ${Math.round(W * 0.042)}px ${displayFont}`;
    ctx.fillText(displayName.slice(0, 38), textAnchor, mY + mSize * 0.42);

    ctx.fillStyle = pal.muted;
    ctx.font = `500 ${Math.round(W * 0.0155)}px ${sansFont}`;
    wrapCanvasText(ctx, archetype, textAnchor, mY + mSize * 0.72, W * 0.62, W * 0.023, 2);

    ctx.fillStyle = pal.ink;
    ctx.font = `400 ${Math.round(W * 0.0185)}px ${displayFont}`;
    wrapCanvasText(ctx, tagline, startEdge, H * 0.48, W * 0.84, W * 0.027, 2);

    // 6-Swatch Brand Palette Row
    const swatches = brand.palette.slice(0, 6);
    const swGap = W * 0.014;
    const swW = (W * 0.87 - swGap * Math.max(1, swatches.length - 1)) / Math.max(1, swatches.length);
    const swY = H * 0.59;
    const swH = H * 0.19;

    swatches.forEach((sw, idx) => {
      const sx = W * 0.065 + idx * (swW + swGap);
      drawRoundedRect(ctx, sx, swY, swW, swH, 10);
      ctx.fillStyle = sw.hex;
      ctx.fill();
      ctx.strokeStyle = pal.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = pal.ink;
      ctx.font = `600 ${Math.round(W * 0.0105)}px ${sansFont}`;
      ctx.textAlign = 'left';
      ctx.fillText((isAr ? sw.nameAr : sw.nameEn).slice(0, 18), sx, swY + swH + H * 0.042);

      ctx.fillStyle = pal.muted;
      ctx.font = `500 ${Math.round(W * 0.0105)}px monospace`;
      ctx.fillText(sw.hex.toUpperCase(), sx, swY + swH + H * 0.072);
    });
  } else {
    // Sheet 2: Bilingual Typography Specimen + Core Values + Messaging Pillars
    const leftColX = W * 0.065;
    const rightColX = W * 0.51;
    const colW = W * 0.415;

    ctx.textAlign = 'left';
    ctx.fillStyle = pal.ink;
    ctx.font = `700 ${Math.round(W * 0.014)}px ${sansFont}`;
    ctx.fillText(
      isAr ? 'نظام الخطوط الثنائي اللغة' : 'TYPOGRAPHY & BILINGUAL SYSTEM',
      leftColX,
      H * 0.215
    );

    drawRoundedRect(ctx, leftColX, H * 0.245, colW, H * 0.28, 12);
    ctx.fillStyle = pal.surface;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.stroke();

    ctx.fillStyle = pal.ink;
    ctx.font = `700 ${Math.round(W * 0.044)}px ${displayFont}`;
    ctx.fillText('Aa أبجد', leftColX + 28, H * 0.365);

    ctx.fillStyle = pal.muted;
    ctx.font = `500 ${Math.round(W * 0.0125)}px ${sansFont}`;
    ctx.fillText(
      `${brand.typography.displayEn} · ${brand.typography.bodyEn}`,
      leftColX + 28,
      H * 0.43
    );
    ctx.fillText(
      `${brand.typography.arabicFont} · ${brand.typography.monoFont}`,
      leftColX + 28,
      H * 0.475
    );

    // Core Values chips below typography
    ctx.fillStyle = pal.ink;
    ctx.font = `700 ${Math.round(W * 0.013)}px ${sansFont}`;
    ctx.fillText(isAr ? 'القيم الأساسية للعلامة' : 'CORE BRAND VALUES', leftColX, H * 0.59);

    brand.coreValues.slice(0, 4).forEach((val, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = leftColX + col * (colW * 0.51);
      const by = H * 0.625 + row * H * 0.105;
      drawRoundedRect(ctx, bx, by, colW * 0.48, H * 0.082, 8);
      ctx.fillStyle = pal.surface;
      ctx.fill();
      ctx.strokeStyle = pal.border;
      ctx.stroke();

      ctx.fillStyle = colors.primary;
      ctx.fillRect(bx, by + 12, 4, H * 0.082 - 24);

      ctx.fillStyle = pal.ink;
      ctx.font = `600 ${Math.round(W * 0.0115)}px ${sansFont}`;
      ctx.fillText((isAr ? val.ar : val.en).slice(0, 26), bx + 16, by + H * 0.048);
    });

    // Messaging Pillars on right
    ctx.fillStyle = pal.ink;
    ctx.font = `700 ${Math.round(W * 0.014)}px ${sansFont}`;
    ctx.fillText(
      isAr ? 'الركائز التواصلية للعلامة' : 'MESSAGING PILLARS & PROOF POINTS',
      rightColX,
      H * 0.215
    );

    brand.messagingPillars.slice(0, 3).forEach((pillar, idx) => {
      const py = H * 0.245 + idx * H * 0.195;
      drawRoundedRect(ctx, rightColX, py, colW + W * 0.01, H * 0.17, 12);
      ctx.fillStyle = pal.surface;
      ctx.fill();
      ctx.strokeStyle = pal.border;
      ctx.stroke();

      ctx.fillStyle = colors.primary;
      ctx.font = `700 ${Math.round(W * 0.011)}px monospace`;
      ctx.fillText(`0${idx + 1}`, rightColX + 20, py + 32);

      ctx.fillStyle = pal.ink;
      ctx.font = `700 ${Math.round(W * 0.0135)}px ${sansFont}`;
      ctx.fillText(
        (isAr ? pillar.pillar.ar : pillar.pillar.en).slice(0, 42),
        rightColX + 54,
        py + 32
      );

      ctx.fillStyle = pal.muted;
      ctx.font = `400 ${Math.round(W * 0.0115)}px ${sansFont}`;
      wrapCanvasText(
        ctx,
        isAr ? pillar.proofPoint.ar : pillar.proofPoint.en,
        rightColX + 20,
        py + 66,
        colW - 28,
        24,
        2
      );

      ctx.fillStyle = colors.accent;
      ctx.font = `600 ${Math.round(W * 0.0115)}px ${displayFont}`;
      ctx.fillText(
        `"${(isAr ? pillar.headlineSample.ar : pillar.headlineSample.en).slice(0, 48)}"`,
        rightColX + 20,
        py + 126
      );
    });
  }

  // Client-scoped footer metadata strip (no hardcoded agency text)
  ctx.fillStyle = pal.muted;
  ctx.font = `500 ${Math.round(W * 0.011)}px monospace`;
  ctx.textAlign = 'left';
  ctx.fillText(
    `${brand.tenantNameEn} · Theme: ${pal.id} · Primary: ${colors.primary} · ${new Date().toISOString().slice(0, 10)}`,
    W * 0.065,
    H * 0.905
  );
  ctx.restore();
}

export function renderTransparentMonogramCanvas(brand: TenantBrandIdentity): HTMLCanvasElement {
  const colors = getBrandPaletteColors(brand);
  const monogram = (brand.monogram || brand.tenantNameEn.slice(0, 2) || 'BR').toUpperCase();
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 1024, 1024);
    drawRoundedRect(ctx, 96, 96, 832, 832, 72);
    ctx.fillStyle = colors.primary;
    ctx.fill();

    drawRoundedRect(ctx, 144, 144, 736, 736, 44);
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 320px 'Plus Jakarta Sans', Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(monogram, 512, 530);
  }
  return canvas;
}

export async function downloadBrandBoardPng(
  brand: TenantBrandIdentity,
  themeId: BrandBoardThemeId,
  page: 1 | 2,
  isAr: boolean,
  marketsLabel?: string
): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 900;
  renderBrandBoardCanvas(canvas, brand, { themeId, page, isAr, marketsLabel });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Unable to export brand board PNG.');
  triggerBlobDownload(blob, `${safeFileSlug(brand)}-brand-board-p${page}.png`);
}

export async function downloadTransparentMonogramPng(brand: TenantBrandIdentity): Promise<void> {
  const canvas = renderTransparentMonogramCanvas(brand);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Unable to export monogram PNG.');
  triggerBlobDownload(blob, `${safeFileSlug(brand)}-monogram-transparent-1024.png`);
}

export async function downloadBrandKitPdf(
  brand: TenantBrandIdentity,
  themeId: BrandBoardThemeId,
  isAr: boolean,
  marketsLabel?: string
): Promise<void> {
  const c1 = document.createElement('canvas');
  c1.width = 1600;
  c1.height = 900;
  renderBrandBoardCanvas(c1, brand, { themeId, page: 1, isAr, marketsLabel });

  const c2 = document.createElement('canvas');
  c2.width = 1600;
  c2.height = 900;
  renderBrandBoardCanvas(c2, brand, { themeId, page: 2, isAr, marketsLabel });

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
  marketsLabel?: string
): { coverPngBase64: string; systemPngBase64: string; monogramPngBase64: string } {
  const c1 = document.createElement('canvas');
  c1.width = 1600;
  c1.height = 900;
  renderBrandBoardCanvas(c1, brand, { themeId, page: 1, isAr, marketsLabel });

  const c2 = document.createElement('canvas');
  c2.width = 1600;
  c2.height = 900;
  renderBrandBoardCanvas(c2, brand, { themeId, page: 2, isAr, marketsLabel });

  const mono = renderTransparentMonogramCanvas(brand);

  return {
    coverPngBase64: c1.toDataURL('image/png').replace(/^data:image\/png;base64,/, ''),
    systemPngBase64: c2.toDataURL('image/png').replace(/^data:image\/png;base64,/, ''),
    monogramPngBase64: mono.toDataURL('image/png').replace(/^data:image\/png;base64,/, ''),
  };
}
