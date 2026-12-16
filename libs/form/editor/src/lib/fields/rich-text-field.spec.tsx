import { createCollabHub, renderEditorForm } from '../../testing';
import type { MockedResponse } from '@apollo/client/testing';
import { act, screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import {
  WebsiteSettingsDocument,
  type WebsiteSettingsQuery,
} from '@wepublish/editor/api';
import { resolveKind, type FormDefaultValues } from '@wepublish/form/core';
import type { RichtextJSONDocument } from '@wepublish/richtext';
import { useFormContext, useWatch } from 'react-hook-form';
import { z } from 'zod/v4';

import { editorForm } from '../editor-form';
import { formFields } from '../form-fields';
import { formView } from '../view/form-view';
import { FormPage } from '../view/form-page';
import { useEditForm } from '../view/use-form-controller';

const paragraph = (text: string): RichtextJSONDocument => ({
  type: 'doc',
  attrs: undefined,
  content: [
    {
      type: 'paragraph',
      attrs: { textAlign: null },
      content: [{ type: 'text', attrs: undefined, text }],
    },
  ],
});

const keyDisabled = {
  __typename: 'KeyEnabled',
  enabled: false,
  key: null,
} as const;

const websiteSettingsData: WebsiteSettingsQuery = {
  __typename: 'Query',
  websiteSettings: {
    __typename: 'WebsiteSettings',
    theme: {},
    analytics: {
      __typename: 'WebsiteAnalytics',
      googleAnalytics: keyDisabled,
      googleTagManager: keyDisabled,
      plausible: keyDisabled,
      piwik: keyDisabled,
      umami: {
        __typename: 'UmamiAnalytics',
        enabled: false,
        key: null,
        excludedSearchParams: [],
      },
    },
    ads: { __typename: 'WebsiteAds', sparkLoop: keyDisabled },
    fonts: [],
  },
};

const websiteSettings: MockedResponse = {
  request: { query: WebsiteSettingsDocument, variables: {} },
  result: { data: websiteSettingsData },
  maxUsageCount: Number.POSITIVE_INFINITY,
};

const schema = z.object({
  description: formFields.richText().nullish().meta({
    label: 'event.form.description',
    description: 'event.form.descriptionInfo',
  }),
  information: formFields.richText().meta({
    label: 'peer.information',
    helperText: 'peer.informationHelp',
  }),
});

type Values = z.output<typeof schema>;

const { Field } = editorForm.fieldsFor(schema);

function View({
  onSubmit = vi.fn(),
  defaultValues,
  disabled,
  readOnly,
}: {
  onSubmit?: (values: Values) => unknown;
  defaultValues?: FormDefaultValues<typeof schema>;
  disabled?: boolean;
  readOnly?: boolean;
}) {
  const handle = editorForm.useSchemaForm(schema, { defaultValues });

  return (
    <editorForm.Form
      form={handle}
      onSubmit={onSubmit}
    >
      <Field name="description" />
      <Field
        name="information"
        disabled={disabled}
        readOnly={readOnly}
      />
      <button
        type="button"
        onClick={() =>
          handle.form.reset({
            description: null,
            information: paragraph('Neu geladen'),
          })
        }
      >
        reset
      </button>
      <button type="submit">save</button>
    </editorForm.Form>
  );
}

const render = (ui: Parameters<typeof renderEditorForm>[0]) =>
  renderEditorForm(ui, { mocks: [websiteSettings] });

const submitted = (onSubmit: ReturnType<typeof vi.fn>): Values =>
  onSubmit.mock.calls[0][0];

const description = () =>
  screen.getByRole('group', { name: 'event.form.description' });

const information = () =>
  screen.getByRole('group', { name: 'peer.information*' });

const content = (group: HTMLElement) =>
  waitFor(() => {
    const editable = group.querySelector<HTMLElement>('.tiptap');

    if (!editable) {
      throw new Error('The editor has not mounted yet');
    }

    return editable;
  });

const typeInto = async (user: UserEvent, group: HTMLElement, text: string) => {
  const editable = await content(group);

  await user.click(editable.querySelector('p') ?? editable);
  await user.keyboard(text);
};

describe('formFields.richText', () => {
  it('marks a rich text document that is required until made nullish', () => {
    const required = formFields.richText();
    const optional = formFields.richText().nullish();

    expect(resolveKind(optional)?.kind).toBe('richText');
    expect(required.safeParse(paragraph('Hallo')).success).toBe(true);
    expect(required.safeParse(null).error?.issues[0].message).toBe(
      'form.errors.required'
    );
    expect(optional.safeParse(null).success).toBe(true);
  });
});

describe('RichTextField', () => {
  it('names the editable text box after the field', async () => {
    render(<View />);

    expect(await content(description())).toHaveAccessibleName(
      'event.form.description'
    );
    expect(await content(information())).toHaveAccessibleName(
      'peer.information*'
    );
  });

  it('labels each editor as a group, marks a required one and keeps it out of a card', async () => {
    render(<View />);

    expect(
      screen.getByRole('button', { name: 'event.form.descriptionInfo' })
    ).toBeInTheDocument();
    expect(information()).toHaveAccessibleDescription('peer.informationHelp');
    expect(await content(information())).toHaveAttribute(
      'contenteditable',
      'true'
    );
    expect(information().closest('.MuiCard-root')).toBeNull();
  });

  it('shows a loaded document and submits it unchanged when untouched', async () => {
    const onSubmit = vi.fn();
    const { user } = render(
      <View
        onSubmit={onSubmit}
        defaultValues={{ information: paragraph('Hallo Welt') }}
      />
    );

    await waitFor(async () =>
      expect(await content(information())).toHaveTextContent('Hallo Welt')
    );

    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());

    expect(submitted(onSubmit)).toEqual({
      description: null,
      information: paragraph('Hallo Welt'),
    });
  });

  it('submits typed text as the editor document', async () => {
    const onSubmit = vi.fn();
    const { user } = render(<View onSubmit={onSubmit} />);

    await typeInto(user, information(), 'Neu');
    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());

    expect(submitted(onSubmit)).toEqual({
      description: null,
      information: paragraph('Neu'),
    });
  });

  it('clears an emptied editor: a required one reports required, an optional one submits null', async () => {
    const onSubmit = vi.fn();
    const { user } = render(
      <View
        onSubmit={onSubmit}
        defaultValues={{
          description: paragraph('Alt'),
          information: paragraph('Info'),
        }}
      />
    );

    await waitFor(async () =>
      expect(await content(description())).toHaveTextContent('Alt')
    );
    await waitFor(async () =>
      expect(await content(information())).toHaveTextContent('Info')
    );

    for (const group of [description(), information()]) {
      await user.click(await content(group));
      await user.keyboard('{Control>}a{/Control}{Backspace}');
    }

    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() =>
      expect(information()).toHaveAccessibleDescription('form.errors.required')
    );
    expect(screen.getAllByText('form.errors.required')).toHaveLength(1);
    expect(onSubmit).not.toHaveBeenCalled();

    await typeInto(user, information(), 'Wieder');
    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());

    expect(submitted(onSubmit)).toEqual({
      description: null,
      information: paragraph('Wieder'),
    });
  });

  it('shows a document set from outside after the user typed', async () => {
    const onSubmit = vi.fn();
    const { user } = render(<View onSubmit={onSubmit} />);

    await typeInto(user, information(), 'Entwurf');
    await user.click(screen.getByRole('button', { name: 'reset' }));

    await waitFor(async () =>
      expect(await content(information())).toHaveTextContent('Neu geladen')
    );

    await typeInto(user, information(), '!');
    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());

    expect(await content(information())).not.toHaveTextContent('Entwurf');
    expect(submitted(onSubmit).information).toEqual(paragraph('Neu geladen!'));
  });

  it('cannot be edited while disabled or read only', async () => {
    const { unmount } = render(<View disabled />);

    expect(await content(information())).toHaveAttribute(
      'contenteditable',
      'false'
    );

    unmount();
    render(<View readOnly />);

    expect(await content(information())).toHaveAttribute(
      'contenteditable',
      'false'
    );
    expect(await content(description())).toHaveAttribute(
      'contenteditable',
      'true'
    );
  });

  it('shows the required error once an empty required editor is left', async () => {
    const { user } = render(<View />);
    const editable = await content(information());

    await user.click(editable.querySelector('p') ?? editable);
    await user.click(document.body);

    await waitFor(() =>
      expect(information()).toHaveAccessibleDescription('form.errors.required')
    );
  });
});

