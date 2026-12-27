export type Row = Record<string, any>;

const OPERATORS = ['gte', 'lte', 'gt', 'lt', 'in', 'not'];

const matchesValue = (value: any, condition: any): boolean => {
  if (condition === null) {
    return value === null;
  }

  if (typeof condition !== 'object' || condition instanceof Date) {
    return +value === +condition || value === condition;
  }

  return Object.entries(condition).every(([operator, expected]: any) =>
    operator === 'not' ? !matchesValue(value, expected)
    : value === null ? false
    : operator === 'gte' ? value >= expected
    : operator === 'lte' ? value <= expected
    : operator === 'gt' ? value > expected
    : operator === 'lt' ? value < expected
    : expected.includes(value)
  );
};

export const matches = (row: Row | null, where: Row = {}): boolean =>
  row !== null &&
  Object.entries(where).every(([field, condition]) => {
    const value = row[field];

    if (condition?.some) {
      return value.some((child: Row) => matches(child, condition.some));
    }

    const isRelation =
      condition !== null &&
      typeof condition === 'object' &&
      !(condition instanceof Date) &&
      !Object.keys(condition).every(key => OPERATORS.includes(key));

    return isRelation ?
        matches(value, condition)
      : matchesValue(value, condition);
  });

export const groupRows = (rows: Row[], { by, where }: Row) => {
  const groups = new Map<string, Row>();

  for (const row of rows.filter(row => matches(row, where))) {
    const group = Object.fromEntries(
      by.map((field: string) => [field, row[field]])
    );
    const key = JSON.stringify(group);

    groups.set(key, {
      ...group,
      _count: (groups.get(key)?.['_count'] ?? 0) + 1,
    });
  }

  return [...groups.values()];
};
