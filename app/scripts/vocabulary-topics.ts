import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Lesson, MemoryGroupKind, VocabularyGroup, Vocab } from '../src/types/lesson';

const minimumLength = 2;
const wordKey = (value: string) => value.replace(/[\s，。？！、；,.!?]/g, '');
const getTerm = (entry: Vocab) => entry.zh;
const makeWord = (zh: string, pinyin: string, pos: string, ko: string, nuance?: string): Vocab => (
  nuance ? { zh, pinyin, pos, ko, nuance } : { zh, pinyin, pos, ko }
);
const groupKinds = new Set<MemoryGroupKind>(['meaning', 'nuance', 'synonym', 'antonym', 'related', 'confusable', 'situation']);
const groupKind = (value: string | undefined): MemoryGroupKind => groupKinds.has(value as MemoryGroupKind) ? value as MemoryGroupKind : 'situation';
const inContext = (context: string, term: string) => context.includes(term);
const overlaps = (a: string, b: string) => a.includes(b) || b.includes(a);
const dialogueContexts = (lesson: Lesson): [string, string][] =>
  lesson.dialogs.map((dialogue) => [
    dialogue.title.replace(/^\d+[.)]\s*/, ''),
    dialogue.turns.map((turn) => wordKey(turn.verse.zh)).join('\n'),
  ]);
const explicitGroups = (lesson: Lesson): VocabularyGroup[] =>
  lesson.related.map(({ title, rows }) => ({
    title,
    kind: 'situation',
    description: '관련 어휘를 함께 익힙니다.',
    scope: 'lesson',
    words: rows.map(({ zh, pinyin, ko }) => makeWord(zh, pinyin, '', ko)),
  }));

function readTopics(path: string, lessonIds: Set<string>) {
  const topics = new Map<string, VocabularyGroup[]>();
  let lesson: VocabularyGroup[] | undefined;
  let group: VocabularyGroup | undefined;

  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const heading = /^## (\S+)/.exec(line);
    if (heading) {
      const id = heading[1];
      if (!lessonIds.has(id) || topics.has(id)) throw new Error(`알 수 없는 묶음 단어 과 ID: ${id}`);
      lesson = [];
      topics.set(id, lesson);
      group = undefined;
    } else if (line.startsWith('### ')) {
      const title = line.slice(4).trim();
      if (!lesson || !title || lesson.some((entry) => entry.title === title)) throw new Error(`알 수 없는 묶음 단어 제목: ${line}`);
      group = { title, words: [], kind: 'situation', description: `${title}에서 함께 익히는 단어`, scope: 'lesson' };
      lesson.push(group);
    } else if (group && /^-\s*(유형|종류|설명|연결|서브 상황|범위)\s*:/.test(line)) {
      const [, key, value] = line.match(/^-\s*(유형|종류|설명|연결|서브 상황|범위)\s*:\s*(.*)$/) ?? [];
      if (key === '유형' || key === '종류') group.kind = groupKind(value);
      else if (key === '설명') group.description = value.trim();
      else if (key === '연결' || key === '서브 상황') group.sourceSubSituationId = value.trim();
      else if (key === '범위') group.scope = value.trim() === 'series' ? 'series' : 'lesson';
    } else if (line.startsWith('|') && !/^\|\s*(?:표제어|---)/.test(line)) {
      const [, term, reading, pos, meaning, nuance] = line.split('|').map((cell) => cell.trim());
      if (!group || !term || !pos || !meaning || (!reading && pos !== '표현')) {
        throw new Error(`잘못된 묶음 단어 줄: ${line}`);
      }
      group.words.push(makeWord(term, reading, pos, meaning, nuance));
    }
  }

  for (const [id, groups] of topics) {
    const terms = groups.flatMap((group) => group.words.map((word) => wordKey(getTerm(word))));
    if (groups.length < 2 || groups.some((group) => group.words.length === 0) || new Set(terms).size !== terms.length) {
      throw new Error(`묶음 단어가 비었거나 중복 표제어가 있습니다: ${id}`);
    }
  }
  return topics;
}

export function writeVocabularyTopics(root: string, lessons: Lesson[]) {
  const source = join(root, 'Doc', 'Dictionary', 'vocabulary-topics.md');
  const overrides = readTopics(source, new Set(lessons.map((lesson) => lesson.id)));
  const lexicon = new Map<string, Vocab>();
  for (const lesson of lessons) {
    for (const word of lesson.vocab) {
      const key = wordKey(getTerm(word));
      if (key && !lexicon.has(key)) lexicon.set(key, word);
    }
  }

  const topics: Record<string, VocabularyGroup[]> = {};
  for (const lesson of lessons) {
    const authored = overrides.get(lesson.id);
    if (authored) {
      topics[lesson.id] = authored;
      continue;
    }

    const local = new Map(lesson.vocab.map((word) => [wordKey(getTerm(word)), word]));
    const used = new Set<string>();
    const groups: VocabularyGroup[] = explicitGroups(lesson);
    for (const group of groups) for (const word of group.words) used.add(wordKey(getTerm(word)));
    for (const [title, text] of dialogueContexts(lesson)) {
      const candidates = [...lexicon].flatMap(([key, word]) => {
        if (used.has(key) || key.length < minimumLength || !inContext(text, key)) return [];
        return [{ key, word: local.get(key) ?? word, isNew: !local.has(key) }];
      });
      candidates.sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.key.length - a.key.length);
      const words: Vocab[] = [];
      for (const { key, word } of candidates) {
        if (words.some((item) => overlaps(wordKey(getTerm(item)), key))) continue;
        used.add(key);
        words.push(word);
        if (words.length === 5) break;
      }
      if (words.length) groups.push({ title, kind: 'situation', description: `${title}에서 함께 쓰는 단어`, scope: 'lesson', words });
    }
    const fallback = lesson.vocab.filter((word) => {
      const key = wordKey(getTerm(word));
      if (!key || used.has(key)) return false;
      used.add(key);
      return true;
    }).slice(0, 4);
    if (fallback.length) {
      groups.push({ title: '보충 단어', kind: 'related', description: '이 과에서 함께 익힐 단어', scope: 'lesson', words: fallback });
    }
    if (groups.length < 2) throw new Error(`묶음 단어 과부족: ${lesson.id}`);
    topics[lesson.id] = groups;
  }

  const output = join(root, 'app', 'public', 'data', 'vocabulary-groups.json');
  writeFileSync(output, JSON.stringify(topics));
  console.log(`vocabulary groups: ${lessons.length} lessons, ${overrides.size} authored`);
}
