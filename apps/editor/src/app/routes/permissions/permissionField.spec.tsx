import { screen, within } from '@testing-library/react';
import { bindComponent, editorForm } from '@wepublish/form/editor';
import { renderEditorForm } from '@wepublish/form/editor/testing';
import { CanSendNewsletterCampaign } from '@wepublish/permissions';
import { z } from 'zod/v4';

import { permissionOptions } from '../userRoles/userRole.schema';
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

const row = (group: string) =>
  screen
    .getByText(new RegExp(`^${group} \\(`))
    .closest('.MuiPaper-root') as HTMLElement;

const rowTitles = () =>
  [...document.querySelectorAll('.MuiPaper-root > .MuiStack-root > p')].map(
    title => title.textContent
  );

const chooseAccess = async (
  user: ReturnType<typeof renderEditorForm>['user'],
  group: string,
  access: 'read' | 'write' | 'custom'
) => {
  await user.click(
    within(row(group)).getByRole('combobox', {
      name: 'permissionPicker.access',
    })
  );
  await user.click(
    screen.getByRole('option', { name: `permissionPicker.${access}` })
  );
};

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

  it('offers sending a newsletter in the newsletter group, under its description', () => {
    const groups = groupPermissions(
      permissionOptions.map(({ value }) => value)
    );

    expect(groups.get(CanSendNewsletterCampaign.id)).toBe('NEWSLETTER');
    expect(groups.get('CAN_UPDATE_NEWSLETTER_CAMPAIGN')).toBe('NEWSLETTER');
    expect(
      permissionOptions.find(
        ({ value }) => value === CanSendNewsletterCampaign.id
      )?.label
    ).toBe(CanSendNewsletterCampaign.description);
  });

  it('sends groups with a single permission to OTHER', () => {
    const groups = groupPermissions(['CAN_PREVIEW', 'CAN_SEND_JWT_LOGIN']);

    expect(groups.get('CAN_PREVIEW')).toBe(OTHER_PERMISSION_GROUP);
    expect(groups.get('CAN_SEND_JWT_LOGIN')).toBe(OTHER_PERMISSION_GROUP);
  });
});

describe('PermissionField', () => {
  it('offers no way to select every permission at once', () => {
    renderEditorForm(<View />);

    expect(screen.queryByRole('button', { name: /all/i })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('adds a group through the search and lists the groups, OTHER last', async () => {
    const { user } = renderEditorForm(<View />);

    await user.click(scopesInput());
    await user.click(screen.getByRole('option', { name: /preview/ }));
    await user.click(scopesInput());
    await user.click(screen.getByRole('option', { name: /delete page/ }));
    await user.click(scopesInput());
    await user.click(screen.getByRole('option', { name: /publish article/ }));

    expect(rowTitles()).toEqual([
      'Article (1/3)',
      'Page (1/2)',
      'permissionPicker.other (1/1)',
    ]);
  });

  it('grants a group read only', async () => {
    const onSubmit = vi.fn();
    const { user } = renderEditorForm(
      <View
        scopes={['CAN_PUBLISH_ARTICLE', 'CAN_GET_PAGE']}
        onSubmit={onSubmit}
      />
    );

    await chooseAccess(user, 'Article', 'read');

    expect(await submitted(user, onSubmit)).toEqual([
      'CAN_GET_ARTICLE',
      'CAN_GET_ARTICLES',
      'CAN_GET_PAGE',
    ]);
  });

  it('grants a group read and write', async () => {
    const onSubmit = vi.fn();
    const { user } = renderEditorForm(
      <View
        scopes={['CAN_GET_PAGE']}
        onSubmit={onSubmit}
      />
    );

    await chooseAccess(user, 'Page', 'write');

    expect(await submitted(user, onSubmit)).toEqual([
      'CAN_DELETE_PAGE',
      'CAN_GET_PAGE',
    ]);
  });

  it('picks single permissions of a group when custom', async () => {
    const onSubmit = vi.fn();
    const { user } = renderEditorForm(
      <View
        scopes={['CAN_GET_ARTICLE', 'CAN_GET_ARTICLES']}
        onSubmit={onSubmit}
      />
    );

    expect(
      within(row('Article')).getByRole('combobox', {
        name: 'permissionPicker.access',
      })
    ).toHaveTextContent('permissionPicker.read');

    await chooseAccess(user, 'Article', 'custom');
    await user.click(screen.getByRole('checkbox', { name: /get articles/ }));
    await user.click(screen.getByRole('checkbox', { name: /publish article/ }));

    expect(await submitted(user, onSubmit)).toEqual([
      'CAN_GET_ARTICLE',
      'CAN_PUBLISH_ARTICLE',
    ]);
  });

  it('removes a whole group', async () => {
    const onSubmit = vi.fn();
    const { user } = renderEditorForm(
      <View
        scopes={['CAN_GET_ARTICLE', 'CAN_PUBLISH_ARTICLE', 'CAN_GET_PAGE']}
        onSubmit={onSubmit}
      />
    );

    await user.click(
      within(row('Article')).getByRole('button', {
        name: 'permissionPicker.remove',
      })
    );

    expect(await submitted(user, onSubmit)).toEqual(['CAN_GET_PAGE']);
  });

  it('locks every control when read only and shows the custom picks', () => {
    renderEditorForm(
      <View
        readOnly
        scopes={['CAN_GET_ARTICLE', 'CAN_GET_PAGE', 'CAN_DELETE_PAGE']}
      />
    );

    expect(
      screen.queryByRole('button', { name: 'permissionPicker.remove' })
    ).toBeNull();
    for (const select of screen.getAllByRole('combobox', {
      name: 'permissionPicker.access',
    })) {
      expect(select).toHaveAttribute('aria-disabled', 'true');
    }
    expect(
      screen.getByRole('checkbox', { name: /get article$/ })
    ).toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: /get article$/ })
    ).toBeDisabled();
  });
});
