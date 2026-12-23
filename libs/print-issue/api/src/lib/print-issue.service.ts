import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { SessionActor } from '@wepublish/authentication/api';
import {
  Prisma,
  PrintIssueStatus,
  PrismaClient,
  type PrintIssue,
  type PrintIssueDelivery,
} from '@prisma/client';
import type { ExportRow } from './csv/row';
import { toCsv } from './csv/writer';
import type { ExportResult, RecipientDraft, Summary } from './export/run';
import {
  DEFAULT_OPTIONS,
  PRINT_EXPORT_DEFAULTS_SETTING,
  optionsFrom,
  sameOptions,
  type PrintExportOptions,
} from './options';
import { PrintIssueExportService } from './print-issue-export.service';
import { dbDateToYmd, isYmd, todayZurich, ymdToDbDate } from './rules/dates';
import type { IssueNumberingConfig } from '@wepublish/utils';
import { readIssueNumbering } from './numbering-setting';
import { issueFileLabel, issueLabel, issueNumbers } from './rules/issue';

export type PrintIssueInput = {
  number: number;
  /** the last number of a double issue («3/4.26»: 4); null for a single one; left out: a new issue is a single one, an edit keeps it */
  numberTo?: number | null;
  year: number;
  /** what it counts as against a reader's period; null: the numbers it covers; left out: the same for a new issue, an edit keeps it while the issue covers as many numbers */
  countsAs?: number | null;
  /** the issue's topic */
  title?: string | null;
  /** YYYY-MM-DD */
  issueDate: string;
  note?: string | null;
  /** what is left out keeps its value: the medium's defaults for a new issue, its own for an edited one */
  options?: Partial<{
    [K in keyof PrintExportOptions]: PrintExportOptions[K] | null;
  }> | null;
  /** shipped before the export tracked issues */
  historic: boolean;
  /** left out: an edit keeps the image; null removes it */
  imageId?: string | null;
};

export type PrintIssueUserRef = {
  id: string;
  name: string;
  firstName: string | null;
};

/** The API key that did something on behalf of the user named next to it. */
export type PrintIssueApiTokenRef = {
  id: string;
  name: string;
};

export type PrintIssueDeliveryWithUsers = PrintIssueDelivery & {
  createdBy: PrintIssueUserRef | null;
  createdByApiToken: PrintIssueApiTokenRef | null;
  deliveredBy: PrintIssueUserRef | null;
  deliveredByApiToken: PrintIssueApiTokenRef | null;
};

/** An issue as lists and pages read it: with its deliveries, without the stored run (up to ~0.5 MB). */
export type PrintIssueWithDeliveries = Omit<PrintIssue, 'pendingRun'> & {
  closedBy: PrintIssueUserRef | null;
  closedByApiToken: PrintIssueApiTokenRef | null;
  deliveries: PrintIssueDeliveryWithUsers[];
};

/**
 * What exporting the computed list does, decided by the issue's state when it
 * is computed: `export` creates the first delivery, `replace` writes a
 * delivery that was not handed over yet anew, `supplement` appends the next
 * Nachlieferung after every delivery was handed over.
 */
export type PrintIssueRunMode = 'export' | 'replace' | 'supplement';

/** The computed list waiting to be checked and exported (`PrintIssue.pendingRun`). */
export type StoredRun = {
  mode: PrintIssueRunMode;
  /** the delivery a `replace` run writes into */
  deliveryId: string | null;
  /** the batch it becomes: 0 = the export, n = the n-th Nachlieferung */
  batch: number;
  options: PrintExportOptions;
  recipients: RecipientDraft[];
  summary: Summary;
  filename: string;
};

export type PrintIssueRunView = {
  mode: PrintIssueRunMode;
  deliveryId: string | null;
  batch: number;
  computedAt: Date;
  computedBy: PrintIssueUserRef | null;
  computedByApiToken: PrintIssueApiTokenRef | null;
  rows: ExportRow[];
  summary: Summary;
  filename: string;
};

export { DEFAULT_OPTIONS, optionsFrom, type PrintExportOptions };

/** A run older than this must be computed again before it is exported. */
export const RUN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type PrintIssueFile = { filename: string; csv: string };

const USER_SELECT = {
  select: { id: true, name: true, firstName: true },
} as const;

const API_TOKEN_SELECT = { select: { id: true, name: true } } as const;

const INCLUDE = {
  closedBy: USER_SELECT,
  closedByApiToken: API_TOKEN_SELECT,
  deliveries: {
    orderBy: { batch: 'asc' },
    include: {
      createdBy: USER_SELECT,
      createdByApiToken: API_TOKEN_SELECT,
      deliveredBy: USER_SELECT,
      deliveredByApiToken: API_TOKEN_SELECT,
    },
  },
} as const;

