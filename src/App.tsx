import { Analytics } from '@vercel/analytics/react';
import { useConsent } from './core/consent';
import { CookieBanner } from './core/privacy/CookieBanner';
import { usePileSync } from './paint/components/PileSync';
import { markActiveDay, trackPageView } from './core/admin/admin';
import { useLang } from './core/i18n';
import { lazy, Suspense, useEffect, type ComponentType } from 'react';
import { useRouteMeta } from './core/seo';
import { useStore } from './paint/store';
import { navigate, useRoute, type Route } from './core/router';
import { useSession } from './core/auth/session';
import { Shell } from './core/layout/Shell';

/** Local test data button, dev server only (not in the production build) */
const DevSeed = import.meta.env.DEV ? lazy(() => import('./dev/DevSeed').then((m) => ({ default: m.DevSeed }))) : null;
import { Home } from './core/pages/Home';
import { NotFound } from './core/pages/NotFound';

/**
 * Pages are loaded when first opened (2026-12-03: the app was one 1.8 MB file): each page module
 * becomes its own chunk; the shell, the home page and the 404 stay in the main one.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function page<K extends string>(load: () => Promise<Record<K, ComponentType<any>>>, name: K) {
  return lazy(() => load().then((m) => ({ default: m[name] })));
}
const CookiesPage = page(() => import('./core/privacy/CookiesPage'), 'CookiesPage');
const Terms = page(() => import('./core/pages/Terms'), 'Terms');
const BugReportsAdmin = page(() => import('./core/feedback/BugReportsAdmin'), 'BugReportsAdmin');
const SuggestionsAdmin = page(() => import('./core/feedback/SuggestionsAdmin'), 'SuggestionsAdmin');
const DeckPage = page(() => import('./paint/pages/Decks'), 'DeckPage');
const Decks = page(() => import('./paint/pages/Decks'), 'Decks');
const OnlineDeckPage = page(() => import('./paint/pages/Decks'), 'OnlineDeckPage');
const AdminDashboard = page(() => import('./core/admin/AdminDashboard'), 'AdminDashboard');
const Legal = page(() => import('./core/pages/Legal'), 'Legal');
const SupportPage = page(() => import('./core/support/Support'), 'SupportPage');
const Stats = page(() => import('./core/pages/Stats'), 'Stats');
const Stores = page(() => import('./core/stores/StoresPage'), 'Stores');
const SignInPage = page(() => import('./core/auth/SignInPage'), 'SignInPage');
const AccountPage = page(() => import('./core/auth/AccountPage'), 'AccountPage');
const PasswordPage = page(() => import('./core/auth/PasswordPage'), 'PasswordPage');
const Todo = page(() => import('./paint/pages/Todo'), 'Todo');
const Gallery = page(() => import('./paint/pages/Gallery'), 'Gallery');
const Sandbox = page(() => import('./paint/pages/Sandbox'), 'Sandbox');
const Editor = page(() => import('./paint/pages/Editor'), 'Editor');
const Beginner = page(() => import('./paint/pages/Beginner'), 'Beginner');
const SharedScheme = page(() => import('./paint/pages/SharedScheme'), 'SharedScheme');
const DiceStats = page(() => import('./play/pages/DiceStats'), 'DiceStats');
const ArmyPage = page(() => import('./paint/pages/Pile'), 'ArmyPage');
const Pile = page(() => import('./paint/pages/Pile'), 'Pile');
const Sessions = page(() => import('./paint/pages/Sessions'), 'Sessions');
const Shelf = page(() => import('./paint/pages/Shelf'), 'Shelf');
const Challenges = page(() => import('./paint/pages/Challenges'), 'Challenges');
const SharedDeck = page(() => import('./paint/components/DeckCards'), 'SharedDeck');
const TableGen = page(() => import('./play/pages/TableGen'), 'TableGen');
const RulesLinks = page(() => import('./play/pages/RulesLinks'), 'RulesLinks');
const GameStart = page(() => import('./play/pages/GameStart'), 'GameStart');
const ColosseumPage = page(() => import('./play/pages/Colosseum'), 'ColosseumPage');
const MissionDeckPage = page(() => import('./play/pages/MissionDecks'), 'MissionDeckPage');
const MissionDecks = page(() => import('./play/pages/MissionDecks'), 'MissionDecks');
const LiveGameJoin = page(() => import('./play/pages/LiveGames'), 'LiveGameJoin');
const LiveGamePage = page(() => import('./play/pages/LiveGames'), 'LiveGamePage');
const LiveGames = page(() => import('./play/pages/LiveGames'), 'LiveGames');
const ScoreSheetPage = page(() => import('./play/pages/ScoreSheets'), 'ScoreSheetPage');
const ScoreSheets = page(() => import('./play/pages/ScoreSheets'), 'ScoreSheets');
const MyMiniatures = page(() => import('./play/pages/MyMiniatures'), 'MyMiniatures');
const TemplateBuilder = page(() => import('./play/pages/TemplateBuilder'), 'TemplateBuilder');
const SignOutPage = page(() => import('./core/auth/SignOutPage'), 'SignOutPage');
const CommunityLists = page(() => import('./play/pages/CommunityLists'), 'CommunityLists');
const CommunityList = page(() => import('./play/pages/CommunityList'), 'CommunityList');
const Campaigns = page(() => import('./play/pages/Campaigns'), 'Campaigns');
const CampaignPage = page(() => import('./play/pages/CampaignPage'), 'CampaignPage');
const Mentors = page(() => import('./play/pages/Mentors'), 'Mentors');
const Swap = page(() => import('./play/pages/Swap'), 'Swap');
const Companies = page(() => import('./play/pages/Companies'), 'Companies');
const CompanyJoin = page(() => import('./play/pages/Companies'), 'CompanyJoin');
const CompanyPage = page(() => import('./play/pages/CompanyPage'), 'CompanyPage');
const LevelPage = page(() => import('./me/LevelPage'), 'LevelPage');
const PlayerCard = page(() => import('./me/PlayerCard'), 'PlayerCard');
const YearInReview = page(() => import('./me/YearInReview'), 'YearInReview');
const QuickPlay = page(() => import('./play/pages/QuickPlay'), 'QuickPlay');
const MyGames = page(() => import('./play/pages/MyGames'), 'MyGames');
const GameNew = page(() => import('./play/pages/GameNew'), 'GameNew');
const GameDetail = page(() => import('./play/pages/GameDetail'), 'GameDetail');
const TournamentDetail = page(() => import('./play/pages/TournamentDetail'), 'TournamentDetail');
const TournamentNew = page(() => import('./play/pages/TournamentNew'), 'TournamentNew');
const TablePage = page(() => import('./play/pages/TablePages'), 'TablePage');
const TableQrSheet = page(() => import('./play/pages/TablePages'), 'TableQrSheet');
const LeagueDetail = page(() => import('./play/pages/Leagues'), 'LeagueDetail');
const LeagueJoin = page(() => import('./play/pages/Leagues'), 'LeagueJoin');
const Leagues = page(() => import('./play/pages/Leagues'), 'Leagues');
const StorePage = page(() => import('./play/pages/StorePage'), 'StorePage');
const PlayerProfile = page(() => import('./play/pages/PlayerProfile'), 'PlayerProfile');
const Inbox = page(() => import('./play/pages/Messages'), 'Inbox');
const MessageThread = page(() => import('./play/pages/Messages'), 'MessageThread');
const Notifications = page(() => import('./play/pages/Notifications'), 'Notifications');

/** Saves the open PAINT project 1.5 s after the last change, and on tab close. */
function useAutosave() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = useStore.subscribe((s, prev) => {
      if (!s.projectId || s.projectId !== prev.projectId) return;
      const changed =
        s.zones !== prev.zones || s.maskVersion !== prev.maskVersion || s.variants !== prev.variants || s.projectName !== prev.projectName;
      if (!changed) return;
      clearTimeout(timer);
      timer = setTimeout(() => useStore.getState().saveNow(), 1500);
    });
    const onUnload = () => void useStore.getState().saveNow();
    window.addEventListener('beforeunload', onUnload);
    return () => {
      unsub();
      clearTimeout(timer);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, []);
}

