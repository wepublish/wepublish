import { AIProviderType } from '@prisma/client';
import * as crypto from 'crypto';

import { completeWithOpenAi } from './openai-chat';

vi.mock('crypto', async importOriginal => {
  const original = await importOriginal<typeof import('crypto')>();

  return { ...original, scryptSync: vi.fn(original.scryptSync) };
});

describe('remembering where a We.Assist key belongs', () => {
  it('does not hold up the whole API while it hashes the key', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async () =>
        Response.json({ choices: [{ message: { content: '{}' } }] })
      );

    await completeWithOpenAi(
      {
        type: AIProviderType.WE_ASSIST,
        apiKey: 'sk-virtual',
        model: 'redaktion',
        url: null,
      },
      { system: 'Du bist ein Korrektor.', user: 'Hallo' },
      fetchMock
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(crypto.scryptSync).not.toHaveBeenCalled();
  });
});
