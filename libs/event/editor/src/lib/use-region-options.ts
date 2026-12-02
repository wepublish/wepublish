import { useQuery } from '@apollo/client/react';
import { EventRegionsDocument } from '@wepublish/editor/api';

export function useRegionOptions() {
  const { data } = useQuery(EventRegionsDocument);
  const regions = data?.eventRegions ?? [];

  return ({ regionId }: { regionId?: string | null }) =>
    regions
      .filter(region => region.enabled !== false || region.id === regionId)
      .map(region => ({ value: region.id, label: region.name }));
}
