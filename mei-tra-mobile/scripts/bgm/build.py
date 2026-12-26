#!/usr/bin/env python3
"""The scores of the four background tracks.

The app plays the versions made in Ableton Live from midi/ (see assets/sounds/bgm/README.md).
This script writes those MIDI files, and quick renders into preview/ for checking a score.

Needs: apt install fluidsynth fluid-soundfont-gm ffmpeg; pip install mido
Usage: python3 build.py [home lobby tutorial match match-reach settlement]
       python3 build.py --midi   writes the scores to midi/, one track per part, for a DAW

The last bar of every track leads back into the first. What still rings after it is mixed
into the start, so the loop has no gap and no cut.
"""
import random
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import mido

SOUNDFONT = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
OUT = Path(__file__).resolve().parent / 'preview'
MIDI = Path(__file__).resolve().parent / 'midi'
TARGET_LUFS = -20
TICKS = 480
STEPS = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
# General MIDI programs, counted from 0.
PROGRAMS = {
    'piano': 0, 'epiano': 4, 'vibes': 11, 'marimba': 12, 'guitar': 24, 'bass': 32,
    'pizzicato': 45, 'strings': 48, 'trumpet': 59, 'shakuhachi': 77, 'shamisen': 106,
    'koto': 107, 'tremolo': 107, 'taiko': 116,
    'cellos': 48, 'horns': 60, 'low-brass': 57, 'choir': 52, 'timpani': 47,
}
DRUM_CHANNEL = 9
BRUSH_KIT = 40
KICK, SNARE, SWIRL, HAT, RIDE, SHAKER, WOOD_HIGH, WOOD_LOW, HAND_CLAP = 36, 38, 40, 42, 51, 70, 76, 77, 39


def pitch(name):
    letter, accidental, octave = re.fullmatch(r'([A-G])([#b]?)(\d)', name).groups()
    return 12 * (int(octave) + 1) + STEPS[letter] + {'#': 1, 'b': -1, '': 0}[accidental]


