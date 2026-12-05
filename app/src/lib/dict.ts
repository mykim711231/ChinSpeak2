// 단어장: 원본은 Doc/Dictionary/*.md + Markdown(사람/AI 검증용).
// 배포는 빌드 시 생성한 content.sqlite를 브라우저 sql.js(WASM)로 조회한다.
// 글자를 탭하면 그 글자를 포함한 가장 긴 단어를 찾는다.
import { getDb, select } from './sqlite';

export type RelatedWord = { zh: string; pinyin: string; ko: string };
export type DictEntry = {
  p: string; pos?: string; ko: string; h?: string;
  ex?: [string, string, string]; l: string; senses?: string[];
  related?: RelatedWord[];
  /** AI가 문맥으로 만든 뜻(전문가 검증 전). 표시할 때 경고를 붙인다. */
  ai?: true;
};

function queryEntries(rows: Record<string, unknown>[]): Record<string, DictEntry> {
  const out: Record<string, DictEntry> = {};
  for (const row of rows) out[String(row.term)] = JSON.parse(String(row.json)) as DictEntry;
  return out;
}

export type AiGlossEntry = { term: string; glosses: string[] };
let aiP: Promise<Record<string, AiGlossEntry>> | null = null;
export const loadAiGlosses = (): Promise<Record<string, AiGlossEntry>> =>
  (aiP ??= (async () => {
    const db = await getDb();
    const out: Record<string, AiGlossEntry> = {};
    for (const row of select(db, 'SELECT json FROM ai_glosses')) {
      const entry = JSON.parse(String(row.json)) as AiGlossEntry;
      if (entry.glosses?.length) out[entry.term] = entry;
    }
    return out;
  })().catch(() => ({} as Record<string, AiGlossEntry>)));

/** 공개 가능한 한국어 뜻을 갖고 있는지 (빈 문자열 뜻은 없는 것으로 본다) */
const hasKorean = (e: DictEntry) => !!e.senses?.some((s) => !!s?.trim()) || !!e.ko?.trim();

/** AI 뜻으로 채운 항목. 병음·품사·예문·음성은 만들지 않는다. */
const fromAi = (gloss: AiGlossEntry, base?: DictEntry): DictEntry => ({
  p: base?.p ?? '',
  pos: base?.pos,
  h: base?.h,
  l: base?.l ?? '',
  ko: gloss.glosses[0],
  senses: gloss.glosses,
  ai: true,
});

export type Hit = { word: string; entry: DictEntry };
/** sentence 의 idx 번째 글자를 포함하는 단어들을 긴 것부터 반환 */
export async function lookup(sentence: string, idx: number): Promise<Hit[]> {
  const [db, ai] = await Promise.all([getDb(), loadAiGlosses()]);
  const chars = [...sentence];
  const candidates: string[] = [];
  for (let len = Math.min(8, chars.length); len >= 1; len--) {
    for (let s = Math.max(0, idx - len + 1); s <= idx && s + len <= chars.length; s++) {
      candidates.push(chars.slice(s, s + len).join(''));
    }
  }
  const unique = [...new Set(candidates)].filter(Boolean);
  const d = unique.length
    ? queryEntries(select(db, `SELECT term, json FROM words WHERE term IN (${unique.map(() => '?').join(',')})`, unique))
    : {};
  const hits: Hit[] = [];
  const seen = new Set<string>();
  for (let len = Math.min(8, chars.length); len >= 1; len--) {
    for (let s = Math.max(0, idx - len + 1); s <= idx && s + len <= chars.length; s++) {
      const w = chars.slice(s, s + len).join('');
      if (d[w] && !seen.has(w)) { seen.add(w); hits.push({ word: w, entry: d[w] }); }
    }
  }
  // 그 글자의 사전 항목에 한국어 뜻이 없을 때만 AI 뜻으로 대체한다.
  const ch = chars[idx];
  if (ch && ai[ch] && (!d[ch] || !hasKorean(d[ch]))) {
    const hit = hits.find((h) => h.word === ch);
    if (hit) hit.entry = fromAi(ai[ch], hit.entry);
    else hits.push({ word: ch, entry: fromAi(ai[ch]) });
  }
  // 한국어 뜻이 없는 항목은 공개하지 않는다(draft). 뜻을 추정해 채우지 않는다.
  return hits.filter((h) => hasKorean(h.entry));
}
