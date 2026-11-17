#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 theghostonline
"""Compose Ghost Launcher's background music: seamless loops in D major, the key of the interface sounds.

Made here from sines and noise (no samples, no third-party licence). Each candidate is 24 bars at
72 bpm (80 s): warm pads through D, Bm, G, A, Em, A with an added ninth or eleventh, a soft bass,
a sparse marimba line from the same bar as the interface sounds, a high shimmer and a long room.
The end is folded onto the start, so the loop has no seam.

  tools/.venv/bin/python tools/art/gen_music.py [lounge|night|glow ...]

Writes tools/art/out/music-<name>.wav and .ogg (oggenc -q 5, 48 kHz stereo); the chosen one is
copied to app/ghost-launcher/data/music/launcher.ogg.
"""
from pathlib import Path
import shutil
import subprocess
import sys
import wave

import numpy as np

RATE = 48000
BPM = 72
BEAT = 60 / BPM
BAR = 4 * BEAT
BARS = 24
LOOP = BARS * BAR
TAIL = 6.0
ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / "out"
APP_MUSIC = ROOT / "app" / "ghost-launcher" / "data" / "music"


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


# (bass, chord tones) as MIDI notes. D2=38, B1=35, G1=31, A1=33, E2=40.
CHORDS = [
    (38, [62, 66, 69, 76]),      # Dadd9: D4 F#4 A4 E5
    (35, [62, 66, 69, 73]),      # Bm add11-ish: D4 F#4 A4 C#5
    (31, [59, 62, 66, 69]),      # Gmaj7: B3 D4 F#4 A4
    (33, [61, 64, 69, 71]),      # Asus2/add: C#4 E4 A4 B4
    (40, [59, 62, 67, 71]),      # Em9-ish: B3 D4 G4 B4
    (33, [61, 64, 66, 69]),      # A6: C#4 E4 F#4 A4
]
CHORD_BARS = BARS // len(CHORDS)


def window(n, start, length, fade):
    """Raised-cosine window: 0 before start, 1 inside, fades of `fade` s, wrapping around the loop."""
    t = np.arange(n) / RATE
    out = np.zeros(n)
    for shift in (-LOOP, 0.0, LOOP):
        u = t - (start + shift)
        w = np.where((u >= -fade) & (u <= length + fade), 1.0, 0.0)
        rise = np.clip((u + fade) / (2 * fade), 0, 1)
        fall = np.clip((length + fade - u) / (2 * fade), 0, 1)
        out = np.maximum(out, w * np.sin(0.5 * np.pi * np.minimum(rise, fall)) ** 2)
    return out


def pad(n, brightness, register=0, lfo_s=19.0, gain=0.22, seed=1):
    t = np.arange(n) / RATE
    rng = np.random.default_rng(seed)
    out = np.zeros((2, n))
    bright = brightness * (0.75 + 0.25 * np.sin(2 * np.pi * t / lfo_s))
    for i, (_, tones) in enumerate(CHORDS):
        w = window(n, i * CHORD_BARS * BAR, CHORD_BARS * BAR, 1.6)
        for j, note in enumerate(tones):
            f = hz(note + register)
            for side, det in ((0, -0.0028), (1, 0.0031)):
                ph = rng.uniform(0, 2 * np.pi)
                vib = 0.0015 * np.sin(2 * np.pi * (0.17 + 0.03 * j) * t + ph)
                base = 2 * np.pi * f * (1 + det) * t + 2 * np.pi * f * np.cumsum(vib) / RATE
                voice = np.sin(base) + 0.42 * bright * np.sin(2 * base) + 0.16 * bright ** 2 * np.sin(3 * base)
                out[side] += gain * w * voice / len(tones)
    return out


def bass(n, gain=0.32):
    t = np.arange(n) / RATE
    out = np.zeros(n)
    for i, (root, _) in enumerate(CHORDS):
        start = i * CHORD_BARS * BAR
        w = window(n, start, CHORD_BARS * BAR, 1.2)
        f = hz(root + 12)
        out += gain * w * (np.sin(2 * np.pi * f * t) + 0.18 * np.sin(4 * np.pi * f * t))
    return np.vstack([out, out])


def marimba_note(n, start, f, gain, decay=0.45, pan=0.0):
    t = np.arange(n) / RATE
    out = np.zeros((2, n))
    for shift in (0.0, -LOOP):       # a note near the end rings on into the start
        u = t - (start + shift)
        on = u >= 0
        u = np.where(on, u, 0)
        tone = (np.sin(2 * np.pi * f * u) * np.exp(-u / decay) + 0.25 * np.sin(2 * np.pi * 3.93 * f * u) * np.exp(-u / (decay * 0.28))
                + 0.05 * np.sin(2 * np.pi * 9.25 * f * u) * np.exp(-u / (decay * 0.1)))
        env = np.minimum(1, u / 0.002) * on
        left, right = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        out[0] += gain * left * env * tone
        out[1] += gain * right * env * tone
    return out


