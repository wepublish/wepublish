import { SortOrder } from '@wepublish/utils/api';
import { InvoiceSort } from './invoice.model';
import { createInvoiceOrder } from './invoice.service';

describe('createInvoiceOrder', () => {
  it.each([
    [InvoiceSort.CreatedAt, 'createdAt'],
    [InvoiceSort.ModifiedAt, 'modifiedAt'],
    [InvoiceSort.PaidAt, 'paidAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createInvoiceOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createInvoiceOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
