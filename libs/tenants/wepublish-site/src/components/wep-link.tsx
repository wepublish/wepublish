import { WepublishLink } from '@wepublish/utils/website/tanstack';
import { BuilderLinkProps } from '@wepublish/website/builder';
import { forwardRef } from 'react';

import { localizeHref, usePageLocale } from '../locale';

export const WepLink = forwardRef<HTMLAnchorElement, BuilderLinkProps>(
  function WepLink({ href, ...props }, ref) {
    const locale = usePageLocale();

    return (
      <WepublishLink
        {...props}
        ref={ref}
        href={localizeHref(href, locale)}
      />
    );
  }
);
