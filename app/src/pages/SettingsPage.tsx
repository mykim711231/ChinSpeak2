import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { cachedCount, cancelAudioDownloads, deleteVol, downloadVol, volUrls } from '../lib/offline';
import { LEVEL_NAMES } from '../lib/contentLoader';
import { VOICE_RATE_RANGE, useSettingsStore, type FontSize, type BlueLight } from '../stores/useSettingsStore';
import { previewKoreanVoice, speak, stopSpeak, ttsSupported } from '../lib/tts';
import { pauseOfflineDownload } from '../lib/pwa';
import { useOfflineStore } from '../stores/useOfflineStore';
import OfflineStatus from '../components/OfflineStatus';
import AppUpdate from '../components/AppUpdate';
import VoiceHelp from '../components/VoiceHelp';
import {
  getStorageInfo, clearContentCaches, clearAllCaches,
  exportBackup, importBackup, resetAllUserData, type StorageInfo,
} from '../lib/storage';
import { Card, Row, Toggle, Segmented, SectionHeader } from '../components/ui';
import { THEMES } from '../stores/useSettingsStore';
import Icon from '../components/Icon';
import { isBasicMode } from '../lib/compatibility';
import { openInChromeUrl } from '../lib/inapp';
import { isIOS } from '../lib/inapp';
import { cleanVoices, findVoice, voiceLabel, watchVoices } from '../lib/voiceList';
import VoiceSetupCard from '../components/VoiceSetupCard';

const pill = 'inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white text-sm font-semibold px-3 py-2';

function VolDownload({ vol }: { vol: number }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [have, setHave] = useState(0);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const cancel = useRef(new AbortController());
  const autoPhase = useOfflineStore((s) => s.audio);
  const refresh = async (u = urls) => setHave(await cachedCount(u));
  useEffect(() => {
    let alive = true;
    void volUrls(vol).then(async (u) => { if (!alive) return; setUrls(u); setHave(await cachedCount(u)); }).catch(() => undefined);
    return () => { alive = false; cancel.current.abort(); };
  }, [vol]);
  useEffect(() => { if (autoPhase !== 'downloading') void refresh(); }, [autoPhase]);
  const total = urls.length;
  const full = total > 0 && have >= total;
  const run = async () => {
    cancel.current = new AbortController();
    setBusy(true); setErr(null);
    try { await downloadVol(urls, setHave, cancel.current.signal); } catch { setErr('다운로드에 실패했어요. 연결을 확인하고 다시 시도해 주세요.'); }
    setBusy(false); void refresh();
  };
  const remove = async () => {
    if (removing !== null) return;
    const auto = useSettingsStore.getState().autoDownload;
    const extra = auto ? '\n자동 저장이 켜져 있으면 다시 받기 때문에, 삭제하면 자동 저장도 함께 꺼요.' : '';
    if (!window.confirm(`Vol.${vol}에서 내려받은 음원 ${have}개를 지울까요?\n지운 뒤 녹음 음성으로 들으려면 다시 받아야 해요.${extra}`)) return;
    setRemoving(0);
    try {
      if (auto) useSettingsStore.getState().setAutoDownload(false);
      await pauseOfflineDownload();
      await deleteVol(urls, (done, all) => setRemoving(Math.round((done / Math.max(1, all)) * 100)));
    } catch { setErr('지우지 못했어요. 다시 시도해 주세요.'); }
    setRemoving(null);
    void refresh();
  };
  return (
    <Row label={`Vol.${vol} 음원`} description={total ? `${have}/${total}개 저장됨${err ? ' · ' + err : ''}` : '음원이 아직 준비 중이에요.'}>
      {busy ? (
        <button type="button" className={pill} onClick={() => cancel.current.abort()}>중단 {Math.round((have / Math.max(1, total)) * 100)}%</button>
      ) : full ? (
        <button type="button" className={pill} disabled={autoPhase === 'downloading' || removing !== null} onClick={() => void remove()}><Icon name="trash" size={14} /> {removing !== null ? `지우는 중 ${removing}%` : '삭제'}</button>
      ) : (
        <button type="button" className={pill} disabled={!total || autoPhase === 'downloading'} onClick={() => void run()}><Icon name="download" size={14} /> 받기</button>
      )}
    </Row>
  );
}

