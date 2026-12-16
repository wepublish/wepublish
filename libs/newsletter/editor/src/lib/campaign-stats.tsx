/**
 * The report of an SMTP send (PLAN §6.9, §6.10): what happened to each mail,
 * then what the readers did with it.
 *
 * Every rate divides by the delivered mails, and opens and clicks count only
 * when they were likely human; the page says both, since Mailchimp's figures
 * mean something else. After the roll-up the engagement figures are frozen.
 */
import styled from '@emotion/styled';
import {
  Alert,
  Box,
  Link,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import type {
  NewsletterCampaignSendStateFragment,
  NewsletterCampaignStatsQuery,
} from '@wepublish/editor/api';
import { PropsWithChildren } from 'react';
import { useTranslation } from 'react-i18next';
import { MdWarning } from 'react-icons/md';
import { Link as RouterLink } from 'react-router-dom';
import { formatCount, formatRate } from './format';
import { HourlyChart } from './hourly-chart';
import { isRunning } from './send';
import { SENDER_INTEGRATION_PATH } from './send-progress';
import {
  complaintWarning,
  linkLabel,
  relayGapWarning,
  skipReasonKey,
} from './stats';

export type CampaignStats =
  NewsletterCampaignStatsQuery['newsletterCampaignStats'];

export const StatTiles = styled.ul`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: ${({ theme }) => theme.spacing(2)};
  margin: 0;
  padding: 0;
  list-style: none;
`;

export const StatTile = styled.li`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing(0.5)};
  padding: ${({ theme }) => theme.spacing(2)};
  border: 1px solid ${({ theme }) => theme.vars.palette.divider};
  border-radius: ${({ theme }) => theme.shape.borderRadius}px;
  background: ${({ theme }) => theme.vars.palette.background.paper};

  &[data-warning='true'] {
    border-color: ${({ theme }) => theme.vars.palette.warning.main};
  }
`;

export const StatValue = styled.strong`
  font-size: 1.75rem;
  font-weight: 600;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
`;

export const StatHint = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(0.5)};
  color: ${({ theme }) => theme.vars.palette.text.secondary};
  font-size: 0.8125rem;
`;

export const StatSections = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
  gap: ${({ theme }) => theme.spacing(3)};
  align-items: start;
`;

export const Wide = styled.div`
  grid-column: 1 / -1;
`;

function Section({ title, children }: PropsWithChildren<{ title: string }>) {
  return (
    <Paper
      variant="outlined"
      component="section"
      sx={{ p: 2, display: 'grid', gap: 2, minWidth: 0 }}
    >
      <Typography
        variant="h6"
        component="h2"
      >
        {title}
      </Typography>
      {children}
    </Paper>
  );
}

type Tile = {
  key: string;
  value: string;
  hint: string;
  warning?: boolean;
};

function Tiles({ tiles }: { tiles: Tile[] }) {
  const { t } = useTranslation();

  return (
    <StatTiles>
      {tiles.map(({ key, value, hint, warning }) => (
        <StatTile
          key={key}
          data-warning={warning ? 'true' : undefined}
        >
          <Typography
            variant="body2"
            color="text.secondary"
          >
            {t(`newsletter.stats.kpi.${key}`)}
          </Typography>
          <StatValue>{value}</StatValue>
          <StatHint>
            {warning && (
              <MdWarning
                aria-hidden
                color="currentColor"
              />
            )}
            {hint}
          </StatHint>
        </StatTile>
      ))}
    </StatTiles>
  );
}

const OUTCOMES = [
  'recipients',
  'inFlight',
  'sent',
  'failed',
  'unknown',
  'hardBounced',
  'blocked',
  'softBounced',
  'delivered',
  'confirmedByRelay',
  'machineOpens',
] as const;

type Props = {
  stats: CampaignStats;
  campaign: Pick<
    NewsletterCampaignSendStateFragment,
    'sendStatus' | 'finishedAt' | 'trackOpens' | 'trackClicks'
  >;
  now?: Date;
};

