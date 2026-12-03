import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createTheme, ThemeProvider } from '@mui/material';

import { DOCX, MailAttachmentPicker, PDF } from './mail-attachment-picker';

const theme = createTheme({ cssVariables: true });

const useQuery = vi.fn();

vi.mock('@apollo/client/react', async importOriginal => ({
  ...(await importOriginal<typeof import('@apollo/client/react')>()),
  useQuery: (...args: unknown[]) => useQuery(...args),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const documents = [
  { id: 'contract', title: 'Vertrag', filename: 'vertrag', mimeType: DOCX },
  { id: 'terms', title: null, filename: 'agb', mimeType: DOCX },
  {
    id: 'qr-bill',
    title: 'QR-Einzahlungsschein',
    filename: 'qr',
    mimeType: PDF,
  },
  {
    id: 'old',
    title: 'Alter Vertrag',
    filename: 'alt',
    mimeType: 'application/msword',
  },
];

const renderPicker = (value: string[], onChange = vi.fn(), readOnly = false) =>
  render(
    <ThemeProvider theme={theme}>
      <MailAttachmentPicker
        value={value}
        onChange={onChange}
        readOnly={readOnly}
      />
    </ThemeProvider>
  );

const open = () => fireEvent.mouseDown(screen.getByRole('combobox'));

describe('MailAttachmentPicker', () => {
  beforeEach(() => {
    useQuery.mockReturnValue({ data: { documents: { nodes: documents } } });
  });

  afterEach(cleanup);

  // A .docx is filled in and converted, a pdf goes as it is; the old binary
  // .doc can be neither.
  it('offers Word documents and pdfs, and nothing else', () => {
    renderPicker([]);
    open();

    expect(screen.getByRole('option', { name: 'Vertrag' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'agb' })).toBeTruthy();
    expect(
      screen.getByRole('option', { name: 'QR-Einzahlungsschein' })
    ).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Alter Vertrag' })).toBeNull();
  });

  it('sorts the documents under what they are', () => {
    renderPicker([]);
    open();

    expect(
      screen.getByText('mailTemplates.edit.attachmentTypes.word')
    ).toBeTruthy();
    expect(
      screen.getByText('mailTemplates.edit.attachmentTypes.pdf')
    ).toBeTruthy();
  });

  it('attaches a pdf', () => {
    const onChange = vi.fn();
    renderPicker(['terms'], onChange);
    open();

    fireEvent.click(
      screen.getByRole('option', { name: 'QR-Einzahlungsschein' })
    );

    expect(onChange).toHaveBeenCalledWith(['terms', 'qr-bill']);
  });

  it("only shows the documents where they are not this version's to change", () => {
    const onChange = vi.fn();
    renderPicker(['terms', 'qr-bill'], onChange, true);

    expect(screen.getByText('agb')).toBeTruthy();
    expect(screen.getByText('QR-Einzahlungsschein')).toBeTruthy();
    expect(screen.queryByTestId('CancelIcon')).toBeNull();

    open();

    expect(screen.queryByRole('option')).toBeNull();
  });

  it('adds a chosen document after the ones already attached', () => {
    const onChange = vi.fn();
    renderPicker(['terms'], onChange);
    open();

    fireEvent.click(screen.getByRole('option', { name: 'Vertrag' }));

    expect(onChange).toHaveBeenCalledWith(['terms', 'contract']);
  });

  it('shows the attached documents in their order', () => {
    renderPicker(['terms', 'contract']);

    const chips = screen
      .getAllByRole('button')
      .map(chip => chip.textContent)
      .filter(text => text === 'agb' || text === 'Vertrag');

    expect(chips).toEqual(['agb', 'Vertrag']);
  });

  it('removes a document', () => {
    const onChange = vi.fn();
    renderPicker(['terms', 'contract'], onChange);

    fireEvent.click(screen.getAllByTestId('CancelIcon')[0]);

    expect(onChange).toHaveBeenCalledWith(['contract']);
  });

  it('keeps an attached document it has not loaded yet', () => {
    useQuery.mockReturnValue({ data: undefined, loading: true });
    renderPicker(['contract']);

    expect(screen.getByText('contract')).toBeTruthy();
  });
});
