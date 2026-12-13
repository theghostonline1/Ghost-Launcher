// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Library: what's on this console, what has an update waiting (Update all queues every one), and the
// whole catalog, as rows with each project's version here and its main action at hand.
import {memo, useCallback, useEffect, useMemo, useState, useSyncExternalStore} from 'react';
import {View, Text, Image, FocusScope, ScrollView} from '@ps5-react/core';
import {Button, COLOR, CONTENT_X, Icon, Segmented, px, size} from '../ui/kit.jsx';
import {Badge, badgeOf} from '../ui/card.jsx';
import {lightFor, registerHalo, setMood} from '../ui/stage.jsx';
import {useNav} from '../ui/nav.jsx';
import {focusKey} from '../ui/focus.jsx';
import {Hints} from '../../ui.jsx';
import {apps, catalogState, iconOf, latestOf, sizeOf, subscribeCatalog} from '../data/catalog.js';
import {consoleState, subscribeConsole} from '../data/console.js';
import {enqueue, getJobs, subscribeJobs} from '../data/jobs.js';
import {showTag} from '../data/versions.js';
import {readable, washOf} from '../theme.js';
import {actionFor, runAction} from './actions.js';
import {showToast} from '../app/events.js';

const ROW_H = 84;

export const LibraryRow = memo(function LibraryRow({app, status, job, onOpen, onFocus, first, prefix = 'lib'}) {
  const [focused, setFocused] = useState(false);
  const [a] = washOf(app);
  const latest = latestOf(app);
  const action = actionFor(app, status, job);
  const key = `${prefix}:${app.id}`;
  useEffect(() => registerHalo(key, readable(a), 18), [key, a]);
  const here = status?.installed ? (status.tag ? showTag(status.tag) : status.updatable ? 'An earlier version' : 'Installed') : app.hold || 'Not installed';
  const next = status?.updatable && latest ? `  →  ${showTag(latest.tag)}` : '';
  const icon = iconOf(app);
  return (
    <View className="flex-row items-center gap-[14px]">
      <View focusKey={key} autoFocus={first} onPress={() => onOpen(app)}
        onFocus={() => { setFocused(true); onFocus(app); }} onBlur={() => setFocused(false)}
        className="flex-1 flex-row items-center gap-[16px] px-[14px] rounded-[18px] border-2 border-white/10 bg-ink/45 focused:border-snow focused:bg-white/10"
        style={{height: px(ROW_H)}}>
        {icon ? <Image source={icon} style={{width: px(58), height: px(58), borderRadius: px(14)}} /> : null}
        <View className="flex-1 gap-[3px]">
          <Text numberOfLines={1} className="font-heavy text-[18px] text-snow">{app.name}</Text>
          <Text numberOfLines={1} className="font-mid text-[14px]" style={{color: status?.updatable ? COLOR.gold : COLOR.soft}}>
            {job ? (job.state === 'running' ? `${Math.round(job.progress * 100)}%  ·  ${job.action === 'remove' ? 'removing' : 'installing'}` : 'Waiting in the queue') : here + next}
          </Text>
        </View>
        <Text className="font-mid text-[13px] text-muted">{latest ? size(sizeOf(latest)) : ''}</Text>
        <Badge badge={badgeOf(app, status, job)} />
      </View>
      {action && !action.disabled && action.kind !== 'queue' ? (
        <Button primary={action.primary} color={a} icon={action.icon} label={action.label}
          focusKey={`${key}:act`} onPress={() => (action.kind === 'replace' ? onOpen(app, 'replace') : runAction(app, action))} />
      ) : <View style={{width: px(150)}} />}
    </View>
  );
});

export function LibraryScreen({hide, covered}) {
  const nav = useNav();
  const info = useSyncExternalStore(subscribeCatalog, catalogState);
  const scan = useSyncExternalStore(subscribeConsole, consoleState);
  const jobs = useSyncExternalStore(subscribeJobs, getJobs);
  const updates = useMemo(() => apps().filter(a => scan.apps[a.id]?.updatable), [scan, info.catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  const [view, setView] = useState('console');
  useEffect(() => { if (!hide) setMood('calm'); }, [hide]);
  useEffect(() => { if (updates.length && view === 'console' && !Object.values(scan.apps).some(s => s.installed)) setView('all'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => {
    const all = [...apps()].sort((x, y) => x.name.localeCompare(y.name));
    if (view === 'updates') return all.filter(a => scan.apps[a.id]?.updatable);
    if (view === 'console') return all.filter(a => scan.apps[a.id]?.installed);
    return all;
  }, [view, scan, info.catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  const onFocus = useCallback(app => lightFor(app, 'calm'), []);
  const open = useCallback((app, ask) => nav.push('app', {id: app.id, ask}), [nav]);
  const updateAll = () => {
    let queued = 0;
    for (const app of updates) {
      try { enqueue(app, 'update'); queued++; } catch (error) { showToast(`${app.short || app.name}: ${error.message}`, {error: true}); }
    }
    if (queued) showToast(`${queued} ${queued === 1 ? 'update' : 'updates'} queued`);
  };
  const installedCount = Object.values(scan.apps).filter(s => s.installed).length;
  return (
    <FocusScope autoFocus restoreFocus focusKey="screen-library" inert={covered}
      onBack={() => { focusKey('tab:library'); return true; }}>
      <View className={hide ? 'hidden' : 'absolute inset-0'}>
        <View className="absolute flex-row items-center gap-[18px]" style={{left: px(CONTENT_X), top: px(104), right: px(CONTENT_X)}}>
          <Segmented width={170} value={view} onPick={setView} keyPrefix="libview" options={[
            {value: 'console', label: `On this console  ${installedCount}`},
            {value: 'updates', label: `Updates  ${updates.length}`},
            {value: 'all', label: 'Everything'},
          ]} />
          <View className="flex-1" />
          {updates.length ? <Button primary color="#ffcb45" icon="refresh" label="Update all" focusKey="lib:updateall" onPress={updateAll} /> : null}
        </View>
        <ScrollView revealAlign="center" revealMargin={16} className="absolute" style={{left: px(CONTENT_X), right: px(CONTENT_X), top: px(176), bottom: px(56)}}>
          <View className="gap-[12px]" style={{paddingTop: px(6), paddingBottom: px(40)}}>
            {list.length ? list.map((app, i) => (
              <LibraryRow key={app.id} app={app} status={scan.apps[app.id]} first={i === 0} onOpen={open} onFocus={onFocus}
                job={jobs.find(j => j.appId === app.id && (j.state === 'queued' || j.state === 'running'))} />
            )) : (
              <View className="items-center gap-[10px]" style={{paddingTop: px(80)}}>
                <Icon name={view === 'updates' ? 'check' : 'download'} size={40} color={COLOR.muted} />
                <Text className="font-heavy text-[20px] text-snow">{view === 'updates' ? 'Everything is up to date' : 'Nothing installed yet'}</Text>
              </View>
            )}
          </View>
        </ScrollView>
        <View className="absolute right-[64px] bottom-[18px]">
          <Hints items={[['cross', 'Select'], ['shoulders', 'Sections']]} />
        </View>
      </View>
    </FocusScope>
  );
}
