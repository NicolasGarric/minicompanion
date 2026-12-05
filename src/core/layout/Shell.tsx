import { CookieLink } from '../privacy/CookieBanner';
import { ShareSite } from '../ui/ShareSite';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LANGS, useLang, useT, type Lang, type MessageKey } from '../i18n';
import type { Route } from '../router';
import { APP_NAME } from '../brand';
import { BugReportButton } from '../feedback/BugReport';
import { SuggestButton } from '../feedback/Suggest';
import { SupportLink } from '../support/Support';
import { TranslationSuggestButton } from '../feedback/TranslationSuggest';
import { useSession } from '../auth/session';
import { backendConfigured } from '../auth/supabase';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/ui';
import { useUnread } from '../social/unread';
import { onInsert } from '../../play/lib/social';

export function Logo() {
  const t = useT();
  return (
    <span className="logo">
      {/* Original mark, not derived from any brand */}
      <svg width="26" height="26" viewBox="0 0 64 64" aria-hidden>
        <defs>
          <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e3b04b" />
            <stop offset="1" stopColor="#9a2b2b" />
          </linearGradient>
        </defs>
        <path d="M32 6l22 11v17c0 13-10 21-22 24C20 55 10 47 10 34V17z" fill="url(#lg)" />
        <circle cx="32" cy="30" r="8" fill="#14161c" />
      </svg>
      <span>{APP_NAME}</span>
      <b className="beta-badge">{t('beta.badge')}</b>
    </span>
  );
}

export function LangSwitch() {
  const { lang, setLang } = useLang();
  const t = useT();
  const signedIn = useSession((s) => !!s.profile);
  // Each language in its own name; the first visit follows the browser language.
  const choose = (next: Lang) => {
    void setLang(next);
    // Signed in: the profile remembers it too, so other devices open in the same language.
    if (signedIn) void useSession.getState().updateProfile({ preferred_lang: next });
  };
  return (
    <select className="lang-select" value={lang} onChange={(e) => choose(e.target.value as Lang)} aria-label={t('nav.language')}>
      {LANGS.map((l) => (
        <option key={l.code} value={l.code} lang={l.code}>{l.name}</option>
      ))}
    </select>
  );
}

export function AccountButton() {
  const t = useT();
  const { session, profile } = useSession();
  if (!backendConfigured) return null;
  const unread = useUnread((s) => s.notifications);
  useEffect(() => {
    if (!session) return;
    const refresh = () => useUnread.getState().refresh();
    refresh();
    const off = onInsert('notifications', `user_id=eq.${session.user.id}`, refresh);
    const id = setInterval(refresh, 120000);
    window.addEventListener('focus', refresh);
    return () => {
      off();
      clearInterval(id);
      window.removeEventListener('focus', refresh);
    };
  }, [session]);
  if (!session) return <a className="btn small" href="/signin">{t('auth.signin.cta')}</a>;
  return (
    <>
      <a className="header-icon" href="/messages" aria-label={t('msg.title')} title={t('msg.title')}>
        <Icon name="chat" size={20} />
      </a>
      <a className="header-icon" href="/notifications" aria-label={t('notif.title')} title={t('notif.title')}>
        <Icon name="bell" size={20} />
        {unread > 0 && <span className="badge-count">{unread > 9 ? '9+' : unread}</span>}
      </a>
      <AccountMenu name={profile?.display_name ?? session.user.email ?? '?'} handle={profile?.handle} />
    </>
  );
}

/** The account menu (2026-12-03): account, public profile, level, player card, year, stats, sign out. */
function AccountMenu({ name, handle }: { name: string; handle?: string | null }) {
  const t = useT();
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  const year = new Date().getFullYear();
  const items: { href: string; label: string }[] = [
    { href: '/account', label: t('nav.account') },
    ...(handle ? [{ href: `/u/${handle}`, label: t('nav.myProfile') }] : []),
    { href: '/me/level', label: t('level.title') },
    { href: '/me/card', label: t('card.title') },
    { href: '/me/year', label: t('year.title', { year }) },
    { href: '/stats', label: t('stats.title') },
  ];
  return (
    <details className="account-menu" ref={ref}>
      <summary className="account-btn" aria-label={t('nav.account')}><Avatar name={name} size={30} /></summary>
      <div className="create-pop" role="menu">
        <strong className="account-name">{name}</strong>
        {items.map((x) => <a key={x.href} role="menuitem" href={x.href} onClick={() => ref.current && (ref.current.open = false)}>{x.label}</a>)}
        <a role="menuitem" href="/signout" className="danger-link"><Icon name="logout" size={16} /> {t('auth.signout')}</a>
      </div>
    </details>
  );
}

