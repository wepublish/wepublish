import { permissionsNotHeld } from './permission-ceiling';
import { CanCreateUser, CanDeleteUser, CanGetUsers } from './permissions';

describe('permissionsNotHeld', () => {
  it('names the wanted permissions the holder lacks', () => {
    expect(
      permissionsNotHeld(
        [CanGetUsers.id, CanCreateUser.id, CanDeleteUser.id],
        [CanGetUsers.id]
      )
    ).toEqual([CanCreateUser.id, CanDeleteUser.id]);
  });

  it('is empty when everything wanted is held', () => {
    expect(
      permissionsNotHeld([CanGetUsers.id], [CanGetUsers.id, CanCreateUser.id])
    ).toEqual([]);
  });

  it('ignores permission ids that no longer exist', () => {
    expect(
      permissionsNotHeld(['CAN_DO_SOMETHING_REMOVED'], [CanGetUsers.id])
    ).toEqual([]);
  });

  it('names a permission once, however often it is wanted', () => {
    expect(
      permissionsNotHeld([CanCreateUser.id, CanCreateUser.id], [])
    ).toEqual([CanCreateUser.id]);
  });
});
