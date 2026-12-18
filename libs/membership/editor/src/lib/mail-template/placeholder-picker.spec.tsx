import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen, within } from '@testing-library/react';

import { PlaceholderPicker } from './placeholder-picker';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
}));

const renderPicker = (props: { loginCodesOff?: boolean } = {}) =>
  render(
    <ThemeProvider theme={createTheme({ cssVariables: true })}>
      <PlaceholderPicker
        onInsert={vi.fn()}
        context={null}
        {...props}
      />
    </ThemeProvider>
  );

describe('PlaceholderPicker', () => {
  it('titles the picker and its groups as headings', () => {
    renderPicker();

    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'mailTemplates.placeholders',
      })
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'mailTemplates.placeholderAlways',
      })
    ).toBeTruthy();
  });

  it('labels the search field', () => {
    renderPicker();

    expect(
      screen.getByRole('textbox', {
        name: 'mailTemplates.searchPlaceholdersLabel',
      })
    ).toBeTruthy();
  });

  it('groups the format chips of a placeholder under its name', () => {
    renderPicker();

    const birthday = screen.getByRole('group', {
      name: 'mailTemplates.placeholderNames.user_birthday',
    });

    expect(
      within(birthday).getByRole('button', {
        name: 'mailTemplates.dateFormat.date',
      })
    ).toBeTruthy();
  });

  it('says how to insert a placeholder in the heading tooltip, first line', () => {
    renderPicker();

    expect(
      screen.getByRole('button', {
        name: /^• mailTemplates\.placeholdersHint\s• mailTemplates\.placeholdersInfo$/,
      })
    ).toBeTruthy();
    expect(screen.queryByText('mailTemplates.placeholdersHint')).toBeNull();
  });

  it('explains a group in a tooltip next to its heading', () => {
    renderPicker();

    expect(
      screen.getByRole('button', {
        name: 'mailTemplates.placeholderAlwaysHint',
      })
    ).toBeTruthy();
    expect(
      screen.queryByText('mailTemplates.placeholderAlwaysHint')
    ).toBeNull();
    // The heading keeps its own name: the tooltip sits beside it.
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'mailTemplates.placeholderAlways',
      })
    ).toBeTruthy();
  });

  it('titles the user fields as a set of their own', () => {
    renderPicker();

    const user = screen.getByRole('group', {
      name: 'mailTemplates.placeholderGroups.user',
    });

    expect(
      within(user)
        .getAllByRole('button')
        .map(chip => chip.textContent)
    ).toEqual([
      'mailTemplates.placeholderNames.user_id',
      'mailTemplates.placeholderNames.user_active',
    ]);
  });

  it("titles the recipient's address as a set of its own, the whole block first", () => {
    renderPicker();

    const address = screen.getByRole('group', {
      name: 'mailTemplates.placeholderGroups.address',
    });
    const chips = within(address)
      .getAllByRole('button')
      .map(chip => chip.textContent);

    expect(chips).toHaveLength(13);
    expect(chips[0]).toBe('mailTemplates.placeholderNames.user_address_block');
    expect(chips).toContain(
      'mailTemplates.placeholderNames.user_address_pobox'
    );
  });

  it('titles the first batch of the always-available fields too', () => {
    renderPicker();

    const person = screen.getByRole('group', {
      name: 'mailTemplates.placeholderGroups.person',
    });

    expect(
      within(person)
        .getAllByRole('button')
        .map(chip => chip.textContent)
    ).toEqual([
      'mailTemplates.placeholderNames.user_fullName',
      'mailTemplates.placeholderNames.user_firstName',
      'mailTemplates.placeholderNames.user_name',
      'mailTemplates.placeholderNames.user_email',
      'mailTemplates.placeholderNames.user_flair',
    ]);
  });

  it('titles the first batch of a purpose as its general fields', () => {
    render(
      <ThemeProvider theme={createTheme({ cssVariables: true })}>
        <PlaceholderPicker
          onInsert={vi.fn()}
          context={'invoiceCreation' as never}
        />
      </ThemeProvider>
    );

    expect(
      within(
        screen.getByRole('group', {
          name: 'mailTemplates.placeholderGroups.general',
        })
      ).getAllByRole('button').length
    ).toBeGreaterThan(0);
  });

  describe('the personal login code and its QR code', () => {
    const LOGIN_CODE_CHIPS = ['purlCode', 'purlQr'].map(
      key => `mailTemplates.placeholderNames.${key}`
    );

    // The link is written around the code, as it is around `{{jwt}}`: a ready
    // made one read like the login link of an email.
    it('offers no ready-made link beside them', () => {
      renderPicker();

      expect(
        screen.queryByRole('button', {
          name: 'mailTemplates.placeholderNames.purl',
        })
      ).toBeNull();
    });

    it.each(LOGIN_CODE_CHIPS)('offers %s', name => {
      renderPicker();

      expect(screen.getByRole('button', { name })).toBeTruthy();
    });

    describe('while the medium has login codes switched off', () => {
      it.each(LOGIN_CODE_CHIPS)(
        'does not offer %s, which would stay empty',
        name => {
          renderPicker({ loginCodesOff: true });

          expect(screen.queryByRole('button', { name })).toBeNull();
        }
      );

      it('still offers the login link sent by email', () => {
        renderPicker({ loginCodesOff: true });

        expect(
          screen.getByRole('button', {
            name: 'mailTemplates.placeholderNames.jwt',
          })
        ).toBeTruthy();
      });

      it('does not find them by searching either', () => {
        renderPicker({ loginCodesOff: true });

        fireEvent.change(
          screen.getByRole('textbox', {
            name: 'mailTemplates.searchPlaceholdersLabel',
          }),
          { target: { value: 'purl' } }
        );

        expect(screen.getByText('mailTemplates.noPlaceholders')).toBeTruthy();
      });
    });
  });
});
