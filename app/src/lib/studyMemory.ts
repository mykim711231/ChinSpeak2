import { loadVocabularyGroups } from './contentLoader';
import { vocabularyVerse } from './studyContent';

export async function loadStudyMemory(id: string) {
  const groups = await loadVocabularyGroups(id).catch(() => []);
  return groups.flatMap((group) => group.words.map(vocabularyVerse));
}
