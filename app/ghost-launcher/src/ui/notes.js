// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Release notes as the store shows them: Markdown made plain, bullets kept as bullets.

const plain = line => line
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/[*_`]+/g, '')
  .replace(/^#+\s*/, '')
  .replace(/\s+/g, ' ')
  .trim();

/** The notes as blocks: {kind: 'heading'|'bullet'|'text', text}. */
export function notesBlocks(body) {
  const blocks = [];
  for (const raw of String(body || '').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    if (/^\s*#+\s/.test(line)) blocks.push({kind: 'heading', text: plain(line)});
    else if (/^\s*[-*+]\s+/.test(line)) blocks.push({kind: 'bullet', text: plain(line.replace(/^\s*[-*+]\s+/, ''))});
    else if (/^\s*\d+[.)]\s+/.test(line)) blocks.push({kind: 'bullet', text: plain(line.replace(/^\s*\d+[.)]\s+/, ''))});
    else blocks.push({kind: 'text', text: plain(line)});
  }
  return blocks.filter(b => b.text);
}

/** Up to `count` short lines for a summary: the first bullets, else the first sentences. */
export function notesSummary(body, count = 2) {
  const blocks = notesBlocks(body).filter(b => b.kind !== 'heading');
  const bullets = blocks.filter(b => b.kind === 'bullet').map(b => b.text);
  const lines = bullets.length ? bullets : blocks.map(b => b.text).join(' ').split(/(?<=[.!?])\s+/);
  return lines.filter(l => l.length > 3).slice(0, count).map(l => (l.length > 150 ? `${l.slice(0, 147).replace(/\s+\S*$/, '')}...` : l));
}
