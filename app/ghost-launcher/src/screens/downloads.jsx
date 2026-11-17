// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// The download queue as a glass sheet from the right (Square, or the ring in the top bar): the running
// job with its ring, steps, speed and time left; the waiting ones, which move earlier or later; the
// finished ones, with Retry for a failed one.
import {memo, useEffect, useSyncExternalStore} from 'react';
import {View, Text, Image, FocusScope, ScrollView, motion} from '@ps5-react/core';
import {Button, COLOR, Icon, ProgressBar, ProgressRing, px, size} from '../ui/kit.jsx';
import {frost} from '../ui/stage.jsx';
import {appById, iconOf} from '../data/catalog.js';
import {STEP_LABEL, cancel, clearFinished, getJobs, move, retry, subscribeJobs} from '../data/jobs.js';
import {showTag} from '../data/versions.js';
import {readable, washOf} from '../theme.js';
import {timeLeft} from './app.jsx';
import {play, modal, close} from '../../sounds.js';

const W = 520;
const ACTION = {install: 'Install', update: 'Update', reinstall: 'Reinstall', version: 'Install', remove: 'Remove', rollback: 'Roll back'};

const JobIcon = ({app}) => {
  const icon = app ? iconOf(app) : null;
  return icon ? <Image source={icon} style={{width: px(52), height: px(52), borderRadius: px(12)}} />
    : <View className="w-[52px] h-[52px] rounded-xl bg-white/10" />;
};

const Running = memo(function Running({job}) {
  const app = appById(job.appId);
  const tint = readable(washOf(app)[0]);
  return (
    <View className="gap-[14px] p-[18px] rounded-2xl bg-white/10 border border-white/15">
      <View className="flex-row items-center gap-[14px]">
        <JobIcon app={app} />
        <View className="flex-1 gap-[2px]">
          <Text numberOfLines={1} className="font-heavy text-[18px] text-snow">{job.name}</Text>
          <Text className="font-mid text-[14px] text-soft">{`${ACTION[job.action]}${job.tag ? ` ${showTag(job.tag)}` : ''}  ·  ${STEP_LABEL[job.step] || 'Starting'}`}</Text>
        </View>
        <ProgressRing fraction={job.progress} color={tint} size={58}>
          <Text className="font-heavy text-[13px] text-snow">{`${Math.round(job.progress * 100)}%`}</Text>
        </ProgressRing>
      </View>
      <ProgressBar fraction={job.progress} color={tint} />
      <View className="flex-row items-center">
        <Text className="flex-1 font-mid text-[13px] text-muted">
          {[job.step === 'download' && job.total ? `${size(job.received)} of ${size(job.total)}` : null,
            job.speed ? `${(job.speed / 1e6).toFixed(1)} MB/s` : null, timeLeft(job.eta)].filter(Boolean).join('  ·  ')}
        </Text>
        <Button label="Cancel" icon="close" focusKey={`dl:cancel:${job.id}`} autoFocus onPress={() => cancel(job.id)} />
      </View>
    </View>
  );
});

function Waiting({job, index, total}) {
  const app = appById(job.appId);
  return (
    <View className="flex-row items-center gap-[12px] p-[12px] rounded-2xl bg-white/5">
      <JobIcon app={app} />
      <View className="flex-1">
        <Text numberOfLines={1} className="font-semi text-[16px] text-snow">{job.name}</Text>
        <Text className="font-inter text-[13px] text-muted">{`${ACTION[job.action]}  ·  ${job.total ? size(job.total) : ''}`}</Text>
      </View>
      {index > 0 ? <View focusKey={`dl:up:${job.id}`} onPress={() => move(job.id, -1)} className="w-[40px] h-[40px] rounded-xl items-center justify-center border-2 border-transparent focused:border-snow">
        <Text className="font-heavy text-[18px] text-soft">↑</Text></View> : null}
      {index < total - 1 ? <View focusKey={`dl:down:${job.id}`} onPress={() => move(job.id, 1)} className="w-[40px] h-[40px] rounded-xl items-center justify-center border-2 border-transparent focused:border-snow">
        <Text className="font-heavy text-[18px] text-soft">↓</Text></View> : null}
      <View focusKey={`dl:cancel:${job.id}`} onPress={() => cancel(job.id)} className="w-[40px] h-[40px] rounded-xl items-center justify-center border-2 border-transparent focused:border-snow">
        <Icon name="close" size={18} color={COLOR.soft} />
      </View>
    </View>
  );
}

