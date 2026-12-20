/**
 * Two-Level Dynamic Brand Theming Utility (EEMP Root & Tenant Isolation)
 * Injects WCAG-safe CSS custom properties onto :root (`document.documentElement`)
 * so primary buttons, active tabs, pills, borders, focus rings, and teal accent
 * utilities reflect the active EEMP or Tenant brand immediately upon load or save.
 */

export interface BrandColorInput {
  primaryColorHex?: string;
  secondaryColorHex?: string;
  primaryColor?: string;
  accentColor?: string;
}

export interface ComputedBrandTokens {
  primary: string;
  accent: string;
  primaryHover: string;
  primarySoft: string;
  accentSoft: string;
  onPrimary: '#ffffff' | '#0e0d0b';
  onAccent: '#ffffff' | '#0e0d0b';
}

const HEX6_RE = /^#([0-9a-fA-F]{6})$/;
const HEX3_RE = /^#([0-9a-fA-F]{3})$/;

export function normalizeHexColor(raw: string | undefined | null, fallback: string): string {
  const val = (raw || '').trim();
  if (HEX6_RE.test(val)) return val.toLowerCase();
  const m3 = val.match(HEX3_RE);
  if (m3) {
    const [r, g, b] = m3[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHexColor(hex, '#0f766e').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(r1 + (r2 - r1) * w, g1 + (g2 - g1) * w, b1 + (b2 - b1) * w);
}

/** WCAG 2.1 relative luminance (0 = black, 1 = white) */
function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Returns WCAG-safe high-contrast text color (#ffffff or #0e0d0b) on top of `bgHex`. */
export function pickWcagContrastText(bgHex: string): '#ffffff' | '#0e0d0b' {
  const lumBg = relativeLuminance(bgHex);
  const lumWhite = 1.0;
  const lumDark = relativeLuminance('#0e0d0b');
  const contrastWhite = (lumWhite + 0.05) / (lumBg + 0.05);
  const contrastDark = (lumBg + 0.05) / (lumDark + 0.05);
  return contrastWhite >= contrastDark ? '#ffffff' : '#0e0d0b';
}

export function computeBrandTokens(
  brand: BrandColorInput | null | undefined,
  isRootEemp = false
): ComputedBrandTokens {
  const defaultPrimary = isRootEemp ? '#f59e0b' : '#0f766e';
  const defaultAccent = isRootEemp ? '#0e0d0b' : '#f59e0b';

  const primary = normalizeHexColor(
    brand?.primaryColor || brand?.primaryColorHex,
    defaultPrimary
  );
  const accent = normalizeHexColor(
    brand?.accentColor || brand?.secondaryColorHex,
    defaultAccent
  );

  const lum = relativeLuminance(primary);
  // Darken light primaries slightly on hover; lighten very dark primaries slightly on hover
  const primaryHover = lum > 0.35 ? mixHex(primary, '#000000', 0.14) : mixHex(primary, '#ffffff', 0.16);
  const [pr, pg, pb] = hexToRgb(primary);
  const [ar, ag, ab] = hexToRgb(accent);

  return {
    primary,
    accent,
    primaryHover,
    primarySoft: `rgba(${pr}, ${pg}, ${pb}, 0.14)`,
    accentSoft: `rgba(${ar}, ${ag}, ${ab}, 0.14)`,
    onPrimary: pickWcagContrastText(primary),
    onAccent: pickWcagContrastText(accent),
  };
}

export function applyBrandThemeTokens(
  brand: BrandColorInput | null | undefined,
  isRootEemp = false
): ComputedBrandTokens {
  const tokens = computeBrandTokens(brand, isRootEemp);
  if (typeof document === 'undefined') return tokens;

  const root = document.documentElement;
  const s = root.style;

  // Canonical two-level brand CSS variables
  s.setProperty('--brand-primary', tokens.primary);
  s.setProperty('--brand-accent', tokens.accent);
  s.setProperty('--brand-primary-hover', tokens.primaryHover);
  s.setProperty('--brand-primary-soft', tokens.primarySoft);
  s.setProperty('--brand-accent-soft', tokens.accentSoft);
  s.setProperty('--brand-on-primary', tokens.onPrimary);
  s.setProperty('--brand-on-accent', tokens.onAccent);

  // Sync legacy EEMP light/border tokens
  s.setProperty('--eemp-brand-primary', tokens.primary);
  s.setProperty('--eemp-brand-primary-light', mixHex(tokens.primary, '#ffffff', 0.22));
  s.setProperty('--eemp-brand-secondary', tokens.accent);
  s.setProperty('--eemp-light-accent', tokens.primary);
  s.setProperty('--eemp-light-secondary', tokens.primaryHover);

  // Dynamically harmonize Tailwind v4 --color-teal-* scale with active brand primary
  s.setProperty('--color-teal-50', mixHex(tokens.primary, '#ffffff', 0.92));
  s.setProperty('--color-teal-100', mixHex(tokens.primary, '#ffffff', 0.82));
  s.setProperty('--color-teal-200', mixHex(tokens.primary, '#ffffff', 0.66));
  s.setProperty('--color-teal-300', mixHex(tokens.primary, '#ffffff', 0.44));
  s.setProperty('--color-teal-400', mixHex(tokens.primary, '#ffffff', 0.22));
  s.setProperty('--color-teal-500', tokens.primary);
  s.setProperty('--color-teal-600', mixHex(tokens.primary, '#000000', 0.12));
  s.setProperty('--color-teal-700', mixHex(tokens.primary, '#000000', 0.24));
  s.setProperty('--color-teal-800', mixHex(tokens.primary, '#000000', 0.36));
  s.setProperty('--color-teal-900', mixHex(tokens.primary, '#000000', 0.52));
  s.setProperty('--color-teal-950', mixHex(tokens.primary, '#000000', 0.78));

  return tokens;
}
