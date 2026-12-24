import { useState, type FormEvent } from 'react';
import { isPincode, placeLabel, type UserLocation } from '../../core/location.ts';
import type { SiteConfig } from '../../core/types.ts';
import { findPlaces, placeFromGps } from '../../geo.ts';
import { useT } from '../../i18n.ts';
import { Icon } from '../parts/Icon.tsx';
import { LogoStack } from '../parts/Logo.tsx';
import { Sheet } from '../parts/Sheet.tsx';

interface Props {
  value?: UserLocation;
  /** Shops whose prices depend on the place. */
  shops: SiteConfig[];
  onSave: (loc: UserLocation | undefined) => void;
  onClose: () => void;
}

/** Pick the delivery place: where the phone is, a pincode, or an area's name. */
export function PlaceSheet({ onClose, ...rest }: Props) {
  const t = useT();
  return (
    <Sheet title={t('place.title')} sub={t('place.text')} onClose={onClose}>
      {(close) => <PlacePicker close={close} {...rest} />}
    </Sheet>
  );
}

export function PlacePicker({ value, shops, onSave, close }: Omit<Props, 'onClose'> & { close: () => void }) {
  const t = useT();
  const [text, setText] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState<'gps' | 'find'>();
  const [places, setPlaces] = useState<UserLocation[]>();
  const [msg, setMsg] = useState<string>();

  const choose = (p: UserLocation) => {
    onSave(p);
    setPlaces(undefined);
    setText('');
    // Without a pincode the sheet stays to ask for it: four shops need one.
    if (p.pincode) close();
  };
  const useGps = async () => {
    setBusy('gps');
    setMsg(undefined);
    try {
      choose(await placeFromGps());
    } catch (e) {
      setMsg(t(e instanceof Error && e.message === 'denied' ? 'place.denied' : 'place.gpsFailed'));
    } finally {
      setBusy(undefined);
    }
  };
  const find = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    (document.activeElement as HTMLElement | null)?.blur();
    setBusy('find');
    setMsg(undefined);
    const found = await findPlaces(text);
    setBusy(undefined);
    setPlaces(found);
    if (!found.length) setMsg(t(navigator.onLine === false ? 'fail.offline' : 'place.notFound'));
    else if (found.length === 1) choose(found[0]);
  };
  const addPin = (e: FormEvent) => {
    e.preventDefault();
    if (!value || !isPincode(pin)) return;
    onSave({ ...value, pincode: pin.trim(), label: placeLabel({ ...value, pincode: pin.trim() }) });
    close();
  };

  return (
    <div className="place-picker">
      <LogoStack shops={shops} max={9} size={34} />

      {value && (
        <div className="group place-now">
          <div className="item">
            <Icon name="map-pin-fill" />
            <span className="txt">
              <span className="ttl">{value.label}</span>
              {value.lat == null && <span className="sub">{t('place.pinOnly')}</span>}
            </span>
            <button
              className="textbtn"
              onClick={() => {
                onSave(undefined);
                setPlaces(undefined);
              }}
            >
              {t('do.remove')}
            </button>
          </div>
          {!value.pincode && (
            <form className="place-pin" onSubmit={addPin}>
              <span className="small">{t('place.addPin')}</span>
              <span className="field">
                <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="560034" aria-label={t('place.pin')} />
                <button className="btn sm" disabled={!isPincode(pin)}>
                  {t('do.save')}
                </button>
              </span>
            </form>
          )}
        </div>
      )}

      <button className={`btn wide ${value ? 'soft' : ''}`} onClick={useGps} disabled={!!busy}>
        {busy === 'gps' ? <span className="spin" /> : <Icon name="crosshair" size={20} />}
        {t(busy === 'gps' ? 'place.finding' : 'place.gps')}
      </button>

      <form className="place-find" onSubmit={find}>
        <span className="field">
          <Icon name="magnifying-glass" size={20} />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('place.find')} aria-label={t('place.find')} enterKeyHint="search" autoComplete="postal-code" />
        </span>
        <button className="find-go" disabled={!!busy || !text.trim()} aria-label={t('place.search')}>
          {busy === 'find' ? <span className="spin" /> : <Icon name="magnifying-glass-bold" size={22} />}
        </button>
      </form>
      {msg && (
        <p className="notice warn" role="alert">
          <Icon name="warning-fill" size={18} />
          <span className="txt">{msg}</span>
        </p>
      )}
      {places && places.length > 1 && (
        <div className="group">
          {places.map((p) => (
            <button key={`${p.label}|${p.lat}`} className="item" onClick={() => choose(p)}>
              <Icon name="map-pin" />
              <span className="txt">
                <span className="ttl">{p.label}</span>
                {p.lat == null && <span className="sub">{t('place.pinOnly')}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
      <p className="fine">{t('place.private')}</p>
    </div>
  );
}
