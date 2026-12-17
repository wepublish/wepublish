type Holder = Record<string | number, unknown>;

type Place = {
  holder: Holder;
  key: string | number;
  path: string;
  bytes: number;
};

const NOTE_ROOM = 160;
const CUT_AT_LEAST = 200;
const MAX_ROUNDS = 40;

const bytesOf = (value: unknown) =>
  Buffer.byteLength(JSON.stringify(value) ?? '');

const isHolder = (value: unknown): value is Holder =>
  typeof value === 'object' && value !== null;

const placesIn = (root: Holder) => {
  const lists: Place[] = [];
  const texts: Place[] = [];

  const visit = (holder: Holder, at: string): number =>
    Object.keys(holder).reduce((sum, key) => {
      const value = holder[key];
      const path = at ? `${at}.${key}` : key;
      const bytes = isHolder(value) ? visit(value, path) : bytesOf(value);
      const places =
        Array.isArray(value) ? lists
        : typeof value === 'string' ? texts
        : undefined;

      if (places && (value as ArrayLike<unknown>).length > 1) {
        places.push({ holder, key, path, bytes });
      }

      return sum + bytes + (Array.isArray(holder) ? 1 : key.length + 4);
    }, 2);

  visit(root, '');

  return {
    lists: lists.filter(({ bytes }) => bytes > CUT_AT_LEAST),
    texts,
  };
};

const isInside = (path: string, paths: Set<string>) => {
  for (
    let dot = path.indexOf('.');
    dot !== -1;
    dot = path.indexOf('.', dot + 1)
  ) {
    if (paths.has(path.slice(0, dot))) {
      return true;
    }
  }

  return false;
};

const largestOf = (places: Place[], excess: number) => {
  const chosen: Place[] = [];
  const paths = new Set<string>();
  let room = excess * 1.1;

  for (const place of places.sort((a, b) => b.bytes - a.bytes)) {
    if (chosen.length && room <= 0) {
      break;
    }

    if (!isInside(place.path, paths)) {
      chosen.push(place);
      paths.add(place.path);
      room -= place.bytes;
    }
  }

  return chosen;
};

const shortenList = (
  { holder, key, path, bytes }: Place,
  excess: number,
  count: number
) => {
  const list = holder[key] as unknown[];
  let room = bytes - excess;
  let shown = 0;

  while (shown < list.length && (room -= bytesOf(list[shown]) + 1) >= 0) {
    shown++;
  }

  shown = Math.min(Math.max(shown, 1), list.length - 1);
  holder[key] = list.slice(0, shown);

  const total = holder['totalCount'];

  return `${path}: the first ${shown} of ${count} entries${
    typeof total === 'number' && total > count ? ` (${total} in all)` : ''
  }, go on with skip raised by ${shown}`;
};

const shortenText = (
  { holder, key, path, bytes }: Place,
  excess: number,
  count: number
) => {
  const text = holder[key] as string;
  const shown = Math.max(
    0,
    Math.floor(text.length * Math.max(0, 1 - (excess + 8) / bytes))
  );

  holder[key] = `${text.slice(0, shown).replace(/[\ud800-\udbff]$/, '')}…`;

  return `${path}: the first ${shown} of ${count} characters`;
};

export function fitAnswer(answer: object, maxBytes: number): string {
  const whole = JSON.stringify(answer);

  if (Buffer.byteLength(whole) <= maxBytes) {
    return whole;
  }

  const parsed: Holder = JSON.parse(whole);
  const { data, ...rest } = 'data' in parsed ? parsed : { data: parsed };
  const root: Holder = isHolder(data) ? data : { data };
  const isWrapped = 'data' in parsed;
  const notes = new Map<string, string>();
  const counts = new Map<string, number>();

  const written = () => {
    const shown = [...notes.values()].slice(0, 5);
    const more = notes.size - shown.length;

    return JSON.stringify({
      truncated: `Too long, so something is missing. ${shown.join('; ')}${
        more > 0 ? `; and ${more} more` : ''
      }. Or ask for fewer fields.`,
      ...rest,
      ...(isWrapped ? { data: isHolder(data) ? root : root['data'] } : root),
    });
  };

  const cut = (
    places: Place[],
    shorten: typeof shortenList,
    excess: number
  ) => {
    const bytes = places.reduce((sum, place) => sum + place.bytes, 0);

    for (const place of places) {
      const { holder, key, path } = place;
      const count =
        counts.get(path) ?? (holder[key] as ArrayLike<unknown>).length;

      counts.set(path, count);
      notes.set(
        path,
        shorten(place, Math.ceil((excess * place.bytes) / bytes), count)
      );
    }
  };

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const text = written();
    const excess = Buffer.byteLength(text) - maxBytes;

    if (notes.size && excess <= 0) {
      return text;
    }

    const { lists, texts } = placesIn(root);
    const wanted = Math.max(excess, 0) + NOTE_ROOM;

    if (lists.length) {
      cut(largestOf(lists, wanted), shortenList, wanted);
    } else if (texts.length) {
      cut(largestOf(texts, wanted), shortenText, wanted);
    } else {
      break;
    }
  }

  return JSON.stringify({
    truncated: 'Too long. Ask for fewer fields.',
    data: null,
  });
}
