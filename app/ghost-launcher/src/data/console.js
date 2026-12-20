// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// What's on this console, found again from disk on every scan, so installs made by hand and updates an
// app made itself (Ghost VR, LZ4, Nuvio update themselves) show as they really are.
//
//   app part      the folder ShadowMountPlus mounted (/user/app/<TID>/mount.lnk) or <root>/homebrew/<TID>;
//                 its param.json contentVersion matched to the release whose zip has the same one (the
//                 catalog read them out of every release zip); a receipt from the store settles ties
//   payload part  the Payload Manager slot's ELF: its release name (hitman-server-0.4.4.elf), or for
//                 names without a version, its SHA-256 against every release's
//   merge part    only the receipt knows (HL:A and RE7's Wine prefix)
import {FileSystem} from '@ps5-react/core';
import {appById, apps, latestOf, releasesOf, storeApp} from './catalog.js';
import {receiptOf, note} from './state.js';
import {compareTags} from './versions.js';
import {pmStatus, runningNames, slotOf} from './pm.js';

export const ROOTS = ['/data', '/mnt/ext0', '/mnt/ext1', ...Array.from({length: 8}, (_, n) => `/mnt/usb${n}`)];

const read = path => { try { return FileSystem.readFile(path); } catch { return null; } };

/** The folder an app runs from, or null. */
export function appFolder(titleId) {
  const linked = (read(`/user/app/${titleId}/mount.lnk`) || '').trim();
  for (const dir of [linked, ...ROOTS.map(root => `${root}/homebrew/${titleId}`)]) {
    if (dir.startsWith('/') && FileSystem.exists(`${dir}/sce_sys/param.json`)) return dir;
  }
  return null;
}

export function paramOf(folder) {
  try { return JSON.parse(FileSystem.readFile(`${folder}/sce_sys/param.json`)); } catch { return null; }
}

/** The name an app's param.json gives it (English first). */
export function titleNameOf(param) {
  const loc = param?.localizedParameters;
  return loc?.['en-US']?.titleName || (loc?.defaultLanguage && loc[loc.defaultLanguage]?.titleName) || null;
}

const squash = text => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Whether a name found on the console is this project's: any name its releases or catalog entry use, or one
 * containing the other (Ghost VR Beta is Ghost VR). Another app with the same title ID is not. */
export function isOwnName(app, name) {
  const found = squash(name);
  if (!found) return true;
  const own = [app.name, app.short, ...(app.releases || []).flatMap(r => r.assets.map(a => a.titleName))].map(squash).filter(Boolean);
  if (!own.length) return true;
  return own.some(n => n === found || (n.length >= 4 && (found.includes(n) || n.includes(found))));
}

// SHA-256 of payload files, by path, size and time, so a scan hashes each file once.
const hashes = new Map();
function hashOf(path) {
  const st = FileSystem.stat(path);
  if (!st) return null;
  const key = `${path}|${st.size}|${st.modified}`;
  if (!hashes.has(key)) {
    try { hashes.set(key, FileSystem.sha256(path)); } catch (error) { note(`scan: hash ${path}: ${error.message}`); hashes.set(key, null); }
  }
  return hashes.get(key);
}

/** The newest release with an asset matching test, as {release, asset}. */
function findRelease(app, test) {
  for (const release of [...(app.releases || [])].sort((a, b) => compareTags(b.tag, a.tag))) {
    const asset = release.assets.find(test);
    if (asset) return {release, asset};
  }
  return null;
}

const recipes = (app, install) => {
  const names = new Map();
  for (const release of app.releases || []) {
    for (const asset of release.assets) if (asset.install === install) names.set(asset.slot || asset.titleId || install, asset);
  }
  return [...names.values()];
};

