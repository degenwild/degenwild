// #admin → Launch: the on-chain emergency pause (set_paused, platform admin only). Paused = create / join / jackpot
// entry refused by the program and players see the maintenance page; settle, refund, cancel and draws keep working.
import { useEffect, useState } from 'react';
import type { Instruction, TransactionSigner } from '@solana/kit';
import { client } from '../client';
import { buildSetPaused, fetchPaused } from '../chain';

type Run = (label: string, build: () => Promise<Instruction> | Instruction, success: string) => Promise<boolean>;

export function PauseAdmin({ admin, run }: { admin: TransactionSigner; run: Run }) {
  const [paused, setPaused] = useState<boolean | null>(null);
  const load = () => fetchPaused(client.rpc).then(setPaused, () => setPaused(null));
  useEffect(() => {
    void load();
  }, []);

  const flip = async (to: boolean) => {
    const ask = to
      ? 'Pause DegenWild now? New coinflips, joins and jackpot entries are refused on-chain and players see the maintenance page. Payouts, refunds and cancels keep working.'
      : 'Reopen DegenWild? New games are allowed again and the maintenance page goes away (within 30 s).';
    if (!window.confirm(ask)) return;
    if (await run('pause', () => buildSetPaused(admin, to), to ? 'Paused: new games are off.' : 'Reopened: new games are on.')) await load();
  };

  return (
    <section className={`panel adm-card pause-admin ${paused ? 'on' : ''}`}>
      <h2>Emergency pause</h2>
      <p className="adm-muted">
        Stops new games on-chain (coinflip create / join, jackpot entries) and shows players the maintenance page. Money
        already in play is never stuck: payouts, refunds, cancels and jackpot draws keep working. Your admin wallet signs.
      </p>
      <div className="hf-status">{paused === null ? 'Reading…' : paused ? '● PAUSED: new games are off' : '○ Running: new games are on'}</div>
      {paused ? (
        <button className="primary-btn" onClick={() => flip(false)}>Reopen DegenWild</button>
      ) : (
        <button className="primary-btn danger" disabled={paused === null} onClick={() => flip(true)}>Pause new games</button>
      )}
    </section>
  );
}
