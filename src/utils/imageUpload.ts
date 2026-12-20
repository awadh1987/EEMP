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
  if (/^data:image\/svg\+xml,(?:%[0-9a-fA-F]{2}|[^<>'"])+$/.test(trimmed)) {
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

let faviconSyncSeq = 0;

function detectImageMimeType(src: string): string {
  const trimmed = src.trim();
  const dataMatch = trimmed.match(/^data:(image\/(?:png|jpeg|webp|svg\+xml))/i);
  if (dataMatch) {
    return dataMatch[1].toLowerCase();
  }
  try {
    const pathname = new URL(trimmed).pathname.toLowerCase();
    if (pathname.endsWith('.svg')) return 'image/svg+xml';
    if (pathname.endsWith('.jpg') || pathname.endsWith('.jpeg')) return 'image/jpeg';
    if (pathname.endsWith('.webp')) return 'image/webp';
  } catch {
    // ignore URL parse errors
  }
  return 'image/png';
}

function buildMonogramFaviconDataUrl(code: string, primaryColorHex: string): string {
  const safePrimary = /^#[0-9a-fA-F]{6}$/.test(primaryColorHex)
    ? primaryColorHex
    : '#0f766e';
  const safeCode = code.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'EEMP';
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='14' fill='${safePrimary}'/><text x='50%' y='54%' dominant-baseline='middle' text-anchor='middle' fill='#ffffff' font-family='system-ui,sans-serif' font-weight='800' font-size='22' letter-spacing='-1'>${safeCode}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function applyHeadIconLinks(href: string, mimeType: string): void {
  const head = document.head;
  if (!head) return;

  // Remove all existing icon links (including static sizes="1024x1024" /og-marketing-ye.png and /favicon.svg)
  // so Chrome and Safari never prefer a stale platform icon over the active tenant's logo.
  const existing = head.querySelectorAll(
    'link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]'
  );
  existing.forEach((node) => node.parentNode?.removeChild(node));

  const rels = ['icon', 'shortcut icon', 'apple-touch-icon'] as const;
  for (const rel of rels) {
    const link = document.createElement('link');
    link.rel = rel;
    if (rel !== 'apple-touch-icon') {
      link.type = mimeType;
    }
    link.href = href;
    head.appendChild(link);
  }
}

function rasterizeIconToPng64(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      if (/^https:\/\//i.test(src)) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 64;
          canvas.height = 64;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          const w = img.naturalWidth || 64;
          const h = img.naturalHeight || 64;
          const scale = Math.min(64 / w, 64 / h);
          const dw = Math.max(1, Math.round(w * scale));
          const dh = Math.max(1, Math.round(h * scale));
          const dx = Math.floor((64 - dw) / 2);
          const dy = Math.floor((64 - dh) / 2);
          ctx.clearRect(0, 0, 64, 64);
          ctx.drawImage(img, dx, dy, dw, dh);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    } catch {
      resolve(null);
    }
  });
}

export function syncEempBrowserBrand(
  brand: EempBrandSettings & { logoUrl?: string; logoDataUrl?: string },
  uiLang: 'en' | 'ar'
): void {
  try {
    const seq = ++faviconSyncSeq;
    const name = uiLang === 'ar' ? brand.brandNameAr || brand.brandNameEn : brand.brandNameEn || brand.brandNameAr;
    const code = brand.shortCode?.trim() || 'EEMP';
    const tagline = uiLang === 'ar' ? brand.taglineAr || brand.taglineEn : brand.taglineEn || brand.taglineAr;
    document.title = tagline ? `${name} (${code}) — ${tagline}` : `${name} (${code})`;

    const safePrimary = /^#[0-9a-fA-F]{6}$/.test(brand.primaryColorHex)
      ? brand.primaryColorHex
      : '#0f766e';
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', safePrimary);
    }

    const monogramDataUrl = buildMonogramFaviconDataUrl(code, safePrimary);
    const logoCandidate = (
      brand.customLogoDataUrl ||
      brand.logoDataUrl ||
      brand.logoUrl ||
      ''
    ).trim();

    if (logoCandidate && isSafeImageDataUrl(logoCandidate)) {
      const mime = detectImageMimeType(logoCandidate);
      applyHeadIconLinks(logoCandidate, mime);

      // Non-blocking 64x64 canvas rasterization fallback for SVG data URLs and remote https:// logos
      const needsRasterCheck = mime === 'image/svg+xml' || /^https:\/\//i.test(logoCandidate);
      if (needsRasterCheck) {
        void rasterizeIconToPng64(logoCandidate).then((pngDataUrl) => {
          if (seq !== faviconSyncSeq) return;
          if (pngDataUrl) {
            applyHeadIconLinks(pngDataUrl, 'image/png');
          } else if (/^https:\/\//i.test(logoCandidate)) {
            // Remote logo failed to load — fall back to tenant-colored monogram SVG (never /favicon.svg)
            applyHeadIconLinks(monogramDataUrl, 'image/svg+xml');
          }
        });
      }
      return;
    }

    applyHeadIconLinks(monogramDataUrl, 'image/svg+xml');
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
