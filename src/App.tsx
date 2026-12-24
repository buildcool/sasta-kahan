import { App as CapApp } from '@capacitor/app';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { alertId } from './core/alerts.ts';
import { getConfig, refreshConfig } from './core/config.ts';
import type { UserLocation } from './core/location.ts';
import type { SiteResult, Wallet } from './core/types.ts';
import { LangContext, defaultLang, useT } from './i18n.ts';
import { appVersion, canScan, ensureNotificationPermission, onAlertTap, onSharedText, openInApp, openUrl, readClipboard, scanBarcode, setSystemBars, shareText } from './native.ts';
import { compare, findBarcode, fromListing, fromRecent, fromWatch, pictureOf, saved, shopLink, watchIdOf, watching } from './state/app.ts';
import type { Request } from './state/compare.ts';
import { useStore } from './state/store.ts';
import { newDrops, priceDrops } from './state/watching.ts';
import { MyCards } from './ui/cards/MyCards.tsx';
import { walletSize } from './ui/cards/wallet.ts';
import { summaryText } from './ui/format.ts';
import { Home } from './ui/home/Home.tsx';
import { SearchScreen } from './ui/home/SearchScreen.tsx';
import { ErrorBoundary, Still } from './ui/parts/Crash.tsx';
import { useKeyboardFlag, useMode, useOnline } from './ui/parts/hooks.ts';
import { Icon, type IconName } from './ui/parts/Icon.tsx';
import { closeTop, useLayer } from './ui/parts/layers.ts';
import { onSaveFailed } from './storage.ts';
import { SnackHost, useSnack } from './ui/parts/snack.tsx';
import { Results } from './ui/results/Results.tsx';
import { PlaceSheet } from './ui/settings/PlaceSheet.tsx';
import { Settings } from './ui/settings/Settings.tsx';
import { Watch } from './ui/watch/Watch.tsx';
import { WatchDetail } from './ui/watch/WatchDetail.tsx';
import { checkForUpdate, type Update } from './update.ts';

type Tab = 'home' | 'watch' | 'cards' | 'settings';
/** A page on top of the tabs. Back closes the one opened last. */
type Page = { key: number; kind: 'compare' | 'cards' } | { key: number; kind: 'watch'; id: string };

const HTML_LANG = { en: 'en-IN', hinglish: 'hi-Latn-IN', hi: 'hi-IN' };

export default function App() {
  const { settings } = useStore(saved);
  const lang = settings.lang ?? defaultLang();
  useLayoutEffect(() => {
    document.documentElement.lang = HTML_LANG[lang];
  }, [lang]);
  return (
    <LangContext.Provider value={lang}>
      <ErrorBoundary>
        <SnackHost>
          <Shell />
        </SnackHost>
      </ErrorBoundary>
    </LangContext.Provider>
  );
}

let pageKey = 1;

