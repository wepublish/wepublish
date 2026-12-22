import { SortOrder } from '@wepublish/utils/api';
import { AudioSort } from './audio.model';
import { createAudioOrder } from './audio.service';

describe('createAudioOrder', () => {
  it.each([
    [AudioSort.CreatedAt, 'createdAt'],
    [AudioSort.ModifiedAt, 'modifiedAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createAudioOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createAudioOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
