import { useQuery } from '@apollo/client/react';
import { EditorPlaceDocument } from '@wepublish/editor/api';
import { useParams } from 'react-router-dom';

import { ProInfirmisSummary } from './pro-infirmis-summary';

export function ProInfirmisSection() {
  const { id = '' } = useParams();
  const { data } = useQuery(EditorPlaceDocument, { variables: { id } });
  const place = data?.place;

  return (
    <ProInfirmisSummary
      entryId={place?.gintoEntryId}
      entry={place?.gintoEntry}
    />
  );
}
