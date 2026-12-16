import { useQuery } from '@apollo/client/react';
import { InvoicesDocument } from '@wepublish/editor/api';
import { InvoiceListPanel } from '@wepublish/ui/editor';
import { useParams } from 'react-router-dom';

export function UserInvoices() {
  const { id = '' } = useParams();
  const { data, refetch } = useQuery(InvoicesDocument, {
    variables: { take: 100, filter: { userID: id } },
  });

  return (
    <div id="invoices">
      <InvoiceListPanel
        invoices={data?.invoices.nodes}
        onInvoicePaid={() => void refetch()}
      />
    </div>
  );
}
