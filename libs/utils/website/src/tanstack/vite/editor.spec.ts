import { EDITOR_RUNTIME_ENV, editorOwnReactIcons } from './editor';

const MD = '/repo/node_modules/react-icons/md/index.mjs';
const LIB = '/repo/node_modules/react-icons/lib/index.mjs';

const resolveId = (source: string, importer?: string, resolvedId = MD) => {
  const plugin = editorOwnReactIcons();
  const context = { resolve: vi.fn(async () => ({ id: resolvedId })) };
  const hook = plugin.resolveId as (
    this: typeof context,
    source: string,
    importer: string | undefined,
    options: object
  ) => Promise<{ id: string } | null>;

  return hook.call(context, source, importer, {});
};

describe('editorOwnReactIcons', () => {
  it('gives editor code its own copy of an icon set', async () => {
    for (const importer of [
      '/repo/libs/editor/app/src/lib/routes/externalApps/iconRegistry.ts',
      '/repo/libs/ui/editor/src/lib/atoms/iconButton.tsx',
      '/repo/libs/membership/editor/src/lib/plan.tsx',
    ]) {
      expect(await resolveId('react-icons/md', importer)).toMatchObject({
        id: `${MD}?editor`,
      });
    }
  });

  it('leaves the website its own icon sets', async () => {
    expect(
      await resolveId('react-icons/md', '/repo/libs/ui/src/lib/share/share.tsx')
    ).toBeNull();
    expect(
      await resolveId(
        'react-icons/md',
        '/repo/libs/membership/website/src/lib/x.tsx'
      )
    ).toBeNull();
    expect(await resolveId('react-icons/md', undefined)).toBeNull();
  });

  it('shares react-icons itself, so the editor IconContext reaches every icon', async () => {
    expect(
      await resolveId(
        'react-icons',
        '/repo/libs/editor/app/src/lib/editorRoot.tsx',
        LIB
      )
    ).toBeNull();
    expect(
      await resolveId(
        'react-icons/lib',
        '/repo/libs/editor/app/src/lib/editorRoot.tsx',
        LIB
      )
    ).toBeNull();
  });

  it('only runs in the production build', () => {
    expect(editorOwnReactIcons().apply).toBe('build');
  });
});

describe('EDITOR_RUNTIME_ENV', () => {
  it('names every setting the editor reads from PUBLIC_ENV', () => {
    expect(EDITOR_RUNTIME_ENV).toEqual([
      'EDITOR_URL',
      'COLLAB_URL',
      'WEP_ONE_URL',
      'IMG_MIN_SIZE_TO_COMPRESS',
    ]);
  });
});
