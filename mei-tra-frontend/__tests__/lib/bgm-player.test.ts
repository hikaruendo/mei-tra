import { WebBgmPlayer } from '@/lib/bgm-player';

jest.mock('@/lib/bgm-sources', () => ({
  BGM_SOURCES: Object.fromEntries(
    ['home', 'lobby', 'tutorial', 'match', 'match-reach', 'settlement'].map((track) => [track, track]),
  ),
}));

class FakeContext {
  currentTime = 0;
  state = 'suspended';
  destination = {};
  sources: { track: string; loop: boolean; start: jest.Mock; stop: jest.Mock }[] = [];
  gains: { value: number; ramp: jest.Mock }[] = [];
  resume = jest.fn(async () => { this.state = 'running'; });
  suspend = jest.fn(async () => { this.state = 'suspended'; });
  close = jest.fn(async () => undefined);
  decodeAudioData = jest.fn(async (data: unknown) => ({ duration: 10, track: data }));
  createBufferSource() {
    const source = {
      buffer: null as null | { track: string },
      loop: false,
      connect: jest.fn(), disconnect: jest.fn(), start: jest.fn(), stop: jest.fn(),
      get track() { return this.buffer?.track ?? ''; },
    };
    this.sources.push(source);
    return source;
  }
  createGain() {
    const ramp = jest.fn();
    this.gains.push({ value: 0, ramp });
    return {
      gain: { value: 0, cancelScheduledValues: jest.fn(), setValueAtTime: jest.fn(), linearRampToValueAtTime: ramp },
      connect: jest.fn(), disconnect: jest.fn(),
    };
  }
}

let context: FakeContext;
let fetchImpl: jest.Mock;
let createAudioContext: jest.Mock;
let player: WebBgmPlayer;
let detach: () => void;

const settle = (ms = 0) => jest.advanceTimersByTimeAsync(ms);
const advance = async (seconds: number) => {
  context.currentTime += seconds;
  await settle(seconds * 1000);
};
const click = async () => {
  document.body.click();
  await settle();
};
const setVisibility = (state: string) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  jest.useFakeTimers();
  context = new FakeContext();
  fetchImpl = jest.fn(async (url: string) => ({ ok: true, arrayBuffer: async () => url }));
  createAudioContext = jest.fn(() => context);
  player = new WebBgmPlayer({ fetchImpl, createAudioContext });
  detach = player.attach();
});

afterEach(() => {
  detach();
  setVisibility('visible');
  jest.useRealTimers();
});

it('downloads and plays nothing before the first click', async () => {
  player.play('home');
  await settle();
  expect(createAudioContext).not.toHaveBeenCalled();
  expect(fetchImpl).not.toHaveBeenCalled();

  await click();
  expect(fetchImpl.mock.calls).toEqual([['home']]);
  expect(context.sources).toMatchObject([{ track: 'home', loop: true }]);
  expect(context.gains[0].ramp).toHaveBeenLastCalledWith(0.45, 0.8);
});

it('stays silent when the first click turns the music off', async () => {
  player.play('home');
  document.body.addEventListener('click', () => player.play(null), { once: true });
  await click();
  expect(fetchImpl).not.toHaveBeenCalled();
  expect(context.sources).toHaveLength(0);
});

it('drops a track that is no longer wanted when its download ends', async () => {
  let finish: (response: unknown) => void = () => undefined;
  fetchImpl.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  player.play('home');
  await click();
  player.play('lobby');
  await settle();
  finish({ ok: true, arrayBuffer: async () => 'home' });
  await settle();
  expect(context.sources.map((source) => source.track)).toEqual(['lobby']);
});

it('crossfades, resumes the lobby where it was and starts each round from the top', async () => {
  player.play('lobby');
  await click();
  await advance(3);
  player.play('match');
  await settle();
  expect(context.gains[0].ramp).toHaveBeenLastCalledWith(0, 3.8);
  await advance(0.9);
  expect(context.sources[0].stop).toHaveBeenCalled();

  await advance(2);
  player.play('lobby');
  await settle();
  expect(context.sources[2].start).toHaveBeenCalledWith(0, expect.closeTo(3.9));
  await advance(0.9);
  player.play('match');
  await settle();
  expect(context.sources[3].start).toHaveBeenCalledWith(0, 0);
});

it('turns a fade around from its current level', async () => {
  player.play('lobby');
  await click();
  await advance(3);
  player.play(null);
  await advance(0.4);
  player.play('lobby');
  await advance(2);
  expect(context.sources).toHaveLength(1);
  expect(context.sources[0].stop).not.toHaveBeenCalled();
  expect(context.gains[0].ramp).toHaveBeenLastCalledWith(0.4, expect.closeTo(3.8));
});

it('goes quiet in a hidden tab and catches up with the screen on return', async () => {
  player.play('lobby');
  await click();
  setVisibility('hidden');
  expect(context.suspend).toHaveBeenCalled();
  player.play('match');
  await settle();
  expect(context.sources).toHaveLength(1);
  setVisibility('visible');
  await settle();
  expect(context.state).toBe('running');
  expect(context.sources[1].track).toBe('match');
});

it('comes back after a tab switch that is faster than the browser\'s own suspend', async () => {
  player.play('lobby');
  await click();
  context.suspend.mockImplementationOnce(async () => undefined);
  context.resume.mockClear();
  setVisibility('hidden');
  setVisibility('visible');
  expect(context.state).toBe('running');
  expect(context.resume).toHaveBeenCalled();
});

it('survives a failed download and retries later, not on every click', async () => {
  fetchImpl.mockResolvedValueOnce({ ok: false });
  player.play('home');
  await click();
  await click();
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  await settle(30_000);
  await click();
  expect(context.sources).toHaveLength(1);
});
