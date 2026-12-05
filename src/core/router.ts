import { useEffect, useState } from 'react';
import { localizedPath, splitLangPath, useLang } from './i18n';

/**
 * Path router (History API): every page has a real URL that search engines can index.
 * Routes are declared as patterns; `:name` captures one segment, `*name` the rest.
 * Old `#/…` links (printed QR codes, bookmarks) are redirected on load; shared schemes stay in the
 * hash (`/#/s/…`) on purpose, so their data is never sent to the server.
 */
export type RouteName =
  | 'home'
  | 'paint'
  | 'paint.editor'
  | 'paint.beginner'
  | 'paint.shared'
  | 'paint.deck'
  | 'paint.pile'
  | 'paint.army'
  | 'paint.decks'
  | 'paint.deckPage'
  | 'deck.online'
  | 'paint.sessions'
  | 'paint.shelf'
  | 'paint.challenges'
  | 'paint.gallery'
  | 'paint.sandbox'
  | 'play'
  | 'play.quick'
  | 'play.mine'
  | 'play.miniatures'
  | 'play.cardsLab'
  | 'play.templates'
  | 'play.competitive'
  | 'play.leagueJoin'
  | 'play.lists'
  | 'play.list'
  | 'play.new'
  | 'play.game'
  | 'play.tournament'
  | 'play.leagues'
  | 'play.tablegen'
  | 'play.rules'
  | 'play.colosseum'
  | 'play.missions'
  | 'play.missionDeck'
  | 'play.live'
  | 'play.liveGame'
  | 'play.liveJoin'
  | 'play.start'
  | 'play.score'
  | 'play.scoreSheet'
  | 'play.campaigns'
  | 'play.campaign'
  | 'play.mentors'
  | 'play.swap'
  | 'play.companies'
  | 'play.company'
  | 'play.companyJoin'
  | 'play.tournament.new'
  | 'play.tournament.tables'
  | 'play.table'
  | 'play.league'
  | 'play.store'
  | 'player'
  | 'messages'
  | 'messages.thread'
  | 'notifications'
  | 'stores'
  | 'dice'
  | 'account'
  | 'password'
  | 'signin'
  | 'signout'
  | 'legal'
  | 'cookies'
  | 'terms'
  | 'support'
  | 'stats'
  | 'me.level'
  | 'me.card'
  | 'me.year'
  | 'admin.bugs'
  | 'admin.suggestions'
  | 'admin'
  | 'notFound';

export type Section = 'paint' | 'play' | 'none';

export interface Route {
  name: RouteName;
  params: Record<string, string>;
  section: Section;
}

