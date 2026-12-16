import { Type } from '@nestjs/common';
import { Field, InputType } from '@nestjs/graphql';
import { LogicalWhereOf } from './define-where';

export function LogicalWhere<F extends object>(
  Fields: Type<F>,
  name: string
): Type<LogicalWhereOf<F>> {
  @InputType(name)
  class Where extends (Fields as Type<object>) {
    @Field(() => [Where], {
      nullable: true,
      description: 'All of these conditions must match.',
    })
    AND?: Where[] | null;

    @Field(() => [Where], {
      nullable: true,
      description: 'At least one of these conditions must match.',
    })
    OR?: Where[] | null;

    @Field(() => [Where], {
      nullable: true,
      description: 'None of these conditions may match.',
    })
    NOT?: Where[] | null;
  }

  return Where as unknown as Type<LogicalWhereOf<F>>;
}
