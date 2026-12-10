// Device detection + quality resolution (pure-ish, safe in Node).
export function isTouchDevice() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const fine = window.matchMedia?.('(any-pointer: fine)').matches ?? false;
  const points = navigator.maxTouchPoints || 0;
  const mobileUA = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
  return coarse || mobileUA || (points > 1 && !fine);
}

export function isIPad() {
  if (typeof navigator === 'undefined') return false;
  return /iPad/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
}

/** Resolve the 'auto' quality setting for the current device. */
export function resolveQuality(setting) {
  if (setting && setting !== 'auto') return setting;
  if (!isTouchDevice()) return 'high';
  if (typeof screen === 'undefined') return 'medium';
  const minDim = Math.min(screen.width || 1024, screen.height || 768);
  return minDim <= 500 ? 'low' : 'medium';
}
