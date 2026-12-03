type Id = { client: number; clock: number };

type Position = {
  type?: Id | null;
  tname?: null;
  item?: Id | null;
  assoc?: number | null;
};

export type CollabCursor = { anchor: Position; head: Position };

const INVALID = Symbol('invalid');

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

const sanitizeId = (value: unknown): Id | null | typeof INVALID => {
  if (value === null) {
    return null;
  }

  return (
      isRecord(value) && isCount(value['client']) && isCount(value['clock'])
    ) ?
      { client: value['client'], clock: value['clock'] }
    : INVALID;
};

const sanitizePosition = (value: unknown): Position | null => {
  if (!isRecord(value)) {
    return null;
  }

  const position: Position = {};

  for (const key of ['type', 'item'] as const) {
    if (key in value) {
      const id = sanitizeId(value[key]);

      if (id === INVALID) {
        return null;
      }

      position[key] = id;
    }
  }

  if ('tname' in value) {
    if (value['tname'] !== null) {
      return null;
    }

    position.tname = null;
  }

  if ((position.type == null) === (position.item == null)) {
    return null;
  }

  if ('assoc' in value) {
    const assoc = value['assoc'];

    if (assoc !== null && !Number.isSafeInteger(assoc)) {
      return null;
    }

    position.assoc = assoc as number | null;
  }

  return position;
};

export function sanitizeCursor(value: unknown): CollabCursor | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const anchor = sanitizePosition(value['anchor']);
  const head = sanitizePosition(value['head']);

  return anchor === null || head === null ? undefined : { anchor, head };
}
