import { PrismaClient } from '@prisma/client';
import { memoryPrisma } from '../testing/memory-prisma';
import { EditorHandoffLoginProvider } from './editor-handoff.login-provider';

const setup = () => {
  const prisma = memoryPrisma();
  const login = new EditorHandoffLoginProvider(
    prisma as unknown as PrismaClient,
    { editorUrl: 'https://editor.example', issuer: 'https://api.example/oauth' }
  );

  return { prisma, login };
};

const codeOf = (url: string) => new URL(url).searchParams.get('code') ?? '';

describe('EditorHandoffLoginProvider', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends the browser to the editor for the interaction', () => {
    const { login } = setup();

    expect(login.start('uid-1')).toBe('https://editor.example/login/mcp/uid-1');
  });

  it('hands the approval back to the interaction it was given for', async () => {
    const { login } = setup();
    const url = await login.handoff('uid-1', 'ada', ['mcp:read'], false);

    expect(url).toMatch(
      /^https:\/\/api\.example\/oauth\/interaction\/uid-1\/complete\?code=[\w-]{43}$/
    );
    await expect(
      login.complete('uid-1', { code: codeOf(url) })
    ).resolves.toEqual({
      userId: 'ada',
      scopes: ['mcp:read'],
      privacyMode: false,
    });
  });

  it('stores only the hash of the code', async () => {
    const { login, prisma } = setup();
    const code = codeOf(
      await login.handoff('uid-1', 'ada', ['mcp:read'], true)
    );

    expect(JSON.stringify(prisma.mcpOAuthArtifact.rows)).not.toContain(code);
  });

  it('redeems a code once', async () => {
    const { login } = setup();
    const code = codeOf(
      await login.handoff('uid-1', 'ada', ['mcp:read'], true)
    );

    await login.complete('uid-1', { code });

    await expect(login.complete('uid-1', { code })).resolves.toBeNull();
  });

  it('lets only one of two requests at once use a code', async () => {
    const { login } = setup();
    const code = codeOf(
      await login.handoff('uid-1', 'ada', ['mcp:read'], true)
    );

    const results = await Promise.all([
      login.complete('uid-1', { code }),
      login.complete('uid-1', { code }),
    ]);

    expect(results.filter(result => result !== null)).toHaveLength(1);
  });

  it('has the privacy mode on when the choice is missing', async () => {
    const { login, prisma } = setup();
    const code = codeOf(
      await login.handoff('uid-1', 'ada', ['mcp:read'], false)
    );
    prisma.mcpOAuthArtifact.rows[0]['privacyMode'] = null;

    await expect(login.complete('uid-1', { code })).resolves.toMatchObject({
      privacyMode: true,
    });
  });

  it('refuses a code for another interaction', async () => {
    const { login } = setup();
    const code = codeOf(
      await login.handoff('uid-1', 'ada', ['mcp:read'], true)
    );

    await expect(login.complete('uid-2', { code })).resolves.toBeNull();
    await expect(login.complete('uid-1', { code })).resolves.not.toBeNull();
  });

  it('refuses an expired code', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-15T10:00:00Z') });
    const { login } = setup();
    const code = codeOf(
      await login.handoff('uid-1', 'ada', ['mcp:read'], true)
    );

    vi.setSystemTime(new Date('2026-12-15T10:01:01Z'));

    await expect(login.complete('uid-1', { code })).resolves.toBeNull();
  });

  it('refuses a missing or made-up code', async () => {
    const { login } = setup();
    await login.handoff('uid-1', 'ada', ['mcp:read'], true);

    await expect(login.complete('uid-1', {})).resolves.toBeNull();
    await expect(
      login.complete('uid-1', { code: ['a', 'b'] })
    ).resolves.toBeNull();
    await expect(
      login.complete('uid-1', { code: 'made-up' })
    ).resolves.toBeNull();
  });
});
