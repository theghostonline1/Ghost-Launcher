// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Browse: every section of the catalog (Emulators, Games & ports, Media, Tools, Payloads, PS VR2,
// Online, Developer) in a rail on the left, the section's apps as a grid on the right, sorted by
// update, downloads or name. Sections come from the catalog, so a new one needs no app update. The grid
// only moves by scrolling (no transforms), which the software renderer keeps fast.
import {memo, useCallback, useEffect, useMemo, useState, useSyncExternalStore} from 'react';
import {View, Text, Image, FocusScope, ScrollView} from '@ps5-react/core';
import {COLOR, CONTENT_X, Icon, Segmented, px} from '../ui/kit.jsx';
import {Badge, badgeOf} from '../ui/card.jsx';
import {lightFor, registerHalo, setMood} from '../ui/stage.jsx';
import {useNav} from '../ui/nav.jsx';
import {focusKey} from '../ui/focus.jsx';
import {Hints} from '../../ui.jsx';
import {apps, catalogState, downloadsOf, iconOf, latestOf, sectionOf, sections, subscribeCatalog} from '../data/catalog.js';
import {consoleState, subscribeConsole} from '../data/console.js';
import {getJobs, subscribeJobs} from '../data/jobs.js';
import {readable, washOf} from '../theme.js';

const RAIL_W = 260, GAP = 14, COLS = 3, TILE_H = 112;
const GRID_X = CONTENT_X + RAIL_W + 30;
const TILE_W = Math.floor((1280 - GRID_X - CONTENT_X - GAP * (COLS - 1)) / COLS);
const ALL = {id: 'all', name: 'Everything', icon: 'grid'};
const SORTS = [{value: 'updated', label: 'Updated'}, {value: 'popular', label: 'Popular'}, {value: 'name', label: 'A to Z'}];
const updatedAt = app => Date.parse(latestOf(app)?.date || 0) || 0;
const SORTERS = {
  updated: (x, y) => updatedAt(y) - updatedAt(x),
  popular: (x, y) => downloadsOf(y) - downloadsOf(x),
  name: (x, y) => x.name.localeCompare(y.name),
};
const remembered = {section: 'all', sort: 'updated'};

const Tile = memo(function Tile({app, status, job, onOpen, first}) {
  const [a] = washOf(app);
  const key = `browse:${app.id}`;
  useEffect(() => registerHalo(key, readable(a), 18), [key, a]);
  const icon = iconOf(app);
  const line = app.short && app.short !== app.name ? app.short : app.author || '';
  return (
    <View focusKey={key} autoFocus={first} onPress={() => onOpen(app)} onFocus={() => lightFor(app, 'browse')}
      className="flex-row items-center gap-[14px] px-[14px] rounded-[18px] border-2 border-white/10 bg-ink/50 focused:border-snow focused:bg-white/10"
      style={{width: px(TILE_W), height: px(TILE_H)}}>
      {icon ? <Image source={icon} style={{width: px(76), height: px(76), borderRadius: px(16)}} />
        : <View className="items-center justify-center rounded-[16px] bg-white/10" style={{width: px(76), height: px(76)}}><Icon name="grid" size={28} color={COLOR.muted} /></View>}
      <View className="flex-1 gap-[4px]">
        <Text numberOfLines={2} className="font-heavy text-[17px] leading-[21px] text-snow">{app.name}</Text>
        {line ? <Text numberOfLines={1} className="font-mid text-[13px] text-muted">{line}</Text> : null}
        <View className="flex-row"><Badge badge={badgeOf(app, status, job)} /></View>
      </View>
    </View>
  );
});

