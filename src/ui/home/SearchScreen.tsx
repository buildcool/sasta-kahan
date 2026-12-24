import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { extractUrl } from '../../core/engine.ts';
import { fetchText } from '../../core/fetcher.ts';
import { withLimit } from '../../core/limit.ts';
import { useT } from '../../i18n.ts';
import { recentKey, type Recent } from '../../storage.ts';
import { shortUrl } from '../format.ts';
import { Icon } from '../parts/Icon.tsx';
import { useLayer } from '../parts/layers.ts';
import { Thumb } from '../parts/Thumb.tsx';
import { CATEGORIES } from './categories.ts';

interface Props {
  /** Text to start with (the search on screen, to change it). */
  start: string;
  recent: Recent[];
  /** Ask Amazon for suggestions while typing (setting). */
  suggestions: boolean;
  canScan: boolean;
  onSubmit: (text: string) => void;
  onRecent: (r: Recent) => void;
  onForget: (r: Recent) => void;
  onForgetAll: () => void;
  onScan: () => void;
  /** The copied text, when the user asks for it. */
  onPaste: () => Promise<string | undefined>;
  onClose: () => void;
}

const SUGGEST_URL = 'https://www.amazon.in/suggestions?limit=8&alias=aps&mid=A21TJRUUN4KGV&prefix=';

/** One popular search per category, for an empty search box. */
const POPULAR = CATEGORIES.map((c) => c.items[0]);

export function SearchScreen({ start, recent, suggestions, canScan, onSubmit, onRecent, onForget, onForgetAll, onScan, onPaste, onClose }: Props) {
  const t = useT();
  const [text, setText] = useState(start);
  const [remote, setRemote] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  useLayer(onClose);

  // Runs inside the tap that opened this screen, so Android shows the keyboard.
  useLayoutEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const q = text.trim();
  const isLink = !!extractUrl(q);
  useEffect(() => {
    if (!suggestions || q.length < 2 || isLink) return setRemote([]);
    let old = false;
    const timer = setTimeout(async () => {
      try {
        const res = await withLimit(fetchText({ url: SUGGEST_URL + encodeURIComponent(q), method: 'GET', headers: { Accept: 'application/json' } }), 6000);
        if (!old && res.status === 200) setRemote(((JSON.parse(res.body) as { suggestions?: { value: string }[] }).suggestions ?? []).map((s) => s.value));
      } catch {
        // offline or slow: the recent searches below still help
      }
    }, 220);
    return () => {
      old = true;
      clearTimeout(timer);
    };
  }, [q, isLink, suggestions]);

  const submit = (value: string) => {
    if (!value.trim()) return input.current?.focus();
    input.current?.blur(); // closes the keyboard
    onSubmit(value.trim());
  };
  const paste = async () => {
    const copied = (await onPaste())?.trim();
    if (!copied) return input.current?.focus();
    if (extractUrl(copied)) submit(copied);
    else {
      setText(copied.slice(0, 200));
      input.current?.focus();
    }
  };

  const mine = q && !isLink ? recent.filter((r) => r.label.toLowerCase().includes(q.toLowerCase())).slice(0, 3) : [];
  const words = remote.filter((s) => s.toLowerCase() !== q.toLowerCase() && !mine.some((r) => r.label.toLowerCase() === s.toLowerCase()));

  return (
    <div className="screen page find" role="dialog" aria-label={t('find.title')}>
      <form
        className="find-top"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
        }}
      >
        <button type="button" className="icon-btn" aria-label={t('a11y.back')} onClick={onClose}>
          <Icon name="arrow-left" />
        </button>
        <div className="field">
          <input
            ref={input}
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('home.search')}
            aria-label={t('home.search')}
            enterKeyHint="search"
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
          {text && (
            <button
              type="button"
              className="field-x"
              aria-label={t('find.clear')}
              onClick={() => {
                setText('');
                input.current?.focus();
              }}
            >
              <Icon name="x-circle-fill" size={22} />
            </button>
          )}
        </div>
        <button className="find-go" aria-label={t('find.go')} disabled={!q}>
          <Icon name="magnifying-glass-bold" size={22} />
        </button>
      </form>

      <div className="scroll">
        <div className="body">
          {isLink && (
            <button className="item find-row" onClick={() => submit(text)}>
              <Icon name="link" size={22} />
              <span className="txt">
                <span className="ttl">{t('find.link')}</span>
                <span className="sub clip1">{shortUrl(extractUrl(q)!)}</span>
              </span>
              <Icon name="caret-right-bold" size={16} className="go" />
            </button>
          )}

          {q && !isLink && (
            <>
              {mine.map((r) => (
                <button key={recentKey(r)} className="item find-row" onClick={() => onRecent(r)}>
                  <Icon name="clock-counter-clockwise" size={22} />
                  <span className="txt clip2">{r.label}</span>
                </button>
              ))}
              {words.map((s) => (
                <div key={s} className="find-word">
                  <button className="item find-row" onClick={() => submit(s)}>
                    <Icon name="magnifying-glass" size={22} />
                    <span className="txt">{s}</span>
                  </button>
                  <button
                    className="icon-btn fill"
                    aria-label={t('find.fill', { text: s })}
                    onClick={() => {
                      setText(`${s} `);
                      input.current?.focus();
                    }}
                  >
                    <Icon name="arrow-up-right-bold" size={18} />
                  </button>
                </div>
              ))}
              <button className="item find-row" onClick={() => submit(text)}>
                <Icon name="magnifying-glass-bold" size={22} />
                <span className="txt">
                  <b>{t('find.this', { text: q })}</b>
                </span>
              </button>
            </>
          )}

          {!q && (
            <>
              <div className="find-ways">
                <button onClick={paste}>
                  <Icon name="link" size={24} />
                  <span>{t('find.paste')}</span>
                </button>
                {canScan && (
                  <button onClick={onScan}>
                    <Icon name="barcode" size={26} />
                    <span>{t('find.scan')}</span>
                  </button>
                )}
              </div>

              {recent.length > 0 && (
                <section className="section">
                  <div className="section-head">
                    <h2>{t('home.recent')}</h2>
                    <button className="textbtn" onClick={onForgetAll}>
                      {t('find.forgetAll')}
                    </button>
                  </div>
                  {recent.map((r) => (
                    <div key={recentKey(r)} className="find-word">
                      <button className="item find-row" onClick={() => onRecent(r)}>
                        {r.image ? <Thumb src={r.image} size={40} /> : <Icon name="clock-counter-clockwise" size={22} />}
                        <span className="txt clip2">{r.label}</span>
                      </button>
                      <button className="icon-btn" aria-label={t('find.forget', { text: r.label })} onClick={() => onForget(r)}>
                        <Icon name="x" size={18} />
                      </button>
                    </div>
                  ))}
                </section>
              )}

              <section className="section">
                <div className="section-head">
                  <h2>{t('home.popular')}</h2>
                </div>
                <div className="chips wrap">
                  {POPULAR.map((s) => (
                    <button key={s} className="chip" onClick={() => submit(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
