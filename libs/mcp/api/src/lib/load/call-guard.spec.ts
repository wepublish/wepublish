import { OperationRefused } from '../graphql/operation-guard';
import { CallGuard, MAX_ASKS_PER_CALL } from './call-guard';
import { LoadRefused } from './limits';

const refusalOf = (action: () => void) => {
  try {
    action();
  } catch (error) {
    return error as Error;
  }

  return undefined;
};

describe('CallGuard', () => {
  it('lets one call look up 100 things and stops the next, saying nothing was changed', () => {
    const guard = new CallGuard();

    expect(MAX_ASKS_PER_CALL).toBe(100);

    for (let i = 0; i < MAX_ASKS_PER_CALL; i++) {
      guard.before('query');
    }

    const refusal = refusalOf(() => guard.before('query'));
    expect(refusal).toBeInstanceOf(LoadRefused);
    expect(refusal?.message).toBe(
      'This needs more than 100 lookups, too many for one call; it was stopped and nothing was changed. Do it in smaller steps: fewer ids, names, images or results per call.'
    );
  });

  it('never counts a change, so no tool stops between two of its changes', () => {
    const guard = new CallGuard();

    for (let i = 0; i < MAX_ASKS_PER_CALL; i++) {
      guard.before('query');
    }

    for (let i = 0; i < 200; i++) {
      guard.before('mutation');
    }
  });

  it('says that something was saved when it stops after a change', () => {
    const guard = new CallGuard();
    guard.before('mutation');

    for (let i = 0; i < MAX_ASKS_PER_CALL; i++) {
      guard.before('query');
    }

    expect(refusalOf(() => guard.before('query'))?.message).toBe(
      'This needs more than 100 lookups, too many for one call; it was stopped after something was already saved. Check what is saved now, then do the rest in smaller steps.'
    );
  });

  it.each(['query', 'mutation'] as const)(
    'runs no %s once the request was cancelled',
    kind => {
      const abort = new AbortController();
      const guard = new CallGuard(abort.signal);
      guard.before(kind);
      abort.abort();

      const refusal = refusalOf(() => guard.before(kind));
      expect(refusal).toBeInstanceOf(OperationRefused);
      expect(refusal).not.toBeInstanceOf(LoadRefused);
    }
  );
});
