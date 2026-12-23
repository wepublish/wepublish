import { AllPermissions } from './permissions';

export const GRANTS_PERMISSIONS_NOT_HELD = 'GRANTS_PERMISSIONS_NOT_HELD';
export const HOLDS_PERMISSIONS_NOT_HELD = 'HOLDS_PERMISSIONS_NOT_HELD';
export const SIGNED_IN_AS_SOMEONE_ELSE =
  'This is not possible while signed in as someone else.';
export const MCP_CLIENT_PAUSED =
  'An administrator has paused this application. It can connect again once they resume it.';
export const MCP_SIGN_IN_AGAIN =
  'Sign in again to allow a connection: it needs a sign-in of the last 10 minutes.';
export const MCP_TWO_FACTOR_MISSING =
  'Set up two-factor authentication in the editor, then connect again.';

const KNOWN = new Set(AllPermissions.map(({ id }) => id));

export const permissionsNotHeld = (
  wanted: readonly string[],
  held: readonly string[]
) => [...new Set(wanted)].filter(id => KNOWN.has(id) && !held.includes(id));
