import { useEffect, useState } from 'react';
import type { GalleryPaint } from './gallery';
import { galleryCard, type CardLine } from '../lib/schemeCard';
import { download, slug } from '../lib/image';
import { useLang, useT } from '../i18n';
import { Icon, Segmented } from '../ui/ui';
import { ShareButton } from '../ui/ShareButton';
import { CopyCodes } from './CopyCodes';

/** Card lines from the scheme saved with a gallery item (older items: their paints only). */
export function cardLines(paints: GalleryPaint[]): CardLine[] {
  const zones = paints.filter((p) => p.zone);
  if (zones.length) return zones.map((p) => ({ zone: p.zone!, hex: p.hex, paint: p.name ? `${p.name}${p.brand ? ` · ${p.brand}` : ''}` : undefined, near: p.near, dots: [] }));
  return paints.map((p) => ({ zone: p.brand, hex: p.hex, paint: p.name, dots: [] }));
}

/**
 * Share a saved painting from the player's profile (owner request 2026-12-05): a link that always
 * opens this painting and its colour scheme, and the square / story card with a QR code to it.
 */
export function GalleryCardShare({ item, url }: { item: { id: string; title: string; full?: string; url?: string; paints: GalleryPaint[] }; url: string }) {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<'square' | 'story'>('square');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const image = item.full ?? item.url;

  useEffect(() => {
    if (!open || !image) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    setPreview(null);
    setError(false);
    galleryCard({ format, title: item.title, imageUrl: image, lines: cardLines(item.paints), qr: { url, caption: t('card.qrPainting') }, lang }).then(
      (b) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(b);
        setBlob(b);
        setPreview(objectUrl);
      },
      () => !cancelled && setError(true),
    );
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, format, image, url, lang, item.id]);

  const name = `${slug(item.title)}-${format}.png`;
  const file = () => new File([blob!], name, { type: 'image/png' });
  const canShareFile = !!blob && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file()] });

  return (
    <div className="gallery-share">
      <p className="chips">
        <ShareButton title={item.title} text={t('share.text', { name: item.title })} url={url} />
        <button type="button" className="btn small" onClick={() => setOpen(!open)} aria-expanded={open}>
          <Icon name="download" size={14} /> {t('gallery.card')}
        </button>
        <CopyCodes title={item.title} paints={item.paints} url={url} />
      </p>
      {open && (
        <div className="share">
          <Segmented<'square' | 'story'> value={format} onChange={setFormat}
            options={[{ value: 'square', label: t('share.square') }, { value: 'story', label: t('share.story') }]} />
          <div className={`share-preview ${format}`}>
            {preview ? <img src={preview} alt={t('share.previewAlt')} /> : error ? <p className="hint">{t('gallery.error')}</p> : <span className="spinner" />}
          </div>
          <div className="share-actions">
            <button className="btn primary" disabled={!blob} onClick={() => download(blob!, name)}>
              <Icon name="download" size={15} /> {t('share.download')}
            </button>
            {canShareFile && (
              <button className="btn" onClick={() => navigator.share({ files: [file()], title: item.title, url }).catch(() => undefined)}>
                <Icon name="share" size={15} /> {t('share.native')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
