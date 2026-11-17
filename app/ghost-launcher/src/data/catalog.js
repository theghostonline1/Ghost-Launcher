// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// The catalog: every project, its releases and how each asset installs. One signed file
// (theghostonline.dev/launcher/v1/catalog.json + .sig, Ed25519) that the app trusts only when the
// signature checks out against one of its two keys and its sequence isn't older than the last one it
// trusted. The app ships a signed copy (resources data/catalog), keeps the newest it has seen in
// /data/ghostlauncher/catalog, and shows whichever is newest at once while it checks for a newer one.
import {Crypto, FileSystem, Http} from '@ps5-react/core';
import {DATA_DIR, note, prefs} from './state.js';
import {compareTags} from './versions.js';
import {ICON_ASSETS, HERO_BUNDLED} from '../catalog-art.generated.js';

// The live key and the offline spare (tools/catalog/sign.mjs pub).
const KEYS = ['2cdaecda3dd38e91323b63d2f700a1245513f77169af6dc4dcfb892711fbb308',
  '4587d407dbf788bafe68d5b8e6deaef40e175aec6e4d425b4ea1eaa134a57f1e'];
export const STORE_BASE = 'https://theghostonline.dev/launcher/v1';
const SEED = '/app0/data/catalog';
const CACHE = `${DATA_DIR}/catalog`;
// A test machine can point the app at another catalog (the Mac preview's stub server).
const OVERRIDE = `${DATA_DIR}/dev-catalog-base.txt`;

function base() {
  try {
    const text = FileSystem.readFile(OVERRIDE).trim();
    if (/^https?:\/\//.test(text)) return text.replace(/\/+$/, '');
  } catch { /* no override */ }
  return STORE_BASE;
}

const verify = (text, sig) => KEYS.some(key => {
  try { return Crypto.verifyEd25519(text, String(sig).trim(), key); } catch { return false; }
});

function readSigned(dir) {
  try {
    const text = FileSystem.readFile(`${dir}/catalog.json`);
    const sig = FileSystem.readFile(`${dir}/catalog.json.sig`);
    if (!verify(text, sig)) { note(`catalog: ${dir} signature does not check out`); return null; }
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// --- store ---------------------------------------------------------------------------------------

let state = {catalog: null, origin: null, checking: false, error: null, checkedAt: 0};
const listeners = new Set();
const set = next => { state = {...state, ...next}; for (const listener of listeners) listener(); };
export const catalogState = () => state;
export const subscribeCatalog = listener => { listeners.add(listener); return () => listeners.delete(listener); };

/** The newest trusted catalog on the console, at once (bundled or cached). */
export function loadCatalog() {
  const seed = readSigned(SEED);
  const cached = readSigned(CACHE);
  const pick = cached && (!seed || cached.sequence >= seed.sequence) ? cached : seed;
  if (pick) set({catalog: pick, origin: pick === cached ? 'cache' : 'seed'});
  return pick;
}

/** Fetches the live catalog; keeps it only if signed and not older than the one in use. */
export async function refreshCatalog() {
  if (state.checking) return;
  set({checking: true, error: null});
  try {
    const url = `${base()}/catalog.json`;
    const [body, sig] = await Promise.all([
      Http.request(`${url}?t=${Date.now()}`, {maxBytes: 4 * 1024 * 1024}),
      Http.request(`${url}.sig?t=${Date.now()}`, {maxBytes: 4096}),
    ]);
    if (!body.ok || !sig.ok) throw new Error(`catalog answered ${body.status}/${sig.status}`);
    const text = await body.text(), signature = await sig.text();
    if (!verify(text, signature)) throw new Error('the catalog signature does not check out');
    const next = JSON.parse(text);
    const current = state.catalog;
    if (current && next.sequence < current.sequence) throw new Error('the catalog is older than the one in use');
    FileSystem.mkdir(CACHE, {recursive: true});
    FileSystem.writeFile(`${CACHE}/catalog.json.tmp`, text, {sync: true});
    FileSystem.writeFile(`${CACHE}/catalog.json.sig`, signature, {sync: true});
    FileSystem.rename(`${CACHE}/catalog.json.tmp`, `${CACHE}/catalog.json`);
    set({catalog: next, origin: 'live', checking: false, checkedAt: Date.now()});
  } catch (error) {
    note(`catalog: ${error.message}`);
    set({checking: false, error: error.message, checkedAt: Date.now()});
  }
}

// --- reading it ----------------------------------------------------------------------------------

export const catalog = () => state.catalog;
export const apps = () => state.catalog?.apps || [];
export const appById = id => apps().find(app => app.id === id) || (state.catalog?.store?.id === id ? storeApp() : null);
export const comingSoon = () => state.catalog?.soon || [];
export const lanes = () => state.catalog?.lanes || [];

/** Ghost Launcher itself as a catalog entry (its releases are its self-updates). */
export function storeApp() {
  const store = state.catalog?.store;
  return store ? {...store, name: 'Ghost Launcher', lane: 'apps', kind: 'app', wash: ['#8466ff', '#5b3df0'], self: true} : null;
}

/** Releases newest first; betas only when Settings allows them, or when the project only has betas. */
export function releasesOf(app) {
  const all = [...(app?.releases || [])].sort((a, b) => compareTags(b.tag, a.tag));
  if (prefs.betas) return all;
  const stable = all.filter(r => !r.pre);
  return stable.length ? stable : all;
}

export const latestOf = app => releasesOf(app)[0] || null;

/** Total download size of a release's installable assets. */
export const sizeOf = release => (release?.assets || []).reduce((n, a) => n + (a.size || 0), 0);

/** The project's icon: baked into the app for catalog projects, else the server's copy. */
export function iconOf(app) {
  if (ICON_ASSETS[app?.id]) return ICON_ASSETS[app.id];
  const path = app?.art?.icon;
  return path ? {uri: /^https?:/.test(path) ? path : `${base()}/${path}`} : null;
}

/** A local file for the GPU stage's backdrop (bundled with the app), or null. */
export function heroPathOf(app) {
  return app && HERE_HERO.has(app.id) ? `${SEED}/art/${app.id}/hero.jpg` : null;
}
const HERE_HERO = new Set(HERO_BUNDLED);

/** The project's page on the site, for QR codes. */
export const pageOf = app => `https://theghostonline.dev/launcher/${String(app?.id || '').toLowerCase()}/`;
export const repoUrlOf = app => app?.repo ? `https://theghostonline.dev/${app.repo}` : null;
