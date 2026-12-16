import {
  bindComponent,
  formView,
  MultiSelectField,
} from '@wepublish/form/editor';

import { userCreateSchema, userSchema } from './user.schema';
import { UserAccessActions } from './userAccessActions';
import { UserInvoices } from './userInvoices';
import { UserMails } from './userMails';
import { UserPropertyRow } from './userPropertyRow';
import { UserSubscriptions } from './userSubscriptions';

const RoleSelect = bindComponent(MultiSelectField);

const paths = {
  list: '/users',
  edit: (id: string) => `/users/edit/${id}`,
};

const userData = {
  title: 'userCreateOrEditView.userDataTitle',
  fields: [
    'image',
    ['firstName', 'name'],
    ['email', 'birthday'],
    'flair',
    'note',
  ],
} as const;

const address = {
  title: 'userCreateOrEditView.addressTitle',
  fields: [
    'address.company',
    ['address.streetAddress', 'address.streetAddressNumber'],
    ['address.streetAddress2', 'address.streetAddress2Number'],
    ['address.zipCode', 'address.city'],
    'address.country',
  ],
} as const;

const properties = {
  title: 'userCreateOrEditView.properties',
  description: 'userCreateOrEditView.propertiesInfo',
  fields: ['properties'],
} as const;

const roles = {
  title: 'userCreateOrEditView.userRoles',
  description: 'userCreateOrEditView.userRolesInfo',
  placement: 'aside',
  fields: ['roleIds'],
} as const;

const fields = {
  image: { hideLabel: true },
  'address.country': { props: { searchable: true } },
  properties: { props: { addLabel: 'userCreateOrEditView.addProperty' } },
  'properties.*': { layout: UserPropertyRow },
  roleIds: { hideLabel: true, component: RoleSelect },
} as const;

export const createUserView = formView(userCreateSchema, {
  paths,
  sections: [
    userData,
    address,
    properties,
    {
      title: 'userCreateOrEditView.passwordHeader',
      placement: 'aside',
      fields: ['active', 'password'],
    },
    roles,
  ],
  fields: {
    ...fields,
    password: { props: { type: 'password', autoComplete: 'new-password' } },
  },
});

const editView = (mailTitle: string, managed: boolean) =>
  formView(userSchema, {
    paths,
    sections: [
      userData,
      address,
      properties,
      {
        title: 'userCreateOrEditView.subscriptionsHeader',
        placement: 'below',
        component: UserSubscriptions,
      },
      {
        title: 'invoice.panel.invoiceHistory',
        placement: 'below',
        component: UserInvoices,
      },
      { title: mailTitle, placement: 'below', component: UserMails },
      {
        title: 'userCreateOrEditView.passwordHeader',
        placement: 'aside',
        hidden: managed,
        fields: ['active'],
        component: UserAccessActions,
      },
      { ...roles, hidden: managed },
    ],
    fields,
  });

export const editUserViews = {
  standard: editView('userMail.title', false),
  managed: editView('userMail.title', true),
  standardWithLetters: editView('userMail.titleWithLetters', false),
  managedWithLetters: editView('userMail.titleWithLetters', true),
};
