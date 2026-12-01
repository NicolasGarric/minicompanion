import { useEffect } from 'react';
import { create } from 'zustand';
import { useT } from '../../core/i18n';
import { useSession } from '../../core/auth/session';
import { backendConfigured } from '../../core/auth/supabase';
import { Icon } from '../../core/ui/ui';
import { useHobby } from '../hobby/store';
import { importPile, pullPile, pushPile } from '../hobby/sync';

/** Labels of the rows made from older units (points, stars, note), in the player's language. */
export function useLegacyLabels() {
  const t = useT();
  return { points: t('cards.row.points'), stars: t('cards.row.stars'), note: t('cards.row.note') };
}
type Labels = ReturnType<typeof useLegacyLabels>;

/** What the last exchange with the account did, shared by the automatic sync and the Save buttons. */
interface SyncStatus { busy: boolean; at: number | null; error: boolean }
const useStatus = create<SyncStatus>(() => ({ busy: false, at: null, error: false }));

/** Runs one exchange at a time; returns false when another one is running. */
async function exchange(job: () => Promise<void>): Promise<boolean> {
  if (useStatus.getState().busy) return false;
  useStatus.setState({ busy: true });
  try {
    await job();
    useStatus.setState({ busy: false, at: Date.now(), error: false });
  } catch {
    useStatus.setState({ busy: false, error: true });
  }
  return true;
}

/**
 * Save now (owner request 2026-12-01: "when a list is finished, save it and find it on every device"):
 * the first time it puts the whole pile on the account, then it sends what changed and brings back
 * what other devices saved.
 */
export function saveNow(uid: string, labels: Labels) {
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
  const linked = backendConfigured && !!uid && owner === uid;

  useEffect(() => {
    if (!linked || !uid) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void exchange(async () => {
        await pushPile(uid, labels);
        await pullPile(uid);
      });
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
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
  const { busy, at, error } = useStatus();
  const labels = useLegacyLabels();

  // Nothing on this device yet: simply follow the account
  useEffect(() => {
    if (backendConfigured && uid && owner !== uid && !hasPile) void exchange(() => pullPile(uid));
  }, [uid, owner, hasPile]);

  if (!backendConfigured) return null;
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
      <span className={error ? 'error' : 'hint'} role={error ? 'alert' : undefined}>{state}</span>
    </div>
  );
}
