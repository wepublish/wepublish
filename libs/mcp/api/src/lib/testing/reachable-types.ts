import {
  getNamedType,
  GraphQLNamedType,
  GraphQLSchema,
  isInputObjectType,
  isInterfaceType,
  isObjectType,
  isUnionType,
} from 'graphql';

export const reachableTypes = (
  schema: GraphQLSchema,
  roots = [schema.getQueryType(), schema.getMutationType()]
) => {
  const seen = new Set<GraphQLNamedType>();
  const visit = (type: GraphQLNamedType) => {
    if (seen.has(type)) {
      return;
    }

    seen.add(type);

    if (isObjectType(type) || isInterfaceType(type)) {
      Object.values(type.getFields()).forEach(field =>
        [field, ...field.args].forEach(({ type }) => visit(getNamedType(type)))
      );
    }

    if (isInterfaceType(type)) {
      schema.getPossibleTypes(type).forEach(visit);
    }

    if (isUnionType(type)) {
      type.getTypes().forEach(visit);
    }

    if (isInputObjectType(type)) {
      Object.values(type.getFields()).forEach(field =>
        visit(getNamedType(field.type))
      );
    }
  };

  roots.filter(root => !!root).forEach(visit);

  return [...seen];
};
