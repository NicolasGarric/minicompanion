import { useEffect, useState } from 'react';
import { useT } from '../../core/i18n';
import { useSession } from '../../core/auth/session';
import { backendConfigured } from '../../core/auth/supabase';
import { Icon } from '../../core/ui/ui';
import { listGames, listTags, searchLists, voteList, type ListRow } from '../lib/communityLists';

export const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Published / updated dates, always shown (rules versions change). */
export function ListDates({ created, updated }: { created: string; updated: string }) {
  const t = useT();
  const changed = new Date(updated).getTime() - new Date(created).getTime() > 60000;
  return (
    <span className="clist-dates">
      <Icon name="calendar" size={13} /> {t('clist.published', { date: fmtDay(created) })}
      {changed && <> · {t('clist.updated', { date: fmtDay(updated) })}</>}
    </span>
  );
}

/** Up / down votes with the score between them (Reddit-like). Not on my own list. */
export function VoteBox({ row, onScore }: { row: Pick<ListRow, 'id' | 'score' | 'my_vote' | 'owner_id'>; onScore: (score: number, vote: number | null) => void }) {
  const t = useT();
  const uid = useSession((s) => s.session?.user.id ?? null);
  const [busy, setBusy] = useState(false);
  const mine = row.owner_id === uid;
  const vote = async (v: 1 | -1) => {
    if (!uid || mine || busy) return;
    const next = row.my_vote === v ? 0 : v;
    setBusy(true);
    try {
      onScore(await voteList(row.id, next), next || null);
    } finally {
      setBusy(false);
    }
  };
  const title = !uid ? t('clist.voteSignin') : mine ? t('clist.voteOwn') : undefined;
  return (
    <div className="clist-vote" title={title}>
      <button type="button" className={row.my_vote === 1 ? 'on' : ''} aria-pressed={row.my_vote === 1} aria-label={t('clist.up')} disabled={!uid || mine || busy} onClick={() => vote(1)}>
        <Icon name="up" size={18} />
      </button>
      <b aria-label={t('clist.score')}>{row.score}</b>
      <button type="button" className={row.my_vote === -1 ? 'on down' : ''} aria-pressed={row.my_vote === -1} aria-label={t('clist.down')} disabled={!uid || mine || busy} onClick={() => vote(-1)}>
        <Icon name="down" size={18} />
      </button>
    </div>
  );
}

