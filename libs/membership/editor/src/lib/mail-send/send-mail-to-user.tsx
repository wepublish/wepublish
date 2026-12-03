import { useMutation, useQuery } from '@apollo/client/react';
import {
  MailChannel,
  MailTemplateDocument,
  MailTemplateMissingPlaceholdersDocument,
  SendMailTemplateToUserDocument,
  UserDeliveryPreferenceDocument,
} from '@wepublish/editor/api';
import {
  humanizeError,
  enqueueSnackbar,
  createCheckedPermissionComponent,
} from '@wepublish/ui/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdSend } from 'react-icons/md';
import {
  Alert,
  Box,
  Button,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
} from '@mui/material';
import { CanSendMailTemplates } from '@wepublish/permissions';
import {
  DEFAULT_DELIVERY_CHANNEL,
  useDeliveryChannels,
} from '../delivery-mode/channels';
import { usePaperLetterFlow } from '../delivery-mode/use-paper-letter-flow';
import { MailTemplateField } from '../mail-template/mail-template-field';
import { templatesForChannel } from '../mail-template/template-versions';

interface SendMailToUserPanelProps {
  userId: string;
}

function SendMailToUserPanel({ userId }: SendMailToUserPanelProps) {
  const { t } = useTranslation();
  const channels = useDeliveryChannels();
  const ownChannels = usePaperLetterFlow();
  const [templateId, setTemplateId] = useState<string | null>(null);
  // What the editor picked; until then the message goes the person's own way.
  const [picked, setPicked] = useState<MailChannel | null>(null);

  const { data } = useQuery(MailTemplateDocument);

  // People only have a channel of their own where the flow feature is on; the
  // api refuses the question without it.
  const { data: preferenceData } = useQuery(UserDeliveryPreferenceDocument, {
    variables: { userId },
    skip: !ownChannels,
  });
  const preference = preferenceData?.userDeliveryPreference;

  // Known only with the person's channel; without it the api has the say.
  const outOfReach = (option: (typeof channels)[number]) =>
    option.needsPostalAddress && !!preference && !preference.canReceiveLetters;

  const offered = (candidate?: MailChannel | null) =>
    channels.find(option => option.channel === candidate && !outOfReach(option))
      ?.channel;

  const channel =
    offered(picked) ?? offered(preference?.channel) ?? DEFAULT_DELIVERY_CHANNEL;

  const templates = data?.mailTemplates ?? [];
  const template = templates.find(({ id }) => id === templateId);

  const { data: missingData } = useQuery(
    MailTemplateMissingPlaceholdersDocument,
    {
      skip: !templateId,
      variables: {
        templateId: templateId as string,
        withSubscriptionData: false,
        channel,
      },
    }
  );

  const [sendMail, { loading }] = useMutation(SendMailTemplateToUserDocument, {
    onError: error =>
      enqueueSnackbar(humanizeError(error), { variant: 'error' }),
    onCompleted: ({ sendMailTemplateToUser: job }) =>
      enqueueSnackbar(t(`userMail.sentOn.${job.channel}`), {
        variant: 'success',
        autoHideDuration: 3000,
      }),
    refetchQueries: ['MailLogs'],
  });

  const missing = missingData?.mailTemplateMissingPlaceholders ?? [];

  // A template is written per channel, so one without a version for the new
  // channel cannot stay chosen.
  const pickChannel = (next: MailChannel) => {
    setPicked(next);

    if (template && !templatesForChannel([template], next).length) {
      setTemplateId(null);
    }
  };

  const onSend = async () => {
    if (!templateId) {
      return;
    }
    await sendMail({ variables: { templateId, userId, channel } });
  };

  return (
    <Stack
      sx={{ alignItems: 'stretch' }}
      direction="column"
      spacing={1.5}
    >
      {templateId && missing.length > 0 && (
        <Alert severity="warning">
          {t('mailSend.missingPlaceholders', {
            placeholders: missing.join(', '),
          })}
        </Alert>
      )}

      {/* The channel, the template and the send button share one row, which
          wraps where the card is narrow. */}
      <Stack
        sx={{ alignItems: 'center', flexWrap: 'wrap' }}
        direction="row"
        spacing={1.5}
        useFlexGap
      >
        {/* One channel is no choice: the panel stays the email panel it was. */}
        {channels.length > 1 && (
          <RadioGroup
            row
            sx={{ flexShrink: 0, flexWrap: 'nowrap' }}
            aria-label={t('mailSend.channel.label')}
            value={channel}
            onChange={(_event, value) => pickChannel(value as MailChannel)}
          >
            {channels.map(option => (
              <FormControlLabel
                key={option.channel}
                value={option.channel}
                control={<Radio size="small" />}
                label={t(option.labelKey)}
                disabled={outOfReach(option)}
              />
            ))}
          </RadioGroup>
        )}

        {/* The field fills what is left, and takes a row of its own before it
            gets too narrow to read. */}
        <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>
          <MailTemplateField
            value={templateId}
            templates={templates}
            label={t(`mailSend.templateFor.${channel}`)}
            channel={channel}
            // A send without a template is no send.
            allowNone={false}
            emptyLabel={t('userMail.selectTemplate')}
            onChange={setTemplateId}
          />
        </Box>

        <Button
          sx={{ flexShrink: 0 }}
          startIcon={<MdSend />}
          variant="text"
          disabled={!templateId}
          loading={loading}
          onClick={onSend}
        >
          {t(`userMail.sendOn.${channel}`)}
        </Button>
      </Stack>
    </Stack>
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent(
  [CanSendMailTemplates.id],
  false
)(SendMailToUserPanel);

export { CheckedPermissionComponent as SendMailToUserPanel };
