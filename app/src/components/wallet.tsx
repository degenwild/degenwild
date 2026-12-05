import { type Address } from '@solana/kit';
import { useEffect, useState } from 'react';
import { useConnect, useConnectedWallet, useDisconnect, useWallets, useWalletStatus } from '@solana/kit-plugin-wallet/react';
import { client } from '../client';
import { CLUSTER, HOLDER_PERKS } from '../config';
import { compactWild, short } from '../format';
import { describeError, isUsernameTaken, validateUsername } from '../chain';
import { Modal } from '../components/Modal';
import { Avatar } from './Avatar';

/** Shown while a wallet request is open; Solana transactions expire after roughly a minute. */
/** DegenWild's program only exists on devnet: a wallet left on mainnet can't simulate (Phantom shows "Request blocked"). */
export const DEVNET_WALLET_HINT =
  'DegenWild runs on Solana devnet. In Phantom: Settings → Developer Settings → turn on Testnet Mode → Solana Devnet (other wallets: switch the network to devnet). Or press "Try it free" for a ready-made demo wallet.';

export function WalletWaitPill({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = Math.max(0, 60 - Math.floor((now - since) / 1000));
  return (
    <div className="wallet-wait" role="status">
      <span className="wallet-wait-dot" /> Approve in your wallet · {left > 0 ? `${left}s` : 'expiring…'}
    </div>
  );
}

export function WalletButton(props: { me?: Address; name?: string; demo?: boolean; onOpen: () => void; onAccount: () => void }) {
  const status = useWalletStatus(client);
  if (props.me) {
    return (
      <button className="wallet-btn connected" onClick={props.onAccount} title={props.demo ? 'Demo wallet' : 'Account'}>
        <span className="wallet-avatar" aria-hidden="true"><Avatar address={props.me} size={26} /></span>
        {props.demo && <span className="demo-tag">DEMO</span>}
        {props.name ?? short(props.me)}
      </button>
    );
  }
  return (
    <button className="wallet-btn" onClick={props.onOpen}>
      <span className="wallet-symbol">◈</span>
      {status === 'connecting' || status === 'reconnecting' ? 'Connecting…' : 'Connect Wallet'}
    </button>
  );
}

export function ProfileDialog(props: {
  first: boolean;
  /** Asked again right after the player's first finished game. */
  afterGame?: boolean;
  me: Address;
  current?: string;
  busy: string | null;
  onClose: () => void;
  onSave: (name: string) => void;
  onDelete: () => void;
  /** Set when playing with the in-browser demo wallet. */
  onExitDemo?: () => void;
  /** Mainnet, first 48 h: usernames are not live yet ("in 31 h 12 min" etc.). */
  soon?: string;
}) {
  const [name, setName] = useState(props.current ?? '');
  const [taken, setTaken] = useState<boolean | null>(null);
  const { dispatch: disconnect } = useDisconnect(client);
  const trimmed = name.trim();
  const unchanged = props.current !== undefined && trimmed === props.current;
  const caseOnly = props.current !== undefined && !unchanged && trimmed.toLowerCase() === props.current.toLowerCase();
  const error = trimmed ? (validateUsername(trimmed) ?? (caseOnly ? "Changing only capital letters isn't supported." : null)) : null;
  const saving = props.busy === 'profile';

  // Live availability check, debounced.
  useEffect(() => {
    setTaken(null);
    if (!trimmed || error || unchanged) return;
    const id = window.setTimeout(() => {
      isUsernameTaken(client.rpc, trimmed).then(setTaken, () => setTaken(null));
    }, 350);
    return () => window.clearTimeout(id);
  }, [trimmed, error, unchanged]);

  const canSave = !!trimmed && !error && !unchanged && taken === false && !saving;
  const hint = !trimmed
    ? '3–16 characters: letters, numbers and _'
    : error ?? (unchanged ? 'This is your current name.' : taken === null ? 'Checking…' : taken ? 'Already taken.' : 'Available!');

  return (
    <Modal title={props.afterGame ? 'Nice game! Pick your name' : props.first ? 'Pick your name' : 'Your account'} onClose={props.onClose}>
      <p>
        {props.afterGame
          ? 'Show up on Top Wagers, the jackpot wheel and the live feed with a name instead of your wallet address.'
          : props.first
          ? 'Other players will see this instead of your wallet address.'
          : <>Wallet <code>{short(props.me)}</code></>}
      </p>
      {props.soon ? (
        <p className="username-soon">
          <b>Unique usernames arrive {props.soon}.</b> Until then other players see your wallet address.
        </p>
      ) : (
      <>
      {!props.current && (
        <p className="username-soon">
          Usernames are for <b>$WILD holders</b>: hold {compactWild(HOLDER_PERKS.minWild)} $WILD to claim one. Your name stays yours if you sell later.
        </p>
      )}
      <form
        className="username-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) props.onSave(trimmed);
        }}
      >
        <div className={`amount-input ${error || taken ? 'invalid' : ''}`}>
          <span className="sol-symbol">@</span>
          <input
            autoFocus
            maxLength={16}
            value={name}
            placeholder="DegenLord"
            onChange={(e) => setName(e.target.value.replace(/\s/g, ''))}
            aria-label="Username"
          />
        </div>
        <small className={`username-hint ${error || taken ? 'bad' : taken === false ? 'good' : ''}`}>{hint}</small>
        <button className="primary-btn" type="submit" disabled={!canSave}>
          {saving ? 'Confirm in wallet…' : props.current ? 'Change name' : 'Claim name'}
        </button>
      </form>
      <p className="dialog-muted">
        Stored on-chain. Costs ~0.0025 SOL rent, fully refunded if you delete it. Offensive or impersonating names can be
        removed by DegenWild.
      </p>
      </>
      )}
      <div className="dialog-actions">
        {props.first ? (
          <button className="link-btn" onClick={props.onClose}>Maybe later</button>
        ) : (
          <>
            {props.current && (
              <button className="link-btn" disabled={saving} onClick={props.onDelete}>Delete username</button>
            )}
            {props.onExitDemo ? (
              <button className="link-btn" onClick={props.onExitDemo}>Leave demo (deletes this demo wallet)</button>
            ) : (
              <button className="link-btn" onClick={() => { disconnect(); props.onClose(); }}>Disconnect wallet</button>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

const ADULT_KEY = 'dw-18plus';

export function WalletDialog({ onClose, onDemo }: { onClose: () => void; onDemo?: () => void }) {
  const wallets = useWallets(client);
  const connected = useConnectedWallet(client);
  const { dispatch: connect, isRunning, error } = useConnect(client);
  // 18+ confirmation: required before connecting (remembered on this device once given).
  const [adult, setAdult] = useState(() => {
    try {
      return localStorage.getItem(ADULT_KEY) === '1';
    } catch {
      return false;
    }
  });
  const confirmAdult = (v: boolean) => {
    setAdult(v);
    try {
      if (v) localStorage.setItem(ADULT_KEY, '1');
      else localStorage.removeItem(ADULT_KEY);
    } catch {
      /* storage blocked: ask again next time */
    }
  };
  useEffect(() => {
    if (connected) onClose();
  }, [connected, onClose]);
  return (
    <Modal title="Connect wallet" onClose={onClose}>
      <label className={`age-check ${adult ? 'ok' : ''}`}>
        <input type="checkbox" checked={adult} onChange={(e) => confirmAdult(e.target.checked)} />
        <span>
          <b>I confirm that I am over 18 years of age.</b>
          <small>DegenWild is for adults only. Play responsibly and only stake what you can afford to lose.</small>
        </span>
      </label>
      {onDemo && (
        <div className="demo-offer">
          <button className="primary-btn" onClick={onDemo} disabled={!adult}>Try it free, no wallet needed</button>
          <small>We create a demo wallet in your browser and fill it with free devnet SOL (play money).</small>
        </div>
      )}
      {wallets.length === 0 ? (
        <p>
          No Solana wallet found. Install <a href="https://phantom.com" target="_blank" rel="noreferrer">Phantom</a>,{' '}
          <a href="https://solflare.com" target="_blank" rel="noreferrer">Solflare</a> or{' '}
          <a href="https://backpack.app" target="_blank" rel="noreferrer">Backpack</a> and reload.
          {CLUSTER !== 'mainnet' && ` Make sure it is set to ${CLUSTER}.`}
        </p>
      ) : (
        <div className="wallet-list">
          {wallets.map((w) => (
            <button key={w.name} className="wallet-option" disabled={isRunning || !adult} onClick={() => connect(w)}>
              <img src={w.icon} alt="" width={26} height={26} />
              {w.name}
            </button>
          ))}
        </div>
      )}
      {CLUSTER !== 'mainnet' && wallets.length > 0 && (
        <p className="devnet-hint">
          <b>Using your own wallet?</b> DegenWild runs on Solana <b>devnet</b>. In Phantom: <b>Settings → Developer Settings → Testnet Mode → Solana Devnet</b> (other
          wallets: switch the network to devnet). Otherwise your wallet can't check our transactions and may block them.
        </p>
      )}
      {error != null && <p className="dialog-error">{describeError(error)}</p>}
      <p className="dialog-muted">
        Your wallet asks you to approve every transaction. DegenWild never sees your keys.
      </p>
    </Modal>
  );
}
