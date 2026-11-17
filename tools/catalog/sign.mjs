#!/usr/bin/env node
// Copyright (C) 2026 theghostonline
// SPDX-License-Identifier: GPL-3.0-or-later
// Ed25519 for the store catalog. The private keys never leave this Mac.
//   node sign.mjs keygen          make the live and spare keys (once), print their public keys
//   node sign.mjs sign [file]     write <file>.sig (hex) next to out/catalog.json (default)
//   node sign.mjs verify [file]   check <file>.sig against both public keys
//   node sign.mjs pub             print the public keys (hex, 32 bytes each)
import {createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {chmod, mkdir, readFile, writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const KEYS = join(homedir(), '.config/theghostonline');
const LIVE = join(KEYS, 'store-signing.key'), SPARE = join(KEYS, 'store-signing-spare.key');
const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT = join(HERE, 'out/catalog.json');

function rawPublic(keyPem) {
  const der = createPublicKey(createPrivateKey(keyPem)).export({type: 'spki', format: 'der'});
  return der.subarray(der.length - 32).toString('hex');
}

const [command = 'sign', file = DEFAULT] = process.argv.slice(2);
if (command === 'keygen') {
  await mkdir(KEYS, {recursive: true});
  for (const path of [LIVE, SPARE]) {
    if (existsSync(path)) { console.log(`kept ${path}`); continue; }
    const {privateKey} = generateKeyPairSync('ed25519');
    await writeFile(path, privateKey.export({type: 'pkcs8', format: 'pem'}), {mode: 0o600});
    await chmod(path, 0o600);
    console.log(`made ${path}`);
  }
}
if (command === 'keygen' || command === 'pub') {
  console.log(`live  ${rawPublic(await readFile(LIVE))}`);
  console.log(`spare ${rawPublic(await readFile(SPARE))}`);
} else if (command === 'sign') {
  const data = await readFile(file);
  const signature = sign(null, data, createPrivateKey(await readFile(LIVE))).toString('hex');
  await writeFile(`${file}.sig`, signature + '\n');
  console.log(`signed ${file} (${data.length} bytes)`);
} else if (command === 'verify') {
  const data = await readFile(file);
  const signature = Buffer.from((await readFile(`${file}.sig`, 'utf8')).trim(), 'hex');
  const ok = [LIVE, SPARE].some(path => existsSync(path)
    && verify(null, data, createPublicKey(createPrivateKey(readFileSync(path))), signature));
  console.log(ok ? 'signature ok' : 'SIGNATURE BAD');
  process.exit(ok ? 0 : 1);
}

