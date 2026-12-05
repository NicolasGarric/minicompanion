import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import { useLang, useT } from '../../core/i18n';
import { generateCard, schemeLink, type CardFormat } from '../lib/share';
import { download, slug } from '../../core/lib/image';
import { track } from '../../core/analytics';
import { Icon, Modal, Segmented } from '../../core/ui/ui';
import { useSession } from '../../core/auth/session';
import { findMyGalleryItem } from '../../core/gallery/gallery';
import { setGalleryItemPublic } from '../../play/lib/social';
import { galleryErrorKey, saveRenderToGallery } from './SaveToGallery';
import { CopyCodes } from '../../core/gallery/CopyCodes';
import { galleryScheme } from '../lib/recipe';

/** "My scheme" card: story / square image + public link. */
export function ShareDialog() {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const zones = useStore((s) => s.zones);
  const library = useStore((s) => s.library);
  const primer = useStore((s) => s.primer);
  const projectName = useStore((s) => s.projectName);
  const { set, toast } = useStore.getState();
  const [format, setFormat] = useState<CardFormat>('square');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [link, setLink] = useState('');
  // The colour codes of the scheme (zone, hex, closest paint), to copy as text
  const codes = useMemo(() => galleryScheme(zones, library, primer, lang), [zones, library, primer, lang]);
  // QR code on the card (owner request 2026-12-02): the player's profile (gallery) or the scheme link
  const profile = useSession((s) => s.profile);
  const [qrOn, setQrOn] = useState(true);
  const [qrTo, setQrTo] = useState<'profile' | 'scheme'>(profile ? 'profile' : 'scheme');
  const target = profile && qrTo === 'profile' ? 'profile' : 'scheme';
  // The QR code leads to this painting on the profile (image + colour scheme), once it is in the gallery
  const [item, setItem] = useState<{ id: string; is_public: boolean } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    findMyGalleryItem(projectName).then((i) => !cancelled && setItem(i), () => !cancelled && setItem(null));
    return () => {
      cancelled = true;
    };
  }, [profile?.id, projectName]);
  const saveToProfile = async () => {
    setBusy(true);
    try {
      if (item) {
        await setGalleryItemPublic(item.id, true);
        setItem({ ...item, is_public: true });
      } else {
        setItem({ id: await saveRenderToGallery(lang, true), is_public: true });
      }
      toast(t('gallery.saved'), 'success');
    } catch (e) {
      toast(t(galleryErrorKey(e)), 'error');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    setPreview(null);
    (async () => {
      const l = await schemeLink(projectName, zones);
      const qr = !qrOn || format === 'compare' ? undefined : target === 'profile' && profile
        ? item
          ? { url: `${location.origin}/u/${profile.handle}?p=${item.id}`, caption: t('card.qrPainting') }
          : { url: `${location.origin}/u/${profile.handle}`, caption: t('card.qrProfile', { handle: profile.handle }) }
        : { url: l, caption: t('card.qrScheme') };
      const b = await generateCard({ format, name: projectName, zones, primer, library, lang, link: l, qr });
      if (cancelled) return;
      url = URL.createObjectURL(b);
      setLink(l);
      setBlob(b);
      setPreview(url);
      track('card_generated', format);
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [format, lang, projectName, zones, primer, library, qrOn, target, profile?.handle, item?.id]);

  const file = () => new File([blob!], `${slug(projectName)}-${format}.png`, { type: 'image/png' });
  const canShareFile = !!blob && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file()] });

  const share = async () => {
    try {
      await navigator.share({ files: [file()], title: projectName, text: t('share.text', { name: projectName }), url: link });
      track('card_shared', 'native');
    } catch {
      /* the user closed the share sheet */
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      track('card_shared', 'link');
      toast(t('share.linkCopied'), 'success');
    } catch {
      toast(t('toast.clipboardDenied'), 'error');
    }
  };

  return (
    <Modal title={t('share.title')} onClose={() => set({ shareOpen: false })}>
      <div className="share">
        <Segmented<CardFormat>
          value={format}
          onChange={setFormat}
          options={[
            { value: 'square', label: t('share.square') },
            { value: 'story', label: t('share.story') },
            { value: 'compare', label: t('share.compare') },
          ]}
        />
        <div className={`share-preview ${format}`}>
          {preview ? <img src={preview} alt={t('share.previewAlt')} /> : <span className="spinner" />}
        </div>
        {format !== 'compare' && (
          <div className="share-qr">
            <label className="check"><input type="checkbox" checked={qrOn} onChange={(e) => setQrOn(e.target.checked)} /> {t('share.qr')}</label>
            {qrOn && profile && (
              <Segmented<'profile' | 'scheme'> value={target} onChange={setQrTo}
                options={[{ value: 'profile', label: t('share.qrProfile') }, { value: 'scheme', label: t('share.qrScheme') }]} />
            )}
            {qrOn && target === 'profile' && profile && (
              <div className="hint small">
                {profile.is_public === false ? <p>{t('share.qrPrivate')} <a href="/account">{t('share.qrAccount')}</a></p> : null}
                {item?.is_public ? (
                  <p>{t('share.qrLinked')} <a href={`/u/${profile.handle}?p=${item.id}`}>{t('gallery.showScheme')}</a></p>
                ) : item !== undefined ? (
                  <p>
                    {t(item ? 'share.qrItemPrivate' : 'share.qrNotSaved')}{' '}
                    <button className="btn small" disabled={busy} onClick={saveToProfile}>
                      {busy ? <span className="spinner small" /> : <Icon name="upload" size={14} />} {t(item ? 'share.qrMakePublic' : 'share.qrSave')}
                    </button>
                  </p>
                ) : null}
              </div>
            )}
            {qrOn && !profile && <p className="hint small">{t('share.qrSignin')}</p>}
          </div>
        )}
        <div className="share-actions">
          <button
            className="btn primary"
            disabled={!blob}
            onClick={() => {
              download(blob!, `${slug(projectName)}-${format}.png`);
              track('card_shared', 'download');
            }}
          >
            <Icon name="download" size={15} /> {t('share.download')}
          </button>
          {canShareFile && (
            <button className="btn" onClick={share}>
              <Icon name="share" size={15} /> {t('share.native')}
            </button>
          )}
          <button className="btn" disabled={!link} onClick={copyLink}>
            <Icon name="link" size={15} /> {t('share.copyLink')}
          </button>
          <CopyCodes title={projectName} paints={codes} url={link || undefined} className="btn" />
        </div>
        <p className="hint">{t('share.linkHint')}</p>
      </div>
    </Modal>
  );
}
