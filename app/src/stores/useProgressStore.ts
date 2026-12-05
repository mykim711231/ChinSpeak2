import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { toLocalDateKey } from '../lib/date';
import type { MasterySource } from '../types/lesson';

type RecordedSource = MasterySource | 'all' | 'dialog' | 'text' | 'phrases' | 'pattern' | 'vocab' | 'memory';
type MasteryResult = { score: number; at: string };

type P = {
  /** 읽기 완료 (§6.5) — 해금과 무관 */
  done: Record<string, true>;
  last?: string;
  /** 마스터리 완료(Final Check 5점 자기평가) */
  mastered: Record<string, MasteryResult>;
  /** 학습 대상별 마스터리 평가. 기존 대상 ID도 기록에 보존한다. */
  masteryBySource: Record<string, Partial<Record<RecordedSource, MasteryResult>>>;
  /** 데일리 6단계 종료한 과 */
  dailyDone: Record<string, string>;
  dailyBySource: Record<string, Partial<Record<RecordedSource, string>>>;
  /** 학습한 날짜(로컬 YYYY-MM-DD) → 스트릭 계산 */
  days: Record<string, true>;
  markDone: (id: string) => void;
  markUndone: (id: string) => void;
  setLast: (id: string) => void;
  markMastered: (id: string, score: number, source?: MasterySource) => void;
  markDaily: (id: string, source?: MasterySource) => void;
};

export const isUnlocked = (s: Pick<P, 'mastered' | 'dailyDone'>, id: string) => !!(s.mastered[id] || s.dailyDone[id]);

export const getMasteryResult = (s: Pick<P, 'mastered' | 'masteryBySource'>, id: string, source: MasterySource) => {
  const bySource = s.masteryBySource[id];
  if (bySource?.[source]) return bySource[source];
  if (source === 'combined') return bySource?.all;
  if (source === 'basic' || source === 'applied') return bySource?.all ?? bySource?.dialog ?? bySource?.text
    ?? (source === 'basic' && !bySource ? s.mastered[id] : undefined);
};

/** 오늘(없으면 어제)부터 거꾸로 이어진 연속 일수 */
export function calcStreak(days: Record<string, true>, today = new Date()): number {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!days[toLocalDateKey(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days[toLocalDateKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export const useProgressStore = create<P>()(persist((set) => ({
  done: {},
  mastered: {},
  masteryBySource: {},
  dailyDone: {},
  dailyBySource: {},
  days: {},
  markDone: (id) => set((s) => ({ done: { ...s.done, [id]: true } })),
  markUndone: (id) => set((s) => {
    const done = { ...s.done };
    delete done[id];
    return { done };
  }),
  setLast: (last) => set({ last }),
  markMastered: (id, score, source = 'basic') => set((s) => {
    const at = toLocalDateKey();
    const result = { score, at };
    const previous = s.masteryBySource[id] ?? (s.mastered[id] ? { dialog: s.mastered[id] } : {});
    return {
      mastered: { ...s.mastered, [id]: result },
      masteryBySource: { ...s.masteryBySource, [id]: { ...previous, [source]: result } },
      days: { ...s.days, [at]: true },
    };
  }),
  markDaily: (id, source = 'basic') => set((s) => {
    const at = toLocalDateKey();
    const previous = s.dailyBySource[id] ?? (s.dailyDone[id] ? { dialog: s.dailyDone[id] } : {});
    return {
      dailyDone: { ...s.dailyDone, [id]: at },
      dailyBySource: { ...s.dailyBySource, [id]: { ...previous, [source]: at } },
      days: { ...s.days, [at]: true },
    };
  }),
}), { name: 'chinspeak2-progress' }));
