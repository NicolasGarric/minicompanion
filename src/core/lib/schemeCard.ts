import QRCode from 'qrcode';
import { translate, type Lang } from '../i18n';
import { APP_NAME } from '../brand';
import { DISPLAY, drawCover, fitText, FONT, wrap } from './card';

/**
 * "My painting scheme" card (square 1080×1080 or story 1080×1920): painted image, optional
 * reference inset, colour scheme and QR code. Drawn from the PAINT editor and, since 2026-12-05,
 * from a gallery item on the player's profile.
 */
export interface CardLine {
  zone: string;
  hex: string;
  paint?: string;
  near?: boolean;
  dots: string[];
}

type T = (key: Parameters<typeof translate>[0], vars?: Record<string, string | number>) => string;

export async function drawSchemeLayout(
  ctx: CanvasRenderingContext2D,
  o: { story: boolean; W: number; H: number; pad: number; name: string; painted: CanvasImageSource & { width: number; height: number }; reference?: CanvasImageSource & { width: number; height: number }; lines: CardLine[]; qr?: { url: string; caption: string }; t: T },
) {
  const { story, W, H, pad, name, painted, reference, lines, qr, t } = o;
  // Layout: story = big image on top + list below; square = image left + list right.
  const img = story ? { x: pad, y: 200, w: W - pad * 2, h: 940 } : { x: pad, y: 170, w: 470, h: 700 };
  const list = story ? { x: pad, y: 1200, w: W - pad * 2 } : { x: pad + 470 + 40, y: 170, w: W - pad * 2 - 510 };

  ctx.fillStyle = '#ff4f7b';
  ctx.font = `700 ${story ? 30 : 26}px ${FONT}`;
  ctx.fillText(t('card.kicker'), pad, story ? 96 : 84);
  ctx.fillStyle = '#1d2a5b';
  ctx.font = `400 ${story ? 64 : 52}px ${DISPLAY}`;
  ctx.fillText(fitText(ctx, name, W - pad * 2), pad, story ? 164 : 140);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(img.x, img.y, img.w, img.h, 24);
  ctx.clip();
  ctx.fillStyle = '#e4d8bd';
  ctx.fillRect(img.x, img.y, img.w, img.h);
  drawCover(ctx, painted, img.x, img.y, img.w, img.h);
  ctx.restore();

  // Reference image inset (the user's own photo)
  if (reference) {
    const inset = story ? 260 : 170;
    const ix = img.x + img.w - inset - 20;
    const iy = img.y + img.h - inset - 20;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(ix, iy, inset, inset, 16);
    ctx.clip();
    drawCover(ctx, reference, ix, iy, inset, inset);
    ctx.restore();
    ctx.strokeStyle = '#1d2a5b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(ix, iy, inset, inset, 16);
    ctx.stroke();
    ctx.fillStyle = 'rgba(29,42,91,0.85)';
    ctx.fillRect(ix, iy + inset - 40, inset, 40);
    ctx.fillStyle = '#f4ecdc';
    ctx.font = `500 22px ${FONT}`;
    ctx.fillText(t('card.reference'), ix + 12, iy + inset - 12);
  }

  // Palette of the miniature: swatch, zone, paint (chosen, or ≈ closest), colour code
  const qrSize = story ? 230 : 210;
  // QR code: under the palette (square), right of it (story)
  const qrBox = qr ? (story ? { x: W - pad - qrSize, y: list.y + 40 } : { x: list.x, y: 870 - qrSize - 34 }) : null;
  const listW = qrBox && story ? list.w - qrSize - 40 : list.w;
  ctx.fillStyle = '#ff4f7b';
  ctx.font = `700 ${story ? 26 : 22}px ${FONT}`;
  ctx.fillText(t('card.palette'), list.x, list.y + (story ? 4 : 14));
  const top = list.y + (story ? 30 : 40);
  const bottom = qrBox && !story ? qrBox.y - 24 : story ? H - 230 : 870;
  const rowH = story ? 76 : 70;
  const maxRows = Math.max(1, Math.floor((bottom - top) / rowH));
  let y = top;
  for (const l of lines.slice(0, lines.length > maxRows ? maxRows - 1 : maxRows)) {
    ctx.fillStyle = l.hex;
    ctx.beginPath();
    ctx.roundRect(list.x, y, 52, 52, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(29,42,91,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    l.dots.forEach((hex, i) => {
      ctx.fillStyle = hex;
      ctx.beginPath();
      ctx.arc(list.x + 64 + i * 18, y + 44, 7, 0, Math.PI * 2);
      ctx.fill();
    });
    const tx = list.x + (l.dots.length ? 64 + l.dots.length * 18 + 4 : 68);
    const tw = listW - (tx - list.x);
    ctx.font = `700 ${story ? 22 : 19}px ${FONT}`;
    const code = l.hex;
    const cw = ctx.measureText(code).width;
    ctx.fillStyle = '#1d2a5b';
    ctx.fillText(code, list.x + listW - cw, y + 20);
    ctx.fillStyle = '#3e4a7a';
    ctx.font = `500 ${story ? 22 : 19}px ${FONT}`;
    ctx.fillText(fitText(ctx, l.zone, tw - cw - 12), tx, y + 20);
    ctx.fillStyle = '#1d2a5b';
    ctx.font = `600 ${story ? 26 : 22}px ${FONT}`;
    ctx.fillText(fitText(ctx, l.paint ? `${l.near ? '≈ ' : ''}${l.paint}` : code, tw), tx, y + 48);
    y += rowH;
  }
  if (lines.length > maxRows) {
    ctx.fillStyle = '#3e4a7a';
    ctx.font = `500 22px ${FONT}`;
    ctx.fillText(t('card.more', { count: lines.length - (maxRows - 1) }), list.x, y + 24);
  }
  if (qr && qrBox) {
    const q = document.createElement('canvas');
    await QRCode.toCanvas(q, qr.url, { margin: 1, width: qrSize, errorCorrectionLevel: qr.url.length > 120 ? 'L' : 'M', color: { dark: '#1d2a5b', light: '#fffaf0' } });
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(qrBox.x - 8, qrBox.y - 8, qrSize + 16, qrSize + 16, 14);
    ctx.fillStyle = '#fffaf0';
    ctx.fill();
    ctx.strokeStyle = '#1d2a5b';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
    ctx.drawImage(q, qrBox.x, qrBox.y, qrSize, qrSize);
    ctx.fillStyle = '#1d2a5b';
    ctx.font = `600 ${story ? 22 : 19}px ${FONT}`;
    if (story) wrap(ctx, qr.caption, qrBox.x - 8, qrBox.y + qrSize + 40, qrSize + 16, 28);
    else wrap(ctx, qr.caption, qrBox.x + qrSize + 24, qrBox.y + 30, list.w - qrSize - 24, 26);
  }
}

export function drawCardFooter(ctx: CanvasRenderingContext2D, o: { story: boolean; W: number; H: number; pad: number; t: T }) {
  const { story, W, H, pad, t } = o;
  // Footer: organic reach + short disclaimer
  ctx.fillStyle = '#1d2a5b';
  ctx.fillRect(0, H - (story ? 200 : 150), W, 2);
  ctx.fillStyle = '#ff4f7b';
  ctx.font = `700 ${story ? 32 : 28}px ${FONT}`;
  ctx.fillText(t('card.madeWith', { app: APP_NAME }), pad, H - (story ? 140 : 100));
  ctx.fillStyle = '#6b6d86';
  ctx.font = `400 ${story ? 21 : 19}px ${FONT}`;
  wrap(ctx, t('legal.short'), pad, H - (story ? 96 : 64), W - pad * 2, story ? 30 : 26);

}

/** Card of a saved gallery item: its image and saved colour scheme, QR code to its page on the profile. */
export async function galleryCard(o: { format: 'square' | 'story'; title: string; imageUrl: string; lines: CardLine[]; qr: { url: string; caption: string }; lang: Lang }): Promise<Blob> {
  const t: T = (key, vars) => translate(key, vars, o.lang);
  await Promise.allSettled([document.fonts.load(`700 64px ${FONT}`), document.fonts.load(`400 28px ${FONT}`), document.fonts.load(`400 52px ${DISPLAY}`)]);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = o.imageUrl;
  await img.decode();
  const story = o.format === 'story';
  const W = 1080;
  const H = story ? 1920 : 1080;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f4ecdc';
  ctx.fillRect(0, 0, W, H);
  const pad = 64;
  await drawSchemeLayout(ctx, { story, W, H, pad, name: o.title, painted: img, lines: o.lines, qr: o.qr, t });
  drawCardFooter(ctx, { story, W, H, pad, t });
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('card'))), 'image/png'));
}

export { APP_NAME };