function Shell() {
  const t = useT();
  const snack = useSnack();
  const { ready, settings, wallet, place, recent } = useStore(saved);
  const { current } = useStore(compare);
  const watch = useStore(watching);
  const [tab, setTab] = useState<Tab>('home');
  const [pages, setPages] = useState<Page[]>([]);
  /** The search screen is open, starting with this text. */
  const [finding, setFinding] = useState<string>();
  const [picking, setPicking] = useState(false);
  const [clip, setClip] = useState<string>();
  const [update, setUpdate] = useState<Update>();
  const [version, setVersion] = useState({ version: 'dev', build: 0 });
  const online = useOnline();
  const mode = useMode(settings.theme);
  useKeyboardFlag();
  const config = getConfig();
  const items = watch.items ?? [];
  // Listeners registered once read the latest through this.
  const live = useRef({ tab, t });
  live.current = { tab, t };

  const openPage = (kind: Page['kind'], id = '') => setPages((ps) => [...ps.filter((p) => p.kind !== kind), { key: pageKey++, kind, id } as Page]);
  const closePage = (key: number) => setPages((ps) => ps.filter((p) => p.key !== key));

  const start = (req: Request) => {
    setFinding(undefined);
    openPage('compare');
    void compare.start(req);
  };
  const openWatched = (id: string) => openPage('watch', id);

  // Green behind the status bar on Home, the page's own colour everywhere else.
  const onHero = tab === 'home' && !pages.length && finding === undefined;
  useEffect(() => {
    const apply = () => void setSystemBars({ topDark: mode === 'dark' || onHero, bottomDark: mode === 'dark' });
    apply();
    const timer = setTimeout(apply, 800); // the phone reports its insets a moment after the start
    return () => clearTimeout(timer);
  }, [mode, onHero]);

  useEffect(() => {
    if (online) compare.backOnline();
  }, [online]);

  useEffect(() => onSaveFailed(() => snack(live.current.t('save.failed'))), [snack]);

  useEffect(() => {
    const lookAtClipboard = async () => {
      const { settings: s } = saved.get();
      if (!s.clipboard) return;
      const link = shopLink(await readClipboard());
      if (link && link !== s.lastClip) setClip(link);
    };
    const back = () => {
      if (closeTop()) return;
      if (live.current.tab !== 'home') setTab('home');
      else void CapApp.minimizeApp();
    };
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && closeTop();
    window.addEventListener('keydown', escape);

    const loaded = Promise.all([saved.load(), watching.load()]);
    void loaded.then(async () => {
      void lookAtClipboard();
      void watching.recheck();
      const v = await appVersion();
      setVersion(v);
      setUpdate(await checkForUpdate(v.build).catch(() => undefined));
    });
    void refreshConfig();
    let stopShared = () => {};
    void loaded.then(() =>
      onSharedText((text) => {
        setClip(undefined);
        start({ text });
      }).then((stop) => (stopShared = stop)),
    );
    // A tapped price alert opens that product.
    const stopAlerts = onAlertTap((nid) =>
      void loaded.then(() => {
        const item = watching.get().items?.find((x) => alertId(x.id) === nid);
        setTab('watch');
        if (item) openWatched(item.id);
      }),
    );
    const resume = CapApp.addListener('resume', () => {
      void watching.load().then(() => watching.recheck()); // background checks may have added prices
      // Android lets an app read the clipboard only once its window has focus, a moment after 'resume'.
      setTimeout(() => void lookAtClipboard(), 500);
    }).catch(() => undefined);
    const backButton = CapApp.addListener('backButton', back).catch(() => undefined);
    return () => {
      window.removeEventListener('keydown', escape);
      stopShared();
      stopAlerts();
      void resume.then((h) => h?.remove());
      void backButton.then((h) => h?.remove());
    };
    // Runs once: everything it uses is a store, a setter, or read through `live`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showTab = (next: Tab) => {
    if (next === tab) document.querySelector('.screen.tabbed:not(.off) > .scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
    setTab(next);
    if (next === 'watch') saved.change({ watchSeen: Date.now() });
  };

  const closeClip = () => {
    if (clip) saved.change({ lastClip: clip });
    setClip(undefined);
  };

  const scan = async () => {
    try {
      const code = await scanBarcode();
      if (!code) return;
      setFinding(undefined);
      openPage('compare');
      void compare.lookUp(code, findBarcode);
    } catch (e) {
      // The first scan on a phone may have to wait for Android to fetch the scanner.
      snack(t((e as { code?: string }).code === 'UNAVAILABLE' ? 'scan.wait' : 'scan.failed'));
    }
  };

  const setWallet = (w: Wallet) => {
    saved.setWallet(w);
    compare.reprice();
  };
  const setPlace = (loc: UserLocation | undefined) => {
    saved.setPlace(loc);
    compare.relocate();
  };

  const watchId = watchIdOf(current);
  const isWatched = !!watchId && items.some((x) => x.id === watchId);
  const watchCurrent = async () => {
    if (!current?.ref || !watchId) return;
    if (isWatched) return openWatched(watchId);
    const added = await watching.add({ query: current.query, refTitle: current.ref.mode === 'product' ? current.ref.text : undefined, title: current.label, image: pictureOf(current) }, current.results);
    if (!added) return;
    snack(t('watch.added'), { label: t('watch.addedDo'), run: () => openWatched(watchId) });
    void ensureNotificationPermission();
  };
  const removeWatched = async (id: string, key: number) => {
    closePage(key);
    const putBack = await watching.remove(id);
    if (putBack) snack(t('watch.removed'), { label: t('do.undo'), run: putBack });
  };
  const share = async () => {
    if (!current) return;
    const how = await shareText(summaryText(current.label, current.results, t)).catch(() => undefined);
    if (how === 'copied') snack(t('do.copied'));
  };
  const buy = (url: string | undefined, results?: SiteResult) => url && openInApp(url, results?.site.app);

  const membershipName = (id: string) => config.memberships.find((m) => m.id === id)?.name ?? id;
  const shops = config.sites;
  const placeShops = shops.filter((s) => s.location);
  const noCards = !walletSize(wallet);
  // A page whose product or comparison is gone draws nothing; it must not keep the tabs locked behind it.
  const shown = pages.filter((p) => (p.kind === 'watch' ? items.some((x) => x.id === p.id) : p.kind !== 'compare' || !!current));
  const covered = shown.length > 0 || finding !== undefined;
  const badges: Record<Tab, number> = { home: 0, watch: tab === 'watch' ? 0 : newDrops(items, settings.watchSeen), cards: 0, settings: 0 };

  const tabScreen = (id: Tab, children: ReactNode) => (
    <div key={id} className={`screen tabbed ${tab === id ? '' : 'off'}`} inert={tab !== id || covered}>
      <ErrorBoundary>
        <Still when={tab !== id || covered}>{children}</Still>
      </ErrorBoundary>
    </div>
  );

  return (
    <div className="app">
      {tabScreen(
        'home',
        <Home
          ready={ready}
          online={online}
          shops={shops}
          place={place}
          recent={recent}
          drops={priceDrops(items)}
          setup={ready && !settings.introDone && (noCards || !place) ? { cards: noCards, place: !place } : undefined}
          clip={clip}
          update={update}
          canScan={canScan()}
          onSearch={() => setFinding('')}
          onScan={scan}
          onQuery={(text) => start({ text })}
          onRecent={(r) => start(fromRecent(r))}
          onWatched={openWatched}
          onPlace={() => setPicking(true)}
          onCards={() => setTab('cards')}
          onSetupClose={() => saved.change({ introDone: true })}
          onClip={() => {
            const text = clip!;
            closeClip();
            start({ text });
          }}
          onClipClose={closeClip}
          onUpdate={() => update && openUrl(update.url)}
        />,
      )}
      {tabScreen(
        'watch',
        <Watch
          {...watch}
          online={online}
          background={settings.background}
          onOpen={openWatched}
          onCheckAll={watching.checkAll}
          onStopAll={watching.stopAll}
          onSearch={() => setFinding('')}
          onBackground={() => saved.change({ background: true })}
        />,
      )}
      {tabScreen('cards', ready && <MyCards wallet={wallet} memberships={config.memberships} offersUpdated={config.offersUpdated} onChange={setWallet} />)}
      {tabScreen(
        'settings',
        <Settings
          settings={settings}
          onSettings={saved.change}
          version={version}
          shops={shops}
          place={place}
          canScan={canScan()}
          onPlace={() => setPicking(true)}
          onRestored={() => {
            void saved.load();
            void watching.load();
          }}
        />,
      )}

      <nav className="tabs" inert={covered}>
        {(
          [
            ['home', 'house', 'house-fill'],
            ['watch', 'bell', 'bell-fill'],
            ['cards', 'wallet', 'wallet-fill'],
            ['settings', 'gear-six', 'gear-six-fill'],
          ] as [Tab, IconName, IconName][]
        ).map(([id, icon, active]) => (
          <button key={id} className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => showTab(id)}>
            <span className="ico">
              <Icon name={tab === id ? active : icon} size={26} />
              {badges[id] > 0 && <span className="dot">{badges[id] > 9 ? '9+' : badges[id]}</span>}
            </span>
            <span className="label">{t(`tab.${id}`)}</span>
          </button>
        ))}
      </nav>

      {shown.map((page, i) => {
        const top = i === shown.length - 1 && finding === undefined;
        const close = () => closePage(page.key);
        if (page.kind === 'cards')
          return (
            <PageFrame key={page.key} top={top} onBack={close}>
              <MyCards wallet={wallet} memberships={config.memberships} offersUpdated={config.offersUpdated} onChange={setWallet} onBack={close} />
            </PageFrame>
          );
        if (page.kind === 'watch') {
          const item = items.find((x) => x.id === page.id);
          if (!item) return null;
          return (
            <PageFrame key={page.key} top={top} onBack={close}>
              <WatchDetail
                item={item}
                busy={!!watch.checking[item.id]}
                failed={!!watch.failed[item.id]}
                onBack={close}
                onCheck={() => void watching.check(item.id)}
                onRemove={() => void removeWatched(item.id, page.key)}
                onTarget={(target) => {
                  void watching.setTarget(item.id, target);
                  if (target) void ensureNotificationPermission();
                }}
                onCompare={() => start(fromWatch(item))}
                onBuy={() => buy(item.url)}
              />
            </PageFrame>
          );
        }
        if (!current) return null;
        // Back: the comparison before this one, then the page itself.
        const back = () => {
          if (!compare.back()) close();
        };
        return (
          <PageFrame key={page.key} top={top} onBack={back}>
            <Results
              c={current}
              wallet={wallet}
              version={version.version}
              watched={isWatched}
              canScan={canScan()}
              membershipName={membershipName}
              onBack={back}
              onSearch={setFinding}
              onStop={() => {
                compare.stop();
                if (!compare.get().current) close();
              }}
              onRefresh={() => (online ? compare.refresh() : snack(t('fail.offline')))}
              onRetry={compare.retry}
              onRetryAll={compare.retryAll}
              onWatch={() => void watchCurrent()}
              onShare={() => void share()}
              onCompare={(l) => start(fromListing(l))}
              onPlace={() => setPicking(true)}
              onCards={() => openPage('cards')}
              onScan={scan}
            />
          </PageFrame>
        );
      })}

      {finding !== undefined && (
        <SearchScreen
          start={finding}
          recent={recent}
          suggestions={settings.suggestions}
          canScan={canScan()}
          onSubmit={(text) => start({ text })}
          onRecent={(r) => start(fromRecent(r))}
          onForget={async (r) => snack(t('find.forgot'), { label: t('do.undo'), run: await saved.forget(r) })}
          onForgetAll={async () => snack(t('find.forgotAll'), { label: t('do.undo'), run: await saved.forget() })}
          onScan={scan}
          onPaste={() => readClipboard(true)}
          onClose={() => setFinding(undefined)}
        />
      )}

      {picking && <PlaceSheet value={place} shops={placeShops} onSave={setPlace} onClose={() => setPicking(false)} />}
    </div>
  );
}

/** A page over the tabs: slides in, closes with Back, and takes the focus so TalkBack starts reading it. */
function PageFrame({ top, onBack, children }: { top: boolean; onBack: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayer(onBack);
  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  return (
    <div ref={box} className="screen page" tabIndex={-1} inert={!top}>
      <ErrorBoundary onReset={onBack}>{children}</ErrorBoundary>
    </div>
  );
}
