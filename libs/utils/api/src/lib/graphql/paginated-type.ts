import { Type } from '@nestjs/common';
import { Field, Int, ObjectType } from '@nestjs/graphql';

export const CURSOR_ID_DESCRIPTION =
  'Starts at the item with this id, itself included: for the next page pass endCursor with skip: 1.';

@ObjectType()
export class PageInfo {
  @Field()
  hasPreviousPage!: boolean;

  @Field()
  hasNextPage!: boolean;

  @Field({ nullable: true })
  startCursor?: string;

  @Field({
    nullable: true,
    description:
      'Id of the last item. For the next page pass it as cursorId together with skip: 1.',
  })
  endCursor?: string;
}

export interface PaginatedObjectType<T> {
  nodes: T[];
  totalCount: number;
  pageInfo: PageInfo;
}

export function PaginatedType<T>(
  classRef: Type<T>
): Type<PaginatedObjectType<T>> {
  @ObjectType()
  class PaginatedObjectTypeImpl implements PaginatedObjectType<T> {
    @Field(type => [classRef])
    nodes!: T[];

    @Field(() => Int, {
      description: 'All matches, not only the items on this page.',
    })
    totalCount!: number;

    @Field(type => PageInfo)
    pageInfo!: PageInfo;
  }

  return PaginatedObjectTypeImpl;
}
