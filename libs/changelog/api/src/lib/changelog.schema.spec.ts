import { Test } from '@nestjs/testing';
import {
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
} from '@nestjs/graphql';
import { GraphQLInputObjectType, GraphQLSchema } from 'graphql';
import { ChangelogResolver } from './changelog.resolver';

describe('changelog schema', () => {
  let schema: GraphQLSchema;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();

    schema = await module.get(GraphQLSchemaFactory).create([ChangelogResolver]);
  });

  it('says on changelogEntries that it is what is new in We.Publish, and how to find what is still to do', () => {
    const { description } = schema.getQueryType()!.getFields()[
      'changelogEntries'
    ];

    expect(description).toMatch(/^What is new in We\.Publish/);
    expect(description).toMatch(
      /filter: \{ actionRequired: true, confirmed: false \}/
    );
  });

  it('says what each filter of the changelog keeps', () => {
    const fields = (
      schema.getType('ChangelogEntryFilter') as GraphQLInputObjectType
    ).getFields();

    expect(fields['actionRequired'].description).toMatch(
      /medium itself has to do something/
    );
    expect(fields['confirmed'].description).toMatch(/false: only those not/);
  });
});
