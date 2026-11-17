// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// The store lit by the project in focus. On the GPU stage (PS5 React's stage_fx): its backdrop art
// drifting behind everything, an aurora in its two colours, a halo gliding behind whichever card has
// focus, a light sweep when focus settles, sparks when an install finishes, a frosted copy of the page
// behind dialogs. The controller's light bar takes the same colour. Without the stage (it failed to
// start), a software backdrop with two soft glows stands in.
import {memo, useEffect, useRef, useSyncExternalStore} from 'react';
import {View, Controller, Stage, focusedRect, motion} from '@ps5-react/core';
import {heroPathOf} from '../data/catalog.js';
import {prefs} from '../data/state.js';
import {BRAND_PAIR, hexNum, mix, washOf, INK} from '../theme.js';
import {focusedKey} from './focus.jsx';
import {px} from './kit.jsx';

function createStore(initial) {
  let value = initial;
  const listeners = new Set();
  return {
    get: () => value,
    set(next) { value = next; for (const listener of listeners) listener(); },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
}

/** {app, mood, step}: the project lighting the store and how its art is shown. */
export const ambient = createStore({app: null, mood: 'browse', step: 0});

const MOODS = {
  hero: {blur: 0.42, dim: 0.34, aurora: 0.5},     // Discover's stage: the art reads as art
  browse: {blur: 1, dim: 0.5, aurora: 0.62},      // shelves and grids: a colour field
  page: {blur: 0.22, dim: 0.42, aurora: 0.38},    // a project's own page
  calm: {blur: 1, dim: 0.62, aurora: 0.42},       // settings, library lists
};

let stageOn = null;
export const hasStage = () => {
  if (stageOn === null) { try { stageOn = Stage.available(); } catch { stageOn = false; } }
  return stageOn;
};

/** Lights the store for a project (or the house purple with null). */
export function lightFor(app, mood = ambient.get().mood) {
  const current = ambient.get();
  if (current.app?.id === app?.id && current.mood === mood) return;
  ambient.set({app, mood, step: current.step + 1});
  const [a, b] = app ? washOf(app) : BRAND_PAIR;
  const look = MOODS[mood] || MOODS.browse;
  if (hasStage()) {
    Stage.setTint(a, b, {aurora: look.aurora});
    Stage.setBase(INK, mix(a, INK, 0.86));
    Stage.setArt(app ? heroPathOf(app) : null, {fadeMs: 650, blur: look.blur, dim: look.dim});
  }
  if (prefs.lightBar && app) {
    try { Controller.setLightBar(a); } catch { /* a nicety */ }
  }
}

export function setMood(mood) {
  const {app} = ambient.get();
  lightFor(app, mood);
}

// --- the halo follows the focused card --------------------------------------------------------

// focusKey -> {color, radius}: cards say what their halo looks like.
const halos = new Map();
export function registerHalo(key, color, radius = 18) {
  halos.set(key, {color, radius});
  return () => { if (halos.get(key)?.color === color) halos.delete(key); };
}

/** One loop in the shell: the halo glides to the focused card, a light sweeps it when focus settles. */
export function HaloFollower() {
  const last = useRef({key: null, rect: '', since: 0, swept: false});
  useEffect(() => {
    if (!hasStage()) return undefined;
    Stage.setMotion(prefs.motion);
    const id = setInterval(() => {
      const key = focusedKey();
      const look = key ? halos.get(key) : null;
      const state = last.current;
      if (!look) {
        if (state.key) { Stage.halo(); state.key = null; state.rect = ''; }
        return;
      }
      const r = focusedRect();
      if (!r) return;
      const rect = `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}`;
      const now = Date.now();
      if (key !== state.key || rect !== state.rect) {
        Stage.halo({x: r.x, y: r.y, w: r.width, h: r.height}, {radius: px(look.radius), color: hexNum(look.color), strength: 0.62, spread: 30});
        if (key !== state.key) { state.since = now; state.swept = false; }
        state.key = key;
        state.rect = rect;
      } else if (!state.swept && now - state.since > 420 && prefs.motion) {
        state.swept = true;
        Stage.sweep({x: r.x, y: r.y, w: r.width, h: r.height}, {radius: px(look.radius), ms: 760});
      }
    }, 33);
    return () => clearInterval(id);
  }, []);
  return null;
}

/** Sparks from the focused element (an install finishing on its page), in a project's colour. */
export function burstHere(app) {
  if (!hasStage() || !prefs.motion) return;
  const r = focusedRect();
  const [a] = app ? washOf(app) : BRAND_PAIR;
  if (r) Stage.burst(r.x + r.width / 2, r.y + r.height / 2, hexNum(a));
  else Stage.burst(960, 540, hexNum(a));
}

export function frost(on) {
  if (hasStage()) Stage.frost(on);
}

// --- without the stage ---------------------------------------------------------------------------

const glow = (hex, strength) => ({type: 'radial', stops: [
  {color: `${hex}${Math.round(strength * 255).toString(16).padStart(2, '0')}`, offset: 0},
  {color: `${hex}${Math.round(strength * 0.45 * 255).toString(16).padStart(2, '0')}`, offset: 0.33},
  {color: `${hex}00`, offset: 0.7},
]});
const box = (left, top, size) => ({position: 'absolute', left: px(left), top: px(top), width: px(size), height: px(size)});
const GLIDE = {type: 'spring', stiffness: 60, damping: 18};

/** Always under the screens: on the stage only a soft shade for the text; without it, the glows. */
export const Backdrop = memo(function Backdrop() {
  const {app, step} = useSyncExternalStore(ambient.subscribe, ambient.get);
  if (hasStage()) {
    return (
      <View className="absolute inset-0" pointerEvents="none">
        <View className="absolute left-0 top-0 bottom-0 w-[720px] bg-gradient-to-r from-ink/55 to-transparent" />
        <View className="absolute left-0 right-0 bottom-0 h-[120px] bg-gradient-to-t from-ink/80 to-transparent" />
      </View>
    );
  }
  const [a, b] = app ? washOf(app) : BRAND_PAIR;
  const nudge = step % 2 ? 1 : -1;
  return (
    <View className="absolute inset-0 bg-ink overflow-hidden" pointerEvents="none">
      <motion.View style={{...box(520, -560, 1200), backgroundGradient: glow(a, 0.5)}}
        initial={false} animate={{x: prefs.motion ? nudge * 18 : 0, y: prefs.motion ? -nudge * 10 : 0}} transition={GLIDE} />
      <motion.View style={{...box(-460, 240, 1100), backgroundGradient: glow(b, 0.38)}}
        initial={false} animate={{x: prefs.motion ? -nudge * 16 : 0, y: prefs.motion ? nudge * 12 : 0}} transition={GLIDE} />
      <View className="absolute left-0 right-0 bottom-0 h-[120px] bg-gradient-to-t from-ink/80 to-transparent" />
    </View>
  );
});
