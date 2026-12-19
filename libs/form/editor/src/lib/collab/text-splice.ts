export type TextDelta = readonly {
  readonly insert?: unknown;
  readonly retain?: number;
  readonly delete?: number;
}[];

const insertLength = (insert: unknown) =>
  typeof insert === 'string' ? insert.length : 1;

export function transformIndex(
  index: number,
  delta: TextDelta,
  assoc: number
): number {
  let position = index;
  let cursor = 0;

  for (const op of delta) {
    if (op.retain !== undefined) {
      cursor += op.retain;
    } else if (op.insert !== undefined) {
      const length = insertLength(op.insert);

      if (position > cursor || (position === cursor && assoc > 0)) {
        position += length;
      }

      cursor += length;
    } else if (op.delete !== undefined) {
      if (position > cursor) {
        position = Math.max(cursor, position - op.delete);
      }
    }
  }

  return position;
}

export function deltaEnd(delta: TextDelta): number {
  let cursor = 0;
  let end = 0;

  for (const op of delta) {
    if (op.retain !== undefined) {
      cursor += op.retain;
    } else if (op.insert !== undefined) {
      cursor += insertLength(op.insert);
      end = cursor;
    } else if (op.delete !== undefined) {
      end = cursor;
    }
  }

  return end;
}
