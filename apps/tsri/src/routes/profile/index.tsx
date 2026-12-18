import styled from '@emotion/styled';
import { createFileRoute } from '@tanstack/react-router';
import { tsriTheme as theme } from '@wepublish/tenant/tsri';
import { ProfilePage, profileRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../../integration/default-head';

const TsriProfilePage = styled(ProfilePage)`
  &:is(SubscriptionsWrapper) {
    padding-top: ${theme.spacing(2)};
  }
`;

export const Route = createFileRoute('/profile/')({
  ...profileRoute(),
  component: Profile,
  head: defaultHead,
});

function Profile() {
  return (
    <TsriProfilePage
      fields={['firstName', 'address', 'password', 'image']}
      className="tsri-profile-page"
    />
  );
}
