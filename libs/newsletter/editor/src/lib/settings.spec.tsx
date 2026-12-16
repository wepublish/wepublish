import { fireEvent, render, screen } from '@testing-library/react';
import type { Data } from '@puckeditor/core';
import { NewsletterCampaignChannel } from '@wepublish/editor/api';
import type { DeliveryState } from './settings';
import { SettingsContext, SettingsSection, snapshotOf } from './settings';

const data = (preheader: string) =>
  ({ root: { props: { preheader } }, content: [] }) as unknown as Data;

const dispatch = vi.fn();

vi.mock('@puckeditor/core', () => ({
  usePuck: () => ({ appState: { data: data('Vorschau') }, dispatch }),
}));

const renderSection = (setTitle = vi.fn()) =>
  render(
    <SettingsContext.Provider value={{ title: 'Ausgabe 1', setTitle }}>
      <SettingsSection />
    </SettingsContext.Provider>
  );

describe('SettingsSection', () => {
  it('edits the title of the issue', () => {
    const setTitle = vi.fn();

    renderSection(setTitle);

    const input = screen.getByLabelText('newsletter.settings.title');

    expect((input as HTMLInputElement).value).toBe('Ausgabe 1');

    fireEvent.change(input, { target: { value: 'Ausgabe 2' } });

    expect(setTitle).toHaveBeenCalledWith('Ausgabe 2');
  });

  it('edits the preview text in the document, through Puck', () => {
    renderSection();

    const input = screen.getByLabelText('newsletter.blocks.preheader');

    expect((input as HTMLInputElement).value).toBe('Vorschau');

    fireEvent.change(input, { target: { value: 'Neu' } });

    expect(dispatch).toHaveBeenCalledWith({
      type: 'replaceRoot',
      root: { props: { preheader: 'Neu' } },
    });
  });
});

const delivery = (changes: Partial<DeliveryState> = {}): DeliveryState => ({
  channel: NewsletterCampaignChannel.Smtp,
  setChannel: vi.fn(),
  listId: 'list-1',
  setListId: vi.fn(),
  lists: [
    { id: 'list-1', name: 'Abendausgabe' },
    { id: 'list-2', name: 'Wochenende' },
  ],
  listsError: '',
  channelLocked: false,
  ...changes,
});

const renderDelivery = (state: DeliveryState | null) =>
  render(
    <SettingsContext.Provider
      value={{ title: 'Ausgabe 1', setTitle: vi.fn(), delivery: state }}
    >
      <SettingsSection />
    </SettingsContext.Provider>
  );

describe('SettingsSection, delivery', () => {
  it('shows neither channel nor list while SMTP is not available', () => {
    renderDelivery(null);

    expect(screen.queryByText('newsletter.settings.channel')).toBeNull();
    expect(screen.queryByLabelText('newsletter.settings.list')).toBeNull();
  });

  it('switches the channel', () => {
    const state = delivery({ channel: NewsletterCampaignChannel.Mailchimp });

    renderDelivery(state);

    expect(
      (screen.getByLabelText('Mailchimp') as HTMLInputElement).checked
    ).toBe(true);
    expect(screen.queryByLabelText('newsletter.settings.list')).toBeNull();

    fireEvent.click(screen.getByLabelText('SMTP'));

    expect(state.setChannel).toHaveBeenCalledWith(
      NewsletterCampaignChannel.Smtp
    );
  });

  it('picks the list of an SMTP issue, and clears it', () => {
    const state = delivery();

    renderDelivery(state);

    const list = screen.getByLabelText(
      'newsletter.settings.list'
    ) as HTMLSelectElement;

    expect(list.value).toBe('list-1');

    fireEvent.change(list, { target: { value: 'list-2' } });
    expect(state.setListId).toHaveBeenCalledWith('list-2');

    fireEvent.change(list, { target: { value: '' } });
    expect(state.setListId).toHaveBeenCalledWith(null);
  });

  it('says why the lists are missing', () => {
    renderDelivery(delivery({ lists: [], listsError: 'Keine Berechtigung' }));

    expect(screen.getByText('Keine Berechtigung')).toBeTruthy();
  });

  it('locks the channel once the issue is scheduled or in Mailchimp', () => {
    renderDelivery(delivery({ channelLocked: true }));

    expect((screen.getByLabelText('SMTP') as HTMLInputElement).disabled).toBe(
      true
    );
    expect(
      (screen.getByLabelText('Mailchimp') as HTMLInputElement).disabled
    ).toBe(true);
    expect(screen.getByText('newsletter.settings.channelLocked')).toBeTruthy();
  });
});

describe('snapshotOf', () => {
  it('changes with the channel and the list', () => {
    const smtp = {
      channel: NewsletterCampaignChannel.Smtp,
      listId: 'list-1',
    };

    expect(snapshotOf('Ausgabe 1', data(''), smtp)).not.toBe(
      snapshotOf('Ausgabe 1', data(''), {
        ...smtp,
        channel: NewsletterCampaignChannel.Mailchimp,
      })
    );
    expect(snapshotOf('Ausgabe 1', data(''), smtp)).not.toBe(
      snapshotOf('Ausgabe 1', data(''), { ...smtp, listId: null })
    );
  });

  it('changes with the title, so a renamed issue counts as unsaved', () => {
    expect(snapshotOf('Ausgabe 1', data(''))).not.toBe(
      snapshotOf('Ausgabe 2', data(''))
    );
  });

  it('changes with the document', () => {
    expect(snapshotOf('Ausgabe 1', data('a'))).not.toBe(
      snapshotOf('Ausgabe 1', data('b'))
    );
  });

  it('ignores whitespace around the title, as the server does', () => {
    expect(snapshotOf(' Ausgabe 1 ', data(''))).toBe(
      snapshotOf('Ausgabe 1', data(''))
    );
  });
});
