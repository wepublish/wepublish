import { useMutation, useQuery } from '@apollo/client/react';
import {
  Box,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  TextField,
} from '@mui/material';
import {
  ArchiveNewsletterCampaignDocument,
  CreateNewsletterCampaignDocument,
  DuplicateNewsletterCampaignDocument,
  NewsletterCampaignChannel,
  NewsletterCampaignsDocument,
  NewsletterCampaignsQuery,
  NewsletterCampaignStatsSummariesDocument,
  NewsletterCampaignStatsSummariesQuery,
  NewsletterCampaignStatus,
  NewsletterSendStatus,
  UnarchiveNewsletterCampaignDocument,
} from '@wepublish/editor/api';
import {
  createCheckedPermissionComponent,
  DataTable,
  enqueueSnackbar,
  humanizeError,
  IconButton,
  IconButtonTooltip,
  Link,
  ListViewActions,
  ListViewContainer,
  ListViewHeader,
  PageTitle,
  PermissionControl,
  TableWrapper,
  useFeature,
} from '@wepublish/ui/editor';
import { FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MdAdd,
  MdArchive,
  MdContentCopy,
  MdInsights,
  MdUnarchive,
  MdVisibility,
} from 'react-icons/md';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { formatCount, formatDateTime, formatRate } from './format';
import { pollIntervalOf } from './send';
import { SendStatusChip } from './send-status';
import { reportPath } from './stats';

type CampaignRow = NewsletterCampaignsQuery['newsletterCampaigns'][number];
type StatsSummary =
  NewsletterCampaignStatsSummariesQuery['newsletterCampaigns'][number]['statsSummary'];

/**
 * The rates count every delivery row of every SMTP issue, so they come in a
 * query of their own that follows a running send at a slower pace.
 */
const SUMMARY_POLL_MS = 60_000;

/** When the send last moved: its end, its start, or its planned start. */
const sendDateOf = (campaign: CampaignRow) =>
  campaign.finishedAt ?? campaign.startedAt ?? campaign.scheduledAt;

/** Recipients without the skipped ones, once the send has its rows. */
const recipientsOf = (campaign: CampaignRow, summary?: StatsSummary) =>
  summary && campaign.totalCount ? summary.recipients : null;

// Query errors are reported editor-wide by useReportQueryErrors; mutations are not.
const toastError = (error: Error) =>
  enqueueSnackbar(humanizeError(error), {
    variant: 'error',
    autoHideDuration: 8000,
  });

