import { useEffect } from 'react';
import { create } from 'zustand';
import { useT } from '../../core/i18n';
import { useSession } from '../../core/auth/session';
import { backendConfigured } from '../../core/auth/supabase';
import { Icon } from '../../core/ui/ui';
import { useHobby } from '../hobby/store';
import { importPile, pullPile, pushPile, remoteStamp } from '../hobby/sync';
import { isSandbox } from '../../dev/sandbox';

/** Labels of the rows made from older units (points, stars, note), in the player's language. */
export function useLegacyLabels() {
  const t = useT();
  return { points: t('cards.row.points'), stars: t('cards.row.stars'), note: t('cards.row.note') };
}
type Labels = ReturnType<typeof useLegacyLabels>;

/** What the last exchange with the account did, shared by the automatic sync and the Save buttons. */
interface SyncStatus { busy: boolean; at: number | null; error: boolean; detail?: string }
const useStatus = create<SyncStatus>(() => ({ busy: false, at: null, error: false }));

/** Runs one exchange at a time; returns false when another one is running. */
async function exchange(job: () => Promise<void>): Promise<boolean> {
  if (useStatus.getState().busy) return false;
  useStatus.setState({ busy: true });
  try {
    await job();
    useStatus.setState({ busy: false, at: Date.now(), error: false, detail: undefined });
  } catch (e) {
    // The message helps when a player reports a problem (e.g. a migration not applied yet)
    const m = e as { message?: string; code?: string };
    useStatus.setState({ busy: false, error: true, detail: [m?.code, m?.message].filter(Boolean).join(' ').slice(0, 200) || undefined });
  }
  return true;
}

/**
 * Save now (owner request 2026-12-01: "when a list is finished, save it and find it on every device"):
 * the first time it puts the whole pile on the account, then it sends what changed and brings back
 * what other devices saved.
 */
export function saveNow(uid: string, labels: Labels) {
  if (isSandbox()) return Promise.resolve(false);
  const linked = useHobby.getState().sync.owner === uid;
  return exchange(async () => {
    if (!linked) await importPile(uid, labels);
    else {
      await pushPile(uid, labels);
      await pullPile(uid);
    }
  });
}

/**
 * Keeps My pile in sync with the account (mounted once in the shell): push what is pending and pull
 * when the app opens and each time it comes back to the front (another device may have saved), push
 * a couple of seconds after each change. Does nothing before the pile is on the account.
 */
export function usePileSync() {
  const uid = useSession((s) => s.session?.user.id ?? null);
  const owner = useHobby((s) => s.sync.owner);
  const dirty = useHobby((s) => s.sync.dirty.length + s.sync.gone.armies.length + s.sync.gone.units.length + s.sync.gone.decks.length);
  const labels = useLegacyLabels();
  // Local test data (dev only): the pile of this browser stays off the account
  const linked = backendConfigured && !!uid && owner === uid && !isSandbox();

  useEffect(() => {
    if (!linked || !uid) return;
    // Push what is pending, pull, and remember the account's fingerprint after it
    const full = () => exchange(async () => {
      await pushPile(uid, labels);
      await pullPile(uid);
      stamp = await remoteStamp().catch(() => stamp);
    });
    let stamp = '';
    void full();
    // While the app is on screen: a light check every 20 s, a full pull only when another device saved
    const check = async () => {
      if (document.visibilityState !== 'visible' || useStatus.getState().busy) return;
      const h = useHobby.getState().sync;
      if (h.dirty.length + h.gone.armies.length + h.gone.units.length + h.gone.decks.length) return;
      const now = await remoteStamp().catch(() => stamp);
      if (now !== stamp) await full();
    };
    const timer = setInterval(() => void check(), 20000);
    const back = () => void (document.visibilityState === 'visible' && check());
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    window.addEventListener('online', back);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
      window.removeEventListener('online', back);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked, uid]);

  useEffect(() => {
    if (!linked || !uid || !dirty) return;
    const timer = setTimeout(() => void exchange(() => pushPile(uid, labels)), 2000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked, uid, dirty]);
}

/**
 * Save bar on My pile, the lists and Play › My miniatures: sign in, or the Save button with what the
 * last exchange did (saved at hh:mm on every device, changes waiting, error).
 */
export function PileSyncBanner() {
  const t = useT();
  const uid = useSession((s) => s.session?.user.id ?? null);
  const owner = useHobby((s) => s.sync.owner);
  const hasPile = useHobby((s) => s.armies.length + s.decks.length > 0);
  const pending = useHobby((s) => s.sync.dirty.length + s.sync.gone.armies.length + s.sync.gone.units.length + s.sync.gone.decks.length > 0);
  const { busy, at, error, detail } = useStatus();
  const labels = useLegacyLabels();

  // Nothing on this device yet: simply follow the account
  useEffect(() => {
    if (backendConfigured && uid && owner !== uid && !hasPile && !isSandbox()) void exchange(() => pullPile(uid));
  }, [uid, owner, hasPile]);

  if (!backendConfigured || isSandbox()) return null;
  if (!uid) return <p className="hint pile-sync">{t('cards.sync.signin')} <a href="/signin">{t('auth.signin.cta')}</a></p>;
  const linked = owner === uid;
  if (!linked && !hasPile) return null;
  const state = error ? t('cards.sync.error')
    : busy ? t('cards.sync.pending')
    : !linked ? t('cards.sync.offer')
    : pending ? t('cards.sync.unsaved')
    : at ? t('cards.sync.savedAt', { time: new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })
    : t('cards.sync.saved');
  return (
    <div className={`pile-sync save-bar ${linked ? '' : 'card accent'}`} aria-live="polite">
      <button className={`btn ${linked && !pending ? '' : 'primary'}`} disabled={busy} onClick={() => void saveNow(uid, labels)}>
        {busy ? <span className="spinner small" /> : <Icon name={linked && !pending && !error ? 'check' : 'upload'} size={16} />} {t(linked ? 'cards.sync.save' : 'cards.sync.import')}
      </button>
      <span className={error ? 'error' : 'hint'} role={error ? 'alert' : undefined}>{state}{error && detail && <small className="sync-detail"> ({detail})</small>}</span>
    </div>
  );
}
