/**
 * «Versand planen»: the send of an SMTP issue, in two steps — the settings of
 * this one send, then a confirmation that names the count and the time.
 *
 * Mounted only while open (see `SendActions`), so every field starts from the
 * issue as it is now: the subject from the title, the preview text from the
 * document, the tracking from the medium's settings. The estimate walks the
 * whole list on the server, which is why it is asked for here and nowhere else.
 */
import { useMutation, useQuery } from '@apollo/client/react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  Radio,
  RadioGroup,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import {
  NewsletterSendEstimateDocument,
  ScheduleNewsletterCampaignDocument,
  SettingName,
  SettingsListDocument,
} from '@wepublish/editor/api';
import { humanizeError } from '@wepublish/ui/editor';
import type { ReactNode } from 'react';
import { useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  durationText,
  formatCount,
  formatDateTime,
  formatTime,
} from './format';
import { ReportContext } from './report';
import { expectedEnd, utmCampaignOf } from './send';

export interface SendDialogProps {
  open: boolean;
  onClose: () => void;
  campaignId: string;
  title: string;
  listName: string;
  preheader: string;
  /** After the API accepted the send; it wrote `preheader` into the document. */
  onScheduled: (preheader: string) => void;
  /** Opens the test send, offered from the first step. */
  onTest?: () => void;
}

const pad = (value: number) => String(value).padStart(2, '0');

/** The next full hour, as the date and time inputs want it. */
function nextHour(now = new Date()) {
  const next = new Date(now);

  next.setHours(now.getHours() + 1, 0, 0, 0);

  return {
    date: `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`,
    time: `${pad(next.getHours())}:00`,
  };
}

/** A setting the medium never wrote is on, as the API treats it. */
const settingOn = (
  settings: ReadonlyArray<{ name: SettingName; value?: unknown }> | undefined,
  name: SettingName
) => settings?.find(setting => setting.name === name)?.value !== false;

