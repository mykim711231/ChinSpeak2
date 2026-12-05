// Doc/Markdown/vol*/*.md → public/data/lessons-vol{n}.json + lessons-meta.json
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { writeVocabularyTopics } from './vocabulary-topics';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Lesson, Verse, Chunk, DialogSection, LessonMeta, Pattern, Task } from '../src/types/lesson';
import { Jieba } from '@node-rs/jieba';
import { dict as jiebaDict } from '@node-rs/jieba/dict';
import { meaningUnitEnds } from './meaning-units';
import { createGrammarAnnotator } from './grammar-pinyin';
const jieba = Jieba.withDict(jiebaDict);
// 사용자 사전: jieba가 쪼개는 인사말·인명·지명·합성어를 한 단어로 고정
const USER_WORDS = [
  // 인사말·숙어
  '早上好', '下午好', '晚上好', '明天见', '好久不见', '多多关照', '欢迎光临', '不客气', '不用谢', '没关系', '对不起',
  '没问题', '听起来', '需要', '问题', '改签', '包间', '改签费', '包间费',
  // 요일 (일관성)
  '星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日', '星期天',
  // 인명·직함
  '李明', '金美娜', '王芳', '金秀贤', '秀贤', '王强', '小王', '小李', '小张', '王经理', '张先生',
  // 지명·기관·고유명사
  '首尔大学', '北京大学', '奥林匹克运动会', '奥林匹克', '阳光酒店', '宫保鸡丁', '鸡丁',
  // 국민
  '中国人', '韩国人', '日本人', '美国人',
  // 합성어·전문용어
  '电话号码', '电子邮件', '电子邮箱', '邮箱地址', '联系方式', '圣诞节', '元旦',
  '儿化音', '儿化', '北京话', '双音节词', '拍照片', '照片',
  '竞品', '网红', '带货', '直播带货', '年化', '云计算', '扎心', '打工人',
  '线上', '下一步', '上下班', '入行', '限行', '年会', '劝菜', '课外班', '受教育',
  '全社会', '移动端', '信息时代', '新产品', '贵公司', '每一位', '投诉率', '倾向于', '一开始',
  '成人票', '安检机', '高铁票', '短视频', '两室一厅',
  '下一班', '电子邮箱地址',
  '合同草案', '固定说法', '季度绩效考核', '绩效考核', '论据支撑', '装运日期', '核心卖点', '装运', '说服力',
];
// 동목구조(동사+목적어): jieba가 명사(n)로 오태깅해 "시간+명사"(九点见面)로 잘못 묶이는 것을 막음
const USER_VERBS = [
  '见面', '开会', '吃饭', '上课', '下课', '说话', '聊天', '散步', '唱歌', '跳舞', '游泳', '跑步', '打球',
  '请客', '点菜', '拍照', '购物', '取钱', '存钱', '换钱', '挂号', '排队', '理发', '结账', '退房', '入住',
  '登机', '起飞', '降落', '转机', '迷路', '问路', '租车', '还车', '加油', '签字', '订票', '回家', '出门', '打车', '开车', '爬山', '做饭', '逛街',
];
const wordTag = (word: string) => {
  const tagged = jieba.tag(word);
  return tagged.length === 1 && tagged[0].word === word ? tagged[0].tag || 'n' : 'n';
};
const USER_DICT = [
  ...USER_WORDS.map(w => `${w} 100000 ${wordTag(w)}`),
  ...USER_VERBS.map(w => `${w} 100000 v`),
].join('\n');
jieba.loadDict(new TextEncoder().encode(USER_DICT));
const VERB_LIKE = new Set(USER_VERBS);

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(ROOT, 'Doc', 'Markdown');
const OUT = join(ROOT, 'app', 'public', 'data');
mkdirSync(OUT, { recursive: true });

