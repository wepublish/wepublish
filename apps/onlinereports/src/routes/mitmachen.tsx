import styled from '@emotion/styled';
import { createFileRoute } from '@tanstack/react-router';
import { UserFormWrapper } from '@wepublish/authentication/website';
import { RichTextBlockWrapper } from '@wepublish/block-content/website';
import {
  SubscribeButton,
  SubscribeCancelable,
  SubscribeNarrowSection,
  SubscribeSection,
  SubscribeWrapper,
  TransactionFeeIcon,
} from '@wepublish/membership/website';
import { PageContainer } from '@wepublish/page/website';
import { useAdsContext } from '@wepublish/tenant/onlinereports';
import {
  pageJsonLdHead,
  subscribeRouteLoader,
} from '@wepublish/utils/website/tanstack';
import { PageDocument, PageQuery } from '@wepublish/website/api';
import { useEffect } from 'react';
import { z } from 'zod';

const MitmachenPage = styled(PageContainer)`
  ${RichTextBlockWrapper} {
    ${({ theme }) => theme.breakpoints.up('md')} {
      grid-column: -1/1;
    }
  }

  ${SubscribeWrapper} {
    grid-template-columns: 100%;
    grid-template-areas:
      'returning'
      'userForm'
      'memberPlans'
      'monthlyAmount'
      'paymentPeriodicity'
      'transactionFee'
      'challenge'
      'submit';

    gap: ${({ theme }) => theme.spacing(2.5)};
  }

  ${SubscribeSection},
  ${SubscribeNarrowSection} {
    grid-area: var(--grid-area);

    &:is(:nth-of-type(2)) {
      &:not(:has(+ :nth-of-type(3) > ${UserFormWrapper})) {
        grid-area: unset;
        grid-row: 1/3;
      }
    }
  }

  ${TransactionFeeIcon} {
    display: none;
  }

  ${SubscribeButton} {
    margin-bottom: ${({ theme }) => theme.spacing(4)};

    &:has(+ ${SubscribeCancelable}) {
      margin-bottom: 0;
    }
  }

  ${SubscribeCancelable} {
    font-weight: bold;
    margin-bottom: ${({ theme }) => theme.spacing(2)};
  }
`;

// SubscribePage.getInitialProps(ctx, {pageSlug}): the CMS page and the subscribe data, no shell (Next's _app never got one here).
export const Route = createFileRoute('/mitmachen')({
  // passthrough: the subscribe block reads the whole query, as it read Next's router.query.
  validateSearch: z
    .object({
      jwt: z.string().optional(),
      memberPlanBySlug: z.string().optional(),
      additionalMemberPlans: z.string().optional(),
      firstName: z.string().optional(),
      lastName: z.string().optional(),
      mail: z.string().optional(),
      userId: z.string().optional(),
      discountCode: z.string().optional(),
      deactivateSubscriptionId: z.string().optional(),
      upgradeSubscriptionId: z.string().optional(),
    })
    .passthrough(),
  loaderDeps: ({ search: { jwt } }) => ({ jwt }),
  loader: async ctx => {
    const [, subscribe] = await Promise.all([
      ctx.context.apolloClient.query<PageQuery>({
        query: PageDocument,
        variables: { slug: 'mitmachen' },
      }),
      subscribeRouteLoader(ctx),
    ]);

    return subscribe;
  },
  head: pageJsonLdHead({ slug: 'mitmachen' }),
  component: Mitmachen,
});

function Mitmachen() {
  const { setAdsDisabled } = useAdsContext();

  useEffect(() => {
    setAdsDisabled(true);
    return () => setAdsDisabled(false);
  }, [setAdsDisabled]);

  return <MitmachenPage slug={'mitmachen'} />;
}
