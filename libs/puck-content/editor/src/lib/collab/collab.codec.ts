import { ComponentData, Data } from '@puckeditor/core';

export const ROOT_ID = 'root';

export const ROOT_ZONE = `${ROOT_ID}:default-zone`;

export const RICH = { $rich: true } as const;

export type FlatDocument = {
  root: string;
  blocks: Map<string, string>;
  zones: Map<string, string[]>;
  rich: Map<string, unknown>;
};

type Block = { type: string; props: { id: string } & Record<string, unknown> };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isBlock = (value: unknown): value is Block =>
  isRecord(value) &&
  typeof value['type'] === 'string' &&
  isRecord(value['props']) &&
  typeof value['props']['id'] === 'string';

const isBlockList = (value: unknown): value is Block[] =>
  Array.isArray(value) && value.length > 0 && value.every(isBlock);

const isRich = (value: unknown) => isRecord(value) && value['type'] === 'doc';

const isRichMarker = (value: unknown) =>
  isRecord(value) && value['$rich'] === true;

const childPath = (path: string, key: string) =>
  path ? `${path}.${key}` : key;

export const zoneKey = (ownerId: string, path: string) => `${ownerId}:${path}`;

export const richKey = zoneKey;

export function flattenDocument(data: Data): FlatDocument {
  const flat: FlatDocument = {
    root: '',
    blocks: new Map(),
    zones: new Map(),
    rich: new Map(),
  };

  const flattenBlock = (block: Block) => {
    const props = walk(block.props.id, block.props, '');

    flat.blocks.set(
      block.props.id,
      JSON.stringify({ type: block.type, props })
    );

    return block.props.id;
  };

  const walk = (ownerId: string, value: unknown, path: string): unknown => {
    if (isBlockList(value)) {
      flat.zones.set(zoneKey(ownerId, path), value.map(flattenBlock));

      return [];
    }

    if (Array.isArray(value)) {
      return value.map((item, index) =>
        walk(ownerId, item, `${path}[${index}]`)
      );
    }

    if (isRich(value)) {
      flat.rich.set(richKey(ownerId, path), value);

      return RICH;
    }

    if (isRecord(value)) {
      return Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [
          key,
          walk(ownerId, entry, childPath(path, key)),
        ])
      );
    }

    return value;
  };

  flat.zones.set(ROOT_ZONE, []);
  flat.root = JSON.stringify(walk(ROOT_ID, data.root.props ?? {}, ''));
  flat.zones.set(ROOT_ZONE, (data.content as Block[]).map(flattenBlock));

  return flat;
}

const pathTokens = (path: string) =>
  path
    .split(/[.[\]]/)
    .filter(Boolean)
    .map(token => (/^\d+$/.test(token) ? Number(token) : token));

const setAt = (target: unknown, path: string, value: unknown) => {
  const tokens = pathTokens(path);
  let current = target;

  for (const token of tokens.slice(0, -1)) {
    current = (current as Record<string | number, unknown>)?.[token];

    if (typeof current !== 'object' || current === null) {
      return;
    }
  }

  (current as Record<string | number, unknown>)[tokens[tokens.length - 1]] =
    value;
};

export function inflateDocument(
  flat: FlatDocument,
  richOf: (key: string) => unknown
): Data {
  const placed = new Set<string>();
  const zonesOf = new Map<string, [string, string[]][]>();

  flat.zones.forEach((ids, key) => {
    const separator = key.indexOf(':');
    const owner = key.slice(0, separator);

    zonesOf.set(owner, [
      ...(zonesOf.get(owner) ?? []),
      [key.slice(separator + 1), ids],
    ]);
  });

  const restore = (ownerId: string, value: unknown, path: string): unknown => {
    if (isRichMarker(value)) {
      return richOf(richKey(ownerId, path)) ?? { type: 'doc', content: [] };
    }

    if (Array.isArray(value)) {
      return value.map((item, index) =>
        restore(ownerId, item, `${path}[${index}]`)
      );
    }

    if (isRecord(value)) {
      return Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [
          key,
          restore(ownerId, entry, childPath(path, key)),
        ])
      );
    }

    return value;
  };

  const children = (ids: string[]) =>
    ids.flatMap(id => {
      const block = build(id);

      return block ? [block] : [];
    });

  const fillZones = (ownerId: string, props: unknown) => {
    for (const [path, ids] of zonesOf.get(ownerId) ?? []) {
      if (ownerId === ROOT_ID && path === 'default-zone') {
        continue;
      }

      setAt(props, path, children(ids));
    }
  };

  const build = (id: string): ComponentData | null => {
    const record = flat.blocks.get(id);

    if (record === undefined || placed.has(id)) {
      return null;
    }

    placed.add(id);

    const { type, props } = JSON.parse(record) as Block;
    const restored = restore(id, props, '') as Block['props'];

    fillZones(id, restored);

    return { type, props: restored };
  };

  const rootProps = restore(ROOT_ID, JSON.parse(flat.root || '{}'), '');

  fillZones(ROOT_ID, rootProps);

  return {
    root: { props: rootProps as Data['root']['props'] },
    content: children(flat.zones.get(ROOT_ZONE) ?? []),
  };
}