// 교재 주요 단어(### N. 한자 / 병음 …)를 jieba 사용자 사전에 넣어 교재의 단어 단위를 유지한다
{
  const ws = new Map<string, string>();
  for (let v = 1; v <= 8; v++) {
    const d = join(SRC, `vol${v}`);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d).filter(x => x.endsWith('.md'))) {
      for (const m of readFileSync(join(d, f), 'utf8').matchAll(/^###\s*\d+\.\s*([一-鿿]{2,12})\s*\/[^\n]+/gm)) {
        const pos = m[0].split(/\s+\/\s+/)[2] ?? '';
        const tags: [RegExp, string][] = [[/대명사|代词|pron\./i, 'r'], [/동사|动词|\bv\./i, 'v'],
          [/형용사|形容词|adj\./i, 'a'], [/부사|副词|adv\./i, 'd'], [/개사|전치사|介词|prep\./i, 'p'],
          [/접속사|连词|conj\./i, 'c'], [/양사|量词/, 'q'], [/수사|数词|num\./i, 'm'], [/명사|名词|\bn\./i, 'n']];
        ws.set(m[1], tags.find(([pattern]) => pattern.test(pos))?.[1] ?? wordTag(m[1]));
      }
    }
  }
  jieba.loadDict(Buffer.from([...ws].map(([word, tag]) => `${word} 100000 ${tag}`).join('\n')));
}

const levelOf = (vol: number) => (Math.ceil(vol / 2) as 1 | 2 | 3 | 4);
const sha = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 8);
const SPLIT = /／/;

function makeVerse(lessonId: string, zh: string, pinyin: string, ko: string): Verse {
  const z = zh.split(SPLIT), p = pinyin.split(SPLIT), k = ko.split(SPLIT);
  const aligned = z.length > 1 && z.length === p.length && z.length === k.length;
  const chunks: Chunk[] = aligned
    ? z.map((zz, i) => ({ id: `${lessonId}_${sha(zz)}`, zh: zz.trim(), pinyin: p[i].trim(), ko: k[i].trim() }))
    : [{ id: `${lessonId}_${sha(zh)}`, zh: zh.replace(/／/g, ''), pinyin: pinyin.replace(/／/g, ''), ko: ko.replace(/／/g, '') }];
  const seg = segmentTokens(zh.replace(/／/g, ''), zh);
  return { zh: zh.replace(/／/g, ''), pinyin: pinyin.replace(/／/g, ''), ko: ko.replace(/／/g, ''), chunks, words: seg.words, phrases: seg.phrases };
}



// ── 형태소 분절 + 구(phrase) 묶음 ──
const isHanChar = (c: string) => /[\u4e00-\u9fff]/.test(c);
/** 분절 결과로 의미 단위를 계산한다. 모든 위치는 구두점 포함 끝 인덱스(배타). */
function segmentTokens(zh: string, marked?: string): { words: number[]; phrases: number[] } {
  const raw = jieba.tag(zh) as { word: string; tag: string }[];
  // 儿화: '点|儿发' 처럼 儿 이 다음 토큰 앞에 붙으면 앞 토큰 뒤로 옮긴다
  const tokens: { word: string; tag: string }[] = [];
  for (const t of raw) {
    if (t.word.length > 1 && t.word[0] === '儿' && tokens.length) {
      tokens[tokens.length - 1] = { ...tokens[tokens.length - 1], word: tokens[tokens.length - 1].word + '儿' };
      tokens.push({ word: t.word.slice(1), tag: t.tag });
    } else tokens.push(t);
  }
  const hw: { w: string; end: number; tag: string }[] = [];
  let hi = 0;
  for (const t of tokens) {
    // 인덱스는 구두점 포함 글자 기준(앱의 breakPositions와 동일)
    hi += [...t.word].length;
    if (![...t.word].some(isHanChar)) {
      // 구두점은 앞 단어에 붙여 '，' 앞에서만 끊기게 한다
      if (hw.length && /^[，。！？、；：,.!?;:”’）)…—]+$/.test(t.word)) hw[hw.length - 1].end = hi;
      continue;
    }
    hw.push({ w: t.word, end: hi, tag: t.tag });
  }
  const words = hw.map(x => x.end);
  const phrases = meaningUnitEnds(zh, tokens.map((t) => ({ ...t, tag: VERB_LIKE.has(t.word) ? 'v' : t.tag })), marked);
  return { words, phrases };
}

