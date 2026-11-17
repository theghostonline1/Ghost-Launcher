// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// What a project's card, row and page say about it on this console: the corner badge (UPDATE, NEW,
// BETA, the queue's progress, a tick when installed, a lock while it's held back) and its status line.
import {View, Text} from '@ps5-react/core';
import {latestOf} from '../data/catalog.js';
import {isRunning} from '../data/console.js';
import {seenTag} from '../data/state.js';
import {INK} from '../theme.js';
import {Icon} from './kit.jsx';

const FRESH_DAYS = 10;

/** What a project's card and pages say about it on this console. */
export function badgeOf(app, status, job) {
  if (app.hold && !status?.installed) return {label: '', tone: 'soft', icon: 'lock'};
  if (job) return {label: job.state === 'running' ? `${Math.round(job.progress * 100)}%` : 'Queued', tone: 'gold', icon: 'download'};
  if (status?.updatable) return {label: 'UPDATE', tone: 'gold', icon: 'refresh'};
  const latest = latestOf(app);
  const fresh = latest && Date.now() - Date.parse(latest.date) < FRESH_DAYS * 864e5 && seenTag(app.id) !== latest.tag;
  if (fresh && !status?.installed) return {label: 'NEW', tone: 'accent'};
  if (status?.installed) return {label: '', tone: 'good', icon: 'check'};
  if (latest?.pre) return {label: 'BETA', tone: 'soft'};
  return null;
}

export function lineOf(app, status, job) {
  if (job) return job.state === 'running' ? `${STEP_WORD[job.step] || 'Working'}...` : 'Waiting in the queue';
  if (status?.updatable) return 'Update ready';
  if (app.kind === 'payload' && status?.installed) return isRunning(app) ? 'Running' : 'Installed';
  if (status?.installed) return 'Installed';
  return app.tagline ? null : '';
}
const STEP_WORD = {download: 'Downloading', verify: 'Checking', unpack: 'Unpacking', finish: 'Finishing', remove: 'Removing'};

const TONE = {gold: ['#ffcb45', INK], accent: ['#8466ff', '#ffffff'], good: ['#4cc38a', INK], soft: ['#ffffff26', '#f4f2fa']};

export function Badge({badge}) {
  if (!badge) return null;
  const [bg, ink] = TONE[badge.tone] || TONE.soft;
  if (!badge.label) {
    return (
      <View className="w-[24px] h-[24px] rounded-full items-center justify-center" style={{backgroundColor: bg}}>
        <Icon name={badge.icon || 'check'} size={14} color={ink} />
      </View>
    );
  }
  return (
    <View className="h-[24px] px-[9px] flex-row items-center gap-[5px] rounded-full" style={{backgroundColor: bg}}>
      {badge.icon ? <Icon name={badge.icon} size={12} color={ink} /> : null}
      <Text className="font-heavy text-[11px] tracking-[1.2px]" style={{color: ink}}>{badge.label}</Text>
    </View>
  );
}
