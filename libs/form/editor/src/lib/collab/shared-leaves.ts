import {
  formLeafPaths,
  resolveKind,
  schemaAt,
  type AnyFormSchema,
} from '@wepublish/form/core';

export type SharedKind = 'text' | 'richText';

const sharedKind = (schema: AnyFormSchema, path: string): SharedKind | null => {
  const field = schemaAt(schema, path);
  const resolved = field === undefined ? undefined : resolveKind(field);

  if (resolved === undefined) {
    return null;
  }

  if (resolved.kind === 'richText') {
    return 'richText';
  }

  return (
      resolved.kind === 'textarea' ||
        (resolved.kind === 'string' && !resolved.custom)
    ) ?
      'text'
    : null;
};

export function sharedLeaves(schema: AnyFormSchema): Map<string, SharedKind> {
  const leaves = new Map<string, SharedKind>();

  if (resolveKind(schema)?.kind !== 'object') {
    return leaves;
  }

  for (const path of formLeafPaths(schema)) {
    const kind = sharedKind(schema, path);

    if (kind !== null) {
      leaves.set(path, kind);
    }
  }

  return leaves;
}
