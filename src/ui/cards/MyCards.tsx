import { useEffect, useRef, useState } from 'react';
import type { Membership } from '../../core/config.ts';
import { BANKS, COBRANDS, PAY_APPS } from '../../core/offers.ts';
import type { UserCard, Wallet } from '../../core/types.ts';
import { useT } from '../../i18n.ts';
import { shortDate } from '../format.ts';
import { SwitchItem } from '../parts/controls.tsx';
import { Icon } from '../parts/Icon.tsx';
import { Logo } from '../parts/Logo.tsx';
import { Sheet } from '../parts/Sheet.tsx';
import { useSnack } from '../parts/snack.tsx';
import { cardKey, cobrandCard, cobrandLogo, hasCard, toggleApp, toggleCard, toggleMembership } from './wallet.ts';

interface Props {
  wallet: Wallet;
  memberships: Membership[];
  offersUpdated?: string;
  onChange: (w: Wallet) => void;
  /** Opened on top of a comparison: a back arrow instead of the tab's big title. */
  onBack?: () => void;
}

const BANKS_SHOWN = 11;
/** Colour of each drawn card, by its place in the list; the logo says which bank it is. */
const TINTS = 6;

export function MyCards({ wallet, memberships, offersUpdated, onChange, onBack }: Props) {
  const t = useT();
  const snack = useSnack();
  const [find, setFind] = useState('');
  const [allBanks, setAllBanks] = useState(false);
  const [bank, setBank] = useState<string>();
  const latest = useRef(wallet);
  useEffect(() => void (latest.current = wallet), [wallet]);
  const q = find.trim().toLowerCase();
  const matching = q ? BANKS.filter((b) => b.name.toLowerCase().includes(q) || b.id.includes(q)) : BANKS;
  const banks = q || allBanks ? matching : matching.slice(0, BANKS_SHOWN);
  const bankName = (id: string) => BANKS.find((b) => b.id === id)?.name ?? id.toUpperCase();
  const cardName = (c: UserCard) => (c.card ? (COBRANDS.find((x) => x.id === c.card)?.name ?? c.card) : bankName(c.bank));

  const remove = (c: UserCard) => {
    onChange(toggleCard(wallet, c));
    // Undo puts back this card only: other changes made meanwhile stay.
    snack(t('cards.removed', { name: cardName(c) }), { label: t('do.undo'), run: () => void (hasCard(latest.current, c) || onChange(toggleCard(latest.current, c))) });
  };

  return (
    <>
      {onBack && (
        <div className="bar">
          <button className="icon-btn" aria-label={t('a11y.back')} onClick={onBack}>
            <Icon name="arrow-left" />
          </button>
          <span className="bar-title">{t('tab.cards')}</span>
        </div>
      )}
      <div className="scroll">
        {!onBack && (
          <header className="head">
            <h1>{t('tab.cards')}</h1>
          </header>
        )}
        <div className="body">
          <p className="safe-note">
            <Icon name="shield-check" size={22} />
            <span>{t('cards.safe')}</span>
          </p>

          {wallet.cards.length > 0 ? (
            <div className="deck">
              {wallet.cards.map((c, i) => (
                <div key={cardKey(c)} className="deck-card">
                  <button className={`bank-card tint-${i % TINTS}`} aria-haspopup="dialog" onClick={() => setBank(c.bank)}>
                    <Logo id={c.card ? cobrandLogo(c.card) : c.bank} name={cardName(c)} size={34} />
                    <b className="clip2">{cardName(c)}</b>
                    <span>{t(c.type === 'credit' ? 'cards.credit' : 'cards.debit')}</span>
                  </button>
                  <button className="bank-card-x" onClick={() => remove(c)} aria-label={t('cards.remove', { name: cardName(c) })}>
                    <Icon name="x-bold" size={12} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="deck empty-deck">
              <span className="bank-card ghost-card">
                <Icon name="credit-card" size={28} />
                <b>{t('cards.none')}</b>
                <span>{t('cards.noneText')}</span>
              </span>
            </div>
          )}

          <section className="section">
            <div className="section-head">
              <h2>{t('cards.banks')}</h2>
            </div>
            <label className="field">
              <Icon name="magnifying-glass" size={20} />
              <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t('cards.find')} enterKeyHint="search" autoComplete="off" />
              {find && (
                <button type="button" className="field-x" aria-label={t('find.clear')} onClick={() => setFind('')}>
                  <Icon name="x-circle-fill" size={22} />
                </button>
              )}
            </label>
            <div className="tiles">
              {banks.map((b) => {
                const n = wallet.cards.filter((c) => c.bank === b.id).length;
                return <Tile key={b.id} logo={b.id} name={b.name} on={n > 0} onClick={() => setBank(b.id)} opens />;
              })}
              {!q && !allBanks && (
                <button className="tile" onClick={() => setAllBanks(true)}>
                  <span className="tile-more">+{BANKS.length - BANKS_SHOWN}</span>
                  <span>{t('cards.allBanks')}</span>
                </button>
              )}
            </div>
            {!banks.length && <p className="muted small">{t('cards.noBank')}</p>}
          </section>

          <section className="section">
            <div className="section-head">
              <h2>{t('cards.shopping')}</h2>
            </div>
            <div className="picks">
              {COBRANDS.map((c) => {
                const on = hasCard(wallet, cobrandCard(c.id));
                return (
                  <button key={c.id} className={`pick ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onChange(toggleCard(wallet, cobrandCard(c.id)))}>
                    <Logo id={cobrandLogo(c.id)} name={c.name} size={32} />
                    <span>{c.name}</span>
                    {on && <Icon name="check-circle-fill" size={20} />}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="section">
            <div className="section-head">
              <h2>{t('cards.apps')}</h2>
            </div>
            <p className="muted small sub-head">{t('cards.appsText')}</p>
            <div className="tiles">
              {PAY_APPS.map((a) => (
                <Tile key={a.id} logo={a.id} name={a.name} on={wallet.apps.includes(a.id)} onClick={() => onChange(toggleApp(wallet, a.id))} />
              ))}
            </div>
            <div className="group rupay">
              <SwitchItem lead={<Logo id="rupay" name="RuPay" size={38} />} title={t('cards.rupay')} sub={t('cards.rupayText')} on={wallet.apps.includes('rupay')} onChange={() => onChange(toggleApp(wallet, 'rupay'))} />
            </div>
          </section>

          {memberships.length > 0 && (
            <section className="section">
              <div className="section-head">
                <h2>{t('cards.member')}</h2>
              </div>
              <div className="group">
                {memberships.map((m) => (
                  <SwitchItem
                    key={m.id}
                    lead={<Logo id={m.id === 'neupass' ? 'neupass' : m.site} name={m.name} size={38} />}
                    title={m.name}
                    on={wallet.memberships.includes(m.id)}
                    onChange={() => onChange(toggleMembership(wallet, m.id))}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="section">
            <div className="group">
              <SwitchItem icon="gift" title={t('cards.newUser')} sub={t('cards.newUserText')} on={wallet.newUser} onChange={(newUser) => onChange({ ...wallet, newUser })} />
            </div>
          </section>
          {offersUpdated && <p className="fine">{t('cards.checked', { date: shortDate(offersUpdated) })}</p>}
        </div>
      </div>
      {bank && <BankSheet id={bank} name={bankName(bank)} wallet={wallet} onChange={onChange} onClose={() => setBank(undefined)} />}
    </>
  );
}

function Tile({ logo, name, on, onClick, opens }: { logo: string; name: string; on: boolean; onClick: () => void; opens?: boolean }) {
  return (
    <button className={`tile ${on ? 'on' : ''}`} aria-pressed={opens ? undefined : on} aria-haspopup={opens ? 'dialog' : undefined} onClick={onClick}>
      <span className="tile-logo">
        <Logo id={logo} name={name} size={50} />
        {on && (
          <span className="tile-on">
            <Icon name="check-bold" size={12} />
          </span>
        )}
      </span>
      <span>{name}</span>
    </button>
  );
}

/** Which cards of this bank: credit, debit, and the shops' own cards it issues. */
function BankSheet({ id, name, wallet, onChange, onClose }: { id: string; name: string; wallet: Wallet; onChange: (w: Wallet) => void; onClose: () => void }) {
  const t = useT();
  const own = COBRANDS.filter((c) => c.bank === id);
  const row = (c: UserCard, title: string, logo: string) => (
    <SwitchItem key={cardKey(c)} lead={<Logo id={logo} name={title} size={34} />} title={title} on={hasCard(wallet, c)} onChange={() => onChange(toggleCard(wallet, c))} />
  );
  return (
    <Sheet title={name} sub={t('cards.which')} onClose={onClose}>
      {(close) => (
        <>
          <div className="group">
            {row({ bank: id, type: 'credit' }, t('cards.credit'), id)}
            {row({ bank: id, type: 'debit' }, t('cards.debit'), id)}
            {own.map((c) => row(cobrandCard(c.id), c.name, cobrandLogo(c.id)))}
          </div>
          <button className="btn wide sheet-done" onClick={close}>
            {t('do.done')}
          </button>
        </>
      )}
    </Sheet>
  );
}
