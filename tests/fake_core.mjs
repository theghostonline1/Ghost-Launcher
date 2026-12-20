// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Lets node run the launcher's own data modules: '@ps5-react/core' becomes a console held in memory
// (files is path -> text), and app.json imports work the way the bundler does them.
//   import {files} from './fake_core.mjs';   // before importing anything from app/
import {registerHooks} from 'node:module';

export const files = new Map();
globalThis.__fakeFiles = files;

const CORE = `
const files = globalThis.__fakeFiles;
const under = path => [...files.keys()].some(k => k.startsWith(path + '/'));
export const FileSystem = {
  exists: path => files.has(path) || under(path),
  readFile: path => { if (!files.has(path)) throw new Error('ENOENT ' + path); return files.get(path); },
  writeFile: (path, text) => { files.set(path, text); },
  appendFile: (path, text) => { files.set(path, (files.get(path) || '') + text); },
  rename: (a, b) => { files.set(b, files.get(a)); files.delete(a); },
  remove: path => { files.delete(path); },
  mkdir: () => {},
  stat: path => files.has(path) ? {size: files.get(path).length, modified: 1, isDirectory: false} : null,
  readDir: path => [...new Set([...files.keys()].filter(k => k.startsWith(path + '/')).map(k => k.slice(path.length + 1).split('/')[0]))].map(name => ({name})),
  chmod: () => {}, removeTree: path => { for (const k of [...files.keys()]) if (k.startsWith(path + '/')) files.delete(k); },
  sha256: path => files.get(path),   // a fake payload's text is its hash
  diskUsage: () => ({free: 1e12, total: 2e12}),
};
export const Crypto = {verifyEd25519: () => true};
export const DeviceInfo = {get: () => ({firmware: '13.60'})};
export const Http = {request: async () => { throw new Error('offline'); }};
export const Archives = {}, Downloads = {}, Power = {keepAwake() {}}, BackHandler = {}, Notifications = {show() {}};
`;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@ps5-react/core') return {url: 'fake:core', shortCircuit: true};
    if (specifier.endsWith('catalog-art.generated.js')) return {url: 'fake:art', shortCircuit: true};
    return next(specifier, specifier.endsWith('.json') ? {...context, importAttributes: {type: 'json'}} : context);
  },
  load(url, context, next) {
    if (url === 'fake:core') return {format: 'module', source: CORE, shortCircuit: true};
    if (url === 'fake:art') return {format: 'module', source: 'export const ICON_ASSETS = {}, HERO_BUNDLED = [];', shortCircuit: true};
    if (url.endsWith('.json')) return next(url, {...context, importAttributes: {type: 'json'}});
    return next(url, context);
  },
});
