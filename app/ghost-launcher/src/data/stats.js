// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// The anonymous install count: one ping when an app is installed, with a random id made on this
// console, the app, its version and the firmware. No account, no console id. Counted by the launcher
// hub (deploy/launcher_hub.py /api/stat) into Most installed and Trending. Off in Settings.
import {DeviceInfo} from '@ps5-react/core';
import {isDevCatalog} from './catalog.js';
import {request} from './net.js';
import {installId, note, prefs} from './state.js';

const STAT_URL = 'https://theghostonline.dev/launcher/api/stat';

function firmware() {
  try { return (/^\d{1,2}\.\d{2}$/.exec(String(DeviceInfo.get()?.firmware || '')) || [''])[0]; } catch { return ''; }
}

/** Fire and forget: a failed ping never gets in the way of an install. */
export function countInstall(app, tag) {
  if (!prefs.stats || !app?.id || isDevCatalog()) return;
  const body = JSON.stringify({install: installId(), app: app.id, version: String(tag || '').slice(0, 40), fw: firmware(), event: 'install'});
  request(STAT_URL, {method: 'POST', body, headers: {'Content-Type': 'application/json'}, maxBytes: 4096}, 10000)
    .catch(error => note(`stats: ${error.message}`));
}
