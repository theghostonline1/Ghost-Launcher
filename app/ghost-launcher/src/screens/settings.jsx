// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Settings: General (sound, music, vibration, light, motion, updates, betas), Storage (where new apps
// go), About (versions, the catalog, support, credits).
import {useEffect, useMemo, useState, useSyncExternalStore} from 'react';
import {View, Text, Image, FocusScope, ScrollView, Stage, FileSystem} from '@ps5-react/core';
import {COLOR, CONTENT_X, Icon, Segmented, Switch, px, size} from '../ui/kit.jsx';
import {setMood, lightFor, hasStage} from '../ui/stage.jsx';
import {focusKey} from '../ui/focus.jsx';
import {Hints} from '../../ui.jsx';
import donateQr from '../../assets/donate-qr.png';
import {catalogState, refreshCatalog, subscribeCatalog} from '../data/catalog.js';
import {ROOTS} from '../data/console.js';
import {getState, prefs, setPref, subscribe} from '../data/state.js';
import {VERSION} from '../version.js';
import {appEvents} from '../app/events.js';
import {play, toggle as toggleSound, setMusicVolume, startMusic, stopMusic} from '../../sounds.js';

const SECTIONS = [
  {key: 'general', label: 'General', icon: 'sliders'},
  {key: 'storage', label: 'Storage', icon: 'drive'},
  {key: 'about', label: 'About', icon: 'info'},
];
const VOLUMES = [{value: 0.2, label: 'Low'}, {value: 0.35, label: 'Medium'}, {value: 0.55, label: 'High'}];

function Row({label, note, right, onPress, focusKey: key}) {
  return (
    <View focusKey={key} onPress={onPress}
      className="flex-row items-center gap-[16px] min-h-[62px] px-[20px] py-[10px] rounded-2xl bg-white/5 border-2 border-transparent focused:border-snow focused:bg-white/10">
      <View className="flex-1 gap-[2px]">
        <Text className="font-semi text-[17px] text-snow">{label}</Text>
        {note ? <Text numberOfLines={2} className="font-inter text-[13px] text-muted">{note}</Text> : null}
      </View>
      {right}
    </View>
  );
}

function SwitchRow({pref, label, after}) {
  useSyncExternalStore(subscribe, getState);
  const on = Boolean(prefs[pref]);
  return (
    <Row label={label} focusKey={`set:${pref}`} right={<Switch on={on} />}
      onPress={() => { setPref(pref, !on); play(toggleSound); after?.(!on); }} />
  );
}

function General() {
  const [volume, setVolume] = useState(prefs.musicVolume);
  return (
    <View className="gap-[10px]">
      <SwitchRow pref="sounds" label="Interface sounds" />
      <SwitchRow pref="music" label="Background music" after={on => (on ? startMusic() : stopMusic())} />
      <Row label="Music volume" focusKey="set:volume" right={(
        <Segmented width={92} value={volume} keyPrefix="vol" options={VOLUMES}
          onPick={v => { setVolume(v); setPref('musicVolume', v); setMusicVolume(v); }} />
      )} />
      <SwitchRow pref="vibration" label="Vibration" />
      <SwitchRow pref="lightBar" label="Controller light in the app's colour" />
      <SwitchRow pref="motion" label="Motion" after={on => { try { if (hasStage()) Stage.setMotion(on); } catch { /* none */ } }} />
      <SwitchRow pref="autoUpdate" label="Keep every app updated" />
      <SwitchRow pref="checkStore" label="Tell me when Ghost Launcher has an update" />
      <SwitchRow pref="betas" label="Show betas" />
      <SwitchRow pref="community" label="Show community apps" />
      <SwitchRow pref="stats" label="Count my installs (anonymous)" />
    </View>
  );
}

function drivesHere() {
  const out = [];
  for (const root of ROOTS) {
    const path = `${root}/homebrew`;
    if (root !== '/data' && !FileSystem.exists(root)) continue;
    let free = null;
    try { free = FileSystem.diskUsage(root).free; } catch { /* unknown */ }
    const label = root === '/data' ? 'Console storage' : root.startsWith('/mnt/ext') ? (root === '/mnt/ext1' ? 'M.2 SSD' : 'Extended storage') : `USB drive ${Number(root.slice(-1)) + 1}`;
    out.push({path, label, free});
  }
  return out;
}

