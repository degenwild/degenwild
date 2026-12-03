"""DEGENWILD launch teaser: synthesised sound design (no samples, no licences needed).

    python3 sfx.py [outDir]      -> 48 kHz 16-bit stereo WAVs (default ../remotion/public/audio/sfx)

Pure Python (stdlib only). Every sound is deterministic (fixed seeds), so renders are reproducible.
"""
import math, random, struct, sys, wave, os

SR = 48000
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '../remotion/public/audio/sfx')
os.makedirs(OUT, exist_ok=True)
TAU = 2 * math.pi


def n(sec):
    return int(sec * SR)


def noise(count, seed):
    r = random.Random(seed)
    return [r.uniform(-1, 1) for _ in range(count)]


def lowpass(x, fc):
    """One-pole low-pass; fc may be a number or a per-sample list."""
    y, out = 0.0, []
    for i, v in enumerate(x):
        f = fc[i] if isinstance(fc, list) else fc
        a = 1 - math.exp(-TAU * f / SR)
        y += a * (v - y)
        out.append(y)
    return out


def highpass(x, fc):
    lp = lowpass(x, fc)
    return [a - b for a, b in zip(x, lp)]


def bandpass(x, fc, q=2.0):
    """Chamberlin state-variable band-pass; fc per-sample list or number."""
    low = band = 0.0
    out = []
    for i, v in enumerate(x):
        f = fc[i] if isinstance(fc, list) else fc
        F = 2 * math.sin(math.pi * min(f, SR / 6) / SR)
        high = v - low - band / q
        band += F * high
        low += F * band
        out.append(band)
    return out


def reverb(x, wet=0.3, size=1.0, tail=1.2):
    """Small Schroeder reverb (4 combs + 2 all-pass); returns dry+wet with an added tail."""
    x = x + [0.0] * n(tail)
    combs = [int(d * size) for d in (1557, 1617, 1491, 1422)]
    fb = 0.80
    acc = [0.0] * len(x)
    for d in combs:
        buf = [0.0] * d
        lp = 0.0
        for i, v in enumerate(x):
            o = buf[i % d]
            lp = o * 0.6 + lp * 0.4
            buf[i % d] = v + lp * fb
            acc[i] += o * 0.25
    for d in (225, 556):
        buf = [0.0] * d
        for i, v in enumerate(acc):
            o = buf[i % d]
            y = -v + o
            buf[i % d] = v + o * 0.5
            acc[i] = y
    return [a + b * wet for a, b in zip(x, acc)]


def sat(x, drive=1.5):
    return [math.tanh(v * drive) / math.tanh(drive) for v in x]


def norm(x, peak=0.89):
    m = max(1e-9, max(abs(v) for v in x))
    return [v * peak / m for v in x]


def fade(x, fin=0.002, fout=0.02):
    a, b = n(fin), n(fout)
    out = list(x)
    for i in range(min(a, len(out))):
        out[i] *= i / a
    for i in range(min(b, len(out))):
        out[-1 - i] *= i / b
    return out