function NewsletterCampaignList() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);

  const smtp = useFeature('newsletter-smtp');
  const { data, loading, refetch, startPolling, stopPolling } = useQuery(
    NewsletterCampaignsDocument,
    { variables: { includeArchived } }
  );

  // While any send moves, the list follows it at the pace the editor does.
  const intervals = (data?.newsletterCampaigns ?? [])
    .map(campaign => pollIntervalOf(campaign.sendStatus, campaign.scheduledAt))
    .filter(Boolean);
  const pollInterval = smtp && intervals.length ? Math.min(...intervals) : 0;

  useEffect(() => {
    if (pollInterval) {
      startPolling(pollInterval);
    } else {
      stopPolling();
    }

    return () => stopPolling();
  }, [pollInterval, startPolling, stopPolling]);

  const { data: summaryData } = useQuery(
    NewsletterCampaignStatsSummariesDocument,
    {
      variables: { includeArchived },
      skip: !smtp,
      pollInterval: pollInterval ? SUMMARY_POLL_MS : 0,
    }
  );
  const summaries = new Map(
    (summaryData?.newsletterCampaigns ?? []).map(campaign => [
      campaign.id,
      campaign.statsSummary,
    ])
  );

  const [create, { loading: creating }] = useMutation(
    CreateNewsletterCampaignDocument,
    {
      onError: toastError,
      onCompleted: ({ createNewsletterCampaign }) =>
        navigate(`/newsletter/edit/${createNewsletterCampaign.id}`),
    }
  );

  const [duplicate, { loading: duplicating }] = useMutation(
    DuplicateNewsletterCampaignDocument,
    {
      onError: toastError,
      onCompleted: ({ duplicateNewsletterCampaign }) =>
        navigate(`/newsletter/edit/${duplicateNewsletterCampaign.id}`),
    }
  );

  const [archive, { loading: archiving }] = useMutation(
    ArchiveNewsletterCampaignDocument,
    { onError: toastError, onCompleted: () => refetch() }
  );

  const [unarchive, { loading: unarchiving }] = useMutation(
    UnarchiveNewsletterCampaignDocument,
    { onError: toastError, onCompleted: () => refetch() }
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();

    if (title.trim()) {
      create({ variables: { title } });
    }
  };

  return (
    <>
      <ListViewContainer>
        <ListViewHeader>
          <PageTitle>{t('newsletter.list.title')}</PageTitle>
        </ListViewHeader>

        <PermissionControl
          qualifyingPermissions={['CAN_CREATE_NEWSLETTER_CAMPAIGN']}
        >
          <ListViewActions>
            <Box
              component="form"
              onSubmit={submit}
              sx={{ display: 'flex', gap: 1 }}
            >
              <TextField
                size="small"
                value={title}
                onChange={event => setTitle(event.target.value)}
                placeholder={t('newsletter.list.titlePlaceholder')}
                slotProps={{
                  htmlInput: {
                    'aria-label': t('newsletter.list.titlePlaceholder'),
                  },
                }}
                sx={{ width: 320, maxWidth: '100%' }}
              />
              <Button
                type="submit"
                variant="contained"
                startIcon={<MdAdd />}
                loading={creating}
                disabled={!title.trim()}
              >
                {t('newsletter.list.createNew')}
              </Button>
            </Box>
          </ListViewActions>
        </PermissionControl>

        <FormControlLabel
          control={
            <Checkbox
              checked={includeArchived}
              onChange={(_, checked) => setIncludeArchived(checked)}
            />
          }
          label={t('newsletter.list.showArchived')}
        />
      </ListViewContainer>

      <TableWrapper>
        <DataTable
          storageKey="newsletter-campaigns"
          data={data?.newsletterCampaigns ?? []}
          loading={loading}
          columns={[
            {
              id: 'title',
              alwaysVisible: true,
              label: t('newsletter.list.name'),
              width: smtp ? 260 : 360,
              render: campaign => (
                <>
                  <Link to={`/newsletter/edit/${campaign.id}`}>
                    {campaign.title}
                  </Link>
                  {campaign.status === NewsletterCampaignStatus.Archived && (
                    <Chip
                      size="small"
                      label={t('newsletter.list.archived')}
                      sx={{ ml: 1 }}
                    />
                  )}
                </>
              ),
            },
            {
              id: 'blocks',
              label: t('newsletter.list.blocks'),
              width: 100,
              defaultHidden: smtp,
              render: campaign => campaign.blockCount,
            },
            {
              id: 'modified',
              label: t('newsletter.list.modified'),
              width: 200,
              defaultHidden: smtp,
              render: campaign =>
                new Date(campaign.modifiedAt).toLocaleString(),
            },
            ...(smtp ?
              [
                {
                  id: 'channel',
                  label: t('newsletter.list.channel'),
                  width: 100,
                  render: (campaign: CampaignRow) =>
                    campaign.channel === NewsletterCampaignChannel.Smtp ?
                      'SMTP'
                    : 'Mailchimp',
                },
                {
                  id: 'send',
                  label: t('newsletter.list.send'),
                  width: 210,
                  render: (campaign: CampaignRow) => {
                    if (!campaign.sendStatus) {
                      return '—';
                    }

                    const counts = campaign.deliveryCounts;
                    const recipients = counts.total - counts.skipped;
                    const date = sendDateOf(campaign);

                    return (
                      <Box
                        sx={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          gap: 1,
                        }}
                      >
                        <SendStatusChip
                          status={campaign.sendStatus}
                          alert={campaign.sendAlert}
                        />
                        {(
                          campaign.sendStatus ===
                            NewsletterSendStatus.Sending ||
                          campaign.sendStatus === NewsletterSendStatus.Paused
                        ) ?
                          <span>{`${formatCount(
                            counts.sent + counts.failed + counts.unknown,
                            i18n.language
                          )} / ${formatCount(recipients, i18n.language)}`}</span>
                        : date && (
                            <span>{formatDateTime(date, i18n.language)}</span>
                          )
                        }
                      </Box>
                    );
                  },
                  exportValue: (campaign: CampaignRow) =>
                    campaign.sendStatus ?? '',
                },
                {
                  id: 'recipients',
                  label: t('newsletter.list.recipients'),
                  width: 110,
                  render: (campaign: CampaignRow) => {
                    const recipients = recipientsOf(
                      campaign,
                      summaries.get(campaign.id)
                    );

                    return recipients === null ? '—' : (
                        formatCount(recipients, i18n.language)
                      );
                  },
                },
                {
                  id: 'openRate',
                  label: t('newsletter.list.openRate'),
                  width: 110,
                  render: (campaign: CampaignRow) =>
                    formatRate(
                      summaries.get(campaign.id)?.openRate,
                      i18n.language
                    ),
                },
                {
                  id: 'clickThroughRate',
                  label: t('newsletter.list.clickThroughRate'),
                  width: 110,
                  render: (campaign: CampaignRow) =>
                    formatRate(
                      summaries.get(campaign.id)?.clickThroughRate,
                      i18n.language
                    ),
                },
              ]
            : []),
            {
              id: 'mailchimp',
              label: t('newsletter.list.mailchimp'),
              width: 180,
              defaultHidden: smtp,
              render: campaign =>
                campaign.mailchimpEditUrl ?
                  <a
                    href={campaign.mailchimpEditUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t('newsletter.list.openDraft')}
                  </a>
                : '—',
            },
            {
              id: 'actions',
              label: t('newsletter.list.actions'),
              width: smtp ? 200 : 160,
              align: 'center',
              fixed: true,
              render: campaign => (
                <>
                  {smtp && campaign.startedAt && (
                    <IconButtonTooltip caption={t('newsletter.stats.open')}>
                      <IconButton
                        component={RouterLink}
                        to={reportPath(campaign.id)}
                        size="small"
                        aria-label={t('newsletter.stats.open')}
                      >
                        <MdInsights />
                      </IconButton>
                    </IconButtonTooltip>
                  )}

                  <IconButtonTooltip caption={t('newsletter.editor.preview')}>
                    <IconButton
                      href={`/newsletter/preview/${campaign.id}`}
                      target="_blank"
                      rel="noreferrer"
                      size="small"
                      aria-label={t('newsletter.editor.preview')}
                    >
                      <MdVisibility />
                    </IconButton>
                  </IconButtonTooltip>

                  <PermissionControl
                    qualifyingPermissions={['CAN_CREATE_NEWSLETTER_CAMPAIGN']}
                  >
                    <IconButtonTooltip caption={t('newsletter.list.duplicate')}>
                      <IconButton
                        size="small"
                        aria-label={t('newsletter.list.duplicate')}
                        disabled={duplicating}
                        onClick={() =>
                          duplicate({ variables: { id: campaign.id } })
                        }
                      >
                        <MdContentCopy />
                      </IconButton>
                    </IconButtonTooltip>
                  </PermissionControl>

                  <PermissionControl
                    qualifyingPermissions={['CAN_DELETE_NEWSLETTER_CAMPAIGN']}
                  >
                    {campaign.status === NewsletterCampaignStatus.Archived ?
                      <IconButtonTooltip
                        caption={t('newsletter.list.unarchive')}
                      >
                        <IconButton
                          size="small"
                          aria-label={t('newsletter.list.unarchive')}
                          disabled={unarchiving}
                          onClick={() =>
                            unarchive({ variables: { id: campaign.id } })
                          }
                        >
                          <MdUnarchive />
                        </IconButton>
                      </IconButtonTooltip>
                    : <IconButtonTooltip caption={t('newsletter.list.archive')}>
                        <IconButton
                          size="small"
                          aria-label={t('newsletter.list.archive')}
                          disabled={archiving}
                          onClick={() =>
                            archive({ variables: { id: campaign.id } })
                          }
                        >
                          <MdArchive />
                        </IconButton>
                      </IconButtonTooltip>
                    }
                  </PermissionControl>
                </>
              ),
            },
          ]}
        />
      </TableWrapper>
    </>
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  'CAN_GET_NEWSLETTER_CAMPAIGNS',
])(NewsletterCampaignList);
export { CheckedPermissionComponent as NewsletterCampaignList };
