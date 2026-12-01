const BASE = import.meta.env.BASE_URL;
/** Full face art (the 3D flip coin) and a high-contrast, zoomed-in icon for small coins (rows, strips, buttons). */
const FACE = [`${BASE}coin/heads.webp`, `${BASE}coin/tails.webp`];
const ICON = [`${BASE}coin/heads-sm.webp`, `${BASE}coin/tails-sm.webp`];

/** One coin face: gold monkey (heads) or silver tail (tails), engraved. `detailed` = the full face with lettering. */
export function Coin({ side, detailed = false }: { side: 0 | 1; detailed?: boolean }) {
  return (
    <img
      className="coin-svg"
      src={(detailed ? FACE : ICON)[side]}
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
      className={`coin3d-wrap ${idle ? 'idle' : ''} ${tossing ? 'tossing' : ''}`}
      style={{ ['--toss-ms' as string]: `${durationMs ?? 0}ms` }}
    >
      <div className="coin-shadow" aria-hidden="true" />
      <div className="coin-sparks" aria-hidden="true">
        {SPARKS.map((a, i) => (
          <i key={i} style={{ ['--a' as string]: `${a}deg`, animationDelay: `${((i * 7) % SPARKS.length) * 0.11}s` }} />
        ))}
      </div>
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
