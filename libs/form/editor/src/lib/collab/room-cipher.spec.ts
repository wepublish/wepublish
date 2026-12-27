import { roomCipher } from './room-cipher';

const KEY = Buffer.alloc(32, 7).toString('base64url');
const OTHER_KEY = Buffer.alloc(32, 8).toString('base64url');
const plain = new TextEncoder().encode('the draft');

describe('roomCipher', () => {
  it('opens what someone with the room key sealed, naming them', async () => {
    const ada = await roomCipher(KEY, 'user-a');
    const bea = await roomCipher(KEY, 'user-b');

    const sealed = await ada.seal(plain);

    expect(await bea.open('user-a', sealed)).toEqual(plain);
  });

  it('hides the content and never seals the same way twice', async () => {
    const ada = await roomCipher(KEY, 'user-a');

    const first = await ada.seal(plain);
    const second = await ada.seal(plain);

    expect(new TextDecoder().decode(first)).not.toContain('the draft');
    expect(first).not.toEqual(second);
  });

  it('refuses a frame under someone else’s name, as a server relabelling it would send it', async () => {
    const ada = await roomCipher(KEY, 'user-a');
    const bea = await roomCipher(KEY, 'user-b');

    expect(await bea.open('user-c', await ada.seal(plain))).toBeUndefined();
  });

  it('refuses a changed frame, a frame for another key and a stub', async () => {
    const ada = await roomCipher(KEY, 'user-a');
    const bea = await roomCipher(KEY, 'user-b');
    const stranger = await roomCipher(OTHER_KEY, 'user-a');
    const sealed = await ada.seal(plain);
    const changed = sealed.slice();
    changed[changed.length - 1] ^= 1;

    expect(await bea.open('user-a', changed)).toBeUndefined();
    expect(
      await bea.open('user-a', await stranger.seal(plain))
    ).toBeUndefined();
    expect(await bea.open('user-a', new Uint8Array(5))).toBeUndefined();
  });
});
