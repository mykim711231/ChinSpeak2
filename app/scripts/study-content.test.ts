import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lessonDialogues } from '../src/lib/lessonDialogues';
import { studyLines, parseStudySource } from '../src/lib/studyContent';
import type { Lesson, Verse } from '../src/types/lesson';

const verse = (zh: string): Verse => ({ zh, pinyin: 'nǐ hǎo', ko: '안녕하세요', chunks: [] });
const lesson: Lesson = {
  id: 'v1-01', vol: 1, no: 1, level: 1, titleZh: '测试', titleKo: '검사', titlePinyin: 'cèshì',
  text: [], situation: [], tasks: [], related: [], grammar: [], traps: [],
  dialogs: [
    { title: '첫 대화', turns: [{ speaker: 'A', verse: verse('你好！最近忙吗？') }] },
    { title: '응용', turns: [{ speaker: 'B', verse: verse('我很好。') }] },
  ],
  patterns: [{ title: '기존 예문', meaning: '', examples: [
    verse('最近忙吗？'), verse('我很好!'), verse('我刚到。'), verse('我刚到！'),
  ] }],
  vocab: [{ ...verse('你好'), pos: '인사' }],
};

test('basic plays only the basic dialogue (extras removed)', () => {
  const lines = studyLines(lesson, 'basic');
  assert.deepEqual(lines.map(({ verse }) => verse.zh), ['你好！最近忙吗？']);
  assert.equal(lines[0].speaker, 'A');
  assert.deepEqual(studyLines(lesson, 'applied').map(({ verse }) => verse.zh), ['我很好。']);
  assert.deepEqual(studyLines({ ...lesson, dialogs: [] }, 'applied'), []);
});

test('old expression links resolve to the original turn or the appended expression', () => {
  const { placements } = lessonDialogues(lesson);
  assert.equal(placements.get('pattern-0')?.key, 'dialog-0');
  assert.equal(placements.get('pattern-1')?.tab, 'applied');
  assert.equal(placements.get('pattern-1')?.key, 'dialog-1');
  assert.equal(placements.get('pattern-2')?.key, 'pattern-2');
  assert.equal(placements.get('pattern-3')?.key, 'pattern-2');
});

test('combined target plays basic dialogue then applied dialogue (no extras)', () => {
  const lines = studyLines(lesson, 'combined');
  assert.deepEqual(lines.map(({ verse }) => verse.zh), ['你好！最近忙吗？', '我很好。']);
  assert.equal(lines.at(-1)?.speaker, 'B');
  const withoutApplied = { ...lesson, dialogs: lesson.dialogs.slice(0, 1) };
  assert.deepEqual(studyLines(withoutApplied, 'combined'), studyLines(withoutApplied, 'basic'));
});

test('old URLs and saved choices retain a valid target', () => {
  for (const source of ['basic', 'applied', 'combined'] as const) assert.equal(parseStudySource(source), source);
  for (const source of ['dialog', 'text', 'phrases', 'pattern', 'vocab', 'memory', 'topic']) assert.equal(parseStudySource(source), 'basic');
  assert.equal(parseStudySource(null), 'combined');
  assert.equal(parseStudySource('all'), 'combined');
  assert.equal(parseStudySource(null, 'combined'), 'combined');
  assert.equal(parseStudySource('invalid', 'applied'), 'applied');
});
