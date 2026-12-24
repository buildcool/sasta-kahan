import { useState } from 'react';
import MIT_TEXT from '../../assets/licences/MIT.txt?raw';
import OFL_TEXT from '../../assets/fonts/OFL.txt?raw';
import type { UserLocation } from '../../core/location.ts';
import type { SiteConfig } from '../../core/types.ts';
import { LANGS, defaultLang, useT, type Key } from '../../i18n.ts';
import { clearCookies, openLogin, openUrl, shareText } from '../../native.ts';
import { exportBackup, importBackup, type Settings as Saved } from '../../storage.ts';
import { checkForUpdate, type Update } from '../../update.ts';
import { HowItWorks } from '../home/Home.tsx';
import { Item, Segmented, SwitchItem } from '../parts/controls.tsx';
import { Icon, type IconName } from '../parts/Icon.tsx';
import { Logo } from '../parts/Logo.tsx';
import { Mark } from '../parts/Mark.tsx';
import { Sheet } from '../parts/Sheet.tsx';
import { useSnack } from '../parts/snack.tsx';

/** Shops you can log in to inside the app (beta). Home page when the login page has no stable URL. */
const LOGIN_SITES = [
  { id: 'amazon', name: 'Amazon', url: 'https://www.amazon.in/gp/css/homepage.html', site: 'https://www.amazon.in', domain: '.amazon.in' },
  { id: 'flipkart', name: 'Flipkart', url: 'https://www.flipkart.com/account/login', site: 'https://www.flipkart.com', domain: '.flipkart.com' },
  { id: 'myntra', name: 'Myntra', url: 'https://www.myntra.com/login', site: 'https://www.myntra.com', domain: '.myntra.com' },
  { id: 'nykaa', name: 'Nykaa', url: 'https://www.nykaa.com/', site: 'https://www.nykaa.com', domain: '.nykaa.com' },
  { id: 'ajio', name: 'Ajio', url: 'https://www.ajio.com/', site: 'https://www.ajio.com', domain: '.ajio.com' },
  { id: 'tatacliq', name: 'Tata CLiQ', url: 'https://www.tatacliq.com/', site: 'https://www.tatacliq.com', domain: '.tatacliq.com' },
];

const REPO = import.meta.env.VITE_CONFIG_REPO as string | undefined;

/** A new value, or a change to the latest one (for after an await). */
export type ChangeSettings = (s: Partial<Saved> | ((latest: Saved) => Partial<Saved>)) => void;

export interface SettingsProps {
  settings: Saved;
  onSettings: ChangeSettings;
  version: { version: string; build: number };
  shops: SiteConfig[];
  place?: UserLocation;
  canScan: boolean;
  onPlace: () => void;
  /** Everything was read back from a backup. */
  onRestored: () => void;
}

type Page = 'lang' | 'logins' | 'backup' | 'privacy' | 'how' | 'shops' | 'credits';

