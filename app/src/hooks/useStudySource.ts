import { useSearchParams } from 'react-router-dom';
import { parseStudySource } from '../lib/studyContent';
import type { StudySource } from '../types/lesson';

/** 링크에 대상이 없으면 두 대화를 선택한다. */
export function useStudySource() {
  const [params, setParams] = useSearchParams();
  const source = parseStudySource(params.get('source'));
  const setSource = (next: StudySource) => {
    const query = new URLSearchParams(params);
    query.set('source', next);
    setParams(query, { replace: true });
  };
  return { source, setSource };
}
