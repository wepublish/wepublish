import { Query, Resolver } from '@nestjs/graphql';
import {
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
} from '@nestjs/graphql';
import { Test } from '@nestjs/testing';
import { PERMISSIONS_METADATA_KEY } from '@wepublish/permissions/api';
import { getNamedType, GraphQLObjectType, GraphQLSchema } from 'graphql';
import { DENIED_FIELDS } from '../graphql/denylist';
import { filterSchema } from '../graphql/schema-filter';
import { McpLoadResolver } from './mcp-load.resolver';

@Resolver()
class OtherResolver {
  @Query(() => String, { description: `Something MCP may read.` })
  something() {
    return 'x';
  }
}

const build = async () => {
  const module = await Test.createTestingModule({
    imports: [GraphQLSchemaBuilderModule],
  }).compile();

  return module
    .get(GraphQLSchemaFactory)
    .create([McpLoadResolver, OtherResolver]);
};

describe('McpLoadResolver', () => {
  let schema: GraphQLSchema;

  beforeAll(async () => {
    schema = await build();
  });

  it('shows the load to client admins only', () => {
    expect(
      (
        Reflect.getMetadata(
          PERMISSIONS_METADATA_KEY,
          McpLoadResolver.prototype.mcpClientLoad
        ) ?? []
      ).map(({ id }: { id: string }) => id)
    ).toEqual(['CAN_MANAGE_MCP_CLIENTS']);
  });

  it('is never reachable over MCP, at no level and with no privacy mode', () => {
    expect(DENIED_FIELDS.has('Query.mcpClientLoad')).toBe(true);
    expect(schema.getQueryType()?.getFields()['mcpClientLoad']).toBeDefined();

    for (const access of [
      { writeEnabled: false },
      { writeEnabled: true },
      { writeEnabled: true, dangerous: true },
      { writeEnabled: true, dangerous: true, personalData: true },
    ]) {
      const filtered = filterSchema(schema, access);

      expect(filtered.getQueryType()?.getFields()['mcpClientLoad']).toBe(
        undefined
      );
      expect(filtered.getQueryType()?.getFields()['something']).toBeDefined();
    }
  });

  it('describes every field, so the editor knows what it shows', () => {
    const field = schema.getQueryType()?.getFields()['mcpClientLoad'];
    const seen = new Set<string>();
    const undescribed: string[] = [];
    const walk = (type: GraphQLObjectType) => {
      if (seen.has(type.name)) {
        return;
      }

      seen.add(type.name);

      if (!type.description) {
        undescribed.push(type.name);
      }

      for (const child of Object.values(type.getFields())) {
        if (!child.description) {
          undescribed.push(`${type.name}.${child.name}`);
        }

        const named = getNamedType(child.type);

        if (named instanceof GraphQLObjectType) {
          walk(named);
        }
      }
    };

    walk(getNamedType(field?.type) as GraphQLObjectType);

    expect(field?.description).toBeTruthy();
    expect(
      field?.args.map(({ name, defaultValue }) => [name, defaultValue])
    ).toEqual([['minutes', 60]]);
    expect(undescribed).toEqual([]);
  });

  it.each([
    [60, 60],
    [5, 5],
    [0, 1],
    [-3, 1],
    [1000, 60],
  ])('answers %s minutes with %s', async (asked, listed) => {
    const read = vi.fn(async (minutes: number) => ({ minutes }));

    await new McpLoadResolver({ read } as never).mcpClientLoad(asked);

    expect(read).toHaveBeenCalledWith(listed);
  });
});
