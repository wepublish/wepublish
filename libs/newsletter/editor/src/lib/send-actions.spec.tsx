import type { Data } from '@puckeditor/core';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  NewsletterCampaignChannel,
  NewsletterSendStatus,
} from '@wepublish/editor/api';
import type { NewsletterCampaignSendStateFragment } from '@wepublish/editor/api';
import { SendActions } from './send-actions';
import { snapshotOf } from './settings';

const data = {
  root: { props: { preheader: 'Gemeinderat' } },
  content: [],
} as unknown as Data;
const dispatch = vi.fn();

vi.mock('@puckeditor/core', () => ({
  usePuck: () => ({ appState: { data }, dispatch }),
}));

vi.mock('./send-dialog', () => ({
  SendDialog: ({
    preheader,
    onScheduled,
  }: {
    preheader: string;
    onScheduled: (preheader: string) => void;
  }) => (
    <button
      type="button"
      onClick={() => onScheduled('Neu')}
    >
      {`send dialog: ${preheader}`}
    </button>
  ),
}));

vi.mock('./test-send-dialog', () => ({
  TestSendDialog: () => <p>test dialog</p>,
}));

const delivery = { channel: NewsletterCampaignChannel.Smtp, listId: 'list-1' };

const renderActions = ({
  saved = snapshotOf('Ausgabe 1', data, delivery),
  listId = 'list-1',
  sendState = null,
  onScheduled = vi.fn(),
}: {
  saved?: string | null;
  listId?: string | null;
  sendState?: Partial<NewsletterCampaignSendStateFragment> | null;
  onScheduled?: (data: Data) => void;
} = {}) =>
  render(
    <SendActions
      campaignId="campaign-1"
      title="Ausgabe 1"
      saved={saved}
      delivery={{ ...delivery, listId }}
      listName="Abendausgabe"
      sendState={sendState as NewsletterCampaignSendStateFragment | null}
      onScheduled={onScheduled}
    />
  );

const button = (name: string) =>
  screen.getByRole('button', { name }) as HTMLButtonElement;

describe('SendActions', () => {
  beforeEach(() => dispatch.mockClear());

  it('offers a test send and the send of a saved issue with a list', () => {
    renderActions();

    expect(button('newsletter.send.openTest').disabled).toBe(false);
    expect(button('newsletter.send.open').disabled).toBe(false);

    fireEvent.click(button('newsletter.send.openTest'));

    expect(screen.getByText('test dialog')).toBeTruthy();
  });

  it('asks for a save first', () => {
    renderActions({ saved: snapshotOf('Ausgabe 0', data, delivery) });

    expect(button('newsletter.send.openTest').disabled).toBe(true);
    expect(button('newsletter.send.open').disabled).toBe(true);
    expect(button('newsletter.send.open').title).toBe(
      'newsletter.send.saveFirst'
    );
  });

  it('asks for a list first', () => {
    const noList = { ...delivery, listId: null };

    renderActions({
      listId: null,
      saved: snapshotOf('Ausgabe 1', data, noList),
    });

    expect(button('newsletter.send.open').disabled).toBe(true);
    expect(button('newsletter.send.open').title).toBe(
      'newsletter.send.listFirst'
    );
  });

  it('offers no second send while one is planned or under way', () => {
    renderActions({
      sendState: {
        sendStatus: NewsletterSendStatus.Scheduled,
        startedAt: null,
      },
    });

    expect(
      screen.queryByRole('button', { name: 'newsletter.send.open' })
    ).toBeNull();
    expect(button('newsletter.send.openTest')).toBeTruthy();
  });

  it('writes the preview text it scheduled with back into the document', () => {
    const onScheduled = vi.fn();

    renderActions({ onScheduled });

    fireEvent.click(button('newsletter.send.open'));
    fireEvent.click(button('send dialog: Gemeinderat'));

    const root = { props: { preheader: 'Neu' } };

    expect(dispatch).toHaveBeenCalledWith({ type: 'replaceRoot', root });
    expect(onScheduled).toHaveBeenCalledWith({ ...data, root });
    expect(screen.queryByText('send dialog: Gemeinderat')).toBeNull();
  });
});