/** One list on the board or on a profile. */
export function ListCard({ row, onTag, onScore }: { row: ListRow; onTag?: (tag: string) => void; onScore: (score: number, vote: number | null) => void }) {
  const t = useT();
  return (
    <li className="card clist-row">
      <VoteBox row={row} onScore={onScore} />
      <div className="clist-main">
        <a className="clist-title" href={`/play/list/${row.id}`}>{row.title}</a>
        <div className="clist-meta">
          <span className="chip small on">{row.game}</span>
          {row.total != null && <span><b>{row.total}</b>{row.point_limit ? ` / ${row.point_limit}` : ''} {row.cost_label ?? ''}</span>}
          {!row.is_public && <span className="chip small">{t('clist.private')}</span>}
        </div>
        {row.tags.length > 0 && (
          <div className="clist-tags">
            {row.tags.map((tag) => (onTag
              ? <button key={tag} type="button" className="chip small" onClick={() => onTag(tag)}>#{tag}</button>
              : <span key={tag} className="chip small">#{tag}</span>))}
          </div>
        )}
        {row.description && <p className="clist-desc">{row.description}</p>}
        <div className="clist-foot hint small">
          {row.owner_handle ? <a href={`/u/${row.owner_handle}`}>{row.owner_name ?? row.owner_handle}</a> : <span>{row.owner_name}</span>}
          <ListDates created={row.created_at} updated={row.updated_at} />
          <span><Icon name="chat" size={13} /> {row.comments}</span>
          <span><Icon name="copy" size={13} /> {row.copies}</span>
        </div>
      </div>
    </li>
  );
}

/**
 * Community lists board (/play/lists): game, tags (all must match), words, sort by score or date.
 * Anyone can browse; voting, commenting and copying need an account.
 */
export function CommunityLists() {
  const t = useT();
  const [game, setGame] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'top' | 'new'>('top');
  const [rows, setRows] = useState<ListRow[] | null>(null);
  const [more, setMore] = useState(false);
  const [games, setGames] = useState<{ game: string; n: number }[]>([]);
  const [popular, setPopular] = useState<{ tag: string; n: number }[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (backendConfigured) listGames().then(setGames, () => undefined);
  }, []);
  useEffect(() => {
    if (backendConfigured) listTags(game).then(setPopular, () => undefined);
  }, [game]);
  useEffect(() => {
    if (!backendConfigured) return;
    setRows(null);
    const timer = setTimeout(() => {
      searchLists({ game, tags, q, sort }).then((r) => { setRows(r); setMore(r.length === 30); setError(false); }, () => setError(true));
    }, 250);
    return () => clearTimeout(timer);
  }, [game, tags, q, sort]);

  const toggleTag = (tag: string) => setTags(tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag].slice(0, 8));
  const setScore = (id: string) => (score: number, vote: number | null) => setRows((r) => r?.map((x) => (x.id === id ? { ...x, score, my_vote: vote } : x)) ?? r);

  return (
    <div className="narrow clists">
      <div className="page-head">
        <div>
          <h1>{t('clist.title')}</h1>
          <p className="lead">{t('clist.lead')}</p>
        </div>
      </div>
      <p className="hint small">{t('clist.howTo')} <a href="/play/miniatures">{t('nav.play.miniatures')}</a></p>
      {!backendConfigured ? <p className="hint">{t('clist.offline')}</p> : (
        <>
          <div className="clist-filters">
            <label className="field"><span>{t('clist.game')}</span>
              <select className="select" value={game} onChange={(e) => { setGame(e.target.value); setTags([]); }}>
                <option value="">{t('clist.allGames')}</option>
                {games.map((g) => <option key={g.game} value={g.game}>{g.game} ({g.n})</option>)}
              </select></label>
            <label className="swipe-search">
              <span aria-hidden>⌕</span>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('clist.search')} aria-label={t('clist.search')} />
            </label>
            <div className="segmented view-switch" role="tablist" aria-label={t('clist.sort')}>
              <button role="tab" aria-selected={sort === 'top'} className={sort === 'top' ? 'on' : ''} onClick={() => setSort('top')}>{t('clist.top')}</button>
              <button role="tab" aria-selected={sort === 'new'} className={sort === 'new' ? 'on' : ''} onClick={() => setSort('new')}>{t('clist.new')}</button>
            </div>
          </div>
          {(popular.length > 0 || tags.length > 0) && (
            <div className="clist-tags" role="group" aria-label={t('clist.tags')}>
              {[...new Set([...tags, ...popular.map((p) => p.tag)])].map((tag) => (
                <button key={tag} type="button" className={`chip small ${tags.includes(tag) ? 'on' : ''}`} aria-pressed={tags.includes(tag)} onClick={() => toggleTag(tag)}>
                  #{tag}{popular.find((p) => p.tag === tag) ? <small> {popular.find((p) => p.tag === tag)!.n}</small> : null}
                </button>
              ))}
            </div>
          )}
          {error && <p className="error" role="alert">{t('clist.error')}</p>}
          {!rows ? <span className="spinner" /> : rows.length === 0 ? <p className="hint">{t('clist.none')}</p> : (
            <ul className="clist-list">
              {rows.map((r) => <ListCard key={r.id} row={r} onTag={(tag) => !tags.includes(tag) && toggleTag(tag)} onScore={setScore(r.id)} />)}
            </ul>
          )}
          {rows && more && (
            <button className="btn" onClick={() => searchLists({ game, tags, q, sort, offset: rows.length }).then((r) => { setRows([...rows, ...r]); setMore(r.length === 30); })}>
              {t('clist.more')}
            </button>
          )}
        </>
      )}
    </div>
  );
}
