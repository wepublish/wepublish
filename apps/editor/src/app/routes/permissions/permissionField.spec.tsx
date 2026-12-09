import { screen, within } from '@testing-library/react';
import { bindComponent, editorForm } from '@wepublish/form/editor';
import { renderEditorForm } from '@wepublish/form/editor/testing';
import { z } from 'zod/v4';

import {
  groupPermissions,
  OTHER_PERMISSION_GROUP,
  PermissionField,
} from './permissionField';

const ids = [
  'CAN_GET_ARTICLE',
  'CAN_GET_ARTICLES',
  'CAN_PUBLISH_ARTICLE',
  'CAN_GET_PAGE',
  'CAN_DELETE_PAGE',
  'CAN_PREVIEW',
] as const;

const options = ids.map(id => ({
  value: id,
  label: `Allows ${id.replace(/^CAN_/, '').replace(/_/g, ' ').toLowerCase()}`,
}));

const schema = z.object({
  scopes: z.array(z.enum(ids)).min(1).meta({ label: 'scopes' }),
});

type Values = z.output<typeof schema>;

const { Field } = editorForm.fieldsFor(schema);
const Permissions = bindComponent(PermissionField);

function View({
  scopes = [],
  onSubmit = vi.fn(),
  readOnly,
}: {
  scopes?: Values['scopes'];
  onSubmit?: (values: Values) => unknown;
  readOnly?: boolean;
}) {
  const handle = editorForm.useSchemaForm(schema, {
    defaultValues: { scopes },
  });

  return (
    <editorForm.Form
      form={handle}
      onSubmit={onSubmit}
    >
      <Field
        name="scopes"
        component={Permissions}
        options={options}
        readOnly={readOnly}
      />
      <button
        type="submit"
        aria-label="save"
      />
    </editorForm.Form>
  );
}

const scopesInput = () => screen.getByRole('combobox', { name: /^scopes/ });

const chipTexts = () =>
  [
    ...(scopesInput()
      .closest('.MuiAutocomplete-root')
      ?.querySelectorAll('.MuiChip-label') ?? []),
  ].map(chip => chip.textContent);

const submitted = async (
  user: ReturnType<typeof renderEditorForm>['user'],
  onSubmit: ReturnType<typeof vi.fn>
) => {
  await user.click(screen.getByRole('button', { name: 'save' }));

  return [...(onSubmit.mock.lastCall?.[0]?.scopes ?? [])].sort();
};

describe('groupPermissions', () => {
  it('groups by resource, merging singular, plural and qualified ids', () => {
    const groups = groupPermissions([
      'CAN_GET_ARTICLE',
      'CAN_GET_SHARED_ARTICLES',
      'CAN_CREATE_ARTICLE_TEMPLATE',
      'CAN_GET_API_TOKENS',
      'CAN_REVOKE_ALL_API_TOKENS',
    ]);

    expect(groups.get('CAN_GET_SHARED_ARTICLES')).toBe('ARTICLE');
    expect(groups.get('CAN_CREATE_ARTICLE_TEMPLATE')).toBe('ARTICLE');
    expect(groups.get('CAN_REVOKE_ALL_API_TOKENS')).toBe('API_TOKEN');
  });

  it('puts every provider setting into one group', () => {
    const groups = groupPermissions([
      'CAN_GET_AI_SETTINGS',
      'CAN_UPDATE_MAIL_PROVIDER_SETTINGS',
    ]);

    expect(groups.get('CAN_GET_AI_SETTINGS')).toBe('SETTINGS');
    expect(groups.get('CAN_UPDATE_MAIL_PROVIDER_SETTINGS')).toBe('SETTINGS');
  });

  it('sends groups with a single permission to OTHER', () => {
    const groups = groupPermissions(['CAN_PREVIEW', 'CAN_SEND_JWT_LOGIN']);

    expect(groups.get('CAN_PREVIEW')).toBe(OTHER_PERMISSION_GROUP);
    expect(groups.get('CAN_SEND_JWT_LOGIN')).toBe(OTHER_PERMISSION_GROUP);
  });
});

describe('PermissionField', () => {
  it('selects all permissions at once', async () => {
    const onSubmit = vi.fn();
    const { user } = renderEditorForm(<View onSubmit={onSubmit} />);

    await user.click(
      screen.getByRole('button', { name: 'permissionPicker.all' })
    );

    expect(await submitted(user, onSubmit)).toEqual([...ids].sort());
  });

  it('selects only the read permissions', async () => {
    const onSubmit = vi.fn();
    const { user } = renderEditorForm(<View onSubmit={onSubmit} />);

    await user.click(
      screen.getByRole('button', { name: 'permissionPicker.readOnly' })
    );

    expect(await submitted(user, onSubmit)).toEqual([
      'CAN_GET_ARTICLE',
      'CAN_GET_ARTICLES',
      'CAN_GET_PAGE',
    ]);
  });

  it('clears the selection', async () => {
    const { user } = renderEditorForm(<View scopes={['CAN_GET_PAGE']} />);

    await user.click(
      screen.getByRole('button', { name: 'permissionPicker.none' })
    );

    expect(chipTexts()).toEqual([]);
  });

  it('lists the groups with OTHER last', async () => {
    const { user } = renderEditorForm(<View />);

    await user.click(scopesInput());

    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('checkbox', { name: 'permissionPicker.toggleGroup' })
        .map(box => box.closest('.MuiListSubheader-root')?.textContent)
    ).toEqual(['Article (0/3)', 'Page (0/2)', 'permissionPicker.other (0/1)']);
  });

  it('selects a whole group, keeping what was selected elsewhere', async () => {
    const onSubmit = vi.fn();
    const { user } = renderEditorForm(
      <View
        scopes={['CAN_GET_PAGE']}
        onSubmit={onSubmit}
      />
    );

    await user.click(scopesInput());
    await user.click(
      screen.getAllByRole('checkbox', {
        name: 'permissionPicker.toggleGroup',
      })[0]
    );

    expect(await submitted(user, onSubmit)).toEqual([
      'CAN_GET_ARTICLE',
      'CAN_GET_ARTICLES',
      'CAN_GET_PAGE',
      'CAN_PUBLISH_ARTICLE',
    ]);
  });

  it('deselects a fully selected group', async () => {
    const onSubmit = vi.fn();
    const { user } = renderEditorForm(
      <View
        scopes={[
          'CAN_GET_ARTICLE',
          'CAN_GET_ARTICLES',
          'CAN_PUBLISH_ARTICLE',
          'CAN_GET_PAGE',
        ]}
        onSubmit={onSubmit}
      />
    );

    await user.click(scopesInput());
    await user.click(
      screen.getAllByRole('checkbox', {
        name: 'permissionPicker.toggleGroup',
      })[0]
    );

    expect(await submitted(user, onSubmit)).toEqual(['CAN_GET_PAGE']);
  });

  it('still picks single permissions', async () => {
    const onSubmit = vi.fn();
    const { user } = renderEditorForm(<View onSubmit={onSubmit} />);

    await user.click(scopesInput());
    await user.click(screen.getByRole('option', { name: /delete page/ }));

    expect(await submitted(user, onSubmit)).toEqual(['CAN_DELETE_PAGE']);
  });

  it('locks the bulk selection when read only and shows every permission', () => {
    renderEditorForm(
      <View
        readOnly
        scopes={[...ids]}
      />
    );

    for (const name of ['all', 'readOnly', 'none']) {
      expect(
        screen.getByRole('button', { name: `permissionPicker.${name}` })
      ).toBeDisabled();
    }
    expect(chipTexts()).toHaveLength(ids.length);
  });
});
