import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { Theme, Typography } from '@mui/material';
import { InvoiceListContainer } from '@wepublish/membership/website';
import {
  FullInvoiceFragment,
  InvoicesDocument,
  ProductType,
  SubscriptionsDocument,
} from '@wepublish/website/api';
import {
  BuilderRouterContext,
  Link,
  useTimeZone,
} from '@wepublish/website/builder';
import { useContext } from 'react';
import { MdChevronLeft } from 'react-icons/md';

import {
  ProfileCard,
  ProfileCardBody,
  ProfileCardHead,
  ProfileCardTitle,
} from './eenews-profile-card';

const Page = styled('div')`
  max-width: 880px;
  width: 100%;
  margin: 0 auto;
  display: grid;
  gap: 24px;
`;

const BackLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: ${({ theme }) => theme.palette.primary.main};
  text-decoration: none;
  &:hover {
    text-decoration: underline;
  }
`;

const Header = styled('div')`
  display: grid;
  gap: 10px;
`;

const Eyebrow = styled('div')`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
`;

const Title = styled(Typography)`
  display: block;
  margin: 0;
  color: ${({ theme }) => theme.palette.primary.main};
`;

const Lead = styled(Typography)`
  display: block;
  color: ${({ theme }) => theme.palette.text.secondary};
  max-width: 60ch;
`;

type Tone = 'active' | 'due' | 'cancelled';

const tones = (theme: Theme): Record<Tone, { bg: string; fg: string }> => ({
  active: {
    bg: theme.palette.secondary.main,
    fg: theme.palette.primary.main,
  },
  due: { bg: theme.palette.error.light, fg: theme.palette.error.dark },
  cancelled: {
    bg: theme.palette.background.skeleton,
    fg: theme.palette.text.secondary,
  },
});

const StatusPill = styled('span', {
  shouldForwardProp: p => p !== 'tone',
})<{ tone: Tone }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 999px;
  background: ${({ theme, tone }) => tones(theme)[tone].bg};
  color: ${({ theme, tone }) => tones(theme)[tone].fg};
`;

const Dot = styled('span')`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
`;

const MetaGrid = styled('div')`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px 32px;
  ${({ theme }) => theme.breakpoints.down('sm')} {
    grid-template-columns: 1fr;
  }
`;

const MetaBlock = styled('div')`
  display: grid;
  gap: 3px;
`;

const MetaLabel = styled(Typography)`
  display: block;
  color: ${({ theme }) => theme.palette.text.secondary};
`;

const MetaValue = styled(Typography)`
  display: block;
  color: ${({ theme }) => theme.palette.primary.main};
`;

const InvoiceBody = styled(ProfileCardBody)`
  & article {
    gap: 0;
  }
`;

const isUnpaid = (invoice: FullInvoiceFragment): boolean =>
  !invoice.canceledAt && !invoice.paidAt;

