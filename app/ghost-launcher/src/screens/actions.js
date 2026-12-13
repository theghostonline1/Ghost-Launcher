// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// The main thing a project's button does, from its state: Install, Update, Open (apps), Start
// (payloads), or show the queue while it's busy. The same rule everywhere (stage, page, library).
import {Sound} from '@ps5-react/core';
import {enqueue} from '../data/jobs.js';
import {isRunning, scanConsole} from '../data/console.js';
import {startPayload} from '../data/pm.js';
import {prefs, note} from '../data/state.js';
import {launchApp} from '../data/helper.js';
import {appEvents, showToast} from '../app/events.js';
import {start as startSound} from '../../sounds.js';

export function actionFor(app, status, job) {
  if (app.hold && !status?.installed) return {kind: 'held', label: app.hold, icon: 'lock', disabled: true};
  if (job) return {kind: 'queue', label: job.state === 'running' ? 'Downloading' : 'In the queue', icon: 'download'};
  if (status?.foreign) return {kind: 'replace', label: 'Replace', icon: 'download', primary: true};
  if (!status?.installed) return {kind: 'install', label: 'Install', icon: 'download', primary: true};
  if (status.updatable && !app.hold) return {kind: 'update', label: 'Update', icon: 'refresh', primary: true};
  if (app.kind === 'payload') {
    return isRunning(app) ? {kind: 'running', label: 'Running', icon: 'check', disabled: true}
      : {kind: 'start', label: 'Start now', icon: 'power'};
  }
  if (app.self) return {kind: 'running', label: 'Up to date', icon: 'check', disabled: true};
  return {kind: 'open', label: 'Open', icon: 'play', primary: true};
}

export async function runAction(app, action) {
  try {
    switch (action.kind) {
      case 'install':
      case 'replace':
      case 'update': {
        enqueue(app, action.kind === 'replace' ? 'install' : action.kind);
        if (prefs.sounds) Sound.play(startSound);
        showToast(`${app.short || app.name}: ${action.kind === 'update' ? 'updating' : 'installing'}`);
        return true;
      }
      case 'queue':
        appEvents.emit('panel', 'downloads');
        return true;
      case 'start': {
        const parts = (await scanConsole()).apps[app.id]?.parts.filter(p => p.kind === 'payload' && p.path) || [];
        let ok = parts.length > 0;
        for (const part of parts) ok = (await startPayload(part.path)) && ok;
        showToast(ok ? `${app.short || app.name} is starting` : `${app.short || app.name} didn't start. Is Payload Manager running?`, {error: !ok});
        setTimeout(scanConsole, 2500);
        return ok;
      }
      case 'open':
        return launchApp(app);
      default:
        return false;
    }
  } catch (error) {
    note(`action ${action.kind} ${app.id}: ${error.message}`);
    showToast(error.message, {error: true});
    return false;
  }
}
