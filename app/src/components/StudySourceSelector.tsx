import { DIALOG_TABS, studyLines } from '../lib/studyContent';
import type { Lesson, StudySource } from '../types/lesson';

export default function StudySourceSelector({ value, onChange, lesson }: {
  value: StudySource; onChange: (source: StudySource) => void; lesson?: Lesson | null;
}) {
  return (
    <div role="group" aria-label="학습 대상" className="flex flex-wrap gap-2">
      <span className="w-full text-sm font-semibold">학습 대상</span>
      {DIALOG_TABS.map(({ value: choice, label }) => {
        const other = choice === 'basic' ? 'applied' : 'basic';
        const available = !lesson || studyLines(lesson, choice).length > 0;
        const selected = available && (value === 'combined' || value === choice);
        const otherAvailable = !lesson || studyLines(lesson, other).length > 0;
        const locked = !available || value === choice || (selected && !otherAvailable);
        return (
          <button key={choice} type="button" aria-pressed={selected}
            aria-disabled={locked || undefined}
            onClick={() => { if (!locked) onChange(selected ? other : 'combined'); }}
            className={'flex-1 whitespace-nowrap rounded-full border px-3 py-2 text-sm font-semibold aria-disabled:cursor-default ' + (selected ? 'border-brand bg-brand text-white' : 'border-slate-200 bg-white text-slate-600') + (available ? '' : ' opacity-40')}>
            {label}
          </button>
        );
      })}
    </div>
  );
}
