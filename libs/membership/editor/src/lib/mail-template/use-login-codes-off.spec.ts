import { areLoginCodesOff } from './use-login-codes-off';

describe('areLoginCodesOff', () => {
  it('is true while login codes are off for the medium', () => {
    expect(areLoginCodesOff({ loginCodeEnabled: false })).toBe(true);
  });

  it('is false once they are on', () => {
    expect(areLoginCodesOff({ loginCodeEnabled: true })).toBe(false);
  });

  // Unknown is not off: nothing is hidden while the answer is on its way.
  it('is false while that is not known', () => {
    expect(areLoginCodesOff(undefined)).toBe(false);
  });
});
