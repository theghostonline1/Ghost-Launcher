// Copyright (C) 2026 theghostonline
// SPDX-License-Identifier: GPL-3.0-or-later
// Reads one file out of a remote ZIP with HTTP Range requests: the end of the archive, the central
// directory, then that entry's bytes. Used for a release zip's sce_sys/param.json.
import {inflateRawSync} from 'node:zlib';

async function range(url, start, end, size) {
  const header = end === undefined ? `bytes=${start}` : `bytes=${start}-${end}`;
  const response = await fetch(url, {headers: {Range: header, 'User-Agent': 'ghost-launcher-catalog'}});
  if (response.status !== 206 && !(response.status === 200 && size !== undefined)) {
    throw new Error(`${url}: range ${header} answered ${response.status}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

/** @returns {Promise<Buffer|null>} the entry's bytes, or null when no entry ends with `suffix`. */
export async function readZipEntry(url, size, suffix) {
  const tailSize = Math.min(size, 65536 + 22);
  const tail = await range(url, size - tailSize, size - 1, size);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error(`${url}: no end of central directory`);
  let cdSize = tail.readUInt32LE(eocd + 12), cdOffset = tail.readUInt32LE(eocd + 16);
  if (cdOffset === 0xffffffff) {
    // ZIP64: the locator sits just before the end record.
    const locator = eocd - 20;
    const z64 = Number(tail.readBigUInt64LE(locator + 8));
    const rec = await range(url, z64, z64 + 56 - 1, size);
    cdSize = Number(rec.readBigUInt64LE(40));
    cdOffset = Number(rec.readBigUInt64LE(48));
  }
  const cd = await range(url, cdOffset, cdOffset + cdSize - 1, size);
  for (let p = 0; p + 46 <= cd.length && cd.readUInt32LE(p) === 0x02014b50;) {
    const method = cd.readUInt16LE(p + 10);
    let compressed = cd.readUInt32LE(p + 20);
    const nameLength = cd.readUInt16LE(p + 28), extraLength = cd.readUInt16LE(p + 30), commentLength = cd.readUInt16LE(p + 32);
    let local = cd.readUInt32LE(p + 42);
    const name = cd.subarray(p + 46, p + 46 + nameLength).toString('utf8');
    if (compressed === 0xffffffff || local === 0xffffffff) {
      const extra = cd.subarray(p + 46 + nameLength, p + 46 + nameLength + extraLength);
      for (let e = 0; e + 4 <= extra.length;) {
        const id = extra.readUInt16LE(e), len = extra.readUInt16LE(e + 2);
        if (id === 1) {
          let q = e + 4;
          if (cd.readUInt32LE(p + 24) === 0xffffffff) q += 8;
          if (compressed === 0xffffffff) { compressed = Number(extra.readBigUInt64LE(q)); q += 8; }
          if (local === 0xffffffff) local = Number(extra.readBigUInt64LE(q));
        }
        e += 4 + len;
      }
    }
    if (name.endsWith(suffix) && name.split('/').length <= 3) {
      const head = await range(url, local, local + 30 - 1, size);
      const dataStart = local + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
      const data = compressed ? await range(url, dataStart, dataStart + compressed - 1, size) : Buffer.alloc(0);
      if (method === 0) return data;
      if (method === 8) return inflateRawSync(data);
      throw new Error(`${url}: ${name} uses compression method ${method}`);
    }
    p += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}
