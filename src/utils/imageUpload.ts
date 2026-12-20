import type { EempBrandSettings } from '../types/enterpriseStudio';

const ALLOWED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB raw file limit

/**
 * Validates and safely re-encodes an uploaded image (avatar or brand logo) via canvas,
 * stripping metadata and bounding pixel dimensions & base64 payload size.
 */
export async function processUploadedImageFile(
  file: File,
  options: { maxDim?: number; squareCrop?: boolean; quality?: number } = {}
): Promise<string> {
  if (!ALLOWED_IMAGE_MIME.has(file.type)) {
    throw new Error('Please upload a PNG, JPG, or WebP image.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Image file must be 5 MB or smaller.');
  }

  const maxDim = options.maxDim ?? 256;
  const squareCrop = options.squareCrop ?? true;
  const quality = options.quality ?? 0.86;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to read image file.'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable.');
    }

    if (squareCrop) {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const sx = Math.floor((img.naturalWidth - side) / 2);
      const sy = Math.floor((img.naturalHeight - side) / 2);
      canvas.width = maxDim;
      canvas.height = maxDim;
      ctx.drawImage(img, sx, sy, side, side, 0, 0, maxDim, maxDim);
    } else {
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }

    const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const dataUrl = canvas.toDataURL(mime, quality);
    if (dataUrl.length > 160_000) {
      // Fall back to compressed JPEG if PNG exceeded size budget
      return canvas.toDataURL('image/jpeg', 0.78);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function isSafeImageDataUrl(value: string | undefined | null): boolean {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (/^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return true;
  }
  if (/^https:\/\/[^\s<>'"]{3,500}$/i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      if (!host || host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host.endsWith('.local')) {
        return false;
      }
      return parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }
  return false;
}

export function syncEempBrowserBrand(brand: EempBrandSettings, uiLang: 'en' | 'ar'): void {
  try {
    const name = uiLang === 'ar' ? brand.brandNameAr : brand.brandNameEn;
    const code = brand.shortCode?.trim() || 'EEMP';
    document.title = `${name} (${code}) — ${uiLang === 'ar' ? brand.taglineAr : brand.taglineEn}`;

    const link =
      (document.querySelector('link[rel="icon"]') as HTMLLinkElement | null) ||
      (() => {
        const el = document.createElement('link');
        el.rel = 'icon';
        document.head.appendChild(el);
        return el;
      })();

    if (brand.logoStyle === 'custom_image' && isSafeImageDataUrl(brand.customLogoDataUrl)) {
      link.type = 'image/png';
      link.href = brand.customLogoDataUrl;
      return;
    }

    const safePrimary = /^#[0-9a-fA-F]{6}$/.test(brand.primaryColorHex)
      ? brand.primaryColorHex
      : '#0f766e';
    const safeCode = code.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4) || 'EEMP';
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='14' fill='${safePrimary}'/><text x='50%' y='54%' dominant-baseline='middle' text-anchor='middle' fill='#ffffff' font-family='system-ui,sans-serif' font-weight='800' font-size='22' letter-spacing='-1'>${safeCode}</text></svg>`;
    link.type = 'image/svg+xml';
    link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  } catch {
    // Non-blocking browser tab sync
  }
}

export function buildEempBrandCssExport(brand: EempBrandSettings): string {
  const radiusPx =
    brand.radiusScale === 'sharp' ? '6px' : brand.radiusScale === 'soft' ? '14px' : '10px';
  return `/* ${brand.brandNameEn} (${brand.shortCode}) — Official Brand Tokens */
:root {
  --eemp-primary: ${brand.primaryColorHex};
  --eemp-secondary: ${brand.secondaryColorHex};
  --eemp-radius: ${radiusPx};
  --eemp-font-preset: '${brand.fontPreset}';
}
`;
}
