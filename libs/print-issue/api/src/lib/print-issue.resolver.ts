import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
  CurrentUser,
  actorOf,
  AuthSession,
} from '@wepublish/authentication/api';
import { Feature } from '@wepublish/features/api';
import {
  CanCreatePrintIssue,
  CanDeletePrintIssue,
  CanFinalizePrintIssue,
  CanGetPrintIssues,
  CanGetSubscriptions,
  CanGetUsers,
} from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';
import { BexioPrintSourceService } from './bexio/bexio-print-source.service';
import {
  PrintExportContext,
  PrintIssueFileModel,
  PrintIssueInputModel,
  PrintIssueModel,
  PrintIssueNumbering,
  PrintIssueRun,
  toFileModel,
  toPrintIssueModel,
  toRunModel,
} from './print-issue.model';
import {
  PrintIssueService,
  type PrintIssueWithDeliveries,
} from './print-issue.service';

/**
 * The print export is Neue Wege's for now: the whole resolver ships dark.
 * Everything that returns addresses needs what the subscription export needs.
 */
@Feature('print-export')
@Resolver(() => PrintIssueModel)
export class PrintIssueResolver {
  constructor(
    private issues: PrintIssueService,
    private bexioSource: BexioPrintSourceService
  ) {}

  /** One issue labelled the medium's way. */
  private async toModel(issue: PrintIssueWithDeliveries) {
    return toPrintIssueModel(issue, await this.issues.numbering());
  }

  @Permissions(CanGetPrintIssues)
  @Query(() => PrintIssueNumbering, {
    description:
      'How the medium numbers its print issues: restarting every year or running on, and the label template.',
  })
  printIssueNumbering() {
    return this.issues.numbering();
  }

  @Permissions(CanGetPrintIssues)
  @Query(() => [PrintIssueModel], {
    description:
      'All print issues, the newest first. An empty list means none has been created yet.',
  })
  async printIssues() {
    const [issues, numbering] = await Promise.all([
      this.issues.list(),
      this.issues.numbering(),
    ]);

    return issues.map(issue => toPrintIssueModel(issue, numbering));
  }

  @Permissions(CanGetPrintIssues)
  @Query(() => PrintIssueModel, {
    description: 'One print issue with its deliveries.',
  })
  async printIssue(@Args('id') id: string) {
    return this.toModel(await this.issues.findById(id));
  }

  @Permissions(CanGetPrintIssues, CanGetSubscriptions, CanGetUsers)
  @Query(() => PrintExportContext, {
    description:
      "What the options can do here, and the medium's defaults for a new issue.",
  })
  async printExportContext() {
    const [bexioConfigured, defaults, kinds] = await Promise.all([
      this.bexioSource.configured(),
      this.issues.defaults(),
      this.issues.bexioKinds(),
    ]);

    return {
      bexioConfigured,
      defaults,
      bexioKinds: kinds.map(({ id, label, refersTo }) => ({
        id,
        label,
        refersTo,
      })),
    };
  }

  @Permissions(CanGetPrintIssues, CanGetSubscriptions, CanGetUsers)
  @Mutation(() => PrintIssueRun, {
    description:
      'Compute the list and store it for checking. What exporting it does follows from the state: the first delivery, the delivery not handed over yet written anew, or the next Nachlieferung. Replaces a stored list.',
  })
  async computePrintIssueRun(
    @Args('id') id: string,
    @CurrentUser() session: AuthSession
  ) {
    return toRunModel(await this.issues.computeRun(id, actorOf(session)));
  }

  @Permissions(CanGetPrintIssues, CanGetSubscriptions, CanGetUsers)
  @Query(() => PrintIssueRun, {
    nullable: true,
    description: 'The computed list waiting to be checked, if any.',
  })
  async printIssueRun(@Args('id') id: string) {
    const run = await this.issues.storedRun(id);

    return run ? toRunModel(run) : null;
  }

  @Permissions(CanGetPrintIssues, CanGetSubscriptions, CanGetUsers)
  @Query(() => PrintIssueFileModel, {
    description:
      'The CSV for the printshop: one delivery, or every delivery of the issue merged in export order.',
  })
  async printIssueCsv(
    @Args('id') id: string,
    @Args('deliveryId', { type: () => String, nullable: true })
    deliveryId?: string | null
  ) {
    return toFileModel(await this.issues.csv(id, deliveryId));
  }

