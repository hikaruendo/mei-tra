import type { Server } from 'node:http';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { PublicPlayerProfileController } from './public-player-profile.controller';
import { GetPublicPlayerProfileUseCase } from '../use-cases/get-public-player-profile.use-case';
import { AuthService } from '../auth/auth.service';
import { PlayerTitlesService } from '../services/player-titles.service';
import { AuthGuard } from '../auth/auth.guard';

const id = '00000000-0000-4000-8000-000000000123';

describe('Public player profiles', () => {
  let app: INestApplication;
  const findUserById = jest.fn();
  const findById = jest.fn();
  const getWinRateLeaderboard = jest.fn();
  const getState = jest.fn();
  const add = jest.fn();
  const validateToken = jest.fn();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [PublicPlayerProfileController],
      providers: [
        GetPublicPlayerProfileUseCase,
        AuthGuard,
        PlayerTitlesService,
        { provide: 'IPlayerTitleRepository', useValue: { getState, add } },
        { provide: AuthService, useValue: { validateToken } },
        { provide: 'IIdentityProvider', useValue: { findUserById } },
        { provide: 'IUserProfileRepository', useValue: { findById } },
        {
          provide: 'ILeaderboardRepository',
          useValue: { getWinRateLeaderboard },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    jest.clearAllMocks();
    validateToken.mockResolvedValue({ id: 'viewer' });
    getState.mockResolvedValue(null);
    findUserById.mockResolvedValue({
      id,
      email: 'private@example.test',
      isAnonymous: false,
    });
    findById.mockResolvedValue({
      id,
      displayName: 'Sample',
      avatarUrl: 'https://example.test/avatar.png',
      preferences: { sound: false },
      lastSeenAt: new Date(),
      gamesPlayed: 999,
      gamesWon: 999,
    });
    getWinRateLeaderboard.mockImplementation((mode: string) =>
      Promise.resolve({
        minimumGames: 10,
        entries: [],
        me:
          mode === 'normal'
            ? {
                userId: id,
                rank: null,
                gamesPlayed: 1,
                gamesWon: 0,
                winRate: 0,
              }
            : null,
      }),
    );
  });

  it('requires an authenticated viewer', async () => {
    await request(app.getHttpServer() as Server)
      .get(`/players/${id}`)
      .expect(401);
    expect(findById).not.toHaveBeenCalled();
  });

  it('rejects expired sessions', async () => {
    validateToken.mockResolvedValueOnce(null);
    await request(app.getHttpServer() as Server)
      .get(`/players/${id}`)
      .auth('expired', { type: 'bearer' })
      .expect(401);
    expect(findById).not.toHaveBeenCalled();
  });

  it('returns only public fields, using the target ranked records even below the publication threshold', async () => {
    const response = await request(app.getHttpServer() as Server)
      .get(`/players/${id}`)
      .auth('viewer-token', { type: 'bearer' })
      .expect(200);
    expect(response.headers['cache-control']).toContain('no-store');
    expect(response.body).toEqual({
      id,
      displayName: 'Sample',
      avatarUrl: 'https://example.test/avatar.png',
      records: {
        normal: { gamesPlayed: 1, gamesWon: 0, gamesLost: 1, winRate: 0 },
        pro: { gamesPlayed: 0, gamesWon: 0, gamesLost: 0, winRate: 0 },
      },
    });
    expect(getWinRateLeaderboard).toHaveBeenCalledTimes(2);
    expect(getWinRateLeaderboard).toHaveBeenCalledWith('normal', id);
    expect(getWinRateLeaderboard).toHaveBeenCalledWith('pro', id);
  });

  it('counts losses from the canonical ranked results rather than legacy profile counters', async () => {
    getWinRateLeaderboard.mockResolvedValue({
      me: { userId: id, gamesPlayed: 7, gamesWon: 4, winRate: 57.1 },
      entries: [],
    });
    const response = await request(app.getHttpServer() as Server)
      .get(`/players/${id}`)
      .auth('viewer-token', { type: 'bearer' })
      .expect(200);
    expect(response.body.records.normal).toEqual({
      gamesPlayed: 7,
      gamesWon: 4,
      gamesLost: 3,
      winRate: 57.1,
    });
  });

  describe('titles', () => {
    const kaomise = { key: 'kaomise', name: { ja: '顔見世', en: 'New Face' } };
    const hanamichi = {
      key: 'hanamichi',
      name: { ja: '花道', en: 'Hanamichi' },
    };
    const quartet = {
      key: 'quartet',
      name: { ja: '四人衆', en: 'Table of Four' },
    };
    const load = async () =>
      (
        await request(app.getHttpServer() as Server)
          .get(`/players/${id}`)
          .auth('viewer-token', { type: 'bearer' })
          .expect(200)
      ).body as Record<string, unknown>;

    beforeEach(() => {
      getState.mockResolvedValue({
        counts: { matches: 12, humanMatches: 1, partnerWins: 0, people: 3 },
        worn: 'kaomise',
        titles: [
          {
            ...kaomise,
            measure: 'matches',
            target: 10,
            earned: true,
            seen: true,
          },
          {
            ...hanamichi,
            measure: 'matches',
            target: 50,
            earned: false,
            seen: false,
          },
          {
            ...quartet,
            measure: 'humanMatches',
            target: 1,
            earned: true,
            seen: false,
          },
        ],
      });
    });
    afterEach(() => {
      delete process.env.PLAYER_TITLES_ENABLED;
    });

    it('adds the worn and earned titles, without the counts behind them', async () => {
      const body = await load();
      expect(body.wornTitle).toEqual(kaomise);
      expect(body.titles).toEqual([kaomise, quartet]);
      expect(Object.keys(body).sort()).toEqual(
        [
          'id',
          'displayName',
          'avatarUrl',
          'records',
          'wornTitle',
          'titles',
        ].sort(),
      );
    });

    it('gives a player who never opened their own titles the ones they have earned', async () => {
      const state = (await getState()) as { counts: object; titles: object[] };
      getState.mockResolvedValue({
        ...state,
        counts: { matches: 60, humanMatches: 1, partnerWins: 0, people: 3 },
        worn: null,
        titles: state.titles.map((title) => ({ ...title, earned: false })),
      });
      expect((await load()).titles).toEqual([kaomise, hanamichi, quartet]);
      expect(add).toHaveBeenCalledWith(id, ['kaomise', 'hanamichi', 'quartet']);
    });

    it('keeps showing the titles when saving a new one fails', async () => {
      const state = (await getState()) as { counts: object };
      getState.mockResolvedValue({
        ...state,
        counts: { matches: 60, humanMatches: 1, partnerWins: 0, people: 3 },
      });
      add.mockRejectedValueOnce(new Error('read-only'));
      const body = await load();
      expect(body.wornTitle).toEqual(kaomise);
      expect(body.titles).toEqual([kaomise, hanamichi, quartet]);
    });

    it('still returns the profile when titles are off or fail to load', async () => {
      process.env.PLAYER_TITLES_ENABLED = 'false';
      expect(await load()).not.toHaveProperty('titles');
      delete process.env.PLAYER_TITLES_ENABLED;
      getState.mockRejectedValue(new Error('function does not exist'));
      const body = await load();
      expect(body.displayName).toBe('Sample');
      expect(body).not.toHaveProperty('wornTitle');
    });
  });

  it.each(['guest', 'missing-identity', 'missing-profile', 'deleting'])(
    'does not publish a %s target',
    async (kind) => {
      if (kind === 'guest')
        findUserById.mockResolvedValue({ id, isAnonymous: true });
      if (kind === 'missing-identity') findUserById.mockResolvedValue(null);
      if (kind === 'missing-profile') findById.mockResolvedValue(null);
      if (kind === 'deleting')
        findById.mockResolvedValue({
          id,
          accountDeletionStartedAt: new Date(),
        });
      await request(app.getHttpServer() as Server)
        .get(`/players/${id}`)
        .auth('viewer-token', { type: 'bearer' })
        .expect(404);
      expect(getWinRateLeaderboard).not.toHaveBeenCalled();
    },
  );

  it('rejects malformed IDs before accessing the repositories', async () => {
    await request(app.getHttpServer() as Server)
      .get('/players/not-a-uuid')
      .auth('viewer-token', { type: 'bearer' })
      .expect(400);
    expect(findById).not.toHaveBeenCalled();
  });
});