export function Settings({ settings, onSettings, version, shops, place, canScan, onPlace, onRestored }: SettingsProps) {
  const t = useT();
  const [page, setPage] = useState<Page>();
  const [update, setUpdate] = useState<Update | 'checking' | 'latest' | 'failed'>();
  const lang = settings.lang ?? defaultLang();
  const logins = settings.logins ?? [];
  const close = () => setPage(undefined);

  const look = async () => {
    setUpdate('checking');
    setUpdate((await checkForUpdate(version.build, true).then((u) => u ?? 'latest', () => undefined)) ?? 'failed');
  };

  return (
    <>
      <div className="scroll">
        <header className="head">
          <h1>{t('tab.settings')}</h1>
        </header>
        <div className="body">
          <div className="group">
            <Item icon="map-pin" title={t('place.title')} sub={place ? place.label : t('set.placeNone')} onClick={onPlace} />
            <Item icon="translate" title={t('set.lang')} sub={LANGS.find((l) => l.id === lang)?.name} onClick={() => setPage('lang')} />
            <div className="item theme">
              <Icon name="palette" />
              <span className="txt">
                <span className="ttl">{t('set.theme')}</span>
              </span>
              <Segmented
                label={t('set.theme')}
                value={settings.theme ?? 'system'}
                onChange={(theme) => onSettings({ theme })}
                options={[
                  { id: 'system', aria: t('set.themeAuto'), label: <Icon name="device-mobile" size={20} /> },
                  { id: 'light', aria: t('set.themeLight'), label: <Icon name="sun" size={20} /> },
                  { id: 'dark', aria: t('set.themeDark'), label: <Icon name="moon" size={20} /> },
                ]}
              />
            </div>
          </div>

          <h2 className="group-title">{t('set.checks')}</h2>
          <div className="group">
            <SwitchItem icon="bell" title={t('set.background')} sub={t('set.backgroundText')} on={settings.background} onChange={(background) => onSettings({ background })} />
            <SwitchItem icon="globe-simple" title={t('set.browser')} sub={t('set.browserText')} on={settings.quickBrowser} onChange={(quickBrowser) => onSettings({ quickBrowser })} />
            <Item icon="sign-in" title={t('set.logins')} sub={logins.length ? t('set.loginsOn', { n: logins.length }) : t('set.loginsText')} onClick={() => setPage('logins')} />
          </div>

          <h2 className="group-title">{t('set.search')}</h2>
          <div className="group">
            <SwitchItem icon="clipboard-text" title={t('set.clip')} sub={t('set.clipText')} on={settings.clipboard} onChange={(clipboard) => onSettings({ clipboard })} />
            <SwitchItem icon="list-magnifying-glass" title={t('set.suggest')} sub={t('set.suggestText')} on={settings.suggestions} onChange={(suggestions) => onSettings({ suggestions })} />
          </div>

          <h2 className="group-title">{t('set.data')}</h2>
          <div className="group">
            <Item icon="floppy-disk" title={t('set.backup')} sub={t('set.backupText')} onClick={() => setPage('backup')} />
            <Item icon="shield-check" title={t('set.privacy')} sub={t('set.privacyText')} onClick={() => setPage('privacy')} />
          </div>

          <h2 className="group-title">{t('set.about')}</h2>
          <div className="group">
            <Item icon="question" title={t('how.title')} onClick={() => setPage('how')} />
            <Item icon="storefront" title={t('set.shops', { n: shops.length })} onClick={() => setPage('shops')} />
            {REPO && <Item icon="flag" title={t('set.report')} onClick={() => openUrl(`https://github.com/${REPO}/issues/new`)} />}
            <Item icon="copyright" title={t('set.credits')} onClick={() => setPage('credits')} />
            {typeof update === 'object' ? (
              <Item icon="download-simple" title={t('home.update', { v: update.version })} end={<span className="btn sm">{t('home.updateGet')}</span>} onClick={() => openUrl(update.url)} />
            ) : (
              <Item
                icon="arrow-clockwise"
                title={t('set.version', { v: version.version })}
                sub={t(update === 'checking' ? 'set.updateChecking' : update === 'latest' ? 'set.updateLatest' : update === 'failed' ? 'set.updateFailed' : 'set.update')}
                end={update === 'checking' ? <span className="spin" /> : undefined}
                onClick={look}
              />
            )}
          </div>
          <p className="sign">
            <Mark size={26} />
            SastaKahan
          </p>
        </div>
      </div>

      {page === 'lang' && (
        <Sheet title={t('set.lang')} onClose={close}>
          {(done) => (
            <div className="group" role="radiogroup" aria-label={t('set.lang')}>
              {LANGS.map((l) => (
                <button
                  key={l.id}
                  className="item"
                  role="radio"
                  aria-checked={l.id === lang}
                  onClick={() => {
                    onSettings({ lang: l.id });
                    done();
                  }}
                >
                  <span className="txt ttl">{l.name}</span>
                  {l.id === lang && <Icon name="check-bold" size={20} />}
                </button>
              ))}
            </div>
          )}
        </Sheet>
      )}
      {page === 'logins' && (
        <Sheet title={t('set.logins')} sub={t('set.loginsLong')} onClose={close}>
          <Logins logins={logins} onSettings={onSettings} />
        </Sheet>
      )}
      {page === 'backup' && (
        <Sheet title={t('set.backup')} sub={t('set.backupLong')} onClose={close}>
          <Backup onRestored={onRestored} />
        </Sheet>
      )}
      {page === 'privacy' && (
        <Sheet title={t('set.privacy')} onClose={close}>
          <Privacy />
        </Sheet>
      )}
      {page === 'how' && (
        <Sheet title={t('how.title')} onClose={close}>
          <HowItWorks canScan={canScan} />
        </Sheet>
      )}
      {page === 'shops' && (
        <Sheet title={t('set.shops', { n: shops.length })} onClose={close}>
          <ShopList shops={shops} />
        </Sheet>
      )}
      {page === 'credits' && (
        <Sheet title={t('set.credits')} onClose={close}>
          <Credits />
        </Sheet>
      )}
    </>
  );
}

