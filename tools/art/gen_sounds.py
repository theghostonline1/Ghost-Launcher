#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 theghostonline
"""Synthesise Ghost Launcher's interface sounds (48 kHz, 16-bit, mono WAV) into app/ghost-launcher/assets/sounds.

Everything is made here from sine partials and filtered noise, so the set carries no third-party
licence. Ghost Launcher's instrument is a soft felt-mallet marimba bar (partials near 1 : 3.9 : 9.2, the
tuned bar's, not a tine's or a bell's) in a warm small room, tuned to D major with an added ninth
(D, F#, A, E): open and welcoming. It is Ghost VR's sibling (a struck bar, a room) without its tine
or its fifths, and it borrows nothing from other stores' sets.

The focus tick, heard most, is the quietest and shortest; the app bends its pitch by row and pans it
by column. Tabs are two quick strokes, pages open on a three-note grace, Back steps down, a refusal
is a muted low knock, a finished install climbs the chord over a soft bloom.

  tools/.venv/bin/python tools/art/gen_sounds.py
"""
from pathlib import Path
import wave

import numpy as np

RATE = 48000
OUT = Path(__file__).resolve().parents[2] / "app" / "ghost-launcher" / "assets" / "sounds"

D4, D5, FS5, A5, D6, E6, FS6, A6 = 293.66, 587.33, 739.99, 880.00, 1174.66, 1318.51, 1479.98, 1760.00
# A tuned marimba bar: (ratio, level, decay factor against the fundamental's).
BAR = ((1.0, 1.0, 1.0), (3.93, 0.30, 0.30), (9.25, 0.07, 0.12))
SOFT_BAR = ((1.0, 1.0, 1.0), (3.93, 0.16, 0.26))


