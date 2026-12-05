import type { GalleryPaint } from './gallery';
import { useT } from '../i18n';
import { Swatch } from '../ui/ui';

/**
 * Colour scheme saved with a gallery item (owner request 2026-12-05): the zones of the miniature
 * with their colour code and paint, then the other paints of the recipe. Older items only have the
 * paints: they are listed the same way, without zones.
 */
export function SchemeList({ paints, compact }: { paints: GalleryPaint[]; compact?: boolean }) {
  const t = useT();
  if (!paints.length) return null;
  const zones = paints.filter((p) => p.zone);
  const others = paints.filter((p) => !p.zone);
  const line = (p: GalleryPaint, i: number) => (
    <li key={`${p.zone ?? ''}${p.hex}${i}`}>
      <Swatch hex={p.hex} size={compact ? 16 : 26} ring />
      <span className="scheme-text">
        {p.zone && <span className="muted small">{p.zone}</span>}
        <strong className={compact ? 'small' : undefined}>
          {p.name ? `${p.near ? '≈ ' : ''}${p.name}${p.brand ? ` · ${p.brand}` : ''}` : p.hex}
        </strong>
      </span>
      {p.name && <code className="muted small">{p.hex}</code>}
    </li>
  );
  return (
    <div className={`scheme-list ${compact ? 'compact' : ''}`}>
      {zones.length > 0 && <ul>{zones.map(line)}</ul>}
      {others.length > 0 && (
        <>
          {zones.length > 0 && <p className="muted small">{t('gallery.alsoUsed')}</p>}
          <ul>{others.map(line)}</ul>
        </>
      )}
    </div>
  );
}
