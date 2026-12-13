// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// What Ghost Launcher remembers between launches: settings, a receipt per install (what it put where),
// the sources you added, which releases you've already seen, and a skipped store version. One small
// JSON file in /data/ghostlauncher, written whole and renamed into place.
import {FileSystem} from '@ps5-react/core';

export const DATA_DIR = '/data/ghostlauncher';
const FILE = `${DATA_DIR}/state.json`;

/** A line in /data/ghostlauncher/app.log. JavaScript's own console prints nowhere on the console. */
export function note(text) {
  try {
    FileSystem.mkdir(DATA_DIR, {recursive: true});
    FileSystem.appendFile(`${DATA_DIR}/app.log`, `${new Date().toISOString()} ${text}\n`);
  } catch {
    // a log line is never worth stopping for
  }
}

const DEFAULT_PREFS = {
  sounds: true, music: true, musicVolume: 0.35, vibration: true, lightBar: true, motion: true,
  autoUpdate: false, checkStore: true, betas: true, installTo: '/data/homebrew', community: true, stats: true,
};

const DEFAULTS = {
  prefs: DEFAULT_PREFS,
  receipts: {},     // app id -> {tag, root, folder, assets: {name: {sha256, path}}, at}
  seen: {},         // app id -> the newest tag already seen (NEW and UPDATED badges)
  sources: [],      // [{repo: 'owner/name', host: 'github'|'forgejo', base?, added}]
  skipStore: null,  // a store version the player chose to skip
  autoUpdate: {},   // app id -> true: keep it updated when the store opens
  installId: null,  // a random id for the anonymous install count (stats.js), made on first use
};

function read() {
  try {
    const saved = JSON.parse(FileSystem.readFile(FILE));
    return {...DEFAULTS, ...saved, prefs: {...DEFAULT_PREFS, ...(saved.prefs || {})}};
  } catch {
    return {...DEFAULTS, prefs: {...DEFAULT_PREFS}};
  }
}

let state = read();
const listeners = new Set();
let saveTimer = null;

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      FileSystem.mkdir(DATA_DIR, {recursive: true});
      FileSystem.writeFile(`${FILE}.tmp`, JSON.stringify(state), {sync: true});
      FileSystem.rename(`${FILE}.tmp`, FILE);
    } catch (error) {
      note(`state: ${error.message}`);
    }
  }, 300);
}

function change(next) {
  state = next;
  save();
  for (const listener of listeners) listener();
}

export const getState = () => state;
export const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener); };

/** Live settings (one object, updated in place), read by the sound, music and stage hooks. */
export const prefs = {...state.prefs};

export function setPref(key, value) {
  prefs[key] = value;
  change({...state, prefs: {...state.prefs, [key]: value}});
}

export const receiptOf = id => state.receipts[id] || null;
export function setReceipt(id, receipt) {
  const receipts = {...state.receipts};
  if (receipt) receipts[id] = {...receipt, at: Date.now()};
  else delete receipts[id];
  change({...state, receipts});
}

export const seenTag = id => state.seen[id] || null;
export function markSeen(id, tag) {
  if (state.seen[id] !== tag) change({...state, seen: {...state.seen, [id]: tag}});
}

export const sources = () => state.sources || [];
export function addSource(source) {
  if (sources().some(s => s.repo.toLowerCase() === source.repo.toLowerCase() && s.host === source.host)) return false;
  change({...state, sources: [...sources(), {...source, added: Date.now()}]});
  return true;
}
export function removeSource(repo) {
  change({...state, sources: sources().filter(s => s.repo !== repo)});
}

export function installId() {
  if (!state.installId) {
    let id = '';
    for (let i = 0; i < 32; i++) id += Math.floor(Math.random() * 16).toString(16);
    change({...state, installId: id});
  }
  return state.installId;
}
export const skippedStore = () => state.skipStore;
export function skipStoreVersion(tag) { change({...state, skipStore: tag}); }

export const autoUpdates = id => Boolean(state.autoUpdate[id]);
export function setAutoUpdate(id, on) {
  const next = {...state.autoUpdate};
  if (on) next[id] = true; else delete next[id];
  change({...state, autoUpdate: next});
}
