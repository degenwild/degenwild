/** Face artwork (public/coin/*.webp, cut from the DegenWild coin design): heads = gold ape, tails = silver tail. */
const FACE = [`${import.meta.env.BASE_URL}coin/heads.webp`, `${import.meta.env.BASE_URL}coin/tails.webp`];

/** One coin face. `detailed` is kept for callers; the artwork already carries the lettering. */
export function Coin({ side }: { side: 0 | 1; detailed?: boolean }) {
  return <img className="coin-svg" src={FACE[side]} alt={side === 0 ? 'Heads' : 'Tails'} draggable={false} decoding="async" />;
}

const EDGE_LAYERS = 14;

/**
 * A coin with real thickness: two faces plus stacked edge slices, flipped end over end (rotateX).
 * `angle` is where it should end up (multiples of 360 = heads up, +180 = tails up); the caller
 * derives it from the confirmed result, the animation only shows it.
 */
export function Coin3D({ angle, durationMs, idle, tossing }: { angle: number; durationMs?: number; idle?: boolean; tossing?: boolean }) {
  return (
    <div
      className={`coin3d-wrap ${idle ? 'idle' : ''} ${tossing ? 'tossing' : ''}`}
      style={{ ['--toss-ms' as string]: `${durationMs ?? 0}ms` }}
    >
      <div
        className="coin3d"
        style={{
          transform: `rotateX(${angle}deg)`,
          transition: durationMs ? `transform ${durationMs}ms cubic-bezier(.15,.7,.2,1)` : 'none',
        }}
      >
        {Array.from({ length: EDGE_LAYERS }, (_, i) => (
          <div
            key={i}
            className={`coin-edge ${i < EDGE_LAYERS / 2 ? 'silver' : ''}`}
            style={{ ['--z' as string]: (i / (EDGE_LAYERS - 1) - 0.5).toFixed(3) }}
          />
        ))}
        <div className="coin-face heads">
          <Coin side={0} detailed />
        </div>
        <div className="coin-face tails">
          <Coin side={1} detailed />
        </div>
      </div>
    </div>
  );
}
