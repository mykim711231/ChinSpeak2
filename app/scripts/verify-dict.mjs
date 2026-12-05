// Doc/Dictionary/dict-*.md 를 단일 원본으로 강제하는 사전 커버리지 게이트.
// 사용: node scripts/verify-dict.mjs [--strict]
// - Doc/Markdown 의 모든 내용어(내용 품사)를 jieba 로 추출
// - dict-*.md 표제어에 없거나, 읽기/뜻이 비어 있으면 실패(strict)
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Jieba } from '@node-rs/jieba';
import { dict as jiebaDict } from '@node-rs/jieba/dict.js';
import { pinyin } from 'pinyin-pro';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..', '..');
const SRC = join(ROOT, 'Doc', 'Markdown');
const DICT_DIR = join(ROOT, 'Doc', 'Dictionary');
const strict = process.argv.includes('--strict');
const isHan = (c) => /[\u4e00-\u9fff]/.test(c);

// 1) build-content.ts 와 동일한 사용자 사전 + 교재 표제어를 로드
const buildSrc = readFileSync(join(here, 'build-content.ts'), 'utf8');
const grab = (name) => {
  const m = buildSrc.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`));
  return m ? [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : [];
};
const vocab = [];
for (let v = 1; v <= 8; v++) {
  const dir = join(SRC, `vol${v}`);
  if (!existsSyncDir(dir)) continue;
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.md'))) {
    const text = readFileSync(join(dir, f), 'utf8');
    for (const m of text.matchAll(/^###\s*\d+\.\s*([\u4e00-\u9fff]{2,12})\s*\//gm)) vocab.push(m[1]);
  }
}
function existsSyncDir(p) { try { return readdirSync(p) && true; } catch { return false; } }
const userDict = [
  ...grab('USER_WORDS').map((w) => `${w} 100000 n`),
  ...grab('USER_VERBS').map((w) => `${w} 100000 v`),
  ...vocab.map((w) => `${w} 100000 n`),
].join('\n');
const jieba = Jieba.withDict(jiebaDict);
jieba.loadDict(new TextEncoder().encode(userDict));

// 2) 원본 사전 표제어 (+ 뜻 존재 여부)
const source = new Map();
for (const name of readdirSync(DICT_DIR).filter((n) => /^dict-.*\.md$/.test(n))) {
  const text = readFileSync(join(DICT_DIR, name), 'utf8').replace(/\r\n/g, '\n');
  for (const block of text.split(/^### /m).slice(1)) {
    const nl = block.indexOf('\n');
    const head = block.slice(0, nl);
    const m = head.match(/^([\u4e00-\u9fff]+)/);
    if (!m) continue;
    const body = block.slice(nl + 1);
    source.set(m[1], { file: name, hasSense: /^\d+\.\s+/m.test(body), hasPinyin: /[a-zàáǎāēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/i.test(head) });
  }
}

const exceptionsPath = join(DICT_DIR, 'dict-exceptions.json');
const EXCLUDE = existsSync(exceptionsPath) ? (JSON.parse(readFileSync(exceptionsPath, 'utf8')).exclude ?? {}) : {};
// 3) Doc/Markdown 의 내용어 추출
const META = new Set([
  '课', '例句', '拼音', '翻译', '词', '句子', '对话', '情景', '核心表达', '句型练习', '角色扮演',
  '相关词汇', '目标', '关系', '情况', '本课', '生词', '单词', '练习', '任务', '表达', '语法', '课文',
  '题', '答案', '汉字', '汉语', '中文', '英语', '日语', '韩语', '发音', '声调', '读音', '句型', '词语',
]);
const EXCEPTIONS = new Set(['恤', '衣', '这家', '这部', '课', '例句', '二点']);
const content = new Map();
for (let v = 1; v <= 8; v++) {
  const dir = join(SRC, `vol${v}`);
  if (!existsSyncDir(dir)) continue;
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.md'))) {
    const lines = readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n').split('\n');
    for (const line of lines) {
      if (![...line].some(isHan)) continue;
      if (/^#{1,6}\s/.test(line)) continue; // 제목은 제외
      for (const t of jieba.tag(line)) {
        if (![...t.word].some(isHan)) continue;
        const word = [...t.word].filter(isHan).join('');
        if (!word) continue;
        const isContent = [...word].length >= 2 || /^[nvadir]$/.test(t.tag);
        if (!isContent) continue;
        if (EXCLUDE[word] || META.has(word) || EXCEPTIONS.has(word) || t.tag === 'm' || /^\d+$/.test(word)) continue;
        if (!content.has(word)) content.set(word, { file: `vol${v}/${f}`, tag: t.tag });
      }
    }
  }
}

const missing = [...content.entries()].filter(([w]) => !source.has(w));
const noSense = [...content.entries()].filter(([w]) => source.get(w) && !source.get(w).hasSense);
const noPinyin = [...content.entries()].filter(([w]) => source.get(w) && !source.get(w).hasPinyin);

console.log(`Doc content words: ${content.size}`);
console.log(`in dict-*.md source: ${content.size - missing.length} (missing ${missing.length})`);
console.log(`source entry without sense: ${noSense.length}`);
console.log(`source entry without pinyin: ${noPinyin.length}`);
console.log('\n-- missing from source (up to 80) --');
for (const [w, m] of missing.slice(0, 80)) console.log(`${w}\t${m.tag}\t${m.file}`);
const reportIdx = process.argv.indexOf('--report');
if (reportIdx >= 0) {
  const outPath = process.argv[reportIdx + 1];
  const rows = missing.map(([w, m]) => {
    const py = pinyin(w, { toneType: 'none', type: 'array' });
    return { word: w, pinyin: py.join(' '), initial: String(py[0] ?? '').slice(0, 1).toLowerCase(), tag: m.tag, file: m.file };
  });
  writeFileSync(outPath, JSON.stringify(rows, null, 2));
  const counts = {};
  for (const r of rows) counts[r.initial] = (counts[r.initial] ?? 0) + 1;
  console.log('by initial:', JSON.stringify(counts));
}
if (strict && (missing.length || noSense.length || noPinyin.length)) process.exitCode = 1;
