import type { Plugin } from 'vite';

// Spread into every app's RUNTIME_ENV, so a new editor setting reaches the browser of all of them at once.
export const EDITOR_RUNTIME_ENV = [
  'EDITOR_URL',
  'COLLAB_URL',
  'WEP_ONE_URL',
  'IMG_MIN_SIZE_TO_COMPRESS',
] as const;

const EDITOR_SOURCE = /\/libs\/(editor\/[^/]+|[^/]+\/editor)\/src\//;
const ICON_SET = /^react-icons\/(?!lib$)[a-z0-9]+$/;

// A module shared with the website keeps every export either side uses, so the editor's icons would load on every website page.
export const editorOwnReactIcons = (): Plugin => ({
  name: 'wepublish:editor-own-react-icons',
  apply: 'build',
  enforce: 'pre',

  async resolveId(source, importer, options) {
    if (!importer || !ICON_SET.test(source) || !EDITOR_SOURCE.test(importer)) {
      return null;
    }

    const resolved = await this.resolve(source, importer, {
      ...options,
      skipSelf: true,
    });

    return resolved && !resolved.id.includes('?') ?
        { ...resolved, id: `${resolved.id}?editor` }
      : resolved;
  },
});
