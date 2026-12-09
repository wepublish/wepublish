import { gql } from '@apollo/client';

const query = gql`
  query Greeting {
    greeting
  }
`;

const readTwice = async () => {
  const { getApiClient } = await import('./client');
  const { cache } = getApiClient('https://api.example.com', []);
  cache.writeQuery({ query, data: { greeting: 'Hello' } });

  return [cache.readQuery({ query }), cache.readQuery({ query })];
};

describe('getApiClient', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('skips result caching on the server, where a client serves one request', async () => {
    vi.stubGlobal('window', undefined);

    const [first, second] = await readTwice();

    expect(second).toEqual(first);
    expect(second).not.toBe(first);
  });

  it('keeps result caching in the browser', async () => {
    const [first, second] = await readTwice();

    expect(second).toBe(first);
  });
});
