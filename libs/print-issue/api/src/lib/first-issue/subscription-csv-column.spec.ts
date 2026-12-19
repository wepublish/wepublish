import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { FeaturesService } from '@wepublish/features/api';
import {
  SUBSCRIPTION_CSV_COLUMNS,
  type SubscriptionCsvColumn,
} from '@wepublish/membership/api';
import { PrintIssueStartService } from '../print-issue-start.service';
import { PrintIssueSubscriptionCsvModule } from './subscription-csv-column';

const issue = (id: string, label: string, issueDate: string) => ({
  id,
  label,
  title: null,
  issueDate,
});

const build = async (enabled: boolean) => {
  const issues = vi.fn(async () => [
    issue('i5', '5.26', '2026-09-01'),
    issue('i6', '6.26', '2026-11-01'),
  ]);

  // stands in for the app's global FeaturesModule
  @Global()
  @Module({
    providers: [
      {
        provide: FeaturesService,
        useValue: { isEnabled: vi.fn(async () => enabled) },
      },
    ],
    exports: [FeaturesService],
  })
  class FeaturesStubModule {}

  const module = await Test.createTestingModule({
    imports: [FeaturesStubModule, PrintIssueSubscriptionCsvModule],
  })
    .overrideProvider(PrismaClient)
    .useValue({})
    .overrideProvider(PrintIssueStartService)
    .useValue({ issues })
    .compile();

  const [column] = module.get<SubscriptionCsvColumn[]>(
    SUBSCRIPTION_CSV_COLUMNS
  );

  return { column, issues };
};

const subscription = (
  firstPrintIssueId: string | null,
  firstPrintIssueAfter = false
) => ({ firstPrintIssueId, firstPrintIssueAfter }) as never;

describe('PrintIssueSubscriptionCsvModule', () => {
  it('exports the issue each subscription starts with, as the list shows it', async () => {
    const { column, issues } = await build(true);

    expect(column.header).toBe('firstPrintIssue');
    expect(
      await column.values([
        subscription('i5'),
        // the upcoming issue, which staff created since
        subscription('i5', true),
        // the upcoming issue, which does not exist yet
        subscription('i6', true),
        subscription(null),
        subscription('gone'),
      ])
    ).toEqual(['5.26', '6.26', 'after 6.26', '', '']);
    expect(issues).toHaveBeenCalledTimes(1);
  });

  it('declines while print-export is off', async () => {
    const { column, issues } = await build(false);

    expect(await column.values([subscription('i5')])).toBeNull();
    expect(issues).not.toHaveBeenCalled();
  });
});
