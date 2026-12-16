import { useQuery } from '@apollo/client/react';
import { FormControl, FormHelperText, FormLabel } from '@mui/material';
import {
  MemberPlanListDocument,
  PaymentMethodListDocument,
} from '@wepublish/editor/api';
import { fieldComponent, useField } from '@wepublish/form/editor';
import { useTranslation } from 'react-i18next';

import { MergeFieldExpressionEditor } from './mergeFieldExpression';

function MergeFieldExpressionInput() {
  const { t } = useTranslation();
  const { ref, ...field } = useField<string | undefined>();
  const { data: memberPlanData } = useQuery(MemberPlanListDocument, {
    variables: { take: 200 },
  });
  const { data: paymentMethodData } = useQuery(PaymentMethodListDocument);
  const memberPlanSlugs = (memberPlanData?.memberPlans.nodes ?? []).map(
    ({ slug, name }) => ({ slug, name })
  );
  const paymentMethodSlugs = (paymentMethodData?.paymentMethods ?? []).map(
    ({ slug, name }) => ({ slug, name })
  );
  const labelId = `${field.id}-label`;

  return (
    <FormControl
      fullWidth
      error={field.invalid}
      required={field.required}
      disabled={field.disabled}
    >
      {!field.hideLabel && (
        <FormLabel
          id={labelId}
          sx={{ mb: 1 }}
        >
          {field.label}
        </FormLabel>
      )}

      <MergeFieldExpressionEditor
        value={field.value ?? ''}
        onChange={field.onChange}
        memberPlanSlugs={memberPlanSlugs}
        paymentMethodSlugs={paymentMethodSlugs}
        labelId={labelId}
        disabled={field.disabled || field.readOnly}
        inputRef={ref}
      />

      {field.invalid && <FormHelperText>{field.error}</FormHelperText>}

      <FormHelperText sx={{ whiteSpace: 'pre-line', mx: 0 }}>
        {t('integrations.mailchimpSyncSettings.mergeFieldHelp')}
      </FormHelperText>
    </FormControl>
  );
}

export const MergeFieldExpressionField = fieldComponent<string>()(
  MergeFieldExpressionInput
);
