import { screen } from '@testing-library/react';
import { z } from 'zod/v4';

import { renderEditorForm } from '../../testing';
import { FormPage } from './form-page';
import { formView } from './form-view';
import { useCreateForm, useEditForm } from './use-form-controller';

const schema = z.object({
  name: z.string().min(1).meta({ label: 'demo.name' }),
  owner: z.string().meta({ label: 'demo.owner' }),
});

function History() {
  return <p>demo.history</p>;
}

const paths = { list: '/demo', edit: (id: string) => `/demo/edit/${id}` };

const view = formView(schema, {
  paths,
  sections: [
    {
      title: 'demo.history',
      placement: 'below',
      modes: ['edit'],
      component: History,
    },
    { title: 'demo.aside', placement: 'aside', fields: ['owner'] },
    { title: 'demo.details', fields: ['name'] },
  ],
});

const plainView = formView(schema, {
  paths,
  sections: [
    { title: 'demo.details', fields: ['name', 'owner'] },
    { title: 'demo.history', placement: 'below', component: History },
  ],
});

function CreatePage() {
  const demo = useCreateForm(view, {
    title: 'demo.titleCreate',
    save: async () => 'demo-1',
  });

  return <FormPage controller={demo} />;
}

function EditPage() {
  const demo = useEditForm(view, {
    title: 'demo.titleEdit',
    collab: false,
    load: async () => ({ name: 'Konzert', owner: 'Anna' }),
    save: async () => undefined,
  });

  return <FormPage controller={demo} />;
}

function PlainPage() {
  const demo = useCreateForm(plainView, {
    title: 'demo.titleCreate',
    save: async () => 'demo-1',
  });

  return <FormPage controller={demo} />;
}

const columnsOf = (region: HTMLElement) =>
  region.parentElement?.parentElement as HTMLElement;

const bodyOf = (region: HTMLElement) =>
  columnsOf(region).parentElement as HTMLElement;

const maxWidthOf = (element: HTMLElement) => getComputedStyle(element).maxWidth;

describe('a section placed below the columns', () => {
  it('follows the main column and the aside in reading order', async () => {
    renderEditorForm(<EditPage />);

    const history = await screen.findByRole('region', { name: 'demo.history' });
    const details = screen.getByRole('region', { name: 'demo.details' });
    const aside = screen.getByRole('region', { name: 'demo.aside' });

    expect(
      details.compareDocumentPosition(history) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      aside.compareDocumentPosition(history) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('sits outside the columns, directly in the body', async () => {
    renderEditorForm(<EditPage />);

    const history = await screen.findByRole('region', { name: 'demo.history' });
    const details = screen.getByRole('region', { name: 'demo.details' });
    const below = history.closest('[data-placement="below"]');

    expect(below).not.toBeNull();
    expect(columnsOf(details).contains(history)).toBe(false);
    expect(below?.parentElement).toBe(bodyOf(details));
  });

  it('takes the whole page while the columns keep their width', async () => {
    renderEditorForm(<EditPage />);

    const details = await screen.findByRole('region', { name: 'demo.details' });

    expect(maxWidthOf(bodyOf(details))).toBe('none');
    expect(maxWidthOf(columnsOf(details))).toBe('1200px');
  });

  it('keeps the columns narrow in a view without an aside', () => {
    renderEditorForm(<PlainPage />);

    const details = screen.getByRole('region', { name: 'demo.details' });

    expect(maxWidthOf(bodyOf(details))).toBe('none');
    expect(maxWidthOf(columnsOf(details))).toBe('760px');
  });

  it('leaves the body capped in a mode that does not render it', () => {
    renderEditorForm(<CreatePage />);

    const details = screen.getByRole('region', { name: 'demo.details' });

    expect(
      screen.queryByRole('region', { name: 'demo.history' })
    ).not.toBeInTheDocument();
    expect(maxWidthOf(bodyOf(details))).toBe('1200px');
    expect(maxWidthOf(columnsOf(details))).toBe('');
  });
});
