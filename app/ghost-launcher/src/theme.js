// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Colours. The chrome is the theghostonline purple; every project brings two colours (its catalog
// wash): the GPU stage's aurora, the halo behind its card, the controller's light and the brand
// pieces (mark, wordmark, tab ring) take them and fade between projects.

export const BRAND = '#8466ff';
export const BRAND_PAIR = ['#8466ff', '#5b3df0'];
export const INK = '#0d0c16';

export const LANES = {
  apps: {label: 'Apps', icon: 'grid'},
  vr: {label: 'PS VR2', icon: 'vr2'},
  online: {label: 'Online', icon: 'globe'},
};

export const rgbOf = hex => [16, 8, 0].map(shift => (parseInt(String(hex).slice(1, 7), 16) >> shift) & 255);
export const hexNum = hex => parseInt(String(hex).slice(1, 7), 16);

/** '#rrggbb' + alpha 0..1 as '#rrggbbaa'. */
export function alpha(hex, a) {
  return String(hex).slice(0, 7) + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');
}

/** Mixes '#rrggbb' toward another colour by k (0..1). */
export function mix(hex, target, k) {
  const a = rgbOf(hex), b = rgbOf(target);
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
}

/** Dark ink on a light colour, white on anything else. */
export function inkOn(hex) {
  const [r, g, b] = rgbOf(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 186 ? INK : '#ffffff';
}

/** A colour light enough to read as text or a ring on the dark backdrop. */
export function readable(hex) {
  const [r, g, b] = rgbOf(hex);
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  return l < 110 ? mix(hex, '#ffffff', 0.45) : hex;
}

/** The two colours a project lights the store with. */
export function washOf(app) {
  const wash = app?.wash;
  return Array.isArray(wash) && wash.length ? [wash[0], wash[1] || mix(wash[0], '#000000', 0.35)] : BRAND_PAIR;
}

/**
 * Six colours for the brand pieces (tab ring, mark, wordmark), starting and ending alike so a turning
 * ring has no seam: shades of the project's pair, or the house purple with nothing in focus.
 */
export function paletteFor(app) {
  if (!app) return ['#a08aff', '#8466ff', '#5b3df0', '#c04dff', '#6b4dff', '#a08aff'];
  const [a, b] = washOf(app);
  const lift = readable(a);
  return [lift, mix(a, '#ffffff', 0.45), b, mix(lift, '#ffffff', 0.7), mix(b, '#000000', 0.25), lift];
}
