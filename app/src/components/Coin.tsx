import { useId } from 'react';

/**
 * An original minted-coin illustration, embossed. Heads: gold, monkey in a backwards cap + shades, "HEADS".
 * Tails: silver, bushy curled tail, "TAILS". `detailed` is kept for callers (the word is always on the face now).
 */
export function Coin({ side }: { side: 0 | 1; detailed?: boolean }) {
  const id = useId().replace(/:/g, '');
  const gold = side === 0;
  const m = gold
    ? { hi: '#fff1b8', mid: '#f2b630', lo: '#8f5a10', edge: '#c98a1d', ink: '#7a4a08', relief: '#ffe08a' }
    : { hi: '#ffffff', mid: '#c9ced6', lo: '#5d636d', edge: '#9aa1ab', ink: '#40454d', relief: '#f2f4f7' };

  return (
    <svg viewBox="0 0 100 100" className="coin-svg" role="img" aria-label={gold ? 'Heads' : 'Tails'}>
      <defs>
        <radialGradient id={`f${id}`} cx="35%" cy="28%" r="80%">
          <stop offset="0" stopColor={m.hi} />
          <stop offset=".45" stopColor={m.mid} />
          <stop offset="1" stopColor={m.lo} />
        </radialGradient>
        <linearGradient id={`r${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={m.hi} />
          <stop offset=".5" stopColor={m.edge} />
          <stop offset="1" stopColor={m.lo} />
        </linearGradient>
      </defs>

      {/* reeded edge */}
      <circle cx="50" cy="50" r="49" fill={m.lo} />
      <circle cx="50" cy="50" r="47.5" fill="none" stroke={m.edge} strokeWidth="3" strokeDasharray="1.4 1.1" />
      {/* raised rim + field */}
      <circle cx="50" cy="50" r="45" fill={`url(#r${id})`} />
      <circle cx="50" cy="50" r="41" fill={`url(#f${id})`} />
      <circle cx="50" cy="50" r="38.5" fill="none" stroke={m.lo} strokeOpacity=".45" strokeWidth=".8" />

      {gold ? (
        <g strokeLinejoin="round" strokeLinecap="round">
          {/* monkey in a backwards cap + shades (embossed: shadow offset + relief + outline) */}
          <g transform="translate(1.1 1.3)" fill={m.lo} opacity=".55">
            <circle cx="31" cy="43" r="5.6" />
            <circle cx="69" cy="43" r="5.6" />
            <path d={APE_HEAD} />
            <path d={CAP} />
            <path d={BRIM} />
          </g>
          <circle cx="31" cy="43" r="5.6" fill={m.relief} stroke={m.ink} strokeWidth=".9" />
          <circle cx="69" cy="43" r="5.6" fill={m.relief} stroke={m.ink} strokeWidth=".9" />
          <path d="M31.5 40.5 c -2.4 .6, -2.6 4.4, 0 5.2 M68.5 40.5 c 2.4 .6, 2.6 4.4, 0 5.2" fill="none" stroke={m.ink} strokeWidth=".7" />
          <path d={APE_HEAD} fill={m.relief} stroke={m.ink} strokeWidth=".9" />
          {/* muzzle */}
          <path d={MUZZLE} fill={m.hi} fillOpacity=".55" stroke={m.ink} strokeWidth=".8" />
          <ellipse cx="47.6" cy="48.6" rx="1.1" ry=".75" fill={m.ink} />
          <ellipse cx="52.4" cy="48.6" rx="1.1" ry=".75" fill={m.ink} />
          <path d="M43 52.6 C 47 55.6, 53.5 55.4, 58.2 51.4" fill="none" stroke={m.ink} strokeWidth=".95" />
          {/* backwards cap with a crown */}
          <path d={BRIM} fill={m.relief} stroke={m.ink} strokeWidth=".9" />
          <path d={CAP} fill={m.relief} stroke={m.ink} strokeWidth=".9" />
          <path d="M35.2 30.4 C 45 28.6, 56 28.6, 66 30.4" fill="none" stroke={m.ink} strokeWidth=".8" />
          <path d="M41.5 26.2 L42.2 22.4 L44.4 24.6 L45.8 21.6 L47.2 24.6 L49.4 22.4 L50.1 26.2 Z" fill={m.ink} />
          {/* shades */}
          <path d={SHADES} fill={m.ink} />
          <path d="M33.6 36.6 L66.4 36.6" stroke={m.ink} strokeWidth="1.4" />
          <path d="M37.6 39 L41.4 38.5 M54 39 L57.8 38.5" stroke={m.relief} strokeWidth=".8" opacity=".85" />
        </g>
      ) : (
        <g strokeLinejoin="round" strokeLinecap="round">
          {/* bushy curled tail (embossed like the heads side) */}
          <path d={TAIL} transform="translate(1.1 1.3)" fill={m.lo} opacity=".55" />
          <path d={TAIL} fill={m.relief} stroke={m.ink} strokeWidth=".9" />
          {/* stripe + fur strokes */}
          <path d={TAIL_STRIPE} fill={m.lo} fillOpacity=".45" stroke={m.ink} strokeWidth=".55" />
        </g>
      )}

      {/* the word, embossed in the lower field */}
      <g fontFamily="'Barlow Condensed', Inter, sans-serif" fontWeight="900" fontStyle="italic" fontSize="17" textAnchor="middle">
        <text x="50.9" y="80.3" textLength="44" lengthAdjust="spacingAndGlyphs" fill={m.lo} opacity=".6">
          {gold ? 'HEADS' : 'TAILS'}
        </text>
        <text x="50" y="79" textLength="44" lengthAdjust="spacingAndGlyphs" fill={m.relief} stroke={m.ink} strokeWidth=".7" paintOrder="stroke">
          {gold ? 'HEADS' : 'TAILS'}
        </text>
      </g>
    </svg>
  );
}

// Heads: front-facing monkey head (y 16-61), leaves room for the word below.
const APE_HEAD = 'M33.5 45 C 32.5 31, 40.5 24.5, 50 24.5 C 59.5 24.5, 67.5 31, 66.5 45 C 66.5 55, 59.5 61, 50 61 C 40.5 61, 33.5 55, 33.5 45 Z';
const MUZZLE = 'M38.2 45.4 C 38.4 40.6, 44.4 40.2, 50 42 C 55.6 40.2, 61.6 40.6, 61.8 45.4 C 62.4 51.4, 57.8 57.2, 50 57.4 C 42.2 57.2, 37.6 51.4, 38.2 45.4 Z';
const CAP = 'M34.4 33 C 34.2 22.4, 41.6 16.4, 50.6 16.4 C 59.6 16.4, 66.6 22.4, 66.6 32.6 C 56 31, 45 31, 34.4 33 Z';
const BRIM = 'M59.6 19.6 L71.8 13.6 C 73.6 13, 75 14.8, 74 16.4 L65.4 25.2 Z';
const SHADES =
  'M35 36.6 L48.4 36.6 C 48.6 41.6, 46.8 44.8, 42 44.8 C 37.4 44.8, 35.4 41.8, 35 36.6 Z M51.6 36.6 L65 36.6 C 64.6 41.8, 62.6 44.8, 58 44.8 C 53.2 44.8, 51.4 41.6, 51.6 36.6 Z M48 37.4 L52 37.4 L52 38.8 L48 38.8 Z';

// Tails: a bushy tail rising from lower left and curling over to the right.
const TAIL =
  'M45.5 64.6 L43.5 64.6 L41.3 63.8 L38.8 62.5 L36.2 60.9 L33.6 58.9 L30.7 59.9 L29.4 54.1 L27.8 51.6 L24.8 51.7 L25.4 45.9 L24.6 42.7 L21.9 41.2 L24.6 35.8 L25.3 32.5 L23.2 30.4 L27.6 26.4 L29.2 23.6 L27.9 20.9 L33.4 18.4 L36.0 16.3 L35.6 13.5 L41.4 13.1 L44.2 11.8 L44.4 9.1 L50.1 10.2 L53.2 9.9 L54.1 7.4 L59.3 10.1 L62.3 10.7 L64.4 8.8 L68.3 13.1 L70.9 15.0 L73.3 14.0 L74.9 19.2 L76.4 21.6 L79.1 22.2 L78.2 27.8 L78.1 30.8 L80.0 32.4 L76.4 35.5 L75.1 37.4 L76.1 39.6 L71.4 40.6 L69.2 41.3 L67.2 41.3 L65.4 40.9 L63.9 39.7 L62.6 39.7 L61.2 39.1 L60.1 38.3 L59.3 37.4 L58.6 36.6 L58.2 36.0 L57.9 35.6 L61.0 33.0 L61.4 33.5 L61.9 34.1 L62.4 34.8 L62.9 35.3 L63.2 35.6 L63.4 35.7 L63.8 35.7 L64.3 34.5 L64.8 33.7 L65.0 33.0 L64.8 32.5 L64.2 32.4 L63.8 32.2 L63.6 31.5 L63.4 30.9 L63.1 30.5 L62.8 30.5 L62.6 31.0 L62.4 31.2 L61.8 30.9 L61.0 30.5 L60.2 30.1 L59.6 29.9 L59.1 29.9 L58.5 29.9 L57.5 29.9 L56.2 29.9 L54.9 30.0 L53.6 30.2 L52.5 30.5 L51.3 30.9 L50.0 31.4 L48.7 32.0 L47.5 32.7 L46.5 33.4 L45.7 34.0 L44.8 34.9 L43.9 36.0 L43.0 37.2 L42.3 38.5 L41.7 39.6 L41.3 40.6 L41.0 41.7 L40.9 43.1 L40.9 44.8 L41.1 46.5 L41.5 48.3 L41.9 50.0 L42.5 51.6 L43.6 53.5 L45.1 55.6 L46.6 57.7 L47.8 59.7 L48.3 61.6 Z';
const TAIL_STRIPE =
  'M37.7 55.5 L36.1 53.5 L35.0 51.5 L33.9 49.3 L33.1 47.0 L32.5 44.6 L32.2 42.2 L32.1 39.9 L32.4 37.6 L33.1 35.2 L34.0 33.0 L35.1 30.8 L36.4 28.8 L37.8 26.9 L39.4 25.3 L41.3 23.9 L43.3 22.6 L45.4 21.5 L47.5 20.6 L49.6 19.9 L51.7 19.4 L54.0 19.1 L56.2 19.1 L58.4 19.2 L60.6 19.5 L62.5 20.0 L64.3 20.8 L66.0 21.9 L67.5 23.2 L68.9 24.6 L69.9 26.0 L70.7 27.5 L71.1 29.0 L71.2 30.7 L70.9 32.2 L70.5 33.7 L69.9 35.0 L69.3 36.0 L68.4 36.9 L66.8 34.9 L67.0 34.4 L67.2 33.7 L67.4 32.7 L67.5 31.6 L67.5 30.6 L67.4 29.7 L67.1 29.1 L66.5 28.3 L65.7 27.4 L64.6 26.5 L63.4 25.6 L62.2 24.9 L61.0 24.5 L59.6 24.2 L58.0 24.0 L56.2 23.9 L54.4 24.0 L52.6 24.3 L50.9 24.7 L49.2 25.2 L47.5 26.0 L45.7 26.8 L44.1 27.8 L42.6 28.9 L41.4 30.1 L40.2 31.5 L39.1 33.1 L38.1 34.9 L37.2 36.7 L36.6 38.5 L36.2 40.2 L36.1 42.0 L36.3 43.9 L36.6 46.0 L37.2 48.0 L37.9 50.1 L38.7 51.9 L39.9 53.8 Z';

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
          <div key={i} className="coin-edge" style={{ ['--z' as string]: (i / (EDGE_LAYERS - 1) - 0.5).toFixed(3) }} />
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
