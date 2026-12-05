// 1차: 사전 합성 mp3 (manifest 조회) / 2차: Web Speech 폴백 (§9.1)
import { useSettingsStore } from '../stores/useSettingsStore';
import { useOfflineStore } from '../stores/useOfflineStore';
import { cleanVoices, findVoice, pickAlternateVoice, pickVoice } from './voiceList';
const B = import.meta.env.BASE_URL;
// scripts/tts-texts.ts 의 normalizeTts 와 동일해야 한다
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();

/** scripts/tts-texts.ts 의 zhSpeech 와 동일. 전화번호처럼 숫자 한자가 7개 이상 이어지면 1 은 yāo(幺)로 읽는다. 합성·기기 음성 모두 동일해야 한다 */
export const zhSpeech = (s: string) => s.replace(/[一二三四五六七八九零〇]{7,}/g, (m) => m.replace(/一/g, '幺'));

type Manifest = Record<string, string>;
const MANIFEST_VERSION = '2026-12-02-1';
async function fetchManifest(file: string): Promise<Manifest> {
  try {
    const r = await fetch(`${B}data/${file}?v=${MANIFEST_VERSION}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('manifest');
    return (await r.json()) as Manifest;
  } catch {
    try {
      const r = await fetch(`${B}data/${file}`);
      return r.ok ? ((await r.json()) as Manifest) : {};
    } catch {
      return {};
    }
  }
}
let manifestP: Promise<Manifest> | null = null;
const loadManifest = (): Promise<Manifest> =>
  (manifestP ??= fetchManifest('zh-tts-manifest.json'));

export const mp3Url = async (text: string): Promise<string | null> => {
  const f = (await loadManifest())[normalize(text)];
  return f ? `${B}tts/${f}` : null;
};

let bManifestP: Promise<Manifest> | null = null;
const loadBManifest = (): Promise<Manifest> =>
  (bManifestP ??= fetchManifest('zh-b-tts-manifest.json'));
export const bMp3Url = async (text: string): Promise<string | null> => {
  const f = (await loadBManifest())[normalize(text)];
  return f ? `${B}tts/${f}` : null;
};

// ── 한글 음성 (옵션): 본문 한글 번역을 사전 합성 mp3 로 재생 ──
/** scripts/tts-texts.ts 의 koSpeech 와 동일해야 한다 (괄호 보충설명은 읽지 않음) */
export const koSpeech = (s: string) => normalize(s.replace(/\([^)]*\)/g, ''));
let koManifestP: Promise<Manifest> | null = null;
const loadKoManifest = (): Promise<Manifest> =>
  (koManifestP ??= fetch(`${B}data/ko-tts-manifest.json`)
    .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : ({} as Manifest)))
    .catch(() => ({} as Manifest)));
export const koMp3Url = async (text: string): Promise<string | null> => {
  const f = (await loadKoManifest())[koSpeech(text)];
  return f ? `${B}tts/${f}` : null;
};

let audio: HTMLAudioElement | null = null;
let settle: (() => void) | null = null; // 진행 중인 speakAsync 를 끝낸다
let speechRequest = 0;
export const ttsSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

/** 학습 언어의 기기 음성이 있는지. 없으면 기기 음성 설정이어도 녹음 음성으로 대신 재생한다. */
function hasDeviceVoice(voiceUri: string | null | undefined = null): boolean {
  if (!ttsSupported()) return false;
  return pickVoice(window.speechSynthesis.getVoices(), 'zh-CN', voiceUri ?? null) !== null;
}

export function stopSpeak() {
  speechRequest++;
  if (audio) { audio.pause(); audio = null; }
  if (ttsSupported()) window.speechSynthesis.cancel();
  const s = settle; settle = null; s?.();
}

function speakFallback(text: string, rate: number, done?: () => void, lang = 'zh-CN', voiceUriOverride?: string | null) {
  if (!ttsSupported()) {
    useOfflineStore.setState({ playbackError: '이 브라우저는 기기 음성을 지원하지 않아요. 녹음 음성을 선택해 주세요.' });
    return done?.();
  }
  const { koreanVoiceUri, ttsVoiceUri, ttsVolume } = useSettingsStore.getState();
  const selectedUri = voiceUriOverride !== undefined
    ? voiceUriOverride
    : lang.startsWith('ko') ? koreanVoiceUri : ttsVoiceUri;
  const voice = pickVoice(window.speechSynthesis.getVoices(), lang, selectedUri) ?? undefined;
  const u = new SpeechSynthesisUtterance(lang.startsWith('zh') ? zhSpeech(text) : text);
  u.lang = voice ? voice.lang.replace('_', '-') : lang;
  if (voice) u.voice = voice;
  u.rate = rate;
  u.volume = ttsVolume;
  let finished = false;
  let started = false;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (watchdog !== undefined) clearTimeout(watchdog);
    done?.();
  };
  u.onstart = () => { started = true; if (watchdog !== undefined) clearTimeout(watchdog); };
  u.onend = finish;
  u.onerror = finish;
  watchdog = setTimeout(() => { if (!started) finish(); }, 4000);
  window.speechSynthesis.speak(u);
}

function playRecorded(url: string | null, fallbackText: string, fallbackLang: 'zh-CN' | 'ko-KR', speed: number, device: boolean, voiceUriOverride?: string | null): Promise<void> {
  const settings = useSettingsStore.getState();
  const request = speechRequest;
  return new Promise<void>((resolve) => {
    let finished = false;
    const finish = () => { if (!finished) { finished = true; if (settle === finish) settle = null; resolve(); } };
    settle = finish;
    const fallback = () => {
      if (!device && !navigator.onLine) {
        useOfflineStore.setState({ playbackError: '저장된 녹음 음원을 재생하지 못했어요. 연결 후 음원 저장 상태를 확인해 주세요.' });
        finish();
      } else speakFallback(fallbackText, speed, finish, fallbackLang, voiceUriOverride);
    };
    if (!url) return fallback();
    const a = new Audio(url);
    a.playbackRate = speed;
    a.volume = settings.ttsVolume;
    audio = a;
    a.onended = () => { if (audio === a) audio = null; finish(); };
    a.onerror = () => { if (audio === a) { audio = null; fallback(); } };
    a.play().catch(() => {
      if (audio === a && request === speechRequest) {
        audio = null;
        fallback();
      }
    });
  });
}

/** 재생이 끝나거나(또는 stopSpeak 로 중단되면) resolve 된다. */
export async function speakAsync(text: string, rate?: number, lang: 'zh' | 'ko' = 'zh', forceDevice = false, voiceUriOverride?: string | null): Promise<void> {
  const settings = useSettingsStore.getState();
  const speed = rate ?? (lang === 'ko' ? settings.koreanRate : settings.ttsRate);
  stopSpeak();
  useOfflineStore.setState({ playbackError: null });
  const request = speechRequest;
  const device = forceDevice || (settings.voiceMode === 'device' && (lang === 'ko' || hasDeviceVoice(voiceUriOverride ?? settings.ttsVoiceUri)));
  const url = device ? null : await (lang === 'ko' ? koMp3Url(text) : mp3Url(text));
  // 음원을 조회하는 동안 중단하거나 다른 재생을 시작했으면 이전 요청은 재생하지 않는다.
  if (request !== speechRequest) return;
  const fb = lang === 'ko' ? koSpeech(text) : text;
  const fl = lang === 'ko' ? 'ko-KR' : 'zh-CN';
  return playRecorded(url, fb, fl, speed, device, voiceUriOverride);
}

/**
 * 기기 음성 모드에서 B 화자에게 쓸 음성 URI를 고른다.
 * 단일 음성(deviceAB=false)이면 B도 A 음성을 쓴다.
 * 화자 분리(deviceAB=true)이면 저장한 B 음성 → A와 다른 zh-CN 음성 → A 순으로 폴백한다.
 */
function dialogueBVoiceUri(): string | null | undefined {
  const { ttsVoiceUri, voiceUriB, deviceAB } = useSettingsStore.getState();
  if (!deviceAB) return ttsVoiceUri;
  if (!ttsSupported()) return voiceUriB ?? ttsVoiceUri;
  const pool = cleanVoices(window.speechSynthesis.getVoices(), 'zh-CN');
  const online = typeof navigator === 'undefined' ? true : navigator.onLine;
  const usable = online ? pool : pool.filter((voice) => voice.localService !== false);
  const saved = findVoice(usable, voiceUriB);
  if (saved) return saved.voiceURI;
  const alternate = pickAlternateVoice(window.speechSynthesis.getVoices(), 'zh-CN', ttsVoiceUri);
  return alternate?.voiceURI ?? ttsVoiceUri;
}

export async function speakDialogueB(text: string, rate?: number): Promise<void> {
  const settings = useSettingsStore.getState();
  const deviceUsable = settings.voiceMode === 'device' && hasDeviceVoice(settings.ttsVoiceUri);
  if (deviceUsable && !settings.deviceAB) return speakAsync(text, rate);
  const speed = rate ?? settings.ttsRate;
  if (deviceUsable) return speakAsync(text, speed, 'zh', true, dialogueBVoiceUri());
  stopSpeak();
  useOfflineStore.setState({ playbackError: null });
  const request = speechRequest;
  const url = await bMp3Url(text);
  if (request !== speechRequest) return;
  if (!url) return speakAsync(text, speed);
  return playRecorded(url, text, 'zh-CN', speed, false);
}

export function previewKoreanVoice() {
  return speakAsync('안녕하세요. 한국어 음성의 속도를 확인해 보세요.', undefined, 'ko', true);
}

/** 설정에서 한글 음성이 켜져 있으면 번역을 읽는다. 꺼져 있으면 즉시 반환 */
export async function speakKoIfOn(ko: string, rate?: number): Promise<void> {
  if (!useSettingsStore.getState().koVoice || !koSpeech(ko)) return;
  await speakAsync(ko, rate, 'ko');
}

export async function speak(text: string, rate: number = useSettingsStore.getState().ttsRate) {
  void speakAsync(text, rate);
}

// ── 편하게 듣기 전용: mp3 만 재생(Web Speech 폴백 금지, §6.8) ──
let passive: HTMLAudioElement | null = null;
export const getPassiveAudio = () => (passive ??= new Audio());
/** mp3 가 있으면 재생 후 true, 없으면 false (건너뛴다). 중단되면 true. */
let passiveRequest = 0;
export async function playPassive(text: string, rate: number | undefined, lang: 'zh' | 'ko' = 'zh', b = false): Promise<boolean> {
  if (document.hidden) return false;
  const request = ++passiveRequest;
  const settings = useSettingsStore.getState();
  // 녹음 음성은 항상 B 음원을 쓰고, 기기 음성에서만 화자 분리 설정을 따른다.
  const deviceUsable = settings.voiceMode === 'device' && (lang === 'ko' || hasDeviceVoice(settings.ttsVoiceUri));
  const useB = b && (deviceUsable ? settings.deviceAB : true);
  if (deviceUsable) {
    const voiceUriOverride = useB && lang === 'zh' ? dialogueBVoiceUri() : undefined;
    await speakAsync(text, rate, lang, false, voiceUriOverride);
    return !useOfflineStore.getState().playbackError;
  }
  let url = await (lang === 'ko' ? koMp3Url(text) : useB ? bMp3Url(text) : mp3Url(text));
  if (!url && useB && lang === 'zh') url = await mp3Url(text);
  if (request !== passiveRequest || document.hidden || !url) return false;
  const a = getPassiveAudio();
  return new Promise<boolean>((resolve) => {
    a.onended = () => resolve(true);
    a.onerror = () => resolve(false);
    a.src = url;
    a.playbackRate = rate ?? (lang === 'ko' ? settings.koreanRate : settings.ttsRate);
    a.play().catch(() => resolve(false));
    stopCurrent = () => resolve(true);
  });
}
let stopCurrent: (() => void) | null = null;
export function stopPassive() {
  passiveRequest++;
  stopSpeak();
  const a = passive;
  if (a) { a.onended = null; a.onerror = null; a.pause(); }
  const s = stopCurrent; stopCurrent = null; s?.();
}

// 앱이 백그라운드로 가거나 닫히면 TTS와 편하게 듣기 오디오를 즉시 멈춘다.
// 모바일 PWA는 백그라운드에서도 페이지가 살아 있어 재생이 남을 수 있다.
if (typeof document !== 'undefined') {
  const stopOnHide = () => {
    if (document.visibilityState === 'hidden') stopPassive();
  };
  document.addEventListener('visibilitychange', stopOnHide);
  window.addEventListener('pagehide', stopPassive);
}
