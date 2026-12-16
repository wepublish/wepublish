/**
 * The header's send actions for an issue sent over SMTP: «Testversand» and
 * «Versand planen …». Both send what is *stored*, so both wait for a save;
 * the send also waits for a saved list.
 *
 * The dialogs are mounted only while open, so each opening starts from the
 * issue as it is then.
 */
import { usePuck } from '@puckeditor/core';
import type { Data } from '@puckeditor/core';
import type { NewsletterCampaignSendStateFragment } from '@wepublish/editor/api';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { canSchedule, preheaderOf } from './send';
import { SendDialog } from './send-dialog';
import type { Delivery } from './settings';
import { snapshotOf } from './settings';
import { TestSendDialog } from './test-send-dialog';

export interface SendActionsProps {
  campaignId: string;
  title: string;
  saved: string | null;
  /** As saved: the send goes to the stored list. */
  delivery: Delivery;
  listName: string | null;
  sendState: NewsletterCampaignSendStateFragment | null;
  /** The API wrote the preview text into the stored document. */
  onScheduled: (data: Data) => void;
}

export function SendActions({
  campaignId,
  title,
  saved,
  delivery,
  listName,
  sendState,
  onScheduled,
}: SendActionsProps) {
  const { t } = useTranslation();
  const { appState, dispatch } = usePuck();
  const [sendOpen, setSendOpen] = useState(false);
  const [testOpen, setTestOpen] = useState(false);

  const dirty = snapshotOf(title, appState.data, delivery) !== saved;
  const schedulable = canSchedule({
    sendStatus: sendState?.sendStatus ?? null,
    startedAt: sendState?.startedAt ?? null,
  });

  const sendBlocker =
    dirty ? t('newsletter.send.saveFirst')
    : !delivery.listId ? t('newsletter.send.listFirst')
    : undefined;

  const scheduled = (preheader: string) => {
    const root = appState.data.root;
    // Puck types root props as its own default (`title`) only; ours are
    // `{ preheader }`, as `createConfig` declares them.
    const props: Record<string, unknown> = { ...root.props, preheader };
    const next = { ...root, props };

    dispatch({ type: 'replaceRoot', root: next });
    onScheduled({ ...appState.data, root: next } as Data);
    setSendOpen(false);
  };

  return (
    <>
      <button
        type="button"
        className="editor-secondary"
        disabled={dirty}
        title={dirty ? t('newsletter.send.saveFirst') : undefined}
        onClick={() => setTestOpen(true)}
      >
        {t('newsletter.send.openTest')}
      </button>
      {schedulable && (
        <button
          type="button"
          className="editor-secondary"
          disabled={!!sendBlocker}
          title={sendBlocker}
          onClick={() => setSendOpen(true)}
        >
          {t('newsletter.send.open')}
        </button>
      )}

      {sendOpen && (
        <SendDialog
          open
          onClose={() => setSendOpen(false)}
          campaignId={campaignId}
          title={title.trim()}
          listName={listName ?? ''}
          preheader={preheaderOf(appState.data.root.props)}
          onScheduled={scheduled}
          onTest={() => setTestOpen(true)}
        />
      )}
      {testOpen && (
        <TestSendDialog
          open
          onClose={() => setTestOpen(false)}
          campaignId={campaignId}
          title={title.trim()}
        />
      )}
    </>
  );
}
