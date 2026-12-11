import { peerOutlineCss, roomOf } from './collab.helpers';

const peer = (id: string, focus: string | null) => ({
  clientId: 1,
  id,
  name: id,
  focus,
  cursor: null,
});

describe('peerOutlineCss', () => {
  it('outlines the block each peer has selected in their colour', () => {
    const css = peerOutlineCss([peer('u1', 'Title-1')], () => '#123456');

    expect(css).toContain('[data-puck-component="Title-1"]');
    expect(css).toContain('outline: 2px solid #123456');
  });

  it('outlines nothing for a peer without a selection', () => {
    expect(peerOutlineCss([peer('u1', null)], () => '#123456')).toBe('');
  });

  it('quotes a block id so it cannot break out of the selector', () => {
    expect(
      peerOutlineCss(
        [peer('u1', 'a"] body { display: none } [x="')],
        () => 'red'
      )
    ).toContain('[data-puck-component="a\\"] body { display: none } [x=\\""]');
  });
});

describe('roomOf', () => {
  it('names the room after the resource and the record', () => {
    expect(roomOf({ resource: 'page', id: 'p1' })).toBe('page:p1');
  });
});
