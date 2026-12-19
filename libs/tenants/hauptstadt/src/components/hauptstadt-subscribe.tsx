import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { useUser } from '@wepublish/authentication/website';
import { SubscribeBlock } from '@wepublish/block-content/website';
import {
  getMonthlyEquivalentRange,
  SubscribeButton,
} from '@wepublish/membership/website';
import {
  useQueryParams,
  useReplaceSearch,
} from '@wepublish/utils/website/tanstack';
import { SubscriptionsDocument } from '@wepublish/website/api';
import { BuilderSubscribeBlockProps } from '@wepublish/website/builder';
import { ascend, descend, prop, sortWith } from 'ramda';
import { useContext, useEffect, useMemo } from 'react';

import {
  isMemberplanUpgradeableTo,
  isSubscriptionUpgradeable,
} from '../hooks/inform-user-upgrade';
import { ForceUpgradeContext } from './hauptstadt-page';

const StyledSubscribeBlock = styled(SubscribeBlock)`
  ${SubscribeButton} {
    font-weight: 500;
  }
`;

export const HauptstadtSubscribe = (props: BuilderSubscribeBlockProps) => {
  const { hasUser } = useUser();
  const { upgradeSubscriptionId } = useQueryParams();
  const replaceSearch = useReplaceSearch();
  const forceUpgrade = useContext(ForceUpgradeContext);

  const { data } = useQuery(SubscriptionsDocument, {
    fetchPolicy: 'cache-only',
    skip: !hasUser,
  });

  const filteredSubscriptions = useMemo(
    () => data?.userSubscriptions.filter(isSubscriptionUpgradeable) ?? [],
    [data?.userSubscriptions]
  );

  const upgradeableTo = useMemo(
    () =>
      props.memberPlans.filter(
        mb =>
          isMemberplanUpgradeableTo(mb) &&
          filteredSubscriptions.every(sub => sub.memberPlan.id !== mb.id) &&
          filteredSubscriptions.some(
            sub =>
              getMonthlyEquivalentRange(mb).amountPerMonthMin >
              getMonthlyEquivalentRange(sub.memberPlan).amountPerMonthMin
          )
      ),
    [filteredSubscriptions, props.memberPlans]
  );

  const cheapestSubscription = useMemo(
    () =>
      sortWith(
        [
          descend(prop('monthlyAmount')),
          ascend(sub => Number(!!sub.deactivation)),
        ],
        filteredSubscriptions
      ).at(0),
    [filteredSubscriptions]
  );

  const forcedUpgradeId =
    upgradeableTo.length && !upgradeSubscriptionId && forceUpgrade ?
      cheapestSubscription?.id
    : undefined;

  useEffect(() => {
    if (forcedUpgradeId) {
      replaceSearch(previous => ({
        ...previous,
        upgradeSubscriptionId: encodeURIComponent(forcedUpgradeId),
      }));
    }
  }, [forcedUpgradeId, replaceSearch]);

  return <StyledSubscribeBlock {...props} />;
};