function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="toasts" role="status">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`} onClick={() => dismiss(t.id)}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case 'paint': return <Todo />;
    case 'paint.gallery': return <Gallery />;
    case 'paint.sandbox': return <Sandbox />;
    case 'paint.beginner': return <Beginner />;
    case 'paint.shared': return <SharedScheme param={route.params.data ?? ''} />;
    case 'paint.deck': return <SharedDeck param={route.params.data ?? ''} />;
    case 'paint.pile': return <Pile />;
    case 'paint.army': return <ArmyPage id={route.params.id ?? ''} />;
    case 'paint.decks': return <Decks />;
    case 'paint.deckPage': return <DeckPage id={route.params.id ?? ''} />;
    case 'deck.online': return <OnlineDeckPage id={route.params.id ?? ''} />;
    case 'paint.sessions': return <Sessions />;
    case 'paint.shelf': return <Shelf />;
    case 'paint.challenges': return <Challenges />;
    case 'play.tablegen': return <TableGen />;
    case 'play.rules': return <RulesLinks />;
    case 'play.colosseum': return <ColosseumPage />;
    case 'play.missions': return <MissionDecks />;
    case 'play.missionDeck': return <MissionDeckPage id={route.params.id ?? ''} />;
    case 'play.start': return <GameStart />;
    case 'play.live': return <LiveGames />;
    case 'play.liveGame': return <LiveGamePage id={route.params.id ?? ''} />;
    case 'play.liveJoin': return <LiveGameJoin code={route.params.code ?? ''} />;
    case 'play.score': return <ScoreSheets />;
    case 'play.scoreSheet': return <ScoreSheetPage id={route.params.id ?? ''} />;
    case 'play.miniatures': return <MyMiniatures />;
    case 'play.cardsLab': case 'play.templates': return <TemplateBuilder />;
    case 'play.lists': return <CommunityLists />;
    case 'play.list': return <CommunityList id={route.params.id ?? ''} />;
    case 'play.campaigns': return <Campaigns />;
    case 'play.campaign': return <CampaignPage id={route.params.id ?? ''} />;
    case 'play.mentors': return <Mentors />;
    case 'play.swap': return <Swap />;
    case 'play.companies': return <Companies />;
    case 'play.company': return <CompanyPage slug={route.params.slug ?? ''} />;
    case 'play.companyJoin': return <CompanyJoin token={route.params.token ?? ''} />;
    case 'me.level': return <LevelPage />;
    case 'me.card': return <PlayerCard />;
    case 'me.year': return <YearInReview />;
    case 'play': return <QuickPlay competitive initial="events" key="events" />;
    case 'play.quick': return <QuickPlay />;
    case 'play.competitive': return <QuickPlay competitive key="competitive" />;
    case 'play.mine': return <MyGames />;
    case 'play.new': return <GameNew />;
    case 'play.game': return <GameDetail id={route.params.id ?? ''} />;
    case 'play.tournament': return <TournamentDetail slug={route.params.slug ?? ''} />;
    case 'play.tournament.new': return <TournamentNew />;
    case 'play.tournament.tables': return <TableQrSheet slug={route.params.slug ?? ''} />;
    case 'play.table': return <TablePage token={route.params.token ?? ''} />;
    case 'play.leagues': return <Leagues />;
    case 'play.league': return <LeagueDetail id={route.params.id ?? ''} />;
    case 'play.leagueJoin': return <LeagueJoin code={route.params.code ?? ''} />;
    case 'play.store': return <StorePage id={route.params.id ?? ''} />;
    case 'player': return <PlayerProfile handle={route.params.handle ?? ''} />;
    case 'messages': return <Inbox />;
    case 'messages.thread': return <MessageThread userId={route.params.id ?? ''} />;
    case 'notifications': return <Notifications />;
    case 'stores': return <Stores />;
    case 'dice': return <DiceStats />;
    case 'signin': return <SignInPage />;
    case 'signout': return <SignOutPage />;
    case 'account': return <AccountPage />;
    case 'password': return <PasswordPage />;
    case 'legal': return <Legal />;
    case 'cookies': return <CookiesPage />;
    case 'terms': return <Terms />;
    case 'support': return <SupportPage />;
    case 'stats': return <Stats />;
    case 'admin.bugs': return <BugReportsAdmin />;
    case 'admin.suggestions': return <SuggestionsAdmin />;
    case 'admin': return <AdminDashboard />;
    case 'notFound': return <NotFound />;
    default: return <Home />;
  }
}

export default function App() {
  const route = useRoute();
  useRouteMeta(route);
  const lang = useLang((s) => s.lang);
  // Anonymous page-type counter for the admin dashboard (not the URL, no identifier), only with consent
  const stats = useConsent((s) => !!s.choice?.stats);
  useEffect(() => {
    if (stats) trackPageView(route, lang);
  }, [route.name, stats]); // eslint-disable-line react-hooks/exhaustive-deps
  // Active days of signed-in players (legitimate interest, the player can object in My account)
  const userId = useSession((s) => s.session?.user.id);
  useEffect(() => {
    if (userId) markActiveDay();
  }, [userId]);
  const projectId = useStore((s) => s.projectId);

  useEffect(() => {
    useStore.getState().loadLibrary();
    useSession.getState().init();
  }, []);
  useAutosave();
  usePileSync();

  // A PAINT project cannot exist without its reference image: no project open -> PAINT home.
  useEffect(() => {
    if (route.name === 'paint.editor' && !projectId) navigate('paint/sandbox', { replace: true });
  }, [route.name, projectId]);

  if (route.name === 'paint.editor' && projectId) {
    return (
      <>
        <Suspense fallback={<div className="page-loading"><span className="spinner" /></div>}>
          <Editor />
        </Suspense>
        <Toasts />
        {stats && <Analytics />}
        <CookieBanner />
      </>
    );
  }

  return (
    <>
      <Shell route={route}>
        <Suspense fallback={<div className="narrow page-loading"><span className="spinner" /></div>}>
          <Page route={route} />
        </Suspense>
      </Shell>
      <Toasts />
      {stats && <Analytics />}
      <CookieBanner />
      {DevSeed && <Suspense fallback={null}><DevSeed /></Suspense>}
    </>
  );
}
