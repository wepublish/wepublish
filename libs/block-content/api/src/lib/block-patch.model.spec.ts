import { BadRequestException } from '@nestjs/common';
import { BlockContentInput } from './block-content.model';
import { applyBlockPatch } from './block-patch.model';

const stored = [
  { type: 'title', title: 'Stored', legacy: true },
  { type: 'html', html: '<script></script>' },
  { type: 'blockFromTheFuture', anything: { nested: [1, 2] } },
];

const content = (title: string): BlockContentInput => ({ title: { title } });

describe('applyBlockPatch', () => {
  it('takes over stored blocks exactly as they are, in the order given', () => {
    const blocks = applyBlockPatch(stored, [
      { keep: 2 },
      { content: content('New') },
      { keep: 1 },
    ]);

    expect(blocks).toEqual([
      stored[2],
      { type: 'title', title: 'New' },
      stored[1],
    ]);
    expect(blocks[0]).toBe(stored[2]);
  });

  it('leaves out what is not in the list', () => {
    expect(applyBlockPatch(stored, [])).toEqual([]);
  });

  it.each([
    [{}, 'exactly one of keep and content'],
    [{ keep: 0, content: content('x') }, 'exactly one of keep and content'],
    [{ keep: null, content: null }, 'exactly one of keep and content'],
    [{ keep: 3 }, 'there is no block 3'],
    [{ keep: -1 }, 'there is no block -1'],
  ])('refuses %j', (entry, message) => {
    expect(() => applyBlockPatch(stored, [entry as never])).toThrow(
      BadRequestException
    );
    expect(() => applyBlockPatch(stored, [entry as never])).toThrow(message);
  });

  it('refuses to take over the same block twice', () => {
    expect(() => applyBlockPatch(stored, [{ keep: 0 }, { keep: 0 }])).toThrow(
      'block 0 is kept twice'
    );
  });

  it('treats a revision without blocks as empty', () => {
    expect(applyBlockPatch(null, [{ content: content('New') }])).toEqual([
      { type: 'title', title: 'New' },
    ]);
  });
});
