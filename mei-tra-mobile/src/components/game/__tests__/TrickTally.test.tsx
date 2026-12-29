import TestRenderer, { act } from 'react-test-renderer';

import { setLocale } from '@/i18n';

import { TrickTally } from '../TrickTally';

type Handle = {
  root: {
    findByProps: (props: Record<string, unknown>) => { props: Record<string, unknown> };
  };
  unmount: () => void;
};

const render = async (props: Parameters<typeof TrickTally>[0]) => {
  let renderer!: Handle;
  await act(async () => {
    renderer = TestRenderer.create(<TrickTally {...props} />) as unknown as Handle;
  });
  return renderer;
};

afterEach(() => setLocale('ja'));

describe('TrickTally', () => {
  it('shows each team its own count, and zero before the first trick', async () => {
    const renderer = await render({ counts: { 0: 3 } });

    expect(renderer.root.findByProps({ testID: 'trick-tally-count-0' }).props.children).toBe(3);
    expect(renderer.root.findByProps({ testID: 'trick-tally-count-1' }).props.children).toBe(0);
    await act(async () => renderer.unmount());
  });

  it('shows the team colour instead of a long name, and still reads the name out', async () => {
    const name = 'とても長い赤チーム名';
    const renderer = await render({ counts: { 0: 1, 1: 2 }, teamNames: { 0: name, 1: '黒組' } });

    expect(renderer.root.findByProps({ testID: 'trick-tally-0' }).props.accessibilityLabel).toBe(`${name} 1 組`);
    expect(renderer.root.findByProps({ children: '赤' })).toBeTruthy();
    expect(() => renderer.root.findByProps({ children: name })).toThrow();
    await act(async () => renderer.unmount());
  });

  it('keeps the width of "tricks" at one trick in English, so the row does not wrap mid-round', async () => {
    setLocale('en');
    const renderer = await render({ counts: { 0: 1 } });

    expect(renderer.root.findByProps({ testID: 'trick-tally-0' }).props.accessibilityLabel).toMatch(/ 1 trick$/);
    expect(renderer.root.findByProps({ testID: 'trick-tally-unit-width-0' }).props.children).toBe('tricks');
    expect(() => renderer.root.findByProps({ testID: 'trick-tally-unit-width-1' })).toThrow();
    await act(async () => renderer.unmount());
  });
});
