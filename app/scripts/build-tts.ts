// zh 텍스트 → mp3 사전 합성 (msedge-tts). 사용: npm run build:tts -- 1 (또는 all, --vol 1)
// 빌드 타임에 1회만 합성하고 결과 mp3를 커밋한다. 이미 있는 파일은 건너뛴다.
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { existsSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { zhSpeech, collectTexts, collectKo, collectBTexts, hashOf, koHashOf, bHashOf, loadLessons, readManifest, readKoManifest, readBManifest, MANIFEST, KO_MANIFEST as KO_MAN, B_MANIFEST, B_VOICE, TTS_DIR } from './tts-texts';

const argValue = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const B_MODE = process.argv.includes('--b') || argValue('--lang') === 'b' || argValue('--voice') === 'b';
const KO = !B_MODE && argValue('--lang') === 'ko';
const VOICE = B_MODE ? B_VOICE : KO ? 'ko-KR-SunHiNeural' : 'zh-CN-XiaoxiaoNeural';
const hashFn = B_MODE ? bHashOf : KO ? koHashOf : hashOf;
const collect = B_MODE ? collectBTexts : KO ? collectKo : collectTexts;
const MAN_PATH = B_MODE ? B_MANIFEST : KO ? KO_MAN : MANIFEST;
const CONCURRENCY = B_MODE ? 4 : 1;
const arg = process.argv.indexOf('--vol');
const positional = process.argv.slice(2).find(v => /^(all|\d+)$/.test(v));
const volArg = arg >= 0 ? process.argv[arg + 1] : positional ?? '1';
const vols = volArg === 'all' ? [1, 2, 3, 4, 5, 6, 7, 8] : [parseInt(volArg, 10)];
const limitIdx = process.argv.indexOf('--limit');
const limit = limitIdx >= 0 ? parseInt(process.argv[limitIdx + 1], 10) : Infinity;

mkdirSync(TTS_DIR, { recursive: true });
const manifest = B_MODE ? readBManifest() : KO ? readKoManifest() : readManifest();

async function synth(tts: MsEdgeTTS, text: string): Promise<Buffer> {
  const { audioStream } = tts.toStream(KO ? text : zhSpeech(text));
  const chunks: Buffer[] = [];
  return new Promise((resolve, reject) => {
    audioStream.on('data', (d: Buffer) => chunks.push(d));
    audioStream.on('error', reject);
    audioStream.on('close', () => (chunks.length ? resolve(Buffer.concat(chunks)) : reject(new Error('empty audio'))));
  });
}

async function newClient() {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  return tts;
}

const texts = vols.flatMap((v) => collect(loadLessons(v)));
const todo = [...new Set(texts)].filter((t) => !existsSync(join(TTS_DIR, `${hashFn(t)}.mp3`)));
console.log(`mode=${B_MODE ? 'B' : KO ? 'ko' : 'zh'} voice=${VOICE} vols=${vols} texts=${new Set(texts).size} todo=${todo.length}`);

const queue = todo.slice(0, limit);
const total = queue.length;
let ok = 0, fail = 0;
const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length || 1) }, async () => {
  let tts = await newClient();
  while (queue.length) {
    const t = queue.shift()!;
    const file = `${hashFn(t)}.mp3`;
    let done = false;
    for (let attempt = 1; attempt <= 3 && !done; attempt++) {
      try {
        writeFileSync(join(TTS_DIR, file), await synth(tts, t));
        manifest[t] = file;
        ok++; done = true;
      } catch (e) {
        console.warn(`retry ${attempt}: ${t} (${(e as Error).message})`);
        try { tts.close(); } catch { /* ignore */ }
        tts = await newClient();
      }
    }
    if (!done) fail++;
    if ((ok + fail) % 50 === 0) { writeFileSync(MAN_PATH, JSON.stringify(manifest)); console.log(`${ok + fail}/${total}`); }
  }
  try { tts.close(); } catch { /* ignore */ }
});
await Promise.all(workers);

// 이미 존재하는 파일도 manifest에 반영
for (const t of texts) if (existsSync(join(TTS_DIR, `${hashFn(t)}.mp3`))) manifest[t] = `${hashFn(t)}.mp3`;
writeFileSync(MAN_PATH, JSON.stringify(manifest));

let bytes = 0;
for (const t of new Set(texts)) { const p = join(TTS_DIR, `${hashFn(t)}.mp3`); if (existsSync(p)) bytes += statSync(p).size; }
console.log(`synthesized=${ok} failed=${fail} size(selected vols)=${(bytes / 1024 / 1024).toFixed(2)}MB`);
if (fail) process.exit(1);
