import { ErrorCode } from '@wepublish/errors';
import { t } from 'i18next';

import { translateApolloErrorMessage } from './api-alert';

describe('translateApolloErrorMessage', () => {
  it.each([
    ['This gift code cannot be redeemed.', 'apiErrors.giftCodeRejected'],
    [
      'Too many gift code attempts. Please try again in an hour.',
      'apiErrors.giftCodeTooManyAttempts',
    ],
    ['Gift code cannot be paid', 'apiErrors.giftCodeCannotBePaid'],
    ['Gift code cannot be canceled', 'apiErrors.giftCodeCannotBeCanceled'],
    ['Gift code offer is not available', 'apiErrors.giftCodeOfferUnavailable'],
    [
      'Discount codes cannot be used for this gift.',
      'apiErrors.giftCodeNoDiscount',
    ],
    ['DiscountCode is invalid.', 'apiErrors.discountCodeInvalid'],
    ['DiscountCode has expired.', 'apiErrors.discountCodeExpired'],
    [
      'Payment method cannot be used for this purchase',
      'apiErrors.paymentMethodNotAllowed',
    ],
    ['Gift code gc-1 was not found.', 'apiErrors.giftCodeNotFound'],
    ['Email already in use', 'apiErrors.emailAlreadyInUse'],
    [ErrorCode.PaymentAlreadyRunning, 'apiErrors.paymentAlreadyRunning'],
  ])('translates "%s"', (message, key) => {
    const translated = translateApolloErrorMessage(message);

    expect(translated).toBe(t(key));
    expect(translated).not.toBe(message);
    expect(translated).not.toBe(key);
  });

  it('leaves unknown messages as they are', () => {
    expect(translateApolloErrorMessage('Something else')).toBe(
      'Something else'
    );
  });
});