/** The stored run is up to ~0.5 MB per issue: only the run operations read it. */
const OMIT_RUN = { pendingRun: true } as const;

const CLEAR_RUN = {
  pendingRun: Prisma.DbNull,
  pendingRunAt: null,
  pendingRunByUserId: null,
  pendingRunByApiTokenId: null,
};

const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

const fileBase = (
  issue: Pick<PrintIssue, 'number' | 'numberTo' | 'year' | 'issueDate'>,
  numbering: IssueNumberingConfig
) =>
  `druckliste-${issueFileLabel(issue, numbering)}-${dbDateToYmd(issue.issueDate)}`;

/** «2027-01-15» → 2027 */
const yearOf = (ymd: string) => Number(ymd.slice(0, 4));

const kept = <T>(value: T | undefined, stored: T) =>
  value === undefined ? stored : value;

const newestDelivery = <T extends { batch: number }>(
  deliveries: T[]
): T | null =>
  deliveries.reduce<T | null>(
    (latest, delivery) =>
      !latest || delivery.batch > latest.batch ? delivery : latest,
    null
  );

@Injectable()
export class PrintIssueService {
  constructor(
    private prisma: PrismaClient,
    private exporter: PrintIssueExportService
  ) {}

  list(): Promise<PrintIssueWithDeliveries[]> {
    return this.prisma.printIssue.findMany({
      orderBy: [{ issueDate: 'desc' }, { number: 'desc' }],
      include: INCLUDE,
      omit: OMIT_RUN,
    });
  }

  async findById(id: string): Promise<PrintIssueWithDeliveries> {
    const issue = await this.prisma.printIssue.findUnique({
      where: { id },
      include: INCLUDE,
      omit: OMIT_RUN,
    });

    if (!issue) {
      throw new NotFoundException(`Print issue <${id}> not found.`);
    }

    return issue;
  }

  /** The medium's bexio kinds (setting printBexioKinds). */
  bexioKinds() {
    return this.exporter.bexioKinds();
  }

  async defaults(): Promise<PrintExportOptions> {
    const setting = await this.prisma.setting.findUnique({
      where: { name: PRINT_EXPORT_DEFAULTS_SETTING },
    });

    try {
      return optionsFrom(setting?.value);
    } catch (error) {
      throw new BadRequestException(
        `The setting ${PRINT_EXPORT_DEFAULTS_SETTING} is invalid: ${(error as Error).message}`
      );
    }
  }

  /** How the medium numbers and writes its issues. */
  numbering(): Promise<IssueNumberingConfig> {
    return readIssueNumbering(this.prisma);
  }

  async create(input: PrintIssueInput): Promise<PrintIssueWithDeliveries> {
    const numbering = await this.numbering();
    const data = this.data(input, numbering);
    const options = optionsFrom(input.options, await this.defaults());

    await this.refuseOverlap(data, numbering);

    try {
      return await this.prisma.$transaction(async tx => {
        const created = await tx.printIssue.create({
          data: { ...data, options },
          include: INCLUDE,
        });

        await this.startWaitingSubscriptions(tx, created);
        await this.startSubscriptionsStoredByDay(tx, created);

        return created;
      });
    } catch (error) {
      throw this.conflictOf(error, data, numbering);
    }
  }

  async update(
    id: string,
    input: PrintIssueInput
  ): Promise<PrintIssueWithDeliveries> {
    const existing = await this.findById(id);
    const numbering = await this.numbering();
    const numberTo = kept(input.numberTo, existing.numberTo);
    const sameNumbers =
      issueNumbers({ number: input.number, numberTo }) ===
      issueNumbers(existing);
    const data = this.data(
      {
        ...input,
        numberTo,
        countsAs: kept(input.countsAs, sameNumbers ? existing.countsAs : null),
        title: kept(input.title, existing.title),
        note: kept(input.note, existing.note),
      },
      numbering
    );
    const current = optionsFrom(existing.options);
    const options = optionsFrom(input.options, current);
    // the label and what the issue counts as go into the list as well
    const changed =
      data.issueDate.getTime() !== existing.issueDate.getTime() ||
      data.number !== existing.number ||
      data.numberTo !== existing.numberTo ||
      data.year !== existing.year ||
      data.countsAs !== existing.countsAs ||
      !sameOptions(options, current);

    const moved =
      data.issueDate.getTime() !== existing.issueDate.getTime() ||
      data.number !== existing.number;

    await this.refuseOverlap(data, numbering, id);

    try {
      return await this.prisma.$transaction(async tx => {
        const updated = await tx.printIssue.update({
          where: { id },
          data: {
            ...data,
            options,
            // the status comes from creating (historic: by the importer),
            // closing and reopening, never from an edit
            status: existing.status,
            // a list computed for another ship day or other options must not be exported
            ...(changed ? CLEAR_RUN : {}),
          },
          include: INCLUDE,
        });

        if (moved) {
          await this.startWaitingSubscriptions(tx, updated);
          await this.startSubscriptionsStoredByDay(tx, updated);
        }

        return updated;
      });
    } catch (error) {
      throw this.conflictOf(error, data, numbering);
    }
  }

