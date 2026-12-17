import styled from '@emotion/styled';
import {
  FullBlockFragment,
  FullIFrameBlockFragment,
} from '@wepublish/website/api';
import { BuilderIFrameBlockProps } from '@wepublish/website/builder';
import { css } from '@emotion/react';
import { useMemo } from 'react';
import IframeResizer from '@iframe-resizer/react';

export const isIFrameBlock = (
  block: Partial<Pick<FullBlockFragment, '__typename'>>
): block is FullIFrameBlockFragment => block.__typename === 'IFrameBlock';

export const IFrameBlockWrapper = styled('div')``;

export const IFrameBlockIframe = styled(IframeResizer)`
  width: 100%;
  border: 0;
`;

const LESS_THAN_OUTSIDE_RANGE_QUERY = /<(?![\w\s.(<=-]{0,99}[\d)])/g;

export function IFrameBlock({
  url,
  title,
  width,
  height,
  styleCustom,
  sandbox,
  className,
}: BuilderIFrameBlockProps) {
  const styleCustomCss = useMemo(
    () => css`
      ${styleCustom?.replace(LESS_THAN_OUTSIDE_RANGE_QUERY, '\\3c ')}
    `,
    [styleCustom]
  );

  return url ?
      <IFrameBlockWrapper className={className}>
        <IFrameBlockIframe
          license="GPLv3"
          css={styleCustomCss}
          src={url}
          title={title ?? undefined}
          allowFullScreen
          width={width?.toString()}
          height={height?.toString()}
          sandbox={sandbox || undefined}
        />
      </IFrameBlockWrapper>
    : <div></div>;
}
