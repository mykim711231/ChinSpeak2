import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { loadMeta } from '../lib/contentLoader';
import { recommendLesson } from '../lib/recommend';
import { isUnlocked, useProgressStore } from '../stores/useProgressStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import Icon from '../components/Icon';
import StudySourceSelector from '../components/StudySourceSelector';
import LessonSelect from '../components/LessonSelect';
import { Toggle } from '../components/ui';
import type { LessonMeta } from '../types/lesson';
import { useStudySource } from '../hooks/useStudySource';
import { parseLessonTab, studySourceLabel } from '../lib/studyContent';
import { isBasicMode } from '../lib/compatibility';
import { dueCards, useReviewStore } from '../stores/useReviewStore';

const card = 'rounded-2xl border border-slate-200 bg-white shadow-sm flex items-center gap-3 p-4';

/** 학습 메뉴: 10분 데일리 · 편하게 듣기 · 심화 학습 · 심화 학습 복습 */
export default function StudyPage() {
  const basic = isBasicMode();
  const { source, setSource } = useStudySource();
  const [meta, setMeta] = useState<LessonMeta[]>([]);
  const prog = useProgressStore();
  const reviewCards = useReviewStore((s) => s.cards);
  const dueCount = dueCards(reviewCards).length;
  const level = useSettingsStore((s) => s.level);
  const { koVoice, setKoVoice } = useSettingsStore();
  useEffect(() => { void loadMeta().then(setMeta); }, []);
  const rec = recommendLesson(meta, prog, level);
  const [params] = useSearchParams();
  const [pick, setPick] = useState<string | null>(params.get('id'));
  const sel = pick ?? rec?.id ?? null;

  return (
    <main className="p-4 pb-28 space-y-3">
      <h1 className="text-xl font-bold">학습</h1>
      <p className="text-sm text-slate-600">{basic ? '과와 학습 대상을 고른 뒤 교재나 편하게 듣기를 여세요.' : '과와 학습 대상을 고르고 원하는 학습을 시작하세요.'}</p>
      <LessonSelect label="학습할 과" metas={meta} value={sel} onChange={setPick} recId={rec?.id} isDone={basic ? undefined : (id) => isUnlocked(prog, id)} />
      <StudySourceSelector value={source} onChange={setSource} />

      {basic ? (
        <Link to={sel ? `/lesson/${sel}?tab=${parseLessonTab(source)}` : '/path'} className={card}>
          <Icon name="map" size={26} className="text-brand flex-none" />
          <span className="min-w-0 flex-1"><b className="block">교재 학습</b><span className="block text-xs text-slate-500">대화와 단어 전체 듣기</span></span>
          <Icon name="arrowRight" size={18} className="text-slate-400" />
        </Link>
      ) : <>
      <Link to={`/daily?source=${source}${sel ? `&id=${sel}` : ''}`} className={card}>
        <Icon name="timer" size={26} className="text-brand flex-none" />
        <span className="min-w-0 flex-1">
          <b className="block">10분 데일리</b>
          <span className="block text-xs text-slate-500">{studySourceLabel(source)} · 6단계 타이머로 듣고 따라 해요.</span>
        </span>
        <Icon name="arrowRight" size={18} className="text-slate-400" />
      </Link>

      <Link to={sel ? `/lesson/${sel}/mastery?source=${source}` : '/path'} className={card}>
        <Icon name="target" size={26} className="text-brand flex-none" />
        <span className="min-w-0 flex-1">
          <b className="block">심화 학습</b>
          <span className="block text-xs text-slate-500">{studySourceLabel(source)} · 듣고 이해 → 보고 떠올리기(한글/간체) → 따라 말하기로 깊이 익혀요.</span>
        </span>
        <Icon name="arrowRight" size={18} className="text-slate-400" />
      </Link>

      </>}
      {!basic && <Link to="/review" className={card}>
        <Icon name="repeat" size={26} className="text-brand flex-none" />
        <span className="min-w-0 flex-1">
          <b className="block">심화 학습 복습{dueCount ? ` (${dueCount}장)` : ''}</b>
          <span className="block text-xs text-slate-500">{dueCount ? '심화 학습에서 못한 문장을 다시 확인해요.' : '못한 문장이 생기면 여기서 언제든 복습해요.'}</span>
        </span>
        <Icon name="arrowRight" size={18} className="text-slate-400" />
      </Link>}

      <Link to={`/passive?source=${source}${sel ? `&id=${sel}` : ''}`} className={card}>
        <Icon name="headphones" size={26} className="text-brand flex-none" />
        <span className="min-w-0 flex-1">
          <b className="block">편하게 듣기</b>
          <span className="block text-xs text-slate-500">{studySourceLabel(source)} · 전체 {meta.length}과를 바로 들어요.</span>
        </span>
        <Icon name="arrowRight" size={18} className="text-slate-400" />
      </Link>

      <Link to={sel ? `/flashcards?id=${sel}` : '/flashcards'} className={card}>
        <Icon name="book" size={26} className="text-brand flex-none" />
        <span className="min-w-0 flex-1"><b className="block">플래시카드</b><span className="block text-xs text-slate-500">기본·응용 대화와 주요·묶음 단어를 복습해요.</span></span>
        <Icon name="arrowRight" size={18} className="text-slate-400" />
      </Link>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center justify-between gap-3">
        <span className="min-w-0">
          <b className="block">한글 음성</b>
          <span className="block text-xs text-slate-500">{basic ? '편하게 듣기에서' : '세 학습에서'} 중국어 뒤에 한글 번역을 읽어 줘요.</span>
        </span>
        <Toggle label="한글 음성" on={koVoice} onClick={() => setKoVoice(!koVoice)} />
      </div>
      
    </main>
  );
}
