// Slow-motion time warp, injected before the app loads (record-v3.mjs). Every JS clock the app reads runs K times
// slower than the wall clock, so the screencast (which manages only a few fps at 1080p in software) samples the
// animations K times more densely. CSS animations/transitions are slowed separately with CDP Animation.setPlaybackRate.
// window.__tkSetWarp(k) changes K mid-run (clocks stay continuous); the recorder logs each change for the editor.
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
  window.__tkSetWarp = (k) => { fakeBase = warpedPerf(); realBase = pnow(); K = k; };
  const fakeNow = () => d0 + (warpedPerf() - p0);
  class WDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(fakeNow()); else super(...a); }
    static now() { return fakeNow(); }
  }
  window.Date = WDate;
  const st = window.setTimeout.bind(window), si = window.setInterval.bind(window);
  window.setTimeout = (fn, ms = 0, ...a) => st(fn, (Number(ms) || 0) * K, ...a);
  window.setInterval = (fn, ms = 0, ...a) => si(fn, (Number(ms) || 0) * K, ...a);
  const raf = window.requestAnimationFrame.bind(window);
  // CDP Animation.setPlaybackRate also slows the rAF timestamp, from a different origin: hand callbacks our own clock.
  window.requestAnimationFrame = (cb) => raf(() => cb(warpedPerf()));
})();
