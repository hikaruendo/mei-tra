import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

import { configureAudioMode } from './audio-mode';
import type { BgmTrack } from './bgm-track';

const SOURCES: Record<BgmTrack, number> = {
  home: require('../../assets/sounds/bgm/home.m4a'),
  lobby: require('../../assets/sounds/bgm/lobby.m4a'),
  tutorial: require('../../assets/sounds/bgm/tutorial.m4a'),
  match: require('../../assets/sounds/bgm/match.m4a'),
};
/** The match track sits lowest, under the card sounds and the players' thinking. */
const VOLUMES: Record<BgmTrack, number> = { home: 0.45, lobby: 0.4, tutorial: 0.35, match: 0.3 };
const FADE_MS = 800;
const FADE_STEP_MS = 50;
/** The tempo moves in small steps, half a second apart, so the change is felt rather than heard. */
const TEMPO_STEP = 0.02;
const TEMPO_STEP_MS = 500;

/** Plays one looping track at a time and crossfades when it changes. */
export class BgmPlayer {
  private readonly players = new Map<BgmTrack, AudioPlayer>();
  /** Fade position of each player, from 0 (silent) to 1. */
  private readonly levels = new Map<BgmTrack, number>();
  private current: BgmTrack | null = null;
  private readonly tempos = new Map<BgmTrack, number>();
  private tempo = 1;
  private sinceTempoStep = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private ready: Promise<void> | null = null;

  /** `tempo` is a multiple of the written tempo. The pitch stays the same. */
  async play(track: BgmTrack | null, tempo = 1): Promise<void> {
    this.current = track;
    this.tempo = tempo;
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
    this.tempos.clear();
  }

  private start(track: BgmTrack): void {
    this.attempt(() => {
      let player = this.players.get(track);
      if (!player) {
        player = createAudioPlayer(SOURCES[track]);
        player.loop = true;
        this.players.set(track, player);
        this.levels.set(track, 0);
      }
      if (this.levels.get(track) === 0) this.setTempo(track, player, this.tempo);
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
    if (this.approachTempo() && settled) this.stopFading();
  }

  /** Returns whether the open track has reached its tempo. */
  private approachTempo(): boolean {
    const track = this.current;
    const player = track && this.players.get(track);
    if (!player) return true;
    const tempo = this.tempos.get(track) ?? 1;
    if (tempo === this.tempo) return true;
    this.sinceTempoStep += FADE_STEP_MS;
    if (this.sinceTempoStep < TEMPO_STEP_MS) return false;
    this.sinceTempoStep = 0;
    const gap = this.tempo - tempo;
    const next = Math.abs(gap) <= TEMPO_STEP + 1e-6 ? this.tempo : tempo + Math.sign(gap) * TEMPO_STEP;
    this.attempt(() => this.setTempo(track, player, next));
    return next === this.tempo;
  }

  private setTempo(track: BgmTrack, player: AudioPlayer, tempo: number): void {
    if ((this.tempos.get(track) ?? 1) === tempo) return;
    this.tempos.set(track, tempo);
    player.setPlaybackRate(tempo, 'high');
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