  async delete(id: string): Promise<PrintIssueWithDeliveries> {
    const issue = await this.findById(id);

    if (issue.deliveries.some(delivery => delivery.deliveredAt)) {
      throw new BadRequestException(
        'A list of this issue was handed to the printshop; the issue is the record of it and cannot be deleted.'
      );
    }

    // «Abo-Start»: the subscriptions name the issue they start with. Only
    // the running ones stand in the way: an ended one cannot be edited.
    const starting = await this.prisma.subscription.count({
      where: { firstPrintIssueId: id, deactivation: null },
    });

    if (starting > 0) {
      throw new BadRequestException(
        `${starting} subscriptions start with this issue («Abo-Start»); choose another first issue for them before deleting it.`
      );
    }

    await this.prisma.$transaction(async tx => {
      const previous = await this.issueBefore(tx, issue);

      // the ended ones start after the issue before it, which says the same
      await tx.subscription.updateMany({
        where: { firstPrintIssueId: id },
        data:
          previous ?
            { firstPrintIssueId: previous.id, firstPrintIssueAfter: true }
          : { firstPrintIssueId: null, firstPrintIssueAfter: false },
      });
      await tx.printIssue.delete({ where: { id } });
    });

    return issue;
  }

  /** The issue before another in ship order. */
  private issueBefore(
    tx: Prisma.TransactionClient,
    issue: { issueDate: Date; number: number }
  ) {
    return tx.printIssue.findFirst({
      where: {
        OR: [
          { issueDate: { lt: issue.issueDate } },
          { issueDate: issue.issueDate, number: { lt: issue.number } },
        ],
      },
      orderBy: [{ issueDate: 'desc' }, { number: 'desc' }],
      select: { id: true },
    });
  }

  /**
   * «Abo-Start»: a reader who chose the upcoming issue before staff created
   * it is stored as starting after the issue before it. Once that issue
   * exists the subscription names it, so a later issue or a corrected ship
   * day no longer moves where it starts.
   */
  private async startWaitingSubscriptions(
    tx: Prisma.TransactionClient,
    issue: { id: string; issueDate: Date; number: number }
  ) {
    const previous = await this.issueBefore(tx, issue);

    if (!previous) {
      return;
    }

    await tx.subscription.updateMany({
      where: { firstPrintIssueId: previous.id, firstPrintIssueAfter: true },
      data: { firstPrintIssueId: issue.id, firstPrintIssueAfter: false },
    });
  }

  /**
   * «Abo-Start» stored as a day: one later than every issue there was (staff
   * set it ahead), or written by an instance on the old code. Once an issue
   * ships on or after that day, the subscription names the first such issue.
   * Until then the day itself holds the reader back.
   */
  private async startSubscriptionsStoredByDay(
    tx: Prisma.TransactionClient,
    issue: { issueDate: Date }
  ) {
    const waiting = await tx.subscription.findMany({
      where: {
        firstPrintIssueId: null,
        firstPrintIssueFrom: { not: null, lte: issue.issueDate },
      },
      select: { id: true, firstPrintIssueFrom: true },
    });
    const byDay = new Map<number, { day: Date; ids: string[] }>();

    for (const { id, firstPrintIssueFrom: day } of waiting) {
      if (!day) {
        continue;
      }

      const group = byDay.get(day.getTime()) ?? { day, ids: [] };
      group.ids.push(id);
      byDay.set(day.getTime(), group);
    }

    for (const { day, ids } of byDay.values()) {
      const first = await tx.printIssue.findFirst({
        where: { issueDate: { gte: day } },
        orderBy: [{ issueDate: 'asc' }, { number: 'asc' }],
        select: { id: true },
      });

      if (first) {
        await tx.subscription.updateMany({
          where: { id: { in: ids } },
          data: { firstPrintIssueId: first.id, firstPrintIssueAfter: false },
        });
      }
    }
  }

  /**
   * The next issue with the same options: the next number of the same year,
   * or of all issues where numbers run on. It keeps the ship day of the
   * original until it is edited: a ship day is required.
   */
  async duplicate(id: string): Promise<PrintIssueWithDeliveries> {
    const source = await this.findById(id);
    const numbering = await this.numbering();
    const continuous = numbering.counting === 'continuous';
    // a double issue ends with its last number: after 3/4 comes 5
    const issues = await this.prisma.printIssue.findMany({
      where: continuous ? {} : { year: source.year },
      select: { number: true, numberTo: true },
    });
    const number =
      Math.max(0, ...issues.map(issue => issue.numberTo ?? issue.number)) + 1;
    const year =
      continuous ? yearOf(dbDateToYmd(source.issueDate)) : source.year;

    try {
      return await this.prisma.printIssue.create({
        data: {
          number,
          numberTo: null,
          year,
          countsAs: 1,
          issueDate: source.issueDate,
          status: PrintIssueStatus.open,
          note: null,
          options: optionsFrom(source.options),
        },
        include: INCLUDE,
      });
    } catch (error) {
      throw this.conflictOf(error, { number, year }, numbering);
    }
  }

