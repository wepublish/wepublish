import { useRouter } from 'next/router';
import { z } from 'zod';

const pageSchema = z.object({
  page: z.coerce.number().int().gte(1),
});

/**
 * The page of a paged list from the address (`?page=2`): the first page
 * without one or with one that is not a page number. `setPage` changes it
 * without loading the page again.
 */
export const usePageParam = () => {
  const { query, replace } = useRouter();
  const parsed = pageSchema.safeParse(query);
  const page = parsed.success ? parsed.data.page : 1;

  const setPage = (value: number) =>
    replace({ query: { ...query, page: value } }, undefined, {
      shallow: true,
      scroll: true,
    });

  return { page, setPage };
};
