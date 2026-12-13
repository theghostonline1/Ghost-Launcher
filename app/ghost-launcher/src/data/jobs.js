// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// The queue: one job runs at a time (install, update, a chosen version, remove, roll back); the rest
// wait in order and can be moved up, moved down or cancelled. Screens read a fresh copy of every job
// on each change, so memoised rows redraw. While a job runs the console doesn't go to rest.
import {Power} from '@ps5-react/core';
import {appById} from './catalog.js';
import {scanConsole} from './console.js';
import {planJob, removeApp, rollBack, runJob} from './install.js';
import {note} from './state.js';

export const STEP_LABEL = {download: 'Download', verify: 'Verify', unpack: 'Unpack', finish: 'Finish', remove: 'Remove'};
// How much of the ring each step fills.
const WEIGHT = {download: 0.72, verify: 0.04, unpack: 0.2, finish: 0.04};

let jobs = [];
let shown = [];
let nextId = 1;
const listeners = new Set();
const emit = () => { shown = jobs.map(job => ({...job})); for (const listener of listeners) listener(); };

export const getJobs = () => shown;
export const subscribeJobs = listener => { listeners.add(listener); return () => listeners.delete(listener); };
export const activeJobs = () => shown.filter(j => j.state === 'queued' || j.state === 'running');
export const jobFor = id => shown.find(j => j.appId === id && (j.state === 'queued' || j.state === 'running')) || null;
export const lastJobFor = id => [...shown].reverse().find(j => j.appId === id) || null;

/** Queues `action` (install | update | reinstall | version | remove | rollback) for a project. */
export function enqueue(app, action, tag = null) {
  const waiting = jobs.find(j => j.appId === app.id && (j.state === 'queued' || j.state === 'running'));
  if (waiting) return waiting;
  let plan = null;
  if (action !== 'remove' && action !== 'rollback') plan = planJob(app, action, tag);
  const job = {id: nextId++, appId: app.id, name: app.short || app.name, action, tag: plan?.release.tag || tag,
    steps: plan ? plan.steps : [action === 'remove' ? 'remove' : 'finish'], step: null, progress: 0,
    received: 0, total: plan?.total || 0, written: 0, speed: 0, eta: null, state: 'queued', error: null,
    queuedAt: Date.now(), startedAt: 0, finishedAt: 0, plan};
  jobs.push(job);
  emit();
  pump();
  return job;
}

export function cancel(id) {
  const job = jobs.find(j => j.id === id);
  if (!job || job.state === 'done' || job.state === 'failed') return;
  if (job.state === 'running' && job.step === 'finish') return;   // too late to stop cleanly
  job.cancelled = true;
  job.stop?.();
  if (job.state === 'queued') { job.state = 'failed'; job.error = 'Cancelled'; job.finishedAt = Date.now(); }
  emit();
  pump();
}

/** Moves a waiting job one place earlier (-1) or later (+1). */
export function move(id, by) {
  const waiting = jobs.filter(j => j.state === 'queued');
  const index = waiting.findIndex(j => j.id === id);
  const other = waiting[index + by];
  if (index < 0 || !other) return;
  const a = jobs.indexOf(waiting[index]), b = jobs.indexOf(other);
  [jobs[a], jobs[b]] = [jobs[b], jobs[a]];
  emit();
}

export function retry(id) {
  const job = jobs.find(j => j.id === id);
  const app = job && appById(job.appId);
  if (!app || job.state !== 'failed') return null;
  jobs = jobs.filter(j => j !== job);
  return enqueue(app, job.action, job.action === 'version' ? job.tag : null);
}

export function clearFinished() {
  jobs = jobs.filter(j => j.state === 'queued' || j.state === 'running');
  emit();
}

let running = false;

async function pump() {
  if (running) return;
  const job = jobs.find(j => j.state === 'queued');
  if (!job) { try { Power.keepAwake(false); } catch { /* a nicety */ } return; }
  running = true;
  try { Power.keepAwake(true); } catch { /* a nicety */ }
  job.state = 'running';
  job.startedAt = Date.now();
  emit();
  const app = appById(job.appId);
  let smoothed = 0, lastEmit = 0;
  const report = ({step, received, total, written, speed}) => {
    if (step && step !== job.step) job.step = step;
    if (received !== undefined) job.received = received;
    if (total) job.total = total;
    if (written !== undefined) job.written = written;
    if (speed) { smoothed = smoothed ? smoothed * 0.75 + speed * 0.25 : speed; job.speed = smoothed; }
    const index = job.steps.indexOf(job.step);
    const done = job.steps.slice(0, Math.max(0, index)).reduce((n, s) => n + (WEIGHT[s] || 0), 0);
    const within = job.step === 'download' ? (job.total ? job.received / job.total : 0)
      : job.step === 'unpack' && total ? Math.min(1, (written || 0) / total) : 0.5;
    const sum = job.steps.reduce((n, s) => n + (WEIGHT[s] || 0), 0) || 1;
    job.progress = Math.min(0.999, (done + (WEIGHT[job.step] || 0) * within) / sum);
    job.eta = job.step === 'download' && job.speed > 0 ? Math.max(0, (job.total - job.received) / job.speed) : null;
    const now = Date.now();
    if (now - lastEmit > 120 || step) { lastEmit = now; emit(); }
  };
  try {
    if (!app) throw new Error('This project is no longer in the catalog');
    if (job.action === 'remove') { job.step = 'remove'; emit(); await removeApp(app); }
    else if (job.action === 'rollback') { job.step = 'finish'; emit(); rollBack(app); }
    else await runJob(job, job.plan, app, report, () => job.cancelled);
    job.state = 'done';
    job.progress = 1;
  } catch (error) {
    job.state = 'failed';
    job.error = job.cancelled ? 'Cancelled' : error?.message || String(error);
    note(`job ${job.appId} ${job.action}: ${job.error}`);
  }
  job.finishedAt = Date.now();
  job.plan = null;
  running = false;
  emit();
  try { await scanConsole(); } catch { /* the next scan catches up */ }
  pump();
}
