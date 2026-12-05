import type { Primer, Zone } from '../types';
import { allPaints, paintById } from '../store';
import { nearestPaints } from '../../core/lib/color';
import { isUnpaintedColour } from '../engine/engine';
import type { Library } from '../storage/db';
import { k, translate, type Lang } from '../../core/i18n';

export interface RecipeLine {
  zone: string;
  role: string;
  steps: { label: string; name: string; hex: string; brand?: string }[];
}

/**
 * Steps to paint the scheme: the primer first (if any), then every painted zone.
 * Colour zones still showing the photo's own colour are skipped: there is nothing to paint.
 */
export function buildRecipe(zones: Zone[], lib: Library, lang?: Lang, primer: Primer | null = null): RecipeLine[] {
  const t = (key: string) => translate(k(key), undefined, lang);
  const step = (label: string, hex: string, paintId?: string) => {
    const p = paintById(paintId, lib);
    return { label, hex, name: p ? p.name : hex.toUpperCase(), brand: p ? `${p.brand === 'Custom' ? t('brand.Custom') : p.brand} ${p.range}` : t('recipe.customMix') };
  };

  const lines: RecipeLine[] = [];
  if (primer?.kind === 'paint') {
    lines.push({ zone: t('primer.title'), role: t('primer.role'), steps: [step(t('primer.title'), primer.hex, primer.paintId)] });
  }
  for (const z of zones) {
    if (!z.visible || isUnpaintedColour(z)) continue;
    const steps = [step(t(z.contrast ? 'slot.contrast' : 'slot.base'), z.base.hex, z.base.paintId)];
    if (z.wash.enabled) steps.push(step(t('slot.wash'), z.wash.hex, z.wash.paintId));
    if (z.drybrush.enabled) steps.push(step(t('slot.drybrush'), z.drybrush.hex, z.drybrush.paintId));
    if (z.highlight.enabled) steps.push(step(t('slot.highlight'), z.highlight.hex, z.highlight.paintId));
    lines.push({ zone: z.name, role: `${t(`role.${z.role}`)} · ${t(`finish.${z.finish}`)}`, steps });
  }
  return lines;
}

/** Unique paints used by a set of zones (shopping list). */
export function paintsUsed(zones: Zone[], lib: Library, primer: Primer | null = null) {
  const ids = new Set<string>();
  if (primer?.kind === 'paint' && primer.paintId) ids.add(primer.paintId);
  for (const z of zones.filter((x) => x.visible && !isUnpaintedColour(x))) {
    for (const l of [z.base, z.wash.enabled && z.wash, z.drybrush.enabled && z.drybrush, z.highlight.enabled && z.highlight]) {
      if (l && l.paintId) ids.add(l.paintId);
    }
  }
  return [...ids].map((id) => paintById(id, lib)).filter((p) => !!p);
}

export function recipeToText(title: string, lines: RecipeLine[], lang?: Lang): string {
  const t = (key: string) => translate(k(key), undefined, lang);
  const out = [`# ${title}`, ''];
  for (const l of lines) {
    out.push(`## ${l.zone}`, `_${l.role}_`);
    l.steps.forEach((s, i) => out.push(`${i + 1}. ${s.label}: ${s.name} (${s.brand})`));
    out.push('');
  }
  out.push(`## ${t('recipe.shoppingList')}`);
  const pots = new Set<string>();
  lines.forEach((l) => l.steps.forEach((s) => s.brand !== t('recipe.customMix') && pots.add(`${s.name} (${s.brand})`)));
  out.push(...[...pots].sort().map((p) => `- ${p}`), '', `_${t('legal.short')}_`);
  return out.join('\n');
}

export interface PaletteLine {
  zone: string;
  hex: string;
  /** Paint chosen for the zone, or the closest paint of the catalogue ("≈") when the colour comes from the photo */
  paint?: string;
  /** The same paint, name and brand apart (saved with the gallery item) */
  paintName?: string;
  paintBrand?: string;
  near?: boolean;
  /** Colours of the effects (wash, drybrush, highlight) */
  dots: string[];
}

/**
 * The colours of the miniature for the share card (owner request 2026-12-02): every painted zone with
 * its paint, and every colour read from the photo with the closest paint, each with its colour code.
 * Background zones are left out; the same colour is listed once.
 */
export function paletteLines(zones: Zone[], lib: Library, lang?: Lang, primer: Primer | null = null): PaletteLine[] {
  const t = (key: string) => translate(k(key), undefined, lang);
  const out: PaletteLine[] = [];
  const seen = new Set<string>();
  const paints = allPaints(lib);
  const named = (id?: string) => {
    const p = paintById(id, lib);
    return p ? `${p.name} · ${p.brand === 'Custom' ? t('brand.Custom') : p.brand}` : undefined;
  };
  if (primer?.kind === 'paint') {
    const pp = paintById(primer.paintId, lib);
    out.push({ zone: t('primer.title'), hex: primer.hex.toUpperCase(), paint: named(primer.paintId), paintName: pp?.name, paintBrand: pp?.brand, dots: [] });
    seen.add(primer.hex.toUpperCase());
  }
  for (const z of zones) {
    if (!z.visible || z.isBackground) continue;
    const hex = z.base.hex.toUpperCase();
    if (seen.has(hex)) continue;
    seen.add(hex);
    const chosen = named(z.base.paintId);
    const near = chosen ? undefined : nearestPaints(hex, paints, 1)[0]?.paint;
    const used = chosen ? paintById(z.base.paintId, lib) : near;
    out.push({
      zone: z.name,
      hex,
      paint: chosen ?? (near ? `${near.name} · ${near.brand === 'Custom' ? t('brand.Custom') : near.brand}` : undefined),
      paintName: used?.name,
      paintBrand: used ? (used.brand === 'Custom' ? t('brand.Custom') : used.brand) : undefined,
      near: !chosen && !!near,
      dots: [z.wash.enabled && z.wash.hex, z.drybrush.enabled && z.drybrush.hex, z.highlight.enabled && z.highlight.hex].filter((x): x is string => !!x),
    });
  }
  return out;
}

/**
 * What a gallery item keeps of the scheme (owner request 2026-12-05, no migration: it fits the
 * existing "paints" list): the colour scheme of the card (zone, colour code, paint) first, then the
 * other paints of the recipe (effects) without a zone.
 */
export function galleryScheme(zones: Zone[], lib: Library, primer: Primer | null = null, lang?: Lang) {
  const scheme = paletteLines(zones, lib, lang, primer).map((l) => ({
    zone: l.zone.slice(0, 60),
    hex: l.hex,
    name: l.paintName ?? '',
    brand: l.paintBrand ?? '',
    ...(l.near ? { near: true } : {}),
  }));
  const listed = new Set(scheme.map((s) => `${s.name}|${s.brand}`));
  const others = paintsUsed(zones, lib, primer)
    .filter((p) => !listed.has(`${p.name}|${p.brand}`))
    .map((p) => ({ name: p.name, brand: p.brand, hex: p.hex }));
  return [...scheme, ...others].slice(0, 40);
}
