import { renderEditorForm } from '../../testing';
import { screen, waitFor, within } from '@testing-library/react';
import { bindComponent } from '@wepublish/form/core';
import { z } from 'zod/v4';

import { SuggestionField } from '../field-components';
import { editorForm } from '../editor-form';

const schema = z.object({
  model: z.string().min(1).meta({
    label: 'ai.model',
    helperText: 'ai.modelHelp',
  }),
});

type Values = z.output<typeof schema>;

const { Field } = editorForm.fieldsFor(schema);

function View({
  onSubmit = vi.fn(),
  model = '',
  suggestions = ['apertus', 'glm-5.3', 'glm-5.3-flash'],
  loading,
  readOnly,
}: {
  onSubmit?: (values: Values) => unknown;
  model?: string;
  suggestions?: string[];
  loading?: boolean;
  readOnly?: boolean;
}) {
  const handle = editorForm.useSchemaForm(schema, { defaultValues: { model } });

  return (
    <editorForm.Form
      form={handle}
      onSubmit={onSubmit}
    >
      <Field
        name="model"
        readOnly={readOnly}
        component={bindComponent(SuggestionField, { suggestions, loading })}
      />
      <button type="submit">save</button>
    </editorForm.Form>
  );
}

const model = () => screen.getByRole('combobox', { name: /^ai\.model\*?/ });
const options = () =>
  within(screen.getByRole('listbox'))
    .getAllByRole('option')
    .map(option => option.textContent);

describe('SuggestionField', () => {
  it('offers every suggestion on focus, whatever is entered already', async () => {
    const { user } = renderEditorForm(<View model="glm-5.3" />);

    await user.click(model());

    expect(options()).toEqual(['apertus', 'glm-5.3', 'glm-5.3-flash']);
    expect(screen.getByText('ai.modelHelp')).toBeInTheDocument();
  });

  it('takes a picked suggestion', async () => {
    const onSubmit = vi.fn();
    const { user } = renderEditorForm(<View onSubmit={onSubmit} />);

    await user.click(model());
    await user.click(screen.getByRole('option', { name: 'glm-5.3-flash' }));
    await user.click(screen.getByRole('button', { name: 'save' }));

    expect(model()).toHaveValue('glm-5.3-flash');
    await waitFor(() =>
      expect(onSubmit.mock.calls[0][0]).toEqual({ model: 'glm-5.3-flash' })
    );
  });

  it('narrows the suggestions while typing and keeps a text that is none of them', async () => {
    const onSubmit = vi.fn();
    const { user } = renderEditorForm(<View onSubmit={onSubmit} />);

    await user.type(model(), 'glm');
    expect(options()).toEqual(['glm-5.3', 'glm-5.3-flash']);

    await user.type(model(), '-next');
    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() =>
      expect(onSubmit.mock.calls[0][0]).toEqual({ model: 'glm-next' })
    );
  });

  it('is a plain text input without suggestions', async () => {
    const { user } = renderEditorForm(<View suggestions={[]} />);

    await user.type(model(), 'gpt');

    expect(model()).toHaveValue('gpt');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'form.autocomplete.open' })
    ).not.toBeInTheDocument();
  });

  it('shows the error of an empty required value', async () => {
    const { user } = renderEditorForm(<View />);

    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() => expect(model()).toBeInvalid());
  });

  it('does not open when it is read-only', async () => {
    const { user } = renderEditorForm(
      <View
        model="apertus"
        readOnly
      />
    );

    await user.click(model());

    expect(model()).toHaveAttribute('readonly');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
