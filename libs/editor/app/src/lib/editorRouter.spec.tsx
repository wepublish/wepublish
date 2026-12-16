import { act, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { RouterProvider, useLocation } from 'react-router-dom';

import { editorRouter } from './editorRouter';

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

const mount = (basename: string) =>
  render(
    <StrictMode>
      <RouterProvider router={editorRouter(basename, <Where />)} />
    </StrictMode>
  );

describe('editorRouter', () => {
  it('is created once per base path', () => {
    window.history.replaceState(null, '', '/editor/articles');

    expect(editorRouter('/editor', <Where />)).toBe(
      editorRouter('/editor', <Where />)
    );
    expect(editorRouter('/', <Where />)).not.toBe(
      editorRouter('/editor', <Where />)
    );
  });

  // StrictMode replays effects on kept state; a disposed router stops hearing popstate.
  it('still follows back and forward after the editor mounted again', async () => {
    window.history.replaceState(null, '', '/strict/articles');
    mount('/strict').unmount();
    mount('/strict');

    await act(async () => {
      await editorRouter('/strict', <Where />).navigate('/users');
    });

    expect(screen.getByTestId('where')).toHaveTextContent('/users');

    await act(async () => {
      window.history.replaceState(null, '', '/strict/articles');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(screen.getByTestId('where')).toHaveTextContent('/articles');
  });
});
