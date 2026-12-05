import { Link } from 'react-router-dom';

export default function AboutPage() {
  return (
    <main className="p-4 text-sm leading-relaxed">
      <div role="status" className="mb-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        <b>AI 초안 · 원어민 미검증</b>
        <span className="mt-0.5 block text-xs">원어민 검수 전 초안입니다.</span>
      </div>
      <Link to="/settings" className="text-slate-500">
        ← 설정
      </Link>
      <h1 className="text-xl font-bold my-2">콘텐츠 출처 및 이용 안내</h1>
      <p>
        본 앱의 중국어 회화·어휘·병음 설명은 학습용으로 제공됩니다.
        학습 목적의 무료 앱입니다. 앱 코드는 MIT 라이선스입니다.
      </p>
      <p className="mt-2">
        음성은 현재 기기 TTS를 사용하며, 추후 Microsoft Edge 읽어주기 음성(비공식 경로)으로 사전 합성한 mp3로 교체할
        예정입니다.
      </p>
      <p className="mt-2">
        <b>단어장 사전(word-dict.sqlite)</b>: 추가 시 CC-CEDICT(CC BY-SA 4.0)를 바탕으로 한국어 뜻풀이를 재작성하며, 해당
        파일만 CC BY-SA 4.0으로 공개합니다(수정됨).
      </p>
      <h2 className="font-semibold mt-4">개인정보</h2>
      <p>본 앱은 어떠한 사용자 정보도 외부로 전송하지 않습니다. 모든 학습 기록은 이 기기에만 저장됩니다.</p>
    </main>
  );
}
