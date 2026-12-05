import { useEffect, useMemo, useRef } from 'react';
import type { LessonMeta } from '../types/lesson';
import Icon from './Icon';

function VolumeCheck({ volume, count, total, onToggle }: {
  volume: number; count: number; total: number; onToggle: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.indeterminate = count > 0 && count < total;
  }, [count, total]);
  return (
    <label className="flex cursor-pointer items-center gap-2 border-b border-slate-200 p-2 text-sm font-semibold">
      <input ref={input} type="checkbox" checked={count === total} onChange={onToggle} aria-label={volume + '권 전체'} className="h-4 w-4 accent-brand" />
      {volume}권 전체
      <span className="ml-auto text-xs font-normal text-slate-500">{count}/{total}과</span>
    </label>
  );
}

export default function LessonRange({ lessons, selected, onChange }: {
  lessons: LessonMeta[]; selected: ReadonlySet<string>; onChange: (next: ReadonlySet<string>) => void;
}) {
  const groups = useMemo(() => {
    const byVolume = new Map<number, LessonMeta[]>();
    for (const lesson of lessons) {
      const group = byVolume.get(lesson.vol);
      if (group) group.push(lesson);
      else byVolume.set(lesson.vol, [lesson]);
    }
    return [...byVolume];
  }, [lessons]);
  const volumeCount = groups.filter(([, group]) => group.some(({ id }) => selected.has(id))).length;
  const summary = !selected.size ? '선택 없음' : selected.size === lessons.length
    ? '전체 ' + lessons.length + '과' : volumeCount + '권 · ' + selected.size + '과 선택';

  const toggle = (ids: string[], select: boolean) => {
    const next = new Set(selected);
    for (const id of ids) {
      if (select) next.add(id);
      else next.delete(id);
    }
    onChange(next);
  };

  return (
    <details className="group rounded-2xl border border-slate-200 bg-white">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        <span>범위</span>
        <span className="ml-auto text-brand">{summary}</span>
        <span className="text-slate-500 group-open:rotate-90"><Icon name="chevronRight" size={16} /></span>
      </summary>
      <div className="space-y-2 border-t border-slate-200 px-3 pb-3 pt-2">
        <div className="flex flex-wrap justify-end gap-3 text-sm font-semibold text-brand">
          <button type="button" disabled={selected.size === lessons.length} className="min-h-9 disabled:opacity-40"
            onClick={() => onChange(new Set(lessons.map(({ id }) => id)))}>전체 선택</button>
          <button type="button" disabled={!selected.size} className="min-h-9 disabled:opacity-40"
            onClick={() => onChange(new Set())}>전체 해제</button>
        </div>
        <div className="max-h-[60vh] space-y-2 overflow-y-auto">
          {groups.map(([volume, group]) => {
            const count = group.filter(({ id }) => selected.has(id)).length;
            return (
              <div key={volume} className="overflow-hidden rounded-xl border border-slate-200">
                <VolumeCheck volume={volume} count={count} total={group.length}
                  onToggle={() => toggle(group.map(({ id }) => id), count !== group.length)} />
                <div className="grid grid-cols-2 gap-x-2 p-2 sm:grid-cols-3">
                  {group.map((lesson) => (
                    <label key={lesson.id} className="flex min-h-9 min-w-0 cursor-pointer items-center gap-2 py-1 text-xs">
                      <input type="checkbox" checked={selected.has(lesson.id)} onChange={() => toggle([lesson.id], !selected.has(lesson.id))}
                        aria-label={volume + '권 ' + lesson.no + '과 ' + lesson.titleKo} className="h-4 w-4 shrink-0 accent-brand" />
                      <span className="min-w-0 break-words">{String(lesson.no).padStart(2, '0')}. {lesson.titleKo}</span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </details>
  );
}
