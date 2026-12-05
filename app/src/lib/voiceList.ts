const NOVELTY = new Set([
  'Bubbles', 'Cellos', 'Wobble', 'Fred', 'Good News', 'Jester', 'Junior', 'Kathy',
  'Organ', 'Superstar', 'Ralph', 'Trinoids', 'Whisper', 'Zarvox', 'Albert', 'Bad News',
  'Bahh', 'Bells', 'Boing', 'Bruce', 'Deranged', 'Hysterical', 'Pipe Organ', 'Princess',
  'Sandy', 'Shelley', 'Flo', 'Grandma', 'Grandpa', 'Reed', 'Rocko', 'Eddy',
]);

const PREFERRED = [
  'Samantha', 'Ava', 'Allison', 'Susan', 'Karen', 'Daniel', 'Alex', 'Nicky', 'Aaron', 'Joey',
  'Kyoko', 'O-ren', 'Yuna', '유나', 'Tingting', 'Ting-Ting', 'Meijia', 'Mei-Jia',
];

/**
 * 학습 대상 언어만 남긴다.
 * - 중국어: 본토 보통화(zh-CN, zh-SG, zh-Hans). zh-TW/zh-HK 제외.
 * - 영어: 미국 영어(en-US). en-GB/AU 등 제외.
 * - 일본어: ja-JP, 한국어: ko-KR.
 */
const LOCALE_PATTERNS: Record<string, RegExp> = {
  zh: /^zh$|^zh[-_](cn|sg|hans)([-_].*)?$/,
  en: /^en$|^en[-_]us([-_].*)?$/,
  ja: /^ja$|^ja[-_]jp([-_].*)?$/,
  ko: /^ko$|^ko[-_]kr([-_].*)?$/,
};

const normalize = (lang: string) => lang.toLowerCase().replace('_', '-');

const baseName = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, '').trim();

const FEMALE_NAMES = [
  'huihui', 'yaoyao', 'xiaoxiao', 'xiaoyi', 'ayumi', 'haruka', 'nanami', 'mayumi',
  'tingting', 'meijia', 'kyoko', 'o-ren', 'samantha', 'karen', 'ava', 'allison',
  'susan', 'victoria', 'fiona', 'tessa', 'moira', 'serena', 'yuna', 'sunhi',
  'heami', 'seohyeon', 'jimin', 'zira', 'hazel', 'aria', 'jenny', 'emma',
  'michelle', 'ana', 'ashley', 'cora', 'elizabeth', 'monica', 'sara', 'nancy',
  'amber', 'luna', 'olivia', 'irene', 'us english', '日本語', '普通话',
];

const MALE_NAMES = [
  'kangkang', 'yunxi', 'yunjian', 'yunyang', 'yunze', 'yunhao', 'zhiwei', 'keita',
  'daichi', 'naoki', 'ichiro', 'takumi', 'kenji', 'alex', 'daniel', 'fred', 'aaron',
  'arthur', 'gordon', 'lee', 'oliver', 'thomas', 'david', 'mark', 'guy', 'eric',
  'christopher', 'andrew', 'brian', 'roger', 'steffan', 'ryan', 'tony', 'jason',
  'brandon', 'jacob', 'william', 'liam', 'connor', 'injoon', 'gookmin', 'bongjin',
  'hyunwoo',
];

/**
 * 성별 판별용 이름 본문. 공급자 접두어(microsoft/google/samsung/apple)를 지우고
 * " - " 앞부분만 남긴 뒤 괄호(반각·전각)를 지워 소문자로 만든다.
 */
