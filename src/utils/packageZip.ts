import JSZip from 'jszip';
import type {
  MediaMarketingPackage,
  RenderedBrandAssets,
  RenderedImageAsset,
  RenderedVideoAsset,
} from '../types/mediaPackage';

function dataUrlToBase64(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function triggerDataUrlDownload(dataUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function downloadMediaPackageZip(params: {
  mediaPackage: MediaMarketingPackage;
  brandAssets: RenderedBrandAssets;
  images: RenderedImageAsset[];
  videos: RenderedVideoAsset[];
  aiImages?: { filename: string; dataUrl: string }[];
  aiVideos?: { filename: string; dataUrl: string }[];
  aiVoices?: { filename: string; dataUrl: string }[];
}): Promise<void> {
  const { mediaPackage, brandAssets, images, videos, aiImages = [], aiVideos = [], aiVoices = [] } = params;
  const zip = new JSZip();

  // 1. Brand & Logo Folder
  const brandFolder = zip.folder('brand');
  if (brandFolder) {
    brandFolder.file('logo-mark.svg', brandAssets.logoMarkSvg);
    if (brandAssets.logoMarkPng512) {
      brandFolder.file('logo-512x512.png', dataUrlToBase64(brandAssets.logoMarkPng512), {
        base64: true,
      });
    }
    if (brandAssets.logoWordmarkPng) {
      brandFolder.file('logo-wordmark-1200x400.png', dataUrlToBase64(brandAssets.logoWordmarkPng), {
        base64: true,
      });
    }
    brandFolder.file(
      'brand-palette.json',
      JSON.stringify(
        {
          brandNameEn: mediaPackage.brand.brandNameEn,
          brandNameAr: mediaPackage.brand.brandNameAr,
          tagline: mediaPackage.brand.tagline,
          palette: mediaPackage.brand.palette,
        },
        null,
        2
      )
    );
  }

  // 2. Favicons & Web Manifest Folder
  const favFolder = zip.folder('favicons');
  if (favFolder) {
    for (const fav of brandAssets.favicons) {
      if (fav.dataUrl) {
        favFolder.file(fav.filename, dataUrlToBase64(fav.dataUrl), { base64: true });
      }
    }
    favFolder.file('site.webmanifest', brandAssets.manifestJson);
    favFolder.file('head-tags.html', brandAssets.headHtmlSnippet);
  }

  // 3. Multi-Format Campaign Images Folder
  const imgFolder = zip.folder('images');
  if (imgFolder) {
    for (const img of images) {
      if (img.dataUrl) {
        imgFolder.file(img.filename, dataUrlToBase64(img.dataUrl), { base64: true });
      }
    }
    for (const aiImg of aiImages) {
      if (aiImg.dataUrl) {
        imgFolder.file(aiImg.filename, dataUrlToBase64(aiImg.dataUrl), { base64: true });
      }
    }
  }

  // 4. Short Promo Videos Folder
  if (videos.length > 0 || aiVideos.length > 0) {
    const vidFolder = zip.folder('videos');
    if (vidFolder) {
      for (const vid of videos) {
        vidFolder.file(vid.filename, vid.blob);
      }
      for (const aiVid of aiVideos) {
        if (aiVid.dataUrl) {
          vidFolder.file(aiVid.filename, dataUrlToBase64(aiVid.dataUrl), { base64: true });
        }
      }
    }
  }

  // 4b. Voiceover Audio Folder
  if (aiVoices.length > 0) {
    const audioFolder = zip.folder('audio');
    if (audioFolder) {
      for (const voice of aiVoices) {
        if (voice.dataUrl) {
          audioFolder.file(voice.filename, dataUrlToBase64(voice.dataUrl), { base64: true });
        }
      }
    }
  }

  // 5. Bilingual Social Publishing Kit Folder
  const socialFolder = zip.folder('social');
  if (socialFolder) {
    const mdLines: string[] = [
      `# Social Media Publishing Kit — ${mediaPackage.productionNameEn} | ${mediaPackage.productionNameAr}`,
      `Live URL: ${mediaPackage.productionUrl}`,
      `Generated: ${mediaPackage.generatedAt}`,
      '',
    ];

    for (const post of mediaPackage.socialPosts) {
      mdLines.push(`## ${post.platformLabel}`);
      mdLines.push(`- **Optimal MENA Time:** ${post.bestTimeMena}`);
      mdLines.push(`- **Recommended Visual:** ${post.recommendedAsset}`);
      mdLines.push(`- **Tracked URL (UTM):** ${post.utmUrl}`);
      mdLines.push('');
      mdLines.push('### English Post');
      mdLines.push(post.captionEn);
      if (post.hashtagsEn.length > 0) {
        mdLines.push('');
        mdLines.push(post.hashtagsEn.join(' '));
      }
      mdLines.push('');
      mdLines.push('### المنشور العربي');
      mdLines.push(post.captionAr);
      if (post.hashtagsAr.length > 0) {
        mdLines.push('');
        mdLines.push(post.hashtagsAr.join(' '));
      }
      mdLines.push('');
      mdLines.push('---');
      mdLines.push('');
    }

    socialFolder.file('captions-bilingual.md', mdLines.join('\n'));
    socialFolder.file('social-posts.json', JSON.stringify(mediaPackage.socialPosts, null, 2));
  }

  // 6. Launch README
  zip.file(
    'LAUNCH-CHECKLIST.md',
    [
      `# ${mediaPackage.productionNameEn} — Media Marketing Package`,
      '',
      `Website: ${mediaPackage.productionUrl}`,
      '',
      '## Contents',
      '- `/brand/` — Scalable SVG emblem, 512x512 app icon, 1200x400 wordmark banner, and color palette JSON.',
      '- `/favicons/` — 16x16, 32x32, 48x48, 180x180 (Apple), 192x192 (Android) PNG icons, `site.webmanifest`, and copy-ready `<head>` HTML tags.',
      `- \`/images/\` — Branded social templates + ${aiImages.length} AI-generated bespoke campaign visual(s).`,
      videos.length > 0 || aiVideos.length > 0
        ? `- \`/videos/\` — ${[...videos.map((v) => v.filename), ...aiVideos.map((v) => v.filename)].join(', ')}.`
        : '- `/videos/` — Render or AI-generate a 9:16 or 16:9 promo video in End-to-End Marketing Platform (EEMP) to include video files here.',
      ...(aiVoices.length > 0
        ? [`- \`/audio/\` — ${aiVoices.map((a) => a.filename).join(', ')}.`]
        : []),
      '- `/social/` — Ready-to-publish Arabic & English copy, hashtags, posting schedule, and UTM links for X, WhatsApp, Facebook, Instagram, TikTok, and LinkedIn.',
    ].join('\n')
  );

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(zipBlob, `${mediaPackage.productionSlug}-media-marketing-package.zip`);
}
