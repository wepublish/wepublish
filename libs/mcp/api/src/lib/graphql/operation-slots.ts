type SlotLimits = {
  perUser: number;
  total: number;
  waitMs: number;
  holdMs: number;
};

export class OperationSlots {
  private running = new Map<string, number>();
  private total = 0;
  private waiting: { user: string; start: () => void }[] = [];

  constructor(private limits: SlotLimits) {}

  take(user: string): Promise<(() => void) | undefined> {
    return new Promise(resolve => {
      const turn = {
        user,
        start: () => {
          clearTimeout(giveUp);
          resolve(this.occupy(user));
        },
      };
      const giveUp = setTimeout(() => {
        this.waiting = this.waiting.filter(other => other !== turn);
        resolve(undefined);
      }, this.limits.waitMs);

      this.waiting.push(turn);
      this.startNext();
    });
  }

  private occupy(user: string) {
    let held = true;

    const release = () => {
      if (!held) {
        return;
      }

      held = false;
      clearTimeout(reclaim);
      this.count(user, -1);
      this.startNext();
    };
    const reclaim = setTimeout(release, this.limits.holdMs);
    reclaim.unref?.();

    return release;
  }

  private count(user: string, change: number) {
    const running = (this.running.get(user) ?? 0) + change;
    this.total += change;

    if (running) {
      this.running.set(user, running);
    } else {
      this.running.delete(user);
    }
  }

  private startNext() {
    for (const turn of [...this.waiting]) {
      if (this.total >= this.limits.total) {
        return;
      }

      if ((this.running.get(turn.user) ?? 0) < this.limits.perUser) {
        this.waiting = this.waiting.filter(other => other !== turn);
        this.count(turn.user, 1);
        turn.start();
      }
    }
  }
}
