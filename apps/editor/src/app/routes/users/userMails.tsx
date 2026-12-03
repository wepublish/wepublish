import { Divider, Stack } from '@mui/material';
import {
  SendMailToUserPanel,
  UserDeliveryChannelControls,
  UserDeliveryChannelNotes,
  UserMailLogPanel,
} from '@wepublish/membership/editor';
import { useParams } from 'react-router-dom';

export function UserMails() {
  const { id = '' } = useParams();

  return (
    <Stack spacing={2}>
      <UserDeliveryChannelControls userId={id} />
      <UserDeliveryChannelNotes userId={id} />
      <SendMailToUserPanel userId={id} />
      <Divider />
      <UserMailLogPanel userId={id} />
    </Stack>
  );
}