class Song:
    def __init__(self, bpm, bars, swing=0.0, seed=1):
        self.bpm, self.bars, self.swing = bpm, bars, swing
        self.random = random.Random(seed)
        self.parts = {}

    def part(self, name, level, pan=64, reverb=50):
        """`level` is the loudness of the part on its own, in LUFS, before the whole is levelled."""
        self.parts[name] = {'level': level, 'pan': pan, 'reverb': reverb, 'notes': []}

    def note(self, part, beat, length, key, velocity, loose=0.012):
        """`loose` is how far, in beats, a player may land from the grid."""
        if isinstance(key, str):
            key = pitch(key)
        if self.swing and abs(beat % 1 - 0.5) < 1e-6:
            beat += self.swing
        beat = max(0, beat + self.random.gauss(0, loose))
        velocity = max(1, min(127, round(velocity + self.random.gauss(0, 4))))
        self.parts[part]['notes'].append((beat, length, key, velocity))

    def line(self, part, bar, score, velocity, transpose=0):
        """Notes as `C5:1.5`, rests as `r:1`, lengths in beats. A final `!` accents, `|` is ignored."""
        beat = bar * 4
        for token in score.replace('|', ' ').split():
            name, length = token.rstrip('!').split(':')
            accent, length = 12 if token.endswith('!') else 0, float(length)
            if name != 'r':
                self.note(part, beat, length * 0.96, pitch(name) + transpose, velocity + accent)
            beat += length
        assert beat % 4 == 0, f'{part} at bar {bar} is off by {beat % 4} beats'

    def chord(self, part, beat, length, keys, velocity, roll=0.0):
        for index, key in enumerate(keys.split()):
            self.note(part, beat + index * roll, length - index * roll, key, velocity)

    def score(self, part):
        spec = self.parts[part]
        drums = part == 'drums'
        channel, program = (DRUM_CHANNEL, BRUSH_KIT) if drums else (0, PROGRAMS[part])
        events = [
            (0, 0, mido.Message('program_change', channel=channel, program=program)),
            (0, 1, mido.Message('control_change', channel=channel, control=10, value=spec['pan'])),
            (0, 1, mido.Message('control_change', channel=channel, control=91, value=spec['reverb'])),
        ]
        for beat, length, key, velocity in spec['notes']:
            start, end = round(beat * TICKS), round((beat + length) * TICKS)
            events.append((start, 3, mido.Message('note_on', channel=channel, note=key, velocity=velocity)))
            events.append((end, 2, mido.Message('note_off', channel=channel, note=key)))
        events.sort(key=lambda event: event[:2])
        track, now = mido.MidiTrack([mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(self.bpm))]), 0
        for time, _, message in events:
            track.append(message.copy(time=time - now))
            now = time
        return mido.MidiFile(ticks_per_beat=TICKS, tracks=[track])

    def write_midi(self, name):
        MIDI.mkdir(exist_ok=True)
        tracks = []
        for part in self.parts:
            track = self.score(part).tracks[0]
            tracks.append(mido.MidiTrack([mido.MetaMessage('track_name', name=part), *track]))
        mido.MidiFile(type=1, ticks_per_beat=TICKS, tracks=tracks).save(MIDI / f'{name}.mid')

    def render(self, name):
        seconds = self.bars * 4 * 60 / self.bpm
        OUT.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory() as work:
            stems = []
            for part, spec in self.parts.items():
                score, stem = f'{work}/{part}.mid', f'{work}/{part}.wav'
                self.score(part).save(score)
                subprocess.run([
                    'fluidsynth', '-niq', '-r', '44100', '-g', '1', '-C', '0', '-R', '1', '-O', 'float',
                    '-o', 'synth.reverb.room-size=0.7', '-o', 'synth.reverb.damp=0.35',
                    '-o', 'synth.reverb.width=0.9', '-o', 'synth.reverb.level=0.6',
                    '-F', stem, SOUNDFONT, score,
                ], check=True, stdout=subprocess.DEVNULL)
                stems.append((stem, spec['level'] - loudness(stem)))
            inputs = [argument for stem, _ in stems for argument in ('-i', stem)]
            gains = ''.join(f'[{index}]volume={gain:.2f}dB[p{index}];' for index, (_, gain) in enumerate(stems))
            labels = ''.join(f'[p{index}]' for index in range(len(stems)))
            mix = f'{work}/mix.wav'
            split = f'{seconds:.6f}'
            subprocess.run([
                'ffmpeg', '-loglevel', 'error', '-y', *inputs, '-filter_complex',
                f'{gains}{labels}amix=inputs={len(stems)}:normalize=0,highpass=f=38,apad=pad_dur={seconds},asplit[a][b];'
                f'[a]atrim=0:{split}[body];[b]atrim={split}:{2 * seconds:.6f},asetpts=PTS-STARTPTS[tail];'
                '[body][tail]amix=inputs=2:normalize=0:duration=first',
                '-c:a', 'pcm_f32le', mix,
            ], check=True)
            subprocess.run([
                'ffmpeg', '-loglevel', 'error', '-y', '-i', mix,
                '-af', f'volume={TARGET_LUFS - loudness(mix):.2f}dB,alimiter=limit=0.8:level=false',
                '-map_metadata', '-1', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', str(OUT / f'{name}.m4a'),
            ], check=True)
        print(f'{name}: {seconds:.1f}s')


def loudness(path):
    """Integrated loudness in LUFS."""
    report = subprocess.run(
        ['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128', '-f', 'null', '-'],
        check=True, capture_output=True, text=True,
    ).stderr
    return float(re.findall(r'I:\s+(-[\d.]+) LUFS', report)[-1])


