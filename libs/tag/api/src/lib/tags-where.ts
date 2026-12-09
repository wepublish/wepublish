import { compileRelatedIds, RelatedIdsFilter } from '@wepublish/utils/api';

export const compileTagsWhere = (filter: RelatedIdsFilter) => {
  const tags = compileRelatedIds(filter, tagId => ({ tagId }));

  return tags && { tags };
};
