const IV_BYTES = 12;
const TAG_BYTES = 16;

export type RoomCipher = {
  readonly seal: (plain: Uint8Array) => Promise<Uint8Array>;
  readonly open: (
    sender: string,
    sealed: Uint8Array
  ) => Promise<Uint8Array | undefined>;
};

const text = new TextEncoder();

export async function roomCipher(
  key: string,
  self: string
): Promise<RoomCipher> {
  const secret = await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), char =>
      char.charCodeAt(0)
    ),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt']
  );

  return {
    seal: async plain => {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
      const sealed = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv, additionalData: text.encode(self) },
          secret,
          new Uint8Array(plain)
        )
      );
      const frame = new Uint8Array(IV_BYTES + sealed.byteLength);
      frame.set(iv);
      frame.set(sealed, IV_BYTES);

      return frame;
    },
    open: async (sender, sealed) => {
      if (sealed.byteLength < IV_BYTES + TAG_BYTES) {
        return undefined;
      }

      try {
        return new Uint8Array(
          await crypto.subtle.decrypt(
            {
              name: 'AES-GCM',
              iv: sealed.slice(0, IV_BYTES),
              additionalData: text.encode(sender),
            },
            secret,
            sealed.slice(IV_BYTES)
          )
        );
      } catch {
        return undefined;
      }
    },
  };
}
