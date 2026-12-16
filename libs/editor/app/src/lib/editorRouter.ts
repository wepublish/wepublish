import { ReactElement } from 'react';
import { createBrowserRouter } from 'react-router-dom';

type EditorRouter = ReturnType<typeof createBrowserRouter>;

const routers = new Map<string, EditorRouter>();

// One per page and base path, never disposed: StrictMode replays effects on kept state, and a disposed router no longer hears back/forward.
export const editorRouter = (basename: string, element: ReactElement) => {
  let router = routers.get(basename);

  if (!router) {
    router = createBrowserRouter([{ path: '*', element }], { basename });
    routers.set(basename, router);
  }

  return router;
};
