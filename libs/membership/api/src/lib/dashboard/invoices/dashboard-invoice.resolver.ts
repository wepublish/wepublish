import { Args, Query, Resolver } from '@nestjs/graphql';
import { CanGetInvoices } from '@wepublish/permissions';
import { DashboardInvoice, RevenueSummary } from './dashboard-invoice.model';
import { DashboardInvoiceService } from './dashboard-invoice.service';
import { SettingName, Settings } from '@wepublish/settings/api';
import { Permissions } from '@wepublish/permissions/api';

@Resolver()
export class DashboardInvoiceResolver {
  constructor(private subscriptions: DashboardInvoiceService) {}

  @Permissions(CanGetInvoices)
  @Settings(SettingName.MAKE_EXPECTED_REVENUE_API_PUBLIC)
  @Query(returns => [DashboardInvoice], {
    name: 'expectedRevenue',
    description: `
      Returns the expected revenue for the time period given.
      Excludes cancelled or manually set as paid invoices.
    `,
  })
  expectedRevenue(
    @Args('start') start: Date,
    @Args('end', { nullable: true, type: () => Date }) end: Date | null
  ) {
    return this.subscriptions.expectedRevenue(start, end ?? new Date());
  }

  @Permissions(CanGetInvoices)
  @Settings(SettingName.MAKE_REVENUE_API_PUBLIC)
  @Query(returns => [DashboardInvoice], {
    name: 'revenue',
    description: `
      Returns the revenue generated for the time period given.
      Only includes paid invoices that have not been manually paid.
    `,
  })
  revenue(
    @Args('start') start: Date,
    @Args('end', { nullable: true, type: () => Date }) end: Date | null
  ) {
    return this.subscriptions.revenue(start, end ?? new Date());
  }

  @Permissions(CanGetInvoices)
  @Query(returns => [RevenueSummary], {
    name: 'revenueSummary',
    description:
      'Revenue figures from start to end in cents: totals, per member plan and per month, one entry for each currency with invoices in the range, highest amount first. Never add up entries: they are different currencies. The amounts are the sums over the invoices paid in the range, as the dashboard lists them, so prefer this for figures. Counts from start (included) to end (not included), not rounded to whole days: for November 2026 pass 2026-11-01T00:00:00Z and 2026-12-01T00:00:00Z. At most 36 months. No personal data.',
  })
  revenueSummary(
    @Args('start', { description: 'Start of the range, included.' })
    start: Date,
    @Args('end', {
      nullable: true,
      type: () => Date,
      description: 'End of the range, not included. Default: now.',
    })
    end: Date | null
  ) {
    return this.subscriptions.revenueSummary(start, end ?? new Date());
  }
}
