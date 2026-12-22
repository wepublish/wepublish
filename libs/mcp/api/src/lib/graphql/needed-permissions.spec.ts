import {
  Args,
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
  Mutation,
  Query,
  Resolver,
} from '@nestjs/graphql';
import { Test } from '@nestjs/testing';
import { Authenticated, Public } from '@wepublish/authentication/api';
import { CanCreateNavigation, CanGetArticle } from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';
import { neededPermissions } from './needed-permissions';

@Resolver()
class Anything {
  @Permissions(CanGetArticle)
  @Query(() => String)
  secretThing() {
    return '';
  }

  @Permissions(CanCreateNavigation, CanGetArticle)
  @Mutation(() => String, { name: 'renamedThing' })
  changeThing(@Args('id') id: string) {
    return id;
  }

  @Public()
  @Permissions(CanGetArticle)
  @Query(() => String)
  openThing() {
    return '';
  }

  @Authenticated()
  @Query(() => String)
  ownThing() {
    return '';
  }
}

describe('neededPermissions', () => {
  it('knows what the guard of each query and mutation asks for', async () => {
    const module = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();
    await module.get(GraphQLSchemaFactory).create([Anything]);

    const needed = neededPermissions();
    const idsOf = (coordinate: string) =>
      needed.get(coordinate)?.map(({ id }) => id);

    expect(idsOf('Query.secretThing')).toEqual([CanGetArticle.id]);
    expect(idsOf('Mutation.renamedThing')?.sort()).toEqual(
      [CanCreateNavigation.id, CanGetArticle.id].sort()
    );
    expect(idsOf('Query.openThing')).toBeUndefined();
    expect(idsOf('Query.ownThing')).toBeUndefined();
  });
});
