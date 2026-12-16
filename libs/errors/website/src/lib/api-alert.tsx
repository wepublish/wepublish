import { Alert, NoSsr } from '@mui/material';
import { ErrorCode } from '@wepublish/errors';
import { t } from 'i18next';
import {
  BuilderApiAlertProps,
  useWebsiteBuilder,
} from '@wepublish/website/builder';

enum ErrorMessage {
  EmailAlreadyInUse = 'Email already in use',
}

const translations: [string | RegExp, string][] = [
  [ErrorMessage.EmailAlreadyInUse, 'apiErrors.emailAlreadyInUse'],
  [ErrorCode.PaymentAlreadyRunning, 'apiErrors.paymentAlreadyRunning'],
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
  [/^Gift code .+ was not found\.$/, 'apiErrors.giftCodeNotFound'],
];

export function translateApolloErrorMessage(errorMessage: string): string {
  const match = translations.find(([message]) =>
    typeof message === 'string' ?
      message === errorMessage
    : message.test(errorMessage)
  );

  return match ? t(match[1]) : errorMessage;
}

export function ApiAlert({ error, ...props }: BuilderApiAlertProps) {
  const {
    elements: { Link },
  } = useWebsiteBuilder();

  const loginLink =
    typeof window !== 'undefined' ?
      `/login?intended=${window.location.pathname}${window.location.search}`
    : `/login`;

  return (
    <NoSsr>
      <Alert {...props}>
        {translateApolloErrorMessage(error.message)}

        {error.message === ErrorMessage.EmailAlreadyInUse && (
          <>
            {' '}
            <Link href={loginLink}>{'Bitte einloggen'}</Link>
          </>
        )}
      </Alert>
    </NoSsr>
  );
}
