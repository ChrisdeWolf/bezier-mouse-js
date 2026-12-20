const { floor, random } = Math;

/** Pick a random element of `items`. */
function choice<T>(items: T[]): T {
  return items[floor(random() * items.length)];
}

/** Random integer between `min` and `max`, inclusive. */
function randint(min: number, max: number): number {
  return floor(random() * (max - min + 1)) + min;
}

/**
 * Random helpers used when generating curves. Exported so they can be stubbed
 * to make paths deterministic in tests.
 */
const utils = { choice, randint };
export default utils;
