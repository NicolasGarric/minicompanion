import { useEffect, useState } from 'react';
import { useT } from '../../core/i18n';
import { useSession } from '../../core/auth/session';
import { navigate } from '../../core/router';
import { Icon } from '../../core/ui/ui';
import { ShareButton } from '../../core/ui/ShareButton';
import { SwipeDeck, type CardView } from '../../paint/components/UnitCard';
import { listRules } from '../../paint/hobby/rules';
import { snapCard, type ListSnapshot } from '../../paint/hobby/listSnapshot';
import { RulesBook, ruleRefsOf } from '../components/RulesPanel';
import { CopyListDialog } from '../components/CopyList';
import { addListComment, deleteList, deleteListComment, listPage, reportListContent, setListPublic, type ListPage } from '../lib/communityLists';
import { ListDates, VoteBox, fmtDay } from './CommunityLists';

/** Cards of a snapshot, in the list order, with the names of linked cards. */
function snapshotCards(s: ListSnapshot): CardView[] {
  const byKey = new Map(s.units.map((u) => [u.k, u]));
  return s.groups.flat().filter((k) => byKey.has(k)).map((k) => {
    const u = byKey.get(k)!;
    const grp = s.groups.find((g) => g.includes(k)) ?? [];
    return {
      id: k, name: u.name, role: u.role, colour: s.armies.find((a) => a.k === u.army)?.colour ?? '#1d2a5b', rows: snapCard(u),
      links: grp.filter((x) => x !== k && byKey.has(x)).map((x) => [x, byKey.get(x)!.name] as [string, string]),
    };
  });
}

