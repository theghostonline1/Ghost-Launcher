// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Search (Options from any main screen): the controller keyboard on the left, results on the right as
// you type, matched on the name, the developer, the section, tags and the short texts.
import {useCallback, useEffect, useMemo, useState, useSyncExternalStore} from 'react';
import {View, Text, FocusScope, ScrollView} from '@ps5-react/core';
import {COLOR, CONTENT_X, Icon, px} from '../ui/kit.jsx';
import {Keyboard} from '../ui/keyboard.jsx';
import {lightFor, setMood} from '../ui/stage.jsx';
import {useNav} from '../ui/nav.jsx';
import {Hints} from '../../ui.jsx';
import {catalogState, search, subscribeCatalog} from '../data/catalog.js';
import {consoleState, subscribeConsole} from '../data/console.js';
import {getJobs, subscribeJobs} from '../data/jobs.js';
import {LibraryRow} from './library.jsx';

let lastQuery = '';
const KB_W = 7 * 54 + 6 * 6 + 24;

export function SearchScreen({hide, covered}) {
  const nav = useNav();
  const info = useSyncExternalStore(subscribeCatalog, catalogState);
  const scan = useSyncExternalStore(subscribeConsole, consoleState);
  const jobs = useSyncExternalStore(subscribeJobs, getJobs);
  const [query, setQuery] = useState(lastQuery);
  const change = useCallback(next => { lastQuery = next; setQuery(next); }, []);
  useEffect(() => { if (!hide) setMood('calm'); }, [hide]);
  const results = useMemo(() => search(query), [query, info.catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = useCallback(app => nav.push('app', {id: app.id}), [nav]);
  const onFocus = useCallback(app => lightFor(app, 'calm'), []);
  return (
    <FocusScope autoFocus restoreFocus focusKey="screen-search" inert={covered} onBack={() => nav.pop()}>
      <View className={hide ? 'hidden' : 'absolute inset-0'}>
        <View className="absolute gap-[16px]" style={{left: px(CONTENT_X), top: px(48), width: px(KB_W)}}>
          <View className="flex-row items-center gap-[12px] h-[58px] px-[18px] rounded-2xl bg-ink/60 border-2 border-white/15">
            <Icon name="search" size={22} color={COLOR.soft} />
            <Text numberOfLines={1} className={query ? 'flex-1 font-semi text-[20px] text-snow' : 'flex-1 font-mid text-[18px] text-muted'}>
              {query || 'Search apps, developers, sections'}
            </Text>
          </View>
          <Keyboard value={query} onChange={change} autoFocus />
        </View>
        <ScrollView revealAlign="center" revealMargin={16} className="absolute" style={{left: px(CONTENT_X + KB_W + 30), right: px(CONTENT_X), top: px(48), bottom: px(56)}}>
          <FocusScope focusKey="search-results">
            <View className="gap-[12px]" style={{paddingBottom: px(40)}}>
              {results.map(app => (
                <LibraryRow key={app.id} prefix="find" app={app} status={scan.apps[app.id]} onOpen={open} onFocus={onFocus}
                  job={jobs.find(j => j.appId === app.id && (j.state === 'queued' || j.state === 'running'))} />
              ))}
              {query.trim() && !results.length ? (
                <View className="items-center gap-[10px]" style={{paddingTop: px(80)}}>
                  <Icon name="search" size={40} color={COLOR.muted} />
                  <Text className="font-heavy text-[20px] text-snow">Nothing matches "{query.trim()}"</Text>
                </View>
              ) : null}
            </View>
          </FocusScope>
        </ScrollView>
        <View className="absolute right-[64px] bottom-[18px]">
          <Hints items={[['cross', 'Type'], ['square', 'Delete'], ['triangle', 'Space'], ['circle', 'Back']]} />
        </View>
      </View>
    </FocusScope>
  );
}
