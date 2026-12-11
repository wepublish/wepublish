export const count = (counts: Map<string, number>, key: string) =>
  counts.get(key) ?? 0;

export const adjust = (
  counts: Map<string, number>,
  key: string,
  by: number
) => {
  const next = count(counts, key) + by;

  if (next > 0) {
    counts.set(key, next);
  } else {
    counts.delete(key);
  }
};
