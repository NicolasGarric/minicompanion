import { useEffect } from 'react';
import { useT } from '../../core/i18n';
import { setPageMeta } from '../../core/seo';
import { requireSignIn, useSession } from '../../core/auth/session';
import { backendConfigured } from '../../core/auth/supabase';
import { GallerySection } from '../../core/gallery/GallerySection';
import { PaintHome } from './PaintHome';

/**
 * PAINT › Sandbox (owner request 2026-12-05): colour studies on any image. Upload a photo (or the
 * demo), paint its zones in the editor, save the render to my gallery and share it with its
 * colour codes. The studies kept on this device are listed under the start buttons.
 */
export function Sandbox() {
  const t = useT();
  useEffect(() => setPageMeta({ title: t('nav.paint.sandbox'), description: t('sandbox.lead') }), [t]);
  return (
    <div className="narrow sandbox">
      <div className="page-head">
        <div>
          <h1>{t('nav.paint.sandbox')}</h1>
          <p className="lead">{t('sandbox.lead')}</p>
        </div>
      </div>
      <PaintHome embedded />
      <SavedStudies />
    </div>
  );
}

/** The colour studies saved to my gallery (account), with their colour codes and share options. */
export function SavedStudies() {
  const t = useT();
  const session = useSession((s) => s.session);
  if (!backendConfigured) return null;
  if (!session) {
    return (
      <section className="card gallery">
        <h2>{t('sandbox.saved')}</h2>
        <p className="hint">{t('sandbox.signin')}</p>
        <button type="button" className="btn small" onClick={requireSignIn}>
          {t('auth.signin.cta')}
        </button>
      </section>
    );
  }
  return <GallerySection title={t('sandbox.saved')} />;
}