  @Permissions(CanCreatePrintIssue)
  @Mutation(() => PrintIssueModel, { description: 'Create a print issue.' })
  async createPrintIssue(@Args('input') input: PrintIssueInputModel) {
    return this.toModel(await this.issues.create(input));
  }

  @Permissions(CanCreatePrintIssue)
  @Mutation(() => PrintIssueModel, {
    description:
      'Update a print issue. number, year and issueDate are required: send the stored values to keep them. numberTo, countsAs, title, note, options and imageId left out keep their stored value. null makes it a single issue (numberTo), removes the title, note or image, and makes countsAs the numbers the issue covers. A left-out countsAs becomes the numbers it covers too when the update changes how many numbers that is. historic is ignored: the status never changes. A computed list waiting to be checked is dropped when number, numberTo, year, countsAs, issueDate or the options change.',
  })
  async updatePrintIssue(
    @Args('id') id: string,
    @Args('input') input: PrintIssueInputModel
  ) {
    return this.toModel(await this.issues.update(id, input));
  }

  @Permissions(CanCreatePrintIssue)
  @Mutation(() => PrintIssueModel, {
    description:
      'Create the next issue of the same year with the same options. It keeps the ship day of the original until it is edited.',
  })
  async duplicatePrintIssue(@Args('id') id: string) {
    return this.toModel(await this.issues.duplicate(id));
  }

  @Permissions(CanDeletePrintIssue)
  @Mutation(() => PrintIssueModel, {
    description:
      'Delete a print issue none of whose lists was handed to the printshop.',
  })
  async deletePrintIssue(@Args('id') id: string) {
    return this.toModel(await this.issues.delete(id));
  }

  @Permissions(CanCreatePrintIssue, CanGetSubscriptions, CanGetUsers)
  @Mutation(() => PrintIssueModel, {
    description:
      'Write exactly the checked list (computedAt) as a delivery. Refuses a list computed again in between, one older than 24 hours, and one whose mode the state no longer allows.',
  })
  async exportPrintIssueRun(
    @Args('id') id: string,
    @Args('computedAt') computedAt: Date,
    @CurrentUser() session: AuthSession
  ) {
    return this.toModel(
      await this.issues.exportRun(id, actorOf(session), computedAt)
    );
  }

  @Permissions(CanFinalizePrintIssue)
  @Mutation(() => PrintIssueModel, {
    description:
      "«Übergeben»: the file went to the printshop. The delivery is immutable from then on and its copies count for the readers' quota. Reversible with undeliverPrintIssueDelivery while no later list was built on it.",
  })
  async deliverPrintIssueDelivery(
    @Args('id') id: string,
    @CurrentUser() session: AuthSession
  ) {
    return this.toModel(await this.issues.deliver(id, actorOf(session)));
  }

  @Permissions(CanFinalizePrintIssue)
  @Mutation(() => PrintIssueModel, {
    description:
      '«Lieferung zurücknehmen»: the delivery is a draft again and its copies count for no quota until it is handed over anew. Only the newest list of the newest issue with lists, on an open issue.',
  })
  async undeliverPrintIssueDelivery(@Args('id') id: string) {
    return this.toModel(await this.issues.undeliver(id));
  }

  @Permissions(CanDeletePrintIssue)
  @Mutation(() => PrintIssueModel, {
    description: 'Delete a delivery that was not handed to the printshop yet.',
  })
  async deletePrintIssueDelivery(@Args('id') id: string) {
    return this.toModel(await this.issues.deleteDelivery(id));
  }

  @Permissions(CanFinalizePrintIssue)
  @Mutation(() => PrintIssueModel, {
    description:
      'Close the issue: no more Nachlieferungen expected. Every delivery must be handed over. Reversible.',
  })
  async closePrintIssue(
    @Args('id') id: string,
    @CurrentUser() session: AuthSession
  ) {
    return this.toModel(await this.issues.close(id, actorOf(session)));
  }

  @Permissions(CanFinalizePrintIssue)
  @Mutation(() => PrintIssueModel, {
    description:
      'Reopen a closed issue so that more Nachlieferungen can follow.',
  })
  async reopenPrintIssue(@Args('id') id: string) {
    return this.toModel(await this.issues.reopen(id));
  }
}