def arpeggio(n, density, octave=12, gain=0.16, seed=4):
    rng = np.random.default_rng(seed)
    out = np.zeros((2, n))
    eighths = int(LOOP / (BEAT / 2))
    pattern = [0, 2, 1, 3, 2, 1, 3, 2]
    for k in range(eighths):
        start = k * BEAT / 2
        chord = CHORDS[int(start // (CHORD_BARS * BAR)) % len(CHORDS)][1]
        downbeat = k % 8 == 0
        if not downbeat and rng.random() > density:
            continue
        note = chord[pattern[k % 8]] + octave + (12 if rng.random() < 0.18 else 0)
        swing = 0.018 * (k % 2)
        vel = (1.0 if downbeat else 0.55 + 0.35 * rng.random())
        out += marimba_note(n, start + swing, hz(note), gain * vel, decay=0.42 + 0.2 * rng.random(), pan=0.55 * np.sin(k * 0.9))
    return out


def shimmer(n, gain=0.03, seed=9):
    t = np.arange(n) / RATE
    rng = np.random.default_rng(seed)
    out = np.zeros((2, n))
    for i, (_, tones) in enumerate(CHORDS):
        w = window(n, i * CHORD_BARS * BAR, CHORD_BARS * BAR, 2.5)
        for note in tones[1:3]:
            f = hz(note + 24)
            for side in (0, 1):
                trem = 0.5 + 0.5 * np.sin(2 * np.pi * (0.11 + 0.05 * rng.random()) * t + rng.uniform(0, 6.28))
                out[side] += gain * w * trem * np.sin(2 * np.pi * f * (1 + 0.002 * (side - 0.5)) * t)
    return out


def reverb(x, seconds=3.6, wet=0.32, seed=12):
    """A long, warm room: convolution with decaying, low-passed, decorrelated noise."""
    n_ir = int(seconds * RATE)
    rng = np.random.default_rng(seed)
    t = np.arange(n_ir) / RATE
    out = np.zeros_like(x)
    for side in (0, 1):
        noise = rng.standard_normal(n_ir) * np.exp(-t / (seconds / 6.5))
        spec = np.fft.rfft(noise)
        freqs = np.fft.rfftfreq(n_ir, 1 / RATE)
        spec *= 1 / (1 + (freqs / 4200) ** 2)
        ir = np.fft.irfft(spec, n_ir)
        ir /= np.sqrt(np.sum(ir ** 2))
        size = len(x[side]) + n_ir
        fft_n = 1 << (size - 1).bit_length()
        out[side] = np.fft.irfft(np.fft.rfft(x[side], fft_n) * np.fft.rfft(ir, fft_n), fft_n)[:len(x[side])]
    return x * (1 - wet * 0.5) + out * wet


def master(x, rms_db=-19.0, ceiling_db=-2.0):
    rms = np.sqrt(np.mean(x ** 2))
    x = x * (10 ** (rms_db / 20) / max(rms, 1e-9))
    ceiling = 10 ** (ceiling_db / 20)
    return np.tanh(x / ceiling) * ceiling


STYLES = {
    "lounge": dict(brightness=0.65, register=0, density=0.5, arp_gain=0.15, shimmer=0.025, bass=0.3, lfo=19.0),
    "night": dict(brightness=0.4, register=-12, density=0.0, arp_gain=0.0, shimmer=0.045, bass=0.38, lfo=27.0),
    "glow": dict(brightness=0.9, register=0, density=0.78, arp_gain=0.17, shimmer=0.02, bass=0.22, lfo=13.0),
}


def compose(name):
    style = STYLES[name]
    n = int((LOOP + TAIL) * RATE)
    mix = pad(n, style["brightness"], style["register"], style["lfo"]) + bass(n, style["bass"]) + shimmer(n, style["shimmer"])
    if style["density"] > 0:
        mix += arpeggio(n, style["density"], gain=style["arp_gain"])
    mix = reverb(mix)
    loop_n = int(LOOP * RATE)
    looped = mix[:, :loop_n].copy()
    looped[:, :n - loop_n] += mix[:, loop_n:]          # the tail rings on into the start
    return master(looped)


def write(name, x):
    OUT.mkdir(parents=True, exist_ok=True)
    wav = OUT / f"music-{name}.wav"
    with wave.open(str(wav), "wb") as out:
        out.setnchannels(2)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes((np.clip(x.T, -1, 1) * 32767).astype("<i2").tobytes())
    ogg = OUT / f"music-{name}.ogg"
    subprocess.run(["oggenc", "-Q", "-q", "5", "-o", str(ogg), str(wav)], check=True)
    peak = 20 * np.log10(np.max(np.abs(x)))
    rms = 20 * np.log10(np.sqrt(np.mean(x ** 2)))
    seam = np.max(np.abs(x[:, 0] - x[:, -1]))
    print(f"  {name:7s} {LOOP:.1f} s  peak {peak:+.1f} dB  rms {rms:+.1f} dB  seam jump {seam:.4f}  ogg {ogg.stat().st_size // 1024} KB")
    return ogg


def main():
    names = sys.argv[1:] or list(STYLES)
    chosen = None
    for name in names:
        ogg = write(name, compose(name))
        chosen = chosen or ogg
    APP_MUSIC.mkdir(parents=True, exist_ok=True)
    shutil.copy(chosen, APP_MUSIC / "store.ogg")
    print("app music ->", APP_MUSIC / "store.ogg", f"({chosen.name})")


if __name__ == "__main__":
    main()