function RailItem({section, picked, count, onPick, first}) {
  return (
    <View focusKey={`bside:${section.id}`} autoFocus={first} onFocus={() => onPick(section.id)}
      onPress={() => focusKey('browse-grid')} nextFocusRight="browse-grid"
      className={picked
        ? 'flex-row items-center gap-[12px] h-[52px] px-[14px] rounded-2xl bg-white/15 border-2 border-transparent focused:border-snow'
        : 'flex-row items-center gap-[12px] h-[52px] px-[14px] rounded-2xl border-2 border-transparent focused:border-snow'}>
      <Icon name={section.icon || 'grid'} size={20} color={picked ? COLOR.snow : COLOR.muted} />
      <Text numberOfLines={1} className={picked ? 'flex-1 font-semi text-[16px] text-snow' : 'flex-1 font-semi text-[16px] text-soft'}>{section.name}</Text>
      <Text className="font-mid text-[13px] text-muted">{String(count)}</Text>
    </View>
  );
}

export function BrowseScreen({hide, covered}) {
  const nav = useNav();
  const info = useSyncExternalStore(subscribeCatalog, catalogState);
  const scan = useSyncExternalStore(subscribeConsole, consoleState);
  const jobs = useSyncExternalStore(subscribeJobs, getJobs);
  const [section, setSection] = useState(remembered.section);
  const [sort, setSort] = useState(remembered.sort);
  useEffect(() => { if (!hide) setMood('browse'); }, [hide]);
  // Only sections with something in them; Everything first.
  const rail = useMemo(() => {
    const counts = new Map();
    for (const app of apps()) counts.set(sectionOf(app), (counts.get(sectionOf(app)) || 0) + 1);
    return [{...ALL, count: apps().length}, ...sections().filter(s => counts.get(s.id)).map(s => ({...s, count: counts.get(s.id)}))];
  }, [info.catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => {
    const pool = section === 'all' ? apps() : apps().filter(app => sectionOf(app) === section);
    const held = app => Number(Boolean(app.hold));
    return [...pool].sort((x, y) => held(x) - held(y) || SORTERS[sort](x, y));
  }, [info.catalog, section, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = useCallback(id => { remembered.section = id; setSection(id); }, []);
  const pickSort = useCallback(value => { remembered.sort = value; setSort(value); }, []);
  const open = useCallback(app => nav.push('app', {id: app.id}), [nav]);
  const jobOf = app => jobs.find(j => j.appId === app.id && (j.state === 'queued' || j.state === 'running')) || null;
  const rows = [];
  for (let i = 0; i < list.length; i += COLS) rows.push(list.slice(i, i + COLS));
  return (
    <FocusScope autoFocus restoreFocus focusKey="screen-browse" inert={covered}
      onBack={() => { focusKey('tab:browse'); return true; }}>
      <View className={hide ? 'hidden' : 'absolute inset-0'}>
        <ScrollView revealAlign="center" revealMargin={12} className="absolute" style={{left: px(CONTENT_X), top: px(104), width: px(RAIL_W), bottom: px(56)}}>
          <View className="gap-[6px] p-[10px] rounded-[24px] bg-ink/55 border border-white/10">
            {rail.map((s, i) => <RailItem key={s.id} section={s} count={s.count} picked={s.id === section} onPick={pick} first={i === 0} />)}
          </View>
        </ScrollView>
        <View className="absolute flex-row items-center" style={{left: px(GRID_X), right: px(CONTENT_X), top: px(104)}}>
          <Segmented width={120} value={sort} onPick={pickSort} keyPrefix="bsort" options={SORTS} />
        </View>
        <ScrollView revealAlign="center" revealMargin={16} className="absolute" style={{left: px(GRID_X), right: px(CONTENT_X), top: px(168), bottom: px(56)}}>
          <FocusScope focusKey="browse-grid" key={`${section}:${sort}`}>
            <View style={{gap: px(GAP), paddingTop: px(4), paddingBottom: px(40)}}>
              {rows.map((row, r) => (
                <View key={r} className="flex-row" style={{gap: px(GAP)}}>
                  {row.map((app, c) => <Tile key={app.id} app={app} status={scan.apps[app.id]} job={jobOf(app)} onOpen={open} first={r === 0 && c === 0} />)}
                </View>
              ))}
            </View>
          </FocusScope>
        </ScrollView>
        <View className="absolute right-[64px] bottom-[18px]">
          <Hints items={[['cross', 'Open'], ['options', 'Search'], ['shoulders', 'Sections']]} />
        </View>
      </View>
    </FocusScope>
  );
}
