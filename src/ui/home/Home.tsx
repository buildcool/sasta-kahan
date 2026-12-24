import { useState } from 'react';
import type { UserLocation } from '../../core/location.ts';
import type { SiteConfig } from '../../core/types.ts';
import { useT } from '../../i18n.ts';
import { recentKey, type Recent } from '../../storage.ts';
import type { priceDrops } from '../../state/watching.ts';
import type { Update } from '../../update.ts';
import { ago, rupees } from '../format.ts';
import { ART } from '../parts/art.ts';
import { Offline, Rich } from '../parts/controls.tsx';
import { useNow } from '../parts/hooks.ts';
import { Icon, type IconName } from '../parts/Icon.tsx';
import { Logo } from '../parts/Logo.tsx';
import { Mark } from '../parts/Mark.tsx';
import { Sheet } from '../parts/Sheet.tsx';
import { Thumb } from '../parts/Thumb.tsx';
import { CATEGORIES, FRONT_SHOPS, type CategoryId } from './categories.ts';

export interface HomeProps {
  /** Saved data has been read; until then only the top is drawn, so nothing appears and vanishes. */
  ready: boolean;
  online: boolean;
  shops: SiteConfig[];
  place?: UserLocation;
  recent: Recent[];
  drops: ReturnType<typeof priceDrops>;
  /** The two getting-started steps still open; undefined hides the card. */
  setup?: { cards: boolean; place: boolean };
  clip?: string;
  update?: Update;
  canScan: boolean;
  onSearch: () => void;
  onScan: () => void;
  onQuery: (q: string) => void;
  onRecent: (r: Recent) => void;
  onWatched: (id: string) => void;
  onPlace: () => void;
  onCards: () => void;
  onSetupClose: () => void;
  onClip: () => void;
  onClipClose: () => void;
  onUpdate: () => void;
}

const RECENT_SHOWN = 4;

