import { useCallback, useEffect } from 'react';
import {
  FullBildwurfAdBlockFragment,
  FullBlockFragment,
} from '@wepublish/website/api';

import styled from '@emotion/styled';
import {
  BuilderBildwurfAdBlockProps,
  useWebsiteBuilder,
} from '@wepublish/website/builder';

export const isBildwurfAdBlock = (
  block: Partial<Pick<FullBlockFragment, '__typename'>>
): block is FullBildwurfAdBlockFragment =>
  block.__typename === 'BildwurfAdBlock';

export const BildwurfBlockWrapper = styled('div')`
  #bildwurf-ad-in-content {
    margin-top: 0;
    margin-bottom: 0;
  }
`;

declare global {
  interface Window {
    _ASO: {
      loadAd(param1: string, param2: string): void;
    };
  }
}

export interface BildwurfAdEmbedProps {
  zoneID: string;
}

export function BildwurfAdBlock({
  zoneID,
  className,
}: BuilderBildwurfAdBlockProps) {
  const { Script } = useWebsiteBuilder();

  const loadAd = useCallback(() => {
    try {
      window._ASO.loadAd('bildwurf-injection-wrapper', zoneID ?? '');
    } catch (error) {
      // do nothing
    }
  }, [zoneID]);

  useEffect(() => {
    loadAd();
  }, [loadAd]);

  return (
    <>
      <Script
        src="https://media.online.bildwurf.ch/js/code.min.js"
        onLoad={loadAd}
      />

      <BildwurfBlockWrapper
        className={className}
        dangerouslySetInnerHTML={{
          // Inject it dynamically so that React does not track it.
          // Bildwurf will dynamically change the DOM which can break the application on navigation
          __html: `
            <div id="bildwurf-injection-wrapper">
              <ins class="aso-zone" data-zone="${encodeURIComponent(zoneID ?? '')}"></ins>
            </div>
          `,
        }}
      />
    </>
  );
}