def home():
    """縁側. Koto and shakuhachi over soft jazz chords, unhurried."""
    song = Song(bpm=96, bars=26, seed=11)
    song.part('koto', -27, pan=46, reverb=70)
    song.part('guitar', -34, pan=84, reverb=55)
    song.part('strings', -36, pan=64, reverb=80)
    song.part('bass', -30, reverb=25)
    song.part('shakuhachi', -26.5, pan=70, reverb=95)
    song.part('drums', -42, reverb=45)

    chords = {
        'Am': ('A2', 'E4 G4 B4 C5', 'A3 E4 A4 C5 E5 C5 A4 E4'),
        'F': ('F2', 'E4 G4 A4 C5', 'F3 C4 A4 C5 E5 C5 A4 C4'),
        'C': ('C3', 'E4 G4 B4 D5', 'C4 G4 C5 D5 E5 D5 C5 G4'),
        'G': ('G2', 'D4 G4 A4 B4', 'G3 D4 G4 A4 D5 A4 G4 D4'),
        'Dm': ('D3', 'F4 A4 C5 E5', 'D4 A4 C5 D5 E5 D5 C5 A4'),
        'Em': ('E2', 'D4 G4 B4 D5', 'E3 G4 A4 D5 E5 D5 A4 G4'),
    }
    form = (
        'Am F Am Em '
        'Am F C G Dm Am F Em '
        'Dm G C Am F Em Dm Em '
        'Am F C G '
        'F G'
    ).split()
    for bar, name in enumerate(form):
        root, voicing, run = chords[name]
        # The koto thins out under the melody and fills the bars around it.
        full = bar < 4 or 12 <= bar < 14 or bar >= 24
        for step, key in enumerate(run.split()):
            if full or step in (0, 1, 2, 4, 6):
                song.note('koto', bar * 4 + step * 0.5, 1.6, key, 62 if step == 0 else 50 - step % 2 * 6)
        if bar >= 2:
            song.chord('guitar', bar * 4 + 0.02, 1.8, voicing, 42, roll=0.03)
            song.chord('guitar', bar * 4 + 2.5, 1.3, voicing, 34, roll=0.03)
        if bar >= 4:
            song.note('bass', bar * 4, 2.3, root, 66)
            song.note('bass', bar * 4 + 2.5, 1.3, pitch(root) + 7, 54)
            for beat in range(4):
                song.note('drums', bar * 4 + beat, 0.5, SWIRL if beat % 2 else HAT, 34 if beat % 2 else 24)
        if bar >= 12:
            tones = voicing.split()
            song.chord('strings', bar * 4, 3.9, f'{tones[0]} {tones[2]}', 46)

    song.line('shakuhachi', 4, (
        'r:1 E5:.5 G5:.5 A5:2 | G5:.5 E5:.5 C5:3 | r:1 E5:.5 G5:.5 E5:1 D5:1 | D5:1 B4:.5 A4:.5 G4:2 |'
        'r:1 A4:.5 C5:.5 D5:1.5 E5:.5 | C5:1 A4:3 | r:1 C5:.5 D5:.5 E5:1 G5:1 | E5:3 r:1'
    ), 74)
    song.line('shakuhachi', 14, (
        'r:.5 E5:.5 D5:.5 E5:.5 G5:2 | A5:1.5 G5:.5 E5:2 | r:1 C5:.5 D5:.5 E5:1 C5:1 |'
        'D5:1 B4:1 G4:2 | r:1 A4:.5 C5:.5 D5:1 C5:1 | E5:4'
    ), 70)
    song.line('shakuhachi', 20, (
        'r:1 E5:.5 G5:.5 A5:2 | G5:.5 E5:.5 C5:3 | r:1 E5:.5 G5:.5 E5:1 D5:1 | D5:1 E5:.5 D5:.5 B4:2'
    ), 74)
    return song


def walk(song, bar, name, following, tones, velocity=78):
    """One bar of walking bass that leans into the next root by a semitone."""
    root, third, fifth = (pitch(key) for key in tones[name])
    target = pitch(tones[following][0])
    approach = target + (1 if song.random.random() < 0.5 else -1)
    middle = [third, fifth] if song.random.random() < 0.6 else [fifth, root + 12]
    for beat, key in enumerate([root, *middle, approach]):
        song.note('bass', bar * 4 + beat, 0.92, key, velocity + (5 if beat % 2 == 0 else 0))


