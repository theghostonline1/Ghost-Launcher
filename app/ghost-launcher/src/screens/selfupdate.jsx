// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Ghost Launcher keeping itself up to date: when the catalog lists a newer Ghost Launcher it offers it
// (unless that version was skipped, or Settings turned the offer off), installs it over itself like any
// other app, then closes and opens the new version.
import {useEffect, useState} from 'react';
import {View, Text} from '@ps5-react/core';
import {Button} from '../ui/kit.jsx';
import {Dialog} from '../ui/dialog.jsx';
import {notesSummary} from '../ui/notes.js';
import {latestOf, storeApp} from '../data/catalog.js';
import {enqueue} from '../data/jobs.js';
import {note, prefs, skippedStore, skipStoreVersion} from '../data/state.js';
import {compareTags, showTag} from '../data/versions.js';
import {restartSelf} from '../data/helper.js';
import {VERSION} from '../version.js';
import {appEvents, showToast} from '../app/events.js';

export function SelfUpdate() {
  const [offer, setOffer] = useState(null);
  useEffect(() => appEvents.on('self-check', ({manual}) => {
    const self = storeApp();
    const latest = self ? latestOf(self) : null;
    const newer = latest && compareTags(latest.tag, VERSION) > 0;
    note(`self-check: ${VERSION} here, ${latest ? latest.tag : 'no release'} in the catalog${newer ? ', offering it' : ''}`);
    if (newer && (manual || (prefs.checkStore && skippedStore() !== latest.tag))) setOffer({kind: 'offer', release: latest});
    else if (manual) showToast(`Ghost Launcher ${VERSION} is the newest`);
  }), []);
  useEffect(() => appEvents.on('self-updated', () => setOffer({kind: 'restart'})), []);
  // The launcher behind turns to frosted glass while this is up (index.jsx).
  useEffect(() => { appEvents.emit('cover', Boolean(offer)); }, [offer]);
  if (!offer) return null;
  const close = () => setOffer(null);
  if (offer.kind === 'restart') {
    return (
      <Dialog focusKey="dialog-restart" title="Ghost Launcher is updated" onClose={close}>
        <Text className="font-inter text-[16px] leading-[23px] text-soft">It closes and opens again to finish.</Text>
        <View className="flex-row gap-[12px]">
          <Button label="Later" focusKey="dialog-restart:later" onPress={close} />
          <Button primary icon="refresh" label="Restart now" focusKey="dialog-restart:ok" autoFocus onPress={restartSelf} />
        </View>
      </Dialog>
    );
  }
  const {release} = offer;
  const notes = notesSummary(release.notes, 3);
  return (
    <Dialog focusKey="dialog-self" title={`Ghost Launcher ${showTag(release.tag)} is out`} onClose={close}>
      {notes.map(line => <Text key={line} numberOfLines={2} className="font-inter text-[15px] leading-[21px] text-soft">{`•  ${line}`}</Text>)}
      <View className="flex-row gap-[12px]">
        <Button label="Skip this version" focusKey="dialog-self:skip" onPress={() => { skipStoreVersion(release.tag); close(); }} />
        <Button label="Later" focusKey="dialog-self:later" onPress={close} />
        <Button primary icon="download" label="Update" focusKey="dialog-self:ok" autoFocus onPress={() => {
          close();
          try { enqueue(storeApp(), 'version', release.tag); } catch (error) { showToast(error.message, {error: true}); }
        }} />
      </View>
    </Dialog>
  );
}
