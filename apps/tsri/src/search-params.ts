import { stringifySearchWith } from '@tanstack/react-router';

// TanStack's default JSON parsing turns ?q=2026 into a number and redirects to ?q="2026"; Next kept every value a string.
export const parseSearch = (search: string): Record<string, string> =>
  Object.fromEntries(new URLSearchParams(search));

export const stringifySearch = stringifySearchWith(value =>
  value instanceof Date ? value.toISOString() : JSON.stringify(value)
);
