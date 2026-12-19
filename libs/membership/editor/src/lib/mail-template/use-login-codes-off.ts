import { useQuery } from '@apollo/client/react';
import { LoginCodeEnabledDocument } from '@wepublish/editor/api';

/**
 * Login codes are opt-in. Only an answer that arrived says they are off:
 * while it is on its way nothing is claimed.
 */
export const areLoginCodesOff = (data?: { loginCodeEnabled: boolean } | null) =>
  !!data && !data.loginCodeEnabled;

/**
 * Whether `{{purlCode}}` and `{{purlQr}}` stay empty in every mail and letter,
 * because login codes are not on for the medium (it lacks the feature, or has
 * not switched them on). The placeholder list then leaves them out.
 */
export function useLoginCodesOff() {
  const { data } = useQuery(LoginCodeEnabledDocument);

  return areLoginCodesOff(data);
}
