import {
  eventListSearchSchema,
  loginSearchSchema,
  pageSearchSchema,
  searchPageSearchSchema,
} from '@wepublish/utils/website/tanstack';
import { z } from 'zod';

import { parseSearch, stringifySearch } from './search-params';

const schemas: Record<string, z.ZodTypeAny> = {
  event: eventListSearchSchema,
  login: loginSearchSchema,
  page: pageSearchSchema,
  search: searchPageSearchSchema,
};

// What TanStack redirects a cold load to: the url's search with the validated values laid over it.
const canonical = (schema: string, search: string) => {
  const raw = parseSearch(search);

  return stringifySearch({ ...raw, ...schemas[schema].parse(raw) });
};

describe('search params', () => {
  it('reads every value as the string in the url, like next/router', () => {
    expect(parseSearch('?q=2026&mail=12345&upcomingOnly=false')).toEqual({
      q: '2026',
      mail: '12345',
      upcomingOnly: 'false',
    });
  });

  it.each([
    ['search', '?q=2026'],
    ['search', '?q=true&page=2'],
    ['login', '?mail=12345'],
    ['login', '?jwt=abc&intended=%2Fprofile'],
    [
      'event',
      '?from=2026-12-12T00%3A00%3A00.000Z&to=2026-12-12T23%3A59%3A59.999Z',
    ],
    ['event', '?upcomingOnly=false&page=2'],
    ['page', '?page=3'],
  ])('keeps %s %s', (schema, search) => {
    expect(canonical(schema, search)).toBe(search);
  });

  it.each([
    ['event', '?from=garbage&to=x'],
    ['event', '?upcomingOnly=abc&page=abc'],
    ['page', '?page=abc'],
    ['page', '?page=0'],
    ['search', '?page=abc'],
  ])(
    'drops from %s what it cannot read in %s instead of failing',
    (schema, search) => {
      expect(canonical(schema, search)).toBe('');
    }
  );
});
