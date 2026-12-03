import { useEffect, useState } from 'react';
import { k, useT } from '../../core/i18n';
import { navigate } from '../../core/router';
import { useSession } from '../../core/auth/session';
import { Icon } from '../../core/ui/ui';
import { newSheet, seriesState } from '../lib/scoreSheet';
import { createSheet, sheetsOfGame, type StoredSheet } from '../lib/scoreSheetsApi';
import { useSheetNames } from '../pages/ScoreSheets';
import { cleanMatch, setGameLive, type Game } from '../lib/games';
import { createLiveGame, joinLiveGame } from '../lib/missionsApi';
import { newShared } from '../lib/liveGame';

/** What the match is played as (mode, best of, scoring), shown on the game and its card. */
export function MatchSummary({ game }: { game: Pick<Game, 'match'> }) {
  const t = useT();
  const m = cleanMatch(game.match);
  return (
    <span className="match-summary">
      <span className="tag">{m.mode === 'custom' && m.custom ? m.custom : t(k(`match.mode.${m.mode}`))}</span>
      <span className="tag">{t(k(`score.bo${m.bestOf}`))}</span>
      <span className="tag">{t(k(`score.preset.${m.preset}`))}</span>
    </span>
  );
}

/**
 * The match of a quick or competitive game (owner decision 2026-12-03): its score sheet is made from
 * the settings chosen at creation (no separate tool), and the game can be followed live on both phones.
 */
export function GameSheets({ game, players, isHost, live, onChanged }: {
  game: Game; players: [string, string]; isHost: boolean; live: { session: string | null; code: string | null }; onChanged: () => void;
}) {
  const t = useT();
  const names = useSheetNames();
  const signedIn = useSession((s) => !!s.session);
  const m = cleanMatch(game.match);
  const [list, setList] = useState<StoredSheet[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    sheetsOfGame(game.id).then(setList, () => setList([]));
  }, [game.id]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as { message?: string }).message ?? 'error');
      setBusy(false);
    }
  };
  const openSheet = () => run(async () => {
    const sheet = newSheet({ title: [game.game_system, game.format].filter(Boolean).join(' · ') || t('score.defaultTitle'), players: [players[0] || t('score.playerA'), players[1] || t('score.playerB')], bestOf: m.bestOf, preset: m.preset, names });
    navigate(`play/score/${await createSheet(sheet, { signedIn, gameId: game.id })}`);
  });
  const startLive = () => run(async () => {
    const mode = m.mode === 'colosseum' ? 'colosseum' : (game.points ?? 2000) <= 1000 ? 'incursion' : 'strike';
    const id = await createLiveGame([game.game_system, game.format].filter(Boolean).join(' · ').slice(0, 80) || t(k(`live.mode.${mode}`)), newShared(mode));
    await setGameLive(game.id, id);
    onChanged();
    navigate(`play/live/${id}`);
  });
  const joinLive = () => run(async () => navigate(`play/live/${await joinLiveGame(live.code!)}`));

  return (
    <section className="card game-sheets">
      <h2>{t('match.title')}</h2>
      <MatchSummary game={game} />
      <div className="field-row wrap">
        {live.session && isHost ? (
          <a className="btn primary small" href={`/play/live/${live.session}`}><Icon name="target" size={14} /> {t('match.liveOpen')}</a>
        ) : isHost ? (
          <button type="button" className="btn primary small" disabled={busy} onClick={startLive}><Icon name="target" size={14} /> {t('match.liveStart')}</button>
        ) : live.code ? (
          <button type="button" className="btn primary small" disabled={busy} onClick={joinLive}><Icon name="target" size={14} /> {t('match.liveJoin')}</button>
        ) : (
          <span className="hint small">{t('match.liveWait')}</span>
        )}
        {list && !list.length && (
          <button type="button" className="btn small" disabled={busy} onClick={openSheet}><Icon name="chart" size={14} /> {t('match.sheetOpen')}</button>
        )}
      </div>
      <p className="hint small">{t('match.hint')}</p>
      {list?.length ? (
        <ul className="score-list">
          {list.map((x) => {
            const st = seriesState(x.sheet);
            return (
              <li key={x.id}>
                <a className="score-item" href={`/play/score/${x.id}`}>
                  <strong>{x.sheet.title}</strong>
                  <span>{x.sheet.players[0]} <b>{st.wins[0]} – {st.wins[1]}</b> {x.sheet.players[1]}</span>
                  <small className="muted">{t(k(`score.bo${x.sheet.bestOf}`))}</small>
                </a>
              </li>
            );
          })}
        </ul>
      ) : null}
      {error && <p className="error small" role="alert">{error}</p>}
    </section>
  );
}
