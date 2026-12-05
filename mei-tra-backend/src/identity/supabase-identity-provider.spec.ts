import { SupabaseService } from '../database/supabase.service';
import { SupabaseIdentityProvider } from './supabase-identity-provider';

describe('SupabaseIdentityProvider', () => {
  const createProvider = (
    options: {
      getUser?: jest.Mock;
      getUserById?: jest.Mock;
      deleteUser?: jest.Mock;
    } = {},
  ) => {
    const getUser =
      options.getUser ??
      jest.fn().mockResolvedValue({
        data: {
          user: {
            id: 'user-1',
            email: 'user@example.com',
            is_anonymous: true,
          },
        },
        error: null,
      });
    const deleteUser =
      options.deleteUser ??
      jest.fn().mockResolvedValue({ data: {}, error: null });
    const getUserById = options.getUserById ?? getUser;
    const provider = new SupabaseIdentityProvider({
      client: {
        auth: {
          getUser,
          admin: { deleteUser, getUserById },
        },
      },
    } as unknown as SupabaseService);

    return { provider, getUser, deleteUser, getUserById };
  };

  it('maps Supabase users to provider-neutral identities', async () => {
    const { provider, getUser } = createProvider();

    await expect(provider.verifyAccessToken('token')).resolves.toEqual({
      id: 'user-1',
      email: 'user@example.com',
      isAnonymous: true,
    });
    expect(getUser).toHaveBeenCalledWith('token');
  });

  it('returns null for rejected or empty token responses', async () => {
    const rejected = createProvider({
      getUser: jest.fn().mockResolvedValue({
        data: { user: null },
        error: new Error('invalid token'),
      }),
    });
    const empty = createProvider({
      getUser: jest.fn().mockResolvedValue({
        data: { user: null },
        error: null,
      }),
    });

    await expect(
      rejected.provider.verifyAccessToken('bad'),
    ).resolves.toBeNull();
    await expect(empty.provider.verifyAccessToken('empty')).resolves.toBeNull();
  });

  it('reads a target identity through the admin API', async () => {
    const { provider, getUserById } = createProvider();
    await expect(provider.findUserById('user-1')).resolves.toEqual({
      id: 'user-1',
      email: 'user@example.com',
      isAnonymous: true,
    });
    expect(getUserById).toHaveBeenCalledWith('user-1');
  });

  it('distinguishes missing users from provider failures', async () => {
    const missing = createProvider({
      getUserById: jest
        .fn()
        .mockResolvedValue({ data: { user: null }, error: { status: 404 } }),
    });
    await expect(missing.provider.findUserById('missing')).resolves.toBeNull();
    const error = { status: 503, message: 'unavailable' };
    const failed = createProvider({
      getUserById: jest.fn().mockResolvedValue({ data: { user: null }, error }),
    });
    await expect(failed.provider.findUserById('target')).rejects.toBe(error);
  });

  it('maps a successful admin deletion to deleted', async () => {
    const { provider, deleteUser } = createProvider();

    await expect(provider.deleteUser('user-1')).resolves.toBe('deleted');
    expect(deleteUser).toHaveBeenCalledWith('user-1', false);
  });

  it('maps an already missing user to an idempotent result', async () => {
    const { provider } = createProvider({
      deleteUser: jest.fn().mockResolvedValue({
        data: {},
        error: { status: 404, message: 'User not found' },
      }),
    });

    await expect(provider.deleteUser('user-1')).resolves.toBe('not-found');
  });

  it('throws other provider errors', async () => {
    const providerError = { status: 503, message: 'unavailable' };
    const { provider } = createProvider({
      deleteUser: jest.fn().mockResolvedValue({
        data: {},
        error: providerError,
      }),
    });

    await expect(provider.deleteUser('user-1')).rejects.toBe(providerError);
  });
});