export function CampaignStatsView({
  stats,
  campaign,
  now = new Date(),
}: Props) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const count = (value: number) => formatCount(value, language);
  const rate = (value: number | null | undefined, digits?: number) =>
    formatRate(value, language, digits);

  const finished = !!campaign.finishedAt && stats.inFlight === 0;
  const opensTracked = campaign.trackOpens !== false;
  const clicksTracked = campaign.trackClicks !== false;
  const notTracked = t('newsletter.stats.kpi.notTracked');
  const complaints = complaintWarning(stats.complaintRate);

  const tiles: Tile[] = [
    {
      key: 'delivered',
      value: count(stats.delivered),
      hint: t('newsletter.stats.kpi.deliveredHint'),
    },
    {
      key: 'openRate',
      value: opensTracked ? rate(stats.openRate) : '—',
      hint:
        opensTracked ?
          t('newsletter.stats.kpi.likelyHumanPeople', {
            count: stats.uniqueHumanOpens,
            number: count(stats.uniqueHumanOpens),
          })
        : notTracked,
    },
    {
      key: 'clickThroughRate',
      value: clicksTracked ? rate(stats.clickThroughRate) : '—',
      hint:
        clicksTracked ?
          t('newsletter.stats.kpi.likelyHumanPeople', {
            count: stats.uniqueClicks,
            number: count(stats.uniqueClicks),
          })
        : notTracked,
    },
    {
      key: 'clickToOpenRate',
      value: opensTracked && clicksTracked ? rate(stats.clickToOpenRate) : '—',
      hint:
        opensTracked && clicksTracked ?
          t('newsletter.stats.kpi.clickToOpenHint')
        : notTracked,
    },
    {
      key: 'unsubscribeRate',
      value: rate(stats.unsubscribeRate, 2),
      hint: t('newsletter.stats.kpi.people', {
        count: stats.unsubscribed,
        number: count(stats.unsubscribed),
      }),
    },
    {
      key: 'complaintRate',
      value: rate(stats.complaintRate, 2),
      hint: t('newsletter.stats.kpi.complaintHint', {
        number: count(stats.complained),
      }),
      warning: complaints,
    },
    {
      key: 'hardBounceRate',
      value:
        finished ? rate(stats.hardBounceRate, 2) : count(stats.hardBounced),
      hint:
        finished ?
          t('newsletter.stats.kpi.ofRecipients', {
            number: count(stats.hardBounced),
            recipients: count(stats.recipients),
          })
        : t('newsletter.stats.kpi.hardBounceLater'),
    },
  ];

  const outcomes = OUTCOMES.filter(
    key => key !== 'inFlight' || stats.inFlight > 0
  );
  const skipped = [...stats.skippedByReason].sort((a, b) => b.count - a.count);
  const totalClicks = stats.perLink.reduce((sum, link) => sum + link.clicks, 0);

  return (
    <Box sx={{ display: 'grid', gap: 3 }}>
      {(isRunning(campaign.sendStatus) || stats.inFlight > 0) && (
        <Alert
          severity="info"
          role="status"
        >
          {t('newsletter.stats.runningNote')}
        </Alert>
      )}
      {stats.rolledUp && (
        <Alert
          severity="info"
          role="status"
        >
          {t('newsletter.stats.rolledUp')}
        </Alert>
      )}
      {complaints && (
        <Alert severity="warning">
          {t('newsletter.stats.complaintWarning', {
            rate: rate(stats.complaintRate, 2),
          })}
        </Alert>
      )}
      {relayGapWarning(stats, campaign.finishedAt, now) && (
        <Alert severity="warning">
          <div>
            {t('newsletter.stats.relayGapWarning', {
              confirmed: count(stats.confirmedByRelay),
              delivered: count(stats.delivered),
            })}
          </div>
          <Link
            component={RouterLink}
            to={SENDER_INTEGRATION_PATH}
          >
            {t('newsletter.progress.toIntegration')}
          </Link>
        </Alert>
      )}

      <Tiles tiles={tiles} />
      <Typography
        variant="body2"
        color="text.secondary"
      >
        {t('newsletter.stats.humanNote')}
      </Typography>

      <StatSections>
        <Section title={t('newsletter.stats.outcome.heading')}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t('newsletter.stats.outcome.result')}</TableCell>
                <TableCell align="right">
                  {t('newsletter.stats.outcome.count')}
                </TableCell>
                <TableCell>{t('newsletter.stats.outcome.meaning')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {outcomes.map(key => (
                <TableRow key={key}>
                  <TableCell>{t(`newsletter.stats.outcome.${key}`)}</TableCell>
                  <TableCell align="right">{count(stats[key])}</TableCell>
                  <TableCell sx={{ color: 'text.secondary' }}>
                    {t(`newsletter.stats.outcome.${key}Meaning`)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>

        <Section title={t('newsletter.stats.skipped.heading')}>
          {skipped.length ?
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{t('newsletter.stats.skipped.reason')}</TableCell>
                  <TableCell align="right">
                    {t('newsletter.stats.skipped.count')}
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {skipped.map(({ reason, count: skippedCount }) => (
                  <TableRow key={reason}>
                    <TableCell>{t(skipReasonKey(reason))}</TableCell>
                    <TableCell align="right">{count(skippedCount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell>{t('newsletter.stats.skipped.total')}</TableCell>
                  <TableCell align="right">{count(stats.skipped)}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          : <Typography color="text.secondary">
              {t('newsletter.stats.skipped.none')}
            </Typography>
          }
        </Section>

        <Wide>
          <Section title={t('newsletter.stats.hourly.heading')}>
            <HourlyChart hourly={stats.hourly} />
          </Section>
        </Wide>

        <Wide>
          <Section title={t('newsletter.stats.links.heading')}>
            {!clicksTracked ?
              <Typography color="text.secondary">{notTracked}</Typography>
            : !stats.perLink.length ?
              <Typography color="text.secondary">
                {t('newsletter.stats.links.none')}
              </Typography>
            : <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t('newsletter.stats.links.link')}</TableCell>
                    <TableCell align="right">
                      {t('newsletter.stats.links.people')}
                    </TableCell>
                    <TableCell align="right">
                      {t('newsletter.stats.links.clicks')}
                    </TableCell>
                    <TableCell align="right">
                      {t('newsletter.stats.links.share')}
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {stats.perLink.map(link => {
                    const label = linkLabel(link);

                    return (
                      <TableRow key={link.position}>
                        <TableCell sx={{ wordBreak: 'break-word' }}>
                          <Link
                            href={link.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {label}
                          </Link>
                          {label !== link.url && (
                            <Typography
                              variant="body2"
                              color="text.secondary"
                            >
                              {link.url}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="right">
                          {count(link.uniqueClicks)}
                        </TableCell>
                        <TableCell align="right">
                          {count(link.clicks)}
                        </TableCell>
                        <TableCell align="right">
                          {rate(totalClicks ? link.clicks / totalClicks : null)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={4}>
                      {`${t('newsletter.stats.links.totalClicks', {
                        count: totalClicks,
                        number: count(totalClicks),
                      })} ${t('newsletter.stats.links.fromPeople', {
                        count: stats.uniqueClicks,
                        number: count(stats.uniqueClicks),
                      })}`}
                    </TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            }
          </Section>
        </Wide>

        <Wide>
          <Section title={t('newsletter.stats.domains.heading')}>
            <Typography
              variant="body2"
              color="text.secondary"
            >
              {t('newsletter.stats.domains.note')}
            </Typography>
            <Box sx={{ overflowX: 'auto' }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>
                      {t('newsletter.stats.domains.domain')}
                    </TableCell>
                    {(
                      [
                        'recipients',
                        'delivered',
                        'hardBounced',
                        'blocked',
                        'softBounced',
                        'openRate',
                        'clickThroughRate',
                      ] as const
                    ).map(key => (
                      <TableCell
                        key={key}
                        align="right"
                      >
                        {t(`newsletter.stats.domains.${key}`)}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {stats.perDomain.map(domain => (
                    <TableRow key={domain.domain}>
                      <TableCell>{domain.domain}</TableCell>
                      <TableCell align="right">
                        {count(domain.recipients)}
                      </TableCell>
                      <TableCell align="right">
                        {count(domain.delivered)}
                      </TableCell>
                      <TableCell align="right">
                        {count(domain.hardBounced)}
                      </TableCell>
                      <TableCell align="right">
                        {count(domain.blocked)}
                      </TableCell>
                      <TableCell align="right">
                        {count(domain.softBounced)}
                      </TableCell>
                      <TableCell align="right">
                        {opensTracked && domain.delivered ?
                          rate(domain.uniqueHumanOpens / domain.delivered)
                        : '—'}
                      </TableCell>
                      <TableCell align="right">
                        {clicksTracked && domain.delivered ?
                          rate(domain.uniqueClicks / domain.delivered)
                        : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          </Section>
        </Wide>
      </StatSections>
    </Box>
  );
}