def lobby():
    """Waiting for a table: a small swing band, shamisen taking the head."""
    song = Song(bpm=138, bars=36, swing=0.14, seed=22)
    song.part('bass', -28, reverb=20)
    song.part('epiano', -33, pan=82, reverb=45)
    song.part('shamisen', -27, pan=48, reverb=50)
    song.part('vibes', -32, pan=88, reverb=65)
    song.part('trumpet', -27.5, pan=56, reverb=75)
    song.part('drums', -34, reverb=35)

    tones = {
        'Dm': ('D2', 'F2', 'A2'), 'G': ('G2', 'B2', 'D3'), 'F': ('F2', 'A2', 'C3'),
        'Em': ('E2', 'G2', 'Bb2'), 'A': ('A2', 'C#3', 'E3'), 'Gm': ('G2', 'Bb2', 'D3'),
        'C': ('C3', 'E3', 'G3'), 'Bb': ('Bb2', 'D3', 'F3'),
    }
    voicings = {
        'Dm': 'F3 A3 C4 E4', 'G': 'F3 A3 B3 E4', 'F': 'E3 A3 C4 G4', 'Em': 'G3 Bb3 D4 E4',
        'A': 'G3 C#4 F4 Bb4', 'Gm': 'F3 Bb3 D4 A4', 'C': 'E3 Bb3 D4 A4', 'Bb': 'F3 A3 D4 G4',
    }
    head = 'Dm G Dm G F Em Dm A'.split()
    bridge = 'Gm C F Bb Em A Dm A'.split()
    form = 'Dm G Dm A'.split() + head + head + bridge + head
    comping = [((0, 1.4), (2.5, 0.4)), ((1.5, 0.4), (3, 0.9)), ((0.5, 0.4), (2, 1.2)), ((1.5, 1.6),)]
    for bar, name in enumerate(form):
        walk(song, bar, name, form[(bar + 1) % len(form)], tones)
        if bar >= 2:
            for beat, length in comping[song.random.randrange(len(comping))]:
                song.chord('epiano', bar * 4 + beat, length, voicings[name], 50)
        for beat in range(4):
            song.note('drums', bar * 4 + beat, 0.4, RIDE, 46 if beat % 2 else 38)
            song.note('drums', bar * 4 + beat, 0.4, SWIRL, 36)
            if beat % 2:
                song.note('drums', bar * 4 + beat + 0.5, 0.3, RIDE, 32)
                song.note('drums', bar * 4 + beat, 0.2, HAT, 42)
        if bar % 4 == 3:
            song.note('drums', bar * 4 + 3.5, 0.3, SNARE, 44)
    first = (
        'r:.5 A4:.5 C5:.5 D5:1! C5:.5 A4:1 | r:1 G4:.5 A4:1.5 r:1 | r:.5 A4:.5 C5:.5 D5:1! F5:.5 D5:1 | r:4 |'
        'r:.5 C5:.5 D5:.5 F5:1! D5:.5 C5:1 | D5:.5 C5:.5 A4:1 G4:1 r:1 | r:.5 A4:.5 G4:.5 A4:.5 D4:2 | r:4'
    )
    song.line('shamisen', 4, first, 82)
    song.line('shamisen', 12, first, 86)
    song.line('vibes', 7, 'r:1 D5:.5 E5:.5 A5:1 E5:1', 58)
    song.line('vibes', 11, 'r:1 E5:.5 C#5:.5 Bb4:1 A4:1', 58)
    song.line('vibes', 15, 'r:.5 B4:.5 D5:.5 E5:.5 A5:2', 60)
    song.line('vibes', 19, 'r:1 Bb4:.5 C#5:.5 E5:1 G5:1', 60)
    song.line('trumpet', 20, (
        'r:1 D5:1 F5:.5 D5:1.5 | E5:1.5 D5:.5 C5:2 | r:1 A4:.5 C5:1 A4:.5 G4:1 | F4:3 r:1 |'
        'r:1 G4:.5 Bb4:1 D5:.5 E5:1 | C#5:1.5 Bb4:.5 A4:2 | r:.5 F4:.5 G4:.5 A4:1.5 D5:1 | E5:2 r:2'
    ), 68)
    song.line('shamisen', 28, first, 86)
    song.line('vibes', 31, 'r:1 D5:.5 E5:.5 A5:1 E5:1', 60)
    song.line('vibes', 35, 'r:.5 A4:.5 C#5:.5 E5:.5 G5:1 E5:1', 60)
    return song


