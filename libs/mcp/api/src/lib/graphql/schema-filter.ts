import {
  buildASTSchema,
  DefinitionNode,
  DocumentNode,
  FieldDefinitionNode,
  getNamedType,
  GraphQLSchema,
  InputValueDefinitionNode,
  isInterfaceType,
  isObjectType,
  isUnionType,
  Kind,
  NamedTypeNode,
  parse,
  printSchema,
  TypeNode,
} from 'graphql';
import {
  DENIED_FIELDS,
  DENIED_TYPES,
  PERSONAL_FIELDS,
  PERSONAL_TYPES,
  RISKY_FIELDS,
} from './denylist';

type SchemaAccess = {
  writeEnabled: boolean;
  dangerous?: boolean;
  personalData?: boolean;
};

const namedTypeOf = (type: TypeNode): string =>
  type.kind === Kind.NAMED_TYPE ? type.name.value : namedTypeOf(type.type);

/**
 * Everything the denylist takes away at this level, propagated so the
 * result is still a valid schema: a field denied on an interface goes from
 * its implementations too (and the other way round), and a type left without
 * fields or members goes as well.
 */
function deniedCoordinates(
  schema: GraphQLSchema,
  { dangerous, personalData }: SchemaAccess
) {
  const types = new Set([
    ...DENIED_TYPES,
    ...(personalData ? [] : PERSONAL_TYPES),
  ]);
  const fields = new Set([
    ...DENIED_FIELDS,
    ...(dangerous ? [] : RISKY_FIELDS),
    ...(personalData ? [] : PERSONAL_FIELDS),
  ]);

  for (let changed = true; changed;) {
    changed = false;

    const deny = (set: Set<string>, value: string) => {
      if (!set.has(value)) {
        set.add(value);
        changed = true;
      }
    };

    for (const type of Object.values(schema.getTypeMap())) {
      if (isObjectType(type) || isInterfaceType(type)) {
        const names = Object.keys(type.getFields());

        for (const [name, field] of Object.entries(type.getFields())) {
          if (types.has(getNamedType(field.type).name)) {
            deny(fields, `${type.name}.${name}`);
          }
        }

        for (const iface of type.getInterfaces()) {
          for (const name of names) {
            if (
              fields.has(`${iface.name}.${name}`) ||
              (fields.has(`${type.name}.${name}`) && name in iface.getFields())
            ) {
              deny(fields, `${type.name}.${name}`);
              deny(fields, `${iface.name}.${name}`);
            }
          }
        }

        if (
          !types.has(type.name) &&
          names.every(name => fields.has(`${type.name}.${name}`))
        ) {
          deny(types, type.name);
        }
      }

      if (
        isUnionType(type) &&
        !types.has(type.name) &&
        type.getTypes().every(member => types.has(member.name))
      ) {
        deny(types, type.name);
      }
    }
  }

  return { types, fields };
}

const typeName = (definition: DefinitionNode) =>
  'name' in definition && definition.name ? definition.name.value : undefined;

/**
 * The schema /mcp shows and checks documents and variables against: without
 * denied types, fields and arguments, without the risky ones unless `dangerous`,
 * without personal data unless `personalData`, without subscriptions, and
 * without mutations unless writing is switched on. It has
 * no resolvers; operations still run on the real schema once they passed
 * validation against this one.
 */
export function filterSchema(
  schema: GraphQLSchema,
  access: SchemaAccess
): GraphQLSchema {
  const { writeEnabled } = access;
  const denied = deniedCoordinates(schema, access);
  const mutationName = schema.getMutationType()?.name;
  const subscriptionName = schema.getSubscriptionType()?.name;

  const removedType = (name: string | undefined) =>
    !!name &&
    (denied.types.has(name) ||
      name === subscriptionName ||
      (!writeEnabled && name === mutationName));

  const keepField = (parent: string) => (field: FieldDefinitionNode) =>
    !denied.fields.has(`${parent}.${field.name.value}`) &&
    !removedType(namedTypeOf(field.type));

  const keepArguments = (parent: string) => (field: FieldDefinitionNode) => ({
    ...field,
    arguments: field.arguments?.filter(
      argument =>
        !denied.fields.has(
          `${parent}.${field.name.value}(${argument.name.value}:)`
        )
    ),
  });

  const keepInput = (parent: string) => (field: InputValueDefinitionNode) =>
    !denied.fields.has(`${parent}.${field.name.value}`);

  const keepMember = (member: NamedTypeNode) => !removedType(member.name.value);

  const document = parse(printSchema(schema));

  const definitions = document.definitions.flatMap(
    (definition): DefinitionNode[] => {
      if (removedType(typeName(definition))) {
        return [];
      }

      switch (definition.kind) {
        case Kind.SCHEMA_DEFINITION:
          return [
            {
              ...definition,
              operationTypes: definition.operationTypes.filter(
                operation => !removedType(operation.type.name.value)
              ),
            },
          ];

        case Kind.OBJECT_TYPE_DEFINITION:
        case Kind.INTERFACE_TYPE_DEFINITION:
          return [
            {
              ...definition,
              fields: definition.fields
                ?.filter(keepField(definition.name.value))
                .map(keepArguments(definition.name.value)),
              interfaces: definition.interfaces?.filter(keepMember),
            },
          ];

        case Kind.INPUT_OBJECT_TYPE_DEFINITION:
          return [
            {
              ...definition,
              fields: definition.fields?.filter(
                keepInput(definition.name.value)
              ),
            },
          ];

        case Kind.ENUM_TYPE_DEFINITION:
          return [
            {
              ...definition,
              values: definition.values?.filter(
                ({ name }) =>
                  !denied.fields.has(`${definition.name.value}.${name.value}`)
              ),
            },
          ];

        case Kind.UNION_TYPE_DEFINITION:
          return [
            { ...definition, types: definition.types?.filter(keepMember) },
          ];

        default:
          return [definition];
      }
    }
  );

  return buildASTSchema({ ...document, definitions } as DocumentNode);
}