const collabSchema = z.object({
  body: formFields.richText().nullish().meta({ label: 'demo.body' }),
});

const collabView = formView(collabSchema, {
  paths: { list: '/demo', edit: id => `/demo/edit/${id}` },
  sections: [{ title: 'demo.details', fields: ['body'] }],
});

function BodyProbe() {
  const body = useWatch({ control: useFormContext().control, name: 'body' });

  return <output data-testid="body">{JSON.stringify(body)}</output>;
}

function CollabEditView() {
  const demo = useEditForm(collabView, {
    title: 'demo.title',
    collab: { resource: 'tag', id: 'rich' },
    headerActions: <BodyProbe />,
    load: async () => ({ body: paragraph('Hallo') }),
    save: async () => undefined,
  });

  return <FormPage controller={demo} />;
}

describe('RichTextField collaboration', () => {
  const ada = { id: 'u1', name: 'Ada Lovelace' };
  const grace = { id: 'u2', name: 'Grace Hopper' };

  function renderPair() {
    const hub = createCollabHub();
    const A = hub.as(ada);
    const B = hub.as(grace);
    const result = render(
      <>
        <section data-testid="a">
          <A>
            <CollabEditView />
          </A>
        </section>
        <section data-testid="b">
          <B>
            <CollabEditView />
          </B>
        </section>
      </>
    );
    const a = within(screen.getByTestId('a'));
    const b = within(screen.getByTestId('b'));
    const body = (scope: typeof a) =>
      content(scope.getByRole('group', { name: /^demo\.body/ }));

    return { ...result, hub, a, b, body };
  }

  const shared = async (
    scope: ReturnType<typeof within>,
    hub: ReturnType<typeof createCollabHub>,
    body: (scope: ReturnType<typeof within>) => Promise<HTMLElement>
  ) => {
    await waitFor(() => expect(hub.sharedKeys('tag:rich')).toEqual(['body']));
    await waitFor(async () =>
      expect(await body(scope)).toHaveTextContent('Hallo')
    );
  };

  it('shows what a peer types in the editor and in the form value', async () => {
    const { a, b, hub, body, user } = renderPair();

    await shared(a, hub, body);
    await shared(b, hub, body);

    const editable = await body(a);
    const line = editable.querySelector('p') ?? editable;

    await user.click(line);
    await act(() => new Promise(resolve => setTimeout(resolve, 250)));
    await user.click(line);
    await user.keyboard('!');

    await waitFor(async () =>
      expect(await body(b)).toHaveTextContent('Hallo!')
    );
    await waitFor(() =>
      expect(b.getByTestId('body')).toHaveTextContent('"text":"Hallo!"')
    );
  });

  it('shows a peer caret labelled with their name, next to the presence avatars', async () => {
    const { a, b, hub, body, user } = renderPair();

    await shared(a, hub, body);
    await shared(b, hub, body);

    const editable = await body(a);

    await user.click(editable.querySelector('p') ?? editable);
    await user.keyboard('!');

    const peerEditor = await body(b);

    await waitFor(() =>
      expect(
        peerEditor.querySelector('.collaboration-carets__label')
      ).toHaveTextContent('Ada Lovelace')
    );
    await waitFor(() =>
      expect(
        within(b.getByRole('group', { name: 'form.collab.present' })).getByText(
          'AL'
        )
      ).toBeInTheDocument()
    );
  });
});
