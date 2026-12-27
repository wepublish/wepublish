export type LoginResult = {
  userId: string;
  scopes: string[];
  privacyMode: boolean;
};

/**
 * Turns an OAuth interaction into a We.Publish user id. There is one today,
 * the editor ({@link EditorHandoffLoginProvider}); an external identity
 * provider would be another implementation of this interface.
 *
 * External identities are never mapped to a user by e-mail address: whoever
 * controls the external account can set or re-register any address. Only an
 * explicit link (provider + subject) that the user made while signed in may
 * map one.
 */
export interface LoginProvider {
  /** Where the browser goes to sign in and approve interaction `uid`. */
  start(uid: string): string;
  /** Who signed in for `uid`, read from the request the browser came back with; null if nobody did. */
  complete(
    uid: string,
    query: Record<string, unknown>
  ): Promise<LoginResult | null>;
}
