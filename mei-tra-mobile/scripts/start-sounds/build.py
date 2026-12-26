#!/usr/bin/env python3
"""Writes the two sounds of the home's tassel into assets/sounds/start.

pull.mp3: the cord running over cloth. open.mp3: one stroke of hyoshigi, the wooden
clappers that open a stage. Both are computed here; no recording is used.

Needs: numpy and ffmpeg. Usage: python3 build.py
"""
import subprocess
from pathlib import Path

import numpy as np

OUT = Path(__file__).resolve().parents[2] / 'assets' / 'sounds' / 'start'
RATE = 44100
rng = np.random.default_rng(7)


def seconds(length):
    return np.arange(int(RATE * length)) / RATE


def band(signal, low, high):
    """A band-pass with soft edges, so the noise has no whistle at its limits."""
    spectrum = np.fft.rfft(signal)
    pitch = np.fft.rfftfreq(len(signal), 1 / RATE) + 1e-9
    return np.fft.irfft(spectrum / (1 + (low / pitch) ** 4) / (1 + (pitch / high) ** 4), len(signal))


def pull():
    t = seconds(0.42)
    swell = np.sin(np.pi * np.clip(t / 0.42, 0, 1) ** 0.7) ** 1.5
    # The strands of the cord catch the cloth one after another, faster as it runs.
    strands = 0.55 + 0.45 * np.sin(2 * np.pi * (38 * t + 45 * t ** 2)) ** 2
    hiss = band(rng.standard_normal(len(t)), 900, 4200)
    body = band(rng.standard_normal(len(t)), 180, 520)
    return (hiss * strands + 0.8 * body) * swell


def stroke(length, start, strength):
    t = seconds(length)
    # The partials of a short bar of hard wood, the higher ones gone first.
    wood = sum(
        level * np.sin(2 * np.pi * pitch * t) * np.exp(-t / decay)
        for pitch, level, decay in ((1040, 1, 0.055), (1093, 0.6, 0.045), (2790, 0.45, 0.02), (5200, 0.2, 0.008))
    )
    knock = band(rng.standard_normal(len(t)), 700, 6000) * np.exp(-t / 0.004)
    hit = strength * (wood + 0.8 * knock) * np.minimum(1, t / 0.0006)
    offset = int(start * RATE)
    return np.concatenate([np.zeros(offset), hit])[:len(t)]


def open_():
    t = seconds(0.6)
    dry = stroke(0.6, 0, 1) + stroke(0.6, 0.012, 0.35)
    room = rng.standard_normal(len(t)) * np.exp(-t / 0.09)
    size = 2 * len(t)
    echo = np.fft.irfft(np.fft.rfft(dry, size) * np.fft.rfft(room, size), size)[:len(t)]
    echo = band(echo, 300, 3000)
    return dry / np.abs(dry).max() + 0.16 * echo / np.abs(echo).max()


def write(name, signal, peak):
    fade = np.minimum(1, np.arange(len(signal))[::-1] / (0.03 * RATE))
    signal = signal * fade
    samples = (signal / np.abs(signal).max() * peak * 32767).astype('<i2')
    OUT.mkdir(parents=True, exist_ok=True)
    subprocess.run([
        'ffmpeg', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', '-',
        '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '128k', str(OUT / f'{name}.mp3'),
    ], input=samples.tobytes(), check=True)


if __name__ == '__main__':
    write('pull', pull(), 0.6)
    write('open', open_(), 0.8)
