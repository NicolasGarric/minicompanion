import { useState } from 'react';
import { useT } from '../i18n';
import { navigate } from '../router';
import { Icon } from '../ui/ui';
import { useSession } from './session';
import { PileSyncBanner } from '../../paint/components/PileSync';
import { useHobby } from '../../paint/hobby/store';

/**
 * Sign out (owner request 2026-12-01): the save bar first, so changes not sent yet can be saved on the
 * account before leaving; then the button. What stays on this device is said plainly.
 */
export function SignOutPage() {
  const t = useT();
  const { ready, session, signOut } = useSession();
  const pending = useHobby((s) => s.sync.dirty.length + s.sync.gone.armies.length + s.sync.gone.units.length + s.sync.gone.decks.length > 0);
  const [busy, setBusy] = useState(false);
  if (!ready) return <div className="narrow"><span className="spinner" /></div>;
  if (!session) {
    return (
      <div className="narrow signout-page">
        <h1>{t('signout.title')}</h1>
        <p>{t('signout.already')}</p>
        <a className="btn primary" href="/signin">{t('auth.signin.cta')}</a>
      </div>
    );
  }
  return (
    <div className="narrow signout-page">
      <h1>{t('signout.title')}</h1>
      <p>{t('signout.as', { who: session.user.email ?? '' })}</p>
      <PileSyncBanner />
      {pending && <p className="notice">{t('signout.pending')}</p>}
      <p className="hint">{t('signout.device')}</p>
      <div className="nav-row">
        <a className="btn ghost" href="/account">{t('nav.account')}</a>
        <button className="btn primary" disabled={busy} onClick={async () => {
          setBusy(true);
          await signOut();
          navigate('/');
        }}><Icon name="logout" size={16} /> {t('auth.signout')}</button>
      </div>
    </div>
  );
}
