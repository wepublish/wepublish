import { INestApplication } from '@nestjs/common';
import { GraphQLSchemaHost } from '@nestjs/graphql';

export const undescribedIn = async (
  app: INestApplication,
  queryName: string,
  typeNames: string[]
) => {
  const { schema } = app.get(GraphQLSchemaHost);
  const query = schema.getQueryType()?.getFields()[queryName];

  if (!query) {
    throw new Error(`There is no query ${queryName}`);
  }

  return [
    { path: queryName, description: query.description },
    ...query.args.map(({ name, description }) => ({
      path: `${queryName}(${name}:)`,
      description,
    })),
    ...typeNames.flatMap(typeName => {
      const type = schema.getType(typeName);

      if (!type || !('getFields' in type)) {
        throw new Error(`There is no type ${typeName}`);
      }

      return Object.values(type.getFields()).map(({ name, description }) => ({
        path: `${typeName}.${name}`,
        description,
      }));
    }),
  ]
    .filter(({ description }) => !description?.trim())
    .map(({ path }) => path);
};
