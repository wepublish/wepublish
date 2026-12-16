import { initialsOf } from './initials';

describe('initialsOf', () => {
  it('takes the first letter of the first two words, upper-cased', () => {
    expect(initialsOf('ada  lovelace byron')).toBe('AL');
    expect(initialsOf('Grace')).toBe('G');
    expect(initialsOf('')).toBe('');
  });
});
