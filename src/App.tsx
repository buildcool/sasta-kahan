import { App as CapApp } from '@capacitor/app';
import { useCallback, useEffect, useRef, useState } from 'react';
import { nameForBarcode, nameFromAmazon } from './core/barcode.ts';
import { getConfig, refreshConfig } from './core/config.ts';
import { EMPTY_WALLET, expandWallet } from './core/effectivePrice.ts';
import { extractUrl, repriceForWallet, resolveInput, runSearch } from './core/engine.ts';
import type { UserLocation } from './core/location.ts';
import { condenseTitle, makeReference, tokens, type Reference } from './core/matcher.ts';
import { parseResponse } from './core/parse.ts';
import type { ScoredListing, SiteResult, Wallet } from './core/types.ts';
import { priceChange, type WatchItem } from './core/watchLogic.ts';
import { LangContext, defaultLang, translate, type Key, type Lang, type Vars } from './i18n.ts';
import {
  appVersion,
  canReadPage,
  canScan,
  cookiesFor,
  ensureNotificationPermission,
  onSharedText,
  openUrl,
  readClipboard,
  readPage,
  scanBarcode,
  setSystemBars,
  shareText,
} from './native.ts';
import {
  DEFAULT_SETTINGS,
  addRecent,
  clearRecent,
  loadLocation,
  loadRecent,
  loadSettings,
  loadWallet,
  loadWatch,
  saveLocation,
  saveSettings,
  saveWallet,
  updateWatchItem,
  type Recent,
  type Settings,
} from './storage.ts';
import { Cards } from './ui/Cards.tsx';
import { IconArrowDown, IconArrowUp, IconBell, IconCard, IconClipboard, IconMenu, IconPin, IconRefresh, IconSearch, IconShare, IconX } from './ui/Icons.tsx';
import { ago, rupees, summaryText } from './ui/format.ts';
import { LocationSheet } from './ui/LocationSheet.tsx';
import { More } from './ui/More.tsx';
import { Results } from './ui/Results.tsx';
import { SearchBar } from './ui/SearchBar.tsx';
import { Watch } from './ui/Watch.tsx';
import { checkForUpdate, type Update } from './update.ts';
import { addToWatch, checkItem, checkStale, removeFromWatch, type CheckContext } from './watch.ts';

type Tab = 'search' | 'cards' | 'watch' | 'more';

interface Current {
  query: string;
  label: string;
  ref?: Reference;
  /** Still reading the product from a shared link / barcode. */
  pending?: boolean;
}

/** Starting points on the home screen, by category. */
const CATEGORIES: { id: 'phones' | 'audio' | 'beauty' | 'grocery' | 'home' | 'fashion'; icon: string; items: string[] }[] = [
  { id: 'phones', icon: '📱', items: ['iphone 16 128gb', 'samsung galaxy s24 fe', 'oneplus nord ce4', 'redmi note 14 pro'] },
  { id: 'audio', icon: '🎧', items: ['boat airdopes 141', 'jbl tune 520bt', 'sony wh-1000xm5', 'oneplus buds 3'] },
  { id: 'beauty', icon: '💄', items: ['lakme sunscreen spf 50', 'minimalist niacinamide serum', 'cetaphil gentle cleanser 125ml', 'nivea soft cream 100ml'] },
  { id: 'grocery', icon: '🛒', items: ['amul butter 500g', 'tata salt 1kg', 'fortune sunflower oil 1l', 'maggi noodles 12 pack'] },
  { id: 'home', icon: '🏠', items: ['philips air fryer', 'prestige induction cooktop', 'milton thermosteel 1l', 'havells ceiling fan'] },
  { id: 'fashion', icon: '👟', items: ['levis 511 jeans', 'puma running shoes', 'crocs classic clog', 'fastrack watch'] },
];
const SHOP_LINK =
  /https?:\/\/(?:[\w-]+\.)*(?:amazon\.in|amzn\.(?:in|to|eu)|flipkart\.com|fkrt\.\w+|myntra\.com|myntr\.it|nykaa\.com|nykaafashion\.com|meesho\.com|ajio\.com|tatacliq\.com|croma\.com|reliancedigital\.in|jiomart\.com|vijaysales\.com|purplle\.com|smytten\.com|bigbasket\.com|blinkit\.com|zeptonow\.com|swiggy\.com|pharmeasy\.in|netmeds\.com|1mg\.com|snapdeal\.com|shopsy\.in|firstcry\.com|poorvika\.com|decathlon\.in)\S*/i;

