import { useEffect, useState } from 'react';
import { k, useT } from '../../core/i18n';
import { seriesState } from '../lib/scoreSheet';
import { sheetsOfGame, type StoredSheet } from '../lib/scoreSheetsApi';
import { NewSheetForm } from '../pages/ScoreSheets';

/** Score sheets of a quick game (host and accepted players see them all). */
export function GameSheets({ gameId, players, format }: { gameId: string; players: [string, string]; format: string }) {
  const t = useT();
  const [list, setList] = useState<StoredSheet[] | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    sheetsOfGame(gameId).then(setList, () => setList([]));
  }, [gameId]);
  const colosseum = /colos/i.test(format);
  return (
    <section className="card game-sheets">
      <h2>{t('score.forGame')}</h2>
      <p className="hint small">{t('score.forGameHint')}</p>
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
      {adding ? (
        <NewSheetForm gameId={gameId} players={players} preset={colosseum ? 'colosseum' : 'standard'} />
      ) : (
        <button type="button" className="btn small" onClick={() => setAdding(true)}>{t('score.new')}</button>
      )}
    </section>
  );
}
