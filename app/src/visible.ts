/**
 * Poll `fn` every `ms`, but only while the tab is visible (hidden tabs would otherwise keep spending
 * private-RPC credits). When the tab becomes visible again, `fn` runs at once. Returns a cleanup function.
 */
export function pollWhileVisible(fn: () => unknown, ms: number): () => void {
  const visible = () => document.visibilityState === 'visible';
  const id = window.setInterval(() => {
    if (visible()) void fn();
  }, ms);
  const onShow = () => {
    if (visible()) void fn();
  };
  document.addEventListener('visibilitychange', onShow);
  return () => {
    window.clearInterval(id);
    document.removeEventListener('visibilitychange', onShow);
  };
}
