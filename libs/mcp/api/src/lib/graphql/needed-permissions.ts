import { TypeMetadataStorage } from '@nestjs/graphql';
import { ONE_OF_METADATA_KEY } from '@wepublish/nest-modules';
import { Permission } from '@wepublish/permissions';
import {
  PERMISSIONS_METADATA_KEY,
  PermissionsGuard,
} from '@wepublish/permissions/api';

type Root = ReturnType<typeof TypeMetadataStorage.getQueriesMetadata>[number];

const metadataOf = <Value>(key: string, { target, methodName }: Root) =>
  [target, target.prototype?.[methodName]].flatMap(
    place => (place && (Reflect.getMetadata(key, place) as Value[])) || []
  );

export const neededPermissions = () =>
  new Map<string, Permission[]>(
    [
      ['Query', TypeMetadataStorage.getQueriesMetadata()] as const,
      ['Mutation', TypeMetadataStorage.getMutationsMetadata()] as const,
    ].flatMap(([type, roots]) =>
      roots.flatMap(root => {
        const guards = metadataOf(ONE_OF_METADATA_KEY, root);

        return guards.length && guards.every(it => it === PermissionsGuard) ?
            [
              [
                `${type}.${root.schemaName}`,
                metadataOf<Permission>(PERMISSIONS_METADATA_KEY, root),
              ] as const,
            ]
          : [];
      })
    )
  );
