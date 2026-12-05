import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import BottomNav from './components/BottomNav';
import HomePage from './pages/HomePage';
import TopBar from './components/TopBar';
import Footer from './components/Footer';
import WordSheet from './components/WordSheet';
import { useSettingsStore } from './stores/useSettingsStore';
import InstallModal from './components/InstallModal';
import OfflineStatus from './components/OfflineStatus';
import { isBasicMode } from './lib/compatibility';
import { BasicModeNotice, BasicModeUnavailable } from './components/BasicMode';

const StudyPage = lazy(() => import('./pages/StudyPage'));
const FlashcardsPage = lazy(() => import('./pages/FlashcardsPage'));
const PathPage = lazy(() => import('./pages/PathPage'));
const LessonPage = lazy(() => import('./pages/LessonPage'));
const MasteryPage = lazy(() => import('./pages/MasteryPage'));
const ReviewPage = lazy(() => import('./pages/ReviewPage'));
const DailyPage = lazy(() => import('./pages/DailyPage'));
const PassivePage = lazy(() => import('./pages/PassivePage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const HelpPage = lazy(() => import('./pages/HelpPage'));

const routeFallback = <div className="p-6 text-sm text-slate-500">불러오는 중…</div>;

function PracticeRedirect() {
  const { id } = useParams();
  return <Navigate to={id ? '/study?id=' + encodeURIComponent(id) : '/study'} replace />;
}

export default function App() {
  const fontSize = useSettingsStore((s) => s.fontSize);
  const blueLight = useSettingsStore((s) => s.blueLight);
  const theme = useSettingsStore((s) => s.theme);

  const { pathname } = useLocation();
  const basic = isBasicMode();
  useEffect(() => {
    const el = document.documentElement;
    el.style.setProperty('--fs', fontSize === 'xl' ? '1.4' : fontSize === 'lg' ? '1.2' : '1');
    if (blueLight) el.setAttribute('data-bluelight', String(blueLight));
    else el.removeAttribute('data-bluelight');
  }, [fontSize, blueLight]);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { document.documentElement.dataset.theme = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme; };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return (
    <div className="mx-auto max-w-xl min-h-screen min-h-[100dvh]">
      <TopBar />
      <OfflineStatus compact />
      {basic && <BasicModeNotice />}
      <Suspense fallback={routeFallback}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/onboarding" element={<Navigate to="/" replace />} />
          <Route path="/path" element={<PathPage />} />
          <Route path="/lesson/:id" element={<LessonPage />} />
          <Route path="/lesson/:id/practice" element={<PracticeRedirect />} />
          <Route path="/lesson/:id/mastery" element={basic ? <BasicModeUnavailable feature="심화 학습" /> : <MasteryPage />} />
          <Route path="/review" element={basic ? <BasicModeUnavailable feature="심화 학습 복습" /> : <ReviewPage />} />
          <Route path="/study" element={<StudyPage />} />
          <Route path="/flashcards" element={<FlashcardsPage />} />
          <Route path="/daily" element={basic ? <BasicModeUnavailable feature="10분 데일리" /> : <DailyPage />} />
          <Route path="/passive" element={<PassivePage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/help" element={<HelpPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/settings/about" element={<AboutPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <Footer />
      <BottomNav />
      <WordSheet />
      <InstallModal />
    </div>
  );
}
