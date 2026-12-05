import { type Instruction, type TransactionSigner, isAddress } from '@solana/kit';
import { useEffect, useState } from 'react';
import { buildInitHolderConfig, buildUpdateHolderConfig, fetchHolderConfig, type HolderConfigView } from '../chain';
import { client } from '../client';
import { COINFLIP_FEE_BPS, HOLDER_PERKS, HOUSE_WALLET } from '../config';

type Run = (label: string, build: () => Promise<Instruction> | Instruction, success: string) => Promise<boolean>;

const WILD_DECIMALS = 6;
const toRaw = (whole: string) => {
  const n = Number(whole.replace(/[,_\s]/g, ''));
  return Number.isFinite(n) && n >= 0 ? BigInt(Math.round(n * 10 ** WILD_DECIMALS)) : null;
};
const toWhole = (raw: bigint) => (Number(raw) / 10 ** WILD_DECIMALS).toLocaleString('en-US', { maximumFractionDigits: 6 });

/**
 * Admin card: the on-chain $WILD holder fee. Holders with at least `min` $WILD pay `fee` when they win.
 * The keeper wallet (the house bot) keeps `min` at HOLDER_PERKS.minWild whole tokens.
 */
export function HolderFeeAdmin({ admin, run }: { admin: TransactionSigner; run: Run }) {
  const [cfg, setCfg] = useState<HolderConfigView | null | undefined>(undefined);
  const [mint, setMint] = useState('');
  const [min, setMin] = useState(String(HOLDER_PERKS.minWild));
  const [fee, setFee] = useState(String(Number(HOLDER_PERKS.feeBps)));
  const [keeper, setKeeper] = useState<string>(HOUSE_WALLET);
  const [enabled, setEnabled] = useState(false);

  const load = async () => {
    const c = await fetchHolderConfig(client.rpc, { fresh: true });
    setCfg(c);
    if (c) {
      setMint(c.wildMint);
      setMin(toWhole(c.minAmount));
      setFee(String(c.feeBps));
      setKeeper(c.keeper);
      setEnabled(c.enabled);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const raw = toRaw(min);
  const feeN = Number(fee);
  const ok = isAddress(mint.trim()) && isAddress(keeper.trim()) && raw !== null && Number.isInteger(feeN) && feeN >= 0 && feeN <= Number(COINFLIP_FEE_BPS);
  const args = () => ({
    wildMint: mint.trim() as never,
    minAmount: raw ?? 0n,
    feeBps: feeN,
    keeper: keeper.trim() as never,
    enabled,
  });
  const save = async () => {
    const done = cfg
      ? await run('holder', () => buildUpdateHolderConfig(admin, args()), 'Holder fee settings saved.')
      : await run('holder', () => buildInitHolderConfig(admin, args()), 'Holder fee set up.');
    if (done) await load();
  };

  return (
    <section className="panel adm-card hf-admin">
      <h2>$WILD holder fee</h2>
      <p className="adm-muted">
        Winners holding at least the minimum pay {feeN / 100 || '?'}% instead of {Number(COINFLIP_FEE_BPS) / 100}%. The keeper (house bot) keeps the minimum at
        {HOLDER_PERKS.minWild.toLocaleString('en-US')} $WILD.
      </p>
      <div className="hf-status">
        {cfg === undefined ? 'Reading…' : cfg === null ? 'Not set up on-chain yet.' : cfg.enabled ? '● Live on-chain' : '○ Set up, switched off'}
      </div>
      <label>
        $WILD mint
        <input value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Mint address (use a devnet test mint for now)" spellCheck={false} />
      </label>
      <label>
        Minimum (whole $WILD)
        <input value={min} onChange={(e) => setMin(e.target.value)} placeholder={`e.g. ${HOLDER_PERKS.minWild}`} inputMode="decimal" />
      </label>
      <label>
        Holder fee (basis points, 250 = 2.5%)
        <input value={fee} onChange={(e) => setFee(e.target.value)} inputMode="numeric" />
      </label>
      <label>
        Keeper wallet
        <input value={keeper} onChange={(e) => setKeeper(e.target.value)} spellCheck={false} />
      </label>
      <label className="hf-check">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Holder fee on
      </label>
      <button className="primary-btn" disabled={!ok} onClick={save}>
        {cfg ? 'Save settings' : 'Set up on-chain'}
      </button>
    </section>
  );
}
