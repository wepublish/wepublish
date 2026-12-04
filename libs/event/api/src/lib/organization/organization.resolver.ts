import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
  AuthSession,
  CurrentUser,
  Public,
} from '@wepublish/authentication/api';
import {
  CanCreateOrganization,
  CanDeleteOrganization,
  CanUpdateOrganization,
  CanUpdateOtherOrganizations,
} from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';
import {
  AddOrganizationMemberArgs,
  BaseOrganization,
  CreateOrganizationInput,
  OrganizationArgs,
  OrganizationListArgs,
  OrganizationMember,
  OrganizationMemberArgs,
  PaginatedOrganizations,
  SensitiveDataOrganization,
  UpdateOrganizationInput,
} from './organization.model';
import { OrganizationService } from './organization.service';

@Resolver(() => BaseOrganization)
export class OrganizationResolver {
  constructor(private organizationService: OrganizationService) {}

  @Public()
  @Query(() => BaseOrganization, {
    nullable: true,
    description: `Returns an organization by id or slug. Members and whoever may read any organization get a SensitiveDataOrganization.`,
  })
  public organization(
    @Args() args: OrganizationArgs,
    @CurrentUser() session: AuthSession | undefined
  ) {
    return this.organizationService.getOrganization(args, session);
  }

  @Public()
  @Query(() => PaginatedOrganizations, {
    description: `Returns a paginated list of organizations based on the filters given.`,
  })
  public organizations(
    @Args() args: OrganizationListArgs,
    @CurrentUser() session: AuthSession | undefined
  ) {
    return this.organizationService.getOrganizations(args, session);
  }

  @Permissions(CanCreateOrganization)
  @Mutation(() => SensitiveDataOrganization, {
    description: `Creates an organization. A creator without CAN_UPDATE_OTHER_ORGANIZATIONS becomes its owner.`,
  })
  public createOrganization(
    @Args() input: CreateOrganizationInput,
    @CurrentUser() session: AuthSession | undefined
  ) {
    return this.organizationService.createOrganization(input, session);
  }

  @Permissions(CanUpdateOrganization)
  @Mutation(() => SensitiveDataOrganization, {
    description: `Updates an organization you are an admin or owner of, or any with CAN_UPDATE_OTHER_ORGANIZATIONS.`,
  })
  public updateOrganization(
    @Args() input: UpdateOrganizationInput,
    @CurrentUser() session: AuthSession | undefined
  ) {
    return this.organizationService.updateOrganization(input, session);
  }

  @Permissions(CanDeleteOrganization)
  @Mutation(() => SensitiveDataOrganization, {
    description: `Deletes an organization you are the owner of, or any with CAN_UPDATE_OTHER_ORGANIZATIONS.`,
  })
  public deleteOrganization(
    @Args('id') id: string,
    @CurrentUser() session: AuthSession | undefined
  ) {
    return this.organizationService.deleteOrganization(id, session);
  }

  @Permissions(CanUpdateOrganization, CanUpdateOtherOrganizations)
  @Mutation(() => OrganizationMember, {
    description: `Makes a user a member of an organization with a role, or changes the role of a member. For the organization's owners and whoever holds CAN_UPDATE_OTHER_ORGANIZATIONS.`,
  })
  public addOrganizationMember(
    @Args() args: AddOrganizationMemberArgs,
    @CurrentUser() session: AuthSession | undefined
  ) {
    return this.organizationService.addOrganizationMember(args, session);
  }

  @Permissions(CanUpdateOrganization, CanUpdateOtherOrganizations)
  @Mutation(() => OrganizationMember, {
    description: `Removes a user from an organization. For the organization's owners and whoever holds CAN_UPDATE_OTHER_ORGANIZATIONS.`,
  })
  public removeOrganizationMember(
    @Args() args: OrganizationMemberArgs,
    @CurrentUser() session: AuthSession | undefined
  ) {
    return this.organizationService.removeOrganizationMember(args, session);
  }
}
