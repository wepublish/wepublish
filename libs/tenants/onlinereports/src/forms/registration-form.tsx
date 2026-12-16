import styled from '@emotion/styled';
import { Checkbox } from '@mui/material';
import { useNavigate } from '@tanstack/react-router';
import { RegistrationForm } from '@wepublish/authentication/website';
import { RegisterMutationVariables } from '@wepublish/website/api';
import {
  BuilderRegistrationFormProps,
  BuilderUserFormFields,
} from '@wepublish/website/builder';
import { PropsWithChildren, useCallback, useState } from 'react';
import { DeepPartial } from 'react-hook-form';

export const SubscribeCheckboxWrapper = styled('div')`
  display: flex;
  flex-direction: row;
  gap: ${({ theme }) => theme.spacing(1)};
  align-items: center;
`;

export function OnlineReportsRegistrationForm<
  T extends Exclude<BuilderUserFormFields, 'flair'>,
>(props: PropsWithChildren<BuilderRegistrationFormProps<T>>) {
  const navigate = useNavigate();
  const [formValues, setFormValues] = useState<
    DeepPartial<RegisterMutationVariables>
  >({});

  const handleSubscribe = useCallback(async () => {
    const { email, firstName, name } = formValues;
    await navigate({
      to: '/mitmachen',
      search: {
        firstName: firstName ?? undefined,
        mail: email,
        lastName: name ?? undefined,
      },
    });
  }, [formValues, navigate]);

  return (
    <RegistrationForm
      {...props}
      onChange={setFormValues}
    >
      <SubscribeCheckboxWrapper>
        <Checkbox onClick={handleSubscribe} />
        <div>Ich möchte den OnlineReports-Recherchierfonds unterstützen.</div>
      </SubscribeCheckboxWrapper>
    </RegistrationForm>
  );
}