function Finished({job}) {
  const ok = job.state === 'done';
  return (
    <View className="flex-row items-center gap-[12px] px-[12px] py-[8px]">
      <View className="w-[26px] h-[26px] rounded-full items-center justify-center" style={{backgroundColor: ok ? '#4cc38a33' : '#ff5d7333'}}>
        <Icon name={ok ? 'check' : 'close'} size={15} color={ok ? COLOR.good : COLOR.bad} />
      </View>
      <View className="flex-1">
        <Text numberOfLines={1} className="font-semi text-[15px] text-snow">{job.name}</Text>
        <Text numberOfLines={1} className="font-inter text-[13px]" style={{color: ok ? COLOR.muted : COLOR.bad}}>
          {ok ? `${ACTION[job.action]} done${job.tag ? `, ${showTag(job.tag)}` : ''}` : job.error}
        </Text>
      </View>
      {!ok && job.error !== 'Cancelled' ? <Button label="Retry" icon="refresh" focusKey={`dl:retry:${job.id}`} onPress={() => retry(job.id)} /> : null}
    </View>
  );
}

export function DownloadsPanel({onClose}) {
  const jobs = useSyncExternalStore(subscribeJobs, getJobs);
  useEffect(() => { frost(true); play(modal); return () => { frost(false); play(close); }; }, []);
  const running = jobs.find(j => j.state === 'running');
  const waiting = jobs.filter(j => j.state === 'queued');
  const finished = jobs.filter(j => j.state === 'done' || j.state === 'failed').reverse().slice(0, 12);
  return (
    <FocusScope autoFocus trap focusKey="panel-downloads" onBack={() => { onClose(); return true; }}>
      <motion.View className="absolute top-0 bottom-0 right-0 gap-[16px] px-[28px] bg-panel/90 border-l border-white/15"
        style={{width: px(W), paddingTop: px(48)}} initial={{x: 80, opacity: 0}} animate={{x: 0, opacity: 1}}
        transition={{type: 'spring', stiffness: 260, damping: 28}}>
        <View className="flex-row items-center gap-[10px]">
          <Icon name="download" size={24} color={COLOR.snow} />
          <Text className="font-display text-[26px] text-snow">Downloads</Text>
          <View className="flex-1" />
          {finished.length ? <Button label="Clear" focusKey="dl:clear" onPress={clearFinished} /> : null}
        </View>
        <ScrollView revealAlign="center" revealMargin={12} style={{flex: 1}}>
          <View className="gap-[12px]" style={{paddingBottom: px(40)}}>
            {running ? <Running job={running} /> : null}
            {waiting.length ? <Text className="font-semi text-[15px] text-soft mt-[6px]">Waiting</Text> : null}
            {waiting.map((job, i) => <Waiting key={job.id} job={job} index={i} total={waiting.length} />)}
            {finished.length ? <Text className="font-semi text-[15px] text-soft mt-[6px]">Done</Text> : null}
            {finished.map(job => <Finished key={job.id} job={job} />)}
            {!running && !waiting.length && !finished.length ? (
              <View className="items-center gap-[8px]" style={{paddingTop: px(120)}}>
                <Icon name="download" size={36} color={COLOR.muted} />
                <Text className="font-semi text-[17px] text-soft">Nothing downloading</Text>
                <View focusKey="dl:empty" onPress={onClose} className="mt-[8px] px-[16px] h-[40px] rounded-xl justify-center border-2 border-transparent focused:border-snow">
                  <Text className="font-semi text-[14px] text-muted">Close</Text>
                </View>
              </View>
            ) : null}
          </View>
        </ScrollView>
      </motion.View>
    </FocusScope>
  );
}
