/**
 * Thrown when a provider of the provider registry is used while the medium has
 * no such integration set up. Nothing is broken then: the medium simply does
 * not use what was asked for.
 */
export class ProviderNotConfiguredError extends Error {
  constructor(label: string) {
    super(`No ${label} is configured.`);
    this.name = 'ProviderNotConfiguredError';
  }
}

/**
 * Whether there is a provider to talk to.
 *
 * The provider registry hands out one swappable object per kind of provider,
 * which stays truthy while no integration is loaded and throws
 * `ProviderNotConfiguredError` on any use, so `if (!provider)` never notices
 * a missing one. It answers `in` with false then, which is what this asks.
 */
export const isProviderLoaded = <T extends { id: string }>(
  provider: T | null | undefined
): provider is T => !!provider && 'id' in provider;
