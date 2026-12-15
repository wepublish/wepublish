import {
  Args,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import {
  CanCreateUser,
  CanDeleteUser,
  CanGetUser,
  CanGetUsers,
} from '@wepublish/permissions';
import {
  CreateUserInput,
  User,
  UserListArgs,
  PaginatedSensitiveDataUsers,
  UpdateUserInput,
  UpdateCurrentUserInput,
  SensitiveDataUser,
} from './user.model';
import { UserService } from './user.service';
import { MailEmailSegment } from './email-segment';
import { assertNotManagedByWepublishLogin } from './managed-by-wepublish-login';
import { Image, ImageDataloaderService } from '@wepublish/image/api';
import { UserDataloaderService } from './user-dataloader.service';
import {
  hasPermission,
  Permissions,
  permissionsOf,
} from '@wepublish/permissions/api';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  Authenticated,
  CurrentUser,
  AuthSession,
  requireSessionUser,
} from '@wepublish/authentication/api';
import { User as PUser } from '@prisma/client';
import { PermissionCeiling } from './permission-ceiling';

@Resolver(() => User)
export class UserResolver {
  constructor(
    private service: UserService,
    private dataloader: UserDataloaderService,

    private imageDataloader: ImageDataloaderService,
    private ceiling: PermissionCeiling
  ) {}

  @Permissions(CanGetUsers)
  @Query(() => PaginatedSensitiveDataUsers, {
    description: `Returns a paginated list of users based on the filters given.`,
  })
  public users(@Args() filter: UserListArgs) {
    return this.service.getUsers(filter);
  }

  @Permissions(CanGetUsers)
  @Query(() => [MailEmailSegment], {
    description: `The email segments the user list can be filtered by, best to worst; placeholder only when a placeholder pattern is configured.`,
  })
  public userEmailSegments() {
    return this.service.getEmailSegments();
  }

  @Permissions(CanGetUser)
  @Query(() => SensitiveDataUser, { description: `Returns a user by id.` })
  public async user(@Args('id') id: string) {
    const user = await this.dataloader.load(id);

    if (!user) {
      throw new NotFoundException(`User with id ${id} was not found.`);
    }

    return user;
  }

  @Permissions(CanCreateUser)
  @Mutation(() => SensitiveDataUser, {
    description: `Resets the password of a user.`,
  })
  public async resetPassword(
    @Args('id') id: string,
    @CurrentUser() session: AuthSession,
    @Args('password', { nullable: true }) password?: string
  ) {
    assertNotManagedByWepublishLogin(await this.dataloader.load(id));
    await this.ceiling.assertOutranksUser(session, id);

    return this.service.resetPassword(id, password);
  }

  @Permissions(CanCreateUser)
  @Mutation(() => SensitiveDataUser, { description: `Creates a new user.` })
  public async createUser(
    @Args() user: CreateUserInput,
    @CurrentUser() session: AuthSession
  ) {
    await this.ceiling.assertMayGrantRoles(session, user.roleIDs);

    return this.service.createUser(user);
  }

  @Permissions(CanCreateUser)
  @Mutation(() => SensitiveDataUser, {
    description: `Updates an existing user.`,
  })
  public async updateUser(
    @Args() input: UpdateUserInput,
    @CurrentUser() session: AuthSession
  ) {
    if (!input.id) {
      throw new BadRequestException('updateUser needs the id of a user');
    }

    assertNotManagedByWepublishLogin(await this.dataloader.load(input.id));
    await this.ceiling.assertOutranksUser(session, input.id);
    await this.ceiling.assertMayGrantRoles(session, input.roleIDs);

    return this.service.updateUser({
      ...input,
    });
  }

  @Authenticated()
  @Mutation(() => SensitiveDataUser, {
    description: `Updates the current logged in user.`,
  })
  public async updateCurrentUser(
    @Args() input: UpdateCurrentUserInput,
    @CurrentUser() session: AuthSession
  ) {
    const user = requireSessionUser(session);

    assertNotManagedByWepublishLogin(user);

    const { name, firstName, birthday, flair, address } = input;

    return this.service.updateUser({
      id: user.id,
      name,
      firstName,
      birthday,
      flair,
      address,
    });
  }

  @Permissions(CanDeleteUser)
  @Mutation(() => SensitiveDataUser, {
    description: `Deletes an existing user.`,
  })
  public async deleteUser(
    @Args('id') id: string,
    @CurrentUser() session: AuthSession
  ) {
    assertNotManagedByWepublishLogin(await this.dataloader.load(id));
    await this.ceiling.assertOutranksUser(session, id);

    return this.service.deleteUser(id);
  }

  @ResolveField(() => Image, { nullable: true })
  public image(@Parent() user: PUser) {
    const { userImageID } = user;

    if (!userImageID) {
      return null;
    }

    return this.imageDataloader.load(userImageID);
  }

  @ResolveField(() => String, { nullable: true })
  public note(
    @Parent() user: PUser,
    @CurrentUser() session: AuthSession | undefined
  ) {
    if (!hasPermission(CanGetUser, permissionsOf(session))) {
      return null;
    }

    return user.note;
  }
}
