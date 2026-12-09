import { Field, InputType } from '@nestjs/graphql';

@InputType({
  description: "Compares an id. A subset of Prisma's StringFilter.",
})
export class IdFilter {
  @Field(() => String, { nullable: true })
  equals?: string | null;

  @Field(() => [String], { nullable: true })
  in?: string[] | null;

  @Field(() => [String], { nullable: true })
  notIn?: string[] | null;
}

export type CompiledIdFilter = {
  equals?: string;
  in?: string[];
  notIn?: string[];
};

export const compileIdFilter = (
  filter: IdFilter
): CompiledIdFilter | undefined => {
  const compiled: CompiledIdFilter = {};

  if (filter.equals != null) {
    compiled.equals = filter.equals;
  }

  if (filter.in != null) {
    compiled.in = filter.in;
  }

  if (filter.notIn != null) {
    compiled.notIn = filter.notIn;
  }

  return Object.keys(compiled).length ? compiled : undefined;
};

export const compileIdWhere = (filter: IdFilter) => {
  const id = compileIdFilter(filter);

  return id && { id };
};
