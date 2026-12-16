/**
 * The «Einstellungen» plugin in the left sidebar: what belongs to the issue
 * rather than to one of its blocks — the title and the preview text.
 *
 * The two live in different places. The title is not part of the document — it
 * is a column of its own and never rendered into the mail — so it is held by
 * the editor page next to the document rather than in Puck's data, and reaches
 * this panel through a context the way the report does. The preview text *is*
 * part of the document, Puck's root props, so it is read and written through
 * Puck, which keeps it in undo and in the unsaved-changes check. Both are saved
 * by the same button.
 *
 * Channel and list, offered only while SMTP is available, are columns like the
 * title and travel the same way, with the same Save button.
 */
import { usePuck } from '@puckeditor/core';
import type { Data } from '@puckeditor/core';
import { NewsletterCampaignChannel } from '@wepublish/editor/api';
import { createContext, useContext, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { fromPuckData } from './convert';

export interface Delivery {
  channel: NewsletterCampaignChannel;
  listId: string | null;
}

export interface DeliveryState extends Delivery {
  setChannel: (channel: NewsletterCampaignChannel) => void;
  setListId: (listId: string | null) => void;
  lists: ReadonlyArray<{ id: string; name: string }>;
  listsError: string;
  /** Scheduled once, or transferred to Mailchimp: the API refuses a switch. */
  channelLocked: boolean;
}

export interface SettingsState {
  title: string;
  setTitle: (title: string) => void;
  /** Null while SMTP is not available: the channel is then not offered. */
  delivery?: DeliveryState | null;
}

export const SettingsContext = createContext<SettingsState>({
  title: '',
  setTitle: () => undefined,
});

/**
 * What the save and push states compare: the title together with the document,
 * so a renamed issue counts as unsaved — and, because the title is the subject
 * of the Mailchimp draft, as not yet pushed. Trimmed as the server trims it.
 * Channel and list count too, so a switch is unsaved until it is saved.
 */
export const snapshotOf = (
  title: string,
  data: Data,
  delivery: Delivery | null = null
) =>
  JSON.stringify([
    title.trim(),
    fromPuckData(data),
    delivery && [delivery.channel, delivery.listId],
  ]);

const CHANNELS = [
  { value: NewsletterCampaignChannel.Mailchimp, label: 'Mailchimp' },
  { value: NewsletterCampaignChannel.Smtp, label: 'SMTP' },
];

function DeliverySettings({ delivery }: { delivery: DeliveryState }) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <>
      <fieldset className="settings-fieldset">
        <legend className="settings-label">
          {t('newsletter.settings.channel')}
        </legend>
        {CHANNELS.map(({ value, label }) => (
          <label
            key={value}
            className="settings-radio"
          >
            <input
              type="radio"
              name={`${id}-channel`}
              value={value}
              checked={delivery.channel === value}
              disabled={delivery.channelLocked}
              onChange={() => delivery.setChannel(value)}
            />
            {label}
          </label>
        ))}
        <p className="settings-hint">
          {delivery.channelLocked ?
            t('newsletter.settings.channelLocked')
          : t('newsletter.settings.channelHint')}
        </p>
      </fieldset>

      {delivery.channel === NewsletterCampaignChannel.Smtp && (
        <>
          <label
            className="settings-label"
            htmlFor={`${id}-list`}
          >
            {t('newsletter.settings.list')}
          </label>
          <select
            id={`${id}-list`}
            className="settings-input"
            value={delivery.listId ?? ''}
            onChange={event => delivery.setListId(event.target.value || null)}
          >
            <option value="">{t('newsletter.settings.noList')}</option>
            {delivery.lists.map(list => (
              <option
                key={list.id}
                value={list.id}
              >
                {list.name}
              </option>
            ))}
          </select>
          <p
            className="settings-hint"
            data-kind={delivery.listsError ? 'error' : undefined}
          >
            {delivery.listsError || t('newsletter.settings.listHint')}
          </p>
        </>
      )}
    </>
  );
}

export function SettingsSection() {
  const { t } = useTranslation();
  const { title, setTitle, delivery } = useContext(SettingsContext);
  const { appState, dispatch } = usePuck();
  const root = appState.data.root;
  const id = useId();

  return (
    <div className="settings-panel">
      <div className="report-heading">
        <h2>{t('newsletter.settings.heading')}</h2>
      </div>

      <label
        className="settings-label"
        htmlFor={id}
      >
        {t('newsletter.settings.title')}
      </label>
      <input
        id={id}
        className="settings-input"
        value={title}
        onChange={event => setTitle(event.target.value)}
      />
      <p className="settings-hint">{t('newsletter.settings.titleHint')}</p>

      <label
        className="settings-label"
        htmlFor={`${id}-preheader`}
      >
        {t('newsletter.blocks.preheader')}
      </label>
      <input
        id={`${id}-preheader`}
        className="settings-input"
        value={String(root.props?.preheader ?? '')}
        onChange={event => {
          // Puck types root props as its own default (`title`) only; ours are
          // `{ preheader }`, as `createConfig` declares them.
          const props: Record<string, unknown> = {
            ...root.props,
            preheader: event.target.value,
          };

          dispatch({ type: 'replaceRoot', root: { ...root, props } });
        }}
      />

      {delivery && <DeliverySettings delivery={delivery} />}
    </div>
  );
}
