import { bindComponent, formView, SelectField } from '@wepublish/form/editor';

import { ProInfirmisSection } from './venue-aside';
import { venueEditPath, VENUES_PATH } from './venue-paths';
import { venueSchema } from './venue.schema';

export const venueView = formView(venueSchema, {
  paths: { list: VENUES_PATH, edit: venueEditPath },
  sections: [
    {
      title: 'agenda.venues.form.sections.details',
      fields: ['name', 'about', 'capacity', 'website'],
    },
    {
      title: 'agenda.venues.form.sections.address',
      fields: ['address', ['zip', 'city'], 'regionId'],
    },
    {
      title: 'agenda.venues.form.sections.accessibility',
      description: 'agenda.venues.form.accessibilityHelp',
      fields: [
        {
          group: [
            'wheelchairAccessible',
            'wheelchairAccessibleToilets',
            'wheelchairAccessibleParking',
          ],
          title: 'agenda.venues.form.accessibility',
        },
        'gintoEntry',
      ],
    },
    {
      title: 'agenda.venues.form.sections.organization',
      placement: 'aside',
      fields: ['organization', 'enabled', 'private'],
    },
    {
      title: 'agenda.venues.proInfirmis.title',
      placement: 'aside',
      modes: ['edit'],
      component: ProInfirmisSection,
    },
  ],
  fields: {
    website: { props: { type: 'url' } },
    regionId: { component: bindComponent(SelectField) },
  },
});