function voiceCore(name: string): string {
  return name
    .replace(/\b(?:microsoft|google|samsung|apple)\b/gi, ' ')
    .split(' - ')[0]
    .replace(/\([^)]*\)|（[^）]*）/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** 이름으로 성별을 추정한다. 확실하지 않으면 null. */
export function voiceGender(voice: SpeechSynthesisVoice): '남성' | '여성' | null {
  const core = voiceCore(voice.name);
  if (/\bfemale\b/.test(core) || FEMALE_NAMES.some((name) => core.includes(name))) return '여성';
  if (/\bmale\b/.test(core) || MALE_NAMES.some((name) => core.includes(name))) return '남성';
  return null;
}

/** 같은 로캘의 음성을 모두 남긴다. 중국어는 북경어, 영어는 미국 영어만. */
export function cleanVoices(voices: SpeechSynthesisVoice[], locale: string): SpeechSynthesisVoice[] {
  const prefix = normalize(locale).slice(0, 2);
  const pattern = LOCALE_PATTERNS[prefix];
  const seen = new Set<string>();
  return voices
    .filter((voice) => {
      const lang = normalize(voice.lang);
      if (!lang.startsWith(prefix)) return false;
      return pattern ? pattern.test(lang) : true;
    })
    .filter((voice) => !NOVELTY.has(voice.name))
    .filter((voice) => {
      const key = `${voice.name}|${voice.lang}|${voice.localService}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => {
      const ai = PREFERRED.indexOf(a.name);
      const bi = PREFERRED.indexOf(b.name);
      if (ai !== -1 || bi !== -1) return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
      return a.name.localeCompare(b.name);
    });
}

/** select 옵션 라벨. 음질 점수 없이 이름·언어·온라인 여부만 보여 준다. */
export function voiceLabel(voice: SpeechSynthesisVoice): string {
  const service = voice.localService === false ? ' · 온라인' : ' · 오프라인';
  const gender = voiceGender(voice);
  const genderPart = gender ? ` · ${gender}` : '';
  return `${voice.name} · ${voice.lang}${genderPart}${service}`;
}

/**
 * 저장된 voiceURI로 음성을 찾는다. OS 업데이트나 음성팩 재설치로 URI가
 * 바뀌어도 이름이 URI에 남아 있으면 다시 찾아 준다.
 */
export function findVoice(voices: SpeechSynthesisVoice[], uri: string | null | undefined): SpeechSynthesisVoice | null {
  if (!uri) return null;
  const exact = voices.find((voice) => voice.voiceURI === uri);
  if (exact) return exact;
  const target = uri.toLowerCase();
  return voices.find((voice) => {
    const name = baseName(voice.name).toLowerCase();
    return name.length >= 2 && target.includes(name);
  }) ?? null;
}

/**
 * 자동 재생용 음성 선택. 저장한 음성이 유효하면 그것을 쓰고,
 * 아니면 사용 가능한 첫 번째 음성을 쓴다. 오프라인이면 기기 음성만 고른다.
 */
export function pickVoice(
  voices: SpeechSynthesisVoice[],
  locale: string,
  preferredUri?: string | null,
): SpeechSynthesisVoice | null {
  const pool = cleanVoices(voices, locale);
  const online = typeof navigator === 'undefined' ? true : navigator.onLine;
  const usable = online ? pool : pool.filter((voice) => voice.localService !== false);
  if (preferredUri) {
    const preferred = findVoice(usable, preferredUri);
    if (preferred) return preferred;
  }
  return usable[0] ?? null;
}

/**
 * A 화자 음성과 다른 음성을 고른다. B 화자 자동 배정에 쓰며,
 * 다른 음성이 없으면 null을 돌려 호출한 쪽이 A로 폴백하게 한다.
 */
export function pickAlternateVoice(
  voices: SpeechSynthesisVoice[],
  locale: string,
  primaryUri?: string | null,
): SpeechSynthesisVoice | null {
  const pool = cleanVoices(voices, locale);
  const online = typeof navigator === 'undefined' ? true : navigator.onLine;
  const usable = online ? pool : pool.filter((voice) => voice.localService !== false);
  const primary = pickVoice(voices, locale, primaryUri);
  return usable.find((voice) => voice.voiceURI !== primary?.voiceURI) ?? null;
}

/** Android Chrome first getVoices() can be empty. Poll briefly and listen for changes. */
export function watchVoices(update: () => void): () => void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return () => undefined;
  let stopped = false;
  const run = () => { if (!stopped) update(); };
  const timer = window.setInterval(run, 500);
  const stopTimer = window.setTimeout(() => window.clearInterval(timer), 8000);
  window.speechSynthesis.addEventListener('voiceschanged', run);
  update();
  return () => {
    stopped = true;
    window.clearInterval(timer);
    window.clearTimeout(stopTimer);
    window.speechSynthesis.removeEventListener('voiceschanged', run);
  };
}