def t_axis(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def strike(seconds, freq, start=0.0, gain=1.0, decay=0.12, partials=BAR, bend=0.0, bend_time=0.02, attack=0.0018):
    """One bar struck at `start`: partials dying at their own rates, a pitch that settles from
    freq*(1+bend) to freq with time constant bend_time."""
    t = t_axis(seconds)
    u = np.clip(t - start, 0, None)
    on = t >= start
    cycles = freq * u + freq * bend * bend_time * (1 - np.exp(-u / bend_time))
    env = np.minimum(1.0, u / attack)
    out = np.zeros_like(t)
    for ratio, level, factor in partials:
        out += level * np.exp(-u / (decay * factor)) * np.sin(2 * np.pi * ratio * cycles)
    return gain * env * out * on


def mallet(seconds, start=0.0, gain=0.3, cutoff=2400.0, length=0.006, seed=7):
    """The felt meeting the bar: a few milliseconds of low-passed noise."""
    t = t_axis(seconds)
    rng = np.random.default_rng(seed)
    n0, n = int(start * RATE), int(length * RATE)
    noise = rng.uniform(-1, 1, n)
    alpha = 1 - np.exp(-2 * np.pi * cutoff / RATE)
    y = np.zeros(n)
    acc = 0.0
    for i in range(n):
        acc += alpha * (noise[i] - acc)
        y[i] = acc
    y *= np.linspace(1, 0, n) * 3.0
    out = np.zeros_like(t)
    end = min(len(t), n0 + n)
    out[n0:end] = gain * y[:end - n0]
    return out


def bloom(seconds, freqs, start=0.0, gain=0.3, rise=0.08, decay=0.5, detune=0.0025):
    """Sustained partials swelling in and away: the soft chord under a finished job."""
    t = t_axis(seconds)
    u = np.clip(t - start, 0, None)
    env = (1 - np.exp(-u / rise)) * np.exp(-u / decay) * (t >= start)
    out = np.zeros_like(t)
    for f in freqs:
        out += np.sin(2 * np.pi * f * u) + 0.5 * np.sin(2 * np.pi * f * (1 + detune) * u)
    return gain * env * out / max(1, len(freqs))


def sub(seconds, f0, f1, start=0.0, length=0.8, gain=0.5):
    t = t_axis(seconds)
    u = np.clip((t - start) / length, 0, 1)
    ratio = f1 / f0
    cycles = f0 * length * (ratio ** u - 1) / np.log(ratio)
    return gain * np.sin(np.pi * u) ** 2 * np.sin(2 * np.pi * cycles) * ((t >= start) & (t <= start + length))


def room(data, echoes, damp=0.28):
    """Early reflections ((ms, level), ...) through a gentle low-pass."""
    wet = np.zeros_like(data)
    for ms, level in echoes:
        d = int(ms * RATE / 1000)
        wet[d:] += level * data[:-d]
    out = np.zeros_like(wet)
    acc = 0.0
    for i, v in enumerate(wet):
        acc += damp * (v - acc)
        out[i] = acc
    return data + out


WARM = ((9, 0.18), (14, 0.14), (23, 0.10), (37, 0.06), (53, 0.04))
HALL = ((21, 0.30), (34, 0.26), (55, 0.22), (83, 0.18), (121, 0.14), (173, 0.10), (239, 0.07), (317, 0.05))


def render(name, seconds, parts, peak_db, space=None):
    data = np.sum(parts, axis=0)
    if space:
        data = room(data, space)
    fade = int(0.006 * RATE)
    data[-fade:] *= np.linspace(1, 0, fade)
    data *= 10 ** (peak_db / 20) / max(1e-9, np.max(np.abs(data)))
    OUT.mkdir(parents=True, exist_ok=True)
    with wave.open(str(OUT / f"{name}.wav"), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes((np.clip(data, -1, 1) * 32767).astype("<i2").tobytes())
    rms = 20 * np.log10(np.sqrt(np.mean(data ** 2)) + 1e-12)
    print(f"  {name:8s} {seconds * 1000:5.0f} ms  peak {peak_db:+.0f} dB  rms {rms:+.1f} dB")


def main():
    print("sounds ->", OUT)
    s = 0.040
    render("focus", s, [strike(s, 1240, decay=0.0075, partials=SOFT_BAR, bend=0.06, bend_time=0.004), mallet(s, gain=0.22, cutoff=3200, length=0.003)], -26)
    s = 0.11
    render("tab", s, [strike(s, FS5, 0, 0.8, 0.028, SOFT_BAR), strike(s, A5, 0.034, 1.0, 0.03, SOFT_BAR),
                      mallet(s, 0, 0.25), mallet(s, 0.034, 0.25, seed=8)], -21, WARM)
    s = 0.24
    render("open", s, [strike(s, D5, 0, 0.55, 0.05), strike(s, FS5, 0.022, 0.7, 0.05), strike(s, A5, 0.044, 1.0, 0.07),
                       mallet(s, 0, 0.18), mallet(s, 0.044, 0.22, seed=9)], -18, WARM)
    s = 0.17
    render("back", s, [strike(s, A5, 0, 0.75, 0.035, SOFT_BAR), strike(s, FS5, 0.03, 1.0, 0.05, SOFT_BAR),
                       mallet(s, 0, 0.22, cutoff=1900)], -19, WARM)
    s = 0.2
    render("confirm", s, [strike(s, A5, 0, 1.0, 0.06), strike(s, D6, 0.004, 0.35, 0.05, SOFT_BAR), mallet(s, 0, 0.35, cutoff=2800)], -17, WARM)
    s = 0.16
    render("error", s, [strike(s, D4 * 0.94, 0, 1.0, 0.03, SOFT_BAR, bend=-0.05, bend_time=0.03),
                        strike(s, D4 * 0.89, 0.045, 0.7, 0.03, SOFT_BAR), mallet(s, 0, 0.5, cutoff=700, length=0.01)], -19, WARM)
    s = 0.07
    render("toggle", s, [strike(s, E6, 0, 1.0, 0.016, SOFT_BAR), mallet(s, 0, 0.2, cutoff=3600, length=0.003)], -23)
    s = 0.34
    render("modal", s, [strike(s, D5, 0, 0.7, 0.09), strike(s, A5, 0.012, 0.8, 0.1), bloom(s, [D5, A5], 0.0, 0.18, 0.03, 0.12)], -19, WARM)
    s = 0.2
    render("close", s, [strike(s, A5, 0, 0.7, 0.04, SOFT_BAR), strike(s, D5, 0.02, 0.9, 0.05, SOFT_BAR)], -21, WARM)
    s = 0.3
    render("start", s, [strike(s, FS5, 0, 0.6, 0.05), strike(s, A5, 0.03, 0.8, 0.06), strike(s, D6, 0.06, 1.0, 0.09),
                        mallet(s, 0, 0.18)], -18, WARM)
    s = 1.2
    render("done", s, [strike(s, D5, 0.0, 0.7, 0.28), strike(s, FS5, 0.075, 0.8, 0.3), strike(s, A5, 0.15, 0.9, 0.32),
                       strike(s, E6, 0.225, 0.85, 0.36), bloom(s, [D5, A5, E6], 0.18, 0.32, 0.12, 0.42),
                       mallet(s, 0, 0.12), mallet(s, 0.225, 0.14, seed=10)], -15, HALL)
    s = 0.6
    render("notify", s, [strike(s, A5, 0, 0.8, 0.16), strike(s, E6, 0.09, 1.0, 0.2), bloom(s, [A5, E6], 0.05, 0.16, 0.05, 0.25)], -18, HALL)
    s = 0.05
    render("tick", s, [strike(s, D6, 0, 1.0, 0.01, SOFT_BAR), mallet(s, 0, 0.2, cutoff=3400, length=0.003)], -22)
    s = 1.5
    render("launch", s, [sub(s, 44, 92, 0, 0.9, 0.5)] + [strike(s, f, 0.42 + 0.05 * i, 0.55 + 0.1 * i, 0.3)
                         for i, f in enumerate((D5, FS5, A5, D6, E6, FS6))] +
           [bloom(s, [D5, FS5, A5, E6], 0.6, 0.45, 0.05, 0.45)], -14, HALL)
    s = 1.6
    render("welcome", s, [bloom(s, [D4, A5 / 2, FS5, E6 / 2], 0.0, 0.5, 0.35, 0.7, detune=0.004),
                          strike(s, A5, 0.32, 0.35, 0.4), strike(s, E6, 0.44, 0.3, 0.45)], -20, HALL)


if __name__ == "__main__":
    main()
