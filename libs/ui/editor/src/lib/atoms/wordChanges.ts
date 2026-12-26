export type WordChange = {
  start: number;
  end: number;
  text: string;
};

const TOKEN = /[\p{L}\p{N}]+|\s+|[^\p{L}\p{N}\s]/gu;
const MAX_COMPARISONS = 1_000_000;

// The places where two wordings differ, as offsets into the first one.
export function wordChanges(before: string, after: string): WordChange[] {
  const left = before.match(TOKEN) ?? [];
  const right = after.match(TOKEN) ?? [];

  if (left.length * right.length > MAX_COMPARISONS) {
    return [{ start: 0, end: before.length, text: after }];
  }

  // common[i][j]: how many tokens left[i…] and right[j…] have in common
  const common = Array.from({ length: left.length + 1 }, () =>
    new Array<number>(right.length + 1).fill(0)
  );

  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      common[i][j] =
        left[i] === right[j] ?
          common[i + 1][j + 1] + 1
        : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }

  const changes: WordChange[] = [];
  let open: WordChange | undefined;
  let offset = 0;
  let i = 0;
  let j = 0;

  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i] === right[j]) {
      open = undefined;
      offset += left[i].length;
      i++;
      j++;
      continue;
    }

    if (!open) {
      open = { start: offset, end: offset, text: '' };
      changes.push(open);
    }

    if (
      j >= right.length ||
      (i < left.length && common[i + 1][j] >= common[i][j + 1])
    ) {
      offset += left[i].length;
      open.end = offset;
      i++;
    } else {
      open.text += right[j];
      j++;
    }
  }

  return changes;
}
