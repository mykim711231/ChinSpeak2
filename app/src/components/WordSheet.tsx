import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { lookup, type Hit } from '../lib/dict';
import { speakAsync, stopSpeak } from '../lib/tts';
import { useWordSheet } from '../stores/useWordSheet';
import Icon from './Icon';

/** 글자 탭 → 단어장 바텀시트 */
export default function WordSheet() {
  const { target, close } = useWordSheet();
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const playToken = useRef(0);
  const playingKey = useRef<string | null>(null);

  useEffect(() => {
    playingKey.current = null;
    playToken.current++;
    setPlaying(null);
    setHits(null);
    if (!target) return;
    let off = false;
    void lookup(target.zh, target.idx).then((h) => { if (!off) setHits(h); });
    return () => { off = true; };
  }, [target]);
  useEffect(() => {
    if (!target) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [target, close]);
  useEffect(() => () => { playToken.current++; }, []);

  if (!target) return null;
  const ch = [...target.zh][target.idx];

  const play = (key: string, text: string) => {
    if (playingKey.current === key) {
      playingKey.current = null;
      playToken.current++;
      stopSpeak();
      setPlaying(null);
      return;
    }
    const my = ++playToken.current;
    playingKey.current = key;
    setPlaying(key);
    void speakAsync(text).then(() => {
      if (playToken.current !== my) return;
      playingKey.current = null;
      setPlaying(null);
    });
  };

  const audioButton = (text: string, kind: 'char' | 'word', noun: '글자' | '단어') => {
    const key = `${kind}:${text}`;
    const on = playing === key;
    const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2';
    const label = `${noun} 발음 ${on ? '멈추기' : '듣기'}`;
    return (
      <button type="button" onClick={() => play(key, text)} aria-pressed={on} aria-label={label} title={label}
        className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-white ${focus}`}>
        <Icon name={on ? 'stop' : 'speaker'} size={20} />
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={close}>
      <div role="dialog" aria-modal="true" aria-label="단어장" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[75vh] overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 space-y-3 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-sm font-semibold text-brand">단어장</h2>
          <button type="button" aria-label="닫기" onClick={close}
            className="shrink-0 rounded-full border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700">닫기</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {audioButton(ch, 'char', '글자')}
          <span lang="zh-Hans" className="font-hanzi text-2xl font-semibold text-slate-900">{ch}</span>
          {target.py && <span lang="zh-Latn-pinyin" className="font-pinyin text-sm text-slate-600">{target.py}</span>}
        </div>
        {hits === null && <p className="text-sm text-slate-500">찾는 중…</p>}
        {hits?.length === 0 && <p className="text-sm text-slate-500">이 글자의 뜻이 아직 단어장에 없어요.</p>}
        {hits?.map(({ word, entry }) => {
          const meanings = (entry.senses?.length ? entry.senses : [entry.ko]).filter((m) => !!m?.trim());
          const [primary, ...others] = meanings;
          if (!primary) return null;
          // AI 뜻 항목은 병음·품사·예문을 만들지 않는다. 병음은 같은 글자의 교재 병음이 있을 때만 쓴다.
          const pinyin = entry.ai ? (word === ch ? target.py : undefined) : entry.p?.trim();
          const related = entry.related?.filter((r) => !!r.zh?.trim() && !!r.ko?.trim()) ?? [];
          return (
          <div key={word} className="rounded-xl border border-slate-200 p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {audioButton(word, 'word', '단어')}
              <span lang="zh-Hans" className="font-hanzi text-2xl font-semibold text-slate-900">{word}</span>
              {pinyin && <span lang="zh-Latn-pinyin" className="font-pinyin text-sm text-slate-600">{pinyin}</span>}
              {entry.pos && !entry.ai && <span className="text-xs text-slate-500">· {entry.pos}</span>}
            </div>
            <p className="text-base font-medium text-slate-900">{primary}</p>
            {entry.h && <p className="text-xs text-slate-500">어원 · {entry.h}</p>}
            {others.length > 0 && (
              <details className="rounded-xl border border-slate-200 p-3">
                <summary className="cursor-pointer text-sm font-semibold text-brand">다른 뜻 {others.length}개</summary>
                <ol className="mt-1 space-y-0.5 text-sm text-slate-700 list-decimal list-inside">
                  {others.map((m, i) => <li key={i}>{m}</li>)}
                </ol>
              </details>
            )}
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-brand">출처</h3>
              {entry.l ? (
                <Link to={`/lesson/${entry.l}`} onClick={close} className="text-xs text-brand underline">· {entry.l} 과에서 보기</Link>
              ) : (
                <span className="text-xs text-slate-600">공통 사전</span>
              )}
            </div>
            {related.length > 0 && (
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-brand">관련 어휘</h3>
                <ul className="space-y-0.5 text-sm text-slate-700">
                  {related.map((r) => (
                    <li key={`${r.zh}-${r.pinyin}`}>
                      <span lang="zh-Hans" className="font-hanzi text-base">{r.zh}</span>{' '}
                      {r.pinyin && <span lang="zh-Latn-pinyin" className="font-pinyin text-sm text-slate-600">{r.pinyin}</span>}{' '}
                      — {r.ko}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          );
        })}
      </div>
    </div>
  );
}
