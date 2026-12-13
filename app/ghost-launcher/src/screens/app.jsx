// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// A project's page. Its art comes up sharper behind it; on the left what it is, what's new and what it
// needs (checked live on this console); on the right a glass panel with its state here, the one main
// button, and while it installs a ring, the four steps and the time left. Below the button: Versions,
// Roll back, Start with the console (payloads) and Remove.
import {memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {View, Text, Image, FocusScope, ScrollView, motion} from '@ps5-react/core';
import {Button, COLOR, Chip, Icon, ProgressRing, Switch, px, size} from '../ui/kit.jsx';
import {Dialog, frostedPage} from '../ui/dialog.jsx';
import {burstHere, lightFor, registerHalo} from '../ui/stage.jsx';
import {useNav} from '../ui/nav.jsx';
import {focusKey} from '../ui/focus.jsx';
import {notesSummary} from '../ui/notes.js';
import {Hints} from '../../ui.jsx';
import {appById, iconOf, latestOf, sectionName, sectionOf, shotsOf, sizeOf} from '../data/catalog.js';
import {checkNeed, consoleState, isRunning, subscribeConsole} from '../data/console.js';
import {STEP_LABEL, cancel, enqueue, getJobs, subscribeJobs} from '../data/jobs.js';
import {canRollBack} from '../data/install.js';
import {autoloads, setAutoload} from '../data/pm.js';
import {autoUpdates, markSeen, prefs, setAutoUpdate} from '../data/state.js';
import {ago, compareTags, showTag} from '../data/versions.js';
import {readable, washOf} from '../theme.js';
import {actionFor, runAction} from './actions.js';
import {play, done as doneSound, duckMusic, toggle as toggleSound} from '../../sounds.js';
import {showToast} from '../app/events.js';

const LEFT_W = 690;
const SHOT_GAP = 14, SHOT_W = Math.floor((LEFT_W - SHOT_GAP) / 2);
const PANEL_X = 820, PANEL_W = 396;

export function timeLeft(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '';
  if (seconds < 8) return 'a few seconds left';
  if (seconds < 90) return `about ${Math.max(10, Math.round(seconds / 5) * 5)} s left`;
  return `about ${Math.round(seconds / 60)} min left`;
}

const speedText = bps => (bps > 0 ? `${(bps / 1e6).toFixed(bps >= 1e7 ? 0 : 1)} MB/s` : '');

function Steps({job, color}) {
  const index = job.steps.indexOf(job.step);
  return (
    <View className="flex-row items-center gap-[6px]">
      {job.steps.map((step, i) => {
        const doneStep = i < index || job.state === 'done', now = i === index && job.state === 'running';
        return (
          <View key={step} className="flex-row items-center gap-[6px]">
            <View className="w-[18px] h-[18px] rounded-full items-center justify-center"
              style={{backgroundColor: doneStep ? color : now ? `${color}55` : '#ffffff1a', borderWidth: now ? px(2) : 0, borderColor: color}}>
              {doneStep ? <Icon name="check" size={11} color="#0d0c16" /> : null}
            </View>
            <Text className={now ? 'font-semi text-[13px] text-snow' : doneStep ? 'font-semi text-[13px] text-soft' : 'font-semi text-[13px] text-muted'}>{STEP_LABEL[step]}</Text>
            {i < job.steps.length - 1 ? <View className="w-[10px] h-[2px] rounded-full bg-white/20" /> : null}
          </View>
        );
      })}
    </View>
  );
}

function stateWord(app, status, job) {
  if (job?.state === 'running') return job.action === 'remove' ? 'Removing' : job.action === 'update' ? 'Updating' : 'Installing';
  if (job) return 'In the queue';
  if (status?.foreign) return 'Title ID in use';
  if (!status?.installed) return 'Not installed';
  if (status.updatable) return 'Update ready';
  if (app.kind === 'payload') return isRunning(app) ? 'Running' : 'Installed';
  return 'Installed';
}

function stateNote(app, status, latest) {
  if (status?.foreign) return `${status.foreign.name || 'Another app'} has ${app.titleId} on this console`;
  if (!status?.installed) return latest ? `${showTag(latest.tag)} · ${size(sizeOf(latest))}` : '';
  const have = status.tag ? showTag(status.tag) : 'an earlier version';
  if (status.updatable && latest) return `${have} here, ${showTag(latest.tag)} is out`;
  return status.tag ? `${have}, the newest` : 'Installed by hand';
}

const Panel = memo(function Panel({app, status, job, onVersions, onRemove, onReplace}) {
  const [a] = washOf(app);
  const tint = readable(a);
  const latest = latestOf(app);
  const [keep, setKeep] = useState(() => autoUpdates(app.id));
  const action = actionFor(app, status, job);
  const running = job?.state === 'running';
  const held = Boolean(app.hold && !status?.installed);
  const slots = useMemo(() => [...new Set((app.releases || []).flatMap(r => r.assets.filter(x => x.install === 'payload' && x.autoload !== 'no').map(x => x.slot)))], [app]);
  const [boot, setBoot] = useState(() => slots.length > 0 && slots.every(autoloads));
  useEffect(() => registerHalo('page:main', tint, 16), [tint]);
  const toggleBoot = () => {
    const on = !boot;
    slots.forEach(slot => setAutoload(slot, on));
    setBoot(on);
    play(toggleSound);
    showToast(on ? `${app.short || app.name} starts with the console` : `${app.short || app.name} no longer starts with the console`);
  };
  return (
    <View className="absolute gap-[16px] p-[26px] rounded-[26px] bg-ink/60 border border-white/15"
      style={{left: px(PANEL_X), top: px(108), width: px(PANEL_W)}}>
      <View className="flex-row items-center gap-[16px]">
        {job ? (
          <ProgressRing fraction={job.progress} color={tint} size={76}>
            <Text className="font-heavy text-[16px] text-snow">{`${Math.round(job.progress * 100)}%`}</Text>
          </ProgressRing>
        ) : (
          <View className="w-[64px] h-[64px] rounded-full items-center justify-center border-2"
            style={{borderColor: held ? '#ffffff33' : status?.updatable ? COLOR.gold : status?.installed ? COLOR.good : `${tint}aa`}}>
            <Icon name={held ? 'lock' : status?.updatable ? 'refresh' : status?.installed ? 'check' : 'download'} size={30}
              color={held ? COLOR.muted : status?.updatable ? COLOR.gold : status?.installed ? COLOR.good : COLOR.snow} />
          </View>
        )}
        <View className="flex-1 gap-[4px]">
          <Text numberOfLines={2} className={held ? 'font-display text-[22px] text-soft' : 'font-display text-[26px] text-snow'}>{held ? app.hold : stateWord(app, status, job)}</Text>
          <Text numberOfLines={2} className="font-mid text-[14px] text-soft">
            {running ? [job.step === 'download' ? `${size(job.received)} of ${size(job.total)}` : STEP_LABEL[job.step], speedText(job.speed), timeLeft(job.eta)].filter(Boolean).join('  ·  ')
              : held ? '' : stateNote(app, status, latest)}
          </Text>
        </View>
      </View>
      {job ? <Steps job={job} color={tint} /> : null}
      <View className="flex-row gap-[12px]">
        {job ? (
          <Button label="Cancel" icon="close" focusKey="page:main" autoFocus onPress={() => cancel(job.id)} />
        ) : held ? (
          <Button icon="layers" label="Versions" focusKey="page:main" autoFocus onPress={onVersions} />
        ) : (
          <Button primary color={a} icon={action.icon} label={action.label} focusKey="page:main" autoFocus
            disabled={action.disabled} onPress={() => (action.kind === 'replace' ? onReplace() : runAction(app, action))} />
        )}
      </View>
      <View className="h-[1px] bg-white/10" />
      <View className="gap-[8px]">
        <Row icon="layers" label="Versions" detail={`${(app.releases || []).length} releases`} onPress={onVersions} />
        {status?.installed && !app.self ? (
          <Row icon="refresh" label="Keep it updated" detail={prefs.autoUpdate ? 'On for every app in Settings' : null}
            right={<Switch on={prefs.autoUpdate || keep} />}
            onPress={() => { if (prefs.autoUpdate) return; setAutoUpdate(app.id, !keep); setKeep(!keep); play(toggleSound); }} />
        ) : null}
        {app.kind === 'app' && !status?.foreign && canRollBack(app) && !job ? (
          <Row icon="rollback" label="Roll back" onPress={() => enqueue(app, 'rollback')} />
        ) : null}
        {slots.length && status?.installed ? (
          <Row icon="power" label="Start with the console" right={<Switch on={boot} />} onPress={toggleBoot} />
        ) : null}
        {status?.installed && !job && !app.self ? <Row icon="trash" label="Remove" onPress={onRemove} danger /> : null}
      </View>
    </View>
  );
});

function Row({icon, label, detail, right, onPress, danger}) {
  return (
    <View onPress={onPress} className="flex-row items-center gap-[12px] h-[48px] px-[14px] rounded-xl border-2 border-transparent focused:border-snow focused:bg-white/10">
      <Icon name={icon} size={20} color={danger ? COLOR.bad : COLOR.soft} />
      <View className="flex-1">
        <Text className={danger ? 'font-semi text-[15px] text-bad' : 'font-semi text-[15px] text-snow'}>{label}</Text>
        {detail ? <Text numberOfLines={1} className="font-inter text-[12px] text-muted">{detail}</Text> : null}
      </View>
      {right || <Icon name="chevron" size={16} color={COLOR.muted} />}
    </View>
  );
}

function Need({need}) {
  const scan = useSyncExternalStore(subscribeConsole, consoleState); // eslint-disable-line no-unused-vars
  const result = checkNeed(need);
  const color = result.ok === true ? COLOR.good : result.ok === false ? COLOR.warn : COLOR.muted;
  return (
    <View className="flex-row items-center gap-[12px] min-h-[34px]">
      <View className="w-[22px] h-[22px] rounded-full items-center justify-center" style={{backgroundColor: `${color}26`}}>
        <Icon name={result.ok === true ? 'check' : result.ok === false ? 'warning' : 'info'} size={13} color={color} />
      </View>
      <View className="flex-1">
        <Text className="font-semi text-[15px] text-snow">{result.label}</Text>
        {result.hint ? <Text numberOfLines={1} className="font-inter text-[13px]" style={{color: result.ok === false ? COLOR.warn : COLOR.muted}}>{result.hint}</Text> : null}
      </View>
    </View>
  );
}

export function AppScreen({params, hide, covered}) {
  const nav = useNav();
  const app = appById(params.id);
  const scan = useSyncExternalStore(subscribeConsole, consoleState);
  const jobs = useSyncExternalStore(subscribeJobs, getJobs);
  const [dialog, setDialog] = useState(params.ask || null);
  const status = app ? scan.apps[app.id] : null;
  const job = app ? jobs.find(j => j.appId === app.id && (j.state === 'queued' || j.state === 'running')) : null;
  const finished = useRef(null);
  useEffect(() => { if (app && !hide) lightFor(app, 'page'); }, [app, hide]);
  useEffect(() => { const latest = latestOf(app); if (latest) markSeen(app.id, latest.tag); }, [app]);
  // A job for this project finishing while its page is open: sparks, the chime, the music dips.
  useEffect(() => {
    const last = app ? [...jobs].reverse().find(j => j.appId === app.id) : null;
    if (!last || finished.current === last.id || last.state !== 'done') return;
    finished.current = last.id;
    if (Date.now() - last.finishedAt > 3000) return;
    play(doneSound);
    duckMusic();
    burstHere(app);
  }, [jobs, app]);
  const onBack = useCallback(() => { if (dialog) { setDialog(null); return true; } return nav.pop(); }, [dialog, nav]);
  if (!app) return null;
  const latest = latestOf(app);
  const [a] = washOf(app);
  const tint = readable(a);
  const icon = iconOf(app);
  const notes = latest ? notesSummary(latest.notes, 4) : [];
  const chips = [latest ? showTag(latest.tag) : null, latest ? size(sizeOf(latest)) : null, app.titleId,
    app.kind === 'payload' && sectionOf(app) !== 'payloads' ? 'Payload' : null, sectionName(sectionOf(app))].filter(Boolean);
  const shots = shotsOf(app);
  const pcCopy = (app.needs || []).some(n => n.check === 'path');
  return (
    <FocusScope autoFocus focusKey="screen-app" inert={covered} onBack={onBack}>
      <View className={hide || frostedPage(dialog === 'remove' || Boolean(dialog === 'replace' && status?.foreign)) ? 'hidden' : 'absolute inset-0'}>
        <View className="absolute left-0 top-0 bottom-0 w-[800px] bg-gradient-to-r from-ink/75 via-ink/45 to-transparent" pointerEvents="none" />
        <ScrollView revealAlign="start" revealMargin={24} className="absolute" style={{left: px(64), top: px(0), width: px(LEFT_W), bottom: 0}}>
          <View className="gap-[18px]" style={{paddingTop: px(56), paddingBottom: px(120)}}>
            <motion.View className="flex-row items-center gap-[20px]" initial={{opacity: 0, y: 14}} animate={{opacity: 1, y: 0}}
              transition={{type: 'tween', duration: 0.35, ease: 'easeOut'}}>
              {icon ? <Image source={icon} style={{width: px(112), height: px(112), borderRadius: px(26)}} /> : null}
              <View className="flex-1 gap-[6px]">
                <Text numberOfLines={2} className="font-display text-[42px] leading-[48px] text-snow">{app.name}</Text>
                {latest ? <Text className="font-mid text-[15px] text-soft">{`${app.author || 'theghostonline'}${app.origin === 'community' ? '  ·  GitHub' : ''}  ·  Released ${ago(latest.date)}`}</Text> : null}
              </View>
            </motion.View>
            <View className="flex-row flex-wrap gap-[8px]">
              {app.origin === 'community' ? <Chip tone="accent">Community</Chip> : null}
              {app.verified ? <Chip tone="good">Verified developer</Chip> : null}
              {chips.map(chip => <Chip key={chip}>{chip}</Chip>)}
              {app.origin === 'community' && app.license ? <Chip>{app.license}</Chip> : null}
              {app.checks?.kernel ? <Chip tone="warn">Kernel access</Chip> : null}
              {pcCopy ? <Chip tone="warn">Needs your own PC copy</Chip> : null}
            </View>
            {app.hold ? (
              <View className="flex-row gap-[12px] p-[16px] rounded-2xl bg-white/5 border border-white/15">
                <Icon name="lock" size={20} color={COLOR.soft} />
                <Text className="flex-1 font-inter text-[16px] leading-[23px] text-soft">{app.holdNote || app.hold}</Text>
              </View>
            ) : null}
            {(app.about?.length ? app.about : [app.tagline]).filter(Boolean).map(p => (
              <Text key={p} className="font-inter text-[17px] leading-[26px] text-snow/90">{p}</Text>
            ))}
            {notes.length ? (
              <View focusKey="page:news" onPress={() => nav.push('versions', {id: app.id})}
                className="gap-[10px] p-[20px] rounded-2xl bg-white/5 border-2 border-white/10 focused:border-snow">
                <View className="flex-row items-center gap-[10px]">
                  <Text className="flex-1 font-heavy text-[18px] text-snow">{`What's new in ${showTag(latest.tag)}`}</Text>
                  <Icon name="chevron" size={16} color={COLOR.muted} />
                </View>
                {notes.map(line => (
                  <View key={line} className="flex-row gap-[10px]">
                    <View className="w-[6px] h-[6px] rounded-full mt-[9px]" style={{backgroundColor: tint}} />
                    <Text className="flex-1 font-inter text-[16px] leading-[23px] text-snow">{line}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {(app.highlights || []).length ? (
              <View className="gap-[8px]">
                {app.highlights.map(h => (
                  <View key={h} className="flex-row gap-[10px]">
                    <Icon name="check" size={16} color={tint} />
                    <Text className="flex-1 font-inter text-[16px] leading-[22px] text-snow/90">{h}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {shots.length ? (
              <View className="flex-row flex-wrap" style={{gap: px(SHOT_GAP)}}>
                {shots.map((shot, i) => (
                  <View key={shot.uri} focusKey={`page:shot${i}`} onPress={() => nav.push('shot', {id: app.id, index: i})}
                    className="rounded-[14px] border-2 border-transparent focused:border-snow overflow-hidden"
                    style={{width: px(SHOT_W), height: px(SHOT_W * 9 / 16)}}>
                    <Image source={shot} resizeMode="cover" style={{width: px(SHOT_W) - 4, height: px(SHOT_W * 9 / 16) - 4}} />
                  </View>
                ))}
              </View>
            ) : null}
            {(app.needs || []).length ? (
              <View focusKey="page:needs" onPress={() => {}} className="gap-[6px] p-[18px] rounded-2xl bg-white/5 border-2 border-white/10 focused:border-white/40">
                <Text className="font-heavy text-[18px] text-snow">You need</Text>
                {app.needs.map(need => <Need key={need.check + (need.label || need.info || '')} need={need} />)}
              </View>
            ) : null}
          </View>
        </ScrollView>
        <FocusScope focusKey="page-panel">
          <Panel app={app} status={status} job={job} onVersions={() => nav.push('versions', {id: app.id})}
            onRemove={() => setDialog('remove')} onReplace={() => setDialog('replace')} />
        </FocusScope>
        <View className="absolute right-[64px] bottom-[18px]">
          <Hints items={[['cross', 'Select'], ['circle', 'Back']]} />
        </View>
      </View>
      {dialog === 'replace' && status?.foreign ? (
        <Dialog focusKey="dialog-replace" title={`Replace ${status.foreign.name || 'the app'}?`} color={COLOR.warn} onClose={() => setDialog(null)}>
          <Text className="font-inter text-[16px] leading-[23px] text-soft">
            {`${status.foreign.name || 'Another app'} uses the same title ID (${app.titleId}), so only one of them can be on this console. ${app.short || app.name} takes its place. Roll back brings it back.`}
          </Text>
          <View className="flex-row gap-[12px]">
            <Button label="Cancel" focusKey="dialog-replace:cancel" autoFocus onPress={() => setDialog(null)} />
            <Button primary color={a} icon="download" label="Replace" focusKey="dialog-replace:ok"
              onPress={() => { setDialog(null); runAction(app, {kind: 'replace'}); setTimeout(() => focusKey('page:main'), 50); }} />
          </View>
        </Dialog>
      ) : null}
      {dialog === 'remove' ? (
        <Dialog focusKey="dialog-remove" title={`Remove ${app.short || app.name}?`} color={COLOR.bad} onClose={() => setDialog(null)}>
          <Text className="font-inter text-[16px] leading-[23px] text-soft">
            {app.kind === 'payload' ? 'Its payloads leave Payload Manager and stop starting with the console.'
              : 'The app leaves this console. Your saves and settings stay, so a reinstall picks up where you were.'}
          </Text>
          <View className="flex-row gap-[12px]">
            <Button label="Cancel" focusKey="dialog-remove:cancel" autoFocus onPress={() => setDialog(null)} />
            <Button primary color="#e5484d" icon="trash" label="Remove" focusKey="dialog-remove:ok"
              onPress={() => { setDialog(null); enqueue(app, 'remove'); setTimeout(() => focusKey('page:main'), 50); }} />
          </View>
        </Dialog>
      ) : null}
    </FocusScope>
  );
}

// --- a screenshot, full screen -------------------------------------------------------------------------

/** One screenshot over the whole screen: Cross shows the next one, Circle goes back to the page. */
export function ShotScreen({params, hide, covered}) {
  const nav = useNav();
  const app = appById(params.id);
  const shots = shotsOf(app);
  const [index, setIndex] = useState(params.index || 0);
  if (!app || !shots.length) return null;
  const shot = shots[index % shots.length];
  return (
    <FocusScope autoFocus focusKey="screen-shot" inert={covered} onBack={() => nav.pop()}>
      <View className={hide ? 'hidden' : 'absolute inset-0 bg-ink'}>
        <View focusKey="shot:frame" autoFocus onPress={() => setIndex(i => (i + 1) % shots.length)} className="absolute inset-0">
          <Image source={shot} resizeMode="contain" style={{position: 'absolute', left: 0, top: 0, width: px(1280), height: px(720)}} />
        </View>
        <View className="absolute right-[64px] bottom-[18px]">
          <Hints items={[shots.length > 1 ? ['cross', `Next  ${index % shots.length + 1}/${shots.length}`] : null, ['circle', 'Back']]} />
        </View>
      </View>
    </FocusScope>
  );
}

// --- every release ------------------------------------------------------------------------------------

export function VersionsScreen({params, hide, covered}) {
  const nav = useNav();
  const app = appById(params.id);
  const scan = useSyncExternalStore(subscribeConsole, consoleState);
  const [pick, setPick] = useState(null);
  if (!app) return null;
  const status = scan.apps[app.id];
  const [a] = washOf(app);
  const tint = readable(a);
  // Newest first: the forge lists releases by when they were made, not by version.
  const releases = [...(app.releases || [])].sort((x, y) => compareTags(y.tag, x.tag));
  return (
    <FocusScope autoFocus focusKey="screen-versions" inert={covered} onBack={() => { if (pick) { setPick(null); return true; } return nav.pop(); }}>
      <View className={hide || frostedPage(Boolean(pick)) ? 'hidden' : 'absolute inset-0'}>
        <View className="absolute inset-0 bg-ink/55" pointerEvents="none" />
        <View className="absolute flex-row items-center gap-[14px]" style={{left: px(64), top: px(52)}}>
          <View className="w-[4px] h-[26px] rounded-full" style={{backgroundColor: tint}} />
          <Text className="font-display text-[32px] text-snow">{`${app.short || app.name} versions`}</Text>
        </View>
        <ScrollView revealAlign="start" revealMargin={20} className="absolute" style={{left: px(64), right: px(64), top: px(112), bottom: px(60)}}>
          <View className="gap-[14px]" style={{paddingBottom: px(40)}}>
            {releases.map((release, i) => {
              const here = status?.tag === release.tag;
              return (
                <View key={release.tag} focusKey={`version:${release.tag}`} autoFocus={i === 0}
                  onPress={() => { if (!app.hold) setPick(release); }}
                  className="gap-[8px] p-[20px] rounded-2xl bg-white/5 border-2 border-white/10 focused:border-snow focused:bg-white/10">
                  <View className="flex-row items-center gap-[12px]">
                    <Text className="font-display text-[22px] text-snow">{showTag(release.tag)}</Text>
                    {i === 0 ? <Chip tone="good">Newest</Chip> : null}
                    {release.pre ? <Chip>Beta</Chip> : null}
                    {here ? <Chip tone="warn">On this console</Chip> : null}
                    <View className="flex-1" />
                    <Text className="font-mid text-[14px] text-muted">{`${size(sizeOf(release))}  ·  ${ago(release.date)}`}</Text>
                  </View>
                  {notesSummary(release.notes, 3).map(line => (
                    <Text key={line} numberOfLines={2} className="font-inter text-[15px] leading-[21px] text-soft">{`•  ${line}`}</Text>
                  ))}
                </View>
              );
            })}
          </View>
        </ScrollView>
        <View className="absolute right-[64px] bottom-[18px]">
          <Hints items={[app.hold ? null : ['cross', 'Install this version'], ['circle', 'Back']]} />
        </View>
      </View>
      {pick ? (
        <Dialog focusKey="dialog-version" title={`Install ${showTag(pick.tag)}?`} color={tint} onClose={() => setPick(null)}>
          <Text className="font-inter text-[16px] leading-[23px] text-soft">
            {status?.installed ? `It replaces ${status.tag ? showTag(status.tag) : 'the version'} on this console. You can roll back after.` : `${size(sizeOf(pick))} to download.`}
          </Text>
          <View className="flex-row gap-[12px]">
            <Button label="Cancel" focusKey="dialog-version:cancel" autoFocus onPress={() => setPick(null)} />
            <Button primary color={a} icon="download" label="Install" focusKey="dialog-version:ok"
              onPress={() => { const tag = pick.tag; setPick(null); enqueue(app, 'version', tag); nav.pop(); }} />
          </View>
        </Dialog>
      ) : null}
    </FocusScope>
  );
}

export {prefs};