/** Short disclaimer, shown on every page. */
export function Footer({ compact }: { compact?: boolean }) {
  const t = useT();
  return (
    <footer className={`site-footer ${compact ? 'compact' : ''}`}>
      <p>
        {t('legal.short')} <a href="/legal">{t('nav.legal')}</a> · <a href="/terms">{t('nav.terms')}</a>
      </p>
      <p className="footer-user-content">{t('legal.userContentShort')}</p>
      <p className="footer-actions">
        <ShareSite />
        <SupportLink />
        <SuggestButton />
        <BugReportButton />
        <TranslationSuggestButton />
        <CookieLink />
      </p>
    </footer>
  );
}

interface NavItem {
  href: string;
  key: MessageKey;
  active: (r: Route) => boolean;
}
interface NavGroup { key: MessageKey; items: NavItem[] }
interface NavArea { id: 'army' | 'paint' | 'play' | 'community'; key: MessageKey; href: string; groups: NavGroup[] }

const is = (...names: string[]) => (r: Route) => names.includes(r.name);

/**
 * Site navigation by objects (owner decisions 2026-12-03): My army · Paint · Play · Community, each with
 * its pages (Play in three groups: games, events, tools), a "Create" menu, and a ☰ menu on phones.
 * Areas own pages by route name, whatever the URL prefix, so old addresses keep working.
 */
const AREAS: NavArea[] = [
  {
    // My minies (owner decisions 2026-12-03): lists, the inventory of the miniatures, card templates
    id: 'army', key: 'nav.minis', href: '/paint/decks',
    groups: [{
      key: 'nav.minis',
      items: [
        { href: '/paint/decks', key: 'nav.play.myLists', active: is('paint.decks', 'paint.deckPage', 'deck.online', 'paint.deck') },
        { href: '/play/miniatures', key: 'nav.play.miniatures', active: is('play.miniatures', 'paint.army') },
        { href: '/play/templates', key: 'nav.minis.templates', active: is('play.templates', 'play.cardsLab') },
      ],
    }],
  },
  {
    // Paint: the pile of shame, the to do list (with the colour schemes), the gallery
    id: 'paint', key: 'nav.paint', href: '/paint/pile',
    groups: [{
      key: 'nav.paint',
      items: [
        { href: '/paint/pile', key: 'nav.paint.pileOfShame', active: is('paint.pile') },
        { href: '/paint', key: 'nav.paint.todo', active: is('paint') },
        { href: '/paint/sandbox', key: 'nav.paint.sandbox', active: is('paint.sandbox', 'paint.editor') },
        { href: '/paint/gallery', key: 'nav.paint.gallery', active: is('paint.gallery') },
        { href: '/paint/sessions', key: 'nav.paint.sessions', active: is('paint.sessions') },
        { href: '/paint/shelf', key: 'nav.paint.shelf', active: is('paint.shelf') },
        { href: '/paint/challenges', key: 'nav.paint.challenges', active: is('paint.challenges') },
        { href: '/paint/beginner', key: 'nav.beginner', active: is('paint.beginner') },
      ],
    }],
  },
  {
    id: 'play', key: 'nav.play', href: '/play/quick',
    groups: [
      {
        key: 'nav.group.games',
        items: [
          { href: '/play/quick', key: 'nav.play.quick', active: is('play.quick', 'play.game', 'play.new', 'play.start', 'play.live', 'play.liveGame', 'play.liveJoin', 'play.colosseum') },
          { href: '/play/competitive', key: 'nav.play.competitive', active: (r) => r.name === 'play' || r.name === 'play.competitive' || r.name.startsWith('play.tournament') || r.name === 'play.table' },
          { href: '/play/leagues', key: 'nav.play.leagues', active: is('play.leagues', 'play.league', 'play.leagueJoin') },
          { href: '/play/campaigns', key: 'nav.play.campaigns', active: is('play.campaigns', 'play.campaign') },
          { href: '/play/mine', key: 'nav.play.mine', active: is('play.mine', 'play.score', 'play.scoreSheet') },
        ],
      },
      {
        key: 'nav.group.tools',
        items: [
          { href: '/play/rules', key: 'nav.play.rules', active: is('play.rules') },
          { href: '/play/missions', key: 'nav.play.missions', active: is('play.missions', 'play.missionDeck') },
          { href: '/play/table-generator', key: 'nav.play.tablegen', active: is('play.tablegen') },
          { href: '/dice', key: 'nav.tools.dice', active: is('dice') },
        ],
      },
    ],
  },
  {
    // Community: companies first, then the lists; the swap board is put aside for now
    id: 'community', key: 'home.spot.community', href: '/play/companies',
    groups: [{
      key: 'home.spot.community',
      items: [
        { href: '/play/companies', key: 'nav.play.companies', active: is('play.companies', 'play.company', 'play.companyJoin') },
        { href: '/play/lists', key: 'nav.play.lists', active: is('play.lists', 'play.list') },
        { href: '/stores', key: 'nav.stores', active: is('stores', 'play.store') },
        { href: '/play/mentors', key: 'nav.play.mentors', active: is('play.mentors', 'play.swap') },
      ],
    }],
  },
];

