import { Plugin } from '@puckeditor/core';

import { PeerOutlines, PuckCollaboration } from './collab.component';

export const collabPlugin: Plugin = {
  name: 'collab',
  overrides: {
    puck: PuckCollaboration,
    iframe: PeerOutlines,
  },
};