/** "**bold**" → <b>bold</b> for translated sentences. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}
    </>
  );
}

/** Short names search better as words; full product titles as "this exact product". */
const refFor = (name: string) => makeReference(name, tokens(name).length <= 6 ? 'query' : 'product');

/** Watchlist re-checks include quick-commerce prices, but never open the hidden browser by themselves. */
const watchContext = (location?: UserLocation): CheckContext => ({ location, net: { cookies: cookiesFor } });

export default function App() {
  const [tab, setTab] = useState<Tab>('search');
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const lang: Lang = settings.lang ?? defaultLang();
  const t = (k: Key, v?: Vars) => translate(lang, k, v);
  const [input, setInput] = useState('');
  const [current, setCurrent] = useState<Current>();
  const [results, setResults] = useState<SiteResult[]>([]);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [wallet, setWallet] = useState<Wallet>(EMPTY_WALLET);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [watch, setWatch] = useState<WatchItem[]>([]);
  const [clip, setClip] = useState<string>();
  const [update, setUpdate] = useState<Update>();
  const [version, setVersion] = useState({ version: 'dev', build: 0 });
  const [location, setLocation] = useState<UserLocation>();
  const [locOpen, setLocOpen] = useState(false);
  const [cat, setCat] = useState<(typeof CATEGORIES)[number]['id']>('phones');
  const [showTop, setShowTop] = useState(false);
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const abort = useRef<AbortController>(undefined);
  // Listeners registered once read the latest state through refs.
  const live = useRef({ wallet, lang, settings, tab, current, location, locOpen, results, busy });
  live.current = { wallet, lang, settings, tab, current, location, locOpen, results, busy };
  // Earlier comparisons, for Back (after "Find exactly this everywhere", Back returns to the list you came from).
  const history = useRef<{ current: Current; results: SiteResult[] }[]>([]);
  const config = getConfig();

  useEffect(() => {
    const theme = settings.theme ?? 'system';
    document.documentElement.dataset.theme = theme;
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const apply = () => setSystemBars(theme === 'dark' || (theme === 'system' && !!media?.matches));
    apply();
    // Insets arrive a moment after start; the phone's theme can change while the app is open.
    const timer = setTimeout(apply, 800);
    media?.addEventListener?.('change', apply);
    return () => {
      clearTimeout(timer);
      media?.removeEventListener?.('change', apply);
    };
  }, [settings.theme]);

  // A new tab starts at its top, not where the last one was scrolled to.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 900);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const search = useCallback(async (text: string, ref?: Reference, label?: string, fresh = false) => {
    if (!text.trim()) return;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    const tr = (k: Key, v?: Vars) => translate(live.current.lang, k, v);
    const prev = live.current.current;
    // A different product than the one on screen (not Refresh or a new location for the same one).
    const same = prev && prev.query === text && (prev.ref?.text ?? '') === (ref?.text ?? prev.ref?.text ?? '');
    if (prev && !prev.pending && !same && live.current.results.some((r) => r.status !== 'loading')) {
      history.current = [...history.current, { current: prev, results: live.current.results }].slice(-5);
    }
    setTab('search');
    if (navigator.onLine === false) {
      setError(tr('err.offline'));
      return;
    }
    setError(undefined);
    setBusy(true);
    setResults([]);
    // A shared link takes a few seconds to read; say so instead of showing the previous product.
    const isLink = !ref && !!extractUrl(text);
    setCurrent(isLink ? { query: '', label: tr('current.resolving'), pending: true } : { query: text, label: label ?? text, ref });
    try {
      const resolved = ref ? { query: text, ref } : await resolveInput(text);
      if (ctrl.signal.aborted) return;
      const shown = label ?? (resolved.ref.mode === 'product' ? resolved.ref.text : resolved.query);
      setCurrent({ query: resolved.query, ref: resolved.ref, label: shown });
      setInput(resolved.ref.mode === 'product' ? '' : resolved.query);
      setRecent(await addRecent({ query: resolved.query, label: shown, refTitle: resolved.ref.mode === 'product' ? resolved.ref.text : undefined }));
      const { settings: st, location: loc } = live.current;
      await runSearch({
        query: resolved.query,
        ref: resolved.ref,
        wallet: expandWallet(live.current.wallet),
        source: 'source' in resolved ? resolved.source : undefined,
        onUpdate: (r) => !ctrl.signal.aborted && setResults(r),
        signal: ctrl.signal,
        fresh,
        location: loc,
        net: { cookies: cookiesFor, readPage: st.quickBrowser && canReadPage() ? readPage : undefined },
        browserOff: canReadPage() && !st.quickBrowser,
      });
    } catch (e) {
      if (ctrl.signal.aborted) return;
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg === 'no-title' ? tr('err.noTitle') : tr('err.generic', { msg }));
      setCurrent((c) => (c?.pending ? undefined : c));
    } finally {
      if (!ctrl.signal.aborted) setBusy(false);
    }
  }, []);

  const runRecent = (r: Recent) => search(r.query, r.refTitle ? makeReference(r.refTitle, 'product') : undefined, r.label);

  useEffect(() => {
    // Watchlist re-checks wait a few seconds after opening, and for any search the user starts to finish.
    const idle = async () => {
      await new Promise((r) => setTimeout(r, 8000));
      while (live.current.busy) await new Promise((r) => setTimeout(r, 1500));
    };
    const recheck = (w: Wallet, l: Lang, loc?: UserLocation) => checkStale(expandWallet(w), l, watchContext(loc), idle).then(setWatch).catch(() => undefined);
    const lookAtClipboard = async (s: Settings) => {
      if (!s.clipboard) return;
      const link = (await readClipboard())?.match(SHOP_LINK)?.[0];
      if (link && link !== s.lastClip) setClip(link);
    };
    // Android Back: close the tab / the comparison first, and only then leave the app.
    const onBack = () => {
      const { tab: tb, current: cur, locOpen: sheet } = live.current;
      if (sheet) setLocOpen(false);
      else if (tb !== 'search') setTab('search');
      else if (cur) {
        abort.current?.abort();
        const back = history.current.pop();
        setCurrent(back?.current);
        setResults(back?.results ?? []);
        setInput(back && back.current.ref?.mode !== 'product' ? back.current.query : '');
        setError(undefined);
        setBusy(false);
      } else CapApp.minimizeApp();
    };

    (async () => {
      const [s, w, loc] = await Promise.all([loadSettings(), loadWallet(), loadLocation()]);
      setSettings(s);
      setWallet(w);
      setLocation(loc);
      setRecent(await loadRecent());
      setWatch(await loadWatch());
      const v = await appVersion();
      setVersion(v);
      checkForUpdate(v.build).then(setUpdate, () => undefined);
      recheck(w, s.lang ?? defaultLang(), loc);
      lookAtClipboard(s);
    })();
    refreshConfig();
    let cleanup = () => {};
    onSharedText((text) => {
      setClip(undefined);
      search(text);
    }).then((c) => (cleanup = c));
    const resume = CapApp.addListener('resume', () => {
      const { wallet: w, lang: l, location: loc } = live.current;
      recheck(w, l, loc);
      // Android lets an app read the clipboard only once its window has focus, a moment after 'resume'.
      setTimeout(() => lookAtClipboard(live.current.settings), 500);
    }).catch(() => undefined);
    const back = CapApp.addListener('backButton', onBack).catch(() => undefined);
    return () => {
      cleanup();
      resume.then((h) => h?.remove());
      back.then((h) => h?.remove());
    };
  }, [search]);

  const updateSettings = (s: Settings | ((latest: Settings) => Settings)) => {
    const next = typeof s === 'function' ? s(live.current.settings) : s;
    live.current.settings = next;
    setSettings(next);
    saveSettings(next);
  };

  const updateWallet = (w: Wallet) => {
    setWallet(w);
    saveWallet(w);
    setResults((r) => repriceForWallet(r, expandWallet(w)));
  };

  const updateLocation = (loc: UserLocation | undefined) => {
    setLocation(loc);
    live.current.location = loc;
    saveLocation(loc);
    // Show the quick-commerce prices for the product on screen right away.
    const cur = live.current.current;
    if (loc && cur?.ref && !cur.pending) search(cur.query, cur.ref, cur.label);
  };

  const dismissClip = () => {
    if (clip) updateSettings({ ...settings, lastClip: clip });
    setClip(undefined);
  };

  const compareExact = (l: ScoredListing) => {
    search(condenseTitle(l.title), makeReference(l.title, 'product'), l.title);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const refresh = () => current?.ref && search(current.query, current.ref, current.label, true);

  const scan = async () => {
    setError(undefined);
    try {
      const code = await scanBarcode();
      if (!code) return;
      // Stop the comparison on screen: its results would come back under "looking up the barcode".
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      setTab('search');
      setResults([]);
      setBusy(true);
      setCurrent({ query: '', label: t('scan.lookup', { code }), pending: true });
      const amazon = config.sites.find((s) => s.id === 'amazon')!;
      const name = (await nameForBarcode(code)) ?? (await nameFromAmazon(code, (body) => parseResponse(amazon, body).listings));
      if (ctrl.signal.aborted) return; // Back, or another search meanwhile
      if (!name) {
        setBusy(false);
        setCurrent(undefined);
        setError(t('scan.notFound', { code }));
        return;
      }
      const ref = refFor(name);
      search(ref.mode === 'product' ? condenseTitle(name) : name, ref, name);
    } catch (e) {
      setBusy(false);
      setCurrent(undefined);
      setError(t('scan.failed', { msg: e instanceof Error ? e.message : String(e) }));
    }
  };

  const watchCurrent = async () => {
    if (!current?.ref) return;
    const firstImage = results.find((r) => r.best?.image)?.best?.image;
    const refTitle = current.ref.mode === 'product' ? current.ref.text : undefined;
    setWatch(await addToWatch({ query: current.query, refTitle, title: current.label, image: firstImage }, results));
    ensureNotificationPermission();
  };

  const watchId = current?.ref && (current.ref.mode === 'product' ? current.ref.text : current.query).toLowerCase();
  const isWatched = !!watchId && watch.some((w) => w.id === watchId);
  const checked = results.map((r) => r.checkedAt).filter((x): x is number => !!x);
  const checkedAt = checked.length ? Math.min(...checked) : undefined;
  const membershipName = (id: string) => config.memberships.find((m) => m.id === id)?.name ?? id;
  const doneSites = results.filter((r) => r.status !== 'loading').length;
  const waiting = results.filter((r) => r.status === 'loading').map((r) => r.site.name);
  const drops = watch
    .map((it) => ({ it, ch: priceChange(it.history) }))
    .filter((x) => x.ch && x.ch.diff < 0)
    .sort((a, b) => a.ch!.diff - b.ch!.diff)
    .slice(0, 3);
  const walletCount = wallet.cards.length + wallet.apps.length + wallet.memberships.length;
  const showStart = !current && !settings.introDone && (walletCount === 0 || !location);

  return (
    <LangContext.Provider value={lang}>
      <div className="app">
        <header className={`top ${tab === 'search' && !current ? '' : 'compact'}`}>
          <div className="brand">
            Sasta<span>Kahan</span>
          </div>
          {tab === 'search' && !current && <div className="tagline">{t('tagline')}</div>}
        </header>
        {!online && <div className="offline-banner">{t('err.offline')}</div>}
        {update && (
          <button className="update-banner" onClick={() => openUrl(update.url)}>
            {t('update.banner', { v: update.version })} · <b>{t('update.download')}</b>
          </button>
        )}

        <main>
          {tab === 'search' && (
            <>
              <SearchBar
                value={input}
                onChange={setInput}
                onSubmit={(v) => search(v)}
                onScan={canScan() ? scan : undefined}
                suggestions={settings.suggestions}
                recent={recent}
              />
              {(location || !showStart) && (
                <button className={`loc-chip ${location ? 'set' : ''}`} onClick={() => setLocOpen(true)}>
                  <IconPin size={16} />
                  <span>{location ? t('loc.deliverTo', { place: location.label }) : t('loc.set')}</span>
                </button>
              )}

              {clip && (
                <div className="clip">
                  <span className="clip-text">
                    <IconClipboard size={16} /> {t('clip.found')}
                  </span>
                  <button
                    className="pill"
                    onClick={() => {
                      const link = clip;
                      dismissClip();
                      search(link);
                    }}
                  >
                    {t('clip.compare')}
                  </button>
                  <button className="link" onClick={dismissClip}>
                    {t('clip.dismiss')}
                  </button>
                </div>
              )}

              {!current && (
                <div className="intro">
                  {showStart && (
                    <section className="home-card start">
                      <div className="row between">
                        <span className="home-title">{t('start.title')}</span>
                        <button className="icon-btn" aria-label={t('start.close')} onClick={() => updateSettings((st) => ({ ...st, introDone: true }))}>
                          <IconX size={18} />
                        </button>
                      </div>
                      <span className="muted small">{t('start.why')}</span>
                      <button className={`start-step ${walletCount ? 'done' : ''}`} onClick={() => setTab('cards')}>
                        <span className="step-mark">{walletCount ? '✓' : '1'}</span>
                        <span>
                          <b>{t('start.cards')}</b>
                          <span className="muted small block">{t('start.cardsHint')}</span>
                        </span>
                      </button>
                      <button className={`start-step ${location ? 'done' : ''}`} onClick={() => setLocOpen(true)}>
                        <span className="step-mark">{location ? '✓' : '2'}</span>
                        <span>
                          <b>{t('start.loc')}</b>
                          <span className="muted small block">{t('start.locHint')}</span>
                        </span>
                      </button>
                    </section>
                  )}

                  {drops.length > 0 && (
                    <section className="home-card drops">
                      <div className="home-title">
                        <IconArrowDown size={16} /> {t('home.drops')}
                      </div>
                      {drops.map(({ it, ch }) => (
                        <button key={it.id} className="drop-row" onClick={() => search(it.query, it.refTitle ? makeReference(it.refTitle, 'product') : undefined, it.title)}>
                          <span className="drop-name">{it.title}</span>
                          <span className="drop-price">
                            <b>{rupees(ch!.now)}</b>
                            <span className="drop-diff">−{rupees(-ch!.diff)}</span>
                          </span>
                        </button>
                      ))}
                    </section>
                  )}

                  {recent.length > 0 && (
                    <section>
                      <div className="row between">
                        <span className="section-label">{t('search.recent')}</span>
                        <button className="link" onClick={async () => setRecent(await clearRecent())}>
                          {t('search.clear')}
                        </button>
                      </div>
                      <div className="chips scroll">
                        {recent.map((r) => (
                          <button key={r.refTitle ?? r.query} className="chip" onClick={() => runRecent(r)}>
                            {r.refTitle ? '🎯 ' : ''}
                            {r.label.length > 40 ? `${r.label.slice(0, 38)}…` : r.label}
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  <section>
                    <span className="section-label">{t('home.popular')}</span>
                    <div className="cats" role="tablist">
                      {CATEGORIES.map((c) => (
                        <button key={c.id} role="tab" aria-selected={cat === c.id} className={`cat ${cat === c.id ? 'on' : ''}`} onClick={() => setCat(c.id)}>
                          <span className="cat-icon">{c.icon}</span>
                          {t(`cat.${c.id}`)}
                        </button>
                      ))}
                    </div>
                    <div className="suggest-list">
                      {CATEGORIES.find((c) => c.id === cat)!.items.map((q) => (
                        <button key={q} className="suggest-row" onClick={() => search(q)}>
                          <IconSearch size={16} />
                          <span>{q}</span>
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="home-card">
                    <div className="home-title">{t('home.how')}</div>
                    <ol className="how">
                      {(['how.1', 'how.2', 'how.3', ...(canScan() ? (['how.4'] as const) : [])] as const).map((k) => (
                        <li key={k}>
                          <Rich text={t(k)} />
                        </li>
                      ))}
                    </ol>
                  </section>
                </div>
              )}

              {current && (
                <div className="current">
                  <div className="current-label">
                    {!current.pending && <span>{current.ref?.mode === 'product' ? t('current.comparing') : t('current.resultsFor')}</span>}
                    <b>{current.label}</b>
                    {busy && <span className="spinner" aria-label="loading" />}
                  </div>
                  {busy && results.length > 0 && (
                    <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={results.length} aria-valuenow={doneSites}>
                      <div className="progress-bar" style={{ width: `${Math.max(6, (doneSites / results.length) * 100)}%` }} />
                      <span className="progress-text">{t('current.progress', { done: doneSites, total: results.length })}</span>
                    </div>
                  )}
                  {busy && waiting.length > 0 && waiting.length <= 3 && doneSites > 0 && (
                    <div className="muted small">{t('current.waiting', { sites: waiting.join(', ') })}</div>
                  )}
                  {results.some((r) => r.best) && (
                    <div className="current-actions">
                      <button className={`pill ${isWatched ? 'done' : 'primary'}`} onClick={watchCurrent} disabled={isWatched}>
                        <IconBell size={15} /> {isWatched ? t('current.watching') : t('current.watch')}
                      </button>
                      <button className="pill" onClick={() => shareText(summaryText(current.label, results, t))}>
                        <IconShare size={15} /> {t('current.share')}
                      </button>
                      {!busy && (
                        <button className="pill" onClick={refresh}>
                          <IconRefresh size={15} /> {t('current.refresh')}
                        </button>
                      )}
                    </div>
                  )}
                  {!busy && checkedAt && <div className="muted small">{t('current.checked', { ago: ago(checkedAt, t) })}</div>}
                  {current.ref?.mode === 'query' && results.some((r) => r.best) && <div className="muted small">{t('current.tipExact')}</div>}
                </div>
              )}

              {error && <div className="error">{error}</div>}
              <Results
                key={current ? `${current.query}|${current.ref?.text ?? ''}` : ''}
                results={results}
                query={current?.label ?? ''}
                wallet={wallet}
                version={version.version}
                membershipName={membershipName}
                onCompareExact={compareExact}
                onSetLocation={() => setLocOpen(true)}
              />
            </>
          )}

          {tab === 'cards' && <Cards wallet={wallet} memberships={config.memberships} offersUpdated={config.offersUpdated} onChange={updateWallet} />}

          {tab === 'watch' && (
            <Watch
              items={watch}
              backgroundOn={settings.background}
              onCheck={async (it) => setWatch(await checkItem(it, expandWallet(wallet), lang, watchContext(location)))}
              onRemove={async (it) => setWatch(await removeFromWatch(it.id))}
              onOpen={(it) => search(it.query, it.refTitle ? makeReference(it.refTitle, 'product') : undefined, it.title)}
              onTarget={async (it, target) => setWatch(await updateWatchItem(it.id, { target }))}
            />
          )}

          {tab === 'more' && (
            <More
              settings={settings}
              onSettings={updateSettings}
              version={version}
              location={location}
              onEditLocation={() => setLocOpen(true)}
              onRestored={async () => {
                setWallet(await loadWallet());
                setWatch(await loadWatch());
                setRecent(await loadRecent());
                setSettings(await loadSettings());
              }}
            />
          )}
        </main>

        {locOpen && <LocationSheet value={location} onSave={updateLocation} onClose={() => setLocOpen(false)} />}

        {showTop && tab === 'search' && (
          <button className="to-top" aria-label={t('a11y.top')} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <IconArrowUp size={20} />
          </button>
        )}

        <nav className="tabs">
          {(
            [
              ['search', IconSearch, t('tab.compare'), 0],
              ['cards', IconCard, t('tab.cards'), walletCount],
              ['watch', IconBell, t('tab.watch'), watch.length],
              ['more', IconMenu, t('tab.more'), 0],
            ] as const
          ).map(([id, Icon, label, n]) => (
            <button key={id} className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
              <span className="tab-icon">
                <Icon size={22} />
                {n > 0 && <span className="tab-badge">{n > 99 ? '99+' : n}</span>}
              </span>
              <span className="tab-label">{label}</span>
            </button>
          ))}
        </nav>
      </div>
    </LangContext.Provider>
  );
}
