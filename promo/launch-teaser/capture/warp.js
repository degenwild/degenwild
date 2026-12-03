// Slow-motion time warp, injected before the app loads (record-v*.mjs). Every JS clock the app reads runs K times
// slower than the wall clock, so the screencast (which manages only a few fps at 1080p in software) samples the
// animations K times more densely. CSS animations/transitions are slowed separately with CDP Animation.setPlaybackRate.
// window.__tkSetWarp(k) changes K mid-run (clocks stay continuous; a huge k freezes the page). Timers run on a queue
// keyed to warped time, so they stay correct across K changes and never fire while the page is frozen.
(() => {
  let K = Number(window.__TK_WARP || 1);
  if (window.__tkWarped) return;
  window.__tkWarped = true;
  const pnow = performance.now.bind(performance);
  const RealDate = Date;
  const realNow = RealDate.now.bind(RealDate);
  const p0 = pnow(), d0 = realNow();
  let realBase = p0, fakeBase = p0;
  window.__realNow = realNow;
  const warpedPerf = () => fakeBase + (pnow() - realBase) / K;
  performance.now = warpedPerf;
  const fakeNow = () => d0 + (warpedPerf() - p0);
  class WDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(fakeNow()); else super(...a); }
    static now() { return fakeNow(); }
  }
  window.Date = WDate;
  // Timer queue in warped time.
  const realST = window.setTimeout.bind(window), realCT = window.clearTimeout.bind(window);
  const timers = new Map();
  let nextId = 1, tick = null;
  const arm = () => {
    if (tick != null) { realCT(tick); tick = null; }
    if (timers.size === 0) return;
    let soon = Infinity;
    for (const t of timers.values()) soon = Math.min(soon, t.at);
    const wait = Math.max(0, (soon - warpedPerf()) * K);
    tick = realST(pump, Math.min(wait, 50)); // re-check at least every 50 ms real (K may change)
  };
  function pump() {
    tick = null;
    const now = warpedPerf();
    const due = [...timers].filter(([, t]) => t.at <= now).sort((a, b) => a[1].at - b[1].at);
    for (const [id, t] of due) {
      if (!timers.has(id)) continue;
      if (t.every != null) t.at += Math.max(t.every, 1); else timers.delete(id);
      try { if (typeof t.fn === 'function') t.fn(...t.args); else (0, eval)(String(t.fn)); }
      catch (e) { realST(() => { throw e; }); }
    }
    arm();
  }
  const add = (fn, ms, args, every) => {
    const id = nextId++;
    const d = Math.max(0, Number(ms) || 0);
    timers.set(id, { fn, args, at: warpedPerf() + d, every: every ? d : null });
    arm();
    return id;
  };
  window.__tkSetWarp = (k) => { fakeBase = warpedPerf(); realBase = pnow(); K = k; arm(); };
  window.setTimeout = (fn, ms, ...a) => add(fn, ms, a, false);
  window.setInterval = (fn, ms, ...a) => add(fn, ms, a, true);
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  const raf = window.requestAnimationFrame.bind(window);
  // CDP Animation.setPlaybackRate also slows the rAF timestamp, from a different origin: hand callbacks our own clock.
  window.requestAnimationFrame = (cb) => raf(() => cb(warpedPerf()));
})();
