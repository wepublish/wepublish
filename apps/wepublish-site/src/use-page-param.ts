import { useSearch } from '@tanstack/react-router';
import { useReplaceSearch } from '@wepublish/utils/website/tanstack';
import { z } from 'zod';

const pageSchema = z.object({
  page: z.coerce.number().int().gte(1),
});

/** The page of a paged list in `?page=2`: the first without one or with one that is no page number */
export const pageFromSearch = (search: unknown) => {
  const parsed = pageSchema.safeParse(search);

  return parsed.success ? parsed.data.page : 1;
};

/**
 * The page of a paged list from the address. `setPage` changes it without
 * loading the document again.
 */
export const usePageParam = () => {
  const page = pageFromSearch(useSearch({ strict: false }));
  const replaceSearch = useReplaceSearch();

  const setPage = (value: number) =>
    replaceSearch(previous => ({ ...previous, page: value }));

  return { page, setPage };
};
