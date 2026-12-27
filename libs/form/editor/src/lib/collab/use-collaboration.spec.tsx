import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { useFormStatus } from '@wepublish/form/core';
import { useState } from 'react';
import { z } from 'zod/v4';

import { withCoEditors } from '@wepublish/editor/api';

import { createCollabHub, renderEditorForm } from '../../testing';
import { formFields } from '../form-fields';
import { formView } from '../view/form-view';
import { FormPage } from '../view/form-page';
import { useEditForm } from '../view/use-form-controller';

vi.mock('@wepublish/editor/api', async importActual => {
  const actual = await importActual<typeof import('@wepublish/editor/api')>();

  return { ...actual, withCoEditors: vi.fn(actual.withCoEditors) };
});

const schema = z.object({
  name: z.string().meta({ label: 'demo.name' }),
  slug: z.string().meta({ label: 'demo.slug' }),
  token: z.string().meta({ label: 'demo.token', secret: true }),
});

type Values = z.input<typeof schema>;

const demoView = formView(schema, {
  paths: { list: '/demo', edit: id => `/demo/edit/${id}` },
  sections: [{ title: 'demo.details', fields: ['name', 'slug', 'token'] }],
});

let stored: Values;

const listSchema = z.object({
  name: z.string().meta({ label: 'demo.name' }),
  actions: z
    .array(z.object({ label: z.string().meta({ label: 'demo.actionLabel' }) }))
    .meta({ label: 'demo.actions' }),
});

const listView = formView(listSchema, {
  paths: { list: '/demo', edit: id => `/demo/edit/${id}` },
  sections: [{ title: 'demo.details', fields: ['name', 'actions'] }],
});

function ListEditView() {
  const demo = useEditForm(listView, {
    title: 'demo.title',
    collab: { resource: 'tag', id: 'list' },
    load: async () => ({ name: 'Konzert', actions: [{ label: 'Mehr' }] }),
    save: async () => undefined,
  });

  return <FormPage controller={demo} />;
}

const selectSchema = z.object({
  name: z.string().meta({ label: 'demo.name' }),
  status: z.enum(['draft', 'live']).meta({ label: 'demo.status' }),
});

const selectView = formView(selectSchema, {
  paths: { list: '/demo', edit: id => `/demo/edit/${id}` },
  sections: [{ title: 'demo.details', fields: ['name', 'status'] }],
});

function SelectEditView() {
  const demo = useEditForm(selectView, {
    title: 'demo.title',
    collab: { resource: 'tag', id: 'select' },
    load: async () => ({ name: 'Konzert', status: 'draft' as const }),
    save: async () => undefined,
  });

  return <FormPage controller={demo} />;
}

const guardedView = formView(schema, {
  paths: { list: '/demo', edit: id => `/demo/edit/${id}` },
  sections: [{ title: 'demo.details', fields: ['name', 'slug', 'token'] }],
  fields: { name: { guard: (next: string) => !next.includes('X') } },
});

function GuardedEditView() {
  const demo = useEditForm(guardedView, {
    title: 'demo.title',
    collab: { resource: 'tag', id: 'g1' },
    load: async () => ({ ...stored }),
    save: async () => undefined,
  });

  return <FormPage controller={demo} />;
}

const noteSchema = z.object({
  note: formFields.textarea().meta({ label: 'demo.note' }),
});

const noteView = formView(noteSchema, {
  paths: { list: '/demo', edit: id => `/demo/edit/${id}` },
  sections: [{ title: 'demo.details', fields: ['note'] }],
});

function NoteEditView() {
  const demo = useEditForm(noteView, {
    title: 'demo.title',
    collab: { resource: 'tag', id: 'note' },
    load: async () => ({ note: 'Erste Zeile\nZweite Zeile' }),
    save: async () => undefined,
  });

  return <FormPage controller={demo} />;
}

const emailSchema = z.object({
  email: z.email().meta({ label: 'demo.email' }),
});

const emailView = formView(emailSchema, {
  paths: { list: '/demo', edit: id => `/demo/edit/${id}` },
  sections: [{ title: 'demo.details', fields: ['email'] }],
});

function EmailEditView() {
  const demo = useEditForm(emailView, {
    title: 'demo.title',
    collab: { resource: 'tag', id: 'email' },
    load: async () => ({ email: 'info@example.ch' }),
    save: async () => undefined,
  });

  return <FormPage controller={demo} />;
}

