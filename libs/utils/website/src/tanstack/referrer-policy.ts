// What the shared next.config.js#headers() sends, matched in any case like Next: no referrer from addresses carrying a token or code.
const NO_REFERRER =
  /^\/(login|confirm-email|welcome|profile)$|^\/(code|profile)\//i;

export const referrerPolicyFor = (pathname: string) =>
  NO_REFERRER.test(pathname) ? 'no-referrer' : (
    'strict-origin-when-cross-origin'
  );
