const MAX_DAY_PIXELS = 64;

export function normalizeZoom(value) {
  return Number.isFinite(value) ? Math.round(Math.min(MAX_DAY_PIXELS, Math.max(0.5, value)) * 64) / 64 : null;
}

export function anchoredTimelineScroll({left, oldZoom, newZoom, viewport, anchor = viewport / 2, maxScroll}) {
  const pivot = Math.min(Math.max(0, anchor), Math.max(0, viewport));
  const dayOffset = (left + pivot) / oldZoom;
  return Math.min(Math.max(0, maxScroll), Math.max(0, dayOffset * newZoom - pivot));
}

export function timelineDetail(pixelsPerDay, viewport) {
  const visibleDays = Math.max(1, viewport) / pixelsPerDay;
  if (pixelsPerDay >= 18 && visibleDays < 75) return 'days';
  if (visibleDays <= 70 && pixelsPerDay >= 5) return 'weeks';
  if (visibleDays <= 140 && pixelsPerDay >= 3) return 'quarter';
  return 'overview';
}

export function createViewMotion(reduced) {
  const active = new Map();
  function stop(key) {
    if (key === undefined) {
      for (const current of [...active.keys()]) stop(current);
      return;
    }
    const animation = active.get(key);
    active.delete(key);
    animation?.cancel();
  }
  function play(key, target, frames, duration) {
    stop(key);
    if (reduced() || typeof target?.animate !== 'function') return;
    const animation = target.animate(frames, {duration, easing: 'cubic-bezier(.2,.75,.25,1)'});
    active.set(key, animation);
    const forget = () => { if (active.get(key) === animation) active.delete(key); };
    animation.finished.then(forget, forget);
  }
  return {play, stop};
}