/** One project's state on this console. */
export function scanApp(app) {
  const latest = latestOf(app);
  const receipt = receiptOf(app.id);
  const parts = [];
  let folder = null, contentVersion = null;

  if (app.kind === 'app' && app.titleId) {
    folder = appFolder(app.titleId);
    const param = folder ? paramOf(folder) : null;
    const name = titleNameOf(param);
    if (folder && !receipt && !isOwnName(app, name)) {
      // Another app holds this title ID (another store's). Installing replaces it, after asking.
      parts.push({kind: 'app', name: app.titleId, tag: null, state: 'missing'});
      return {id: app.id, installed: false, folder: null, foreign: {name, folder}, contentVersion: param?.contentVersion || null,
        tag: null, parts, updatable: false, managed: false};
    }
    if (folder) {
      contentVersion = param?.contentVersion || null;
      let tag = null;
      if (receipt && receipt.folder === folder && receipt.contentVersion === contentVersion) tag = receipt.tag;
      else if (app.detect?.versionFile) {
        const text = (read(`${folder}/${app.detect.versionFile}`) || '').trim();
        tag = text ? (app.releases || []).find(r => compareTags(r.tag, text) === 0)?.tag || null : null;
      }
      if (!tag && contentVersion) tag = findRelease(app, a => a.install === 'app' && a.contentVersion === contentVersion)?.release.tag || null;
      const want = latest?.assets.find(a => a.install === 'app');
      // A known version settles it: Nuvio 1.8.0, 1.9.0 and 1.9.1 all have the same contentVersion.
      const current = Boolean(want && (tag ? compareTags(tag, latest.tag) === 0 : want.contentVersion && want.contentVersion === contentVersion && !receipt));
      parts.push({kind: 'app', name: want?.name || app.titleId, tag, state: current ? 'current' : tag ? 'old' : 'unknown'});
    } else {
      parts.push({kind: 'app', name: app.titleId, tag: null, state: 'missing'});
    }
  }

  for (const asset of recipes(app, 'payload')) {
    const held = slotOf(asset.slot);
    const want = latest?.assets.find(a => a.install === 'payload' && a.slot === asset.slot);
    if (!held) { parts.push({kind: 'payload', slot: asset.slot, name: want?.name, tag: null, state: 'missing'}); continue; }
    let found = findRelease(app, a => a.install === 'payload' && a.slot === asset.slot && a.name === held.file);
    // A name without a version (tgovr.elf) is the same in every release: the file's hash tells them apart.
    const unversioned = (app.releases || []).filter(r => r.assets.some(a => a.slot === asset.slot && a.name === held.file)).length > 1;
    if (!found || unversioned) {
      const sha = hashOf(held.path);
      found = sha ? findRelease(app, a => a.install === 'payload' && a.slot === asset.slot && a.sha256 === sha) : null;
    }
    const tag = found?.release.tag || null;
    const current = Boolean(want && tag && (tag === latest.tag || (found.asset.sha256 && found.asset.sha256 === want.sha256)));
    parts.push({kind: 'payload', slot: asset.slot, name: held.file, path: held.path, tag, state: current ? 'current' : tag ? 'old' : 'unknown'});
  }

  for (const asset of recipes(app, 'merge')) {
    const want = latest?.assets.find(a => a.install === 'merge');
    const done = receipt?.merge;
    parts.push({kind: 'merge', name: want?.name || asset.name, sha256: done?.sha256 || null,
      state: done && want && done.sha256 === want.sha256 ? 'current' : folder ? 'unknown' : 'missing'});
  }

  const present = parts.filter(p => p.state !== 'missing');
  const installed = app.kind === 'app' ? Boolean(folder) : present.length > 0;
  const tags = present.map(p => p.tag).filter(Boolean).sort(compareTags);
  const tag = (app.kind === 'app' ? parts[0]?.tag : tags[0]) || null;
  const stale = present.some(p => p.state !== 'current') || (installed && parts.some(p => p.state === 'missing' && p.kind !== 'merge' && app.kind === 'payload'));
  return {
    id: app.id, installed, folder, contentVersion, tag, parts,
    updatable: Boolean(installed && latest && stale && !app.hold),
    managed: Boolean(receipt),
  };
}

// --- the whole console, as a store the screens watch ------------------------------------------

let state = {scanned: false, apps: {}, games: new Set(), pm: {installed: false, running: false}, smp: false, running: []};
const listeners = new Set();
const emit = () => { for (const listener of listeners) listener(); };
export const consoleState = () => state;
export const subscribeConsole = listener => { listeners.add(listener); return () => listeners.delete(listener); };

export const statusOf = app => (app ? state.apps[app.id] : null) || null;
export const isInstalled = app => Boolean(statusOf(app)?.installed);
export const hasUpdate = app => Boolean(statusOf(app)?.updatable);

/** Rescans every project (quick: a few file reads each, hashes cached). */
export async function scanConsole() {
  const all = [...apps(), storeApp()].filter(Boolean);
  const next = {};
  for (const app of all) {
    try { next[app.id] = scanApp(app); } catch (error) { note(`scan ${app.id}: ${error.message}`); }
  }
  const games = new Set();
  for (const app of apps()) {
    for (const need of app.needs || []) {
      for (const tid of need.titleIds || []) if (FileSystem.exists(`/user/app/${tid}`)) games.add(tid);
    }
  }
  const [pm, running] = await Promise.all([pmStatus(), runningNames()]);
  const smp = FileSystem.exists('/data/shadowmount') || running.some(name => name.startsWith('shadowmount'));
  state = {scanned: true, apps: next, games, pm, smp, running};
  emit();
  return state;
}

/** Whether a payload project is running now (Payload Manager's process list). */
export function isRunning(app) {
  const status = statusOf(app);
  if (!status) return false;
  return status.parts.some(p => p.kind === 'payload' && p.name && state.running.some(name => name === p.name.toLowerCase()
    || name.startsWith(p.slot)));
}

/** A requirement as {ok: true|false|null, label, hint}: null for things the store can't check. */
export function checkNeed(need) {
  switch (need.check) {
    case 'pm':
      return {ok: state.pm.installed, label: 'Payload Manager', hint: state.pm.installed ? (state.pm.running ? 'Running' : 'Installed') : 'Needed to start payloads'};
    case 'smp':
      return {ok: state.smp, label: 'ShadowMountPlus', hint: state.smp ? 'Puts apps on the home screen' : 'Needed for the home screen tile'};
    case 'game': {
      const ok = (need.titleIds || []).some(tid => state.games.has(tid));
      return {ok, label: need.label, hint: ok ? 'Installed' : 'Not installed on this console'};
    }
    case 'path': {
      const ok = FileSystem.exists(need.path);
      return {ok, label: need.label, hint: ok ? 'Found' : need.missing};
    }
    default:
      return {ok: null, label: need.info, hint: ''};
  }
}

export const appFromStatus = id => appById(id);
export const releasesFor = app => releasesOf(app);