  /**
   * Computes the list and stores it on the issue for checking. What
   * exporting it will do follows from the state: the first delivery, a
   * delivery not handed over yet written anew, or the next Nachlieferung.
   * A new computation replaces the stored one.
   */
  async computeRun(
    id: string,
    actor: SessionActor
  ): Promise<PrintIssueRunView> {
    const issue = await this.findById(id);
    const next = this.nextRun(issue);
    const options = optionsFrom(issue.options);
    const result =
      next.batch === 0 ?
        await this.exporter.compute(issue, { options })
      : await this.computeLater(issue, options, next);
    const run: StoredRun = {
      ...next,
      options,
      recipients: result.recipients,
      summary: result.summary,
      filename: result.filename,
    };
    const computedAt = new Date();

    const stored = await this.prisma.printIssue.update({
      where: { id },
      data: {
        pendingRun: run as unknown as Prisma.InputJsonValue,
        pendingRunAt: computedAt,
        pendingRunByUserId: actor.userId,
        pendingRunByApiTokenId: actor.apiTokenId,
      },
      select: {
        id: true,
        pendingRunBy: USER_SELECT,
        pendingRunByApiToken: API_TOKEN_SELECT,
      },
    });

    return this.view(
      run,
      computedAt,
      stored.pendingRunBy,
      stored.pendingRunByApiToken
    );
  }

  /** The stored run for the check step; null when none is waiting. */
  async storedRun(id: string): Promise<PrintIssueRunView | null> {
    const issue = await this.withRun(id);

    if (!issue.pendingRun || !issue.pendingRunAt) {
      return null;
    }

    return this.view(
      issue.pendingRun as unknown as StoredRun,
      issue.pendingRunAt,
      issue.pendingRunBy,
      issue.pendingRunByApiToken
    );
  }

  /**
   * Writes exactly the checked run as a delivery with its rows, in one
   * transaction, and drops the run. Refuses a run the editor did not show
   * (`computedAt`), a stale one, and one whose mode the state no longer
   * allows, e.g. a `replace` of a delivery handed over in the meantime.
   */
  async exportRun(
    id: string,
    actor: SessionActor,
    computedAt: Date
  ): Promise<PrintIssueWithDeliveries> {
    const issue = await this.withRun(id);

    if (issue.status !== PrintIssueStatus.open) {
      throw new BadRequestException(
        issue.status === PrintIssueStatus.closed ?
          'The issue is closed; reopen it to export a Nachlieferung.'
        : 'A historic issue has no export.'
      );
    }

    const run = this.checkedRun(issue, computedAt);

    this.checkMode(issue, run);

    if (run.mode === 'supplement' && run.recipients.length === 0) {
      // nobody new: nothing to hand over, the check is done
      await this.prisma.printIssue.updateMany({
        where: { id, pendingRunAt: computedAt },
        data: CLEAR_RUN,
      });

      return this.findById(id);
    }

    const now = new Date();

    await this.prisma.$transaction(async tx => {
      const deliveryId =
        run.mode === 'replace' ?
          await this.replaceDelivery(tx, run, actor, now)
        : await this.createDelivery(tx, issue, run, actor);

      const stored = await this.copyRecipients(
        tx,
        id,
        deliveryId,
        run.batch,
        computedAt
      );

      if (stored !== run.recipients.length) {
        throw new ConflictException(
          'The list was computed again in the meantime; check the new one.'
        );
      }

      const { count } = await tx.printIssue.updateMany({
        where: { id, pendingRunAt: computedAt },
        data: CLEAR_RUN,
      });

      if (count !== 1) {
        throw new ConflictException(
          'The list was computed again in the meantime; check the new one.'
        );
      }
    });

    return this.findById(id);
  }

  /** «übergeben»: the file went to the printshop. Reversible with `undeliver` while nothing was built on it. */
  async deliver(
    deliveryId: string,
    actor: SessionActor
  ): Promise<PrintIssueWithDeliveries> {
    const delivery = await this.delivery(deliveryId);
    const { count } = await this.prisma.printIssueDelivery.updateMany({
      where: { id: deliveryId, deliveredAt: null },
      data: {
        deliveredAt: new Date(),
        deliveredByUserId: actor.userId,
        deliveredByApiTokenId: actor.apiTokenId,
      },
    });

    if (count !== 1) {
      throw new ConflictException(
        'This delivery was handed to the printshop already.'
      );
    }

    // a list computed to replace this delivery is moot now
    await this.clearRun(delivery.issueId);

    return this.findById(delivery.issueId);
  }

