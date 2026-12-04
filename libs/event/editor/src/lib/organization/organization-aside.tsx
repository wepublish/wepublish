import { useParams } from 'react-router-dom';

import { OrganizationMembers } from './organization-members';
import { OrganizationVenues } from './organization-venues';

export function OrganizationMembersSection() {
  const { id = '' } = useParams();

  return <OrganizationMembers organizationId={id} />;
}

export function OrganizationVenuesSection({ readOnly }: { readOnly: boolean }) {
  const { id = '' } = useParams();

  return (
    <OrganizationVenues
      organizationId={id}
      readOnly={readOnly}
    />
  );
}
