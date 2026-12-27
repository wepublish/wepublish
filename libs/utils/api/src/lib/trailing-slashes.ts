/**
 * A loop on purpose: the regex for it takes seconds for a long run of slashes
 * that something follows.
 */
export const trimTrailingSlashes = (url: string): string => {
  let end = url.length;

  while (url[end - 1] === '/') {
    end--;
  }

  return url.slice(0, end);
};
