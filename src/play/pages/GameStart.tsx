import { useEffect } from 'react';
import { useT, type MessageKey } from '../../core/i18n';
import { setPageMeta } from '../../core/seo';
import { Icon } from '../../core/ui/ui';

/**
 * One "Game" with a mode (owner decisions 2026-12-03): every game is created with the same form (match
 * settings, public or private) and goes to Quick play, or to Competitive; King of the Colosseum is a
 * mode of that form, not a section. Leagues and campaigns have their own pages.
 */
const MODES: { href: string; icon: string; title: MessageKey; text: MessageKey }[] = [
  { href: '/play/new', icon: 'target', title: 'start.quick', text: 'start.quickText' },
  { href: '/play/new?competitive=1', icon: 'trophy', title: 'start.comp', text: 'start.compText' },
  { href: '/play/new?mode=colosseum', icon: 'star', title: 'start.colosseum', text: 'start.colosseumText' },
  { href: '/play/leagues', icon: 'map', title: 'start.league', text: 'start.leagueText' },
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