const formatDate = (
  raw: string | null | undefined,
  timeZone: string
): string => {
  if (!raw) {
    return '–';
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    return '–';
  }
  return d.toLocaleDateString('de-CH', {
    timeZone,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

export const EenewsSubscriptionDetail = () => {
  const timeZone = useTimeZone();
  const id = useContext(BuilderRouterContext).query.id as string | undefined;

  const { data } = useQuery(SubscriptionsDocument, {
    fetchPolicy: 'cache-only',
  });
  const subscription = data?.userSubscriptions.find(sub => sub.id === id);

  const { data: invoiceData } = useQuery(InvoicesDocument);
  const hasUnpaid = (invoiceData?.userInvoices ?? []).some(
    invoice => invoice.subscriptionID === id && isUnpaid(invoice)
  );

  if (!subscription) {
    return null;
  }

  const isDonation =
    subscription.memberPlan.productType === ProductType.Donation;
  const typeLabel = isDonation ? 'Spende' : 'Mitgliedschaft';
  const amount = (subscription.monthlyAmount / 100).toFixed(2);

  const tone: Tone =
    subscription.deactivation ? 'cancelled'
    : hasUnpaid ? 'due'
    : 'active';
  const statusLabel =
    subscription.deactivation ? 'Gekündigt'
    : hasUnpaid ? 'Zahlung offen'
    : 'Aktiv';

  return (
    <Page>
      <BackLink href="/profile">
        <MdChevronLeft size={18} />
        <Typography
          variant="pageCrumb"
          component="span"
        >
          Mein Konto
        </Typography>
      </BackLink>

      <Header>
        <Eyebrow>
          <Typography
            variant="pageEyebrow"
            component="span"
          >
            {typeLabel} · {subscription.paymentPeriodicity}
          </Typography>
          <StatusPill tone={tone}>
            <Dot />
            <Typography
              variant="teaserBadge"
              component="span"
            >
              {statusLabel}
            </Typography>
          </StatusPill>
        </Eyebrow>
        <Title variant="sectionTitle">{subscription.memberPlan.name}</Title>
        <Lead variant="articleLeadTop">
          {typeLabel} seit {formatDate(subscription.startsAt, timeZone)} · CHF{' '}
          {amount} / Monat.
        </Lead>
      </Header>

      <ProfileCard>
        <ProfileCardHead>
          <ProfileCardTitle variant="articleH2">Details</ProfileCardTitle>
        </ProfileCardHead>
        <ProfileCardBody>
          <MetaGrid>
            <MetaBlock>
              <MetaLabel variant="inputLabel">Plan</MetaLabel>
              <MetaValue variant="teaserMeta">
                {subscription.memberPlan.name}
              </MetaValue>
            </MetaBlock>
            <MetaBlock>
              <MetaLabel variant="inputLabel">Betrag</MetaLabel>
              <MetaValue variant="teaserMeta">CHF {amount} / Monat</MetaValue>
            </MetaBlock>
            <MetaBlock>
              <MetaLabel variant="inputLabel">Periodizität</MetaLabel>
              <MetaValue variant="teaserMeta">
                {subscription.paymentPeriodicity}
              </MetaValue>
            </MetaBlock>
            <MetaBlock>
              <MetaLabel variant="inputLabel">Zahlart</MetaLabel>
              <MetaValue variant="teaserMeta">
                {subscription.paymentMethod.name}
              </MetaValue>
            </MetaBlock>
            <MetaBlock>
              <MetaLabel variant="inputLabel">Auto-Verlängerung</MetaLabel>
              <MetaValue variant="teaserMeta">
                {subscription.autoRenew ? 'Aktiv' : 'Inaktiv'}
              </MetaValue>
            </MetaBlock>
            <MetaBlock>
              <MetaLabel variant="inputLabel">Nächste Zahlung</MetaLabel>
              <MetaValue variant="teaserMeta">
                {formatDate(subscription.paidUntil, timeZone)}
              </MetaValue>
            </MetaBlock>
            <MetaBlock>
              <MetaLabel variant="inputLabel">{typeLabel} seit</MetaLabel>
              <MetaValue variant="teaserMeta">
                {formatDate(subscription.startsAt, timeZone)}
              </MetaValue>
            </MetaBlock>
            <MetaBlock>
              <MetaLabel variant="inputLabel">Status</MetaLabel>
              <MetaValue variant="teaserMeta">{statusLabel}</MetaValue>
            </MetaBlock>
          </MetaGrid>
        </ProfileCardBody>
      </ProfileCard>

      <ProfileCard>
        <ProfileCardHead>
          <ProfileCardTitle variant="articleH2">
            Rechnungsverlauf
          </ProfileCardTitle>
        </ProfileCardHead>
        <InvoiceBody tight>
          <InvoiceListContainer
            filter={invoices =>
              invoices.filter(invoice => invoice.subscriptionID === id)
            }
          />
        </InvoiceBody>
      </ProfileCard>
    </Page>
  );
};