  /**
   * «Lieferung zurücknehmen»: the delivery is a draft again and its copies
   * count for no quota until it is handed over anew. Only for the newest list
   * of the newest issue with lists: a later list was computed while this one
   * counted, so taking it back would change what those readers are owed.
   */
  async undeliver(deliveryId: string): Promise<PrintIssueWithDeliveries> {
    const delivery = await this.delivery(deliveryId);
    const issue = await this.findById(delivery.issueId);

    if (!delivery.deliveredAt) {
      throw new BadRequestException(
        'This delivery is a draft; there is nothing to take back.'
      );
    }

    if (issue.status !== PrintIssueStatus.open) {
      throw new BadRequestException(
        issue.status === PrintIssueStatus.closed ?
          'The issue is closed; unlock it first.'
        : 'A historic issue has no delivery to take back.'
      );
    }

    if (issue.deliveries.some(other => other.batch > delivery.batch)) {
      throw new BadRequestException(
        'A Nachlieferung follows this delivery; take back or delete that one first.'
      );
    }

    const later = await this.prisma.printIssue.findFirst({
      where: {
        OR: [
          { issueDate: { gt: issue.issueDate } },
          { issueDate: issue.issueDate, number: { gt: issue.number } },
        ],
        deliveries: { some: {} },
      },
      orderBy: [{ issueDate: 'asc' }, { number: 'asc' }],
      select: { number: true, numberTo: true, year: true },
    });

    if (later) {
      throw new BadRequestException(
        `Issue ${issueLabel(later, await this.numbering())} has a list computed while this delivery counted; take back or delete that list first.`
      );
    }

    const { count } = await this.prisma.printIssueDelivery.updateMany({
      where: { id: deliveryId, deliveredAt: { not: null } },
      data: {
        deliveredAt: null,
        deliveredByUserId: null,
        deliveredByApiTokenId: null,
      },
    });

    if (count !== 1) {
      throw new ConflictException(
        'This delivery was taken back in the meantime.'
      );
    }

    // a Nachlieferung computed on top of this delivery is moot now
    await this.clearRun(delivery.issueId);

    return this.findById(delivery.issueId);
  }

  async deleteDelivery(deliveryId: string): Promise<PrintIssueWithDeliveries> {
    const delivery = await this.delivery(deliveryId);

    if (delivery.deliveredAt) {
      throw new BadRequestException(
        'A delivery handed to the printshop is the record of what it received and cannot be deleted.'
      );
    }

    await this.prisma.$transaction(async tx => {
      await tx.printIssueDelivery.delete({ where: { id: deliveryId } });
      // a list computed to replace this delivery is moot now
      await this.clearRun(delivery.issueId, tx);
    });

    return this.findById(delivery.issueId);
  }

  /** No more Nachlieferungen expected. Reversible with `reopen`. */
  async close(
    id: string,
    actor: SessionActor
  ): Promise<PrintIssueWithDeliveries> {
    const issue = await this.findById(id);

    if (issue.status !== PrintIssueStatus.open) {
      throw new BadRequestException(
        issue.status === PrintIssueStatus.closed ?
          'The issue is closed already.'
        : 'A historic issue is neither open nor closed.'
      );
    }

    if (issue.deliveries.length === 0) {
      throw new BadRequestException(
        'Nothing was exported yet; an issue is closed once its lists went to the printshop.'
      );
    }

    if (issue.deliveries.some(delivery => !delivery.deliveredAt)) {
      throw new BadRequestException(
        'Every delivery must be handed to the printshop before the issue is closed.'
      );
    }

    return this.prisma.printIssue.update({
      where: { id },
      data: {
        status: PrintIssueStatus.closed,
        closedAt: new Date(),
        closedByUserId: actor.userId,
        closedByApiTokenId: actor.apiTokenId,
      },
      include: INCLUDE,
    });
  }

  async reopen(id: string): Promise<PrintIssueWithDeliveries> {
    const issue = await this.findById(id);

    if (issue.status !== PrintIssueStatus.closed) {
      throw new BadRequestException('Only a closed issue can be reopened.');
    }

    return this.prisma.printIssue.update({
      where: { id },
      data: {
        status: PrintIssueStatus.open,
        closedAt: null,
        closedByUserId: null,
        closedByApiTokenId: null,
      },
      include: INCLUDE,
    });
  }

