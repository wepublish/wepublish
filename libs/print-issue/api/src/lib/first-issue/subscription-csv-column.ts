import { Global, Module } from '@nestjs/common';
import { FeaturesService } from '@wepublish/features/api';
import {
  SUBSCRIPTION_CSV_COLUMNS,
  type SubscriptionCsvColumn,
} from '@wepublish/membership/api';
import { PrismaModule } from '@wepublish/nest-modules';
import { PrintIssueStartService } from '../print-issue-start.service';
import { firstPrintIssueOf } from './first-print-issue';

/**
 * «Abo-Start» in the subscription export, as the subscription list shows it:
 * the issue's label, or «after 6.26» while the issue it starts with does not
 * exist yet. Global, because SubscriptionService resolves
 * SUBSCRIPTION_CSV_COLUMNS from its own module's scope; the membership library
 * imports nothing from print-issue.
 */
@Global()
@Module({
  imports: [PrismaModule],
  providers: [
    PrintIssueStartService,
    {
      provide: SUBSCRIPTION_CSV_COLUMNS,
      inject: [PrintIssueStartService, FeaturesService],
      useFactory: (
        start: PrintIssueStartService,
        features: FeaturesService
      ): SubscriptionCsvColumn[] => [
        {
          header: 'firstPrintIssue',
          values: async subscriptions => {
            if (!(await features.isEnabled('print-export'))) {
              return null;
            }

            const issues = await start.issues();

            return subscriptions.map(
              ({ firstPrintIssueId, firstPrintIssueAfter }) => {
                const first = firstPrintIssueOf(
                  firstPrintIssueId ?
                    { id: firstPrintIssueId, after: firstPrintIssueAfter }
                  : null,
                  issues
                );

                return (
                  first?.issue?.label ??
                  (first?.after ? `after ${first.after.label}` : '')
                );
              }
            );
          },
        },
      ],
    },
  ],
  exports: [SUBSCRIPTION_CSV_COLUMNS],
})
export class PrintIssueSubscriptionCsvModule {}
