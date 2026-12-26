import { CollabResource, CollabResources } from './collab-resources';
import {
  AllPermissions,
  CanCreateUser,
  CanUpdateEditorialAgent,
  CanUpdateSettings,
  CanUpdateTag,
  CanUpdateWebsiteSettings,
} from './permissions';

describe('CollabResources', () => {
  it('names each resource with letters only, as the room id requires', () => {
    for (const resource of Object.keys(CollabResources)) {
      expect(resource).toMatch(/^[a-zA-Z]+$/);
    }
  });

  it('requires at least one known write permission per resource', () => {
    for (const { write } of Object.values(CollabResources)) {
      expect(write.length).toBeGreaterThan(0);

      for (const permission of write) {
        expect(AllPermissions).toContain(permission);
      }
    }
  });

  it('copies the write permission from the update resolver', () => {
    const tag: CollabResource = 'tag';

    expect(CollabResources[tag].write).toEqual([CanUpdateTag]);
    expect(CollabResources.user.write).toEqual([CanCreateUser]);
    expect(CollabResources.settings.write).toEqual([CanUpdateSettings]);
    expect(CollabResources.websiteTheme.write).toEqual([
      CanUpdateWebsiteSettings,
    ]);
    expect(CollabResources.editorialAgent.write).toEqual([
      CanUpdateEditorialAgent,
    ]);
    expect(CollabResources.editorialSubAgent.write).toEqual([
      CanUpdateEditorialAgent,
    ]);
  });
});