export function Home(p: HomeProps) {
  const t = useT();
  const now = useNow();
  const [cat, setCat] = useState<CategoryId>();
  const byId = new Map(p.shops.map((s) => [s.id, s]));
  const front = FRONT_SHOPS.flatMap((id) => byId.get(id) ?? []);
  const shopName = (id?: string) => (id && byId.get(id)?.name) || '';

  return (
    <>
      <div className="scroll home">
        <header className="hero">
          <div className="hero-row">
            <span className="brand">
              <Mark size={34} />
              SastaKahan
            </span>
            <button className="place" onClick={p.onPlace} aria-label={p.place ? t('home.placeNow', { place: p.place.label }) : t('home.place')}>
              <Icon name="map-pin-fill" size={16} />
              <span>{p.place ? p.place.area || p.place.city || p.place.pincode : t('home.place')}</span>
              <Icon name="caret-down-bold" size={12} />
            </button>
          </div>
          <h1>{t('home.title')}</h1>
          <p>{t('home.sub', { n: p.shops.length })}</p>
        </header>
        <div className="hero-search">
          <button className="hero-input" onClick={p.onSearch}>
            <Icon name="magnifying-glass-bold" size={20} />
            <span>{t('home.search')}</span>
          </button>
          {p.canScan && (
            <button className="hero-scan" onClick={p.onScan} aria-label={t('find.scan')}>
              <Icon name="barcode" size={26} />
            </button>
          )}
        </div>
        <div className="hero-shops" role="img" aria-label={t('home.shops', { shops: front.map((s) => s.name).join(', ') })}>
          {front.map((s) => (
            <Logo key={s.id} id={s.id} name={s.name} size={38} />
          ))}
        </div>

        {p.ready && (
          <div className="body">
            {!p.online && <Offline />}
            {p.update && (
              <button className="card-note" onClick={p.onUpdate}>
                <Icon name="download-simple-bold" size={22} />
                <span className="txt">
                  <b>{t('home.update', { v: p.update.version })}</b>
                  <span>{t('home.updateHint')}</span>
                </span>
                <span className="btn sm">{t('home.updateGet')}</span>
              </button>
            )}

            {p.clip && (
              <div className="card-note">
                <Icon name="clipboard-text" size={24} />
                <span className="txt">
                  <b>{t('home.clip')}</b>
                  <span className="clip1">{p.clip.replace(/^https?:\/\/(www\.)?/, '')}</span>
                </span>
                <button className="btn sm" onClick={p.onClip}>
                  {t('find.go')}
                </button>
                <button className="icon-btn" aria-label={t('a11y.close')} onClick={p.onClipClose}>
                  <Icon name="x" size={18} />
                </button>
              </div>
            )}

            {p.setup && (
              <section className="setup" aria-labelledby="setup-title">
                <div className="setup-head">
                  <h2 id="setup-title">{t('setup.title')}</h2>
                  <button className="icon-btn" aria-label={t('a11y.close')} onClick={p.onSetupClose}>
                    <Icon name="x" size={20} />
                  </button>
                </div>
                <SetupStep done={!p.setup.cards} icon="credit-card" title={t('setup.cards')} text={t('setup.cardsHint')} logos={['hdfc', 'sbi', 'icici', 'gpay', 'phonepe']} onClick={p.onCards} />
                <SetupStep done={!p.setup.place} icon="map-pin" title={t('setup.place')} text={t('setup.placeHint')} logos={['zepto', 'blinkit', 'instamart', 'bigbasket', 'jiomart']} onClick={p.onPlace} />
              </section>
            )}

            {p.drops.length > 0 && (
              <section className="section">
                <div className="section-head">
                  <h2>{t('home.drops')}</h2>
                </div>
                <div className="drops">
                  {p.drops.slice(0, 6).map(({ item, now: price, diff }) => (
                    <button key={item.id} className="drop" onClick={() => p.onWatched(item.id)}>
                      <Thumb src={item.image} size={60} />
                      <span className="txt">
                        <span className="clip2">{item.title}</span>
                        <span className="drop-price">
                          <b className="num">{rupees(price)}</b>
                          <span className="tag save">
                            <Icon name="trend-down-bold" size={13} />
                            {rupees(-diff)}
                          </span>
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {p.recent.length > 0 && (
              <section className="section">
                <div className="section-head">
                  <h2>{t('home.recent')}</h2>
                  {p.recent.length > RECENT_SHOWN && (
                    <button className="textbtn" onClick={p.onSearch}>
                      {t('home.all')}
                    </button>
                  )}
                </div>
                <div className="group">
                  {p.recent.slice(0, RECENT_SHOWN).map((r) => (
                    <button key={recentKey(r)} className="item recent" onClick={() => p.onRecent(r)}>
                      {r.image ? (
                        <Thumb src={r.image} size={52} />
                      ) : (
                        <span className="recent-icon">
                          <Icon name="clock-counter-clockwise" size={24} />
                        </span>
                      )}
                      <span className="txt">
                        <span className="ttl clip2">{r.label}</span>
                        {r.price && r.site ? (
                          <span className="sub recent-price">
                            <Logo id={r.site} name={shopName(r.site)} size={18} />
                            <b className="num">{rupees(r.price)}</b>
                            {r.at && <span>{ago(r.at, t, now)}</span>}
                          </span>
                        ) : null}
                      </span>
                      <Icon name="caret-right-bold" size={16} className="go" />
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="section">
              <div className="section-head">
                <h2>{t('home.browse')}</h2>
              </div>
              <div className="cats">
                {CATEGORIES.map((c) => (
                  <button key={c.id} className="cat" onClick={() => setCat(c.id)}>
                    <img src={ART[c.art]} alt="" width={54} height={54} />
                    <span>{t(`cat.${c.id}`)}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="section how">
              <div className="section-head">
                <h2>{t('how.title')}</h2>
              </div>
              <HowItWorks canScan={p.canScan} />
            </section>
          </div>
        )}
      </div>
      {cat && <CategorySheet id={cat} shops={p.shops} onClose={() => setCat(undefined)} onQuery={p.onQuery} />}
    </>
  );
}

function SetupStep({ done, icon, title, text, logos, onClick }: { done: boolean; icon: IconName; title: string; text: string; logos: string[]; onClick: () => void }) {
  return (
    <button className={`step ${done ? 'done' : ''}`} onClick={onClick}>
      <span className="step-icon">
        <Icon name={done ? 'check-bold' : icon} size={22} />
      </span>
      <span className="txt">
        <b>{title}</b>
        <span>{text}</span>
        {!done && (
          <span className="logos">
            {logos.map((id) => (
              <Logo key={id} id={id} size={24} />
            ))}
          </span>
        )}
      </span>
      {!done && <Icon name="caret-right-bold" size={16} />}
    </button>
  );
}

/** Three steps, in pictures. Also in Settings → How it works. */
export function HowItWorks({ canScan }: { canScan: boolean }) {
  const t = useT();
  const steps: { icon: IconName; text: string }[] = [
    { icon: 'paper-plane-tilt', text: t('how.1') },
    { icon: 'storefront', text: t('how.2') },
    { icon: 'credit-card', text: t('how.3') },
    ...(canScan ? [{ icon: 'barcode' as const, text: t('how.4') }] : []),
  ];
  return (
    <ol className="how-list">
      {steps.map((s) => (
        <li key={s.icon}>
          <span className="how-icon">
            <Icon name={s.icon} size={22} />
          </span>
          <span>
            <Rich text={s.text} />
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Popular searches of a category, and which shops will be asked. */
function CategorySheet({ id, shops, onClose, onQuery }: { id: CategoryId; shops: SiteConfig[]; onClose: () => void; onQuery: (q: string) => void }) {
  const t = useT();
  const c = CATEGORIES.find((x) => x.id === id)!;
  const asked = shops.filter((s) => !s.brands?.length && s.categories.includes(c.cat));
  return (
    <Sheet title={t(`cat.${id}`)} sub={t('home.catShops', { n: asked.length })} onClose={onClose}>
      {(close) => (
        <>
          <div className="logos wrap">
            {asked.map((s) => (
              <Logo key={s.id} id={s.id} name={s.name} size={32} label />
            ))}
          </div>
          <h3 className="group-title">{t('home.popular')}</h3>
          <div className="group">
            {c.items.map((q) => (
              <button
                key={q}
                className="item"
                onClick={() => {
                  close();
                  onQuery(q);
                }}
              >
                <Icon name="magnifying-glass" size={20} />
                <span className="txt">{q}</span>
                <Icon name="caret-right-bold" size={16} className="go" />
              </button>
            ))}
          </div>
        </>
      )}
    </Sheet>
  );
}
