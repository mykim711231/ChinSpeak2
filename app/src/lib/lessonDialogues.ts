import type { Lesson, Verse } from '../types/lesson';

type Placement = { tab: 'basic' | 'applied'; key: string };
type Extra = { verse: Verse; key: string };

const sentence = (text: string) => text.normalize('NFKC').replace(/[\p{P}\p{Z}\s]/gu, '');

export function lessonDialogues(lesson: Lesson) {
  const grouped = lesson.dialogs.some((dialog) => dialog.group);
  const basic = grouped
    ? lesson.dialogs.filter((dialog) => dialog.group === 'basic')
    : lesson.dialogs.slice(0, 1);
  const applied = grouped
    ? lesson.dialogs.filter((dialog) => dialog.group === 'applied')
    : lesson.dialogs.slice(1);
  if (grouped) {
    const ungrouped = lesson.dialogs.filter((dialog) => !dialog.group);
    if (!basic.length && ungrouped.length) basic.push(ungrouped.shift()!);
    applied.push(...ungrouped);
  }
  const basicCount = basic[0]?.turns.length ?? 0;
  const dialogueLines = [
    ...basic.flatMap((dialog) => dialog.turns).map(({ verse }, index) => ({ verse, tab: 'basic' as const, key: `dialog-${index}` })),
    ...applied.flatMap((dialog) => dialog.turns).map(({ verse }, index) => ({ verse, tab: 'applied' as const, key: `dialog-${basicCount + index}` })),
  ].map((line) => ({ ...line, text: sentence(line.verse.zh) }));
  const extra: Extra[] = [];
  const placements = new Map<string, Placement>();
  const added = new Map<string, Placement>();
  let index = 0;
  for (const group of lesson.patterns) {
    for (const verse of group.examples) {
      const key = `pattern-${index++}`;
      const text = sentence(verse.zh);
      if (!text) continue;
      const dialogue = dialogueLines.find((line) => line.text.includes(text));
      const earlier = dialogue ?? added.get(text);
      if (earlier) {
        placements.set(key, earlier);
      } else {
        const location = { tab: 'basic' as const, key };
        extra.push({ verse, key });
        placements.set(key, location);
        added.set(text, location);
      }
    }
  }
  return { basic, applied, extra, placements };
}
