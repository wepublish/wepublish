import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
  Authenticated,
  CurrentUser,
  requireSessionUser,
  AuthSession,
} from '@wepublish/authentication/api';
import { CanUpdateSettings } from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';
import {
  ChangelogEntry,
  ChangelogEntryListArgs,
  PaginatedChangelogEntries,
} from './changelog-entry.model';
import { ChangelogService } from './changelog.service';

@Resolver(() => ChangelogEntry)
export class ChangelogResolver {
  constructor(private changelogService: ChangelogService) {}

  @Authenticated()
  @Query(returns => PaginatedChangelogEntries, {
    name: 'changelogEntries',
    description:
      'What is new in We.Publish: the changelog of this instance, newest first. What the medium still has to do: filter: { actionRequired: true, confirmed: false }; these can be older than the newest entries. Requires authentication.',
  })
  changelogEntries(@Args() args: ChangelogEntryListArgs) {
    return this.changelogService.getChangelogEntries(args);
  }

  // Signing an entry off speaks for the whole instance — the notice then
  // disappears for everyone, including the people who would have had to act.
  // That is an administrator's call, not every editor's.
  @Permissions(CanUpdateSettings)
  @Mutation(returns => ChangelogEntry, {
    name: 'confirmChangelogEntry',
    description:
      'Confirms that the manual action required by a changelog entry has been completed. Requires the permission to update settings.',
  })
  confirmChangelogEntry(
    @Args('id') id: string,
    @CurrentUser() session: AuthSession,
    @Args('locale', { nullable: true }) locale?: string
  ) {
    return this.changelogService.confirmChangelogEntry(
      id,
      requireSessionUser(session).id,
      locale
    );
  }
}