function splitSections(body: string) {
  const out: Record<string, string>[] = [];
  const parts = body.split(/^## /m).slice(1);
  for (const p of parts) {
    const nl = p.indexOf('\n');
    out.push({ head: p.slice(0, nl).trim(), body: p.slice(nl + 1).replace(/\n---\s*$/m, '').trim() });
  }
  return out;
}

const rows = (tbl: string) =>
  tbl.split('\n').filter(l => l.trim().startsWith('|') && !/^\|\s*-/.test(l.trim()))
    .slice(1).map(l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()));

/** `### 제목` 블록으로 나눈다. `###`가 없으면 제목 없는 블록 하나. */
function headingBlocks(body: string): { title: string; body: string }[] {
  const parts = body.split(/^### /m);
  if (parts.length <= 1) return [{ title: '', body }];
  return parts.slice(1).map((p) => {
    const nl = p.indexOf('\n');
    return { title: p.slice(0, nl).trim(), body: p.slice(nl + 1) };
  });
}

function bulletLines(body: string): string[] {
  return body.split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- '))
    .map((l) => l.slice(2).trim())
    .filter(Boolean);
}

/** 새 형식: `### 대화 1` 아래 A:/B: 3줄 패턴. */
function parseDialogSections(head: string, body: string, id: string): DialogSection[] {
  const fallback = head.match(/\((.*)\)/)?.[1] ?? '회화';
  return headingBlocks(body).map((blk) => {
    const title = blk.title || fallback;
    const group = /^(기본|基本)\b/.test(title) ? 'basic' as const : /^(응용|應用|应用)\b/.test(title) ? 'applied' as const : undefined;
    const d: DialogSection = { title, group, turns: [] };
    const lines = blk.body.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const sp = lines[i].match(/^([A-Z]):\s*(.+)$/);
      if (!sp) continue;
      const py = (lines[i + 1] ?? '').trim();
      const ko = (lines[i + 2] ?? '').trim();
      if (!py || !ko) continue;
      d.turns.push({ speaker: sp[1], verse: makeVerse(id, sp[2].trim(), py, ko) });
      i += 2;
    }
    return d;
  }).filter((d) => d.turns.length > 0);
}

/** `### 1. 제목 — 뜻` 아래 `- zh | pinyin | ko` 예문. */
function parsePatterns(body: string, id: string): Pattern[] {
  return headingBlocks(body).map((blk) => {
    const h = blk.title.replace(/^\d+\.\s*/, '');
    const dash = h.search(/\s[—–-]\s/);
    const colon = h.match(/\s+[:：]\s+/);
    let title = h.trim();
    let meaning = '';
    if (dash >= 0) {
      title = h.slice(0, dash).trim();
      meaning = h.slice(dash + 3).trim();
    } else if (colon && colon.index !== undefined) {
      title = h.slice(0, colon.index).trim();
      meaning = h.slice(colon.index + colon[0].length).trim();
    }
    const examples: Verse[] = [];
    for (const line of bulletLines(blk.body)) {
      const p = line.split('|').map((x) => x.trim());
      if (p.length >= 3 && p[0] && p[1] && p[2]) examples.push(makeVerse(id, p[0], p[1], p[2]));
    }
    return { title, meaning, examples };
  }).filter((p) => p.title);
}

/** `### 과업 제목` 아래 `- 설명` 줄. */
function parseTasks(body: string): Task[] {
  return headingBlocks(body).map((blk) => ({
    title: blk.title.replace(/^과업\s*\d+\s*[:：]\s*/, '').trim() || '롤플레이',
    lines: bulletLines(blk.body).map((text) => ({ text })),
  })).filter((t) => t.lines.length > 0);
}

