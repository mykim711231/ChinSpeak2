import { useCallback, useEffect, useRef, useState } from 'react';
import { onPlaybackExit, playbackDelay } from '../lib/playbackLifecycle';
import { speakAsync, speakDialogueB, stopSpeak } from '../lib/tts';
import { LISTENING_PASSES, type ListeningPass } from '../lib/learningListening';
import { useOfflineStore } from '../stores/useOfflineStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import type { Verse } from '../types/lesson';

/** 0..n-1 순서. shuffle 이면 섞되 원래 순서와 같아지지 않게 한다. */
function order(n: number, shuffle: boolean): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  if (!shuffle || n < 2) return a;
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (a.every((v, i) => v === i)) [a[0], a[1]] = [a[1], a[0]];
  return a;
}

/** 표시 전환은 학습 화면 안에서만 적용하고 저장된 표시 설정은 바꾸지 않는다. */
export function useLessonPlayback(verses: Verse[], scope: string, passes: ListeningPass[] = LISTENING_PASSES, speakers?: (string | undefined)[]) {
  const [current, setCurrent] = useState<{ index: number; pass: number | null; step: number } | null>(null);
  const [finished, setFinished] = useState<'learning' | 'once' | null>(null);
  const session = useRef<AbortController | null>(null);
  const checkpoint = useRef<{ mode: 'once' | 'learning'; withKo: boolean; orders: number[][]; pass: number; step: number } | null>(null);
  const cancel = useCallback(() => { session.current?.abort(); session.current = null; stopSpeak(); }, []);
  const pause = useCallback(() => {
    if (!session.current) return;
    cancel();
    setCurrent(null);
  }, [cancel]);
  useEffect(() => onPlaybackExit(pause), [pause]);
  const stop = useCallback(() => {
    checkpoint.current = null;
    cancel();
    setCurrent(null);
    setFinished(null);
  }, [cancel]);

  useEffect(() => {
    setCurrent(null);
    setFinished(null);
    return () => { checkpoint.current = null; cancel(); };
  }, [scope, cancel]);

  const play = async (mode: 'once' | 'learning', opts: { withKo?: boolean } = {}) => {
    if (document.hidden || !verses.length) return;
    cancel();
    const controller = new AbortController();
    session.current = controller;
    const { signal } = controller;
    setFinished(null);
    const withKo = !!opts.withKo;
    const rounds = mode === 'learning' ? passes.length : 1;
    const previous = checkpoint.current;
    const run = previous?.mode === mode && previous.withKo === withKo ? previous : {
      mode, withKo, orders: Array.from({ length: rounds }, (_, pass) => order(verses.length, mode === 'learning' && !!passes[pass]?.shuffle)),
      pass: 0, step: 0,
    };
    checkpoint.current = run;
    try {
      for (let pass = run.pass; pass < rounds; pass++) {
        const cfg = mode === 'learning' ? passes[pass] : undefined;
        const seq = run.orders[pass];
        for (let step = pass === run.pass ? run.step : 0; step < seq.length; step++) {
          const index = seq[step];
          if (signal.aborted) return;
          run.pass = pass;
          run.step = step;
          setCurrent({ index, pass: cfg ? pass : null, step });
          const lead = cfg ? (cfg.leadMs ?? 0) + (cfg.leadPerChar ?? 0) * (verses[index].zh.match(/[一-鿿]/g)?.length ?? 0) : 0;
          if (lead) { await playbackDelay(lead, signal); if (signal.aborted) return; }
          const settings = useSettingsStore.getState();
          const doKo = !!opts.withKo && mode === 'once' && settings.lessonKoVoice && !!verses[index].ko;
          const startedAt = Date.now();
          if (speakers?.[index] === 'B') await speakDialogueB(verses[index].zh);
          else await speakAsync(verses[index].zh);
          const spent = Date.now() - startedAt;
          if (signal.aborted || useOfflineStore.getState().playbackError) return;
          // 한글 해설: 음원이 없으면 한국어 기기 음성으로 읽는다. 괄호 보충설명은 읽지 않는다.
          if (doKo) {
            await playbackDelay(300, signal);
            if (signal.aborted) return;
            await speakAsync(verses[index].ko, undefined, 'ko');
            if (signal.aborted || useOfflineStore.getState().playbackError) return;
          }
          if (step < seq.length - 1 || pass < rounds - 1) {
            await playbackDelay(cfg?.shadow ? spent + 500 : 1000, signal);
          }
        }
      }
      if (!signal.aborted) setFinished(mode);
    } catch {
      if (!signal.aborted) useOfflineStore.setState({ playbackError: '음성을 재생하지 못했어요. 음성 설정을 확인한 후 다시 들어 주세요.' });
    } finally {
      if (!signal.aborted) { session.current = null; checkpoint.current = null; setCurrent(null); }
    }
  };

  const pass = current?.pass ?? null;
  return {
    playing: current?.index ?? -1,
    step: current?.step ?? -1,
    pass,
    display: pass === null ? undefined : passes[pass].display,
    passLabel: pass === null ? null : passes[pass].label,
    completed: finished === 'learning',
    finished: finished !== null,
    play,
    stop,
  };
}
