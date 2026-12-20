// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Installing, updating, rolling back and removing a project, one release asset at a time:
//
//   app      the zip's one <TID>/ folder: unpacked next to where it goes (same drive), checked
//            (eboot.bin, sce_sys/param.json with this title ID, icon0.png), opened up to 0777, then
//            swapped in entry by entry; what it replaced goes to .ghostlauncher-previous/<TID> for Roll back
//   merge    a zip laid over the app folder that owns one path in it (HL:A and RE7's pcvr/prefix): an app
//            update carries that path across, the merge only replaces it when its own hash changes
//   payload  an ELF into its Payload Manager slot (pm.js)
//
// Every download is checked against the SHA-256 in the signed catalog (natively, while it streams).
import {Archives, Downloads, FileSystem} from '@ps5-react/core';
import {DATA_DIR, note, prefs, receiptOf, setReceipt} from './state.js';
import {appFolder, isOwnName, paramOf, scanApp, titleNameOf} from './console.js';
import {latestOf} from './catalog.js';
import {appRootIn, entriesOf, homebrewOf, openUp, swapInto, trash} from './files.js';
import {autoloads, placeInSlot, removeSlot, setAutoload, slotOf} from './pm.js';
import {countInstall} from './stats.js';
import {request} from './net.js';

const DL = `${DATA_DIR}/dl`;
const STAGE = '.ghostlauncher-stage';
const PREVIOUS = '.ghostlauncher-previous';

const fail = message => { const error = new Error(message); error.user = true; throw error; };

/** What a job will fetch and do: the release, the assets it needs and the steps it shows. */
export function planJob(app, action, tag) {
  if (app.hold) fail(app.hold);
  const release = tag ? (app.releases || []).find(r => r.tag === tag) : latestOf(app);
  if (!release) fail('No release to install');
  const status = scanApp(app);
  const part = (kind, slot) => status.parts.find(p => p.kind === kind && (!slot || p.slot === slot));
  const fresh = action === 'install' || action === 'reinstall' || action === 'version';
  const assets = release.assets.filter(asset => {
    if (!asset.sha256) return false;
    if (fresh) return true;
    if (asset.install === 'app') return part('app')?.state !== 'current';
    if (asset.install === 'payload') return part('payload', asset.slot)?.state !== 'current';
    if (asset.install === 'merge') return part('merge')?.state !== 'current';
    return false;
  });
  if (!assets.length) fail('Nothing to update');
  const unpacks = assets.some(a => a.install !== 'payload');
  return {release, assets, total: assets.reduce((n, a) => n + (a.size || 0), 0),
    steps: unpacks ? ['download', 'verify', 'unpack', 'finish'] : ['download', 'verify', 'finish']};
}

/** Where a new install goes: Settings' drive, if it's there; the console's own storage otherwise. */
function installRoot() {
  const chosen = prefs.installTo || '/data/homebrew';
  try {
    FileSystem.mkdir(chosen, {recursive: true});
    return chosen;
  } catch {
    FileSystem.mkdir('/data/homebrew', {recursive: true});
    return '/data/homebrew';
  }
}

function freeSpace(path, need) {
  try {
    const {free} = FileSystem.diskUsage(path);
    if (free && free < need) fail(`Not enough space: ${Math.ceil(need / 1e9)} GB needed, ${Math.floor(free / 1e9)} GB free`);
  } catch (error) {
    if (error.user) throw error;
  }
}

// A new title's first launch makes its save-data image on the console's own storage: about 2.1 GB, whatever
// the app's size (seen on the console: 810 MB free gave createImageFile 0x80a40010 and an error dialog).
const FIRST_LAUNCH = 2.1e9;

/** Whether a job puts an app on this console that wasn't here: nothing in its folder, or another store's app on
 * its title ID. A copy put there by hand is this app already, like Ghost Launcher itself always is the
 * first time: updating it needs room for the update, not for a first launch. */
export function isNewHere(app, existing) {
  return !existing || !(receiptOf(app.id)?.tag || isOwnName(app, titleNameOf(paramOf(existing))));
}

function firstLaunchSpace(alsoHere) {
  for (const path of ['/user', '/data']) {
    try {
      const {free} = FileSystem.diskUsage(path);
      if (!free) continue;
      const need = FIRST_LAUNCH + alsoHere;
      if (free < need) fail(`Not enough space: a new app needs about ${(need / 1e9).toFixed(1)} GB free on the console's own storage to start the first time, ${(free / 1e9).toFixed(1)} GB is free`);
      return;
    } catch (error) {
      if (error.user) throw error;
    }
  }
}