  /** The CSV the printshop gets: one delivery, or every delivery merged in export order. */
  async csv(id: string, deliveryId?: string | null): Promise<PrintIssueFile> {
    const issue = await this.findById(id);

    if (issue.deliveries.length === 0) {
      throw new BadRequestException(
        'Nothing was exported yet; the CSV exists once a list is exported.'
      );
    }

    let filename = `${fileBase(issue, await this.numbering())}-gesamt.csv`;

    if (deliveryId) {
      const delivery = issue.deliveries.find(entry => entry.id === deliveryId);

      if (!delivery) {
        throw new NotFoundException(
          `Delivery <${deliveryId}> not found on issue <${id}>.`
        );
      }

      filename = delivery.filename;
    }

    const recipients = await this.prisma.printIssueRecipient.findMany({
      where: { issueId: id, ...(deliveryId ? { deliveryId } : {}) },
      orderBy: [{ batch: 'asc' }, { position: 'asc' }],
      select: { batch: true, position: true, snapshot: true },
    });

    return {
      filename,
      csv: toCsv(
        recipients.map(recipient => recipient.snapshot as unknown as ExportRow)
      ),
    };
  }

  /** What exporting the next computed list does, from the issue's state. */
  private nextRun(
    issue: PrintIssueWithDeliveries
  ): Pick<StoredRun, 'mode' | 'deliveryId' | 'batch'> {
    if (issue.status === PrintIssueStatus.historic) {
      throw new BadRequestException(
        'A historic issue was shipped before the export tracked issues; there is no list to compute.'
      );
    }

    if (issue.status === PrintIssueStatus.closed) {
      throw new BadRequestException(
        'The issue is closed; reopen it to compute a Nachlieferung.'
      );
    }

    const newest = newestDelivery(issue.deliveries);

    if (!newest) {
      return { mode: 'export', deliveryId: null, batch: 0 };
    }

    if (!newest.deliveredAt) {
      return { mode: 'replace', deliveryId: newest.id, batch: newest.batch };
    }

    return { mode: 'supplement', deliveryId: null, batch: newest.batch + 1 };
  }

  /**
   * A list after the first delivery: only addresses no other delivery of the
   * issue has, evaluated as of today once the ship day has passed, every row
   * marked «Nachlieferung n» already when computed — what is checked is what
   * is exported.
   */
  private async computeLater(
    issue: PrintIssueWithDeliveries,
    options: PrintExportOptions,
    { deliveryId, batch }: Pick<StoredRun, 'deliveryId' | 'batch'>
  ): Promise<ExportResult> {
    const recorded = await this.prisma.printIssueRecipient.findMany({
      // the rows of the delivery being replaced do not count as exported
      where:
        deliveryId ?
          { issueId: issue.id, deliveryId: { not: deliveryId } }
        : { issueId: issue.id },
      select: {
        subscriptionId: true,
        bexioInvoiceId: true,
        bexioContactId: true,
      },
    });
    const shipDay = dbDateToYmd(issue.issueDate);
    const today = todayZurich();
    const result = await this.exporter.compute(issue, {
      options,
      // a reader who joined after the export gets the current issue; before
      // the ship day it is still the ship day that decides
      evaluateAt: today > shipDay ? today : shipDay,
      excludeSubscriptionIds: recorded
        .map(row => row.subscriptionId)
        .filter((value): value is string => value !== null),
      // a contact linked to a payer of a contact group is listed without an invoice
      excludeBexioRecipients: recorded
        .filter(row => row.bexioContactId !== null)
        .map(row =>
          row.bexioInvoiceId !== null ?
            `${row.bexioInvoiceId}:${row.bexioContactId}`
          : `link:${row.bexioContactId}`
        ),
    });
    const marker = `Nachlieferung ${batch}`;

    return {
      ...result,
      recipients: result.recipients.map(recipient => ({
        ...recipient,
        snapshot: {
          ...recipient.snapshot,
          hinweis:
            recipient.snapshot.hinweis ?
              `${recipient.snapshot.hinweis}; ${marker}`
            : marker,
        },
      })),
      filename: `${fileBase(issue, await this.numbering())}-nachlieferung-${batch}.csv`,
    };
  }

  private async withRun(id: string) {
    const issue = await this.prisma.printIssue.findUnique({
      where: { id },
      include: {
        ...INCLUDE,
        pendingRunBy: USER_SELECT,
        pendingRunByApiToken: API_TOKEN_SELECT,
      },
    });

    if (!issue) {
      throw new NotFoundException(`Print issue <${id}> not found.`);
    }

    return issue;
  }

  private async delivery(id: string): Promise<PrintIssueDelivery> {
    const delivery = await this.prisma.printIssueDelivery.findUnique({
      where: { id },
    });

    if (!delivery) {
      throw new NotFoundException(`Delivery <${id}> not found.`);
    }

    return delivery;
  }

