/**
 * Likely-human opens and clicks per hour over the first 72 hours of a send,
 * as two small multiples: clicks are a fraction of the opens, and on one
 * scale they would be flat. A table of the hours with a hit sits below, for
 * screen readers and for exact figures.
 *
 * Plain CSS bars, so the newsletter bundle needs no chart library.
 */
import styled from '@emotion/styled';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import type { NewsletterHourStats } from '@wepublish/editor/api';
import { useTranslation } from 'react-i18next';
import { formatCount } from './format';
import { CHART_HOURS, fillHours } from './stats';

type Hour = Pick<NewsletterHourStats, 'hour' | 'opens' | 'clicks'>;
type Series = 'opens' | 'clicks';

const TICKS = [0, 24, 48, 72];

export const ChartRow = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(0.5)};
`;

export const ChartRowLabel = styled.div`
  display: flex;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing(1)};
  color: ${({ theme }) => theme.vars.palette.text.secondary};
  font-size: 0.8125rem;
`;

export const Bars = styled.div`
  display: grid;
  grid-template-columns: repeat(${CHART_HOURS}, minmax(0, 1fr));
  column-gap: 2px;
  height: 96px;
  border-bottom: 1px solid ${({ theme }) => theme.vars.palette.divider};
`;

/** The whole column is the hover target, not just the bar in it. */
export const HourColumn = styled.span`
  display: flex;
  align-items: flex-end;
  height: 100%;
`;

export const Bar = styled.span<{ series: Series }>`
  display: block;
  width: 100%;
  border-radius: 2px 2px 0 0;
  background: ${({ theme, series }) =>
    series === 'opens' ?
      theme.vars.palette.primary.main
    : theme.vars.palette.secondary.main};
`;

export const Ticks = styled.div`
  position: relative;
  height: 1.25em;
  color: ${({ theme }) => theme.vars.palette.text.secondary};
  font-size: 0.75rem;

  span {
    position: absolute;
    transform: translateX(-50%);
    white-space: nowrap;
  }

  span:first-of-type {
    transform: none;
  }

  span:last-of-type {
    transform: translateX(-100%);
  }
`;

export const HourTable = styled.details`
  summary {
    cursor: pointer;
    color: ${({ theme }) => theme.vars.palette.primary.main};
    font-size: 0.875rem;
  }
`;

function SeriesBars({ hours, series }: { hours: Hour[]; series: Series }) {
  const { t, i18n } = useTranslation();
  const max = Math.max(0, ...hours.map(hour => hour[series]));
  const peak = hours.find(hour => max > 0 && hour[series] === max);
  const label = t(`newsletter.stats.hourly.${series}`);

  return (
    <ChartRow>
      <ChartRowLabel>
        <span>{label}</span>
        {peak && (
          <span>
            {t('newsletter.stats.hourly.peak', {
              number: formatCount(max, i18n.language),
              hour: peak.hour,
            })}
          </span>
        )}
      </ChartRowLabel>
      <Bars
        role="img"
        aria-label={
          peak ?
            t('newsletter.stats.hourly.chartLabel', {
              series: label,
              number: formatCount(max, i18n.language),
              hour: peak.hour,
            })
          : t('newsletter.stats.hourly.chartEmpty', { series: label })
        }
      >
        {hours.map(hour => (
          <HourColumn
            key={hour.hour}
            data-testid="hour"
            title={`${t('newsletter.stats.hourly.hourLabel', { hour: hour.hour })}: ${formatCount(hour[series], i18n.language)}`}
          >
            {hour[series] > 0 && (
              <Bar
                series={series}
                style={{
                  height: `max(2px, ${(hour[series] / max) * 100}%)`,
                }}
              />
            )}
          </HourColumn>
        ))}
      </Bars>
    </ChartRow>
  );
}

export function HourlyChart({ hourly }: { hourly: Hour[] }) {
  const { t, i18n } = useTranslation();
  const hours = fillHours(hourly);
  const withHits = hours.filter(hour => hour.opens || hour.clicks);

  if (!withHits.length) {
    return (
      <Typography color="text.secondary">
        {t('newsletter.stats.hourly.empty')}
      </Typography>
    );
  }

  return (
    <>
      <SeriesBars
        hours={hours}
        series="opens"
      />
      <SeriesBars
        hours={hours}
        series="clicks"
      />
      <Ticks aria-hidden>
        {TICKS.map(tick => (
          <span
            key={tick}
            style={{ left: `${(tick / CHART_HOURS) * 100}%` }}
          >
            {t('newsletter.stats.hourly.tick', { hour: tick })}
          </span>
        ))}
      </Ticks>

      <HourTable>
        <summary>{t('newsletter.stats.hourly.asTable')}</summary>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{t('newsletter.stats.hourly.hour')}</TableCell>
              <TableCell align="right">
                {t('newsletter.stats.hourly.opens')}
              </TableCell>
              <TableCell align="right">
                {t('newsletter.stats.hourly.clicks')}
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {withHits.map(hour => (
              <TableRow key={hour.hour}>
                <TableCell>
                  {t('newsletter.stats.hourly.hourLabel', { hour: hour.hour })}
                </TableCell>
                <TableCell align="right">
                  {formatCount(hour.opens, i18n.language)}
                </TableCell>
                <TableCell align="right">
                  {formatCount(hour.clicks, i18n.language)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </HourTable>
    </>
  );
}
