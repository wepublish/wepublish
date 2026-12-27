import { useRouterState } from '@tanstack/react-router';
import { ComponentType, createElement, memo, useEffect, useRef } from 'react';

const storageKey = 'is-first-route';

export const withTrackFirstRoute = <P extends object>(
  ControlledComponent: ComponentType<P>
) =>
  // eslint-disable-next-line react/display-name
  memo<P>(props => {
    const location = useRouterState({
      select: ({ location: { pathname, searchStr } }) => pathname + searchStr,
    });
    const firstLocation = useRef(location);

    // What next/router's routeChangeComplete reported: a navigation away from the entry page, hash changes excluded.
    useEffect(() => {
      if (location !== firstLocation.current) {
        sessionStorage.setItem(storageKey, `1`);
      }
    }, [location]);

    return createElement(ControlledComponent, props as P);
  });

export const useIsFirstRoute = () => {
  if (typeof window === 'undefined') {
    return true;
  }

  const isFirstRoute = !parseInt(sessionStorage.getItem(storageKey) ?? '0');

  return isFirstRoute;
};
