import { Webhook } from 'standardwebhooks';
import {
  generateWebhookSecret,
  signWebhook,
  webhookMessageId,
} from './webhook-signer';

describe('webhook signer', () => {
  const timestamp = new Date();
  const body = JSON.stringify({ type: 'user.created', data: { userId: '1' } });

  it('creates secrets in the Standard Webhooks format', () => {
    const secret = generateWebhookSecret();

    expect(secret).toMatch(/^whsec_[A-Za-z0-9+/]{43}=$/);
    expect(generateWebhookSecret()).not.toBe(secret);
  });

  it('derives the message id from the event, so every retry carries the same one', () => {
    expect(webhookMessageId('0193-abc')).toBe('msg_0193-abc');
  });

  it('signs so that the reference library accepts the request', () => {
    const secret = generateWebhookSecret();
    const headers = signWebhook({
      id: 'msg_1',
      timestamp,
      body,
      secrets: [secret],
    });

    expect(headers).toEqual({
      'webhook-id': 'msg_1',
      'webhook-timestamp': String(Math.floor(timestamp.getTime() / 1000)),
      'webhook-signature': expect.stringMatching(/^v1,[A-Za-z0-9+/]+=*$/),
    });
    expect(new Webhook(secret).verify(body, headers)).toEqual(JSON.parse(body));
  });

  it('is refused when the body was changed', () => {
    const secret = generateWebhookSecret();
    const headers = signWebhook({
      id: 'msg_1',
      timestamp,
      body,
      secrets: [secret],
    });

    expect(() => new Webhook(secret).verify(`${body} `, headers)).toThrow();
  });

  it('sends one signature per secret during a rotation, and each one verifies', () => {
    const current = generateWebhookSecret();
    const previous = generateWebhookSecret();
    const headers = signWebhook({
      id: 'msg_1',
      timestamp,
      body,
      secrets: [current, previous],
    });

    expect(headers['webhook-signature'].split(' ')).toHaveLength(2);
    expect(new Webhook(current).verify(body, headers)).toBeTruthy();
    expect(new Webhook(previous).verify(body, headers)).toBeTruthy();
    expect(() =>
      new Webhook(generateWebhookSecret()).verify(body, headers)
    ).toThrow();
  });
});
