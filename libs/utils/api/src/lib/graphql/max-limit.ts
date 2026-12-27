const MaxResultsPerPage = 100;

export const TAKE_DESCRIPTION =
  'At most 100: a higher number is cut to 100 without an error.';

export const getMaxTake = (take: number) =>
  Math.max(0, Math.min(take, MaxResultsPerPage));