export default function SettingsPage() {
  const basic = isBasicMode();
  const s = useSettingsStore();
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [deviceVoices, setDeviceVoices] = useState<SpeechSynthesisVoice[]>([]);
  const voices = cleanVoices(deviceVoices, 'zh-CN');
  const koreanVoices = cleanVoices(deviceVoices, 'ko-KR');
  const savedZhVoice = findVoice(voices, s.ttsVoiceUri);
  const savedZhBVoice = findVoice(voices, s.voiceUriB);
  const savedKoVoice = findVoice(koreanVoices, s.koreanVoiceUri);
  const savedZhMissing = !!s.ttsVoiceUri && !savedZhVoice;
  const savedZhBMissing = !!s.voiceUriB && !savedZhBVoice;
  const savedKoMissing = !!s.koreanVoiceUri && !savedKoVoice;
  const refreshVoices = () => setDeviceVoices(window.speechSynthesis.getVoices());
  const externalUrl = openInChromeUrl(window.location.href);
  useEffect(() => {
    if (!ttsSupported()) return;
    const update = () => setDeviceVoices(window.speechSynthesis.getVoices());
    const stopVoices = watchVoices(update);
    return () => {
      stopVoices();
      stopSpeak();
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const refresh = () => setDeviceVoices(window.speechSynthesis.getVoices());
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  useEffect(() => {
    if (!deviceVoices.length) return;
    const zh = findVoice(cleanVoices(deviceVoices, 'zh-CN'), s.ttsVoiceUri);
    if (zh && s.ttsVoiceUri && zh.voiceURI !== s.ttsVoiceUri) s.setTtsVoiceUri(zh.voiceURI);
    const zhB = findVoice(cleanVoices(deviceVoices, 'zh-CN'), s.voiceUriB);
    if (zhB && s.voiceUriB && zhB.voiceURI !== s.voiceUriB) s.setVoiceUriB(zhB.voiceURI);
    const ko = findVoice(cleanVoices(deviceVoices, 'ko-KR'), s.koreanVoiceUri);
    if (ko && s.koreanVoiceUri && ko.voiceURI !== s.koreanVoiceUri) s.setKoreanVoiceUri(ko.voiceURI);
  }, [deviceVoices, s.ttsVoiceUri, s.voiceUriB, s.koreanVoiceUri]);

  const showToast = (t: string) => {
    setToast(t);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), 3000);
  };
  const refresh = () => void getStorageInfo().then(setStorage);
  useEffect(() => {
    let debounce = 0;
    const onChanged = () => { window.clearTimeout(debounce); debounce = window.setTimeout(refresh, 600); };
    refresh();
    window.addEventListener('speak-audio-changed', onChanged);
    return () => {
      window.clearTimeout(debounce);
      window.removeEventListener('speak-audio-changed', onChanged);
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  const onExport = () => {
    const blob = new Blob([JSON.stringify(exportBackup(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chinspeak2-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMsg({ text: '백업 파일을 저장했습니다. 안전한 곳에 보관해 주세요.' });
  };

  const onImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f || !confirm('백업 파일의 내용으로 현재 학습 기록을 덮어씁니다. 계속하시겠습니까?')) return;
    try {
      const n = importBackup(JSON.parse(await f.text()));
      setMsg({ text: `${n}개 항목을 복원했습니다. 앱을 새로 불러옵니다…` });
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      setMsg({ text: `복원 실패: ${err instanceof Error ? err.message : '파일을 읽을 수 없습니다.'}`, error: true });
    }
  };

  const onClearContent = async () => {
    s.setAutoDownload(false);
    await pauseOfflineDownload();
    await cancelAudioDownloads();
    const n = await clearContentCaches();
    setMsg({ text: `다운로드 음원 캐시 ${n}개를 삭제했습니다. 교재·단어장과 학습 기록은 유지됩니다.` });
    refresh();
  };

  const onClearAll = async () => {
    if (!confirm('캐시와 학습 진도·복습·형광펜·플래시카드 기록 및 설정을 모두 삭제할까요?')) return;
    s.setAutoDownload(false);
    await pauseOfflineDownload();
    await cancelAudioDownloads();
    await clearAllCaches();
    resetAllUserData();
    window.location.reload();
  };

  return (
    <main className="p-4 space-y-2">
      <h1 className="text-xl font-bold">설정</h1>

      <section>
        <SectionHeader title="화면" />
        <Card className="divide-y divide-slate-200">
          <Row label="화면 테마" stack description="라이트·세피아·다크·시스템 중에서 고릅니다.">
            <Segmented<string>
              value={s.theme}
              options={THEMES.map((value) => ({ v: value, l: value === 'light' ? '라이트' : value === 'sepia' ? '세피아' : value === 'dark' ? '다크' : '시스템' }))}
              onChange={(value) => s.setTheme(value as typeof s.theme)}
            />
          </Row>
          <Row label="청색광 차단" description="화면 전체에 따뜻한 색을 덧입혀 파란빛을 줄여요. 단계가 높을수록 더 따뜻해져요." stack>
            <Segmented<string>
              value={String(s.blueLight)}
              options={[{ v: '0', l: '끄기' }, { v: '1', l: '약하게' }, { v: '2', l: '보통' }, { v: '3', l: '강하게' }]}
              onChange={(v) => { s.setBlueLight(Number(v) as BlueLight); showToast(v === '0' ? '청색광 차단을 껐어요.' : '청색광 차단을 켰어요.'); }}
            />
          </Row>
          <Row label="글자 크기" description="화면 전체의 글자 크기예요." stack>
            <Segmented<FontSize>
              value={s.fontSize}
              options={[{ v: 'md', l: '보통' }, { v: 'lg', l: '크게' }, { v: 'xl', l: '아주 크게' }]}
              onChange={(v) => { s.setFontSize(v); showToast(v === 'md' ? '글자 크기를 보통으로 맞췄어요.' : v === 'lg' ? '글자를 크게 키웠어요.' : '글자를 아주 크게 키웠어요.'); }}
            />
          </Row>
          <Row label="한자 표시" description="중국어 문장(中文)을 보여줍니다.">
            <Toggle label="한자 표시" on={s.showZh} onClick={() => { s.toggle('showZh'); showToast(s.showZh ? '한자를 숨겼어요.' : '한자를 다시 표시해요.'); }} />
          </Row>
          <Row label="병음 표시" description="한자 발음(pīnyīn)을 보여줍니다.">
            <Toggle label="병음 표시" on={s.showPinyin} onClick={() => { s.toggle('showPinyin'); showToast(s.showPinyin ? '병음을 숨겼어요.' : '병음을 다시 표시해요.'); }} />
          </Row>
          <Row label="한글 표시" description="한국어 뜻을 함께 보여줍니다.">
            <Toggle label="한글 표시" on={s.showKo} onClick={() => { s.toggle('showKo'); showToast(s.showKo ? '한글 뜻을 숨겼어요.' : '한글 뜻을 다시 표시해요.'); }} />
          </Row>
        </Card>
      </section>

      <section>
        <SectionHeader title="학습" subtitle="홈 진도의 기준 레벨과 카드 학습 동작을 설정해요." />
        <Card className="divide-y divide-slate-200">
          <Row label="내 레벨" stack>
            <Segmented<string>
              grid
              value={String(s.level)}
              options={[1, 2, 3, 4].map((l) => ({ v: String(l), l: LEVEL_NAMES[l] }))}
              onChange={(v) => { s.setLevel(Number(v) as 1 | 2 | 3 | 4); showToast('내 레벨을 바꿨어요.'); }}
            />
          </Row>
          <Row label="자동 음성 재생" description="카드가 바뀌면 자동으로 중국어 음성이 한 번 재생돼요.">
            <Toggle label="자동 음성 재생" on={s.flashcardAutoPlay} onClick={() => s.setFlashcardAutoPlay(!s.flashcardAutoPlay)} />
          </Row>
        </Card>
      </section>

      <section>
        <SectionHeader title="음성 재생 방식" subtitle="기기 음성 모드에서 브라우저가 제공하는 기기·온라인 음성을 선택할 수 있어요. 녹음 음성 모드는 MP3를 우선 재생해요." />
        <Card>
          <Row label="재생 방식" description="기기 음성을 오프라인에서 쓰려면 스마트폰에 중국어 음성팩이 설치되어 있어야 해요." stack>
            <Segmented<'device' | 'recorded'> value={s.voiceMode}
              options={[{ v: 'device', l: '기기 음성' }, { v: 'recorded', l: '녹음 음성' }]}
              onChange={(mode) => { stopSpeak(); if (mode === 'recorded' && !s.autoDownload) s.setAutoDownload(true); s.setVoiceMode(mode); showToast(mode === 'device' ? '기기 음성으로 재생해요.' : '녹음 음성으로 재생해요.'); }} />
          </Row>
          {s.voiceMode === 'recorded' ? (
            <Row label="화자 분리" description="녹음 음성은 A 대사를 A 음원, B 대사를 B 음원으로 재생해요. A Xiaoxiao(여성) / B Yunxi(남성)." stack>
              <span className="text-sm text-slate-500">A Xiaoxiao(여성) / B Yunxi(남성)</span>
            </Row>
          ) : voices.length > 1 ? (
            <Row label="화자 분리" description="B 대사를 A와 다른 목소리로 재생해요. 단일 음성을 고르면 B도 A 음성으로 재생해요." stack>
              <Segmented<'split' | 'single'>
                value={s.deviceAB ? 'split' : 'single'}
                options={[{ v: 'split', l: '화자 분리(권장)' }, { v: 'single', l: '단일 음성' }]}
                onChange={(v) => { stopSpeak(); s.setDeviceAB(v === 'split'); showToast(v === 'split' ? 'B 대사도 다른 음성으로 재생해요.' : 'B 대사도 A와 같은 음성으로 재생해요.'); }}
              />
            </Row>
          ) : (
            <Row label="화자 분리" description="이 기기에서는 중국어 기기 음성이 1개뿐이라 B도 A와 같은 음성으로 재생해요.">
              <span className="text-sm text-slate-500">A 음성으로 재생</span>
            </Row>
          )}
        </Card>
      </section>

      <section>
        <SectionHeader title="녹음 음원·오프라인 저장" subtitle="녹음 음성을 쓸 때 음원을 저장해 두면 오프라인에서도 들어요." />
        <Card className="divide-y divide-slate-200 mb-3">
          <div className="p-4"><OfflineStatus /></div>
          {s.voiceMode === 'recorded' ? <Row label="녹음 음원 자동 저장" description="녹음 음성을 사용할 때 전체 녹음 음원을 받아 두고, 중단되면 이어받아요. Wi-Fi 사용을 권장해요.">
            <Toggle label="녹음 음원 자동 저장" on={s.autoDownload} onClick={() => s.setAutoDownload(!s.autoDownload)} />
          </Row> : <Row label="녹음 음원 자동 저장" description="기기 음성 사용 중에는 받지 않아요. 녹음 음성을 선택하면 자동 저장을 설정할 수 있어요."><span className="text-sm text-slate-500">사용 안 함</span></Row>}
          <Row label="Wi-Fi에서만 음원 받기" description="모바일 데이터 사용을 줄이고 Wi-Fi에서만 오프라인 음원을 받아요.">
            <Toggle label="Wi-Fi에서만 음원 받기" on={s.wifiOnlyDownloads} onClick={() => s.setWifiOnlyDownloads(!s.wifiOnlyDownloads)} />
          </Row>

        </Card>
        <SectionHeader title="권별 녹음 음원" subtitle="녹음 음성이 필요하면 받기를 눌러 원하는 권만 직접 저장할 수 있어요." />
        <Card className="divide-y divide-slate-200">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((v) => <VolDownload key={v} vol={v} />)}
        </Card>
      </section>

      <section>
        <SectionHeader title="음성 (TTS)" subtitle={s.voiceMode === 'device' ? '선택한 중국어 기기 음성으로 읽어 줘요.' : '녹음된 mp3를 우선 재생해요.'} />
        <Card className="divide-y divide-slate-200">
          <Row label={`속도: ${s.ttsRate.toFixed(2)}×`} description="처음 배울 때는 0.80× 정도를 권해요.">
            <input
              type="range" {...VOICE_RATE_RANGE} value={s.ttsRate} className="h-6 w-36 max-w-full accent-brand" aria-label="음성 속도"
              onChange={(e) => s.setTtsRate(Number(e.target.value))}
            />
          </Row>
          <Row label={`TTS 음량: ${Math.round(s.ttsVolume * 100)}%`} description="기기 음성과 녹음 음성에 함께 적용돼요.">
            <input type="range" min={0.3} max={1} step={0.05} value={s.ttsVolume} aria-label="TTS 음량"
              onChange={(e) => s.setTtsVolume(Number(e.target.value))} className="h-6 w-36 max-w-full accent-brand" />
          </Row>
          <Row label="음성 미리 듣기">
            <button type="button" className={pill} onClick={() => void speak('你好，欢迎学习中文。', s.ttsRate)}>
              <Icon name="speaker" size={16} /> 들어보기
            </button>
          </Row>
          <Row label="중국어 음성 선택" stack description={voices.length ? `기기 음성은 오프라인 사용 가능 여부가 음성팩에 따라 달라요.${isIOS() ? ' iPhone은 웹에서 언어당 음성 1개만 제공돼요. 더 자연스러운 음성은 녹음 음성을 사용하세요.' : ''}` : '중국어 음성이 보이지 않으면 스마트폰의 음성 설정에서 중국어 음성팩을 설치해 주세요.'}>
            <select aria-label="중국어 음성 선택" value={s.ttsVoiceUri ?? ''} disabled={s.voiceMode !== 'device'}
              onChange={(e) => { stopSpeak(); s.setTtsVoiceUri(e.target.value || null); }}
              className="w-full max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-40 sm:max-w-64">
              <option value="">자동</option>
              {savedZhMissing && <option value={s.ttsVoiceUri ?? ''}>선택한 음성(기기에서 감지 안 됨)</option>}
              {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{voiceLabel(v)}</option>)}
            </select>
          </Row>
          {s.voiceMode === 'recorded' ? (
            <Row label="대화 B 화자 음성" description="녹음 음성은 B 대사를 준비된 B 음원으로 재생해요.">
              <span className="text-sm text-slate-500">B 음원</span>
            </Row>
          ) : (!s.deviceAB ? (
            <Row label="대화 B 화자 음성" description="단일 음성 모드라 B 대사도 A와 같은 중국어 음성으로 재생해요.">
              <span className="text-sm text-slate-500">A 음성으로 재생</span>
            </Row>
          ) : voices.length > 1 ? (
            <Row label="대화 B 화자 음성" stack description="B 화자에게 A와 다른 중국어 기기 음성을 배정해요. 자동은 A와 다른 음성을 고르고, 없으면 A로 재생해요.">
              <select aria-label="대화 B 화자 음성 선택" value={s.voiceUriB ?? ''}
                onChange={(event) => { stopSpeak(); s.setVoiceUriB(event.target.value || null); }}
                className="w-full max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm sm:max-w-64">
                <option value="">자동(다른 음성)</option>
                {savedZhBMissing && <option value={s.voiceUriB ?? ''}>선택한 음성(기기에서 감지 안 됨)</option>}
                {voices.map((voice) => <option key={voice.voiceURI} value={voice.voiceURI}>{voiceLabel(voice)}</option>)}
              </select>
            </Row>
          ) : (
            <Row label="대화 B 화자 음성" description="이 기기에서는 중국어 기기 음성이 1개뿐이라 B도 A와 같은 음성으로 재생해요.">
              <span className="text-sm text-slate-500">A 음성으로 재생</span>
            </Row>
          ))}
        </Card>
        <div className="mt-2"><VoiceSetupCard voices={voices} locale="zh-CN" languageLabel="중국어" externalUrl={externalUrl} onRefresh={refreshVoices} /></div>
      </section>

      <VoiceHelp externalUrl={externalUrl} />

      <section>
        <SectionHeader title="한국어 뜻 읽기" />
        <Card className="divide-y divide-slate-200">
          <Row label="교재 전체 듣기" description="대화·핵심 문장·단어를 전체 듣기할 때 원문 → 한국어 순서로 한국어 뜻을 읽어요.">
            <Toggle label="교재 전체 듣기 한국어 뜻 읽기" on={s.lessonKoVoice} onClick={() => s.setLessonKoVoice(!s.lessonKoVoice)} />
          </Row>
          <Row label="10분 데일리·편하게 듣기" description="10분 데일리는 원문 → 한국어, 편하게 듣기는 한국어 → 원문 순서로 읽어요. 데일리의 따라 말하기 단계에서는 원문만 나와요.">
            <Toggle label="학습 중 한국어 뜻 읽기" on={s.koVoice} onClick={() => s.setKoVoice(!s.koVoice)} />
          </Row>
          <Row label={`한국어 속도 ${s.koreanRate.toFixed(2)}×`} description="처음 배울 때는 0.80× 정도를 권해요.">
            <input type="range" {...VOICE_RATE_RANGE} value={s.koreanRate} aria-label="한국어 속도" aria-valuetext={`${s.koreanRate.toFixed(2)}배`}
              onChange={(event) => { stopSpeak(); s.setKoreanRate(event.currentTarget.valueAsNumber); }}
              className="h-6 w-36 max-w-full accent-brand" />
          </Row>
          <Row label="한국어 음성 선택" stack description={koreanVoices.length ? `기기 음성으로 재생할 때 적용돼요.${isIOS() ? ' iPhone은 웹에서 언어당 음성 1개만 제공돼요. 더 자연스러운 음성은 녹음 음성을 사용하세요.' : ''}` : '목록이 비어 있으면 기기의 음성 설정에서 한국어 음성을 추가해 주세요.'}>
            <select aria-label="한국어 음성 선택" value={s.koreanVoiceUri ?? ''}
              onChange={(event) => { stopSpeak(); s.setKoreanVoiceUri(event.target.value || null); }}
              className="w-full max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm sm:max-w-64">
              <option value="">자동</option>
              {savedKoMissing && <option value={s.koreanVoiceUri ?? ''}>선택한 음성(기기에서 감지 안 됨)</option>}
              {koreanVoices.map((voice) => <option key={voice.voiceURI} value={voice.voiceURI}>{voiceLabel(voice)}</option>)}
            </select>
          </Row>
          <Row label="음성 미리 듣기">
            <button type="button" className={pill} onClick={() => void previewKoreanVoice()}>
              <Icon name="speaker" size={16} /> 한국어 미리 듣기
            </button>
          </Row>
        </Card>
        <div className="mt-2"><VoiceSetupCard voices={koreanVoices} locale="ko-KR" languageLabel="한국어" externalUrl={externalUrl} onRefresh={refreshVoices} /></div>
      </section>

      <section>
        <SectionHeader title="앱 관리" subtitle="업데이트·백업·저장 공간을 한곳에서 관리해요." />
        <h3 className="mb-1 mt-4 text-sm font-semibold text-slate-700">앱 업데이트</h3>
        <Card className="p-4 space-y-3">
          <AppUpdate />
          <div className="border-t border-slate-200 pt-3 text-sm space-y-2">
            <p className="font-semibold">현재 사용 모드: {basic ? '기본 학습' : '전체 기능'}</p>
            <p>구형 Android·Chrome에서는 교재·듣기 위주의 기본 학습 모드로 실행해요. 전체 기능은 지원 중인 Android와 최신 Chrome에서 이용하세요. 기본 모드도 같은 최신 ChinSpeak2로 업데이트돼요.</p>
            <a className="inline-block rounded-full border border-brand px-3 py-2 font-semibold text-brand" href={`${import.meta.env.BASE_URL}browser.html#/`}>브라우저 호환 모드 열기</a>
            <a className="ml-2 inline-block rounded-full border border-brand px-3 py-2 font-semibold text-brand" href={openInChromeUrl(`${window.location.origin}${import.meta.env.BASE_URL}`)}>Chrome에서 열고 다시 설치</a>
            {window.location.pathname.endsWith('/browser.html') && <a className="ml-2 inline-block text-brand underline" href={`${import.meta.env.BASE_URL}#/`}>일반 주소로 열기</a>}
            <p className="text-xs text-slate-500">호환 화면을 Chrome에서 연 뒤 ⋮ → 홈 화면에 추가 → 바로가기 만들기로 추가하세요. 앱 설치 대신 Chrome으로 여는 바로가기를 사용해요. 같은 Chrome의 학습 기록과 저장 자료를 사용해요.</p>
          </div>
        </Card>
        <h3 className="mb-1 mt-4 text-sm font-semibold text-slate-700">학습 진행상황 백업</h3>
        <Card className="p-4 space-y-3">
          <p className="text-sm text-slate-500 leading-snug">
            이 앱은 서버가 없어 기록이 이 기기 안에만 저장됩니다. 기기를 바꾸거나 앱을 다시 설치하기 전에 백업해 두세요.
          </p>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onImport(e)} />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onExport} className="inline-flex items-center gap-1.5 rounded-full bg-brand text-white text-sm font-semibold px-3 py-2">
              <Icon name="download" size={14} /> 백업 파일 저장
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className={pill}>
              <Icon name="upload" size={14} /> 백업에서 복원
            </button>
          </div>
          {msg && <p className={`text-sm ${msg.error ? 'text-red-600' : 'text-green-700'}`}>{msg.text}</p>}
        </Card>
        <div className="mb-1 mt-4 flex items-center justify-between"><h3 className="text-sm font-semibold text-slate-700">저장 공간</h3><button type="button" onClick={refresh} className="inline-flex items-center gap-1 text-sm text-brand"><Icon name="refresh" size={14} /> 새로고침</button></div>
        <Card className="p-4 space-y-3">
          {storage?.supported ? (
            <>
              <p className="text-sm">
                사용 중: <b>{storage.usageMB} MB</b> / 할당: <b>{storage.quotaMB} MB</b>{' '}
                <span className="text-slate-500">({storage.percent}%)</span>
              </p>
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div className="h-full bg-brand" style={{ width: `${Math.min(100, storage.audioPercent)}%` }} />
                <div className="h-full bg-slate-400" style={{ width: `${Math.max(0, Math.min(100, storage.percent) - storage.audioPercent)}%` }} />
              </div>
              <ul className="space-y-1 text-sm text-slate-600">
                <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full bg-brand" /> 녹음 음원 <b className="ml-auto text-slate-900">{storage.audioMB} MB</b></li>
                <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full bg-slate-400" /> 앱·교재·기타 <b className="ml-auto text-slate-900">{Math.max(0, +(storage.usageMB - storage.audioMB).toFixed(2))} MB</b></li>
              </ul>
            </>
          ) : (
            <p className="text-sm text-slate-500">브라우저가 저장 공간 정보를 제공하지 않습니다.</p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" onClick={() => void onClearContent()} className={pill}>
              <Icon name="trash" size={14} /> 다운로드한 음원 비우기
            </button>
            <button type="button" onClick={() => void onClearAll()} className="inline-flex items-center gap-1.5 rounded-full border border-red-600 bg-red-50 text-red-700 text-sm font-semibold px-3 py-2">
              <Icon name="trash" size={14} /> 전체 초기화
            </button>
          </div>
        </Card>
      </section>

      <section>
        <SectionHeader title="정보" />
        <Card className="divide-y divide-slate-200">
          <Link to="/settings/about" className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="inline-flex items-center gap-2"><Icon name="info" size={16} className="text-brand" /> 앱 정보 · 라이선스</span>
            <Icon name="chevronRight" size={16} className="text-slate-400" />
          </Link>
          <Link to="/help" className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="inline-flex items-center gap-2"><Icon name="help" size={16} className="text-brand" /> 도움말</span>
            <Icon name="chevronRight" size={16} className="text-slate-400" />
          </Link>
        </Card>
      </section>

      {toast && (
        <div role="status" aria-live="polite" className="fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 pointer-events-none">
          <p className="max-w-sm rounded-full bg-brand text-white text-sm font-semibold px-4 py-2 shadow-lg text-center">{toast}</p>
        </div>
      )}
    </main>
  );
}
