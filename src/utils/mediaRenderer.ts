import type { ViewLanguageMode } from '../types/marketing';
import type {
  BrandIdentitySpec,
  ImageCreativeSpec,
  RenderedBrandAssets,
  RenderedFaviconAsset,
  RenderedImageAsset,
} from '../types/mediaPackage';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export function buildLogoSvgString(brand: BrandIdentitySpec, includeBackground = true): string {
  const { palette, svgInnerElements } = brand;
  const bg = includeBackground
    ? `<defs><linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${palette.primary}" /><stop offset="100%" stop-color="${palette.secondary}" /></linearGradient></defs><rect width="120" height="120" rx="26" fill="url(#bgGrad)" />`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="512" height="512">${bg}<g>${svgInnerElements}</g></svg>`;
}

function loadSvgAsImage(svgString: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

async function ensureFontsLoaded() {
  try {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await document.fonts.ready;
    }
  } catch {
    // proceed with fallback fonts
  }
}

export async function renderBrandAndFaviconKit(
  brand: BrandIdentitySpec,
  productionUrl: string
): Promise<RenderedBrandAssets> {
  await ensureFontsLoaded();

  const logoMarkSvg = buildLogoSvgString(brand, true);
  let logoImg: HTMLImageElement | null = null;
  try {
    logoImg = await loadSvgAsImage(logoMarkSvg);
  } catch {
    logoImg = null;
  }

  const renderIconAtSize = (size: number): string => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    if (logoImg) {
      ctx.drawImage(logoImg, 0, 0, size, size);
    } else {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, brand.palette.primary);
      grad.addColorStop(1, brand.palette.secondary);
      drawRoundedRect(ctx, 0, 0, size, size, size * 0.22);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(size * 0.42)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(brand.monogram || 'MS', size / 2, size / 2 + size * 0.02);
    }
    return canvas.toDataURL('image/png');
  };

  const logoMarkPng512 = renderIconAtSize(512);

  // Horizontal Wordmark Lockup (1200 x 400)
  const wmCanvas = document.createElement('canvas');
  wmCanvas.width = 1200;
  wmCanvas.height = 400;
  const wmCtx = wmCanvas.getContext('2d');
  if (wmCtx) {
    wmCtx.fillStyle = brand.palette.darkBg;
    wmCtx.fillRect(0, 0, 1200, 400);

    // Subtle architectural grid lines
    wmCtx.strokeStyle = 'rgba(255,255,255,0.06)';
    wmCtx.lineWidth = 1;
    for (let x = 80; x < 1200; x += 80) {
      wmCtx.beginPath();
      wmCtx.moveTo(x, 0);
      wmCtx.lineTo(x, 400);
      wmCtx.stroke();
    }

    // Emblem
    if (logoImg) {
      wmCtx.drawImage(logoImg, 84, 110, 180, 180);
    } else {
      drawRoundedRect(wmCtx, 84, 110, 180, 180, 38);
      wmCtx.fillStyle = brand.palette.primary;
      wmCtx.fill();
    }

    // Brand Name EN + AR + Tagline
    wmCtx.textAlign = 'left';
    wmCtx.textBaseline = 'alphabetic';
    wmCtx.fillStyle = '#FFFFFF';
    wmCtx.font = '700 54px "Plus Jakarta Sans", sans-serif';
    wmCtx.fillText(brand.brandNameEn.slice(0, 32), 306, 178);

    wmCtx.fillStyle = '#CBD5E1';
    wmCtx.font = '600 34px "IBM Plex Sans Arabic", sans-serif';
    wmCtx.fillText(brand.brandNameAr.slice(0, 36), 306, 236);

    wmCtx.fillStyle = brand.palette.accent;
    wmCtx.font = '500 22px "JetBrains Mono", monospace';
    const cleanHost = productionUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
    wmCtx.fillText(cleanHost, 306, 286);
  }
  const logoWordmarkPng = wmCanvas.toDataURL('image/png');

  const faviconSpecs: { size: number; filename: string; label: string }[] = [
    { size: 16, filename: 'favicon-16x16.png', label: 'Browser Tab 16x16' },
    { size: 32, filename: 'favicon-32x32.png', label: 'Standard Favicon 32x32' },
    { size: 48, filename: 'favicon-48x48.png', label: 'Google Search 48x48' },
    { size: 180, filename: 'apple-touch-icon-180x180.png', label: 'Apple Touch Icon 180x180' },
    { size: 192, filename: 'android-chrome-192x192.png', label: 'Android PWA 192x192' },
  ];

  const favicons: RenderedFaviconAsset[] = faviconSpecs.map((f) => ({
    ...f,
    dataUrl: renderIconAtSize(f.size),
  }));

  const manifestJson = JSON.stringify(
    {
      name: brand.brandNameEn,
      short_name: brand.brandNameEn.split(' ')[0] || brand.monogram,
      description: brand.ogDescriptionEn,
      start_url: '/',
      display: 'standalone',
      theme_color: brand.palette.primary,
      background_color: brand.palette.darkBg,
      icons: [
        { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: '/logo-512x512.png', sizes: '512x512', type: 'image/png' },
      ],
    },
    null,
    2
  );

  const escMetaAttr = (val: string): string =>
    String(val || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const safeProdUrl = /^https?:\/\//i.test(String(productionUrl || '').trim())
    ? String(productionUrl).trim().replace(/\/$/, '')
    : 'https://marketing-ye.online';

  const headHtmlSnippet = `<!-- Brand Favicons & OpenGraph Social Preview (${escMetaAttr(brand.brandNameEn)}) -->
<link rel="icon" type="image/svg+xml" href="/logo-mark.svg" />
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon-180x180.png" />
<link rel="manifest" href="/site.webmanifest" />
<meta name="theme-color" content="${escMetaAttr(brand.palette.primary)}" />
<meta property="og:type" content="website" />
<meta property="og:url" content="${escMetaAttr(safeProdUrl)}" />
<meta property="og:title" content="${escMetaAttr(brand.ogTitleEn)}" />
<meta property="og:description" content="${escMetaAttr(brand.ogDescriptionEn)}" />
<meta property="og:image" content="${escMetaAttr(safeProdUrl)}/banner-x-linkedin-og-1200x630.png" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${escMetaAttr(brand.ogTitleEn)}" />
<meta name="twitter:description" content="${escMetaAttr(brand.ogDescriptionEn)}" />`;

  return {
    logoMarkSvg,
    logoMarkPng512,
    logoWordmarkPng,
    favicons,
    headHtmlSnippet,
    manifestJson,
  };
}

export async function renderMarketingImages(
  brand: BrandIdentitySpec,
  specs: ImageCreativeSpec[],
  productionUrl: string,
  viewMode: ViewLanguageMode
): Promise<RenderedImageAsset[]> {
  await ensureFontsLoaded();

  const logoSvg = buildLogoSvgString(brand, true);
  let logoImg: HTMLImageElement | null = null;
  try {
    logoImg = await loadSvgAsImage(logoSvg);
  } catch {
    logoImg = null;
  }

  const cleanHost = productionUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');

  const filenameByKind: Record<string, string> = {
    square_feed: 'instagram-square-1080x1080.png',
    portrait_feed: 'instagram-portrait-1080x1350.png',
    story_vertical: 'story-tiktok-whatsapp-1080x1920.png',
    wide_banner: 'banner-x-linkedin-og-1200x630.png',
  };

  return specs.map((spec) => {
    const canvas = document.createElement('canvas');
    canvas.width = spec.width;
    canvas.height = spec.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        kind: spec.kind,
        filename: filenameByKind[spec.kind] || `${spec.kind}.png`,
        labelEn: spec.labelEn,
        labelAr: spec.labelAr,
        width: spec.width,
        height: spec.height,
        dataUrl: '',
      };
    }

    const W = spec.width;
    const H = spec.height;
    const isWide = W > H;
    const isTall = H > W * 1.4;
    const pad = Math.round(Math.min(W, H) * 0.08);

    // 1. Deep architectural background with refined brand glow
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, brand.palette.darkBg);
    bgGrad.addColorStop(1, brand.palette.secondary);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle geometric architectural grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    const step = isWide ? 72 : 90;
    for (let x = step; x < W; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = step; y < H; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Refined radial accent highlight (subtle, no neon slop)
    const glow = ctx.createRadialGradient(W * 0.85, H * 0.18, 20, W * 0.85, H * 0.18, Math.max(W, H) * 0.55);
    glow.addColorStop(0, `${brand.palette.primary}66`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Top thin brand rule
    ctx.fillStyle = brand.palette.accent;
    ctx.fillRect(0, 0, W, isWide ? 8 : 10);

    // 2. Top Brand Bar (Logo + Brand Name + Hostname)
    const logoSize = isWide ? 64 : 84;
    if (logoImg) {
      ctx.drawImage(logoImg, pad, pad, logoSize, logoSize);
    } else {
      drawRoundedRect(ctx, pad, pad, logoSize, logoSize, 18);
      ctx.fillStyle = brand.palette.primary;
      ctx.fill();
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${isWide ? 24 : 30}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(brand.brandNameEn.slice(0, 28), pad + logoSize + 20, pad + 6);

    ctx.fillStyle = '#94A3B8';
    ctx.font = `500 ${isWide ? 18 : 22}px "IBM Plex Sans Arabic", sans-serif`;
    ctx.fillText(brand.brandNameAr.slice(0, 32), pad + logoSize + 20, pad + (isWide ? 36 : 46));

    // 3. Main Copy Area
    let cursorY = pad + logoSize + (isWide ? 42 : isTall ? 110 : 64);
    const contentW = W - pad * 2;

    // Kicker
    ctx.fillStyle = brand.palette.accent;
    ctx.font = `600 ${isWide ? 20 : 26}px "Plus Jakarta Sans", "IBM Plex Sans Arabic", sans-serif`;
    const kickerText =
      viewMode === 'ar'
        ? spec.kicker.ar
        : viewMode === 'en'
        ? spec.kicker.en
        : `${spec.kicker.en}  ·  ${spec.kicker.ar}`;
    ctx.textAlign = viewMode === 'ar' ? 'right' : 'left';
    const textX = viewMode === 'ar' ? W - pad : pad;
    ctx.fillText(kickerText.slice(0, 68), textX, cursorY);
    cursorY += isWide ? 40 : 54;

    // Headline(s)
    if (viewMode !== 'ar') {
      const enHeadSize = isWide ? 48 : isTall ? 68 : 58;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${enHeadSize}px "Plus Jakarta Sans", sans-serif`;
      const enLines = wrapText(ctx, spec.headline.en, contentW, isWide ? 2 : 3);
      for (const line of enLines) {
        ctx.fillText(line, pad, cursorY);
        cursorY += Math.round(enHeadSize * 1.18);
      }
      cursorY += isWide ? 10 : 18;
    }

    if (viewMode !== 'en') {
      const arHeadSize = isWide ? 40 : isTall ? 62 : 50;
      ctx.textAlign = 'right';
      ctx.fillStyle = viewMode === 'bilingual' ? '#E2E8F0' : '#FFFFFF';
      ctx.font = `700 ${arHeadSize}px "IBM Plex Sans Arabic", sans-serif`;
      const arLines = wrapText(ctx, spec.headline.ar, contentW, isWide ? 2 : 3);
      for (const line of arLines) {
        ctx.fillText(line, W - pad, cursorY);
        cursorY += Math.round(arHeadSize * 1.28);
      }
      cursorY += isWide ? 12 : 24;
    }

    // Subheadline
    const subSize = isWide ? 22 : isTall ? 32 : 27;
    if (viewMode !== 'ar') {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `400 ${subSize}px "Plus Jakarta Sans", sans-serif`;
      const subLines = wrapText(ctx, spec.subheadline.en, contentW, isWide ? 2 : 3);
      for (const line of subLines) {
        ctx.fillText(line, pad, cursorY);
        cursorY += Math.round(subSize * 1.4);
      }
      cursorY += isWide ? 8 : 16;
    }
    if (viewMode === 'ar') {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `400 ${subSize + 2}px "IBM Plex Sans Arabic", sans-serif`;
      const subLines = wrapText(ctx, spec.subheadline.ar, contentW, 3);
      for (const line of subLines) {
        ctx.fillText(line, W - pad, cursorY);
        cursorY += Math.round((subSize + 2) * 1.5);
      }
      cursorY += 20;
    }

    // Highlights block (for square, portrait, and vertical stories where space permits)
    if (!isWide && spec.highlights.length > 0 && cursorY < H - 300) {
      cursorY += isTall ? 40 : 16;
      const itemGap = isTall ? 36 : 22;
      const itemFontSize = isTall ? 30 : 24;
      for (let i = 0; i < Math.min(3, spec.highlights.length); i++) {
        const hl = spec.highlights[i];
        if (cursorY > H - 230) break;

        // Hairline structural row
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad, cursorY);
        ctx.lineTo(W - pad, cursorY);
        ctx.stroke();
        cursorY += isTall ? 26 : 18;

        ctx.fillStyle = brand.palette.accent;
        ctx.font = `600 ${itemFontSize - 4}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.fillText(`0${i + 1}`, pad, cursorY + 2);

        if (viewMode !== 'ar') {
          ctx.fillStyle = '#F8FAFC';
          ctx.font = `500 ${itemFontSize}px "Plus Jakarta Sans", sans-serif`;
          ctx.textAlign = 'left';
          ctx.fillText(hl.en.slice(0, 46), pad + 56, cursorY);
        }
        if (viewMode !== 'en') {
          ctx.fillStyle = viewMode === 'bilingual' ? '#CBD5E1' : '#F8FAFC';
          ctx.font = `500 ${itemFontSize}px "IBM Plex Sans Arabic", sans-serif`;
          ctx.textAlign = 'right';
          ctx.fillText(
            hl.ar.slice(0, 44),
            W - pad,
            viewMode === 'bilingual' && !isTall ? cursorY + 34 : cursorY + (viewMode === 'bilingual' ? 44 : 0)
          );
        }
        cursorY += viewMode === 'bilingual' ? (isTall ? 92 : 70) : itemFontSize + itemGap;
      }
    }

    // 4. Bottom CTA & Domain Footer Bar
    const footerH = isWide ? 82 : 108;
    const footerY = H - pad - footerH;

    // Hairline above footer
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, footerY - 22);
    ctx.lineTo(W - pad, footerY - 22);
    ctx.stroke();

    // CTA Button Block
    const ctaLabel =
      viewMode === 'ar'
        ? spec.cta.ar
        : viewMode === 'en'
        ? spec.cta.en
        : `${spec.cta.en}  ·  ${spec.cta.ar}`;
    const ctaFontSize = isWide ? 22 : 26;
    ctx.font = `600 ${ctaFontSize}px "Plus Jakarta Sans", "IBM Plex Sans Arabic", sans-serif`;
    const ctaTextW = Math.min(contentW * 0.68, ctx.measureText(ctaLabel).width + 56);
    const ctaH = isWide ? 56 : 68;
    drawRoundedRect(ctx, pad, footerY + 10, ctaTextW, ctaH, 12);
    ctx.fillStyle = brand.palette.primary;
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ctaLabel.slice(0, 42), pad + ctaTextW / 2, footerY + 10 + ctaH / 2 + 1);

    // Live Domain URL on right
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `600 ${isWide ? 22 : 26}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanHost, W - pad, footerY + 10 + ctaH / 2);

    return {
      kind: spec.kind,
      filename: filenameByKind[spec.kind] || `${spec.kind}.png`,
      labelEn: spec.labelEn,
      labelAr: spec.labelAr,
      width: W,
      height: H,
      dataUrl: canvas.toDataURL('image/png'),
    };
  });
}
