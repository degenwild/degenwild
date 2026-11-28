import { useState } from 'react';
import { client } from '../client';
import { explorerAddress, explorerTx } from '../config';
import type { VerifyReport } from '../verify';

/**
 * "Verify fairness": re-checks a finished game in the player's browser, straight from Solana:
 * ORAO's signatures on the game's seed, the final random number, and the winner it implies.
 */
export function VerifyFairness(props: { run: (rpc: typeof client.rpc) => Promise<VerifyReport> }) {
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  const [report, setReport] = useState<VerifyReport | null>(null);
  const go = async () => {
    setState('busy');
    try {
      setReport(await props.run(client.rpc));
      setState('idle');
    } catch {
      setState('error');
    }
  };

  if (!report) {
    return (
      <div className="verify">
        <button className="verify-btn" onClick={go} disabled={state === 'busy'}>
          {state === 'busy' ? 'Checking on-chain…' : state === 'error' ? 'Check failed, try again' : '🛡 Verify fairness'}
        </button>
      </div>
    );
  }
  return (
    <div className={`verify open ${report.ok ? 'ok' : 'bad'}`}>
      <div className="verify-head">{report.ok ? '✓ Provably fair: verified on-chain' : '✗ Could not verify this game'}</div>
      <ul className="verify-steps">
        {report.steps.map((s) => (
          <li key={s.label} className={s.ok ? 'ok' : 'bad'}>
            <i>{s.ok ? '✓' : '✗'}</i>
            <span>
              {s.label}
              {s.detail && <small>{s.detail}</small>}
            </span>
          </li>
        ))}
      </ul>
      <div className="verify-links">
        {report.randomnessAccount && (
          <a href={explorerAddress(report.randomnessAccount)} target="_blank" rel="noreferrer">
            ORAO randomness account ↗
          </a>
        )}
        {report.responseTxs.map((t, i) => (
          <a key={t} href={explorerTx(t)} target="_blank" rel="noreferrer" title={t}>
            ORAO answer {i + 1} ↗
          </a>
        ))}
      </div>
      {report.randomnessHex && (
        <details className="verify-raw">
          <summary>Raw data</summary>
          <div>Seed: <code>{report.seedHex}</code></div>
          <div>Randomness: <code>{report.randomnessHex}</code></div>
        </details>
      )}
      <p className="verify-note">Checked in your browser, straight from Solana. Nobody, including DegenWild, can pick the result.</p>
    </div>
  );
}
