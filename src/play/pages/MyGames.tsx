import { useEffect, useState } from 'react';
import { k, useT } from '../../core/i18n';
import { backendConfigured } from '../../core/auth/supabase';
import { BackendNotice } from '../../core/auth/BackendNotice';
import { requireSignIn, useSession } from '../../core/auth/session';
import { GameCard } from '../components/GameCard';
import { myGames, playError, type Game, type JoinStatus } from '../lib/games';
import { closePost, listPosts, type LfgPost } from '../lib/social';
import { myLiveGames, type LiveGame } from '../lib/missionsApi';
import { listSheets, type StoredSheet } from '../lib/scoreSheetsApi';
import { seriesState } from '../lib/scoreSheet';

/** The games I host and the ones I asked to join, upcoming first, then past ones. */
export function MyGames() {
  const t = useT();
  const { ready, session } = useSession();
  const [data, setData] = useState<{ hosted: Game[]; joined: (Game & { my_status: JoinStatus })[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [posts, setPosts] = useState<LfgPost[]>([]);

  useEffect(() => {
    if (ready && !session) requireSignIn();
    if (session && backendConfigured) {
      myGames(session.user.id).then(setData, (e) => setError(playError(e) ?? 'generic'));
      listPosts({ author: session.user.id }).then((p) => setPosts(p.filter((x) => x.is_open)), () => undefined);
    }
  }, [ready, session]);

  if (!backendConfigured) return <BackendNotice />;
  const now = Date.now();
  const split = <T extends Game>(list: T[]) => ({
    upcoming: list.filter((g) => new Date(g.starts_at).getTime() >= now).reverse(),
    past: list.filter((g) => new Date(g.starts_at).getTime() < now),
  });

  return (
    <div className="narrow">
      <div className="page-head">
        <h1>{t('mine.title')}</h1>
        <a className="btn primary" href="/play/start">{t('start.cta')}</a>
      </div>
      <OtherGames />
      {error && <p className="error" role="alert">{t(k(`games.error.${error}`))}</p>}
      {!data && !error && <span className="spinner" />}
      {data && (
        <>
          <h2>{t('mine.upcoming')}</h2>
          {(() => {
            const items = [
              ...split(data.hosted).upcoming.map((g) => ({ g, s: undefined })),
              ...split(data.joined).upcoming.map((g) => ({ g, s: g.my_status })),
            ].sort((a, b) => a.g.starts_at.localeCompare(b.g.starts_at));
            return items.length ? (
              <ul className="game-list">{items.map(({ g, s }) => <GameCard key={g.id} game={g} myStatus={s} />)}</ul>
            ) : (
              <p className="hint">{t('mine.none')} <a href="/play/quick">{t('nav.play.quick')}</a></p>
            );
          })()}
          {posts.length > 0 && (
            <>
              <h2>{t('mine.posts')}</h2>
              <ul className="notif-list">
                {posts.map((p) => (
                  <li key={p.id}>
                    <span>{p.game_system} · {p.city ?? p.country} · {p.from_date} → {p.to_date}</span>
                    <button className="btn small ghost" onClick={() => closePost(p.id).then(() => setPosts((l) => l.filter((x) => x.id !== p.id)))}>{t('lfg.close')}</button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <h2>{t('mine.past')}</h2>
          {(() => {
            const items = [
              ...split(data.hosted).past.map((g) => ({ g, s: undefined })),
              ...split(data.joined).past.filter((g) => g.my_status === 'accepted').map((g) => ({ g, s: g.my_status })),
            ].sort((a, b) => b.g.starts_at.localeCompare(a.g.starts_at));
            return items.length ? (
              <ul className="game-list">{items.map(({ g, s }) => <GameCard key={g.id} game={g} myStatus={s} />)}</ul>
            ) : (
              <p className="hint">{t('mine.nonePast')}</p>
            );
          })()}
        </>
      )}
    </div>
  );
}

/** Every kind of game in one place (2026-12-03): live 40k games and score sheets, above the meet-ups. */
function OtherGames() {
  const t = useT();
  const signedIn = useSession((x) => !!x.session);
  const [live, setLive] = useState<LiveGame[]>([]);
  const [sheets, setSheets] = useState<StoredSheet[]>([]);
  useEffect(() => {
    if (signedIn) myLiveGames().then(setLive, () => setLive([]));
    listSheets(signedIn).then(setSheets, () => setSheets([]));
  }, [signedIn]);
  if (!live.length && !sheets.length) return null;
  return (
    <section className="mine-other">
      {live.length > 0 && (
        <>
          <h2>{t('nav.play.live')}</h2>
          <ul className="score-list">
            {live.slice(0, 6).map((g) => (
              <li key={g.id}>
                <a className="card score-item" href={`/play/live/${g.id}`}>
                  <strong>{g.title}</strong>
                  <small className="muted">{t(k(`live.mode.${g.shared.mode}`))} · {g.shared.done ? t('live.over') : g.shared.started ? t('live.roundN', { n: g.shared.round }) : t('live.setup')}</small>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {sheets.length > 0 && (
        <>
          <h2>{t('nav.play.score')}</h2>
          <ul className="score-list">
            {sheets.slice(0, 6).map((x) => {
              const st = seriesState(x.sheet);
              return (
                <li key={x.id}>
                  <a className="card score-item" href={`/play/score/${x.id}`}>
                    <strong>{x.sheet.title}</strong>
                    <span>{x.sheet.players[0]} <b>{st.wins[0]} – {st.wins[1]}</b> {x.sheet.players[1]}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
