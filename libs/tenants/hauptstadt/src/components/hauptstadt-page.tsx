import styled from '@emotion/styled';
import { useNavigate } from '@tanstack/react-router';
import {
  ImageBlockWrapper,
  TitleBlockWrapper,
} from '@wepublish/block-content/website';
import { Page } from '@wepublish/page/website';
import { createWithTheme } from '@wepublish/ui';
import { BuilderPageProps } from '@wepublish/website/builder';
import { createContext, memo, useEffect } from 'react';

import { useRedirectToLandingPage } from '../hooks/use-redirect-to-landing';
import { pageTheme } from '../theme';
import { breakoutContainerOnXs } from '../utils/breakout-container';

export const ForceUpgradeContext = createContext(false);

const PageWithLandingPageRedirect = memo(function WithLandingPageRedirect(
  props: BuilderPageProps
) {
  const navigate = useNavigate();
  const [redirect, landingPageUrl] = useRedirectToLandingPage(props.data?.page);

  useEffect(() => {
    if (redirect) {
      navigate({ href: landingPageUrl, replace: true });
    }
  }, [redirect, landingPageUrl, navigate]);

  return (
    <ForceUpgradeContext.Provider
      value={
        !!props.data?.page.tags.find(
          tag => tag.tag === 'AutomaticallyTryToUpgradeSubscription'
        )
      }
    >
      <Page {...props} />
    </ForceUpgradeContext.Provider>
  );
});

export const HauptstadtPage = createWithTheme(
  styled(PageWithLandingPageRedirect)`
    > ${TitleBlockWrapper}:first-child {
      margin-top: ${({ theme }) => theme.spacing(1)};
    }

    > ${ImageBlockWrapper}:first-of-type img {
      // only breakout the image so that the caption is still aligned
      ${breakoutContainerOnXs}
    }
  `,
  pageTheme
);
