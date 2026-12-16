import { AllPermissions } from '@wepublish/permissions';
import {
  isWebhookEventType,
  parseWebhookEventData,
  WEBHOOK_EVENTS,
  WEBHOOK_EVENT_TYPES,
} from './event-catalogue';

describe('webhook event catalogue', () => {
  it('knows user.created', () => {
    expect(WEBHOOK_EVENT_TYPES).toContain('user.created');
    expect(isWebhookEventType('user.created')).toBe(true);
    expect(isWebhookEventType('user.exploded')).toBe(false);
  });

  it.each(WEBHOOK_EVENT_TYPES)(
    '%s has a description, a known read permission and an example that fits its schema',
    type => {
      const definition = WEBHOOK_EVENTS[type];

      expect(definition.description).not.toBe('');
      expect(AllPermissions).toContain(definition.permission);
      expect(parseWebhookEventData(type, definition.example)).toEqual(
        definition.example
      );
    }
  );

  it('refuses data that does not fit the schema', () => {
    expect(() =>
      parseWebhookEventData('user.created', { userId: 'u1', origin: 'import' })
    ).toThrow();
  });

  // Thin payloads: a field nobody declared must not slip out to a receiver.
  it('refuses fields the schema does not declare', () => {
    expect(() =>
      parseWebhookEventData('user.created', {
        ...WEBHOOK_EVENTS['user.created'].example,
        email: 'reader@example.com',
      })
    ).toThrow();
  });

  it.each([
    'article.published',
    'article.unpublished',
    'page.published',
    'page.unpublished',
  ])('knows %s', type => {
    expect(WEBHOOK_EVENT_TYPES).toContain(type);
  });

  // Nothing is read later: every event goes out as it was reported.
  it.each(WEBHOOK_EVENT_TYPES)('%s has no second shape to be stored in', type => {
    expect(WEBHOOK_EVENTS[type]).not.toHaveProperty('reference');
  });

  it.each(['article.unpublished', 'page.unpublished'] as const)(
    '%s says whether the content was unpublished or deleted',
    type => {
      const { example } = WEBHOOK_EVENTS[type];

      expect(
        parseWebhookEventData(type, { ...example, reason: 'deleted' })
      ).toMatchObject({ reason: 'deleted' });
      expect(() =>
        parseWebhookEventData(type, { ...example, reason: 'expired' })
      ).toThrow();
    }
  );
});
