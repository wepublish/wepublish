import { RadioGroup } from '@mui/material';
import { screen } from '@testing-library/react';
import { mockMemberPlan, renderWithProviders } from '@wepublish/mocks/website';

import { MemberPlanItem } from './memberplan-picker-item';

const plan = mockMemberPlan({ name: 'Nummer ZWÖLF - Fankurve' });

const renderItem = (displayName?: React.ReactNode) =>
  renderWithProviders(
    <RadioGroup>
      <MemberPlanItem
        slug={plan.slug}
        name={plan.name}
        displayName={displayName}
        currency={plan.currency}
        periodicityPricing={plan.periodicityPricing}
        extendable={plan.extendable}
        shortDescription={plan.shortDescription}
        tags={plan.tags}
        goodies={plan.goodies}
      />
    </RadioGroup>
  );

describe('MemberPlanItem', () => {
  it('shows the plan name', () => {
    renderItem();

    expect(screen.getByText('Nummer ZWÖLF - Fankurve')).toBeInTheDocument();
  });

  // A tenant may lay the name out differently, e.g. on two lines.
  it('shows a display name instead, when one is given', () => {
    renderItem(<span data-testid="display-name">Nummer ZWÖLF</span>);

    expect(screen.getByTestId('display-name')).toBeInTheDocument();
    expect(
      screen.queryByText('Nummer ZWÖLF - Fankurve')
    ).not.toBeInTheDocument();
  });

  it('keeps the plan name on the radio', () => {
    renderItem(<span>Nummer ZWÖLF</span>);

    expect(screen.getByRole('radio')).toHaveAttribute(
      'name',
      'Nummer ZWÖLF - Fankurve'
    );
  });
});
