import {
  createFileRoute,
  DefaultGlobalNotFound,
  ErrorComponent,
} from '@tanstack/react-router';

export const Route = createFileRoute('/editor')({
  // `isEditorPath` is lowercase only: a `/Editor` match would get the tenant shell and its analytics around the editor.
  caseSensitive: true,
  ssr: false,
  preload: false,
  // Start runs `headers` for the first `ssr: false` match and merges them into the document response.
  headers: () => ({
    'cache-control': 'private, no-store',
    'x-robots-tag': 'noindex',
  }),
  // The website defaults need the tenant shell, which is not mounted here.
  errorComponent: ErrorComponent,
  notFoundComponent: DefaultGlobalNotFound,
});