const ROUTES: { pattern: string; name: RouteName; section: Section }[] = [
  { pattern: '', name: 'home', section: 'none' },
  { pattern: 'paint', name: 'paint', section: 'paint' },
  { pattern: 'paint/editor', name: 'paint.editor', section: 'paint' },
  { pattern: 'paint/beginner', name: 'paint.beginner', section: 'paint' },
  // Public scheme links are already shared in the wild: this path must never change.
  { pattern: 's/*data', name: 'paint.shared', section: 'paint' },
  // Shared army decks: the data stays in the hash, like scheme links
  { pattern: 'd/*data', name: 'paint.deck', section: 'paint' },
  { pattern: 'paint/pile', name: 'paint.pile', section: 'paint' },
  { pattern: 'paint/pile/:id', name: 'paint.army', section: 'paint' },
  { pattern: 'paint/decks', name: 'paint.decks', section: 'paint' },
  { pattern: 'paint/decks/:id', name: 'paint.deckPage', section: 'paint' },
  { pattern: 'deck/:id', name: 'deck.online', section: 'paint' },
  { pattern: 'paint/sessions', name: 'paint.sessions', section: 'paint' },
  { pattern: 'paint/shelf', name: 'paint.shelf', section: 'paint' },
  { pattern: 'paint/challenges', name: 'paint.challenges', section: 'paint' },
  { pattern: 'paint/gallery', name: 'paint.gallery', section: 'paint' },
  { pattern: 'paint/sandbox', name: 'paint.sandbox', section: 'paint' },
  { pattern: 'play', name: 'play', section: 'play' },
  { pattern: 'play/quick', name: 'play.quick', section: 'play' },
  { pattern: 'play/mine', name: 'play.mine', section: 'play' },
  { pattern: 'play/miniatures', name: 'play.miniatures', section: 'play' },
  { pattern: 'play/cards-lab', name: 'play.cardsLab', section: 'play' },
  { pattern: 'play/templates', name: 'play.templates', section: 'play' },
  { pattern: 'play/competitive', name: 'play.competitive', section: 'play' },
  { pattern: 'play/lists', name: 'play.lists', section: 'play' },
  { pattern: 'play/list/:id', name: 'play.list', section: 'play' },
  { pattern: 'play/new', name: 'play.new', section: 'play' },
  { pattern: 'play/game/:id', name: 'play.game', section: 'play' },
  { pattern: 'play/t-new', name: 'play.tournament.new', section: 'play' },
  { pattern: 'play/t/:slug', name: 'play.tournament', section: 'play' },
  { pattern: 'play/t/:slug/tables', name: 'play.tournament.tables', section: 'play' },
  { pattern: 'play/table/:token', name: 'play.table', section: 'play' },
  { pattern: 'play/leagues', name: 'play.leagues', section: 'play' },
  { pattern: 'play/leagues/join/:code', name: 'play.leagueJoin', section: 'play' },
  { pattern: 'play/table-generator', name: 'play.tablegen', section: 'play' },
  { pattern: 'play/rules', name: 'play.rules', section: 'play' },
  { pattern: 'play/colosseum', name: 'play.colosseum', section: 'play' },
  { pattern: 'play/missions', name: 'play.missions', section: 'play' },
  { pattern: 'play/missions/:id', name: 'play.missionDeck', section: 'play' },
  { pattern: 'play/start', name: 'play.start', section: 'play' },
  { pattern: 'play/live', name: 'play.live', section: 'play' },
  { pattern: 'play/live/join/:code', name: 'play.liveJoin', section: 'play' },
  { pattern: 'play/live/:id', name: 'play.liveGame', section: 'play' },
  { pattern: 'play/score', name: 'play.score', section: 'play' },
  { pattern: 'play/score/:id', name: 'play.scoreSheet', section: 'play' },
  { pattern: 'play/campaigns', name: 'play.campaigns', section: 'play' },
  { pattern: 'play/campaign/:id', name: 'play.campaign', section: 'play' },
  { pattern: 'play/mentors', name: 'play.mentors', section: 'play' },
  { pattern: 'play/swap', name: 'play.swap', section: 'play' },
  { pattern: 'play/companies', name: 'play.companies', section: 'play' },
  { pattern: 'play/c/:slug', name: 'play.company', section: 'play' },
  { pattern: 'play/join/:token', name: 'play.companyJoin', section: 'play' },
  { pattern: 'play/league/:id', name: 'play.league', section: 'play' },
  { pattern: 'play/store/:id', name: 'play.store', section: 'play' },
  { pattern: 'u/:handle', name: 'player', section: 'play' },
  { pattern: 'messages', name: 'messages', section: 'none' },
  { pattern: 'messages/:id', name: 'messages.thread', section: 'none' },
  { pattern: 'notifications', name: 'notifications', section: 'none' },
  { pattern: 'stores', name: 'stores', section: 'none' },
  { pattern: 'dice', name: 'dice', section: 'none' },
  { pattern: 'account', name: 'account', section: 'none' },
  { pattern: 'password', name: 'password', section: 'none' },
  { pattern: 'signin', name: 'signin', section: 'none' },
  { pattern: 'signout', name: 'signout', section: 'none' },
  { pattern: 'legal', name: 'legal', section: 'none' },
  { pattern: 'cookies', name: 'cookies', section: 'none' },
  { pattern: 'terms', name: 'terms', section: 'none' },
  { pattern: 'support', name: 'support', section: 'none' },
  { pattern: 'stats', name: 'stats', section: 'none' },
  { pattern: 'me/level', name: 'me.level', section: 'none' },
  { pattern: 'me/card', name: 'me.card', section: 'none' },
  { pattern: 'me/year', name: 'me.year', section: 'none' },
  { pattern: 'admin/bugs', name: 'admin.bugs', section: 'none' },
  { pattern: 'admin/suggestions', name: 'admin.suggestions', section: 'none' },
  { pattern: 'admin', name: 'admin', section: 'none' },
];

/** Paths used before the Paint / Play split. */
const LEGACY: Record<string, string> = {
  editor: 'paint/editor',
  beginner: 'paint/beginner',
};

function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean);
  const s = path.split('/').filter(Boolean);
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith('*')) {
      params[p[i].slice(1)] = s.slice(i).join('/');
      return params;
    }
    if (s[i] === undefined) return null;
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(s[i]);
    else if (p[i] !== s[i]) return null;
  }
  return p.length === s.length ? params : null;
}

