import { Args, Query, Resolver } from '@nestjs/graphql';
import { CanUpdateOrganization } from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';
import { GintoEntriesArgs, GintoEntry } from './ginto.model';
import { GintoService } from './ginto.service';

@Resolver(() => GintoEntry)
export class GintoResolver {
  constructor(private ginto: GintoService) {}

  @Permissions(CanUpdateOrganization)
  @Query(() => [GintoEntry], {
    description: `Searches the Ginto accessibility guide, to link a place to one of its entries. Answers are cached for an hour.`,
  })
  public gintoEntries(@Args() { search }: GintoEntriesArgs) {
    return this.ginto.search(search);
  }
}
