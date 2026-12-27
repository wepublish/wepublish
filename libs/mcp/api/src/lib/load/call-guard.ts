import { OperationRefused } from '../graphql/operation-guard';
import { CANCELLED, LoadRefused } from './limits';

export const MAX_ASKS_PER_CALL = 100;

const TOO_MANY = `This needs more than ${MAX_ASKS_PER_CALL} lookups, too many for one call;`;

export class CallGuard {
  private asked = 0;
  private changed = false;

  constructor(private signal?: AbortSignal) {}

  before(kind: 'query' | 'mutation') {
    if (this.signal?.aborted) {
      throw new OperationRefused(CANCELLED);
    }

    if (kind === 'mutation') {
      this.changed = true;

      return;
    }

    if (++this.asked > MAX_ASKS_PER_CALL) {
      throw new LoadRefused(
        this.changed ?
          `${TOO_MANY} it was stopped after something was already saved. Check what is saved now, then do the rest in smaller steps.`
        : `${TOO_MANY} it was stopped and nothing was changed. Do it in smaller steps: fewer ids, names, images or results per call.`
      );
    }
  }
}
