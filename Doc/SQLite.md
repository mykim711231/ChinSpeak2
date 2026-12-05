# SQLite 배포 방식 (ChinSpeak2)

## 결정

- **원본은 Markdown 유지**: `Doc/Markdown`, `Doc/Dictionary/*.md`는 사람·AI 검증용 원본이다.
- **배포는 SQLite 전면화**: 빌드 시 `app/public/data/content.sqlite`를 생성하고, 앱은 브라우저 WASM(`sql.js`)으로 이 DB에서 **단어와 교재 대화를 모두 조회**한다. 배포본에서 단어·교재 JSON을 콘텐츠 소스로 쓰지 않는다.

## 파이프라인

1. `npm run build:content` — md → 중간 JSON(`word-dict.json`, `lessons-meta.json`, `lessons-vol1..8.json`, `vocabulary-groups.json`, `ai-glosses.json`). md 검증 규칙 유지.
2. `npm run build:sqlite` — 위 JSON → `content.sqlite` + `public/sql-wasm.wasm` 복사 후 **중간 JSON 삭제**(SQLite만 배포).
3. `tsc --noEmit && vite build` — 앱 번들. `dist/data/content.sqlite`, `dist/sql-wasm.wasm` 포함.

`build`와 `predev`가 위 순서를 실행한다.

## 스키마

```sql
CREATE TABLE words             (term TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE lesson_meta        (seq INTEGER PRIMARY KEY, id TEXT, json TEXT NOT NULL);
CREATE TABLE lessons           (id TEXT PRIMARY KEY, vol INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE vocabulary_groups  (lesson_id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE ai_glosses         (term TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE build_meta         (key TEXT PRIMARY KEY, value TEXT NOT NULL);
```

- `words`: 표제어별 단어장 엔트리(`DictEntry` JSON).
- `lessons`: 과별 교재 전체(상황·기본/응용 대화·단어·묶음·퀴즈 등 포함). `vol`로 권별 조회.
- `lesson_meta`: 과 목록(순서 유지).
- `vocabulary_groups`: 과별 묶음/관련 어휘.
- `ai_glosses`: AI 문맥 뜻(AI 대체용).
- `build_meta`: 행 수·생성 시각.

현재는 엔트리 JSON을 컬럼에 직렬화해 앱 API를 그대로 유지한다. 교재 대화를 행 단위로 정규화(`dialogue_turns`)하는 확장은 별도 단계로 둔다.

## 브라우저 로딩

- `src/lib/sqlite.ts`가 `sql-wasm.wasm` 로드 후 `data/content.sqlite`를 1회 받아 메모리 DB를 연다.
- `src/lib/contentLoader.ts`: `lesson_meta`/`lessons`/`vocabulary_groups`를 SQL로 조회(`loadMeta`, `loadVol`, `loadLesson`, `loadVocabularyGroups`).
- `src/lib/dict.ts`: `words`/`ai_glosses`를 조회(`lookup`), 한국어 뜻 없는 항목은 비공개.
- PWA 코어 캐시에 `data/content.sqlite`와 `sql-wasm.wasm` 포함(Workbox precache에는 크기 때문에 넣지 않고 앱 코어 캐시로 처리).

## 검증

- `verify-dict.mjs --strict`: md 원본 기준(기존).
- `build-sqlite.mjs`: DB 행 수 기록(`build_meta`).
- 확인 예: words 4,999 · lesson_meta 160 · lessons 160 · vocabulary_groups 160 · ai_glosses 480.

## 배포 검토(장단점)

- 장점: 배포 콘텐츠가 단일 SQLite 파일, JSON 파싱·다수 fetch 감소, md는 검증 원본으로 분리.
- 비용: `sql.js` WASM 로드(약 0.7MB)와 `content.sqlite`(약 6.5MB) 1회 다운로드, 초기 조회 지연.
- 정적 호스팅(GitHub Pages)에서 서버 없이 동작하려면 WASM 방식이 필요하며, 서버 API 이전 시 동일 스키마 재사용 가능.
- **음성(TTS)은 범위 밖**: `public/tts`(약 215MB)와 `*-tts-manifest.json`는 SQLite에 넣지 않는다. 배포 시 호스팅 방식(리포 포함/LFS/외부) 결정이 필요하다.

## 롤백

- `contentLoader.ts`/`dict.ts`를 JSON fetch 구현으로 되돌리고 `build:sqlite` 단계를 제거하면 기존 방식으로 복귀한다. md 원본은 그대로라 데이터 손실이 없다.
