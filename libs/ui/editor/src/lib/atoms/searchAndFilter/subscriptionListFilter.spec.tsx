import '@testing-library/jest-dom/vitest';

import { createTheme, ThemeProvider } from '@mui/material';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SubscriptionListFilter } from './subscriptionListFilter';

const theme = createTheme({ cssVariables: true });

vi.mock('@apollo/client/react', () => ({
  useQuery: () => ({ data: undefined, loading: false }),
  useLazyQuery: () => [vi.fn(), { data: undefined }],
  useApolloClient: () => ({ query: vi.fn() }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
}));

const enabledFeatures = new Set<string>();

vi.mock('../../featureContext', () => ({
  useFeature: (feature: string) => enabledFeatures.has(feature),
}));

const renderFilter = (props = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <SubscriptionListFilter
        filter={{ autoRenew: true }}
        isLoading={false}
        onSetFilter={vi.fn()}
        {...props}
      />
    </ThemeProvider>
  );

describe('SubscriptionListFilter', () => {
  afterEach(() => {
    enabledFeatures.clear();
  });

  describe('legacy subscriptions', () => {
    const legacySelect = () =>
      screen.getByRole('combobox', {
        name: /^subscriptionListFilter\.legacy\b/,
      });

    it('offers no legacy filter while the feature is off', () => {
      renderFilter();

      expect(
        screen.queryByRole('combobox', {
          name: /^subscriptionListFilter\.legacy\b/,
        })
      ).not.toBeInTheDocument();
    });

    it('filters for legacy subscriptions with the feature on', async () => {
      enabledFeatures.add('legacy-subscriptions');
      const onSetFilter = vi.fn();
      renderFilter({ filter: {}, onSetFilter });

      await userEvent.click(legacySelect());
      await userEvent.click(
        screen.getByRole('option', {
          name: 'subscriptionListFilter.legacyOnly',
        })
      );
      expect(onSetFilter).toHaveBeenLastCalledWith({ legacy: true });

      await userEvent.click(legacySelect());
      await userEvent.click(
        screen.getByRole('option', {
          name: 'subscriptionListFilter.legacyNone',
        })
      );
      expect(onSetFilter).toHaveBeenLastCalledWith({ legacy: false });
    });

    it('puts the legacy hint behind an (i) inside the select', () => {
      enabledFeatures.add('legacy-subscriptions');
      renderFilter({ filter: {} });

      const hint = screen.getByRole('button', {
        name: 'subscriptionListFilter.legacyHint',
      });
      const select = screen.getByRole('combobox', {
        name: 'subscriptionListFilter.legacy',
      });

      expect(hint.closest('.MuiInputBase-root')).toBe(
        select.closest('.MuiInputBase-root')
      );
      expect(
        screen.queryByText('subscriptionListFilter.legacyHint')
      ).not.toBeInTheDocument();
    });
  });

  it.each([
    ['autoRenew', 'userSubscriptionEdit.autoRenew'],
    ['extendable', 'subscriptionListFilter.extendable'],
  ])('filters %s with a yes/no select', async (field, label) => {
    const onSetFilter = vi.fn();
    renderFilter({ filter: {}, onSetFilter });

    await userEvent.click(screen.getByRole('combobox', { name: label }));
    await userEvent.click(screen.getByRole('option', { name: 'no' }));

    expect(onSetFilter).toHaveBeenLastCalledWith({ [field]: false });
  });

  it.each([
    ['autoRenew', 'userSubscriptionEdit.autoRenew'],
    ['extendable', 'subscriptionListFilter.extendable'],
  ])('clears %s with «all»', async (field, label) => {
    const onSetFilter = vi.fn();
    renderFilter({ filter: { [field]: true }, onSetFilter });

    await userEvent.click(screen.getByRole('combobox', { name: label }));
    await userEvent.click(
      screen.getByRole('option', { name: 'subscriptionListFilter.all' })
    );

    expect(onSetFilter).toHaveBeenLastCalledWith({ [field]: undefined });
  });

  it('shows the deactivation reasons by their translation keys', async () => {
    renderFilter();

    await userEvent.click(
      screen.getByRole('combobox', {
        name: 'subscriptionList.filter.deactivationReason',
      })
    );

    expect(
      screen.getAllByRole('option').map(option => option.textContent)
    ).toEqual([
      'subscriptionList.filter.reasonNone',
      'subscriptionList.filter.reasonUserSelfDeactivated',
      'subscriptionList.filter.reasonInvoiceNotPaid',
      'subscriptionList.filter.reasonUserReplacedSubscription',
      'subscriptionList.filter.reasonChargeback',
    ]);
  });

  it('leaves the reset to the toolbar', () => {
    renderFilter();

    expect(
      screen.queryByRole('button', { name: /subscriptionList.filter.reset/ })
    ).not.toBeInTheDocument();
  });

  it('labels the owner search instead of relying on its placeholder', () => {
    renderFilter();

    expect(
      screen.getByRole('combobox', { name: 'userSubscriptionEdit.selectUser' })
    ).toBeInTheDocument();
  });

  it('keeps its fields mounted across a reset', () => {
    const { rerender } = renderFilter({ filter: { autoRenew: true } });

    const before = screen.getByRole('combobox', {
      name: 'userSubscriptionEdit.autoRenew',
    });

    rerender(
      <ThemeProvider theme={theme}>
        <SubscriptionListFilter
          filter={{}}
          isLoading={false}
          onSetFilter={vi.fn()}
        />
      </ThemeProvider>
    );

    expect(
      screen.getByRole('combobox', { name: 'userSubscriptionEdit.autoRenew' })
    ).toBe(before);
  });
});
