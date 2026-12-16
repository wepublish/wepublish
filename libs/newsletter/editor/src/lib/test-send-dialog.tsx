/**
 * «Testversand»: the stored issue to a handful of addresses, optionally with
 * one reader's values in the merge fields. Nothing is measured and no row is
 * written; the dialog says so, and says what the web-version link in a test
 * mail shows, because that link works for whoever the mail is forwarded to.
 */
import { useMutation } from '@apollo/client/react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { SendNewsletterTestDocument } from '@wepublish/editor/api';
import type { UserSearchValue } from '@wepublish/ui/editor';
import {
  humanizeError,
  useHasPermission,
  UserSearch,
} from '@wepublish/ui/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_TEST_ADDRESSES, parseEmails } from './send';

export interface TestSendDialogProps {
  open: boolean;
  onClose: () => void;
  campaignId: string;
  title: string;
}

// The picker searches the people list, and the API asks for CanGetUser.
const CAN_GET_USERS = ['CAN_GET_USERS'];
const CAN_GET_USER = ['CAN_GET_USER'];

export function TestSendDialog({
  open,
  onClose,
  campaignId,
  title,
}: TestSendDialogProps) {
  const { t } = useTranslation();
  const canPickReader = [
    useHasPermission(CAN_GET_USERS),
    useHasPermission(CAN_GET_USER),
  ].every(Boolean);
  const [input, setInput] = useState('');
  const [reader, setReader] = useState<UserSearchValue | null>(null);
  const [sent, setSent] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const [send, { loading }] = useMutation(SendNewsletterTestDocument);

  const emails = parseEmails(input);
  const tooMany = emails.length > MAX_TEST_ADDRESSES;

  const submit = async () => {
    setError('');
    setSent(null);

    try {
      const { data } = await send({
        variables: {
          campaignId,
          emails,
          asUserId: canPickReader ? (reader?.id ?? null) : null,
        },
      });

      setSent(data?.sendNewsletterTest ?? []);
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
        {t('newsletter.test.title')}
        <Typography
          variant="body2"
          color="text.secondary"
        >
          {title}
        </Typography>
      </DialogTitle>

      <DialogContent>
        <Stack spacing={3}>
          <TextField
            label={t('newsletter.test.to')}
            value={input}
            onChange={event => setInput(event.target.value)}
            multiline
            minRows={2}
            required
            error={tooMany}
            helperText={
              tooMany ?
                t('newsletter.test.tooMany', { max: MAX_TEST_ADDRESSES })
              : t('newsletter.test.count', {
                  n: emails.length,
                  max: MAX_TEST_ADDRESSES,
                })
            }
          />

          {canPickReader && (
            <div>
              <UserSearch
                name="asUser"
                label={t('newsletter.test.asUser')}
                user={reader as never}
                onUpdateUser={user => setReader(user ?? null)}
              />
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.5 }}
              >
                {t('newsletter.test.asUserHint')}
              </Typography>
            </div>
          )}

          <Alert severity="info">
            <Typography
              variant="subtitle2"
              component="div"
            >
              {t('newsletter.test.goodToKnow')}
            </Typography>
            <Stack
              component="ul"
              spacing={0.5}
              sx={{ m: 0, pl: 2 }}
            >
              <li>{t('newsletter.test.noTracking')}</li>
              <li>{t('newsletter.test.noUnsubscribe')}</li>
              <li>{t('newsletter.test.webVersion')}</li>
            </Stack>
          </Alert>

          {sent && (
            <Alert severity="success">
              {t('newsletter.test.sent')} <strong>{sent.join(', ')}</strong>
            </Alert>
          )}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>

      <DialogActions>
        <Button
          variant="text"
          onClick={onClose}
        >
          {sent ? t('newsletter.test.close') : t('newsletter.send.cancel')}
        </Button>
        <Button
          variant="contained"
          disabled={loading || !emails.length || tooMany}
          onClick={submit}
        >
          {t('newsletter.test.send', { mails: emails.length })}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
