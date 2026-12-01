import { useEffect, useMemo, useState } from 'react';
import { useT } from '../../core/i18n';
import { useSession } from '../../core/auth/session';
import { backendConfigured } from '../../core/auth/supabase';
import { Icon } from '../../core/ui/ui';
import { useInfoOf } from '../../paint/components/UnitCard';
import { useCostLabels } from '../../paint/components/AddUnitForm';
import { buildSnapshot, snapshotTotal } from '../../paint/hobby/listSnapshot';
import type { Army, LocalDeck } from '../../paint/hobby/store';
import { listGames, listTags, mySharedListOf, parseTags, publishList } from '../lib/communityLists';
import { fmtDay } from '../pages/CommunityLists';

/**
 * Share a list with the community (owner request 2026-12-01): title, game, tags, description, rules
 * included or not, public / private, rights confirmation. Publishing again updates the same page
 * (votes and comments kept, update date shown). The list must be saved on the account first.
 */
export function PublishList({ deck, armies }: { deck: LocalDeck; armies: Army[] }) {
  const t = useT();
  const uid = useSession((s) => s.session?.user.id ?? null);
  const infoOf = useInfoOf();
  const costLabelsOf = useCostLabels();
  const [mine, setMine] = useState<Awaited<ReturnType<typeof mySharedListOf>> | null | undefined>(undefined);
  const [title, setTitle] = useState(deck.name);
  const [game, setGame] = useState('');
  const [tags, setTags] = useState('');
  const [description, setDescription] = useState('');
  const [withRules, setWithRules] = useState(true);
  const [isPublic, setIsPublic] = useState(true);
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle');
  const [games, setGames] = useState<string[]>([]);
  const [popular, setPopular] = useState<string[]>([]);

  useEffect(() => {
    if (!backendConfigured || !uid || !deck.remoteId) return;
    mySharedListOf(deck.remoteId).then((m) => {
      setMine(m);
      if (m) {
        setTitle(m.title);
        setGame(m.game);
        setTags(m.tags.join(', '));
        setDescription(m.description);
        setIsPublic(m.is_public);
      }
    }, () => setMine(null));
    listGames().then((g) => setGames(g.map((x) => x.game)), () => undefined);
  }, [uid, deck.remoteId]);
  useEffect(() => {
    if (backendConfigured && game.trim()) listTags(game).then((x) => setPopular(x.map((p) => p.tag)), () => undefined);
  }, [game]);
  const listId = useMemo(() => `games-${deck.id}`, [deck.id]);

  if (!backendConfigured) return null;
  if (!uid) return <p className="hint">{t('clist.publishSignin')} <a href="/signin">{t('auth.signin.cta')}</a></p>;
  if (!deck.remoteId) return <p className="hint">{t('clist.saveFirst')}</p>;
  if (mine === undefined) return <span className="spinner small" />;

  const chosen = parseTags(tags);
  const publish = async () => {
    const data = buildSnapshot(deck, armies, infoOf, withRules);
    const labels = [...new Set(armies.flatMap((a) => costLabelsOf(a)))];
    const army = armies.find((a) => data.armies[0]?.k === a.id);
    setBusy(true);
    try {
      const id = await publishList({
        id: mine?.id, title: title.trim(), game: game.trim(), tags: chosen, description: description.trim(),
        total: snapshotTotal(data, labels), limit: deck.limit ?? null, costLabel: army?.costLabel ?? null,
        data, isPublic, rights, sourceDeck: deck.remoteId,
      });
      setMine({ id, is_public: isPublic, updated_at: new Date().toISOString(), title, game, tags: chosen, description });
      setState('done');
      setRights(false);
    } catch {
      setState('error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="publish-list">
      {mine && (
        <p className="notice">
          {t(mine.is_public ? 'clist.isPublished' : 'clist.isPrivate', { date: fmtDay(mine.updated_at) })} <a href={`/play/list/${mine.id}`}>{t('clist.open')}</a>
        </p>
      )}
      <datalist id={listId}>{games.map((g) => <option key={g} value={g} />)}</datalist>
      <div className="field-grid">
        <label className="field"><span>{t('clist.listTitle')}</span>
          <input className="text-input" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field"><span>{t('clist.game')}</span>
          <input className="text-input" list={listId} value={game} maxLength={40} placeholder={t('clist.gamePlaceholder')} onChange={(e) => setGame(e.target.value)} /></label>
      </div>
      <label className="field"><span>{t('clist.tags')}</span>
        <input className="text-input" value={tags} placeholder={t('clist.tagsPlaceholder')} onChange={(e) => setTags(e.target.value)} /></label>
      {popular.length > 0 && (
        <div className="clist-tags">
          {popular.filter((p) => !chosen.includes(p)).slice(0, 12).map((p) => (
            <button key={p} type="button" className="chip small" onClick={() => setTags([...chosen, p].join(', '))}>+ #{p}</button>
          ))}
        </div>
      )}
      <label className="field"><span>{t('clist.description')}</span>
        <textarea className="text-input" rows={3} maxLength={2000} value={description} placeholder={t('clist.descriptionPlaceholder')} onChange={(e) => setDescription(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={withRules} onChange={(e) => setWithRules(e.target.checked)} /> {t('clist.withRules')}</label>
      <label className="check"><input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} /> {t('clist.public')}</label>
      <label className="check rights"><input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} /> {t('clist.rights')}</label>
      <p className="hint small">{t('clist.rightsHint')} <a href="/terms">{t('terms.title')}</a></p>
      <button className="btn primary" disabled={busy || !rights || !title.trim() || !game.trim() || !deck.groups.length} onClick={() => void publish()}>
        {busy ? <span className="spinner small" /> : <Icon name="share" size={16} />} {t(mine ? 'clist.update' : 'clist.publish')}
      </button>
      {state === 'done' && <p className="notice" role="status"><Icon name="check" size={14} /> {t('clist.publishedOk')}</p>}
      {state === 'error' && <p className="error" role="alert">{t('clist.error')}</p>}
    </div>
  );
}
