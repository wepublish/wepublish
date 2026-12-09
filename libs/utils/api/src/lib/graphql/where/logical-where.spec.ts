import { Test } from '@nestjs/testing';
import {
  Args,
  Field,
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
  InputType,
  Query,
  Resolver,
} from '@nestjs/graphql';
import { GraphQLInputObjectType, GraphQLSchema } from 'graphql';
import { IdFilter } from './id-filter';
import { LogicalWhereOf } from './define-where';
import { LogicalWhere } from './logical-where';
import { RelatedIdsFilter } from './related-ids-filter';

@InputType({ isAbstract: true })
class ProbeWhereFields {
  @Field(() => IdFilter, { nullable: true })
  id?: IdFilter | null;

  @Field(() => RelatedIdsFilter, { nullable: true })
  tags?: RelatedIdsFilter | null;
}

const ProbeWhereInput = LogicalWhere(ProbeWhereFields, 'ProbeWhereInput');

@Resolver()
class ProbeResolver {
  @Query(() => Boolean)
  probe(
    @Args('where', { type: () => ProbeWhereInput, nullable: true })
    where?: LogicalWhereOf<ProbeWhereFields>
  ) {
    return true;
  }
}

describe('LogicalWhere', () => {
  let schema: GraphQLSchema;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();

    schema = await module.get(GraphQLSchemaFactory).create([ProbeResolver]);
  });

  it('adds AND, OR and NOT as lists of the input itself', () => {
    const where = schema.getType('ProbeWhereInput') as GraphQLInputObjectType;
    const fields = where.getFields();

    expect(String(fields['AND'].type)).toBe('[ProbeWhereInput!]');
    expect(String(fields['OR'].type)).toBe('[ProbeWhereInput!]');
    expect(String(fields['NOT'].type)).toBe('[ProbeWhereInput!]');
  });

  it('keeps the fields of the class it extends', () => {
    const where = schema.getType('ProbeWhereInput') as GraphQLInputObjectType;
    const fields = where.getFields();

    expect(String(fields['id'].type)).toBe('IdFilter');
    expect(String(fields['tags'].type)).toBe('RelatedIdsFilter');
  });

  it('shapes the operators like Prisma', () => {
    const idFilter = schema.getType('IdFilter') as GraphQLInputObjectType;
    const related = schema.getType(
      'RelatedIdsFilter'
    ) as GraphQLInputObjectType;
    const relatedWhere = schema.getType(
      'RelatedIdWhere'
    ) as GraphQLInputObjectType;

    expect(Object.keys(idFilter.getFields())).toEqual([
      'equals',
      'in',
      'notIn',
    ]);
    expect(Object.keys(related.getFields())).toEqual(['some', 'none']);
    expect(String(relatedWhere.getFields()['id'].type)).toBe('IdFilter!');
  });

  it('does not publish the abstract field class as a type of its own', () => {
    expect(schema.getType('ProbeWhereFields')).toBeUndefined();
  });
});