def tutorial():
    """Light and bouncing, with room to read over it."""
    song = Song(bpm=118, bars=30, swing=0.06, seed=33)
    song.part('pizzicato', -32, pan=58, reverb=45)
    song.part('marimba', -32, pan=86, reverb=45)
    song.part('koto', -26, pan=46, reverb=55)
    song.part('vibes', -30, pan=74, reverb=70)
    song.part('bass', -31, reverb=20)
    song.part('drums', -37, reverb=35)

    chords = {
        'C': ('C3', 'E4 G4 C5'), 'Am': ('A2', 'E4 A4 C5'), 'F': ('F2', 'F4 A4 C5'),
        'G': ('G2', 'D4 G4 B4'), 'Em': ('E2', 'E4 G4 B4'), 'Dm': ('D3', 'F4 A4 D5'),
    }
    verse = 'C Am F G C Em F G'.split()
    middle = 'F G Em Am Dm G C C'.split()
    form = 'C F'.split() + verse + verse[:7] + ['C'] + middle + 'F G Dm G'.split()
    for bar, name in enumerate(form):
        root, voicing = chords[name]
        keys = voicing.split()
        song.note('bass', bar * 4, 0.7, root, 70)
        song.note('bass', bar * 4 + 2, 0.7, pitch(root) + (7 if pitch(root) < 45 else -5), 62)
        for beat in (0.5, 1.5, 2.5, 3.5):
            song.chord('pizzicato', bar * 4 + beat, 0.3, ' '.join(keys[:2]), 54)
        if bar >= 2:
            for step, index in enumerate((0, 2, 1, 2, 0, 2, 1, 2)):
                if step not in (3, 7) or bar % 2:
                    song.note('marimba', bar * 4 + step * 0.5, 0.4, keys[index], 50 if step % 4 == 0 else 40)
        for step in range(8):
            song.note('drums', bar * 4 + step * 0.5, 0.2, SHAKER, 38 if step % 2 else 26)
        song.note('drums', bar * 4 + 1, 0.2, WOOD_HIGH, 44)
        song.note('drums', bar * 4 + 3, 0.2, WOOD_LOW, 44)
    tune = (
        'E5:.5 G5:.5 A5:1! G5:.5 E5:.5 D5:1 | C5:.5 D5:.5 E5:1 A4:2 | r:.5 A4:.5 C5:.5 D5:.5 E5:1 D5:1 | D5:3 r:1 |'
        'E5:.5 G5:.5 A5:1! G5:.5 E5:.5 D5:1 | E5:.5 D5:.5 B4:1 G4:2 | r:.5 A4:.5 C5:.5 D5:.5 E5:1 C5:1 |'
    )
    song.line('koto', 2, tune + 'D5:3 r:1', 78)
    song.line('koto', 10, tune + 'C5:3 r:1', 80)
    song.line('vibes', 5, 'r:1 G5:.5 A5:.5 B5:1 r:1', 52)
    song.line('vibes', 9, 'r:1 B5:.5 A5:.5 G5:1 r:1', 52)
    song.line('vibes', 17, 'r:1 E5:.5 G5:.5 C6:1 r:1', 52)
    song.line('vibes', 18, (
        'A5:1.5 G5:.5 E5:1 C5:1 | D5:3 r:1 | G5:1.5 E5:.5 D5:1 B4:1 | C5:3 r:1 |'
        'D5:1 E5:.5 F5:.5 A5:2 | G5:1 E5:1 D5:2 | C5:4 | r:4'
    ), 60)
    song.line('koto', 24, 'r:.5 C5:.5 D5:.5 E5:.5 G5:2 | r:.5 E5:.5 D5:.5 C5:.5 G4:2', 74)
    song.line('koto', 26, (
        'r:.5 A4:.5 C5:.5 D5:.5 E5:1 C5:1 | D5:.5 E5:.5 D5:.5 B4:.5 G4:2 | r:.5 A4:.5 C5:.5 D5:.5 F5:1 E5:1 | D5:3 r:1'
    ), 76)
    return song


