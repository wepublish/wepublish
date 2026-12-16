import { useRouterState } from '@tanstack/react-router';
import { ReactNode } from 'react';

import { isEditorPath } from './editor-host';

export type WebsiteOrEditorProps = {
  website: ReactNode;
  children: ReactNode;
};

// The editor brings its own providers; the tenant shell (theme, navbar, analytics, jwt handler) must not wrap it.
export const WebsiteOrEditor = ({ website, children }: WebsiteOrEditorProps) =>
  (
    useRouterState({
      select: ({ location }) => isEditorPath(location.pathname),
    })
  ) ?
    children
  : website;