function Storage() {
  useSyncExternalStore(subscribe, getState);
  const drives = useMemo(drivesHere, []);
  return (
    <View className="gap-[10px]">
      <Text className="font-inter text-[15px] text-soft">New apps go here. An update stays where its app is.</Text>
      {drives.map(d => {
        const on = prefs.installTo === d.path;
        return (
          <Row key={d.path} label={d.label} note={`${d.path}${d.free ? `  ·  ${size(d.free)} free` : ''}`} focusKey={`drive:${d.path}`}
            right={<View className={on ? 'w-[22px] h-[22px] rounded-full bg-accent items-center justify-center' : 'w-[22px] h-[22px] rounded-full border-2 border-muted'}>
              {on ? <Icon name="check" size={14} color="#ffffff" /> : null}</View>}
            onPress={() => { setPref('installTo', d.path); play(toggleSound); }} />
        );
      })}
    </View>
  );
}

function About() {
  const info = useSyncExternalStore(subscribeCatalog, catalogState);
  const catalog = info.catalog;
  const checked = info.checking ? 'Checking now' : info.origin === 'live' ? 'Up to date' : info.error ? 'Couldn\'t reach theghostonline.dev' : '';
  return (
    <View className="gap-[10px]">
      <Row label="Ghost Launcher" note={`Version ${VERSION}`} focusKey="about:version"
        right={<Text className="font-semi text-[14px] text-muted">Check for updates</Text>}
        onPress={() => refreshCatalog().then(() => appEvents.emit('self-check', {manual: true}))} />
      <Row label="Catalog" focusKey="about:catalog" onPress={() => refreshCatalog()}
        note={catalog ? [`${catalog.apps.length} projects`, checked].filter(Boolean).join('  ·  ') : 'Not loaded'} />
      <View className="flex-row items-center gap-[20px] p-[20px] rounded-2xl bg-white/5">
        <Image source={donateQr} style={{width: px(112), height: px(112), borderRadius: px(10)}} />
        <View className="flex-1 gap-[6px]">
          <Text className="font-semi text-[17px] text-snow">If any of this made your PS5 better</Text>
          <Text className="font-inter text-[14px] leading-[20px] text-muted">You can buy me a coffee. Scan the code with your phone.</Text>
        </View>
      </View>
      <View className="gap-[4px] p-[20px] rounded-2xl bg-white/5">
        <Text className="font-semi text-[15px] text-snow">Built with</Text>
        <Text className="font-inter text-[13px] leading-[19px] text-muted">
          PS5 React by half144 (GPL-3.0) and Embedded React by Cory Lamming (Apache-2.0). Inter and Archivo
          fonts (SIL Open Font License). stb_vorbis and stb_image (public domain). The sounds and the music
          are made by Ghost Launcher's own tools.
        </Text>
      </View>
    </View>
  );
}

const PAGES = {general: General, storage: Storage, about: About};

export function SettingsScreen({hide, covered}) {
  const [section, setSection] = useState('general');
  useEffect(() => { if (!hide) { lightFor(null, 'calm'); setMood('calm'); } }, [hide]);
  const Page = PAGES[section];
  return (
    <FocusScope autoFocus restoreFocus focusKey="screen-settings" inert={covered}
      onBack={() => { focusKey('tab:settings'); return true; }}>
      <View className={hide ? 'hidden' : 'absolute inset-0'}>
        <View className="absolute gap-[8px] p-[10px] rounded-[24px] bg-ink/55 border border-white/10" style={{left: px(CONTENT_X), top: px(104), width: px(280)}}>
          {SECTIONS.map((s, i) => (
            <View key={s.key} focusKey={`side:${s.key}`} autoFocus={i === 0} onFocus={() => setSection(s.key)} onPress={() => focusKey(`page-${s.key}`)}
              nextFocusRight={`page-${s.key}`}
              className={section === s.key
                ? 'flex-row items-center gap-[12px] h-[56px] px-[14px] rounded-2xl bg-white/15 border-2 border-transparent focused:border-snow'
                : 'flex-row items-center gap-[12px] h-[56px] px-[14px] rounded-2xl border-2 border-transparent focused:border-snow'}>
              <Icon name={s.icon} size={20} color={section === s.key ? COLOR.snow : COLOR.muted} />
              <Text className={section === s.key ? 'font-semi text-[16px] text-snow' : 'font-semi text-[16px] text-soft'}>{s.label}</Text>
            </View>
          ))}
        </View>
        <ScrollView revealAlign="center" revealMargin={16} className="absolute" style={{left: px(CONTENT_X + 310), right: px(CONTENT_X), top: px(104), bottom: px(56)}}>
          <FocusScope focusKey={`page-${section}`} key={section}>
            <View style={{paddingBottom: px(40)}}><Page /></View>
          </FocusScope>
        </ScrollView>
        <View className="absolute right-[64px] bottom-[18px]">
          <Hints items={[['cross', 'Select'], ['circle', 'Back'], ['shoulders', 'Sections']]} />
        </View>
      </View>
    </FocusScope>
  );
}
