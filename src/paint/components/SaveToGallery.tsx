import { useState } from 'react';
import { useStore } from '../store';
import { galleryScheme } from '../lib/recipe';
import { renderOffscreen } from '../lib/render';
import { engine } from '../engine/engine';
import { fitImageData } from '../../core/lib/image';
import { addToGallery } from '../../core/gallery/gallery';
import { requireSignIn, useSession } from '../../core/auth/session';
import { backendConfigured } from '../../core/auth/supabase';
import { useLang, useT, type Lang } from '../../core/i18n';
import { Icon } from '../../core/ui/ui';

/** Longest side of a gallery image: sharp on screen, light on storage. */
const GALLERY_SIDE = 1600;

/** Saves the current render with its colour scheme to my gallery; returns the new item id. */
export async function saveRenderToGallery(lang: Lang, isPublic = false): Promise<string> {
  const s = useStore.getState();
  const image = fitImageData(renderOffscreen(s.zones, s.primer), GALLERY_SIDE);
  // The colour scheme (zones, colour codes, paints) is kept with the image, for the profile.
  const paints = galleryScheme(s.zones, s.library, s.primer, lang);
  // The model alone keeps its transparency (WebP, or PNG where WebP cannot be encoded).
  return addToGallery(image, engine.cutout, s.projectName, paints, isPublic);
}

export function galleryErrorKey(e: unknown) {
  const message = (e as { message?: string }).message ?? '';
  return message.includes('photo_quota') ? 'games.error.photo_quota' : message.includes('gallery_full') ? 'gallery.full' : 'gallery.error';
}

/** Step 3: saves the current render to the player's gallery (profile). */
export function SaveToGallery() {
  const t = useT();
  const lang = useLang((l) => l.lang);
  const session = useSession((s) => s.session);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  if (!backendConfigured) return null;

  const save = async () => {
    if (!session) return requireSignIn();
    setState('saving');
    try {
      await saveRenderToGallery(lang);
      setState('saved');
      useStore.getState().toast(t('gallery.saved'), 'success');
    } catch (e) {
      setState('idle');
      useStore.getState().toast(t(galleryErrorKey(e)), 'error');
    }
  };

  return (
    <div className="save-gallery">
      <button className="btn wide" onClick={save} disabled={state === 'saving'}>
        {state === 'saving' ? <span className="spinner small" /> : <Icon name="upload" size={16} />}{' '}
        {t(session ? 'gallery.save' : 'gallery.saveSignin')}
      </button>
      {state === 'saved' && (
        <a className="small" href="/paint/gallery">
          {t('gallery.open')} →
        </a>
      )}
    </div>
  );
}
