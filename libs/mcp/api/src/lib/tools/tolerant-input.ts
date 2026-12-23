import {
  fromJsonSchema,
  type JsonSchemaType,
  type StandardSchemaWithJSON,
} from '@modelcontextprotocol/server';

type Property = {
  type?: string;
  enum?: string[];
  items?: Property;
  default?: unknown;
};

const parsed = (text: string) => {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
};

const isList = (value: unknown): value is unknown[] => Array.isArray(value);

const read = (property: Property, value: unknown): unknown => {
  switch (property.type) {
    case 'integer':
    case 'number':
      return (
        typeof value === 'string' && value.trim() ?
          Number.isFinite(Number(value)) ?
            Number(value)
          : value
        : value
      );
    case 'string': {
      if (typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
      }

      return typeof value === 'string' ?
          (property.enum?.find(
            option => option.toLowerCase() === value.trim().toLowerCase()
          ) ?? value)
        : value;
    }
    case 'object':
      return typeof value === 'string' ? parsed(value) : value;
    case 'array': {
      const list =
        typeof value === 'string' && /^\s*\[/.test(value) ?
          parsed(value)
        : value;
      const items = isList(list) ? list : [list];

      return items.map(item => read(property.items ?? {}, item));
    }
    default:
      return value;
  }
};

const isLeftOut = (property: Property | undefined, value: unknown) =>
  value === null ||
  value === undefined ||
  (value === '' &&
    !!property &&
    (!!property.enum || property.type !== 'string'));

export function tolerantInput<Input>(
  schema: JsonSchemaType
): StandardSchemaWithJSON<Input, Input> {
  const strict = fromJsonSchema<Input>(schema);
  const { properties = {} } = schema as {
    properties?: Record<string, Property>;
  };
  const names = Object.keys(properties);

  return {
    '~standard': {
      ...strict['~standard'],
      validate: input => {
        if (typeof input !== 'object' || input === null || isList(input)) {
          return strict['~standard'].validate(input ?? {});
        }

        const given = Object.entries(input).filter(
          ([name, value]) => !isLeftOut(properties[name], value)
        );
        const unknown = given
          .map(([name]) => name)
          .filter(name => !names.includes(name));

        if (unknown.length) {
          return {
            issues: [
              {
                message: `There is no argument ${unknown.join(', ')}. The arguments are: ${names.join(', ')}.`,
              },
            ],
          };
        }

        const values = Object.fromEntries([
          ...Object.entries(properties)
            .filter(([, property]) => property.default !== undefined)
            .map(([name, property]) => [name, property.default]),
          ...given.map(([name, value]) => [
            name,
            read(properties[name], value),
          ]),
        ]);
        const wrong = given.find(
          ([name]) =>
            properties[name].enum &&
            !properties[name].enum?.includes(values[name] as string)
        );

        return wrong ?
            {
              issues: [
                {
                  message: `${wrong[0]} has to be one of: ${properties[wrong[0]].enum?.join(', ')}.`,
                },
              ],
            }
          : strict['~standard'].validate(values);
      },
    },
  };
}
