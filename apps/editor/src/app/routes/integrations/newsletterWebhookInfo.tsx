import { useQuery } from '@apollo/client/react';
import { InputAdornment, TextField, Typography } from '@mui/material';
import { NewsletterSenderDocument } from '@wepublish/editor/api';
import { IconButton, IconButtonTooltip } from '@wepublish/ui/editor';
import { useTranslation } from 'react-i18next';
import { MdContentCopy } from 'react-icons/md';

/**
 * The address to register as the relay's webhook, and when the relay last
 * called it. The API knows the address; the secret is appended by hand,
 * because it never comes back once stored.
 */
export function NewsletterWebhookInfo() {
  const { t, i18n } = useTranslation();
  const { data } = useQuery(NewsletterSenderDocument);
  const sender = data?.newsletterSender;

  if (!sender) {
    return (
      <Typography
        variant="body2"
        color="text.secondary"
      >
        {t('integrations.newsletterSender.webhookAfterSave')}
      </Typography>
    );
  }

  const copy = () => navigator.clipboard?.writeText(sender.webhookUrl);

  return (
    <>
      <TextField
        label={t('integrations.newsletterSender.webhookUrl')}
        value={sender.webhookUrl}
        fullWidth
        slotProps={{
          htmlInput: { readOnly: true },
          input: {
            endAdornment: (
              <InputAdornment position="end">
                <IconButtonTooltip
                  caption={t('integrations.newsletterSender.copyWebhookUrl')}
                >
                  <IconButton
                    size="small"
                    aria-label={t(
                      'integrations.newsletterSender.copyWebhookUrl'
                    )}
                    onClick={copy}
                  >
                    <MdContentCopy />
                  </IconButton>
                </IconButtonTooltip>
              </InputAdornment>
            ),
          },
        }}
        helperText={t('integrations.newsletterSender.webhookHint')}
      />
      <Typography variant="body2">
        <strong>{t('integrations.newsletterSender.lastWebhookAt')}</strong>{' '}
        {sender.lastWebhookAt ?
          new Date(sender.lastWebhookAt).toLocaleString(i18n.language)
        : t('integrations.newsletterSender.neverCalled')}
      </Typography>
    </>
  );
}
