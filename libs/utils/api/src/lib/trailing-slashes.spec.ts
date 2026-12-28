import { trimTrailingSlashes } from './trailing-slashes';

describe('trimTrailingSlashes', () => {
  it.each([
    ['https://example.com/v1', 'https://example.com/v1'],
    ['https://example.com/v1/', 'https://example.com/v1'],
    ['https://example.com/v1///', 'https://example.com/v1'],
    ['///', ''],
    ['', ''],
  ])('turns %j into %j', (url, trimmed) => {
    expect(trimTrailingSlashes(url)).toBe(trimmed);
  });

  it('takes no longer for an address made to stop the API', () => {
    const url = `https://example.com${'/'.repeat(100_000)}x`;
    const start = performance.now();

    expect(trimTrailingSlashes(url)).toBe(url);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
