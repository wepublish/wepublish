import { useQuery } from '@apollo/client/react';
import { Alert, Box, Button, Typography } from '@mui/material';
import {
  NewsletterCampaignStatsDocument,
  NewsletterStatsCampaignDocument,
} from '@wepublish/editor/api';
import {
  createCheckedPermissionComponent,
  humanizeError,
  PageTitle,
} from '@wepublish/ui/editor';
import { useTranslation } from 'react-i18next';
import { MdArrowBack, MdEdit } from 'react-icons/md';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { CampaignStatsView } from './campaign-stats';
import { formatDateTime } from './format';
import { isRunning } from './send';
import { SendStatusChip } from './send-status';

/** The report walks every delivery row, so it is not asked for every 5 s. */
const STATS_POLL_MS = 30_000;

/**
 * The report page of an SMTP send. The issue and its figures are two
 * queries: when the figures fail (the feature switched off, say), the page
 * still names the issue.
 */
function NewsletterCampaignStatsPage() {
  const { id = '' } = useParams();
  const { t, i18n } = useTranslation();

  const campaignQuery = useQuery(NewsletterStatsCampaignDocument, {
    variables: { id },
    fetchPolicy: 'cache-and-network',
  });
  const campaign = campaignQuery.data?.newsletterCampaign;
  const running = isRunning(campaign?.sendStatus);

  const statsQuery = useQuery(NewsletterCampaignStatsDocument, {
    variables: { id },
    fetchPolicy: 'cache-and-network',
    pollInterval: running ? STATS_POLL_MS : 0,
  });
  const stats = statsQuery.data?.newsletterCampaignStats;
  const error = campaignQuery.error ?? statsQuery.error;

  return (
    // A long page: kept from shrinking so the frame scrolls it as a whole.
    <div style={{ flexShrink: 0 }}>
      <Box sx={{ display: 'grid', gap: 3 }}>
        <Box sx={{ display: 'grid', gap: 1 }}>
          <Box>
            <Button
              component={RouterLink}
              to="/newsletter"
              size="small"
              startIcon={<MdArrowBack />}
            >
              {t('newsletter.stats.backToList')}
            </Button>
          </Box>
          <Typography
            variant="overline"
            color="text.secondary"
          >
            {t('newsletter.stats.title')}
          </Typography>
          <PageTitle>
            {campaign?.title ?? t('newsletter.stats.title')}
          </PageTitle>

          {campaign && (
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 2,
              }}
            >
              {campaign.sendStatus && (
                <SendStatusChip
                  status={campaign.sendStatus}
                  alert={campaign.sendAlert}
                />
              )}
              {campaign.startedAt && (
                <Typography
                  variant="body2"
                  color="text.secondary"
                >
                  {`${t('newsletter.progress.startedAt')}: ${formatDateTime(
                    campaign.startedAt,
                    i18n.language
                  )}`}
                </Typography>
              )}
              {campaign.finishedAt && (
                <Typography
                  variant="body2"
                  color="text.secondary"
                >
                  {`${t('newsletter.progress.finishedAt')}: ${formatDateTime(
                    campaign.finishedAt,
                    i18n.language
                  )}`}
                </Typography>
              )}
              <Button
                component={RouterLink}
                to={`/newsletter/edit/${id}`}
                variant="outlined"
                size="small"
                startIcon={<MdEdit />}
              >
                {t('newsletter.stats.toEditor')}
              </Button>
            </Box>
          )}
        </Box>

        {error && <Alert severity="error">{humanizeError(error)}</Alert>}
        {campaignQuery.data && !campaign && (
          <Alert severity="error">{t('newsletter.stats.notFound')}</Alert>
        )}

        {stats && campaign && (
          <CampaignStatsView
            stats={stats}
            campaign={campaign}
          />
        )}
      </Box>
    </div>
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  'CAN_GET_NEWSLETTER_CAMPAIGNS',
])(NewsletterCampaignStatsPage);
export { CheckedPermissionComponent as NewsletterCampaignStatsPage };
