import type { GraphicOverlayConfig } from '../types/graphicStudio';

export interface GraphicExportDimensions {
  width: number;
  height: number;
}

export function getExportDimensionsForRatio(
  aspectRatio: '1:1' | '4:5' | '9:16' | '16:9' | '3:4' | '4:3' | '21:9'
): GraphicExportDimensions {
  switch (aspectRatio) {
    case '4:5':
      return { width: 1080, height: 1350 };
    case '9:16':
      return { width: 1080, height: 1920 };
    case '16:9':
      return { width: 1600, height: 900 };
    case '3:4':
      return { width: 1200, height: 1600 };
    case '4:3':
      return { width: 1440, height: 1080 };
    case '21:9':
      return { width: 1890, height: 810 };
    case '1:1':
    default:
      return { width: 1080, height: 1080 };
  }
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load artwork image for export.'));
    img.src = src;
  });
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        break;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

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

export async function renderCompositedGraphicPng(params: {
  imageDataUrl: string;
  aspectRatio: '1:1' | '4:5' | '9:16' | '16:9' | '3:4' | '4:3' | '21:9';
  overlay: GraphicOverlayConfig;
  brandShortCode: string;
  brandDisplayName: string;
  brandLogoUrl?: string;
  primaryHex: string;
  secondaryHex: string;
}): Promise<string> {
  const { width, height } = getExportDimensionsForRatio(params.aspectRatio);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');

  const primary = /^#[0-9a-fA-F]{6}$/.test(params.overlay.accentHex)
    ? params.overlay.accentHex
    : /^#[0-9a-fA-F]{6}$/.test(params.primaryHex)
    ? params.primaryHex
    : '#0f766e';
  const secondary = /^#[0-9a-fA-F]{6}$/.test(params.secondaryHex)
    ? params.secondaryHex
    : '#0f172a';

  // 1. Draw artwork (cover fit) or executive brand gradient fallback
  if (params.imageDataUrl) {
    const img = await loadHtmlImage(params.imageDataUrl);
    const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight);
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    const offsetX = (width - drawW) / 2;
    const offsetY = (height - drawH) / 2;
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  } else {
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, secondary);
    bgGrad.addColorStop(1, primary);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);
  }

  const overlay = params.overlay;
  if (!overlay.enabled) {
    return canvas.toDataURL('image/png');
  }

  const isAr = overlay.language === 'ar';
  const scrimAlpha = Math.max(0, Math.min(0.92, overlay.scrimOpacity));

  // 2. Draw measured contrast scrim according to layout
  if (overlay.layout === 'bottom_editorial') {
    const grad = ctx.createLinearGradient(0, height * 0.32, 0, height);
    grad.addColorStop(0, 'rgba(7, 11, 20, 0)');
    grad.addColorStop(0.55, `rgba(7, 11, 20, ${scrimAlpha * 0.58})`);
    grad.addColorStop(1, `rgba(7, 11, 20, ${Math.min(0.95, scrimAlpha + 0.14)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (overlay.layout === 'top_minimal') {
    const grad = ctx.createLinearGradient(0, 0, 0, height * 0.65);
    grad.addColorStop(0, `rgba(7, 11, 20, ${Math.min(0.94, scrimAlpha + 0.12)})`);
    grad.addColorStop(0.6, `rgba(7, 11, 20, ${scrimAlpha * 0.5})`);
    grad.addColorStop(1, 'rgba(7, 11, 20, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (overlay.layout === 'center_hero') {
    ctx.fillStyle = `rgba(7, 11, 20, ${scrimAlpha * 0.72})`;
    ctx.fillRect(0, 0, width, height);
  } else if (overlay.layout === 'split_band') {
    const bandH = Math.round(height * 0.34);
    ctx.fillStyle = `rgba(9, 14, 24, ${Math.max(0.84, scrimAlpha)})`;
    ctx.fillRect(0, height - bandH, width, bandH);
    ctx.fillStyle = primary;
    ctx.fillRect(0, height - bandH, width, Math.max(4, Math.round(height * 0.005)));
  }

  const padX = Math.round(width * 0.068);
  const padY = Math.round(height * 0.064);
  const baseUnit = Math.min(width, height);
  const fontFamily = isAr
    ? "'IBM Plex Sans Arabic', 'Plus Jakarta Sans', sans-serif"
    : "'Plus Jakarta Sans', system-ui, sans-serif";

  ctx.direction = isAr ? 'rtl' : 'ltr';

  // 3. Draw Client / Tenant Brand Mark in top corner if enabled
  if (overlay.showBrandMark) {
    const badgeSize = Math.round(baseUnit * 0.056);
    const shortCode = (params.brandShortCode || '').trim().slice(0, 4).toUpperCase();
    const markX = isAr ? width - padX - badgeSize : padX;
    const markY = padY;
    const radius = Math.round(badgeSize * 0.24);

    ctx.save();
    let drewLogo = false;
    if (params.brandLogoUrl) {
      try {
        const logoImg = await loadHtmlImage(params.brandLogoUrl);
        ctx.save();
        drawRoundedRect(ctx, markX, markY, badgeSize, badgeSize, radius);
        ctx.clip();
        ctx.drawImage(logoImg, markX, markY, badgeSize, badgeSize);
        ctx.restore();
        drewLogo = true;
      } catch {
        drewLogo = false;
      }
    }

    if (!drewLogo) {
      drawRoundedRect(ctx, markX, markY, badgeSize, badgeSize, radius);
      ctx.fillStyle = primary;
      ctx.fill();

      if (shortCode) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${Math.round(badgeSize * 0.33)}px 'JetBrains Mono', ${fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(shortCode, markX + badgeSize / 2, markY + badgeSize / 2 + 1);
      }
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.font = `600 ${Math.round(baseUnit * 0.023)}px ${fontFamily}`;
    ctx.textAlign = isAr ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    const labelX = isAr ? markX - Math.round(badgeSize * 0.32) : markX + badgeSize + Math.round(badgeSize * 0.32);
    ctx.fillText(params.brandDisplayName.slice(0, 36), labelX, markY + badgeSize / 2 + 1);
    ctx.restore();
  }

  // 4. Typography content
  const kicker = (isAr ? overlay.kickerAr : overlay.kickerEn).trim();
  const headline = (isAr ? overlay.headlineAr : overlay.headlineEn).trim();
  const cta = (isAr ? overlay.ctaAr : overlay.ctaEn).trim();

  const maxTextW = overlay.layout === 'center_hero' ? width * 0.8 : width - padX * 2;
  const kickerSize = Math.round(baseUnit * 0.024);
  const headlineSize = Math.round(baseUnit * (overlay.layout === 'split_band' ? 0.05 : 0.062));
  const lineHeight = Math.round(headlineSize * 1.18);
  const ctaFontSize = Math.round(baseUnit * 0.023);

  ctx.font = `700 ${headlineSize}px ${fontFamily}`;
  const headlineLines = headline ? wrapCanvasLines(ctx, headline, maxTextW, 3) : [];

  const kickerBlockH = kicker ? kickerSize * 1.8 : 0;
  const headlineBlockH = headlineLines.length * lineHeight;
  const ctaH = cta ? Math.round(ctaFontSize * 2.35) : 0;
  const gapBeforeCta = cta ? Math.round(baseUnit * 0.032) : 0;
  const totalBlockH = kickerBlockH + headlineBlockH + gapBeforeCta + ctaH;

  let startY = height - padY - totalBlockH;
  if (overlay.layout === 'top_minimal') {
    startY = padY + (overlay.showBrandMark ? Math.round(baseUnit * 0.1) : 0);
  } else if (overlay.layout === 'center_hero') {
    startY = Math.round((height - totalBlockH) / 2);
  } else if (overlay.layout === 'split_band') {
    const bandTop = height - Math.round(height * 0.34);
    startY = Math.round(bandTop + (height * 0.34 - totalBlockH) / 2);
  }

  const alignCenter = overlay.layout === 'center_hero';
  const anchorX = alignCenter ? width / 2 : isAr ? width - padX : padX;
  ctx.textAlign = alignCenter ? 'center' : isAr ? 'right' : 'left';
  ctx.textBaseline = 'top';

  let cursorY = startY;

  if (kicker) {
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `600 ${kickerSize}px ${fontFamily}`;
    ctx.fillText(kicker, anchorX, cursorY);
    cursorY += kickerBlockH;
  }

  if (headlineLines.length > 0) {
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${headlineSize}px ${fontFamily}`;
    for (const line of headlineLines) {
      ctx.fillText(line, anchorX, cursorY);
      cursorY += lineHeight;
    }
  }

  if (cta) {
    cursorY += gapBeforeCta;
    ctx.font = `600 ${ctaFontSize}px ${fontFamily}`;
    const textW = ctx.measureText(cta).width;
    const btnPadX = Math.round(ctaFontSize * 1.45);
    const btnW = Math.min(maxTextW, Math.round(textW + btnPadX * 2));
    const btnX = alignCenter
      ? Math.round((width - btnW) / 2)
      : isAr
      ? width - padX - btnW
      : padX;

    ctx.save();
    drawRoundedRect(ctx, btnX, cursorY, btnW, ctaH, Math.round(ctaH * 0.24));
    ctx.fillStyle = primary;
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cta, btnX + btnW / 2, cursorY + ctaH / 2 + 1);
    ctx.restore();
  }

  return canvas.toDataURL('image/png');
}

export function downloadDataUrlFile(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
