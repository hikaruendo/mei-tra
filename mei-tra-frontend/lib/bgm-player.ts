import { BGM_SOURCES } from './bgm-sources';
import type { BgmTrack } from './bgm-track';

/** Same levels as the mobile app. */
const VOLUMES: Record<BgmTrack, number> = {
  home: 0.45, lobby: 0.4, tutorial: 0.35, match: 0.3, 'match-reach': 0.3, settlement: 0.25,
};
/** Each round, and each look at its scores, opens with the first bar. Other tracks pick up where they were. */
const FROM_THE_TOP: ReadonlySet<BgmTrack> = new Set(['match', 'match-reach', 'settlement']);
const FADE_SECONDS = 0.8;
const RETRY_MS = 30_000;

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** Context time at which the track's first sample would have played. */
  origin: number;
  /** The running fade, in fade positions from 0 (silent) to 1. */
  from: number;
  goal: 0 | 1;
  fadeStart: number;
  ending: ReturnType<typeof setTimeout> | null;
}

interface BgmPlayerOptions {
  fetchImpl?: typeof fetch;
  createAudioContext?: () => AudioContext;
}

/**
 * Plays one looping track at a time and crossfades when it changes.
 * Uses Web Audio because <audio> leaves a gap at the loop and ignores its volume on iOS.
 * Nothing is downloaded before the first click or key press, when browsers first allow sound.
 */
export class WebBgmPlayer {
  private readonly fetchImpl: typeof fetch;
  private readonly createAudioContext: () => AudioContext;
  /** Decoded tracks are large (up to 37 MB), so only the audible ones are kept. */
  private readonly voices = new Map<BgmTrack, Voice>();
  private readonly loading = new Set<BgmTrack>();
  private readonly failedAt = new Map<BgmTrack, number>();
  private readonly resumeAt = new Map<BgmTrack, number>();
  private context: AudioContext | null = null;
  private wanted: BgmTrack | null = null;

  constructor(options: BgmPlayerOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? ((input, init) => window.fetch(input, init));
    this.createAudioContext = options.createAudioContext ?? (() => new AudioContext());
  }

  attach(): () => void {
    // Capture, because dialogs stop their clicks from bubbling.
    document.addEventListener('click', this.handleGesture, true);
    document.addEventListener('keydown', this.handleGesture, true);
    document.addEventListener('visibilitychange', this.handleVisibility);
    return () => {
      document.removeEventListener('click', this.handleGesture, true);
      document.removeEventListener('keydown', this.handleGesture, true);
      document.removeEventListener('visibilitychange', this.handleVisibility);
      this.release();
    };
  }

  play(track: BgmTrack | null): void {
    this.wanted = track;
    this.sync();
  }

  /** Must be called from a click or key press the first time. */
  unlock(): void {
    this.attempt(() => {
      this.context ??= this.createAudioContext();
      this.resume();
    });
  }

  private readonly handleGesture = (): void => {
    if (!this.wanted) return;
    this.unlock();
    // Lets the click act first: it may be the one that turns the music off.
    setTimeout(() => this.sync(), 0);
  };

  private readonly handleVisibility = (): void => {
    if (document.visibilityState === 'hidden') {
      void this.context?.suspend().catch(() => undefined);
    } else {
      this.sync();
    }
  };

  private sync(): void {
    const context = this.context;
    if (!context || document.visibilityState === 'hidden') return;
    for (const [track, voice] of this.voices) {
      if (track !== this.wanted) this.fade(track, voice, 0);
    }
    if (!this.wanted) return;
    this.resume();
    const voice = this.voices.get(this.wanted);
    if (voice) this.fade(this.wanted, voice, 1);
    else void this.load(this.wanted, context);
  }

  private async load(track: BgmTrack, context: AudioContext): Promise<void> {
    const failedAt = this.failedAt.get(track);
    if (this.loading.has(track) || (failedAt !== undefined && Date.now() - failedAt < RETRY_MS)) return;
    this.loading.add(track);
    try {
      const response = await this.fetchImpl(BGM_SOURCES[track]);
      if (!response.ok) throw new Error(`Failed to load music: ${track}`);
      const data = await response.arrayBuffer();
      // The screen may have changed, or the music been turned off, in the meantime.
      if (this.wanted !== track || this.context !== context) return;
      const buffer = await context.decodeAudioData(data);
      this.failedAt.delete(track);
      if (this.wanted !== track || this.context !== context) return;
      this.start(track, buffer, context);
    } catch {
      // Music is optional and must never interrupt the game.
      this.failedAt.set(track, Date.now());
    } finally {
      this.loading.delete(track);
    }
  }

  private start(track: BgmTrack, buffer: AudioBuffer, context: AudioContext): void {
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(context.destination);
    const offset = FROM_THE_TOP.has(track) ? 0 : (this.resumeAt.get(track) ?? 0);
    source.start(0, offset);
    const now = context.currentTime;
    const voice: Voice = { source, gain, origin: now - offset, from: 0, goal: 0, fadeStart: now, ending: null };
    this.voices.set(track, voice);
    this.fade(track, voice, 1);
  }

  private fade(track: BgmTrack, voice: Voice, goal: 0 | 1): void {
    if (voice.goal === goal || !this.context) return;
    const now = this.context.currentTime;
    // Worked out here because AudioParam.value does not follow a running ramp in every browser.
    const moved = Math.min((now - voice.fadeStart) / FADE_SECONDS, Math.abs(voice.goal - voice.from));
    const level = voice.from + Math.sign(voice.goal - voice.from) * moved;
    const seconds = Math.abs(goal - level) * FADE_SECONDS;
    voice.from = level;
    voice.goal = goal;
    voice.fadeStart = now;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setValueAtTime(level * VOLUMES[track], now);
    voice.gain.gain.linearRampToValueAtTime(goal * VOLUMES[track], now + seconds);
    if (voice.ending) clearTimeout(voice.ending);
    voice.ending = goal === 0 ? setTimeout(() => this.end(track, voice), seconds * 1000 + 50) : null;
  }

  private end(track: BgmTrack, voice: Voice): void {
    this.attempt(() => {
      if (voice.ending) clearTimeout(voice.ending);
      const duration = voice.source.buffer?.duration ?? 0;
      if (this.context && duration) this.resumeAt.set(track, (this.context.currentTime - voice.origin) % duration);
      this.voices.delete(track);
      voice.source.stop();
      voice.source.disconnect();
      voice.gain.disconnect();
      if (!this.wanted && this.voices.size === 0) void this.context?.suspend().catch(() => undefined);
    });
  }

  private resume(): void {
    // iOS also reports 'interrupted', such as after a phone call.
    if (this.context && this.context.state !== 'running') void this.context.resume().catch(() => undefined);
  }

  private release(): void {
    this.wanted = null;
    for (const [track, voice] of [...this.voices]) this.end(track, voice);
    void this.context?.close().catch(() => undefined);
    this.context = null;
  }

  private attempt(action: () => void): void {
    try {
      action();
    } catch {
      // Music is optional and must never interrupt the game.
    }
  }
}