def match(reach=False):
    """At the table: a low pulse in the miyako-bushi scale, sparse enough to think over."""
    song = Song(bpm=117 if reach else 108, bars=44, seed=44)
    song.part('strings', -33, pan=64, reverb=85)
    song.part('bass', -30, reverb=25)
    song.part('koto', -29, pan=44, reverb=65)
    song.part('shamisen', -30, pan=86, reverb=60)
    song.part('shakuhachi', -30, pan=72, reverb=100)
    song.part('taiko', -31, pan=60, reverb=70)
    song.part('drums', -38, reverb=40)

    chords = {
        'Dm': ('D2', 'D3 A3 D4', 'D4 A4 D5 Eb5'),
        'Eb': ('Eb2', 'Eb3 Bb3 D4', 'Eb4 Bb4 D5 G5'),
        'Gm': ('G2', 'D3 G3 Bb3', 'D4 G4 Bb4 D5'),
        'Bb': ('Bb2', 'D3 F3 Bb3', 'D4 F4 Bb4 D5'),
        'A': ('A2', 'E3 A3 D4', 'D4 A4 Bb4 D5'),
    }
    leading = {'Dm': 'Eb2', 'Eb': 'D2', 'Gm': 'A2', 'Bb': 'A2', 'A': 'Bb2'}
    section_a = 'Dm Dm Eb Dm Gm Gm Eb A'.split()
    section_b = 'Gm Gm Dm Dm Bb Eb A A'.split()
    form = ['Dm'] * 4 + section_a + section_b + ['Dm', 'Dm', 'Eb', 'Eb', 'Gm', 'Gm', 'A', 'A'] \
        + section_a + section_b[:4] + ['Eb', 'A', 'Dm', 'Dm']
    for bar, name in enumerate(form):
        root, pad, run = chords[name]
        keys = run.split()
        quiet = 20 <= bar < 28
        if bar % 2 == 0 or form[bar - 1] != name:
            length = 7.8 if bar + 1 < len(form) and form[bar + 1] == name and bar % 2 == 0 else 3.9
            song.chord('strings', bar * 4, length, pad, 50)
        # The bass carries the pulse. It steps into a new root from the next note of the scale.
        fifth = pitch(root) + (7 if name != 'A' else -5)
        following = form[(bar + 1) % len(form)]
        song.note('bass', bar * 4, 1.3, root, 78)
        if quiet:
            song.note('bass', bar * 4 + 2, 1.8, fifth, 60)
        else:
            song.note('bass', bar * 4 + 1.5, 0.4, root, 58)
            song.note('bass', bar * 4 + 2, 0.9, fifth, 70)
            song.note('bass', bar * 4 + 3, 0.45, root, 64)
            song.note('bass', bar * 4 + 3.5, 0.45, fifth if following == name else leading[following], 56)
            song.note('drums', bar * 4 + 3, 0.2, WOOD_LOW, 36)
        if not quiet and bar >= 2:
            song.note('taiko', bar * 4, 1.5, 'D3', 62)
            if bar % 2:
                song.note('taiko', bar * 4 + 2.75, 0.5, 'A3', 38)
                song.note('taiko', bar * 4 + 3.25, 0.7, 'D3', 46)
        # A figure of five against the four beats keeps the loop from settling into a jingle.
        figure = (0, 1, 2, 1, 3) if bar >= 4 else (0, 1, 2)
        spacing = 1.0 if quiet or bar < 4 else 0.75
        for step, index in enumerate(figure):
            if step * spacing < 4:
                song.note('koto', bar * 4 + step * spacing, 1.6, keys[index], 56 if step == 0 else 44)
    quiet_line = (
        'D5:3 Eb5:1 | D5:4 | r:2 Bb4:1 D5:1 | Eb5:4 | D5:2 Bb4:2 | G4:4 | r:1 A4:1 Bb4:1 G4:1 | A4:4'
    )
    if reach:
        song.line('shakuhachi', 20, quiet_line, 58)
        battle(song, form)
        return song
    song.line('shakuhachi', 4, (
        'r:2 A4:1 Bb4:1 | A4:3 r:1 | r:1 G4:.5 A4:.5 Bb4:1 D5:1 | A4:4 | r:2 D5:1 Eb5:1 | D5:2 Bb4:1 A4:1 | G4:3 A4:1 | A4:3 r:1'
    ), 62)
    song.line('shamisen', 12, (
        'D5:.75 Bb4:.75 A4:.5 G4:2 | r:4 | A4:.75 Bb4:.75 A4:.5 D4:2 | r:2 D4:.5 G4:.5 A4:1 |'
        'Bb4:.75 D5:.75 Bb4:.5 A4:2 | r:4 | G4:.75 A4:.75 Bb4:.5 A4:2 | r:4'
    ), 66)
    song.line('shakuhachi', 20, quiet_line, 58)
    song.line('shakuhachi', 30, 'r:1 G4:.5 A4:.5 Bb4:1 D5:1 | A4:4 | r:2 D5:1 Eb5:1 | D5:2 Bb4:1 A4:1 | G4:3 A4:1 | A4:3 r:1', 62)
    song.line('shamisen', 36, (
        'D5:.75 Bb4:.75 A4:.5 G4:2 | r:4 | A4:.75 Bb4:.75 A4:.5 D4:2 | r:4 | Bb4:.75 A4:.75 G4:.5 Eb4:2 | r:2 G4:1 A4:1'
    ), 64)
    return song


