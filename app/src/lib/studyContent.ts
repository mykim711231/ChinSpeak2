import type { DialogSection, Lesson, StudySource, Verse } from '../types/lesson';
import { lessonDialogues } from './lessonDialogues';

export type StudyLine = { verse: Verse; source: 'dialog' | 'vocab'; speaker?: string; section?: string };
export const DIALOG_TABS = [
  { value: 'basic', label: '기본 대화' },
  { value: 'applied', label: '응용 대화' },
] as const;

export const LESSON_TABS = [
  ...DIALOG_TABS,
  { value: 'vocab', label: '주요 단어' },
  { value: 'memory', label: '묶음 단어' },
] as const;
export type LessonTab = typeof LESSON_TABS[number]['value'];

export const STUDY_SOURCES = [
  ...DIALOG_TABS,
  { value: 'combined', label: '기본/응용 대화' },
] as const satisfies readonly { value: StudySource; label: string }[];

export function parseLessonTab(value: string | null): LessonTab {
  if (value === 'applied' || value === 'vocab' || value === 'memory') return value;
  return value === 'topic' ? 'memory' : 'basic';
}

function knownStudySource(value: string | null): StudySource | undefined {
  switch (value) {
    case 'applied': return 'applied';
    case 'combined':
    case 'all': return 'combined';
    case 'basic':
    case 'dialog':
    case 'text':
    case 'phrases':
    case 'pattern':
    case 'vocab':
    case 'memory':
    case 'topic': return 'basic';
  }
}

export function parseStudySource(value: string | null, fallback: string = 'combined'): StudySource {
  return knownStudySource(value) ?? knownStudySource(fallback) ?? 'combined';
}

export const lessonTabLabel = (tab: LessonTab) => LESSON_TABS.find((item) => item.value === tab)!.label;
export const studySourceLabel = (source: StudySource) => STUDY_SOURCES.find((item) => item.value === source)!.label;
export const studyTargetText = (source: StudySource, count?: number) =>
  studySourceLabel(source) + (count === undefined ? '' : ' · ' + count + '문장');

export const vocabularyVerse = (word: Pick<Verse, 'zh' | 'pinyin' | 'ko'>): Verse => ({
  zh: word.zh, pinyin: word.pinyin, ko: word.ko, chunks: [],
});

export function studyLines(lesson: Lesson, source: StudySource): StudyLine[] {
  const { basic, applied } = lessonDialogues(lesson);
  const linesOf = (sections: DialogSection[]): StudyLine[] => sections.flatMap((dialogue) =>
    dialogue.turns.map((turn, index) => ({
      ...turn, source: 'dialog' as const, section: index === 0 ? dialogue.title : undefined,
    })));
  if (source === 'applied') return linesOf(applied);

  const lines = linesOf(basic);
  if (source === 'combined') lines.push(...linesOf(applied));
  return lines;
}