  /** The stored run, if it is the one the editor showed and still fresh. */
  private checkedRun(issue: PrintIssue, computedAt: Date): StoredRun {
    if (!issue.pendingRun || !issue.pendingRunAt) {
      throw new BadRequestException('Compute the list first, then check it.');
    }

    if (issue.pendingRunAt.getTime() !== computedAt.getTime()) {
      throw new ConflictException(
        'The list was computed again in the meantime; check the new one.'
      );
    }

    if (Date.now() - issue.pendingRunAt.getTime() > RUN_MAX_AGE_MS) {
      throw new ConflictException(
        'The list is older than 24 hours; compute it again before exporting it.'
      );
    }

    return issue.pendingRun as unknown as StoredRun;
  }

  /** The state may have moved on since the run was computed; its mode must still hold. */
  private checkMode(issue: PrintIssueWithDeliveries, run: StoredRun) {
    const newest = newestDelivery(issue.deliveries);

    switch (run.mode) {
      case 'export':
        if (newest) {
          throw new ConflictException(
            'The issue was exported in the meantime; compute the list again.'
          );
        }

        return;
      case 'replace': {
        const target = issue.deliveries.find(
          delivery => delivery.id === run.deliveryId
        );

        if (!target) {
          throw new ConflictException(
            'The delivery this list replaces was deleted in the meantime; compute the list again.'
          );
        }

        if (target.deliveredAt) {
          throw new ConflictException(
            'The delivery this list replaces was handed to the printshop in the meantime; compute the list again as a Nachlieferung.'
          );
        }

        return;
      }
      case 'supplement':
        if (
          !newest ||
          newest.batch + 1 !== run.batch ||
          issue.deliveries.some(delivery => !delivery.deliveredAt)
        ) {
          throw new ConflictException(
            'The deliveries changed since this list was computed; compute it again.'
          );
        }

        return;
    }
  }

  private async createDelivery(
    tx: Prisma.TransactionClient,
    issue: Pick<PrintIssue, 'id'>,
    run: StoredRun,
    actor: SessionActor
  ): Promise<string> {
    try {
      const delivery = await tx.printIssueDelivery.create({
        data: {
          issueId: issue.id,
          batch: run.batch,
          createdByUserId: actor.userId,
          createdByApiTokenId: actor.apiTokenId,
          options: run.options as unknown as Prisma.InputJsonValue,
          rowCount: run.recipients.length,
          copyCount: run.summary.copies,
          summary: run.summary as unknown as Prisma.InputJsonValue,
          filename: run.filename,
        },
      });

      return delivery.id;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Another delivery took this batch in the meantime; compute the list again.'
        );
      }