def battle(song, form):
    """What turns the match into its last stand: a theme on horns, over marching cellos and big drums."""
    song.part('tremolo', -34, pan=50, reverb=70)
    song.part('cellos', -28, pan=78, reverb=45)
    song.part('horns', -24.5, pan=58, reverb=80)
    song.part('low-brass', -30, pan=70, reverb=70)
    song.part('choir', -32, pan=64, reverb=100)
    song.part('timpani', -30, pan=54, reverb=80)

    # Root, fifth and the note a brass player leans on, low enough to stay under the theme.
    roots = {'Dm': 'D2 A2 D3', 'Eb': 'Eb2 Bb2 Eb3', 'Gm': 'G2 D3 G3', 'Bb': 'Bb1 F2 Bb2', 'A': 'A1 E2 A2'}
    voices = {'Dm': 'D4 A4', 'Eb': 'Eb4 Bb4', 'Gm': 'D4 Bb4', 'Bb': 'F4 Bb4', 'A': 'E4 A4'}
    strings = {'Dm': 'D4', 'Eb': 'Eb4', 'Gm': 'D4', 'Bb': 'F4', 'A': 'A4'}
    strokes = 24
    for bar, name in enumerate(form):
        low, fifth, high = (pitch(key) for key in roots[name].split())
        start = bar * 4
        quiet = 20 <= bar < 28
        second = 12 <= bar < 20 or bar >= 36
        # Eighths grouped three, three and two.
        for step, key in enumerate((low, low, high, low, low, fifth, low, fifth)):
            force = 46 if quiet else 66
            song.note('cellos', start + step * 0.5, 0.36, key + (12 if low < pitch('D2') else 0),
                      force + (16 if step in (0, 3, 6) else 0), loose=0.006)
        for step in range(strokes):
            # One swell over every two bars.
            swell = 1 - abs((bar % 2 + step / strokes) - 1)
            song.note('tremolo', start + step * 4 / strokes, 0.4, strings[name], 26 + (14 if quiet else 28) * swell)
        if bar >= 12:
            song.chord('choir', start, 3.95, voices[name], 48 if quiet else 62)
        if quiet:
            continue
        if second:
            for beat, length in ((0, 1.2), (1.5, 1.2), (3, 0.8)):
                song.chord('low-brass', start + beat, length, roots[name], 74 if beat == 0 else 64)
        elif bar % 2 == 0 or form[bar - 1] != name:
            song.chord('low-brass', start, 3.8, roots[name], 66)
        drum = low if low >= pitch('D2') else low + 12
        song.note('timpani', start, 1.4, drum, 78, loose=0.006)
        song.note('timpani', start + 1.5, 1.4, drum, 62, loose=0.006)
        song.note('timpani', start + 3, 0.9, drum, 68, loose=0.006)
    # A roll climbs into every new section, and from the last bar back into the first.
    for bar in (3, 11, 19, 27, 35, 43):
        for step in range(8):
            song.note('taiko', bar * 4 + 2 + step * 0.25, 0.4, 'D3' if step % 4 == 0 else 'A3', 40 + step * 5, loose=0.006)

    first = (
        'D4:1.5! A4:.5 A4:2 | Bb4:.75 A4:.75 G4:.5 A4:2 | G4:1.5! Bb4:.5 Eb5:2 | D5:3 A4:1 |'
        'D5:1.5! Bb4:.5 G4:1 Bb4:1 | A4:.75 Bb4:.75 D5:.5 F5:2 |'
    )
    second = (
        'Bb4:1.5! A4:.5 G4:1 D5:1 | D5:.75 Eb5:.75 D5:.5 Bb4:2 | A4:1.5! Bb4:.5 A4:1 D4:1 | A4:3 r:1 |'
    )
    song.line('horns', 4, first + 'Eb5:1 D5:1 Bb4:1 G4:1 | A4:3 r:1', 80)
    close = second + 'Bb4:1.5! D5:.5 F5:2 | Eb5:1.5 D5:.5 Bb4:1 G4:1 | A4:1 Bb4:1 A4:1 G4:1 | A4:2 r:2'
    song.line('horns', 12, close, 82)
    song.line('shamisen', 12, close, 70)
    # The theme comes back with the flute above it.
    again = first + 'Eb5:1 D5:1 Bb4:1 Eb5:1 | D5:3 r:1'
    song.line('horns', 28, again, 86)
    song.line('shakuhachi', 28, again, 66, transpose=12)
    last = second + 'Bb4:1 D5:1 Eb5:2 | A4:1 Bb4:1 D5:1 Eb5:1 | D5:4 | r:4'
    song.line('horns', 36, last, 86)
    song.line('shamisen', 36, last, 72)


