import { Test } from '@nestjs/testing';
import {
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
} from '@nestjs/graphql';
import { GraphQLSchema } from 'graphql';
import { PrintIssueResolver } from './print-issue.resolver';

describe('print issue schema', () => {
  let schema: GraphQLSchema;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();

    schema = await module
      .get(GraphQLSchemaFactory)
      .create([PrintIssueResolver]);
  });

  it('says on the first line of printIssues that an empty list means there are none yet', () => {
    const [firstLine] = schema
      .getQueryType()!
      .getFields()
      ['printIssues'].description!.split('\n');

    expect(firstLine).toMatch(/newest first/);
    expect(firstLine).toMatch(/empty list means none has been created yet/i);
  });
});
