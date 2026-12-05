import type { GalleryPaint } from './gallery';

/**
 * The colour scheme as plain text (owner request 2026-12-05): one line per zone with its colour
 * code and paint, then the other paints, to paste in a message, a forum post or notes.
 */
export function schemeText(title: string, paints: GalleryPaint[], alsoUsed: string, url?: string): string {
  const line = (p: GalleryPaint) => {
    const paint = p.name ? `${p.near ? '≈ ' : ''}${p.name}${p.brand ? ` (${p.brand})` : ''}` : '';
    return `• ${p.zone ? `${p.zone}: ` : ''}${p.hex.toUpperCase()}${paint ? ` — ${paint}` : ''}`;
  };
  const zones = paints.filter((p) => p.zone);
  const others = paints.filter((p) => !p.zone);
  return [
    title,
    ...zones.map(line),
    ...(others.length ? [zones.length ? `${alsoUsed}:` : '', ...others.map(line)].filter(Boolean) : []),
    ...(url ? ['', url] : []),
    'MiniCompanion',
  ].join('\n');
}
