import styled from '@emotion/styled';

/** The plan family, «Nummer ZWÖLF»: a line of its own from md up. */
export const ZwoelfPlanNamePrefix = styled('span')`
  ${({ theme }) => theme.breakpoints.up('md')} {
    display: block;
  }
`;

/** « - » between family and plan: only where the name stays on one line. */
export const ZwoelfPlanNameDash = styled('span')`
  ${({ theme }) => theme.breakpoints.up('md')} {
    display: none;
  }
`;

const SEPARATOR = ' - ';

/**
 * A member plan's name in the plan cards of the subscribe wizard. On desktop
 * the cards sit side by side and «Nummer ZWÖLF - Fankurve» breaks after
 * «Nummer ZWÖLF», without the dash; on phones the full-width card keeps it on
 * one line. A name without « - » (Basic) stays as it is.
 */
export const ZwoelfPlanName = ({ name }: { name: string }) => {
  const at = name.indexOf(SEPARATOR);
  if (at < 0) {
    return <>{name}</>;
  }

  return (
    <>
      <ZwoelfPlanNamePrefix>{name.slice(0, at)}</ZwoelfPlanNamePrefix>
      <ZwoelfPlanNameDash>{SEPARATOR}</ZwoelfPlanNameDash>
      <span>{name.slice(at + SEPARATOR.length)}</span>
    </>
  );
};
