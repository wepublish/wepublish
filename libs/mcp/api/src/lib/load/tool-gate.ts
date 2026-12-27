import { OperationRefused } from '../graphql/operation-guard';
import { Occupancy, OperationSlots } from '../graphql/operation-slots';
import { BUSY, CANCELLED, LoadRefused } from './limits';

export const GATE_WAIT_MS = 10_000;

type GateLimits = { total: number; perUser: number; holdMs: number };

export class ToolGate {
  private slots: OperationSlots;

  constructor(
    { total, perUser, holdMs }: GateLimits,
    logger: { warn: (message: string) => void }
  ) {
    this.slots = new OperationSlots({
      total,
      perUser,
      waitMs: GATE_WAIT_MS,
      holdMs,
      onReclaim: () =>
        logger.warn(
          `A tool call ran longer than ${holdMs} ms; its place in the gate was given back although it may still run.`
        ),
    });
  }

  get occupancy(): Occupancy {
    return this.slots.occupancy;
  }

  async enter(user: string, signal?: AbortSignal): Promise<() => void> {
    const leave = await this.slots.take(user, signal);

    if (leave) {
      return leave;
    }

    throw signal?.aborted ?
        new OperationRefused(CANCELLED)
      : new LoadRefused(BUSY);
  }
}
