import {
  isProviderLoaded,
  ProviderNotConfiguredError,
} from './provider-loaded';

/** What the provider registry hands out while no integration is set up. */
const unloadedProvider = () =>
  new Proxy({} as { id: string }, {
    get() {
      throw new ProviderNotConfiguredError('letter provider');
    },
    has: () => false,
  });

describe('isProviderLoaded', () => {
  it('is true for a provider', () => {
    expect(isProviderLoaded({ id: 'pingen' })).toBe(true);
  });

  it('is false without one', () => {
    expect(isProviderLoaded(undefined)).toBe(false);
    expect(isProviderLoaded(null)).toBe(false);
  });

  it('is false for the registry placeholder, without touching it', () => {
    expect(isProviderLoaded(unloadedProvider())).toBe(false);
  });
});

describe('ProviderNotConfiguredError', () => {
  it('says which provider is missing', () => {
    const error = new ProviderNotConfiguredError('letter provider');

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('No letter provider is configured.');
  });
});
