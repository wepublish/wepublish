import { deltaEnd, transformIndex } from './text-splice';

describe('transformIndex', () => {
  it('shifts a position after an insert', () => {
    expect(transformIndex(5, [{ retain: 2 }, { insert: 'ab' }], -1)).toBe(7);
  });

  it('keeps a position before an insert', () => {
    expect(transformIndex(1, [{ retain: 2 }, { insert: 'ab' }], -1)).toBe(1);
  });

  it('keeps a collapsed caret exactly at the insert point', () => {
    expect(transformIndex(2, [{ retain: 2 }, { insert: 'ab' }], -1)).toBe(2);
  });

  it('moves a forward-associated position past an insert at it', () => {
    expect(transformIndex(2, [{ retain: 2 }, { insert: 'ab' }], 1)).toBe(4);
  });

  it('pulls a position after a delete back', () => {
    expect(transformIndex(6, [{ retain: 1 }, { delete: 2 }], -1)).toBe(4);
  });

  it('clamps a position inside a deleted range to its start', () => {
    expect(transformIndex(3, [{ retain: 1 }, { delete: 4 }], -1)).toBe(1);
  });

  it('applies several operations in order', () => {
    expect(
      transformIndex(
        4,
        [{ insert: 'x' }, { retain: 1 }, { delete: 1 }, { insert: 'yz' }],
        -1
      )
    ).toBe(6);
  });
});

describe('deltaEnd', () => {
  it('is the index after the last insert or delete', () => {
    expect(deltaEnd([{ retain: 2 }, { insert: 'ab' }, { retain: 3 }])).toBe(4);
    expect(deltaEnd([{ retain: 5 }, { delete: 2 }])).toBe(5);
  });
});
