// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Release tags: v1.2.3, 1.2.3, v0.9.14-beta, 1.0.0-rc2. Numbers compare as numbers; a tag with a suffix
// comes before the same numbers without one (0.9.14-beta < 0.9.14), and suffixes compare by their
// own trailing number (beta2 < beta10).

export function parseTag(tag) {
  const m = /^v?(\d+(?:\.\d+)*)(?:[-+.]?([A-Za-z][\w.-]*))?$/.exec(String(tag || '').trim());
  if (!m) return null;
  return {nums: m[1].split('.').map(Number), pre: m[2] || ''};
}

export function compareTags(a, b) {
  const x = parseTag(a), y = parseTag(b);
  if (!x || !y) return x ? 1 : y ? -1 : 0;
  for (let i = 0; i < Math.max(x.nums.length, y.nums.length); i++) {
    const d = (x.nums[i] || 0) - (y.nums[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  const nx = Number(/(\d+)$/.exec(x.pre)?.[1] || 0), ny = Number(/(\d+)$/.exec(y.pre)?.[1] || 0);
  const wx = x.pre.replace(/\d+$/, ''), wy = y.pre.replace(/\d+$/, '');
  if (wx !== wy) return wx < wy ? -1 : 1;
  return nx === ny ? 0 : nx > ny ? 1 : -1;
}

/** Ghost Launcher's package version (param.json's XX.YYY.ZZZ) as its release: 02.000.001 is 2.0.1. Other
 * projects number their packages their own way, so this is only for the launcher's own. */
export const packageVersion = text => String(text).split('.').map(Number).join('.');

export const isNewer = (a, b) => compareTags(a, b) > 0;

/** "v0.9.14-beta" as "0.9.14 Beta", "v1.2.3" as "1.2.3". */
export function showTag(tag) {
  const p = parseTag(tag);
  if (!p) return String(tag || '');
  const word = p.pre ? ` ${p.pre.replace(/[-_.]/g, ' ').replace(/^\w/, c => c.toUpperCase())}` : '';
  return p.nums.join('.') + word;
}

/** "2 days ago" style, from an ISO date, against the console's clock. */
export function ago(iso) {
  const then = Date.parse(iso || '');
  if (!then) return '';
  const days = Math.floor((Date.now() - then) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  const months = Math.round(days / 30);
  return months < 12 ? `${months} months ago` : `${Math.round(days / 365)} years ago`;
}
