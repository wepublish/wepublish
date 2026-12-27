import { BajourContainer as Container } from '@wepublish/tenant/bajour';
import { ComponentType } from 'react';

// Every Next page but the home page and search rendered inside bajour's <main> container.
export const withBajourContainer = (Component: ComponentType) =>
  function WithBajourContainer() {
    return (
      <Container>
        <Component />
      </Container>
    );
  };
