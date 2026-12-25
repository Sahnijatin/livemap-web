/** A counter per key: `allow(key)` is false once a key was used `max` times in the current window. Memory only. */
export function limiter({ max, windowMs, maxKeys = 5000, now = Date.now }) {
  let start = now(), counts = new Map();
  return key => {
    if (now() - start >= windowMs) { start = now(); counts = new Map(); }
    const n = (counts.get(key) ?? 0) + 1;
    if (n > max || (n === 1 && counts.size >= maxKeys)) return false;
    counts.set(key, n);
    return true;
  };
}