/** Runs a planned job. `report({step, received, total, written, speed})` drives the screens. */
export async function runJob(job, plan, app, report, cancelled) {
  FileSystem.mkdir(DL, {recursive: true});
  const existing = app.titleId ? appFolder(app.titleId) : null;
  const home = existing ? homebrewOf(existing) : installRoot();
  const need = plan.total * 2.2 + 256e6;
  freeSpace(home, need);
  const internal = home.startsWith('/data') || home.startsWith('/user');
  if (app.kind === 'app' && plan.assets.some(a => a.install === 'app') && isNewHere(app, existing)) {
    firstLaunchSpace(internal ? need : 0);
  }

  // 1. Download (each asset checked against its SHA-256 as it streams).
  report({step: 'download', received: 0, total: plan.total});
  const files = {};
  let before = 0;
  for (const asset of plan.assets) {
    if (cancelled()) fail('Cancelled');
    const destination = `${DL}/${asset.sha256.slice(0, 16)}-${asset.name}`;
    if (FileSystem.exists(destination)) {
      let same = false;
      try { same = asset.size < 256 * 1024 * 1024 && FileSystem.sha256(destination) === asset.sha256; } catch { same = false; }
      if (!same) FileSystem.remove(destination);
    }
    if (!FileSystem.exists(destination)) {
      const task = Downloads.enqueue({url: asset.url, destination, sha256: asset.sha256, expectedBytes: asset.size, rejectHtml: true});
      job.stop = () => task.cancel();
      const off = task.subscribe(s => report({step: 'download', received: before + (s.received || 0), total: plan.total,
        speed: s.bytesPerSecond || 0, connections: s.connections || 0}));
      try { await task.done; } finally { off(); job.stop = null; }
    }
    before += asset.size || 0;
    files[asset.name] = destination;
  }
  report({step: 'verify', received: plan.total, total: plan.total});
  if (cancelled()) fail('Cancelled');

  // 2. Unpack and put in place. Nothing on the console changes before this point.
  const receipt = {...(receiptOf(app.id) || {}), assets: {...(receiptOf(app.id)?.assets || {})}};
  const appAsset = plan.assets.find(a => a.install === 'app');
  const mergeAsset = plan.assets.find(a => a.install === 'merge');
  let folder = existing;
  if (appAsset) {
    report({step: 'unpack', written: 0, total: appAsset.size});
    const staged = await unpack(files[appAsset.name], `${home}/${STAGE}`, app, appAsset, report, job);
    const root = appRootIn(staged);
    if (!root) fail('The download has no app folder in it');
    const param = paramOf(root);
    if (!param || (app.titleId && param.titleId !== app.titleId)) fail(`The download is ${param?.titleId || 'not an app'}, not ${app.titleId}`);
    for (const need of ['eboot.bin', 'sce_sys/icon0.png']) if (!FileSystem.exists(`${root}/${need}`)) fail(`The download has no ${need}`);
    openUp(root);
    report({step: 'finish'});
    folder = existing || `${home}/${app.titleId}`;
    // What a merge owns stays with the folder unless this job brings a new one.
    for (const owns of ownedPaths(app)) {
      if (!FileSystem.exists(`${root}/${owns}`) && FileSystem.exists(`${folder}/${owns}`)) {
        FileSystem.mkdir(`${root}/${owns.split('/').slice(0, -1).join('/')}`, {recursive: true});
        FileSystem.rename(`${folder}/${owns}`, `${root}/${owns}`);
      }
    }
    const backup = `${home}/${PREVIOUS}/${app.titleId}`;
    if (FileSystem.exists(backup)) trash(backup);
    swapInto(root, folder, backup);
    if (!entriesOf(backup).length) FileSystem.remove(backup);
    trash(staged);
    Object.assign(receipt, {tag: plan.release.tag, folder, contentVersion: param.contentVersion, previous: existing ? backup : null});
    receipt.assets[appAsset.name] = {sha256: appAsset.sha256};
  }
  if (mergeAsset && folder) {
    report({step: 'unpack', written: 0, total: mergeAsset.size});
    const staged = await unpack(files[mergeAsset.name], `${homebrewOf(folder)}/${STAGE}`, app, mergeAsset, report, job);
    const root = appRootIn(staged) || `${staged}/${entriesOf(staged)[0]?.name}`;
    const owns = mergeAsset.owns;
    const from = owns ? `${root}/${owns}` : root;
    if (!FileSystem.exists(from)) fail(`The download has no ${owns || 'files'} in it`);
    report({step: 'finish'});
    openUp(from);
    if (owns) {
      if (FileSystem.exists(`${folder}/${owns}`)) trash(`${folder}/${owns}`);
      FileSystem.mkdir(`${folder}/${owns.split('/').slice(0, -1).join('/')}`, {recursive: true});
      FileSystem.rename(from, `${folder}/${owns}`);
    } else {
      swapInto(from, folder, `${homebrewOf(folder)}/${PREVIOUS}/${app.titleId}`);
    }
    trash(staged);
    receipt.merge = {name: mergeAsset.name, sha256: mergeAsset.sha256};
  }
  for (const asset of plan.assets.filter(a => a.install === 'payload')) {
    report({step: 'finish'});
    const first = !slotOf(asset.slot);
    placeInSlot(asset.slot, files[asset.name], asset.name, `${app.id} ${plan.release.tag}`);
    if (first && asset.autoload === 'recommended') setAutoload(asset.slot, true);
    receipt.assets[asset.name] = {sha256: asset.sha256};
  }
  for (const path of Object.values(files)) { try { if (FileSystem.exists(path)) FileSystem.remove(path); } catch { /* a leftover download */ } }
  receipt.tag = plan.release.tag;
  const firstInstall = !receiptOf(app.id)?.tag;
  setReceipt(app.id, receipt);
  if (firstInstall) countInstall(app, plan.release.tag);
  note(`install: ${app.id} ${plan.release.tag} (${plan.assets.map(a => a.name).join(', ')})`);
  return {folder};
}