function parseLesson(vol: number, file: string, text: string): Lesson {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const m = lines[0].match(/第.*?课\s*:\s*(\d+)\.\s*(\S+)\s+(.+?)\s*\((.+)\)\s*$/);
  if (!m) throw new Error(`title parse failed: ${file}: ${lines[0]}`);
  const no = parseInt(m[1], 10);
  const id = `v${vol}-${String(no).padStart(2, '0')}`;
  const lesson: Lesson = {
    id, vol, no, level: levelOf(vol), titleZh: m[2], titlePinyin: m[3].trim(), titleKo: m[4],
    situation: [], text: [], vocab: [], related: [], patterns: [], tasks: [],
    traps: [], grammar: [], dialogs: [],
  };
  for (const s of splitSections(lines.slice(1).join('\n'))) {
    if (s.head.startsWith('情景')) {
      lesson.situation = bulletLines(s.body);
    } else if (s.head.startsWith('本文')) {
      for (const g of s.body.split(/\n\s*\n/)) {
        const l = g.split('\n').map(x => x.trim()).filter(Boolean);
        if (l.length >= 3) lesson.text.push(makeVerse(id, l[0], l[1], l[2]));
      }
    } else if (s.head.startsWith('主要词汇') || s.head.startsWith('核心表达')) {
      for (const blk of s.body.split(/^### /m).slice(1)) {
        const bl = blk.split('\n');
        const h = bl[0].replace(/^\d+\.\s*/, '').split(/\s+\/\s+/);
        const v = { zh: h[0]?.trim(), pinyin: h[1]?.trim(), pos: (h[2] ?? '').replace(/^\[|\]$/g, ''), ko: h.slice(3).join(' / ').trim() } as Lesson['vocab'][number];
        for (const l of bl.slice(1)) {
          const kv = l.match(/^-\s*(.+?):\s*(.*)$/);
          if (!kv) continue;
          if (kv[1].startsWith('한자')) v.hanjaNote = kv[2];
          else if (kv[1].startsWith('例句')) v.exZh = kv[2];
          else if (kv[1] === 'Pinyin') v.exPinyin = kv[2];
          else if (kv[1].startsWith('번역')) v.exKo = kv[2];
        }
        lesson.vocab.push(v);
      }
    } else if (s.head.startsWith('相关词汇')) {
      for (const blk of s.body.split(/^### /m).slice(1)) {
        const nl = blk.indexOf('\n');
        lesson.related.push({
          title: blk.slice(0, nl).trim(),
          rows: rows(blk.slice(nl + 1)).map(r => ({ zh: r[0], pinyin: r[1], ko: r[2] })),
        });
      }
    } else if (s.head.startsWith('发音陷阱')) {
      lesson.traps = rows(s.body).filter(r => r.length >= 4)
        .map(r => ({ target: r[0], pinyin: r[1], mistake: r[2], correct: r[3] }));
    } else if (s.head.startsWith('语法点')) {
      for (const blk of s.body.split(/^### /m).slice(1)) {
        const bl = blk.split('\n');
        lesson.grammar.push({ title: bl[0].replace(/^\d+\.\s*/, '').trim(), lines: bl.slice(1).map(x => x.replace(/^-\s*/, '').trim()).filter(Boolean) });
      }
    } else if (s.head.startsWith('应用会话') || s.head.startsWith('对话')) {
      lesson.dialogs.push(...parseDialogSections(s.head, s.body, id));
    } else if (s.head.startsWith('句型练习')) {
      lesson.patterns.push(...parsePatterns(s.body, id));
    } else if (s.head.startsWith('角色扮演')) {
      lesson.tasks.push(...parseTasks(s.body));
    }
  }
  if (!lesson.text.length && lesson.dialogs.length) {
    lesson.text = lesson.dialogs.flatMap((d) => d.turns.map((t) => t.verse));
  }
  return lesson;
}

const meta: LessonMeta[] = [];
// 단어장: 각 과 '단어' 섹션 + 관련 어휘 행 + 공통 사전 md(Doc/Dictionary/dict-*.md)에서 만든다 (외부 사전 미사용).
type DictEntry = { p: string; pos?: string; ko: string; h?: string; ex?: [string, string, string]; l: string; senses?: string[] };
const dict: Record<string, DictEntry> = {};
// 흔한 다의어의 다중 뜻 (Doc/Dictionary/senses.json)
const sensesData: Record<string, string[]> = JSON.parse(readFileSync(join(ROOT, 'Doc', 'Dictionary', 'senses.json'), 'utf8'));

/** Doc/Dictionary/dict-*.md → 표제어별 병음/읽기·뜻·한자 풀이. 표제어와 읽기는 `|` 또는 첫 공백으로 나눈다. */
type MdDictEntry = { p: string; senses: string[]; h?: string };
function parseDictMd(): Record<string, MdDictEntry> {
  const dir = join(ROOT, 'Doc', 'Dictionary');
  const out: Record<string, MdDictEntry> = {};
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((x) => /^dict-[a-z0-9]\.md$/.test(x)).sort()) {
    let cur: MdDictEntry | null = null;
    for (const line of readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n').split('\n')) {
      const head = line.match(/^###\s+(.+?)\s*$/);
      if (head) {
        const body = head[1].trim();
        const bar = body.indexOf('|');
        const sp = body.indexOf(' ');
        const cut = bar >= 0 ? bar : sp;
        const word = cut >= 0 ? body.slice(0, cut).trim() : body;
        const reading = cut >= 0 ? body.slice(cut + 1).trim() : '';
        if (!word) { cur = null; continue; }
        cur = out[word] ?? (out[word] = { p: reading, senses: [] });
        if (!cur.p && reading) cur.p = reading;
        continue;
      }
      if (!cur) continue;
      const metaLine = line.match(/^-\s*(한자 풀이|어원)\s*:\s*(.*)$/);
      if (metaLine) { if (!cur.h) cur.h = metaLine[2].trim(); continue; }
      const sense = line.match(/^\s*\d+\.\s+(.*)$/);
      if (sense && sense[1].trim()) cur.senses.push(sense[1].trim());
    }
  }
  return out;
}
const volumes = Array.from({ length: 8 }, (_, index) => {
  const vol = index + 1;
  const dir = join(SRC, `vol${vol}`);
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir).filter(f => f.endsWith('.md')).sort();
  return files.map(f => parseLesson(vol, f, readFileSync(join(dir, f), 'utf8')));
});
const annotateGrammar = createGrammarAnnotator(volumes.flat());
for (const [index, lessons] of volumes.entries()) {
  const vol = index + 1;
  for (const lesson of lessons) {
    for (const point of lesson.grammar) {
      point.readings = {
        title: annotateGrammar(point.title, point.title),
        lines: point.lines.map(line => annotateGrammar(line, point.title)),
      };
    }
    for (const task of lesson.tasks) {
      for (const line of task.lines) line.readings = annotateGrammar(line.text, task.title);
    }
  }
  writeFileSync(join(OUT, `lessons-vol${vol}.json`), JSON.stringify(lessons));
  for (const l of lessons) meta.push({ id: l.id, vol: l.vol, no: l.no, level: l.level, titleZh: l.titleZh, titlePinyin: l.titlePinyin, titleKo: l.titleKo });
  console.log(`vol${vol}: ${lessons.length} lessons`);
}
// 공통 사전 md 병합 (Doc/Dictionary/dict-*.md): 표제어·읽기·뜻·한자 풀이를 보강/추가한다.
const mdDict = parseDictMd();
let mdAdded = 0, mdEnriched = 0;
for (const [word, e] of Object.entries(mdDict)) {
  const cur = dict[word];
  if (!cur) {
    dict[word] = { p: e.p, ko: e.senses[0] ?? '', h: e.h, senses: e.senses.length ? e.senses : undefined, l: '' };
    mdAdded++;
    continue;
  }
  let changed = false;
  if (e.p && !cur.p) { cur.p = e.p; changed = true; }
  if (!cur.h && e.h) { cur.h = e.h; changed = true; }
  if (!cur.ko && e.senses[0]) { cur.ko = e.senses[0]; changed = true; }
  if (!cur.senses && e.senses.length) { cur.senses = e.senses; changed = true; }
  if (changed) mdEnriched++;
}
console.log(`dict md: added ${mdAdded}, enriched ${mdEnriched}`);
// 다의어 senses 병합
for (const [w, senses] of Object.entries(sensesData)) {
  if (dict[w]) dict[w].senses = senses;
}
type ApprovedExample = { word: string; text: string; pinyin: string; ko: string };
const approvedExamplesData: { app: string; examples: ApprovedExample[] } = JSON.parse(
  readFileSync(join(ROOT, 'Doc', 'Dictionary', 'approved-examples.json'), 'utf8'),
);
if (approvedExamplesData.app !== 'ChinSpeak') throw new Error(`approved-examples app mismatch: ${approvedExamplesData.app}`);
let appliedExamples = 0;
let keptExamples = 0;
let conflictExamples = 0;
let missingExampleWords = 0;
let invalidExamples = 0;
const exampleConflicts: string[] = [];
for (const ex of approvedExamplesData.examples) {
  if (!ex.word || !ex.text || !ex.pinyin || !ex.ko) { invalidExamples++; continue; }
  const entry = dict[ex.word];
  if (!entry) { missingExampleWords++; continue; }
  if (entry.ex) {
    if (entry.ex[0] === ex.text && entry.ex[1] === ex.pinyin && entry.ex[2] === ex.ko) keptExamples++;
    else {
      conflictExamples++;
      if (exampleConflicts.length < 5) exampleConflicts.push(`${ex.word}: existing example kept`);
    }
    continue;
  }
  entry.ex = [ex.text, ex.pinyin, ex.ko];
  appliedExamples++;
}
console.log(`approved examples: ${appliedExamples} applied, ${keptExamples} kept, ${conflictExamples} conflicts, ${missingExampleWords} missing words, ${invalidExamples} invalid`);
if (exampleConflicts.length) console.log(`example conflicts: ${exampleConflicts.join(' / ')}`);
writeFileSync(join(OUT, 'word-dict.json'), JSON.stringify(dict));
console.log(`dict: ${Object.keys(dict).length}`);
// 뜻 대체(fallback): 뜻이 없는 글자에만 쓰인다. 앱에는 Doc/Dictionary/ai-glosses.json 사본만 내보낸다.
type AiGlossEntry = { term: string; glosses: string[] };
const aiGlossesData: { app?: string; entries: AiGlossEntry[] } = JSON.parse(
  readFileSync(join(ROOT, 'Doc', 'Dictionary', 'ai-glosses.json'), 'utf8'),
);
if (aiGlossesData.app && aiGlossesData.app !== 'ChinSpeak') throw new Error(`ai-glosses app mismatch: ${aiGlossesData.app}`);
for (const entry of aiGlossesData.entries) {
  if (!entry.term || !entry.glosses?.length || entry.glosses.some(g => !g)) {
    throw new Error(`invalid ai-gloss entry: ${entry.term}`);
  }
}
writeFileSync(join(OUT, 'ai-glosses.json'), JSON.stringify(aiGlossesData));
console.log(`ai-glosses: ${aiGlossesData.entries.length}`);
writeVocabularyTopics(ROOT, volumes.flat());
writeFileSync(join(OUT, 'lessons-meta.json'), JSON.stringify(meta));
console.log(`meta: ${meta.length}`);
