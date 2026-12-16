import { createFileRoute } from '@tanstack/react-router';
import { isEditorHost } from '@wepublish/utils/website/tanstack/editor-host';
import { ComponentType, lazy, Suspense } from 'react';

// The SSR branch keeps the editor graph out of the server build.
const EditorRoot: ComponentType<{ basename: string }> =
  import.meta.env.SSR ?
    () => null
  : lazy(() =>
      import('../index').then(({ EditorRoot }) => ({
        default: EditorRoot,
      }))
    );

export const Route = createFileRoute('/editor/$')({
  component: EditorSplat,
});

function EditorSplat() {
  return (
    <Suspense fallback={null}>
      <EditorRoot
        basename={isEditorHost(new URL(window.location.href)) ? '/' : '/editor'}
      />
    </Suspense>
  );
}
