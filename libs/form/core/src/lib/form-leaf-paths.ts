import type { z } from 'zod/v4';
import { withoutDefaults } from './cleared-value';
import { joinPath } from './field-path';
import { innermost, isCustomKind } from './kind';
import { fieldMeta } from './meta';
import { branchShape, discriminatedUnionOf, type Shape } from './schema-at';
import { accepts, defOf } from './zod-def';

const LOOKS_SECRET = /password|secret|token|api_?key|private_?key|credential/i;

const isSecret = (schema: z.ZodType, path: string) => {
  const { secret } = fieldMeta(schema);

  if (secret === undefined && LOOKS_SECRET.test(path.split('.').at(-1) ?? '')) {
    throw new Error(
      `The form field ${path} looks secret: give it .meta({ secret: true }) to keep it out of collaboration, or .meta({ secret: false }) to share it`
    );
  }

  return secret === true;
};

function requiredGroupShape(schema: z.ZodType): Shape | undefined {
  if (isCustomKind(schema)) {
    return undefined;
  }

  const def = defOf(innermost(schema));
  const plain = withoutDefaults(schema);

  if (
    def.type !== 'object' ||
    accepts(plain, null) ||
    accepts(plain, undefined)
  ) {
    return undefined;
  }

  return def.shape;
}

function leavesOf(shape: Shape, prefix: string): string[] {
  return Object.entries(shape).flatMap(([key, schema]) => {
    const path = joinPath(prefix, key);

    if (isSecret(schema, path)) {
      return [];
    }

    const group = requiredGroupShape(schema);

    return group === undefined ? [path] : leavesOf(group, path);
  });
}

export function formLeafPaths(schema: z.ZodType): string[] {
  const root = requiredGroupShape(schema);

  if (root !== undefined) {
    return leavesOf(root, '');
  }

  const union = discriminatedUnionOf(schema);
  const keys = new Map<string, boolean>();

  for (const branch of union?.branches ?? []) {
    for (const [key, field] of Object.entries(branchShape(branch) ?? {})) {
      keys.set(key, (keys.get(key) ?? false) || isSecret(field, key));
    }
  }

  return [...keys].filter(([, secret]) => !secret).map(([key]) => key);
}
