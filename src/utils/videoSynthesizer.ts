import type { ViewLanguageMode } from '../types/marketing';
import type {
  BrandIdentitySpec,
  RenderedVideoAsset,
  VideoAspectRatio,
  VideoSceneSpec,
} from '../types/mediaPackage';
import { buildLogoSvgString } from './mediaRenderer';

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function loadSvg(svgString: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

export async function synthesizePromoVideo(params: {
  brand: BrandIdentitySpec;
  scenes: VideoSceneSpec[];
  productionSlug: string;
  productionUrl: string;
  aspectRatio: VideoAspectRatio;
  viewMode: ViewLanguageMode;
  onProgress?: (percent: number) => void;
}): Promise<RenderedVideoAsset> {
  const { brand, scenes, productionSlug, productionUrl, aspectRatio, viewMode, onProgress } = params;

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording is not supported in this browser.');
  }

  try {
    if (document.fonts?.ready) await document.fonts.ready;
  } catch {
    // ignore
  }

  const width = aspectRatio === '9:16' ? 720 : 1280;
  const height = aspectRatio === '9:16' ? 1280 : 720;
  const isVertical = aspectRatio === '9:16';

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas video renderer.');
  }

  const logoImg = await loadSvg(buildLogoSvgString(brand, true));
  const cleanHost = productionUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');

  const validScenes: VideoSceneSpec[] =
    scenes.length > 0
      ? scenes
      : [
          {
            sceneNumber: 1,
            durationSec: 3,
            kicker: { en: brand.brandNameEn, ar: brand.brandNameAr },
            headline: brand.tagline,
            body: { en: brand.ogDescriptionEn, ar: brand.ogDescriptionAr },
            accentStyle: 'primary',
          },
        ];

  const totalDurationSec = validScenes.reduce((sum, s) => sum + (s.durationSec || 3), 0);
  const fps = 30;
  const totalMs = totalDurationSec * 1000;

  const preferredMimes = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  const selectedMime =
    preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
  const extension = selectedMime.includes('mp4') ? 'mp4' : 'webm';

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: selectedMime,
    videoBitsPerSecond: 3_200_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const recordingDone = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: selectedMime }));
    recorder.onerror = () => reject(new Error('Video recording encountered an error.'));
  });

  const pad = Math.round(Math.min(width, height) * 0.085);

  const drawFrame = (elapsedMs: number) => {
    const progressTotal = Math.min(1, elapsedMs / totalMs);

    // Find current scene
    let accMs = 0;
    let sceneIndex = 0;
    let sceneElapsedMs = 0;
    let sceneDurMs = 3000;
    for (let i = 0; i < validScenes.length; i++) {
      const dur = (validScenes[i].durationSec || 3) * 1000;
      if (elapsedMs < accMs + dur || i === validScenes.length - 1) {
        sceneIndex = i;
        sceneElapsedMs = Math.max(0, elapsedMs - accMs);
        sceneDurMs = dur;
        break;
      }
      accMs += dur;
    }

    const scene = validScenes[sceneIndex];
    const tIn = easeOutCubic(sceneElapsedMs / 550);
    const tOut = sceneElapsedMs > sceneDurMs - 320 ? 1 - (sceneElapsedMs - (sceneDurMs - 320)) / 320 : 1;
    const alpha = Math.max(0, Math.min(1, tIn * tOut));
    const slideY = (1 - tIn) * 32;

    // Background gradient per scene accentStyle
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    if (scene.accentStyle === 'accent') {
      bgGrad.addColorStop(0, brand.palette.secondary);
      bgGrad.addColorStop(1, brand.palette.darkBg);
    } else if (scene.accentStyle === 'dark') {
      bgGrad.addColorStop(0, '#090F1C');
      bgGrad.addColorStop(1, brand.palette.darkBg);
    } else {
      bgGrad.addColorStop(0, brand.palette.darkBg);
      bgGrad.addColorStop(1, brand.palette.primary);
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Kinetic subtle moving architectural lines
    const drift = (elapsedMs * 0.025) % 80;
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let x = -80 + drift; x < width + 80; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // Subtle geometric orb moving smoothly
    const orbX = width * (0.2 + 0.6 * progressTotal);
    const orbY = height * (isVertical ? 0.22 : 0.25);
    const rad = ctx.createRadialGradient(orbX, orbY, 10, orbX, orbY, width * 0.55);
    rad.addColorStop(0, `${brand.palette.accent}33`);
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, width, height);

    // Top Brand Header
    const logoSize = isVertical ? 64 : 56;
    if (logoImg) {
      ctx.drawImage(logoImg, pad, pad, logoSize, logoSize);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${isVertical ? 22 : 20}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(brand.brandNameEn.slice(0, 26), pad + logoSize + 16, pad + 6);
    ctx.fillStyle = '#94A3B8';
    ctx.font = `500 ${isVertical ? 17 : 16}px "IBM Plex Sans Arabic", sans-serif`;
    ctx.fillText(brand.brandNameAr.slice(0, 30), pad + logoSize + 16, pad + 34);

    // Scene Counter top-right
    ctx.textAlign = 'right';
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `600 18px "JetBrains Mono", monospace`;
    ctx.fillText(`0${sceneIndex + 1} / 0${validScenes.length}`, width - pad, pad + 18);

    // Animated Scene Content
    ctx.save();
    ctx.globalAlpha = alpha;
    const contentW = width - pad * 2;
    let y = (isVertical ? height * 0.3 : height * 0.28) + slideY;

    // Kicker
    ctx.fillStyle = brand.palette.accent;
    ctx.font = `600 ${isVertical ? 22 : 20}px "Plus Jakarta Sans", "IBM Plex Sans Arabic", sans-serif`;
    ctx.textAlign = viewMode === 'ar' ? 'right' : 'left';
    const kickerStr =
      viewMode === 'ar'
        ? scene.kicker.ar
        : viewMode === 'en'
        ? scene.kicker.en
        : `${scene.kicker.en}  ·  ${scene.kicker.ar}`;
    ctx.fillText(kickerStr.slice(0, 56), viewMode === 'ar' ? width - pad : pad, y);
    y += isVertical ? 48 : 40;

    // Headline EN
    if (viewMode !== 'ar') {
      const sz = isVertical ? 54 : 52;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${sz}px "Plus Jakarta Sans", sans-serif`;
      const lines = wrapLines(ctx, scene.headline.en, contentW, 3);
      for (const line of lines) {
        ctx.fillText(line, pad, y);
        y += Math.round(sz * 1.18);
      }
      y += 14;
    }

    // Headline AR
    if (viewMode !== 'en') {
      const sz = isVertical ? 48 : 44;
      ctx.textAlign = 'right';
      ctx.fillStyle = viewMode === 'bilingual' ? '#E2E8F0' : '#FFFFFF';
      ctx.font = `700 ${sz}px "IBM Plex Sans Arabic", sans-serif`;
      const lines = wrapLines(ctx, scene.headline.ar, contentW, 3);
      for (const line of lines) {
        ctx.fillText(line, width - pad, y);
        y += Math.round(sz * 1.28);
      }
      y += 18;
    }

    // Body Copy
    const bodySz = isVertical ? 26 : 23;
    if (viewMode !== 'ar') {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `400 ${bodySz}px "Plus Jakarta Sans", sans-serif`;
      const lines = wrapLines(ctx, scene.body.en, contentW, 3);
      for (const line of lines) {
        ctx.fillText(line, pad, y);
        y += Math.round(bodySz * 1.42);
      }
      y += 12;
    }
    if (viewMode !== 'en') {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `400 ${bodySz}px "IBM Plex Sans Arabic", sans-serif`;
      const lines = wrapLines(ctx, scene.body.ar, contentW, 3);
      for (const line of lines) {
        ctx.fillText(line, width - pad, y);
        y += Math.round(bodySz * 1.5);
      }
    }
    ctx.restore();

    // Bottom Domain & Progress Rail
    const barY = height - pad - 24;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 ${isVertical ? 24 : 22}px "JetBrains Mono", monospace`;
    ctx.fillText(cleanHost, pad, barY - 14);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `500 ${isVertical ? 20 : 18}px "IBM Plex Sans Arabic", sans-serif`;
    ctx.fillText(brand.tagline.ar.slice(0, 42), width - pad, barY - 14);

    // Progress track
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(pad, barY, width - pad * 2, 6);
    ctx.fillStyle = brand.palette.accent;
    ctx.fillRect(pad, barY, (width - pad * 2) * progressTotal, 6);
  };

  recorder.start(250);
  const startTime = performance.now();

  await new Promise<void>((resolve) => {
    const step = () => {
      const elapsed = performance.now() - startTime;
      drawFrame(Math.min(elapsed, totalMs));
      if (onProgress) {
        onProgress(Math.min(99, Math.round((elapsed / totalMs) * 100)));
      }
      if (elapsed >= totalMs) {
        resolve();
      } else {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  });

  recorder.stop();
  stream.getTracks().forEach((track) => track.stop());
  const blob = await recordingDone;
  if (onProgress) onProgress(100);

  const blobUrl = URL.createObjectURL(blob);
  const ratioTag = aspectRatio === '9:16' ? '9x16-vertical' : '16x9-wide';
  return {
    aspectRatio,
    width,
    height,
    durationSec: totalDurationSec,
    mimeType: selectedMime,
    extension,
    filename: `${productionSlug}-promo-${ratioTag}.${extension}`,
    blobUrl,
    blob,
  };
}
