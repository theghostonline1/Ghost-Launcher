// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Opening another app, and opening this one again after it updated itself. A title can't open another
// one while it runs, and ShadowMountPlus only puts a new app on the home screen while no title runs, so
// Ghost Launcher closes and PS5 React's relauncher (sent to the payload loader as it closes) waits for it
// to go, waits for a fresh install's tile, and opens the app.
import {BackHandler, Notifications} from '@ps5-react/core';
import {note} from './state.js';
import {launch, playLaunch} from '../../sounds.js';

const HANDOVER_MS = 650;  // the launch sound plays out first

export function launchApp(app) {
  if (!app?.titleId) return false;
  const name = app.short || app.name;
  note(`open: ${app.titleId} (${name})`);
  playLaunch(launch);
  setTimeout(() => {
    let ok = false;
    try { ok = BackHandler.exitApp({open: app.titleId}); } catch (error) { note(`open: ${error.message}`); }
    if (!ok) {
      note(`open: ${app.titleId} not handed over, closing only`);
      try { Notifications.show(`Open ${name} from the home screen`, 'Ghost Launcher'); } catch { /* a nicety */ }
    }
  }, HANDOVER_MS);
  return true;
}

/** Closes and opens the new version (after Ghost Launcher updated itself). */
export function restartSelf() {
  note('restart after self-update');
  try { BackHandler.exitApp({relaunch: true}); } catch (error) { note(`restart: ${error.message}`); }
}
