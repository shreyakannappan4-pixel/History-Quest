/**
 * Restricts a number to the inclusive range [min, max].
 */
export function clamp(value, min, max) {
  if (min > max) {
    throw new RangeError('min must be less than or equal to max');
  }
  return Math.min(Math.max(value, min), max);
}

/**
 * Linearly interpolates between start and end by factor t.
 */
export function lerp(start, end, t) {
  return start + (end - start) * t;
}

/**
 * Returns the Euclidean distance between two 2D points.
 */
export function distance(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

/**
 * Wraps a number inside the half-open interval [min, max).
 */
export function wrap(value, min, max) {
  const span = max - min;
  if (span <= 0) {
    throw new RangeError('max must be greater than min');
  }
  return ((((value - min) % span) + span) % span) + min;
}

/**
 * Returns a deterministic PRNG function (Mulberry32) producing values in [0, 1).
 */
export function createSeededRandom(seed = 1) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
