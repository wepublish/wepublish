import {
  CollabResource,
  collabResourceOf,
  CollabResources,
} from './collab-resources';
import {
  AllPermissions,
  CanUpdateEditorialAgent,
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

  it('reads the resource from a room with or without an id', () => {
    expect(collabResourceOf('tag:abc-1_2')).toBe('tag');
    expect(collabResourceOf('websiteTheme')).toBe('websiteTheme');
  });

  it.each([
    'user',
    'userRole',
    'externalApp',
    'peer',
    'paymentMethod',
    'paymentSetting',
    'aiSetting',
    'analyticsSetting',
    'challengeSetting',
    'trackingPixelSetting',
    'settings',
    'websiteAnalytics',
    'websiteAds',
    'subscription',
    'userConsent',
    'comment',
  ])('keeps the %s form out of collaboration', resource => {
    expect(collabResourceOf(resource)).toBeUndefined();
  });

  it('knows no resource for a malformed room or an unknown resource', () => {
    for (const room of [
      '',
      'tag:',
      'tag:a/b',
      `tag:${'x'.repeat(65)}`,
      'nope:abc',
      'toString',
      'constructor:x',
      ' tag:abc',
    ]) {
      expect(collabResourceOf(room)).toBeUndefined();
    }
  });
});
