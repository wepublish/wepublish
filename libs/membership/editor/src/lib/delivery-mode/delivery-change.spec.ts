import {
  describeDeliveryChange,
  describeDeliveryChangeDetails,
  reasonKey,
} from './delivery-change';

const t = ((key: string) => key) as never;
const formatDate = (iso: string) => `date(${iso})`;

describe('describeDeliveryChange', () => {
  it('reads origin, reason, date and who, in that order', () => {
    expect(
      describeDeliveryChange(
        t,
        {
          origin: 'manual',
          reason: 'kept',
          changedAt: '2026-10-12T08:00:00.000Z',
          changedBy: { firstName: 'Jane', name: 'Doe' },
        },
        formatDate
      )
    ).toBe(
      'deliveryMode.origin.manual · deliveryMode.reason.kept · date(2026-10-12T08:00:00.000Z) · Jane Doe'
    );
  });

  it('adds the api key that did it on behalf of that person', () => {
    const withValues = ((key: string, values?: { key?: string }) =>
      values?.key ? `${key}(${values.key})` : key) as never;

    expect(
      describeDeliveryChange(
        withValues,
        {
          origin: 'manual',
          changedBy: { firstName: 'Jane', name: 'Doe' },
          changedByApiToken: { name: 'Import' },
        },
        formatDate
      )
    ).toBe(
      'deliveryMode.origin.manual · Jane Doe · deliveryMode.viaApiKey(Import)'
    );
  });

  it('shows a note written by hand as it was written', () => {
    expect(
      describeDeliveryChange(
        t,
        { origin: 'userChoice', reason: 'am Telefon, 3.12.' },
        formatDate
      )
    ).toBe('deliveryMode.origin.userChoice · am Telefon, 3.12.');
  });

  it('leaves out what is not known', () => {
    expect(
      describeDeliveryChange(
        t,
        {
          origin: 'suggestion',
          reason: null,
          changedAt: null,
          changedBy: null,
        },
        formatDate
      )
    ).toBe('deliveryMode.origin.suggestion');
  });

  it('has nothing to say without a decision', () => {
    expect(
      describeDeliveryChange(
        t,
        { origin: null, reason: null, changedAt: null, changedBy: null },
        formatDate
      )
    ).toBeNull();
  });
});

describe('reasonKey', () => {
  it('turns the namespace colon into an underscore for i18next', () => {
    expect(reasonKey('emailQuality:dead')).toBe('emailQuality_dead');
    expect(reasonKey('kept')).toBe('kept');
  });
});

describe('describeDeliveryChangeDetails', () => {
  it('reads reason, date and who, without how the person got there', () => {
    expect(
      describeDeliveryChangeDetails(
        t,
        {
          origin: 'userChoice',
          reason: 'am Telefon',
          changedAt: '2026-12-03T08:00:00.000Z',
          changedBy: { firstName: 'Jane', name: 'Doe' },
        },
        formatDate
      )
    ).toBe('am Telefon · date(2026-12-03T08:00:00.000Z) · Jane Doe');
  });

  it('is empty when nothing else is known', () => {
    expect(
      describeDeliveryChangeDetails(t, { origin: 'userChoice' }, formatDate)
    ).toBe('');
  });
});
