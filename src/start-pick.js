// Which of a scene's `starts` a launch opens on. Pure: the caller brings the random value and the stored index.

const isIndex = (count, i) => Number.isInteger(i) && i >= 0 && i < count;

// A start index from storage, the URL or a launch param; undefined unless it names one of `count` starts.
function parseIndex(count, value) {
  const i = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return isIndex(count, i) ? i : undefined;
}

// random: in [0, 1). last: the index the previous launch stored; it is left out of the draw, unless it is
// missing, junk or the only start there is.
export function pickStart(count, random, last) {
  const skip = count > 1 ? parseIndex(count, last) : undefined;
  if (skip === undefined) return Math.floor(random * count);
  const i = Math.floor(random * (count - 1));
  return i < skip ? i : i + 1;
}

// The testing override: the first of `values` that names a start, or undefined to pick at random.
export function startOverride(count, ...values) {
  return values.map((value) => parseIndex(count, value)).find((i) => i !== undefined);
}