/** A community list: cards (swipe), rules, comments; vote, copy into my pile, report; owner tools. */
export function CommunityList({ id }: { id: string }) {
  const t = useT();
  const uid = useSession((s) => s.session?.user.id ?? null);
  const [page, setPage] = useState<ListPage | null | undefined>(undefined);
  const [tab, setTab] = useState<'cards' | 'rules'>('cards');
  const [q, setQ] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copying, setCopying] = useState(false);
  const load = () => listPage(id).then(setPage, () => setPage(null));
  useEffect(() => {
    void load();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (page === undefined) return <div className="narrow"><span className="spinner" /></div>;
  if (!page) return <div className="narrow"><p className="hint">{t('clist.notFound')}</p><a href="/play/lists">← {t('clist.title')}</a></div>;
  const mine = page.owner_id === uid;
  const cards = snapshotCards(page.data);
  const blocks = page.data.armies.flatMap((a) => listRules(a.rules, page.data.detachments).map((b) => ({ ...b, title: b.title || a.name })));
  const run = async (job: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await job();
      if (done) setNote(done);
      await load();
    } catch {
      setNote(t('clist.error'));
    } finally {
      setBusy(false);
    }
  };
  const report = (type: 'shared_list' | 'list_comment', target: string) => {
    const reason = window.prompt(t('clist.reportWhy'));
    if (reason != null) void run(() => reportListContent(type, target, reason), t('clist.reported'));
  };

  return (
    <div className="narrow clist-page">
      <a href="/play/lists" className="small">← {t('clist.title')}</a>
      {page.is_hidden && <p className="notice">{t('clist.hiddenNote')}</p>}
      <div className="clist-pagehead">
        <VoteBox row={page} onScore={(score, my_vote) => setPage({ ...page, score, my_vote })} />
        <div className="clist-main">
          <h1>{page.title}</h1>
          <div className="clist-meta">
            <span className="chip small on">{page.game}</span>
            {page.total != null && <span><b>{page.total}</b>{page.point_limit ? ` / ${page.point_limit}` : ''} {page.cost_label ?? ''}</span>}
            {!page.is_public && <span className="chip small">{t('clist.private')}</span>}
          </div>
          {page.tags.length > 0 && <div className="clist-tags">{page.tags.map((tag) => <span key={tag} className="chip small">#{tag}</span>)}</div>}
          <div className="clist-foot hint small">
            {page.owner_handle ? <a href={`/u/${page.owner_handle}`}>{page.owner_name ?? page.owner_handle}</a> : <span>{page.owner_name}</span>}
            <ListDates created={page.created_at} updated={page.updated_at} />
            <span><Icon name="copy" size={13} /> {page.copies}</span>
          </div>
        </div>
      </div>
      {page.description && <p className="clist-desc full">{page.description}</p>}
      <p className="hint small">{t('clist.versionNote')}</p>

      <div className="field-row wrap">
        {uid ? (
          <button className="btn primary" disabled={busy} onClick={() => setCopying(true)}><Icon name="copy" size={16} /> {t('clist.copy')}</button>
        ) : <p className="hint">{t('clist.copySignin')} <a href="/signin">{t('auth.signin.cta')}</a></p>}
        <ShareButton title={page.title} text={`${page.game} · ${page.title}`} url={`${location.origin}/play/list/${page.id}`} />
        {uid && !mine && <button className="btn small ghost" disabled={busy} onClick={() => report('shared_list', page.id)}>{t('clist.report')}</button>}
      </div>
      {mine && (
        <div className="card clist-owner">
          <strong>{t('clist.ownerTools')}</strong>
          <label className="check">
            <input type="checkbox" checked={page.is_public} disabled={busy} onChange={(e) => void run(() => setListPublic(page.id, e.target.checked))} />
            {t('clist.public')}
          </label>
          <p className="hint small">{t('clist.updateHint')}</p>
          {confirmDelete ? (
            <span className="field-row wrap">
              <button className="btn small danger-ghost" disabled={busy} onClick={() => void run(async () => { await deleteList(page.id); navigate('/play/lists'); })}>{t('clist.deleteConfirm')}</button>
              <button className="btn small ghost" onClick={() => setConfirmDelete(false)}>{t('common.cancel')}</button>
            </span>
          ) : <button className="btn small danger-ghost" onClick={() => setConfirmDelete(true)}><Icon name="trash" size={14} /> {t('clist.delete')}</button>}
        </div>
      )}
      {note && <p className="notice" role="status">{note}</p>}
      {copying && (
        <CopyListDialog data={page.data} title={page.title} limit={page.point_limit} listId={page.id} onClose={() => setCopying(false)}
          onDone={(deck) => navigate(`/paint/decks/${deck}?tab=build`)} />
      )}

      <div className="segmented view-switch" role="tablist">
        <button role="tab" aria-selected={tab === 'cards'} className={tab === 'cards' ? 'on' : ''} onClick={() => setTab('cards')}>{t('clist.cards', { n: cards.length })}</button>
        <button role="tab" aria-selected={tab === 'rules'} className={tab === 'rules' ? 'on' : ''} onClick={() => setTab('rules')}>{t('rules.tab')}</button>
      </div>
      {tab === 'cards' ? <SwipeDeck cards={cards} groups={page.data.groups} title={page.title} total={page.total != null ? `${page.total} ${page.cost_label ?? ''}` : undefined}
        costLabels={page.cost_label ? [page.cost_label] : []} ruleRefs={ruleRefsOf(blocks)} rulesTab={blocks.length ? (q) => <RulesBook blocks={blocks} q={q} scope={`c:${page.id}`} /> : undefined} /> : (
        <>
          <label className="swipe-search">
            <span aria-hidden>⌕</span>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('rules.search')} aria-label={t('rules.search')} />
          </label>
          <RulesBook blocks={blocks} q={q} scope={`c:${page.id}`} />
        </>
      )}

      <section className="clist-comments">
        <h2>{t('clist.comments', { n: page.comments.length })}</h2>
        {page.comments.length === 0 && <p className="hint">{t('clist.noComments')}</p>}
        <ul>
          {page.comments.map((c) => (
            <li key={c.id} className={c.hidden ? 'hidden' : ''}>
              <div className="hint small">
                {c.author_handle ? <a href={`/u/${c.author_handle}`}>{c.author_name ?? c.author_handle}</a> : c.author_name} · {fmtDay(c.created_at)}
                {c.hidden && <> · {t('clist.commentHidden')}</>}
              </div>
              <p>{c.body}</p>
              <span className="field-row">
                {(c.author_id === uid || mine) && <button className="link small" disabled={busy} onClick={() => void run(() => deleteListComment(c.id))}>{t('common.delete')}</button>}
                {uid && c.author_id !== uid && <button className="link small" disabled={busy} onClick={() => report('list_comment', c.id)}>{t('clist.report')}</button>}
              </span>
            </li>
          ))}
        </ul>
        {uid ? (
          <form className="clist-comment-form" onSubmit={(e) => {
            e.preventDefault();
            if (comment.trim()) void run(async () => { await addListComment(page.id, comment); setComment(''); });
          }}>
            <textarea className="text-input" rows={3} maxLength={1000} value={comment} placeholder={t('clist.commentPlaceholder')} aria-label={t('clist.commentPlaceholder')} onChange={(e) => setComment(e.target.value)} />
            <button className="btn" disabled={busy || !comment.trim()}>{t('clist.send')}</button>
          </form>
        ) : <p className="hint">{t('clist.commentSignin')} <a href="/signin">{t('auth.signin.cta')}</a></p>}
      </section>
    </div>
  );
}
