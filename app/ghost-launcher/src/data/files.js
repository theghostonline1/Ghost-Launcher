// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// File work for installs: opening up permissions, swapping a new version in, and deleting in the
// background. FileSystem.removeTree is synchronous (10.6 s for HL:A's 492 MB on the console, with the
// screen frozen), so anything big is renamed into a trash folder at once and cleared a slice at a time.
import {FileSystem} from '@ps5-react/core';
import {note} from './state.js';

/** The entries of a folder, without PS5 React's unpack receipts. */
export const entriesOf = dir => FileSystem.readDir(dir).filter(e => !e.name.startsWith('.ps5-react-'));

/** chmod 0777 on a folder and everything in it (the unpacker writes files 0666: a module without
 * the execute bit can't be loaded), and drop the unpacker's receipt files. */
export function openUp(path) {
  FileSystem.chmod(path, 0o777);
  for (const entry of FileSystem.readDir(path)) {
    const full = `${path}/${entry.name}`;
    if (entry.name.startsWith('.ps5-react-')) { try { FileSystem.remove(full); } catch { /* harmless */ } continue; }
    if (entry.isDirectory) openUp(full);
    else FileSystem.chmod(full, 0o777);
  }
}

/** The one folder in an unpacked zip that holds sce_sys/param.json (at most three levels down). */
export function appRootIn(dir, depth = 0) {
  if (FileSystem.exists(`${dir}/sce_sys/param.json`)) return dir;
  if (depth >= 3) return null;
  for (const entry of entriesOf(dir)) {
    if (!entry.isDirectory) continue;
    const found = appRootIn(`${dir}/${entry.name}`, depth + 1);
    if (found) return found;
  }
  return null;
}

/**
 * Moves each top-level entry of `staged` into `target`, the old one going to `backup` first. Entries
 * the new version doesn't have stay in `target`. On any failure, everything moved goes back.
 */
export function swapInto(staged, target, backup) {
  FileSystem.mkdir(target, {recursive: true});
  FileSystem.mkdir(backup, {recursive: true});
  const done = [];
  try {
    for (const {name} of entriesOf(staged)) {
      const replaced = FileSystem.exists(`${target}/${name}`);
      if (replaced) FileSystem.rename(`${target}/${name}`, `${backup}/${name}`);
      done.push({name, replaced});
      FileSystem.rename(`${staged}/${name}`, `${target}/${name}`);
    }
  } catch (error) {
    for (const {name, replaced} of done.reverse()) {
      try {
        if (FileSystem.exists(`${target}/${name}`)) FileSystem.rename(`${target}/${name}`, `${staged}/${name}`);
        if (replaced) FileSystem.rename(`${backup}/${name}`, `${target}/${name}`);
      } catch (undo) { note(`swap: could not put ${name} back: ${undo.message}`); }
    }
    throw error;
  }
}

/** The drive's homebrew folder a path is on: /mnt/ext1/homebrew/PPSA... -> /mnt/ext1/homebrew. */
export const homebrewOf = folder => folder.slice(0, folder.lastIndexOf('/'));

// --- background delete ---------------------------------------------------------------------------

const queue = [];

/** The trash folder on the drive a path is on (a rename can't cross drives). */
export function binFor(path) {
  const drive = /^\/mnt\/[^/]+/.exec(path)?.[0];
  return drive ? `${drive}/.ghostlauncher-trash` : '/data/ghostlauncher/trash';
}
let timer = null;
let trashed = 0;

/** Moves a folder or file out of the way at once and deletes it later, in slices. */
export function trash(path) {
  if (!FileSystem.exists(path)) return;
  const bin = binFor(path);
  FileSystem.mkdir(bin, {recursive: true});
  // Two of the same name in one millisecond (an app and the version kept for Roll back) need two names.
  const target = `${bin}/${path.split('/').pop()}-${Date.now()}-${++trashed}`;
  FileSystem.rename(path, target);
  queue.push(target);
  pump();
}

/** Picks up trash left by an earlier launch, on every drive. */
export function sweepTrash(drives) {
  for (const drive of drives) {
    const bin = binFor(drive === '/data' ? '/data/x' : `${drive}/x`);
    try { for (const e of FileSystem.readDir(bin)) queue.push(`${bin}/${e.name}`); } catch { /* none */ }
  }
  pump();
}

function pump() {
  if (timer || !queue.length) return;
  timer = setTimeout(slice, 30);
}

// Removes up to ~120 entries, deepest first, then yields a frame.
function slice() {
  timer = null;
  let budget = 120;
  while (budget > 0 && queue.length) {
    const path = queue[queue.length - 1];
    const st = FileSystem.stat(path);
    if (!st) { queue.pop(); continue; }
    if (!st.isDirectory) { try { FileSystem.remove(path); } catch (e) { note(`trash: ${path}: ${e.message}`); } queue.pop(); budget--; continue; }
    const children = FileSystem.readDir(path);
    if (!children.length) { try { FileSystem.remove(path); } catch (e) { note(`trash: ${path}: ${e.message}`); } queue.pop(); budget--; continue; }
    for (const child of children.slice(0, 64)) queue.push(`${path}/${child.name}`);
    budget -= 4;
  }
  pump();
}
