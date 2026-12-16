import { AllPermissions } from './permissions';

export const GRANTS_PERMISSIONS_NOT_HELD = 'GRANTS_PERMISSIONS_NOT_HELD';
export const HOLDS_PERMISSIONS_NOT_HELD = 'HOLDS_PERMISSIONS_NOT_HELD';

const KNOWN = new Set(AllPermissions.map(({ id }) => id));

export const permissionsNotHeld = (
  wanted: readonly string[],
  held: readonly string[]
) => [...new Set(wanted)].filter(id => KNOWN.has(id) && !held.includes(id));
