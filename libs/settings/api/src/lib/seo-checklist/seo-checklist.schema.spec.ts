import { Test } from '@nestjs/testing';
import {
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
} from '@nestjs/graphql';
import { GraphQLObjectType, GraphQLSchema } from 'graphql';
import { SEO_CHECKLIST_ITEMS } from '@wepublish/utils';
import { SeoChecklistResolver } from './seo-checklist.resolver';

const itemIds = Object.keys(SEO_CHECKLIST_ITEMS);

describe('SEO checklist schema', () => {
  let schema: GraphQLSchema;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();

    schema = await module
      .get(GraphQLSchemaFactory)
      .create([SeoChecklistResolver]);
  });

  it('lists every item id and its title on updateSeoChecklistItem.itemId', () => {
    const description = schema
      .getMutationType()
      ?.getFields()
      ['updateSeoChecklistItem'].args.find(
        arg => arg.name === 'itemId'
      )?.description;

    for (const [id, title] of Object.entries(SEO_CHECKLIST_ITEMS)) {
      expect(description).toContain(`${id} (${title})`);
    }

    expect(description).toMatch(/any other id is refused/i);
    expect(description).toContain('seoChecklist.checks');
  });

  it('names the item ids and the automatic checks on seoChecklist', () => {
    const query = schema.getQueryType()?.getFields()['seoChecklist'];
    const completedItems = (
      schema.getType('SeoChecklist') as GraphQLObjectType
    ).getFields()['completedItems'].description;

    expect(query?.description).toContain('checks');
    expect(query?.description).toContain('completedItems');

    for (const id of itemIds) {
      expect(completedItems).toContain(id);
    }

    expect(completedItems).toContain('checks');
  });
});
