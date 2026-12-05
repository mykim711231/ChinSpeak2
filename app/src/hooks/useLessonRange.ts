import { useEffect, useMemo, useState } from 'react';
import { loadMeta } from '../lib/contentLoader';
import type { LessonMeta } from '../types/lesson';

const NO_LESSONS: LessonMeta[] = [];
const NO_IDS: ReadonlySet<string> = new Set();

export function useLessonRange(requestedId: string | null, initial: 'all' | 'volume') {
  const [data, setData] = useState<{
    request: string | null;
    lessons: LessonMeta[];
    selected: ReadonlySet<string>;
    failed?: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void loadMeta().then((lessons: LessonMeta[]) => {
      if (!active) return;
      const requested = lessons.find((lesson) => lesson.id === requestedId);
      const defaults = initial === 'all' ? lessons
        : requested ? [requested] : lessons.filter((lesson) => lesson.vol === lessons[0]?.vol);
      setData({ request: requestedId, lessons, selected: new Set(defaults.map(({ id }) => id)), failed: !lessons.length });
    }, () => {
      if (active) setData({ request: requestedId, lessons: NO_LESSONS, selected: NO_IDS, failed: true });
    });
    return () => { active = false; };
  }, [requestedId, initial]);

  const current = data?.request === requestedId ? data : null;
  const lessons = current?.lessons ?? NO_LESSONS;
  const selected = current?.selected ?? NO_IDS;
  const scope = useMemo(() => lessons.filter(({ id }) => selected.has(id)), [lessons, selected]);
  const setSelected = (next: ReadonlySet<string>) => setData((previous) =>
    previous?.request === requestedId ? { ...previous, selected: next } : previous);

  return { lessons, selected, scope, setSelected, loading: current === null, failed: !!current?.failed };
}
