const ID =
  '(?:article|page|event|author|tag):([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|c[a-z0-9]{24})';
const WHOLE = new RegExp(`^${ID}$`);
const QUOTED = new RegExp(`"${ID}"`, 'g');

export const withPlainIds = <T>(value: T): T => {
  if (typeof value === 'string') {
    return value.replace(WHOLE, '$1') as T;
  }

  if (Array.isArray(value)) {
    return value.map(withPlainIds) as T;
  }

  return value && typeof value === 'object' ?
      (Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [key, withPlainIds(entry)])
      ) as T)
    : value;
};

export const withPlainIdsInDocument = (source: string) =>
  source.replace(QUOTED, '"$1"');