def match_reach():
    """The match a little faster and scored for battle, while a team is within one point of victory."""
    return match(reach=True)


def settlement():
    """Between rounds, while the scores are read: the match's scale without its pulse."""
    song = Song(bpm=84, bars=12, seed=55)
    song.part('strings', -31, pan=64, reverb=90)
    song.part('bass', -31, reverb=40)
    song.part('koto', -27, pan=46, reverb=80)
    song.part('shakuhachi', -31, pan=74, reverb=110)

    chords = {
        'Dm': ('D2', 'D3 A3 D4', 'D4 A4 D5 A4'),
        'Eb': ('Eb2', 'Eb3 Bb3 D4', 'Eb4 Bb4 D5 Bb4'),
        'Gm': ('G2', 'D3 G3 Bb3', 'D4 G4 Bb4 G4'),
        'A': ('A2', 'E3 A3 D4', 'D4 A4 Bb4 A4'),
    }
    form = 'Dm Dm Gm Gm Eb Eb Dm Dm Gm Eb A A'.split()
    for bar, name in enumerate(form):
        root, pad, run = chords[name]
        song.note('bass', bar * 4, 3.6, root, 58)
        song.chord('strings', bar * 4, 3.9, pad, 46)
        for step, key in enumerate(run.split()):
            song.note('koto', bar * 4 + step, 2.4, key, 58 if step == 0 else 44, loose=0.02)
    song.line('shakuhachi', 2, 'r:2 D5:1 Bb4:1 | A4:3 r:1 | r:4 | r:2 Bb4:1 G4:1 | A4:4', 52)
    song.line('shakuhachi', 8, 'r:1 G4:1 Bb4:2 | D5:2 Bb4:2 | A4:4', 50)
    return song


SONGS = {'home': home, 'lobby': lobby, 'tutorial': tutorial, 'match': match, 'match-reach': match_reach,
         'settlement': settlement}

if __name__ == '__main__':
    names = [name for name in sys.argv[1:] if name != '--midi'] or SONGS
    for name in names:
        song = SONGS[name]()
        if '--midi' in sys.argv:
            song.write_midi(name)
        else:
            song.render(name)
