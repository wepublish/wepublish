import { Field, InputType, registerEnumType } from '@nestjs/graphql';
import { Prisma } from '@prisma/client';

export enum DateFilterComparison {
  GreaterThan = 'GreaterThan',
  GreaterThanOrEqual = 'GreaterThanOrEqual',
  Equal = 'Equal',
  LowerThan = 'LowerThan',
  LowerThanOrEqual = 'LowerThanOrEqual',
}

registerEnumType(DateFilterComparison, {
  name: 'DateFilterComparison',
  valuesMap: {
    GreaterThan: { description: 'After the date.' },
    GreaterThanOrEqual: { description: 'At or after the date.' },
    Equal: {
      description:
        'Exactly this moment, not the whole day. With date null: those without a date.',
    },
    LowerThan: { description: 'Before the date.' },
    LowerThanOrEqual: { description: 'At or before the date.' },
  },
});

@InputType()
export class DateFilter {
  @Field({
    nullable: true,
    description:
      'A plain day means midnight UTC. null works only with Equal; left out, the filter does nothing.',
  })
  date?: Date;
  @Field(() => DateFilterComparison, {
    description:
      'Sets the direction alone, also in filters whose name ends in From or To.',
  })
  comparison!: DateFilterComparison;
}

export const mapDateFilterToPrisma = (
  comparison: DateFilterComparison
): keyof Prisma.DateTimeFilter => {
  switch (comparison) {
    case DateFilterComparison.Equal: {
      return 'equals';
    }

    case DateFilterComparison.GreaterThan: {
      return 'gt';
    }

    case DateFilterComparison.GreaterThanOrEqual: {
      return 'gte';
    }

    case DateFilterComparison.LowerThan: {
      return 'lt';
    }

    case DateFilterComparison.LowerThanOrEqual: {
      return 'lte';
    }
  }

  throw new Error('Unimplemented comparison.');
};
