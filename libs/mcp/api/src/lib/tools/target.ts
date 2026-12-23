import { Permission } from '@wepublish/permissions/api';
import { OperationRefused } from '../graphql/operation-guard';
import { ToolContext } from './content-tool';
import { mayBeSlug, Reference, referenceOf } from './links';

export type Kind = 'article' | 'page';

type Needs = Record<Kind, Pick<Permission, 'id'>[]>;

export const assertMay = (
  verb: string,
  kind: Kind,
  needs: Needs,
  { can }: ToolContext
) => {
  const missing = needs[kind].filter(permission => !can(permission));

  if (missing.length) {
    throw new OperationRefused(
      `The signed-in person may not ${verb} ${kind}s: their role lacks ${missing.map(({ id }) => id).join(', ')}. Tell them.`
    );
  }
};

export async function findTarget<Content>(
  given: string,
  {
    verb,
    needs,
    read,
  }: {
    verb: string;
    needs: Needs;
    read: (
      kind: Kind,
      reference: Pick<Reference, 'id' | 'slug'>
    ) => Promise<Content | null | undefined>;
  },
  context: ToolContext
) {
  const { type: named, ...reference } = referenceOf(given, context) ?? {};
  const type = named === 'article' || named === 'page' ? named : undefined;

  if ((named && !type) || (!reference.id && reference.slug == null)) {
    throw new OperationRefused(
      'This works only with articles and pages. Send the id from search: article:… or page:….'
    );
  }

  const may = (kind: Kind) => needs[kind].every(context.can);

  if (type || !may('page')) {
    assertMay(verb, type ?? 'article', needs, context);
  }

  const kinds = type ? [type] : (['article', 'page'] as const);
  const tries =
    reference.id && mayBeSlug(reference.id) ?
      [reference, { slug: reference.id }]
    : [reference];

  for (const kind of kinds.filter(may)) {
    for (const tried of tries) {
      const content = await read(kind, tried);

      if (content) {
        return { kind, content };
      }
    }
  }

  const skipped = kinds.find(kind => !may(kind));

  if (skipped) {
    assertMay(verb, skipped, needs, context);
  }

  throw new OperationRefused(
    `There is no ${type ?? 'article or page'} "${given.slice(0, 100)}" (any more). Find the right id with search; if search does not find it either, it was deleted or never existed: tell the person and do not make it again.`
  );
}
