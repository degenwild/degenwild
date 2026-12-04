const BASE = import.meta.env.BASE_URL;
/** Face art: the same engraved monkey / tail coin everywhere (flip, rows, strips, buttons). */
const FACE = [`${BASE}coin/heads.webp`, `${BASE}coin/tails.webp`];

/** One coin face: gold monkey (heads) or silver tail (tails). `detailed` is kept for callers. */
export function Coin({ side }: { side: 0 | 1; detailed?: boolean }) {
  return (
    <img
      className={`coin-svg ${side === 0 ? 'coin-gold' : 'coin-silver'}`}
      src={FACE[side]}
      alt={side === 0 ? 'Heads' : 'Tails'}
      draggable={false}
      decoding="async"
    />
  );
}

const EDGE_LAYERS = 18;
// Spark directions around the coin (degrees), uneven on purpose.
const SPARKS = [8, 37, 61, 94, 118, 149, 172, 203, 229, 254, 283, 311, 338, 22, 197];

/**
 * A coin with real thickness: two faces plus stacked edge slices, flipped end over end (rotateX).
 * `angle` is where it should end up (multiples of 360 = heads up, +180 = tails up); the caller
 * derives it from the confirmed result, the animation only shows it.
 */
export function Coin3D({ angle, durationMs, idle, tossing }: { angle: number; durationMs?: number; idle?: boolean; tossing?: boolean }) {
  return (
    <div
      className={`coin3d-wrap ${idle ? 'idle' : ''} ${tossing ? 'tossing' : ''} ${angle !== 0 && !tossing && !idle ? 'landed' : ''} ${!tossing && ((angle % 360) + 360) % 360 === 180 ? 'show-tails' : ''}`}
      style={{
        ['--toss-ms' as string]: `${durationMs ?? 0}ms`,
        // the rim art of each face, reused as the texture of the coin's edge (thickness)
        ['--edge-gold' as string]: `url(${FACE[0]})`,
        ['--edge-silver' as string]: `url(${FACE[1]})`,
      }}
    >
      <div className="coin-shadow" aria-hidden="true" />
      <div className="coin-sparks" aria-hidden="true">
        {SPARKS.map((a, i) => (
          <i key={i} style={{ ['--a' as string]: `${a}deg`, animationDelay: `${((i * 7) % SPARKS.length) * 0.11}s` }} />
        ))}
      </div>
      {/* tilt layer: after landing the coin rests slightly tipped so its edge (thickness) shows */}
      <div className="coin3d-tilt">
        <div
          className="coin3d"
          style={{
            transform: `rotateX(${angle}deg)`,
            transition: durationMs ? `transform ${durationMs}ms cubic-bezier(.3,.5,.25,1)` : 'none',
          }}
        >
          {Array.from({ length: EDGE_LAYERS }, (_, i) => (
            <div
              key={i}
              // the thickness you see peeks out from behind the face, so the far half must match the near face:
              // back layers (z < 0, seen under heads) gold, front layers (seen under tails) silver
              className={`coin-edge ${i < EDGE_LAYERS / 2 ? '' : 'silver'}`}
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
    </div>
  );
}
