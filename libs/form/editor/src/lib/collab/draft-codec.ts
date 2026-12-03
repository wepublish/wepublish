type Box = { v: unknown };

const isDateBox = (value: unknown): value is { $date: number | null } =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).length === 1 &&
  '$date' in value &&
  (typeof value.$date === 'number' || value.$date === null);

export const encodeDraft = (value: unknown): string =>
  JSON.stringify({ v: value } satisfies Box, function (key, json: unknown) {
    const raw: unknown = (this as Record<string, unknown>)[key];

    return raw instanceof Date ? { $date: raw.getTime() } : json;
  });

export const decodeDraft = (encoded: string): unknown =>
  (
    JSON.parse(encoded, (_, value: unknown) =>
      isDateBox(value) ? new Date(value.$date ?? NaN) : value
    ) as Box
  ).v;