      throw error;
    }
  }

  /** Writes a delivery not handed over yet anew: its rows go, the row keeps its batch. */
  private async replaceDelivery(
    tx: Prisma.TransactionClient,
    run: StoredRun,
    actor: SessionActor,
    now: Date
  ): Promise<string> {
    const deliveryId = run.deliveryId;

    if (!deliveryId) {
      throw new BadRequestException(
        'The stored run names no delivery to replace.'
      );
    }

    const { count } = await tx.printIssueDelivery.updateMany({
      where: { id: deliveryId, deliveredAt: null },
      data: {
        createdAt: now,
        createdByUserId: actor.userId,
        createdByApiTokenId: actor.apiTokenId,
        options: run.options as unknown as Prisma.InputJsonValue,
        rowCount: run.recipients.length,
        copyCount: run.summary.copies,
        summary: run.summary as unknown as Prisma.InputJsonValue,
        filename: run.filename,
      },
    });

    if (count !== 1) {
      throw new ConflictException(
        'The delivery was handed to the printshop in the meantime; compute the list again as a Nachlieferung.'
      );
    }

    await tx.printIssueRecipient.deleteMany({ where: { deliveryId } });

    return deliveryId;
  }

  /**
   * Copies the rows of the stored run (`pendingRun.recipients`) into the
   * recipient table in one statement, inside the database: a list of thousands
   * of rows never travels to the API and back, and the export stays within
   * prisma's default transaction time. Copies only the run computed at
   * `computedAt`; returns how many rows it wrote.
   */
  private async copyRecipients(
    tx: Prisma.TransactionClient,
    issueId: string,
    deliveryId: string,
    batch: number,
    computedAt: Date
  ): Promise<number> {
    try {
      return await this.insertRecipients(
        tx,
        issueId,
        deliveryId,
        batch,
        computedAt
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2003' ||
          (error.code === 'P2010' && error.message.includes('23503')))
      ) {
        throw new ConflictException(
          'A person, subscription or period on the list was deleted in the meantime; compute the list again.'
        );
      }

      throw error;
    }
  }

  private insertRecipients(
    tx: Prisma.TransactionClient,
    issueId: string,
    deliveryId: string,
    batch: number,
    computedAt: Date
  ): Promise<number> {
    return tx.$executeRaw(Prisma.sql`
      INSERT INTO "print.issue_recipients" (
        "issueId", "deliveryId", "batch", "position",
        "source", "reason", "copies",
        "userId", "subscriptionId", "periodId",
        "bexioInvoiceId", "bexioContactId", "bexioPeriodFrom", "bexioPeriodTo",
        "snapshot"
      )
      SELECT
        issue."id", ${deliveryId}, ${batch}, (item.n - 1)::int,
        (item.r->>'source')::"PrintIssueRecipientSource",
        (item.r->>'reason')::"PrintIssueRecipientReason",
        (item.r->>'copies')::int,
        item.r->>'userId', item.r->>'subscriptionId', item.r->>'periodId',
        (item.r->>'bexioInvoiceId')::int,
        (item.r->>'bexioContactId')::int,
        (item.r->>'bexioPeriodFrom')::date,
        (item.r->>'bexioPeriodTo')::date,
        item.r->'snapshot'
      FROM "print.issues" issue
      CROSS JOIN LATERAL jsonb_array_elements(issue."pendingRun"->'recipients') WITH ORDINALITY AS item(r, n)
      WHERE issue."id" = ${issueId} AND issue."pendingRunAt" = ${computedAt}
    `);
  }

  private clearRun(
    issueId: string,
    tx: Prisma.TransactionClient = this.prisma
  ) {
    return tx.printIssue.update({
      where: { id: issueId },
      data: CLEAR_RUN,
      select: { id: true },
    });
  }

  private view(
    run: StoredRun,
    computedAt: Date,
    computedBy: PrintIssueUserRef | null,
    computedByApiToken: PrintIssueApiTokenRef | null
  ): PrintIssueRunView {
    return {
      mode: run.mode,
      deliveryId: run.deliveryId,
      batch: run.batch,
      computedAt,
      computedBy,
      computedByApiToken,
      rows: run.recipients.map(recipient => recipient.snapshot),
      summary: run.summary,
      filename: run.filename,
    };
  }

  private data(input: PrintIssueInput, numbering: IssueNumberingConfig) {
    if (!Number.isInteger(input.number) || input.number < 1) {
      throw new BadRequestException('The issue number must be 1 or more.');
    }

    if (!isYmd(input.issueDate)) {
      throw new BadRequestException(
        'The ship day must be a calendar day (YYYY-MM-DD).'
      );
    }

    // where numbers run on, the year is only the ship day's
    const year =
      numbering.counting === 'continuous' ?
        yearOf(input.issueDate)
      : input.year;

    if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) {
      throw new BadRequestException(
        `The year must lie between ${MIN_YEAR} and ${MAX_YEAR}.`
      );
    }

    const numberTo = input.numberTo ?? null;

    if (
      numberTo !== null &&
      (!Number.isInteger(numberTo) || numberTo <= input.number)
    ) {
      throw new BadRequestException(
        'The last number of a double issue must be greater than its first.'
      );
    }

    const numbers = issueNumbers({ number: input.number, numberTo });
    const countsAs = input.countsAs ?? numbers;

    if (!Number.isInteger(countsAs) || countsAs < 1 || countsAs > numbers) {
      throw new BadRequestException(
        `The issue counts as 1 to ${numbers} issues.`
      );
    }

    return {
      number: input.number,
      numberTo,
      year,
      countsAs,
      title: input.title?.trim() || null,
      issueDate: ymdToDbDate(input.issueDate),
      status:
        input.historic ? PrintIssueStatus.historic : PrintIssueStatus.open,
      note: input.note ?? null,
      // only what the input names: saving the options must not drop the image
      ...(input.imageId !== undefined ? { imageId: input.imageId } : {}),
    };
  }

  /**
   * No two issues share a number: «4.27» and «3/4.27» cannot both exist in a
   * year, and where numbers run on «#117» exists once over all years.
   */
  private async refuseOverlap(
    issue: { number: number; numberTo: number | null; year: number },
    numbering: IssueNumberingConfig,
    exceptId?: string
  ): Promise<void> {
    const from = issue.number;
    const to = issue.numberTo ?? issue.number;
    const other = await this.prisma.printIssue.findFirst({
      where: {
        ...(numbering.counting === 'continuous' ? {} : { year: issue.year }),
        ...(exceptId ? { id: { not: exceptId } } : {}),
        number: { lte: to },
        OR: [
          { numberTo: null, number: { gte: from } },
          { numberTo: { gte: from } },
        ],
      },
      select: { number: true, numberTo: true, year: true },
    });

    if (other) {
      throw new ConflictException(
        `${issueLabel(issue, numbering)} overlaps issue ${issueLabel(other, numbering)}.`
      );
    }
  }

  private conflictOf(
    error: unknown,
    issue: { number: number; numberTo?: number | null; year: number },
    numbering: IssueNumberingConfig
  ): unknown {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return new ConflictException(
        `Issue ${issueLabel(issue, numbering)} exists already.`
      );
    }

    return error;
  }
}
