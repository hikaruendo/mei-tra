#!/usr/bin/env python3
"""The score of the game's musical cues, one MIDI track per instrument for Ableton Live.

200 BPM, so one beat is 0.3 s and the ruling of a chombo falls on beat 8 (2.4 s, chombo-cue.json).
Needs: pip install mido.  Usage: python3 score.py out.mid
"""
import sys
import mido

STEP = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
CUES = {'chombo-correct': 0, 'chombo-incorrect': 32, 'victory': 64, 'defeat': 96, 'result-neutral': 128, 'cancel': 160}
parts = {}


def pitch(name):
    sharp = {'#': 1, 'b': -1}.get(name[1], 0)
    return 12 * (int(name[-1]) + 1) + STEP[name[0]] + sharp


def note(part, beat, length, key, velocity):
    parts.setdefault(part, []).append((beat, length, pitch(key), round(velocity)))


def run(part, beat, keys, step, length, velocity, rise=0):
    for index, key in enumerate(keys.split()):
        note(part, beat + index * step, length, key, velocity + index * rise)


def fill(at):
    """Strokes that close in on each other as they swell, then a held breath before the ruling."""
    beat, gap, index = 0, 1.5, 0
    while beat < 7.2:
        note('taiko', at + beat, 0.4, 'D3' if index % 2 == 0 else 'A3', 58 + beat * 7)
        note('wood', at + beat, 0.1, 'E5', 40 + beat * 8)
        beat, gap, index = beat + gap, max(0.2, gap * 0.82), index + 1
    for step in range(28):
        note('tremolo', at + step * 0.26, 0.24, 'D4' if step < 16 else 'Eb4', 24 + step * 2.4)
    note('bass', at, 3.5, 'D2', 74)
    note('bass', at + 4, 3, 'Eb2', 84)


def chombo_correct(at):
    fill(at)
    hit = at + 8
    note('taiko', hit, 3, 'D2', 122)
    note('taiko', hit, 2, 'D3', 118)
    note('wood', hit, 0.1, 'E5', 112)
    note('bass', hit, 4, 'D2', 100)
    run('koto', hit, 'D4 F#4 A4 B4 D5 F#5 A5 D6', 0.16, 3.5, 82, 4)
    run('shamisen', hit, 'D4 A4 D5', 0.03, 2, 104)
    run('vibes', hit + 1.28, 'A5 D6', 0, 3, 72)


def chombo_incorrect(at):
    fill(at)
    hit = at + 8
    note('taiko', hit, 0.6, 'D3', 78)
    run('wood', hit, 'E5 A4', 0.35, 0.1, 96, -20)
    note('bass', hit, 0.6, 'D2', 84)
    for offset, key, velocity in ((0, 'Bb4', 88), (0.55, 'A4', 80), (1.1, 'G4', 72), (1.9, 'Eb4', 66)):
        note('koto', hit + offset, 1.2, key, velocity)
        note('marimba', hit + offset, 0.3, key[:-1] + str(int(key[-1]) - 1), velocity)


def victory(at):
    for beat, key, velocity in ((0, 'D3', 86), (0.5, 'D3', 78), (1, 'A3', 92), (2, 'D3', 92), (2.5, 'A3', 84), (3, 'A3', 92),
                                (3.5, 'D3', 98), (4, 'D2', 120), (4, 'D3', 116)):
        note('taiko', at + beat, 1.5, key, velocity)
    for beat, length, key, velocity in ((0, 0.5, 'A4', 84), (0.5, 0.5, 'B4', 86), (1, 1, 'D5', 96), (2, 0.5, 'B4', 86),
                                        (2.5, 0.5, 'D5', 90), (3, 0.5, 'E5', 94), (3.5, 0.5, 'F#5', 98), (4, 3, 'A5', 108)):
        note('shamisen', at + beat, length, key, velocity)
        note('flute', at + beat, length, key, velocity - 12)
    note('bass', at, 1.9, 'D2', 84)
    note('bass', at + 2, 1.9, 'A2', 84)
    note('bass', at + 4, 4, 'D2', 98)
    run('koto', at + 4, 'D4 F#4 A4 B4 D5 F#5 A5 D6', 0.14, 4, 76, 4)
    run('strings', at + 4, 'D4 A4 F#5', 0, 3.5, 78)


def defeat(at):
    for offset, length, key, velocity in ((0, 1.4, 'D5', 78), (1.5, 0.9, 'Bb4', 72), (2.5, 1.4, 'A4', 70), (4, 0.9, 'Eb4', 66), (5, 3.5, 'D4', 70)):
        note('flute', at + offset, length, key, velocity)
    run('koto', at, 'D3 A3 D4', 0.12, 3, 72)
    run('koto', at + 2.5, 'G3 Bb3', 0.12, 2, 62)
    run('koto', at + 5, 'D3 A3 D4', 0.16, 4, 66)
    note('bass', at, 4, 'G2', 70)
    note('bass', at + 5, 4, 'D2', 72)
    note('taiko', at + 5, 2, 'D3', 56)


def result_neutral(at):
    run('koto', at, 'A4 D5', 0.45, 2.5, 82, 6)
    run('vibes', at + 0.45, 'D5', 0, 2, 56)
    note('wood', at, 0.1, 'E5', 54)


def cancel(at):
    run('marimba', at, 'A3 D3', 0.3, 0.2, 84, -10)


for name, at in CUES.items():
    globals()[name.replace('-', '_')](at)
tracks = [mido.MidiTrack([mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(200))])]
for part, notes in parts.items():
    events = sorted((round(b * 480), kind, k, v) for beat, length, k, v in notes
                    for b, kind in ((beat, 1), (beat + length, 0)))
    track, now = mido.MidiTrack([mido.MetaMessage('track_name', name=part)]), 0
    for time, kind, key, velocity in events:
        track.append(mido.Message('note_on' if kind else 'note_off', note=key, velocity=min(127, velocity) if kind else 0, time=time - now))
        now = time
    tracks.append(track)
mido.MidiFile(type=1, ticks_per_beat=480, tracks=tracks).save(sys.argv[1])
print({part: len(notes) for part, notes in parts.items()})