function DirtyProbe() {
  const { isDirty } = useFormStatus();

  return <output data-testid="dirty">{String(isDirty)}</output>;
}

function EditView({
  readOnly = false,
  load = async () => ({ ...stored }),
  save = async (values: Values) => {
    stored = values;
  },
}: {
  readOnly?: boolean;
  load?: () => Promise<Values>;
  save?: (values: Values) => Promise<void>;
}) {
  const demo = useEditForm(demoView, {
    title: 'demo.title',
    collab: { resource: 'tag', id: 't1' },
    readOnly,
    headerActions: <DirtyProbe />,
    load,
    save: async values => save(values as Values),
  });

  return <FormPage controller={demo} />;
}

function ReadOnlyOnceLoadedView() {
  const [readOnly, setReadOnly] = useState(false);
  const demo = useEditForm(demoView, {
    title: 'demo.title',
    collab: { resource: 'tag', id: 't1' },
    readOnly,
    load: async () => {
      setReadOnly(true);

      return { ...stored };
    },
    save: async () => undefined,
  });

  return <FormPage controller={demo} />;
}

const ada = { id: 'u1', name: 'Ada Lovelace' };
const grace = { id: 'u2', name: 'Grace Hopper' };

function renderPair(hub = createCollabHub(), readOnly = false) {
  const A = hub.as(ada);
  const B = hub.as(grace);
  const result = renderEditorForm(
    <>
      <section data-testid="a">
        <A>
          <EditView />
        </A>
      </section>
      <section data-testid="b">
        <B>
          <EditView readOnly={readOnly} />
        </B>
      </section>
    </>
  );
  const a = within(screen.getByTestId('a'));
  const b = within(screen.getByTestId('b'));

  return { ...result, hub, a, b };
}

const field = (scope: ReturnType<typeof within>, label: string) =>
  scope.getByLabelText(new RegExp(`^${label.replace(/[.*]/g, '\\$&')}`), {
    selector: 'input',
  }) as HTMLInputElement;

const loaded = async (scope: ReturnType<typeof within>) =>
  waitFor(() => expect(field(scope, 'demo.name')).toHaveValue('Konzert'));