export function SendDialog({
  open,
  onClose,
  campaignId,
  title,
  listName,
  preheader: initialPreheader,
  onScheduled,
  onTest,
}: SendDialogProps) {
  const { t, i18n } = useTranslation();
  const { report } = useContext(ReportContext);

  const estimate = useQuery(NewsletterSendEstimateDocument, {
    variables: { id: campaignId },
    fetchPolicy: 'network-only',
  });
  const settings = useQuery(SettingsListDocument);
  const [schedule, { loading: scheduling }] = useMutation(
    ScheduleNewsletterCampaignDocument
  );

  const [step, setStep] = useState<1 | 2>(1);
  const [subject, setSubject] = useState(title);
  const [preheader, setPreheader] = useState(initialPreheader);
  const [later, setLater] = useState(false);
  const [{ date, time }, setWhen] = useState(nextHour);
  // `null` until touched: the medium's setting, once it has loaded.
  const [trackOpens, setTrackOpens] = useState<boolean | null>(null);
  const [trackClicks, setTrackClicks] = useState<boolean | null>(null);
  const [utm, setUtm] = useState(true);
  const [utmCampaign, setUtmCampaign] = useState(() => utmCampaignOf(title));
  const [error, setError] = useState('');

  const opens =
    trackOpens ??
    settingOn(settings.data?.settings, SettingName.NewsletterTrackOpens);
  const clicks =
    trackClicks ??
    settingOn(settings.data?.settings, SettingName.NewsletterTrackClicks);

  const scheduledAt = later ? new Date(`${date}T${time}`) : null;
  const invalidTime =
    !!scheduledAt &&
    (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() < Date.now());
  const start = scheduledAt && !invalidTime ? scheduledAt : new Date();

  const rate = estimate.data?.newsletterSendEstimate;
  const end = rate ? expectedEnd(start, rate) : null;

  const problems = [
    ...(report?.smtpProblems ?? []),
    ...(report?.missingFooter ?? []).map(what =>
      t('newsletter.send.missingFooter', { what })
    ),
  ];

  const blocked =
    !rate || !subject.trim() || invalidTime || problems.length > 0 || !report;

  const count = rate ? formatCount(rate.recipients, i18n.language) : '';
  const tracking =
    opens && clicks ? t('newsletter.send.trackingBoth')
    : opens ? t('newsletter.send.trackingOpens')
    : clicks ? t('newsletter.send.trackingClicks')
    : t('newsletter.send.trackingNone');
  const utmValue = utm ? utmCampaign.trim() || null : null;

  const confirm = async () => {
    setError('');

    try {
      await schedule({
        variables: {
          id: campaignId,
          input: {
            subject: subject.trim(),
            preheader,
            scheduledAt: scheduledAt ? scheduledAt.toISOString() : null,
            trackOpens: opens,
            trackClicks: clicks,
            utmCampaign: utmValue,
          },
        },
      });
      onScheduled(preheader);
    } catch (cause) {
      setError(humanizeError(cause));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle>
        {step === 1 ?
          t('newsletter.send.title')
        : t('newsletter.send.confirmTitle')}
        <Typography
          variant="body2"
          color="text.secondary"
        >
          {t('newsletter.send.subtitle', { title, step })}
        </Typography>
      </DialogTitle>

      {step === 1 ?
        <DialogContent>
          <Stack spacing={3}>
            <div>
              <FormLabel>{t('newsletter.send.list')}</FormLabel>
              <Typography>{listName}</Typography>
              {estimate.error ?
                <Alert severity="error">{humanizeError(estimate.error)}</Alert>
              : rate ?
                <Typography
                  variant="body2"
                  color="text.secondary"
                >
                  <strong>{count}</strong>{' '}
                  {t('newsletter.send.estimate', {
                    skipped: formatCount(rate.skipped, i18n.language),
                  })}
                  {rate.queuedAhead > 0 &&
                    ` ${t('newsletter.send.queuedAhead', {
                      mails: formatCount(rate.queuedAhead, i18n.language),
                    })}`}
                </Typography>
              : <Typography
                  variant="body2"
                  color="text.secondary"
                >
                  {t('newsletter.send.counting')}
                </Typography>
              }
            </div>

            <TextField
              label={t('newsletter.send.subject')}
              value={subject}
              onChange={event => setSubject(event.target.value)}
              required
              error={!subject.trim()}
              helperText={
                subject.trim() ?
                  t('newsletter.send.subjectHint')
                : t('newsletter.send.subjectMissing')
              }
            />

            <TextField
              label={t('newsletter.send.preheader')}
              value={preheader}
              onChange={event => setPreheader(event.target.value)}
              helperText={t('newsletter.send.preheaderHint')}
            />

            <FormControl>
              <FormLabel>{t('newsletter.send.when')}</FormLabel>
              <RadioGroup
                value={later ? 'later' : 'now'}
                onChange={event => setLater(event.target.value === 'later')}
              >
                <FormControlLabel
                  value="now"
                  control={<Radio />}
                  label={t('newsletter.send.now')}
                />
                <FormControlLabel
                  value="later"
                  control={<Radio />}
                  label={t('newsletter.send.later')}
                />
              </RadioGroup>
              {later && (
                <Stack
                  direction="row"
                  spacing={2}
                  sx={{ mt: 1 }}
                >
                  <TextField
                    type="date"
                    label={t('newsletter.send.date')}
                    value={date}
                    onChange={event =>
                      setWhen(when => ({ ...when, date: event.target.value }))
                    }
                    error={invalidTime}
                    slotProps={{ inputLabel: { shrink: true } }}
                  />
                  <TextField
                    type="time"
                    label={t('newsletter.send.time')}
                    value={time}
                    onChange={event =>
                      setWhen(when => ({ ...when, time: event.target.value }))
                    }
                    error={invalidTime}
                    slotProps={{ inputLabel: { shrink: true } }}
                  />
                </Stack>
              )}
              {invalidTime && (
                <FormHelperText error>
                  {t('newsletter.send.timeInPast')}
                </FormHelperText>
              )}
              <Typography
                variant="body2"
                sx={{ mt: 1 }}
              >
                <strong>{t('newsletter.send.expectedEnd')}</strong>{' '}
                {end ?
                  t('newsletter.send.expectedEndValue', {
                    end: formatDateTime(end.end, i18n.language),
                    duration: durationText(t, end.hours),
                  })
                : '–'}
              </Typography>
              {rate && (
                <FormHelperText>
                  {rate.ratePerHour > 0 ?
                    t('newsletter.send.rateHint', {
                      rate: formatCount(rate.ratePerHour, i18n.language),
                    })
                  : t('newsletter.send.noRate')}
                </FormHelperText>
              )}
            </FormControl>

            <FormControl>
              <FormLabel>{t('newsletter.send.tracking')}</FormLabel>
              <FormControlLabel
                control={
                  <Switch
                    checked={opens}
                    onChange={event => setTrackOpens(event.target.checked)}
                  />
                }
                label={t('newsletter.send.trackOpens')}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={clicks}
                    onChange={event => setTrackClicks(event.target.checked)}
                  />
                }
                label={t('newsletter.send.trackClicks')}
              />
              <FormHelperText>
                {t('newsletter.send.trackingHint')}
              </FormHelperText>
            </FormControl>

            <FormControl>
              <FormControlLabel
                control={
                  <Switch
                    checked={utm}
                    onChange={event => setUtm(event.target.checked)}
                  />
                }
                label={t('newsletter.send.utm')}
              />
              {utm && (
                <TextField
                  label={t('newsletter.send.utmCampaign')}
                  value={utmCampaign}
                  onChange={event => setUtmCampaign(event.target.value)}
                  helperText={t('newsletter.send.utmHint')}
                  sx={{ mt: 1 }}
                />
              )}
            </FormControl>

            <div>
              <FormLabel>{t('newsletter.send.check')}</FormLabel>
              {!report ?
                <Typography
                  variant="body2"
                  color="text.secondary"
                >
                  {t('newsletter.send.checkPending')}
                </Typography>
              : problems.length ?
                <Alert severity="error">
                  <Stack
                    component="ul"
                    spacing={0.5}
                    sx={{ m: 0, pl: 2 }}
                  >
                    {problems.map(problem => (
                      <li key={problem}>{problem}</li>
                    ))}
                  </Stack>
                </Alert>
              : <Typography
                  variant="body2"
                  color="success.main"
                >
                  {t('newsletter.send.checkOk')}
                </Typography>
              }
            </div>
          </Stack>
        </DialogContent>
      : <DialogContent>
          <Stack spacing={2}>
            <Typography>
              <strong>{count}</strong>{' '}
              {t('newsletter.send.confirmIntro', { list: listName })}
            </Typography>
            <Summary label={t('newsletter.send.subject')}>{subject}</Summary>
            <Summary label={t('newsletter.send.preheader')}>
              {preheader || '–'}
            </Summary>
            <Summary label={t('newsletter.send.start')}>
              {scheduledAt ?
                formatDateTime(scheduledAt, i18n.language)
              : t('newsletter.send.startNow')}
            </Summary>
            <Summary label={t('newsletter.send.expectedEnd')}>
              {end ?
                t('newsletter.send.expectedEndValue', {
                  end: formatDateTime(end.end, i18n.language),
                  duration: durationText(t, end.hours),
                })
              : '–'}
            </Summary>
            <Summary label={t('newsletter.send.tracking')}>{tracking}</Summary>
            <Summary label={t('newsletter.send.utmShort')}>
              {utmValue ? `utm_campaign=${utmValue}` : '–'}
            </Summary>
            <Alert severity="info">{t('newsletter.send.freeze')}</Alert>
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
      }

      <DialogActions>
        {step === 1 ?
          <>
            {onTest && (
              <Button
                variant="text"
                onClick={onTest}
                sx={{ mr: 'auto' }}
              >
                {t('newsletter.send.test')}
              </Button>
            )}
            <Button
              variant="text"
              onClick={onClose}
            >
              {t('newsletter.send.cancel')}
            </Button>
            <Button
              variant="contained"
              disabled={blocked}
              onClick={() => setStep(2)}
            >
              {t('newsletter.send.next')}
            </Button>
          </>
        : <>
            <Button
              variant="text"
              disabled={scheduling}
              onClick={() => setStep(1)}
            >
              {t('newsletter.send.back')}
            </Button>
            <Button
              variant="contained"
              disabled={scheduling}
              onClick={confirm}
            >
              {scheduledAt ?
                t('newsletter.send.confirmLater', {
                  mails: count,
                  time: formatTime(scheduledAt, i18n.language),
                })
              : t('newsletter.send.confirmNow', { mails: count })}
            </Button>
          </>
        }
      </DialogActions>
    </Dialog>
  );
}

function Summary({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <Typography
        variant="caption"
        color="text.secondary"
        component="div"
      >
        {label}
      </Typography>
      <Typography sx={{ overflowWrap: 'anywhere' }}>{children}</Typography>
    </div>
  );
}