def write(name, left, right=None, peak=0.89):
    right = right if right is not None else left
    m = max(1e-9, max(max(abs(v) for v in left), max(abs(v) for v in right)))
    g = peak / m
    left, right = fade([v * g for v in left]), fade([v * g for v in right])
    with wave.open(os.path.join(OUT, name + '.wav'), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(b''.join(struct.pack('<hh', int(max(-1, min(1, a)) * 32767), int(max(-1, min(1, b)) * 32767)) for a, b in zip(left, right)))
    print(name, f'{len(left) / SR:.2f}s')


def sweep_sine(count, f, env, phase=0.0):
    out = []
    for i in range(count):
        t = i / SR
        phase += TAU * f(t) / SR
        out.append(math.sin(phase) * env(t))
    return out


def mix(*tracks):
    L = max(len(t) for t in tracks)
    out = [0.0] * L
    for t in tracks:
        for i, v in enumerate(t):
            out[i] += v
    return out


def stereo_widen(x, seed, amt=0.15):
    """Two decorrelated copies (short different delays) for width."""
    d1, d2 = 7 + seed % 5, 19 + seed % 7
    l = [x[i] + amt * (x[i - d1] if i >= d1 else 0) for i in range(len(x))]
    r = [x[i] + amt * (x[i - d2] if i >= d2 else 0) for i in range(len(x))]
    return l, r


# ---------- cinematic sub boom (logo reveal, final hit) ----------
def boom(name, dur=3.2, seed=1, big=True):
    c = n(dur)
    sub = sweep_sine(c, lambda t: 34 + 110 * math.exp(-t * 7), lambda t: math.exp(-t * (1.1 if big else 2.2)))
    body = sweep_sine(c, lambda t: 68 + 60 * math.exp(-t * 14), lambda t: 0.55 * math.exp(-t * 5))
    nz = noise(c, seed)
    crack = [v * math.exp(-i / SR * 38) for i, v in enumerate(lowpass(nz, 2600))]
    rumble = [v * 0.5 * math.exp(-i / SR * 1.6) for i, v in enumerate(lowpass(nz, 160))]
    x = sat(mix(sub, body, [v * 0.9 for v in crack], rumble), 2.2)
    x = reverb(x, wet=0.35 if big else 0.2, size=1.3, tail=1.0 if big else 0.4)
    l, r = stereo_widen(x, seed)
    write(name, l, r)


# ---------- punchy hit (text slams) ----------
def hit(name, seed=2, pitch=1.0):
    c = n(0.9)
    kick = sweep_sine(c, lambda t: (48 + 170 * math.exp(-t * 28)) * pitch, lambda t: math.exp(-t * 6))
    nz = noise(c, seed)
    snap = [v * math.exp(-i / SR * 45) for i, v in enumerate(bandpass(nz, 1800, 0.8))]
    ring = sweep_sine(c, lambda t: 420 * pitch, lambda t: 0.12 * math.exp(-t * 9))
    x = sat(mix(kick, [v * 1.4 for v in snap], ring), 1.8)
    x = reverb(x, wet=0.22, size=0.8, tail=0.5)
    l, r = stereo_widen(x, seed)
    write(name, l, r)


# ---------- whooshes ----------
def whoosh(name, dur=0.55, seed=3, lo=350, hi=4200, peak_at=0.65):
    c = n(dur)
    fc = []
    env = []
    for i in range(c):
        p = i / c
        k = p / peak_at if p < peak_at else 1 - (p - peak_at) / (1 - peak_at)
        fc.append(lo + (hi - lo) * k ** 1.5)
        env.append(math.sin(math.pi / 2 * k) ** 2)
    x = bandpass(noise(c, seed), fc, 1.4)
    x = [v * e for v, e in zip(x, env)]
    # pan across
    l = [v * (1 - 0.6 * i / c) for i, v in enumerate(x)]
    r = [v * (0.4 + 0.6 * i / c) for i, v in enumerate(x)]
    write(name, l, r)


def revwhoosh(name, dur=1.0, seed=4):
    """Swells into a hit and stops dead (the hit covers the cut)."""
    c = n(dur)
    fc = [300 + 5200 * (i / c) ** 2.2 for i in range(c)]
    x = bandpass(noise(c, seed), fc, 1.1)
    sub = sweep_sine(c, lambda t: 40 + 50 * t / dur, lambda t: 0.4 * (t / dur) ** 3)
    x = mix([v * (i / c) ** 2.6 for i, v in enumerate(x)], sub)
    l, r = stereo_widen(x, seed, 0.3)
    write(name, l, r)


# ---------- riser for the climax ----------
def riser(name, dur=2.6, seed=5):
    c = n(dur)
    fc = [250 + 7000 * (i / c) ** 2 for i in range(c)]
    nz = bandpass(noise(c, seed), fc, 1.6)
    def tone(det, ph):
        return sweep_sine(c, lambda t: (82 * det) * 2 ** (2.4 * t / dur), lambda t: 0.35 * (t / dur) ** 1.4, ph)
    saws = []
    for det, ph in ((1.0, 0), (1.007, 1), (0.993, 2), (2.0, 0.5)):
        s = tone(det, ph)
        saws.append([math.tanh(v * 3) for v in s])
    trem = [0.65 + 0.35 * math.sin(TAU * (4 + 18 * (i / c) ** 2) * i / SR) for i in range(c)]
    x = mix([v * (i / c) ** 2.2 * 1.3 for i, v in enumerate(nz)], *[[v * 0.3 for v in s] for s in saws])
    x = [v * t for v, t in zip(x, trem)]
    l, r = stereo_widen(x, seed, 0.35)
    write(name, l, r)


# ---------- coin sounds ----------
PARTIALS = [(1.0, 1.0, 5.5), (2.76, 0.55, 8), (5.40, 0.35, 12), (8.93, 0.2, 18), (13.3, 0.1, 25)]


def ting_samples(count, base, amp=1.0, seed=6):
    r = random.Random(seed)
    out = [0.0] * count
    for ratio, a, dec in PARTIALS:
        f = base * ratio * r.uniform(0.995, 1.005)
        ph = r.uniform(0, TAU)
        for i in range(count):
            t = i / SR
            out[i] += amp * a * math.sin(ph + TAU * f * t) * math.exp(-t * dec)
    nz = noise(count, seed)
    for i in range(min(count, n(0.004))):
        out[i] += nz[i] * 0.6 * (1 - i / n(0.004))
    return out


def ting(name, base=2150, seed=6, dur=1.4):
    x = reverb(ting_samples(n(dur), base, seed=seed), wet=0.25, size=0.7, tail=0.6)
    l, r = stereo_widen(x, seed, 0.25)
    write(name, l, r, peak=0.7)


def coinspin(name, dur=1.6, seed=7):
    c = n(dur)
    out = [0.0] * c
    t, k, r = 0.0, 0, random.Random(seed)
    while t < dur - 0.05:
        start = n(t)
        s = ting_samples(n(0.12), 2150 * r.uniform(0.97, 1.03), amp=0.35 * (1 - t / dur) + 0.1, seed=seed + k)
        for i, v in enumerate(s):
            if start + i < c:
                out[start + i] += v
        t += 0.028 + 0.09 * (t / dur) ** 1.5
        k += 1
    whirr = [v * (0.5 + 0.5 * math.sin(TAU * (30 - 18 * i / c) * i / SR)) * 0.35 for i, v in enumerate(bandpass(noise(c, seed), 1500, 1.2))]
    x = mix(out, whirr)
    l, r2 = stereo_widen(x, seed, 0.2)
    write(name, l, r2, peak=0.7)


def land(name, seed=8):
    """Coin slaps down: thump + bright ring."""
    c = n(1.6)
    thump = sweep_sine(c, lambda t: 90 + 120 * math.exp(-t * 40), lambda t: math.exp(-t * 18))
    x = mix(thump, [v * 0.8 for v in ting_samples(c, 1980, seed=seed)])
    x = reverb(x, wet=0.3, size=0.8, tail=0.6)
    l, r = stereo_widen(x, seed, 0.2)
    write(name, l, r, peak=0.8)


# ---------- UI / mechanical ----------
def click(name, seed=9, f=3200):
    c = n(0.07)
    nz = noise(c, seed)
    x = mix([v * math.exp(-i / SR * 220) for i, v in enumerate(bandpass(nz, f, 3))],
            sweep_sine(c, lambda t: 900, lambda t: 0.4 * math.exp(-t * 120)))
    write(name, x, peak=0.6)


def wheel_ticks(name, dur, seed=10):
    """Pointer ticks slowing to a stop (matches a wheel decelerating)."""
    c = n(dur + 0.3)
    out = [0.0] * c
    t, k = 0.0, 0
    while t < dur:
        p = t / dur
        start = n(t)
        tc = n(0.03)
        nz = noise(tc, seed + k)
        tick = [v * math.exp(-i / SR * 260) for i, v in enumerate(bandpass(nz, 2600 + 400 * (k % 2), 4))]
        for i, v in enumerate(tick):
            if start + i < c:
                out[start + i] += v * (0.55 + 0.45 * p)
        t += 0.035 + 0.30 * p ** 2.4
        k += 1
    write(name, out, peak=0.6)


def mech(name, seed=11):
    """Servo / lock mechanism: a short motor whine and two clunks."""
    c = n(0.7)
    whine = sweep_sine(c, lambda t: 180 + 900 * min(1, t / 0.35), lambda t: 0.25 * (1 if t < 0.4 else math.exp(-(t - 0.4) * 30)))
    whine = [math.tanh(v * 4) * 0.3 for v in whine]
    whine = bandpass(whine, 1200, 1.5)
    out = list(whine)
    for at in (0.0, 0.42):
        s = n(at)
        th = sweep_sine(n(0.2), lambda t: 140 + 200 * math.exp(-t * 50), lambda t: math.exp(-t * 35))
        nz = [v * math.exp(-i / SR * 90) for i, v in enumerate(bandpass(noise(n(0.2), seed + s), 2200, 2))]
        for i, (a, b) in enumerate(zip(th, nz)):
            if s + i < c:
                out[s + i] += a * 0.9 + b * 0.6
    x = reverb(out, wet=0.2, size=0.6, tail=0.3)
    write(name, x, peak=0.7)


def glitch(name, seed=12):
    r = random.Random(seed)
    c = n(0.35)
    out = [0.0] * c
    t = 0.0
    while t < 0.33:
        ln = r.uniform(0.012, 0.04)
        f = r.choice([180, 360, 720, 1440, 2880])
        s = n(t)
        hold = r.randint(6, 40)
        val = 0.0
        for i in range(n(ln)):
            if s + i >= c:
                break
            if i % hold == 0:
                val = r.uniform(-1, 1) * 0.5 + (0.5 if math.sin(TAU * f * i / SR) > 0 else -0.5)
            out[s + i] = val * 0.6
        t += ln + r.uniform(0, 0.02)
    write(name, highpass(out, 120), peak=0.55)


def shimmer(name, dur=2.0, seed=13):
    """Gold sparkle for the jackpot win."""
    r = random.Random(seed)
    c = n(dur)
    out = [0.0] * c
    for k in range(38):
        s = n(r.uniform(0, dur * 0.7))
        base = r.choice([2637, 3136, 3520, 3951, 4699, 5274])
        tc = n(0.5)
        for i in range(tc):
            if s + i < c:
                tt = i / SR
                out[s + i] += 0.25 * math.sin(TAU * base * tt) * math.exp(-tt * 9)
    x = reverb(out, wet=0.5, size=1.1, tail=0.8)
    l, r2 = stereo_widen(x, seed, 0.5)
    write(name, l, r2, peak=0.5)


def drone(name, dur=4.0, seed=14):
    """Dark atmosphere under the intro: low rumble, distant metal, slow swell."""
    c = n(dur)
    nz = noise(c, seed)
    rum = lowpass(lowpass(nz, 120), 120)
    hum = sweep_sine(c, lambda t: 41.2, lambda t: 0.5)
    hum2 = sweep_sine(c, lambda t: 61.7, lambda t: 0.25)
    air = [v * 0.15 for v in bandpass(noise(c, seed + 1), 900, 0.7)]
    env = [min(1, i / n(0.8)) * (0.7 + 0.3 * math.sin(TAU * 0.4 * i / SR)) for i in range(c)]
    x = [v * e for v, e in zip(mix([v * 3 for v in rum], hum, hum2, air), env)]
    l, r = stereo_widen(x, seed, 0.4)
    write(name, l, r, peak=0.7)


if __name__ == '__main__':
    boom('boom')
    boom('boom_small', dur=1.8, seed=21, big=False)
    hit('hit')
    hit('hit_low', seed=22, pitch=0.8)
    whoosh('whoosh')
    whoosh('whoosh_fast', dur=0.32, seed=23, lo=600, hi=5200)
    whoosh('whoosh_long', dur=0.9, seed=24, lo=250, hi=3200, peak_at=0.75)
    revwhoosh('revwhoosh')
    revwhoosh('revwhoosh_short', dur=0.5, seed=25)
    riser('riser')
    ting('ting')
    coinspin('coinspin')
    land('land')
    click('click')
    wheel_ticks('wheel_ticks', 3.2)
    mech('mech')
    glitch('glitch')
    shimmer('shimmer')
    drone('drone')
