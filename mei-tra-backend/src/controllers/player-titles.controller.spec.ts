import type { Server } from 'node:http';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { PLAYER_TITLES, type PlayerTitlesDto } from '@contracts/titles';
import { AuthGuard } from '../auth/auth.guard';
import { AuthService } from '../auth/auth.service';
import { PlayerTitlesService } from '../services/player-titles.service';
import type { PlayerTitleState } from '../types/player-title.types';
import { PlayerTitlesController } from './player-titles.controller';

const state = (changes: Partial<PlayerTitleState> = {}): PlayerTitleState => ({
  counts: { matches: 0, humanMatches: 0, partnerWins: 0, people: 0 },
  worn: null,
  earned: [],
  ...changes,
});

describe('Own player titles', () => {
  let app: INestApplication;
  const repository = {
    getState: jest.fn(),
    add: jest.fn(),
    markSeen: jest.fn(),
    wear: jest.fn(),
  };
  const validateToken = jest.fn();
  const call = (method: 'get' | 'put' | 'post', path = '') =>
    request(app.getHttpServer() as Server)
      [method](`/player-titles${path}`)
      .auth('token', { type: 'bearer' });
  const list = async () =>
    (await call('get').expect(200)).body as PlayerTitlesDto;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [PlayerTitlesController],
      providers: [
        PlayerTitlesService,
        AuthGuard,
        { provide: AuthService, useValue: { validateToken } },
        { provide: 'IPlayerTitleRepository', useValue: repository },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(() => {
    jest.resetAllMocks();
    delete process.env.PLAYER_TITLES_ENABLED;
    validateToken.mockResolvedValue({ id: 'me' });
    repository.getState.mockResolvedValue(state());
    repository.wear.mockResolvedValue(true);
  });
  afterAll(() => {
    delete process.env.PLAYER_TITLES_ENABLED;
  });

  it('requires a signed-in player', async () => {
    await request(app.getHttpServer() as Server)
      .get('/player-titles')
      .expect(401);
    expect(repository.getState).not.toHaveBeenCalled();
  });

  it('lists every title with progress, and nothing earned before the first match', async () => {
    const body = await list();
    expect(body.worn).toBeNull();
    expect(body.titles.map(({ key }) => key)).toEqual(
      PLAYER_TITLES.map(({ key }) => key),
    );
    expect(body.titles.every(({ earned, isNew }) => !earned && !isNew)).toBe(
      true,
    );
    expect(repository.add).not.toHaveBeenCalled();
  });

  it('saves every title already reached, exactly at its condition', async () => {
    repository.getState.mockResolvedValue(
      state({
        counts: { matches: 50, humanMatches: 1, partnerWins: 9, people: 10 },
        earned: [{ key: 'debut', seen: true }],
      }),
    );
    const { titles } = await list();
    expect(repository.add).toHaveBeenCalledWith('me', [
      'kaomise',
      'hanamichi',
      'quartet',
      'circle',
    ]);
    const title = (key: string) => titles.find((item) => item.key === key);
    expect(title('debut')).toMatchObject({ earned: true, isNew: false });
    expect(title('hanamichi')).toMatchObject({ earned: true, isNew: true });
    expect(title('tateyakusha')).toMatchObject({
      earned: false,
      progress: 50,
      target: 200,
    });
    expect(title('duo')).toMatchObject({ earned: false, progress: 9 });
  });

  it('keeps an earned title whose count dropped below the condition', async () => {
    repository.getState.mockResolvedValue(
      state({ worn: 'circle', earned: [{ key: 'circle', seen: true }] }),
    );
    const body = await list();
    expect(body.worn).toBe('circle');
    expect(body.titles.find(({ key }) => key === 'circle')).toMatchObject({
      earned: true,
      progress: 10,
    });
  });

  it('has no titles for a guest', async () => {
    repository.getState.mockResolvedValue(null);
    await call('get').expect(404);
  });

  it('wears a title, takes it off, and refuses one that is not owned or not real', async () => {
    await call('put', '/worn').send({ title: 'debut' }).expect(204);
    await call('put', '/worn').send({ title: null }).expect(204);
    expect(repository.wear.mock.calls).toEqual([
      ['me', 'debut'],
      ['me', null],
    ]);
    repository.wear.mockResolvedValue(false);
    await call('put', '/worn').send({ title: 'manryo' }).expect(404);
    for (const body of [{}, { title: 'emperor' }, { title: ['debut'] }]) {
      await call('put', '/worn').send(body).expect(400);
    }
    expect(repository.wear).toHaveBeenCalledTimes(3);
  });

  it('marks only real titles as seen', async () => {
    await call('post', '/seen')
      .send({ titles: ['debut'] })
      .expect(204);
    await call('post', '/seen').send({ titles: [] }).expect(204);
    await call('post', '/seen')
      .send({ titles: ['emperor'] })
      .expect(400);
    await call('post', '/seen').send({ titles: 'debut' }).expect(400);
    expect(repository.markSeen.mock.calls).toEqual([['me', ['debut']]]);
  });

  it('does nothing while the switch is off', async () => {
    process.env.PLAYER_TITLES_ENABLED = 'false';
    await call('get').expect(404);
    await call('put', '/worn').send({ title: 'debut' }).expect(404);
    await call('post', '/seen')
      .send({ titles: ['debut'] })
      .expect(204);
    for (const method of Object.values(repository)) {
      expect(method).not.toHaveBeenCalled();
    }
  });
});