export function Logins({ logins, onSettings }: { logins: string[]; onSettings: ChangeSettings }) {
  const t = useT();
  return (
    <>
      <p className="notice warn login-risk">
        <Icon name="warning-fill" size={18} />
        <span className="txt">{t('set.loginsRisk')}</span>
      </p>
      <div className="group">
        {LOGIN_SITES.map((s) => {
          const on = logins.includes(s.id);
          return (
            <div key={s.id} className="item">
              <Logo id={s.id} name={s.name} size={38} />
              <span className="txt">
                <span className="ttl">{s.name}</span>
                {on && <span className="sub">{t('set.loginOn')}</span>}
              </span>
              <button
                className="btn soft sm"
                onClick={async () => {
                  if (on) {
                    await clearCookies(s.site, s.domain);
                    onSettings((cur) => ({ logins: (cur.logins ?? []).filter((x) => x !== s.id) }));
                  } else {
                    await openLogin(s.url, s.name, t('do.done'));
                    // The login screen can take a while: add to the settings as they are now.
                    onSettings((cur) => ({ logins: [...new Set([...(cur.logins ?? []), s.id])] }));
                  }
                }}
              >
                {t(on ? 'set.logout' : 'set.login')}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}

export function Backup({ onRestored }: { onRestored: () => void }) {
  const t = useT();
  const snack = useSnack();
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<string>();
  return (
    <>
      <button
        className="btn wide"
        onClick={async () => {
          if ((await shareText(await exportBackup()).catch(() => undefined)) === 'copied') snack(t('do.copied'));
        }}
      >
        <Icon name="share-network" size={20} />
        {t('set.backupSave')}
      </button>
      <h3 className="group-title">{t('set.restore')}</h3>
      <textarea className="area" rows={3} placeholder={t('set.restorePaste')} aria-label={t('set.restorePaste')} value={text} onChange={(e) => setText(e.target.value)} />
      <button
        className="btn soft wide restore"
        disabled={!text.trim()}
        onClick={async () => {
          try {
            const n = await importBackup(text);
            setMsg(undefined);
            setText('');
            onRestored();
            snack(t('set.restored', { n }));
          } catch {
            setMsg(t('set.restoreBad'));
          }
        }}
      >
        {t('set.restoreDo')}
      </button>
      {msg && (
        <p className="notice warn" role="alert">
          <Icon name="warning-fill" size={18} />
          <span className="txt">{msg}</span>
        </p>
      )}
    </>
  );
}

const PRIVACY: { icon: IconName; key: Key }[] = [
  { icon: 'key', key: 'privacy.1' },
  { icon: 'prohibit', key: 'privacy.2' },
  { icon: 'device-mobile', key: 'privacy.3' },
  { icon: 'globe-simple', key: 'privacy.4' },
  { icon: 'storefront', key: 'privacy.5' },
];

export function Privacy() {
  const t = useT();
  return (
    <ul className="how-list">
      {PRIVACY.map((x) => (
        <li key={x.key}>
          <span className="how-icon">
            <Icon name={x.icon} size={22} />
          </span>
          <span>{t(x.key)}</span>
        </li>
      ))}
    </ul>
  );
}

function ShopList({ shops }: { shops: SiteConfig[] }) {
  const t = useT();
  const groups: { title: string; list: SiteConfig[] }[] = [
    { title: t('shops.quick'), list: shops.filter((s) => s.quick || s.location) },
    { title: t('shops.online'), list: shops.filter((s) => !s.quick && !s.location && !s.brands?.length && s.fetch !== false) },
    { title: t('shops.brand'), list: shops.filter((s) => s.brands?.length) },
    { title: t('shops.self'), list: shops.filter((s) => s.fetch === false && !s.quick) },
  ];
  return (
    <>
      {groups
        .filter((g) => g.list.length)
        .map((g) => (
          <div key={g.title} tabIndex={0}>
            <h3 className="group-title">{g.title}</h3>
            <div className="wait-grid still">
              {g.list.map((s) => (
                <span key={s.id}>
                  <Logo id={s.id} name={s.name} size={46} />
                  <span>{s.name}</span>
                </span>
              ))}
            </div>
          </div>
        ))}
    </>
  );
}

/** What we use from others, under which licence, and the licence texts themselves (both licences ask for that). */
export function Credits() {
  const t = useT();
  return (
    <div className="credits">
      <p>{t('credits.app')}</p>
      <p>{t('credits.logos')}</p>
      <h3 className="group-title">{t('credits.used')}</h3>
      <ul>
        {[
          ['Anek (Ek Type)', 'SIL Open Font License 1.1', 'https://github.com/EkType/Anek'],
          ['Phosphor Icons', 'MIT', 'https://phosphoricons.com'],
          ['Fluent Emoji (Microsoft)', 'MIT', 'https://github.com/microsoft/fluentui-emoji'],
          ['React', 'MIT', 'https://react.dev'],
          ['Capacitor', 'MIT', 'https://capacitorjs.com'],
        ].map(([name, licence, url]) => (
          <li key={name}>
            <a href={url} target="_blank" rel="noreferrer">
              {name}
            </a>
            <span className="muted"> · {licence}</span>
          </li>
        ))}
      </ul>
      <details>
        <summary>{t('credits.texts')}</summary>
        <pre className="licence">{MIT_TEXT}</pre>
        <pre className="licence">{OFL_TEXT}</pre>
      </details>
    </div>
  );
}
