import { ConflictException, ForbiddenException } from '@nestjs/common';
import { UserProfileController } from './user-profile.controller';
import { IUserProfileRepository } from '../repositories/interfaces/user-profile.repository.interface';
import { IAvatarStorage } from '../storage/interfaces/avatar-storage.interface';
import { IGetUserRecentGameHistoryUseCase } from '../use-cases/interfaces/get-user-recent-game-history.use-case.interface';
import {
  AccountDeletionBlockedError,
  IDeleteAccountUseCase,
} from '../use-cases/interfaces/delete-account.use-case.interface';
import { RoomStatus } from '../types/room.types';

describe('UserProfileController', () => {
  const currentUser = {
    id: 'user-1',
    email: 'user@example.com',
    isAnonymous: false,
    profile: {
      id: 'user-1',
      username: 'user',
      displayName: 'User',
      createdAt: new Date('2026-04-01T00:00:00.000Z'),
      updatedAt: new Date('2026-04-01T00:00:00.000Z'),
      lastSeenAt: new Date('2026-04-01T00:00:00.000Z'),
      gamesPlayed: 1,
      gamesWon: 1,
      totalScore: 10,
      preferences: {
        notifications: true,
        sound: true,
        theme: 'dark' as const,
        fontSize: 'standard' as const,
      },
    },
  };

  const createController = (
    overrides: {
      deleteAccountUseCase?: IDeleteAccountUseCase;
      getUserRecentGameHistoryUseCase?: IGetUserRecentGameHistoryUseCase;
    } = {},
  ) =>
    new UserProfileController(
      {} as IUserProfileRepository,
      {} as IAvatarStorage,
      overrides.getUserRecentGameHistoryUseCase ?? { execute: jest.fn() },
      overrides.deleteAccountUseCase ?? { execute: jest.fn() },
    );

  it('登録済みアカウントの勝利点数を保存して返す', async () => {
    const update = jest.fn().mockResolvedValue({
      ...currentUser.profile,
      preferences: {
        ...currentUser.profile.preferences,
        defaultPointsToWin: 20,
      },
    });
    const controller = new UserProfileController(
      { update } as unknown as IUserProfileRepository,
      {} as IAvatarStorage,
      { execute: jest.fn() },
      { execute: jest.fn() },
    );
    await expect(
      controller.updateProfile('user-1', currentUser, {
        preferences: { defaultPointsToWin: 20 },
      }),
    ).resolves.toMatchObject({ preferences: { defaultPointsToWin: 20 } });
    expect(update).toHaveBeenCalledWith('user-1', {
      preferences: { defaultPointsToWin: 20 },
    });
  });
  it('ゲストのデフォルト点数は保存しない', async () => {
    const update = jest.fn();
    const controller = new UserProfileController(
      { update } as unknown as IUserProfileRepository,
      {} as IAvatarStorage,
      { execute: jest.fn() },
      { execute: jest.fn() },
    );
    await expect(
      controller.updateProfile(
        'user-1',
        { ...currentUser, isAnonymous: true },
        { preferences: { defaultPointsToWin: 20 } },
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(update).not.toHaveBeenCalled();
  });
  it.each([0, 1000, 1.5, null, '20'])(
    '不正なデフォルト点数 %s は保存しない',
    async (points) => {
      const update = jest.fn();
      const controller = new UserProfileController(
        { update } as unknown as IUserProfileRepository,
        {} as IAvatarStorage,
        { execute: jest.fn() },
        { execute: jest.fn() },
      );
      await expect(
        controller.updateProfile('user-1', currentUser, {
          preferences: { defaultPointsToWin: points as number },
        }),
      ).rejects.toMatchObject({ status: 400 });
      expect(update).not.toHaveBeenCalled();
    },
  );
  it('persists and returns the requested card design', async () => {
    const update = jest.fn().mockResolvedValue({
      ...currentUser.profile,
      preferences: { ...currentUser.profile.preferences, cardDesign: 'densho' },
    });
    const controller = new UserProfileController(
      { update } as unknown as IUserProfileRepository,
      {} as IAvatarStorage,
      { execute: jest.fn() },
      { execute: jest.fn() },
    );
    await expect(
      controller.updateProfile('user-1', currentUser, {
        preferences: { cardDesign: 'densho' },
      }),
    ).resolves.toMatchObject({ preferences: { cardDesign: 'densho' } });
    expect(update).toHaveBeenCalledWith('user-1', {
      preferences: { cardDesign: 'densho' },
    });
  });

  it.each(['strong-left', 'strong-right'] as const)(
    'persists and returns hand direction %s',
    async (handSortDirection) => {
      const update = jest.fn().mockResolvedValue({
        ...currentUser.profile,
        preferences: { ...currentUser.profile.preferences, handSortDirection },
      });
      const controller = new UserProfileController(
        { update } as unknown as IUserProfileRepository,
        {} as IAvatarStorage,
        { execute: jest.fn() },
        { execute: jest.fn() },
      );
      await expect(
        controller.updateProfile('user-1', currentUser, {
          preferences: { handSortDirection },
        }),
      ).resolves.toMatchObject({ preferences: { handSortDirection } });
      expect(update).toHaveBeenCalledWith('user-1', {
        preferences: { handSortDirection },
      });
    },
  );

  it.each(['unknown', null, 0])(
    'rejects invalid hand direction %s before writing',
    async (handSortDirection) => {
      await expect(
        createController().updateProfile('user-1', currentUser, {
          preferences: {
            handSortDirection: handSortDirection as 'strong-left',
          },
        }),
      ).rejects.toMatchObject({ status: 400 });
    },
  );

  it('rejects unknown card designs before writing', async () => {
    const controller = createController();
    await expect(
      controller.updateProfile('user-1', currentUser, {
        preferences: { cardDesign: 'unknown' as 'standard' },
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('returns the current user recent game history as DTOs', async () => {
    const getUserRecentGameHistoryUseCase: IGetUserRecentGameHistoryUseCase = {
      execute: jest.fn().mockResolvedValue([
        {
          roomId: 'room-1',
          roomName: 'Alpha room',
          completedAt: new Date('2026-04-16T01:00:00.000Z'),
          roundCount: 4,
          totalEntries: 18,
          teamNames: { 0: '111', 1: '222' },
          winningTeam: 1,
          lastActionType: 'game_over',
        },
      ]),
    };

    const controller = createController({ getUserRecentGameHistoryUseCase });

    await expect(
      controller.getRecentGameHistory('user-1', currentUser),
    ).resolves.toEqual([
      {
        roomId: 'room-1',
        roomName: 'Alpha room',
        completedAt: '2026-04-16T01:00:00.000Z',
        roundCount: 4,
        totalEntries: 18,
        teamNames: { 0: '111', 1: '222' },
        winningTeam: 1,
        lastActionType: 'game_over',
      },
    ]);

    expect(getUserRecentGameHistoryUseCase.execute).toHaveBeenCalledWith(
      'user-1',
      10,
    );
  });

  it('rejects requests for another user recent game history', async () => {
    const controller = createController();

    await expect(
      controller.getRecentGameHistory('user-1', {
        id: 'user-2',
        email: 'other@example.com',
        isAnonymous: false,
        profile: {
          id: 'user-2',
          username: 'other',
          displayName: 'Other',
          createdAt: new Date('2026-04-01T00:00:00.000Z'),
          updatedAt: new Date('2026-04-01T00:00:00.000Z'),
          lastSeenAt: new Date('2026-04-01T00:00:00.000Z'),
          gamesPlayed: 1,
          gamesWon: 0,
          totalScore: 0,
          preferences: {
            notifications: true,
            sound: true,
            theme: 'dark',
            fontSize: 'standard',
          },
        },
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('deletes only the authenticated user account', async () => {
    const deleteAccountUseCase: IDeleteAccountUseCase = {
      execute: jest.fn().mockResolvedValue({
        deleted: true,
        cleanup: {
          anonymizedRoomPlayerCount: 1,
          anonymizedRoomCount: 1,
          anonymizedGameStateCount: 1,
          anonymizedGameHistoryCount: 2,
          removedAvatarObjectCount: 1,
        },
      }),
    };
    const controller = createController({ deleteAccountUseCase });

    await expect(
      controller.deleteAccount('user-1', currentUser),
    ).resolves.toEqual({
      deleted: true,
      cleanup: {
        anonymizedRoomPlayerCount: 1,
        anonymizedRoomCount: 1,
        anonymizedGameStateCount: 1,
        anonymizedGameHistoryCount: 2,
        removedAvatarObjectCount: 1,
      },
    });
    expect(deleteAccountUseCase.execute).toHaveBeenCalledWith('user-1');
  });

  it('rejects account deletion for another user', async () => {
    const deleteAccountUseCase: IDeleteAccountUseCase = {
      execute: jest.fn(),
    };
    const controller = createController({ deleteAccountUseCase });

    await expect(
      controller.deleteAccount('user-2', currentUser),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(deleteAccountUseCase.execute).not.toHaveBeenCalled();
  });

  it('returns conflict when account still participates in active rooms', async () => {
    const deleteAccountUseCase: IDeleteAccountUseCase = {
      execute: jest.fn().mockRejectedValue(
        new AccountDeletionBlockedError([
          {
            roomId: 'room-1',
            status: RoomStatus.PLAYING,
            reason: 'participant',
          },
        ]),
      ),
    };
    const controller = createController({ deleteAccountUseCase });

    await expect(
      controller.deleteAccount('user-1', currentUser),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  describe('uploadAvatar', () => {
    const file = { buffer: Buffer.from('fake') } as Express.Multer.File;

    // createController injects an empty avatar storage, so anything that
    // reached image processing or storage would throw TypeError instead —
    // getting ForbiddenException proves the guard short-circuits first.
    it('rejects guests before touching storage', async () => {
      const controller = createController();

      await expect(
        controller.uploadAvatar(
          currentUser.id,
          { ...currentUser, isAnonymous: true },
          file,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('still rejects a mismatched owner', async () => {
      const controller = createController();

      await expect(
        controller.uploadAvatar('someone-else', currentUser, file),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
