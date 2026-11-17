// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Interface sounds and the controller's vibration with them (both can be turned off in Settings), and
// the background music. The WAVs are made by tools/art/gen_sounds.py, the music by gen_music.py. The
// focus tick follows the screen: higher toward the top, panned toward the side it moved to.
import {Controller, Music, Sound, focusedRect, useNavigationEvents} from '@ps5-react/core';
import focus from './assets/sounds/focus.wav';
import confirm from './assets/sounds/confirm.wav';
import back from './assets/sounds/back.wav';
import error from './assets/sounds/error.wav';
import tab from './assets/sounds/tab.wav';
import {prefs} from './src/data/state.js';

export {focus};
/** Set while a control that plays its own move sound has focus (the deck turning). */
export const quiet = {move: false};

export {default as open} from './assets/sounds/open.wav';
export {default as toggle} from './assets/sounds/toggle.wav';
export {default as modal} from './assets/sounds/modal.wav';
export {default as close} from './assets/sounds/close.wav';
export {default as start} from './assets/sounds/start.wav';
export {default as done} from './assets/sounds/done.wav';
export {default as notify} from './assets/sounds/notify.wav';
export {default as tick} from './assets/sounds/tick.wav';
export {default as launch} from './assets/sounds/launch.wav';
export {default as welcome} from './assets/sounds/welcome.wav';

const PAN = {l1: -0.45, l2: -0.45, r1: 0.45, r2: 0.45};
export const MUSIC = '/app0/data/music/launcher.ogg';

export function buzz(strength, ms) {
  if (!prefs.vibration) return;
  try { Controller.vibrate(strength, ms); } catch { /* vibration is a nicety */ }
}

/** Plays an interface sound if sounds are on. */
export function play(sound, options) {
  if (prefs.sounds) Sound.play(sound, options);
}

function placed() {
  const r = focusedRect();
  if (!r) return {};
  const x = (r.x + r.width / 2) / 1920, y = (r.y + r.height / 2) / 1080;
  return {pan: Math.max(-0.5, Math.min(0.5, (x - 0.5) * 1.1)), pitch: 1.07 - 0.14 * Math.max(0, Math.min(1, y))};
}

/** A tick on a move, a knock at a wall, a firmer press on Cross, a step down on Back. */
export function useFeedback() {
  useNavigationEvents(event => {
    const sounds = prefs.sounds;
    if (event.type === 'move') {
      if (quiet.move) return;
      if (sounds) Sound.play(focus, placed());
      buzz(0.14, 12);
    } else if (event.type === 'blocked') {
      if (sounds) Sound.play(error, {volume: 0.6});
      buzz(0.3, 18);
      setTimeout(() => buzz(0.3, 18), 70);
    } else if (event.type === 'press') {
      if (sounds) Sound.play(event.handled ? confirm : error);
      buzz(event.handled ? 0.42 : 0.3, event.handled ? 30 : 20);
    } else if (event.handled && event.type === 'back') {
      if (sounds) Sound.play(back);
      buzz(0.24, 18);
    } else if (event.handled && event.action in PAN) {
      if (sounds) Sound.play(tab, {pan: PAN[event.action]});
      buzz(0.2, 14);
    }
  });
}

/** The launch: the rising sound and a vibration that grows with it. */
export function playLaunch(sound) {
  if (prefs.sounds) Sound.play(sound);
  [0.15, 0.3, 0.5, 0.75].forEach((strength, i) => setTimeout(() => buzz(strength, 90), i * 120));
}

export function startMusic() {
  if (!prefs.music) return;
  try { Music.play(MUSIC, {volume: prefs.musicVolume, fadeMs: 2200}); } catch { /* no audio output */ }
}
export function stopMusic() { try { Music.stop(800); } catch { /* none */ } }
export function setMusicVolume(volume) { try { Music.setVolume(volume, 250); } catch { /* none */ } }
export function duckMusic() { try { Music.duck(-7, 2400); } catch { /* none */ } }
