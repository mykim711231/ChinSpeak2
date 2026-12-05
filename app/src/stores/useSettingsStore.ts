import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { parseStudySource } from '../lib/studyContent';
import type { StudySource } from '../types/lesson';

export type FontSize = 'md' | 'lg' | 'xl';
export type BlueLight = 0 | 1 | 2 | 3;
export const THEMES = ['light', 'sepia', 'dark', 'system'] as const;
export type Theme = typeof THEMES[number];
export const VOICE_RATE_RANGE = { min: 0.6, max: 1.4, step: 0.05 };
type Level = 1 | 2 | 3 | 4;
type ToggleKey = 'showZh' | 'showPinyin' | 'showKo';

type S = {
  showZh: boolean;
  showPinyin: boolean;
  showKo: boolean;
  fontSize: FontSize;
  theme: Theme;
  ttsVolume: number;
  wifiOnlyDownloads: boolean;
  blueLight: BlueLight;
  ttsRate: number;
  voiceMode: 'device' | 'recorded';
  ttsVoiceUri: string | null;
  /** 기기 음성 모드에서 대화 B 화자에게 배정할 음성. null이면 A와 다른 음성을 자동 선택한다. */
  voiceUriB: string | null;
  /**
   * 기기 음성 모드에서 대화 A/B 화자를 서로 다른 음성으로 분리할지 여부.
   * false면 B도 A 음성으로 재생한다(단일 음성). 녹음 음성 모드에는 적용하지 않는다.
   */
  deviceAB: boolean;
  setVoiceMode: (mode: 'device' | 'recorded') => void;
  setTtsVoiceUri: (uri: string | null) => void;
  setVoiceUriB: (uri: string | null) => void;
  setDeviceAB: (v: boolean) => void;
  level: Level;
  onboarded: boolean;
  studySource: StudySource;
  setStudySource: (source: StudySource) => void;
  /** 녹음 음성 모드에서 전체 음원을 자동 저장하고 중단된 다운로드를 이어받는다. */
  autoDownload: boolean;
  setAutoDownload: (v: boolean) => void;
  /** 데일리·편하게 듣기·마스터리에서 중국어 뒤에 한글 번역을 읽어 줌 */
  koVoice: boolean;
  setKoVoice: (v: boolean) => void;
  lessonKoVoice: boolean;
  koreanRate: number;
  koreanVoiceUri: string | null;
  /** 원문과 한국어 뜻을 읽는 순서: after = 원문 뒤, before = 한국어 먼저 */
  setLessonKoVoice: (v: boolean) => void;
  setKoreanRate: (v: number) => void;
  setKoreanVoiceUri: (v: string | null) => void;
  flashcardAutoPlay: boolean;
  setFlashcardAutoPlay: (v: boolean) => void;
  /** 설치 안내 "다시 보지 않기"/닫은 시각(ms), 7일 후 재표시 */
  installDismissedAt: number;
  setOnboarded: (v: boolean) => void;
  dismissInstall: () => void;
  toggle: (k: ToggleKey) => void;
  setLevel: (l: Level) => void;
  setFontSize: (f: FontSize) => void;
  setTheme: (t: Theme) => void;
  setTtsVolume: (v: number) => void;
  setWifiOnlyDownloads: (v: boolean) => void;
  setBlueLight: (b: BlueLight) => void;
  setTtsRate: (r: number) => void;
  resetSettings: () => void;
};

export const useSettingsStore = create<S>()(
  persist(
    (set) => ({
      showZh: true,
      showPinyin: true,
      showKo: true,
      fontSize: 'md',
      theme: 'light',
      ttsVolume: 1,
      wifiOnlyDownloads: false,
      blueLight: 0,
      ttsRate: 1,
      voiceMode: 'device',
      ttsVoiceUri: null,
      voiceUriB: null,
      deviceAB: true,
      setVoiceMode: (voiceMode) => set({ voiceMode }),
      setTtsVoiceUri: (ttsVoiceUri) => set({ ttsVoiceUri }),
      setVoiceUriB: (voiceUriB) => set({ voiceUriB }),
      setDeviceAB: (deviceAB) => set({ deviceAB }),
      level: 1,
      onboarded: false,
      studySource: 'combined',
      setStudySource: (studySource) => set({ studySource }),
      autoDownload: true,
      setAutoDownload: (autoDownload) => set({ autoDownload }),
      koVoice: true,
      setKoVoice: (koVoice) => set({ koVoice }),
      lessonKoVoice: true,
      koreanRate: 1,
      koreanVoiceUri: null,
      setLessonKoVoice: (lessonKoVoice) => set({ lessonKoVoice }),
      setKoreanRate: (koreanRate) => set({ koreanRate }),
      setKoreanVoiceUri: (koreanVoiceUri) => set({ koreanVoiceUri }),
      flashcardAutoPlay: true,
      setFlashcardAutoPlay: (flashcardAutoPlay) => set({ flashcardAutoPlay }),
      installDismissedAt: 0,
      setOnboarded: (onboarded) => set({ onboarded }),
      dismissInstall: () => set({ installDismissedAt: Date.now() }),
      toggle: (k) => set((s) => ({ [k]: !s[k] }) as Partial<S>),
      setLevel: (level) => set({ level }),
      setFontSize: (fontSize) => set({ fontSize }),
      setTheme: (theme) => set({ theme }),
      setTtsVolume: (ttsVolume) => set({ ttsVolume }),
      setWifiOnlyDownloads: (wifiOnlyDownloads) => set({ wifiOnlyDownloads }),
      setBlueLight: (blueLight) => set({ blueLight }),
      setTtsRate: (ttsRate) => set({ ttsRate }),
      resetSettings: () => set((state) => ({
        showZh: true,
        showPinyin: true,
        showKo: true,
        fontSize: 'md',
        theme: 'light',
        ttsVolume: 1,
        wifiOnlyDownloads: false,
        blueLight: 0,
        ttsRate: 1,
        voiceMode: 'device',
        ttsVoiceUri: null,
        voiceUriB: null,
        deviceAB: true,
        level: 1,
        koVoice: true,
        lessonKoVoice: true,
        koreanRate: 1,
        koreanVoiceUri: null,
        flashcardAutoPlay: true,
        onboarded: state.onboarded,
        installDismissedAt: state.installDismissedAt,
        autoDownload: state.autoDownload,
        studySource: state.studySource,
      })),
    }),
    {
      name: 'chinspeak2-settings',
      version: 11,
      // 이전 단어/구/절 선택은 표시 여부만 유지한다. 나머지 사용자 설정은 보존한다.
      migrate: (old) => {
        const o = (old ?? {}) as Record<string, unknown>;
        const { large, showBreaks, breakLevel, showMeaningUnits, koOrder, ...rest } = o;
        const source = parseStudySource(typeof rest.studySource === 'string' ? rest.studySource : null);
        return {
          ...rest,
          studySource: source,
          fontSize: rest.fontSize ?? (large ? 'lg' : 'md'),
          voiceUriB: typeof rest.voiceUriB === 'string' ? rest.voiceUriB : null,
          deviceAB: typeof rest.deviceAB === 'boolean' ? rest.deviceAB : true,
        } as unknown as S;
      },
    },
  ),
);
