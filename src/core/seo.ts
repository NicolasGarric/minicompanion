import { useEffect } from 'react';
import { APP_NAME, APP_STAGE } from './brand';
import { HREFLANG, LANGS, localizedPath, splitLangPath, translate, useLang, type MessageKey } from './i18n';
import { parsePath, PUBLIC_ROUTES, type Route, type RouteName } from './router';

/**
 * Page metadata for search engines and link previews: title, description, canonical URL, robots.
 * Static HTML with the same tags is also generated at build time (scripts/build-seo.mjs) for crawlers
 * that do not run JavaScript; this keeps them right while people navigate inside the app.
 */
const PAGES: Partial<Record<RouteName, [MessageKey, MessageKey]>> = {
  home: ['platform.title', 'platform.lead'],
  paint: ['home.title', 'home.lead'],
  'paint.beginner': ['beginner.title', 'home.beginnerText'],
  play: ['play.title', 'play.lead'],
  'play.quick': ['quick.title', 'quick.lead'],
  'play.leagues': ['league.title', 'league.lead'],
  dice: ['dice.title', 'dice.lead'],
  'paint.challenges': ['challenge.pageTitle', 'challenge.pageLead'],
  'play.tablegen': ['table.title', 'table.lead'],
  'play.campaigns': ['nc.title', 'nc.lead'],
  'play.mentors': ['mentor.title', 'mentor.lead'],
  'play.swap': ['swap.title', 'swap.lead'],
  'play.companies': ['co.title', 'co.lead'],
  stores: ['stores.title', 'stores.lead'],
  legal: ['legal.title', 'legal.about'],
  cookies: ['cookie.pageTitle', 'cookie.pageLead'],
  terms: ['terms.title', 'terms.lead'],
  support: ['support.button', 'support.lead'],
};

/** Personal or tool pages: useful to people, not to search results. */
const PRIVATE: RouteName[] = [
  'paint.editor', 'paint.shared', 'play.game', 'play.campaign', 'play.company', 'play.companyJoin', 'play.mine', 'play.new', 'play.tournament.new', 'play.tournament.tables', 'play.table',
  'messages', 'messages.thread', 'notifications', 'account', 'password', 'signin', 'signout', 'stats', 'admin.bugs', 'admin.suggestions', 'admin', 'notFound',
  'paint.deck', 'paint.pile', 'paint.army', 'paint.decks', 'paint.deckPage', 'deck.online', 'paint.sessions', 'paint.shelf', 'me.level', 'me.card', 'me.year', 'play.rules', 'play.miniatures', 'play.lists', 'play.list',
];

function setMeta(attr: 'name' | 'property', key: string, value: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.append(el);
  }
  el.content = value;
}

export function setPageMeta({ title, description, noindex = false }: { title: string; description?: string; noindex?: boolean }) {
  const name = `${APP_NAME} ${APP_STAGE}`;
  const full = title === APP_NAME ? name : `${title} · ${name}`;
  document.title = full;
  setMeta('property', 'og:title', full);
  if (description) {
    const d = description.length > 160 ? `${description.slice(0, 157)}…` : description;
    setMeta('name', 'description', d);
    setMeta('property', 'og:description', d);
  }
  setMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');
  const url = `${location.origin}${location.pathname}`;
  setMeta('property', 'og:url', url);
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.append(link);
  }
  link.href = url;
  setAlternates(noindex);
}

/** `<link rel="alternate" hreflang>` for each language of a public page (x-default = English). */
function setAlternates(noindex: boolean) {
  document.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((l) => l.remove());
  const { rest } = splitLangPath(location.pathname);
  if (noindex || !PUBLIC_ROUTES.has(parsePath(rest).name)) return;
  const add = (hreflang: string, path: string) => {
    const l = document.createElement('link');
    l.rel = 'alternate';
    l.hreflang = hreflang;
    l.href = `${location.origin}${path}`;
    document.head.append(l);
  };
  for (const { code } of LANGS) add(HREFLANG[code], localizedPath(rest, code));
  add('x-default', rest);
}

/** Route-level metadata; pages about one thing (tournament, player…) refine it themselves. */
export function useRouteMeta(route: Route) {
  const lang = useLang((s) => s.lang);
  useEffect(() => {
    const keys = PAGES[route.name];
    if (keys) setPageMeta({ title: route.name === 'home' ? APP_NAME : translate(keys[0], undefined, lang), description: translate(keys[1], undefined, lang) });
    else setPageMeta({ title: APP_NAME, noindex: PRIVATE.includes(route.name) });
  }, [route, lang]);
}

/** Structured data (schema.org JSON-LD) for the current page; removed when the page goes away. */
export function useJsonLd(id: string, data: object | null) {
  const json = data ? JSON.stringify(data) : null;
  useEffect(() => {
    if (!json) return;
    const el = document.createElement('script');
    el.type = 'application/ld+json';
    el.id = `ld-${id}`;
    el.textContent = json;
    document.getElementById(el.id)?.remove();
    document.head.append(el);
    return () => el.remove();
  }, [id, json]);
}
