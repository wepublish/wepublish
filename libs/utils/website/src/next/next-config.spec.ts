// @vitest-environment node
import { createRequire } from 'node:module';

type HeaderRule = { source: string; headers: { key: string; value: string }[] };

// Plain CommonJS, as Next loads it.
const nextConfig: { headers: () => Promise<HeaderRule[]> } =
  createRequire(__filename)('./next.config.js');

const productionHeaders = async () => {
  vi.stubEnv('NODE_ENV', 'production');

  try {
    return (await nextConfig.headers()) as HeaderRule[];
  } finally {
    vi.unstubAllEnvs();
  }
};

// A later rule for the same header wins in Next.
const lastValue = (rules: HeaderRule[], source: string, key: string) =>
  rules
    .filter(rule => rule.source === source)
    .flatMap(rule => rule.headers)
    .filter(header => header.key.toLowerCase() === key)
    .at(-1)?.value;

describe('next.config.js headers', () => {
  // Every token is a page of its own, and the token is the reader's.
  it.each(['/newsletter/unsubscribe/:path*', '/newsletter/issue/:path*'])(
    'never caches %s',
    async source => {
      const rules = await productionHeaders();

      expect(lastValue(rules, source, 'cache-control')).toBe('no-store');
      expect(rules.findIndex(rule => rule.source === source)).toBeGreaterThan(
        rules.findIndex(rule => rule.source === '/:path*')
      );
    }
  );

  it.each(['/newsletter/unsubscribe/:path*', '/newsletter/issue/:path*'])(
    'sends no referrer from %s',
    async source => {
      expect(
        lastValue(await productionHeaders(), source, 'referrer-policy')
      ).toBe('no-referrer');
    }
  );
});