const areaOf = (r: Route) => AREAS.find((a) => a.groups.some((g) => g.items.some((n) => n.active(r))));
const groupOf = (a: NavArea, r: Route) => a.groups.find((g) => g.items.some((n) => n.active(r))) ?? a.groups[0];

/** The "Create" menu: one place to start anything. */
const CREATE: { href: string; key: MessageKey; icon: string }[] = [
  { href: '/play/new', key: 'create.game', icon: 'plus' },
  { href: '/play/new?competitive=1', key: 'create.competitive', icon: 'trophy' },
  { href: '/paint/decks', key: 'create.list', icon: 'grid' },
  { href: '/paint', key: 'create.todo', icon: 'calendar' },
  { href: '/play/templates', key: 'create.template', icon: 'layers' },
  { href: '/play/missions', key: 'create.missions', icon: 'layers' },
  { href: '/play/t-new', key: 'create.tournament', icon: 'trophy' },
]

function CreateMenu() {
  const t = useT();
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  return (
    <details className="create-menu" ref={ref}>
      <summary className="btn primary small"><Icon name="plus" size={15} /> <span>{t('nav.create')}</span></summary>
      <div className="create-pop" role="menu">
        {CREATE.map((c) => (
          <a key={c.href + c.key} role="menuitem" href={c.href} onClick={() => ref.current && (ref.current.open = false)}>
            <Icon name={c.icon} size={16} /> {t(c.key)}
          </a>
        ))}
      </div>
    </details>
  );
}

/** Phones: every area and its pages in a panel opened by ☰. */
function MobileMenu({ route }: { route: Route }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const current = areaOf(route)?.id ?? null;
  const [unfolded, setUnfolded] = useState<string | null>(current);
  useEffect(() => setOpen(false), [route.name, route.params.id]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [open]);
  return (
    <>
      <button type="button" className="burger" aria-label={t('nav.menu')} aria-expanded={open} onClick={() => { setUnfolded(current); setOpen(true); }}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg>
      </button>
      {open && (
        <div className="drawer-shade" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <nav className="drawer" aria-label={t('nav.main')}>
            <div className="drawer-head">
              <a href="/" onClick={() => setOpen(false)}><Logo /></a>
              <button type="button" className="icon-btn" aria-label={t('nav.close')} onClick={() => setOpen(false)}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            {AREAS.map((a) => (
              <div key={a.id} className={`drawer-area ${current === a.id ? 'on' : ''}`}>
                <button type="button" className="drawer-title" aria-expanded={unfolded === a.id} onClick={() => setUnfolded(unfolded === a.id ? null : a.id)}>
                  {t(a.key)}
                </button>
                {unfolded === a.id && a.groups.map((g) => (
                  <div key={g.key} className="drawer-group">
                    {a.groups.length > 1 && <span className="drawer-group-title">{t(g.key)}</span>}
                    {g.items.map((n) => (
                      <a key={n.href + n.key} href={n.href} className={n.active(route) ? 'on' : ''} aria-current={n.active(route) ? 'page' : undefined}>{t(n.key)}</a>
                    ))}
                  </div>
                ))}
              </div>
            ))}
            <div className="drawer-foot"><LangSwitch /></div>
          </nav>
        </div>
      )}
    </>
  );
}

export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const t = useT();
  const area = areaOf(route);
  const group = area ? groupOf(area, route) : null;
  return (
    <div className="shell">
      <header className="site-header">
        <MobileMenu route={route} />
        <a href="/" className="home-link" aria-label={t('nav.home')}>
          <Logo />
        </a>
        <nav className="site-nav" aria-label={t('nav.main')}>
          {AREAS.map((a) => (
            <a key={a.id} href={a.href} className={area?.id === a.id ? 'on' : ''} aria-current={area?.id === a.id ? 'true' : undefined}>
              {t(a.key)}
            </a>
          ))}
        </nav>
        <div className="header-tools">
          <CreateMenu />
          <span className="desktop-only"><LangSwitch /></span>
          <AccountButton />
        </div>
      </header>
      {area && area.groups.length > 1 && (
        <nav className={`sub-nav sub-nav-${area.id} nav-groups`} aria-label={t(area.key)}>
          {area.groups.map((g) => (
            <a key={g.key} href={g.items[0].href} className={g === group ? 'on' : ''} aria-current={g === group ? 'true' : undefined}>{t(g.key)}</a>
          ))}
        </nav>
      )}
      {area && group && (
        <nav className={`sub-nav sub-nav-${area.id} nav-group-items`} aria-label={t(group.key)}>
          {group.items.map((n) => (
            <a key={n.href + n.key} href={n.href} className={n.active(route) ? 'on' : ''} aria-current={n.active(route) ? 'page' : undefined}>{t(n.key)}</a>
          ))}
        </nav>
      )}
      <main className="page">{children}</main>
      <Footer />
    </div>
  );
}