const ownedPaths = app => [...new Set((app.releases || []).flatMap(r => r.assets.filter(a => a.install === 'merge' && a.owns).map(a => a.owns)))];

async function unpack(zip, stageHome, app, asset, report, job) {
  FileSystem.mkdir(stageHome, {recursive: true});
  const destination = `${stageHome}/${app.titleId || app.id}-${Date.now()}`;
  const task = Archives.extract({sources: [zip], destination, maxBytes: Math.max(asset.size * 8, 4 * 1024 ** 3)});
  job.stop = () => task.cancel();
  const off = task.subscribe(s => report({step: 'unpack', written: s.written || 0, total: s.total || null}));
  try { await task.done; } finally { off(); job.stop = null; }
  return destination;
}

/** Puts the version before the last update back (the one swapped out into .ghostlauncher-previous). */
export function rollBack(app) {
  const folder = app.titleId ? appFolder(app.titleId) : null;
  const backup = folder ? `${homebrewOf(folder)}/${PREVIOUS}/${app.titleId}` : null;
  if (!backup || !FileSystem.exists(backup) || !entriesOf(backup).length) fail('No earlier version is kept');
  const swap = `${backup}-swap-${Date.now()}`;
  swapInto(backup, folder, swap);
  trash(backup);
  FileSystem.rename(swap, backup);
  const param = paramOf(folder);
  const receipt = receiptOf(app.id);
  // Rolling back a Replace puts the other app back: it isn't this project's any more.
  const own = isOwnName(app, titleNameOf(param));
  setReceipt(app.id, receipt && own ? {...receipt, tag: null, contentVersion: param?.contentVersion, folder} : null);
  note(`rollback: ${app.id} to ${param?.contentVersion}`);
}

export const canRollBack = app => {
  const folder = app?.titleId ? appFolder(app.titleId) : null;
  if (!folder) return false;
  const backup = `${homebrewOf(folder)}/${PREVIOUS}/${app.titleId}`;
  try { return FileSystem.exists(backup) && entriesOf(backup).length > 0; } catch { return false; }
};

// ShadowMountPlus (1.7 on) answers on this port by default; its uninstall takes the home screen tile away.
const SMP_UNINSTALL = 'http://127.0.0.1:10101/api/v1/games/uninstall';

async function removeTile(titleId) {
  try {
    const response = await request(SMP_UNINSTALL, {method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({title_id: titleId}), maxBytes: 65536}, 8000);
    note(`remove: ShadowMountPlus uninstall ${titleId}: HTTP ${response.status}`);
    return response.status === 200;
  } catch (error) {
    note(`remove: ShadowMountPlus uninstall ${titleId}: ${error.message}`);
    return false;
  }
}

/** Removes the app folder, its home screen tile, the version kept for Roll back and payload slots
 * (saved data elsewhere stays). */
export async function removeApp(app) {
  const folder = app.titleId ? appFolder(app.titleId) : null;
  if (folder) {
    await removeTile(app.titleId);
    const backup = `${homebrewOf(folder)}/${PREVIOUS}/${app.titleId}`;
    if (FileSystem.exists(folder)) trash(folder);
    if (FileSystem.exists(backup)) trash(backup);
  }
  for (const slot of new Set((app.releases || []).flatMap(r => r.assets.filter(a => a.install === 'payload').map(a => a.slot)))) {
    if (slotOf(slot)) removeSlot(slot);
  }
  setReceipt(app.id, null);
  note(`remove: ${app.id}`);
}

export {autoloads, setAutoload};
