import { Field, InputType } from '@nestjs/graphql';
import { CompiledIdFilter, compileIdFilter, IdFilter } from './id-filter';

@InputType({ description: 'Compares the id of a related record.' })
export class RelatedIdWhere {
  @Field(() => IdFilter)
  id!: IdFilter;
}

@InputType({
  description:
    "Filters on a list of related records. A subset of Prisma's ListRelationFilter.",
})
export class RelatedIdsFilter {
  @Field(() => RelatedIdWhere, {
    nullable: true,
    description: 'At least one related record matches.',
  })
  some?: RelatedIdWhere | null;

  @Field(() => RelatedIdWhere, {
    nullable: true,
    description: 'No related record matches.',
  })
  none?: RelatedIdWhere | null;
}

type RelatedWhere<T> = T | Record<string, never>;

export const compileRelatedIds = <T>(
  filter: RelatedIdsFilter,
  toWhere: (ids: CompiledIdFilter) => T
): { some?: RelatedWhere<T>; none?: RelatedWhere<T> } | undefined => {
  const compileSide = (side: RelatedIdWhere): RelatedWhere<T> => {
    const ids = side.id && compileIdFilter(side.id);

    return ids ? toWhere(ids) : {};
  };

  if (!filter.some && !filter.none) {
    return undefined;
  }

  return {
    ...(filter.some && { some: compileSide(filter.some) }),
    ...(filter.none && { none: compileSide(filter.none) }),
  };
};
