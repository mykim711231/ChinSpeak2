import type { Lesson, LessonMeta, VocabularyGroup } from '../types/lesson';
import { getDb, select } from './sqlite';

let metaP: Promise<LessonMeta[]> | null = null;
const volCache = new Map<number, Promise<Lesson[]>>();

export const loadMeta = () => (metaP ??= (async () => {
  const db = await getDb();
  return select(db, 'SELECT json FROM lesson_meta ORDER BY seq').map((row) => JSON.parse(String(row.json)) as LessonMeta);
})().catch((error) => { metaP = null; throw error; }));

export const loadVol = (vol: number) => {
  if (!volCache.has(vol)) {
    volCache.set(vol, (async () => {
      const db = await getDb();
      return select(db, 'SELECT json FROM lessons WHERE vol = ? ORDER BY id', [vol]).map((row) => JSON.parse(String(row.json)) as Lesson);
    })().catch((error) => { volCache.delete(vol); throw error; }));
  }
  return volCache.get(vol)!;
};

export const loadLesson = async (id: string) => {
  const m = /^v([1-8])-\d+$/.exec(id);
  if (!m) return undefined;
  try {
    const db = await getDb();
    const rows = select(db, 'SELECT json FROM lessons WHERE id = ?', [id]);
    return rows.length ? (JSON.parse(String(rows[0].json)) as Lesson) : undefined;
  } catch {
    return undefined;
  }
};

export const LEVEL_NAMES: Record<number, string> = {
  1: 'Lv.1 왕초보 귀 트이기', 2: 'Lv.2 중국어 벽 뚫기', 3: 'Lv.3 네이티브 리듬 정복', 4: 'Lv.4 프리토킹 마스터',
};

let vocabularyGroups: Promise<Record<string, VocabularyGroup[]>> | undefined;
export async function loadVocabularyGroups(id: string): Promise<VocabularyGroup[]> {
  vocabularyGroups ??= (async () => {
    const db = await getDb();
    const map: Record<string, VocabularyGroup[]> = {};
    for (const row of select(db, 'SELECT lesson_id, json FROM vocabulary_groups')) {
      map[String(row.lesson_id)] = JSON.parse(String(row.json)) as VocabularyGroup[];
    }
    return map;
  })().catch((error) => { vocabularyGroups = undefined; throw error; });
  return (await vocabularyGroups)[id] ?? [];
}
