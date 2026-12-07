import { ONE_OF_METADATA_KEY } from '@wepublish/nest-modules';
import { CanUpdateOrganization } from '@wepublish/permissions';
import {
  PERMISSIONS_METADATA_KEY,
  PermissionsGuard,
} from '@wepublish/permissions/api';
import { GintoResolver } from './ginto.resolver';

describe('GintoResolver', () => {
  it('lets whoever may edit venues search Ginto', () => {
    const handler = GintoResolver.prototype.gintoEntries;

    expect(Reflect.getMetadata(PERMISSIONS_METADATA_KEY, handler)).toEqual([
      CanUpdateOrganization,
    ]);
    expect(Reflect.getMetadata(ONE_OF_METADATA_KEY, handler)).toContain(
      PermissionsGuard
    );
    expect(Reflect.getMetadata('public', handler)).toBeFalsy();
  });

  it('answers with the cached search', async () => {
    const ginto = { search: vi.fn().mockResolvedValue([{ entryId: 'e-1' }]) };

    expect(
      await new GintoResolver(ginto as any).gintoEntries({ search: 'Nuit' })
    ).toEqual([{ entryId: 'e-1' }]);
    expect(ginto.search).toHaveBeenCalledWith('Nuit');
  });
});
