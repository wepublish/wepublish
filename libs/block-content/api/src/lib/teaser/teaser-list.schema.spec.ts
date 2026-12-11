import { Test } from '@nestjs/testing';
import {
  Args,
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
  Mutation,
  Query,
  Resolver,
} from '@nestjs/graphql';
import {
  GraphQLInputObjectType,
  GraphQLObjectType,
  GraphQLSchema,
} from 'graphql';
import { BaseBlockResolver } from '../base-block.resolver';
import { TeaserListBlock, TeaserListBlockInput } from './teaser-list.model';

@Resolver()
class ProbeResolver {
  @Query(() => TeaserListBlock)
  teaserList() {
    return null as never;
  }

  @Mutation(() => TeaserListBlock)
  setTeaserList(@Args('input') input: TeaserListBlockInput) {
    return input as never;
  }
}

describe('teaser list filter schema', () => {
  let schema: GraphQLSchema;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();

    schema = await module
      .get(GraphQLSchemaFactory)
      .create([ProbeResolver, BaseBlockResolver]);
  });

  it('reads the rules back as one JSON object, whatever their depth', () => {
    const filter = schema.getType('TeaserListBlockFilter') as GraphQLObjectType;

    expect(String(filter.getFields()['where'].type)).toBe('JSONObject');
  });

  it('takes the rules as a typed input', () => {
    const filter = schema.getType(
      'TeaserListBlockFilterInput'
    ) as GraphQLInputObjectType;

    expect(String(filter.getFields()['where'].type)).toBe('TeaserWhereInput');
  });

  it('offers id and tags, combined with AND, OR and NOT', () => {
    const where = schema.getType('TeaserWhereInput') as GraphQLInputObjectType;

    expect(Object.keys(where.getFields()).sort()).toEqual([
      'AND',
      'NOT',
      'OR',
      'id',
      'tags',
    ]);
  });
});