export function parsePath(pathname: string): Route {
  const path = splitLangPath(pathname).rest.replace(/^\/+/, '').replace(/\/+$/, '');
  for (const r of ROUTES) {
    const params = match(r.pattern, path);
    if (params) return { name: r.name, params, section: r.section };
  }
  return { name: 'notFound', params: {}, section: 'none' };
}

/** Current route: the shared-scheme hash wins (its data must stay out of the path). */
function current(): Route {
  if (location.hash.startsWith('#/s/') || location.hash.startsWith('#/d/')) return parsePath(location.hash.slice(1).split('?')[0]);
  return parsePath(location.pathname);
}

/** Pages that exist in every language under a prefix ("/fr/play"): the indexable ones. */
export const PUBLIC_ROUTES: ReadonlySet<RouteName> = new Set<RouteName>([
  'home', 'paint', 'paint.beginner', 'paint.challenges', 'play', 'play.quick', 'play.leagues', 'play.tablegen', 'play.campaigns', 'play.mentors',
  'play.swap', 'play.companies', 'play.tournament', 'dice', 'stores', 'legal', 'cookies', 'terms', 'support',
]);

/**
 * Keeps the address in the current language: a language prefix in the URL (a link from a search
 * result) switches the app to it; otherwise public pages get the prefix of the current language
 * and other pages lose it. Only `replaceState`: no new history entry.
 */
function syncLangPath(fromUrl: boolean) {
  const { lang: urlLang, rest } = splitLangPath(location.pathname);
  const lang = useLang.getState().lang;
  if (fromUrl && urlLang && urlLang !== lang) {
    void useLang.getState().setLang(urlLang);
    return;
  }
  const want = PUBLIC_ROUTES.has(parsePath(rest).name) ? localizedPath(rest, lang) : rest;
  if (want !== location.pathname) history.replaceState(null, '', `${want}${location.search}${location.hash}`);
}

/** Path of the current page without the leading slash, query included (to come back after sign-in). */
export const currentPath = () => `${location.pathname.replace(/^\//, '')}${location.search}`;

const CHANGE = 'routechange';

export function navigate(path: string, opts: { replace?: boolean } = {}) {
  const target = `/${path.replace(/^[#/]+/, '')}`;
  if (`${location.pathname}${location.search}` === target && !location.hash) return;
  history[opts.replace ? 'replaceState' : 'pushState'](null, '', target);
  window.dispatchEvent(new Event(CHANGE));
}

/** Old hash URLs (`/#/play/t/x`) and legacy paths become clean paths, without a reload. */
function upgradeUrl() {
  const hash = location.hash;
  if (hash.startsWith('#/') && !hash.startsWith('#/s/') && !hash.startsWith('#/d/')) {
    history.replaceState(null, '', `/${hash.slice(2)}`);
  }
  const legacy = LEGACY[location.pathname.replace(/^\//, '')];
  if (legacy) history.replaceState(null, '', `/${legacy}`);
}

/** Same-origin link clicks stay in the app (no reload); new tabs, downloads and modifiers behave normally. */
function onClick(e: MouseEvent) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element | null)?.closest?.('a');
  if (!a || a.target || a.hasAttribute('download')) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || /^\/(assets|data|demo)\//.test(url.pathname)) return;
  if (url.hash.startsWith('#/s/') || url.hash.startsWith('#/d/')) return;
  if (url.pathname === location.pathname && url.search === location.search && url.hash) return; // in-page anchor
  e.preventDefault();
  navigate(`${url.pathname}${url.search}`);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => (upgradeUrl(), syncLangPath(true), current()));
  useEffect(() => {
    const on = () => {
      upgradeUrl();
      syncLangPath(true);
      setRoute(current());
      window.scrollTo(0, 0);
    };
    // Picking a language rewrites the address of a public page (and its canonical / hreflang tags).
    const offLang = useLang.subscribe((s, prev) => {
      if (s.lang === prev.lang) return;
      syncLangPath(false);
      setRoute(current());
    });
    window.addEventListener(CHANGE, on);
    window.addEventListener('popstate', on);
    window.addEventListener('hashchange', on);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener(CHANGE, on);
      window.removeEventListener('popstate', on);
      window.removeEventListener('hashchange', on);
      document.removeEventListener('click', onClick);
      offLang();
    };
  }, []);
  return route;
}
