import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

import { configureAudioMode } from './audio-mode';
import type { BgmTrack } from './bgm-track';

const SOURCES: Record<BgmTrack, number> = {
  home: require('../../assets/sounds/bgm/home.m4a'),
  lobby: require('../../assets/sounds/bgm/lobby.m4a'),
  tutorial: require('../../assets/sounds/bgm/tutorial.m4a'),
  match: require('../../assets/sounds/bgm/match.m4a'),
  'match-reach': require('../../assets/sounds/bgm/match-reach.m4a'),
  settlement: require('../../assets/sounds/bgm/settlement.m4a'),
};
/** The match track sits lowest, under the card sounds and the players' thinking. */
const VOLUMES: Record<BgmTrack, number> = {
  home: 0.45, lobby: 0.4, tutorial: 0.35, match: 0.3, 'match-reach': 0.3, settlement: 0.25,
};
/** Each round, and each look at its scores, opens with the first bar. Other tracks pick up where they were. */
const FROM_THE_TOP: ReadonlySet<BgmTrack> = new Set(['match', 'match-reach', 'settlement']);
const FADE_MS = 800;
const FADE_STEP_MS = 50;

/** Plays one looping track at a time and crossfades when it changes. */
export class BgmPlayer {
  private readonly players = new Map<BgmTrack, AudioPlayer>();
  /** Fade position of each player, from 0 (silent) to 1. */
  private readonly levels = new Map<BgmTrack, number>();
  private current: BgmTrack | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private ready: Promise<void> | null = null;

  async play(track: BgmTrack | null): Promise<void> {
    this.current = track;
    // A track that is replaced before its fade began has no fade left to pause it.
    for (const [other, player] of this.players) {
      if (other !== track && this.levels.get(other) === 0) this.attempt(() => player.pause());
    }
    if (track) {
      this.ready ??= configureAudioMode();
      await this.ready;
      // Another call may have changed the track, or stopped it, in the meantime.
      if (this.current !== track) return;
      this.start(track);
    }
    this.timer ??= setInterval(() => this.fade(), FADE_STEP_MS);
  }

  /** Stops without a fade, for when the app is about to be suspended. */
  stop(): void {
    this.current = null;
    this.stopFading();
    for (const [track, player] of this.players) {
      this.levels.set(track, 0);
      this.attempt(() => {
        // iOS resumes the player by itself on return, before the fade starts over.
        player.volume = 0;
        player.pause();
      });
    }
  }

  release(): void {
    this.stop();
    for (const player of this.players.values()) this.attempt(() => player.remove());
    this.players.clear();
    this.levels.clear();
  }

  private start(track: BgmTrack): void {
    this.attempt(() => {
      let player = this.players.get(track);
      if (!player) {
        player = createAudioPlayer(SOURCES[track]);
        player.loop = true;
        this.players.set(track, player);
        this.levels.set(track, 0);
      } else if (FROM_THE_TOP.has(track) && this.levels.get(track) === 0) {
        void player.seekTo(0).catch(() => undefined);
      }
      player.volume = VOLUMES[track] * (this.levels.get(track) ?? 0);
      player.play();
    });
  }

  private fade(): void {
    let settled = true;
    for (const [track, player] of this.players) {
      const goal = track === this.current ? 1 : 0;
      const level = this.levels.get(track) ?? 0;
      if (level === goal) continue;
      const step = FADE_STEP_MS / FADE_MS;
      const next = goal > level ? Math.min(goal, level + step) : Math.max(goal, level - step);
      this.levels.set(track, next);
      this.attempt(() => {
        player.volume = VOLUMES[track] * next;
        if (next === 0) player.pause();
      });
      if (next !== goal) settled = false;
    }
    if (settled) this.stopFading();
  }

  private stopFading(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private attempt(action: () => void): void {
    try {
      action();
    } catch {
      // Music is optional and must never interrupt the app.
    }
  }
}
