import { copyFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const initSqlJs = require('sql.js');

const appDir = fileURLToPath(new URL('../', import.meta.url));
const dataDir = join(appDir, 'public', 'data');
const readJson = (name, fallback) => {
  const p = join(dataDir, name);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fallback;
};

const dict = readJson('word-dict.json', {});
const meta = readJson('lessons-meta.json', []);
const vocab = readJson('vocabulary-groups.json', {});
const ai = readJson('ai-glosses.json', { entries: [] });
const metaCount = Array.isArray(meta) ? meta.length : 0;
if (!Object.keys(dict).length || !metaCount) throw new Error('word-dict/lessons-meta가 없습니다. 먼저 npm run build:content를 실행하세요.');

const lessons = [];
for (let vol = 1; vol <= 8; vol++) {
  for (const lesson of readJson(`lessons-vol${vol}.json`, [])) lessons.push({ vol, lesson });
}

const sqlDist = dirname(require.resolve('sql.js'));
const SQL = await initSqlJs({ locateFile: (file) => join(sqlDist, file) });
const db = new SQL.Database();
db.run('CREATE TABLE words (term TEXT PRIMARY KEY, json TEXT NOT NULL)');
db.run('CREATE TABLE lesson_meta (seq INTEGER PRIMARY KEY, id TEXT, json TEXT NOT NULL)');
db.run('CREATE TABLE lessons (id TEXT PRIMARY KEY, vol INTEGER NOT NULL, json TEXT NOT NULL)');
db.run('CREATE TABLE vocabulary_groups (lesson_id TEXT PRIMARY KEY, json TEXT NOT NULL)');
db.run('CREATE TABLE ai_glosses (term TEXT PRIMARY KEY, json TEXT NOT NULL)');
db.run('CREATE TABLE build_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');

const insWord = db.prepare('INSERT INTO words (term, json) VALUES (?, ?)');
for (const term of Object.keys(dict)) insWord.run([term, JSON.stringify(dict[term])]);
insWord.free();

const insMeta = db.prepare('INSERT INTO lesson_meta (seq, id, json) VALUES (?, ?, ?)');
meta.forEach((row, index) => insMeta.run([index, row.id ?? '', JSON.stringify(row)]));
insMeta.free();

const insLesson = db.prepare('INSERT INTO lessons (id, vol, json) VALUES (?, ?, ?)');
for (const { vol, lesson } of lessons) insLesson.run([lesson.id, vol, JSON.stringify(lesson)]);
insLesson.free();

const insVocab = db.prepare('INSERT INTO vocabulary_groups (lesson_id, json) VALUES (?, ?)');
for (const [id, groups] of Object.entries(vocab)) insVocab.run([id, JSON.stringify(groups)]);
insVocab.free();

const insAi = db.prepare('INSERT INTO ai_glosses (term, json) VALUES (?, ?)');
for (const entry of ai.entries ?? []) if (entry?.term) insAi.run([entry.term, JSON.stringify(entry)]);
insAi.free();

for (const [key, value] of Object.entries({
  words: String(Object.keys(dict).length),
  lessons: String(lessons.length),
  lessonMeta: String(metaCount),
  vocabularyGroups: String(Object.keys(vocab).length),
  aiGlosses: String((ai.entries ?? []).length),
  builtAt: new Date().toISOString(),
})) db.run('INSERT INTO build_meta (key, value) VALUES (?, ?)', [key, value]);

mkdirSync(dataDir, { recursive: true });
writeFileSync(join(dataDir, 'content.sqlite'), Buffer.from(db.export()));
db.close();

const wasm = join(sqlDist, 'sql-wasm.wasm');
if (!existsSync(wasm)) throw new Error('sql-wasm.wasm을 찾을 수 없습니다.');
copyFileSync(wasm, join(appDir, 'public', 'sql-wasm.wasm'));

// 배포는 SQLite만: 원본 JSON 중간 산출물은 제거한다(tts 매니페스트는 별도).
for (const name of ['word-dict.json', 'lessons-meta.json', 'vocabulary-groups.json', 'ai-glosses.json',
  ...Array.from({ length: 8 }, (_, i) => `lessons-vol${i + 1}.json`)]) {
  try { unlinkSync(join(dataDir, name)); } catch {}
}
console.log(`SQLite content: words=${Object.keys(dict).length} lessons=${lessons.length} → public/data/content.sqlite (+ sql-wasm.wasm)`);
