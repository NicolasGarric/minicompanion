import { useEffect } from 'react';
import { useT, type MessageKey } from '../../core/i18n';
import { setPageMeta } from '../../core/seo';
import { Icon } from '../../core/ui/ui';

/**
 * One "Game" with a mode (owner decision 2026-12-03): the page every "new game" leads to. Each mode
 * opens the tool that serves it; they all end up in My games.
 */
const MODES: { href: string; icon: string; title: MessageKey; text: MessageKey }[] = [
  { href: '/play/live', icon: 'target', title: 'start.live', text: 'start.liveText' },
  { href: '/play/new', icon: 'calendar', title: 'start.meetup', text: 'start.meetupText' },
  { href: '/play/score', icon: 'chart', title: 'start.series', text: 'start.seriesText' },
  { href: '/play/colosseum', icon: 'trophy', title: 'start.colosseum', text: 'start.colosseumText' },
];

export function GameStart() {
  const t = useT();
  useEffect(() => setPageMeta({ title: t('start.title'), description: t('start.lead') }), [t]);
  return (
    <div className="narrow score-page">
      <div className="page-head">
        <div>
          <h1>{t('start.title')}</h1>
          <p className="lead">{t('start.lead')}</p>
        </div>
      </div>
      <ul className="start-modes">
        {MODES.map((m) => (
          <li key={m.href}>
            <a className="card start-mode" href={m.href}>
              <Icon name={m.icon} size={26} />
              <strong>{t(m.title)}</strong>
              <span>{t(m.text)}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="hint small">{t('start.all')} <a href="/play/mine">{t('nav.play.mine')}</a></p>
    </div>
  );
}