describe('collaborative forms', () => {
  beforeEach(() => {
    stored = { name: 'Konzert', slug: 'konzert', token: 's3cret' };
  });

  it('propagates an edit and dirties the peer', async () => {
    const { a, b, user } = renderPair();

    await loaded(a);
    await loaded(b);
    await user.type(field(a, 'demo.name'), '!');

    await waitFor(() => expect(field(b, 'demo.name')).toHaveValue('Konzert!'));
    expect(b.getByTestId('dirty')).toHaveTextContent('true');
  });

  it('clears the peer dirty state when one of them saves', async () => {
    const { a, b, user } = renderPair();

    await loaded(a);
    await loaded(b);
    await user.type(field(a, 'demo.slug'), '-live');
    await waitFor(() =>
      expect(field(b, 'demo.slug')).toHaveValue('konzert-live')
    );

    expect(b.getByTestId('dirty')).toHaveTextContent('true');

    await user.click(a.getByTestId('saveButton'));

    await waitFor(() => expect(stored.slug).toBe('konzert-live'));
    await waitFor(() =>
      expect(b.getByTestId('dirty')).toHaveTextContent('false')
    );
    expect(a.getByTestId('dirty')).toHaveTextContent('false');
    expect(field(b, 'demo.slug')).toHaveValue('konzert-live');
  });

  it('keeps an edit made before the room synced', async () => {
    const hub = createCollabHub();

    hub.offline();

    const { a, b, user } = renderPair(hub);

    await loaded(a);
    await loaded(b);
    await user.type(field(a, 'demo.name'), '?');

    expect(field(b, 'demo.name')).toHaveValue('Konzert');

    act(() => hub.online());

    await waitFor(() => expect(field(b, 'demo.name')).toHaveValue('Konzert?'));
  });

  it('merges two peers typing at the start and at the end of a text field', async () => {
    const { a, b, hub, user } = renderPair();

    await loaded(a);
    await loaded(b);
    await waitFor(() => expect(hub.sharedKeys('tag:t1')).toContain('name'));

    hub.offline();
    await user.type(field(a, 'demo.name'), '?', {
      initialSelectionStart: 0,
      initialSelectionEnd: 0,
    });
    await user.type(field(b, 'demo.name'), '!');
    act(() => hub.online());

    await waitFor(() => expect(field(a, 'demo.name')).toHaveValue('?Konzert!'));
    expect(field(b, 'demo.name')).toHaveValue('?Konzert!');
    expect(hub.sharedText('tag:t1', 'name')).toBe('?Konzert!');
  });

  it('seeds a text field once when both peers join while offline', async () => {
    const hub = createCollabHub();

    hub.offline();

    const { a, b } = renderPair(hub);

    await loaded(a);
    await loaded(b);

    expect(hub.sharedKeys('tag:t1')).toEqual([]);

    act(() => hub.online());

    await waitFor(() =>
      expect(hub.sharedKeys('tag:t1')).toEqual(['name', 'slug'])
    );
    expect(hub.sharedText('tag:t1', 'name')).toBe('Konzert');
    expect(field(a, 'demo.name')).toHaveValue('Konzert');
    expect(field(b, 'demo.name')).toHaveValue('Konzert');
  });

  it('never shares a change the field guard rejected', async () => {
    const hub = createCollabHub();
    const A = hub.as(ada);
    const B = hub.as(grace);
    const { user } = renderEditorForm(
      <>
        <section data-testid="a">
          <A>
            <GuardedEditView />
          </A>
        </section>
        <section data-testid="b">
          <B>
            <GuardedEditView />
          </B>
        </section>
      </>
    );
    const a = within(screen.getByTestId('a'));
    const b = within(screen.getByTestId('b'));

    await loaded(a);
    await loaded(b);
    await user.type(field(a, 'demo.name'), 'X!');

    await waitFor(() => expect(field(b, 'demo.name')).toHaveValue('Konzert!'));
    expect(hub.sharedText('tag:g1', 'name')).toBe('Konzert!');
  });

  it('never syncs secret fields', async () => {
    const { a, b, hub, user } = renderPair();

    await loaded(a);
    await loaded(b);
    await user.type(field(a, 'demo.token'), 'x');
    await user.type(field(a, 'demo.slug'), 'x');

    await waitFor(() => expect(field(b, 'demo.slug')).toHaveValue('konzertx'));
    expect(field(b, 'demo.token')).toHaveValue('s3cret');
    expect(hub.draftKeys('tag:t1')).toEqual([]);
    expect(hub.sharedKeys('tag:t1')).toEqual(['name', 'slug']);
  });

  it('does not connect a read-only form', async () => {
    const { a, b, hub } = renderPair(undefined, true);

    await loaded(a);
    await loaded(b);

    expect(hub.members('tag:t1')).toEqual([ada.id]);
  });

  it('does not connect while loading a form that turns out read-only', async () => {
    const hub = createCollabHub();
    const A = hub.as(ada);

    renderEditorForm(
      <A>
        <ReadOnlyOnceLoadedView />
      </A>
    );

    await waitFor(() =>
      expect(field(within(document.body), 'demo.name')).toHaveValue('Konzert')
    );

    expect(hub.joined('tag:t1')).toEqual([]);
  });

  it('keeps the shared draft when a failed load is retried', async () => {
    const hub = createCollabHub();
    const A = hub.as(ada);
    const B = hub.as(grace);
    let attempts = 0;
    const flaky = async () => {
      attempts += 1;

      if (attempts === 1) {
        throw new Error('offline');
      }

      return { ...stored };
    };
    const { user } = renderEditorForm(
      <>
        <section data-testid="a">
          <A>
            <EditView />
          </A>
        </section>
        <section data-testid="b">
          <B>
            <EditView load={flaky} />
          </B>
        </section>
      </>
    );
    const a = within(screen.getByTestId('a'));
    const b = within(screen.getByTestId('b'));

    await loaded(a);
    await user.type(field(a, 'demo.name'), '!');
    await user.click(await b.findByText('form.loadError.retry'));

    await waitFor(() => expect(field(b, 'demo.name')).toHaveValue('Konzert!'));
    expect(hub.sharedText('tag:t1', 'name')).toBe('Konzert!');
  });

  it('keeps an array item mounted, and so focused, while a peer edits a sibling field', async () => {
    const hub = createCollabHub();
    const A = hub.as(ada);
    const B = hub.as(grace);
    const { user } = renderEditorForm(
      <>
        <section data-testid="a">
          <A>
            <ListEditView />
          </A>
        </section>
        <section data-testid="b">
          <B>
            <ListEditView />
          </B>
        </section>
      </>
    );
    const a = within(screen.getByTestId('a'));
    const b = within(screen.getByTestId('b'));

    await loaded(a);
    await loaded(b);

    const item = field(b, 'demo.actionLabel');

    await user.type(field(a, 'demo.name'), '!');

    await waitFor(() => expect(field(b, 'demo.name')).toHaveValue('Konzert!'));
    expect(field(b, 'demo.actionLabel')).toBe(item);
  });

  it('shows who is here and which field they are in', async () => {
    const { a, b, user } = renderPair();

    await loaded(a);
    await loaded(b);
    await user.click(field(a, 'demo.slug'));

    await waitFor(() =>
      expect(
        within(b.getByRole('group', { name: 'form.collab.present' })).getByText(
          'AL'
        )
      ).toBeInTheDocument()
    );
    expect(
      a.getByRole('group', { name: 'form.collab.present' })
    ).toHaveTextContent('GH');
    await waitFor(() =>
      expect(b.getAllByText('form.collab.editing')).not.toHaveLength(0)
    );
    expect(a.queryByText('form.collab.editing')).not.toBeInTheDocument();
  });

  it('shows the others who changed which field until someone saves', async () => {
    const { a, b, user } = renderPair();

    await loaded(a);
    await loaded(b);
    await user.type(field(a, 'demo.slug'), '-live');

    await waitFor(() =>
      expect(b.getAllByText('form.collab.changedBy')).not.toHaveLength(0)
    );
    expect(b.getByText('form.collab.unsaved')).toBeInTheDocument();
    expect(a.queryByText('form.collab.changedBy')).not.toBeInTheDocument();
    expect(a.queryByText('form.collab.unsaved')).not.toBeInTheDocument();

    await user.click(b.getByTestId('saveButton'));

    await waitFor(() =>
      expect(b.queryByText('form.collab.changedBy')).not.toBeInTheDocument()
    );
    expect(b.queryByText('form.collab.unsaved')).not.toBeInTheDocument();
  });

  it('names the others who changed something when saving', async () => {
    const { a, b, user } = renderPair();

    await loaded(a);
    await loaded(b);
    await user.type(field(b, 'demo.name'), '!');
    await waitFor(() => expect(field(a, 'demo.name')).toHaveValue('Konzert!'));
    vi.mocked(withCoEditors).mockClear();

    await user.click(a.getByTestId('saveButton'));

    await waitFor(() => expect(stored.name).toBe('Konzert!'));
    expect(withCoEditors).toHaveBeenCalledWith(
      [grace.id],
      expect.any(Function)
    );
  });

  it('keeps showing a field as active while its popup is open', async () => {
    const hub = createCollabHub();
    const A = hub.as(ada);
    const B = hub.as(grace);
    const { user } = renderEditorForm(
      <>
        <section data-testid="a">
          <A>
            <SelectEditView />
          </A>
        </section>
        <section data-testid="b">
          <B>
            <SelectEditView />
          </B>
        </section>
        <button type="button">outside</button>
      </>
    );
    const a = within(screen.getByTestId('a'));
    const b = within(screen.getByTestId('b'));

    await loaded(a);
    await loaded(b);
    await user.click(a.getByRole('combobox', { name: /demo\.status/ }));

    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    await act(() => new Promise(resolve => setTimeout(resolve, 10)));
    expect(b.getAllByText('form.collab.editing')).not.toHaveLength(0);

    await user.click(screen.getByRole('option', { name: /live/ }));
    await act(() => new Promise(resolve => setTimeout(resolve, 10)));
    expect(b.getAllByText('form.collab.editing')).not.toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'outside' }));
    await waitFor(() =>
      expect(b.queryByText('form.collab.editing')).not.toBeInTheDocument()
    );
  });

  it('keeps showing a field as active while the window has lost focus, like an open file browser', async () => {
    const { a, b, user } = renderPair();

    await loaded(a);
    await loaded(b);
    await user.click(field(a, 'demo.slug'));
    await waitFor(() =>
      expect(b.getAllByText('form.collab.editing')).not.toHaveLength(0)
    );

    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);

    fireEvent.blur(field(a, 'demo.slug'));
    await act(() => new Promise(resolve => setTimeout(resolve, 10)));
    expect(b.getAllByText('form.collab.editing')).not.toHaveLength(0);

    hasFocus.mockRestore();
  });

  it('keeps a peer caret in place while another peer types before it', async () => {
    const { a, b, hub } = renderPair();

    await loaded(a);
    await loaded(b);
    await waitFor(() => expect(hub.sharedKeys('tag:t1')).toContain('name'));

    const input = field(b, 'demo.name');

    act(() => {
      input.focus();
      input.setSelectionRange(3, 3);
    });
    fireEvent.change(field(a, 'demo.name'), { target: { value: '?Konzert' } });

    await waitFor(() => expect(input).toHaveValue('?Konzert'));
    expect(input.selectionStart).toBe(4);
    expect(input.selectionEnd).toBe(4);
  });

  it('merges two peers editing different lines of a textarea', async () => {
    const hub = createCollabHub();
    const A = hub.as(ada);
    const B = hub.as(grace);
    const { user } = renderEditorForm(
      <>
        <section data-testid="a">
          <A>
            <NoteEditView />
          </A>
        </section>
        <section data-testid="b">
          <B>
            <NoteEditView />
          </B>
        </section>
      </>
    );
    const a = within(screen.getByTestId('a'));
    const b = within(screen.getByTestId('b'));
    const note = (scope: ReturnType<typeof within>) =>
      scope.getByLabelText(/^demo\.note/, {
        selector: 'textarea',
      }) as HTMLTextAreaElement;

    await waitFor(() =>
      expect(note(b)).toHaveValue('Erste Zeile\nZweite Zeile')
    );
    await waitFor(() => expect(hub.sharedKeys('tag:note')).toEqual(['note']));

    hub.offline();
    await user.type(note(a), '1', {
      initialSelectionStart: 5,
      initialSelectionEnd: 5,
    });
    await user.type(note(b), '!');
    act(() => hub.online());

    await waitFor(() =>
      expect(note(a)).toHaveValue('Erste1 Zeile\nZweite Zeile!')
    );
    expect(note(b)).toHaveValue('Erste1 Zeile\nZweite Zeile!');
    expect(hub.sharedText('tag:note', 'note')).toBe(
      'Erste1 Zeile\nZweite Zeile!'
    );
  });

  it('shows a peer caret with their name inside the field', async () => {
    const { a, b, hub, user } = renderPair();

    await loaded(a);
    await loaded(b);
    await waitFor(() => expect(hub.sharedKeys('tag:t1')).toContain('name'));
    await user.click(field(a, 'demo.name'));

    const caret = await waitFor(() => b.getByText('Ada Lovelace'));

    expect(caret.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(field(b, 'demo.name').parentElement).toContainElement(caret);
    expect(a.queryByText('Ada Lovelace')).not.toBeInTheDocument();
  });

  it('shows that collaboration is unavailable once the server closes for good', async () => {
    const { a, hub } = renderPair();

    await loaded(a);
    await waitFor(() => expect(hub.members('tag:t1')).toHaveLength(2));
    act(() => hub.close());

    expect(await a.findByText('form.collab.unavailable')).toBeInTheDocument();
  });

  it('keeps the undo history of a text field when collaboration becomes unavailable', async () => {
    const { a, b, hub, user } = renderPair();

    await loaded(a);
    await loaded(b);
    await waitFor(() => expect(hub.sharedKeys('tag:t1')).toContain('name'));
    await user.type(field(a, 'demo.name'), '!');
    act(() => hub.close());
    await a.findByText('form.collab.unavailable');

    fireEvent.keyDown(field(a, 'demo.name'), { key: 'z', metaKey: true });

    await waitFor(() => expect(field(a, 'demo.name')).toHaveValue('Konzert'));
  });

  it('keeps the caret of an email field in place while a peer types before it', async () => {
    const hub = createCollabHub();
    const A = hub.as(ada);
    const B = hub.as(grace);

    renderEditorForm(
      <>
        <section data-testid="a">
          <A>
            <EmailEditView />
          </A>
        </section>
        <section data-testid="b">
          <B>
            <EmailEditView />
          </B>
        </section>
      </>
    );

    const a = within(screen.getByTestId('a'));
    const b = within(screen.getByTestId('b'));

    await waitFor(() =>
      expect(field(b, 'demo.email')).toHaveValue('info@example.ch')
    );
    await waitFor(() => expect(hub.sharedKeys('tag:email')).toEqual(['email']));
    await waitFor(() =>
      expect(field(b, 'demo.email')).toHaveAttribute('inputmode', 'email')
    );

    const input = field(b, 'demo.email');

    act(() => {
      input.focus();
      input.setSelectionRange(4, 4);
    });
    fireEvent.change(field(a, 'demo.email'), {
      target: { value: 'xinfo@example.ch' },
    });

    await waitFor(() => expect(input).toHaveValue('xinfo@example.ch'));
    expect(input.selectionStart).toBe(5);
  });
});
