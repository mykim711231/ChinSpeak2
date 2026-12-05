# ChinSpeak vs ChinSpeak2 적대적 분석

- 작성 기준: 2026-12-05
- 대상: `D:\_Git_PWA\ChinSpeak`(원본, JSON 콘텐츠) vs `D:\_Git_PWA\ChinSpeak2`(사본, SQLite 콘텐츠)
- 방법: 정적 코드 분석 + 빌드 산출물 실측 + 라이브 응답 헤더 확인
- 표기: **확인됨**(코드/실측 근거 있음), **미확인**(실기기·벤치 미측정), **틀림**(가정이 사실과 다름)

> 이 문서는 "동의"가 아니라 **반증 가능한 결함 목록**을 우선한다. 각 결함에는 실패 시나리오와 심각도를 붙였다.

---

## 0. 한눈 요약

**핵심 결론(확인됨):** 두 앱은 화면·음성 재생·오프라인 음원 다운로드 로직이 사실상 **동일**하다. 실제 차이는 "콘텐츠 적재 계층" 하나다. 그런데 ChinSpeak2의 SQLite 적재 구현에는 **오프라인 콜드스타트 회귀**, **중복 캐시/재다운로드**, **미사용 dead 파일** 결함이 있어, 현재 상태로는 **ChinSpeak보다 성능·용량·오프라인 신뢰성이 모두 불리**하다.

| 항목 | ChinSpeak (JSON) | ChinSpeak2 (SQLite) | 우열 |
|---|---|---|---|
| 콘텐츠 적재 | 런타임 `fetch` JSON, 권 단위 lazy | sql.js(WASM)로 `content.sqlite` **전체 로드** | ChinSpeak |
| 콜드스타트 비용 | meta 19KB + 필요한 권만 | wasm 688KB + DB 6.48MB + WASM 파싱 | ChinSpeak |
| 오프라인 콘텐츠 | meta는 precache, 나머지 SWR | **SW가 `content.sqlite`를 서빙하지 않음** → 오프라인 실패 | ChinSpeak |
| 배포 데이터 용량 | 6.50MB (15 JSON) | 8.07MB (5 파일, dead 1.24MB 포함) | ChinSpeak |
| JS 번들 | 242.0KB | 299.6KB (+57.6KB sql.js glue) | ChinSpeak |
| 음성 로직 | 기기 TTS/녹음 mp3 이원화 | **동일 코드** | 동일 |
| 음성 용량 | 13,588개 / 215.78MB | **동일** | 동일 |
| 업데이트 | 버전 변경 시 코어 재적재(SWR/precache) | 버전 변경 시 6.48MB 단일 파일 재적재 + 중복 저장 | ChinSpeak |
| 데이터 무결성 | 다수 JSON 부분 실패 가능 | 단일 파일 원자성 이론상 우수(단 구현 미완) | ChinSpeak2(잠재) |

---

## 1. 처리 방식·구조 비교

### 1.1 데이터 파이프라인

두 앱 모두 원본은 `Doc/Markdown/vol1..8/*.md` + `Doc/Dictionary/*`이다(사람/AI 검증용). 빌드 스크립트 `app/scripts/build-content.ts`가 Markdown을 JSON으로 변환한다.

- `build-content.ts:310-334` — vol별 `lessons-vol{n}.json` 생성
- `build-content.ts:335-352` — `Doc/Dictionary/dict-*.md` 병합 → `word-dict.json`
- `build-content.ts:385` — `word-dict.json`
- `build-content.ts:398` — `ai-glosses.json`
- `build-content.ts:401` — `lessons-meta.json`
- `build-content.ts:361,392` — 승인 예문/AI 뜻의 `app` 값이 **`ChinSpeak`** 인지 검사

> **확인됨/결함 S6:** ChinSpeak2도 이 검사에서 여전히 `app === 'ChinSpeak'`를 요구한다. ChinSpeak2의 정체성 검증이 원본 이름에 묶여 있다. 데이터 파일의 `app`를 `ChinSpeak2`로 바꾸면 빌드가 실패한다.

ChinSpeak2만 `app/scripts/build-sqlite.mjs`가 추가로 JSON을 SQLite로 적재한다.

- `build-sqlite.mjs:31-36` — 테이블 `words`, `lesson_meta`, `lessons`, `vocabulary_groups`, `ai_glosses`, `build_meta`
- `build-sqlite.mjs:58-65` — `build_meta`에 counts + `builtAt: new Date().toISOString()`
- `build-sqlite.mjs:68` — `content.sqlite` export
- `build-sqlite.mjs:71-73` — `sql-wasm.wasm` 복사
- `build-sqlite.mjs:75-79` — 중간 JSON 삭제(배포는 SQLite만)

빌드 명령 차이(`package.json`):

- ChinSpeak: `verify-dict --strict && build:content && tsc --noEmit && vite build`
- ChinSpeak2: `verify-dict --strict && build:content && build:sqlite && tsc --noEmit && vite build`

### 1.2 런타임 콘텐츠 적재

**ChinSpeak(JSON)** — `src/lib/contentLoader.ts:5-19`
- `fetch(`${B}data/lessons-meta.json`)`, `fetch(`${B}data/lessons-vol{n}.json`)`
- 권 단위 `volCache` lazy. 필요한 권만 받는다.
- 사전: `src/lib/dict.ts:12-15` `word-dict.json` 전체 fetch, `dict.ts:50-61` 선형 조회.

**ChinSpeak2(SQLite)** — `src/lib/sqlite.ts:7-16`
- `initSqlJs` → `fetch(`${B}data/content.sqlite`)` → `new SQL.Database(전체 바이트)`
- 즉 **DB 전체를 WASM 메모리에 적재**한다. 세션 동안 `dbP`로 캐시.
- `contentLoader.ts:7-20` — `SELECT json FROM lesson_meta`, `SELECT json FROM lessons WHERE vol=?`
- `dict.ts:50-79` — `SELECT ... FROM words WHERE term IN (...)`, `ai_glosses`
- **실패 시 `new SQL.Database()`(빈 DB) 반환**(`sqlite.ts:11,14`) → 오류를 표면화하지 않는다.

### 1.3 사전(word sheet)

| | ChinSpeak | ChinSpeak2 |
|---|---|---|
| 원본 | `word-dict.json` + `ai-glosses.json` | `content.sqlite`의 `words` + `ai_glosses` |
| 조회 | 메모리 객체 선형 탐색 | SQL `IN` 조회 |
| 공개 규칙 | 한글 뜻 없으면 숨김(`dict.ts:61`) | 동일(`dict.ts:79`) |

> **확인됨/결함 S3:** ChinSpeak2 배포물에는 `app/public/data/word-dict.sqlite`(1.24MB)가 추가로 존재하고 `dist/data/`에도 배포된다. 그런데 런타임 조회는 `content.sqlite`만 사용한다(`dict.ts`는 `getDb()`=`content.sqlite`). `word-dict.sqlite` 참조는 `AboutPage.tsx:23` **설명 문구 한 곳뿐**이다. dead asset + 문서 오표기.

### 1.4 음성 계층 (동일)

`src/lib/tts.ts` 두 앱 **완전 동일**(파일 해시 일치 확인).
- 1차: 사전 합성 mp3(manifest 조회) — `tts.ts:32-56`
- 2차: 기기 음성(Web Speech) 폴백 — `tts.ts:70-99`, `131-144`
- 대화 B 화자 음성 분리 — `tts.ts:151-176`
- 녹음 음원은 `new Audio(url)` 스트리밍 재생 — `tts.ts:101-128`

`offline.ts`도 캐시 이름 1줄만 다르다(ChinSpeak `chinspeak-tts-audio` vs ChinSpeak2 `chinspeak2-tts-audio`, `offline.ts:6`). `audioStore.ts`는 IndexedDB 이름만 다르다(`chinspeak2-audio`, `audioStore.ts:5`).

---

## 2. 성능 비교

### 2.1 번들·초기 비용 (실측, 확인됨)

| 지표 | ChinSpeak | ChinSpeak2 | 차이 |
|---|---|---|---|
| 메인 JS (`dist/assets/index-*.js`) | 242.0KB | 299.6KB | **+57.6KB** |
| `sql-wasm.wasm` | 없음 | 688KB | **+688KB** |
| 초기 콘텐츠 | `lessons-meta.json` 19KB (Workbox precache) | `content.sqlite` **6.48MB 전체** | 대폭 증가 |
| DB/WASM 컴파일 | 없음 | WASM init + 전체 파일 파싱 | 추가 |
| `dist` 전체 | 222.32MB | 225.08MB | +2.76MB |

**콜드스타트 경로(코드 근거, 확인됨):**
- ChinSpeak: index JS(242KB) + precache된 meta(19KB)로 첫 화면 가능. 교재 본문은 해당 권 진입 시 lazy.
- ChinSpeak2: `loadMeta()` 호출 → `getDb()` → **688KB wasm 다운로드/컴파일 + 6.48MB DB 다운로드 + 전체 파싱** 후에야 meta 반환(`contentLoader.ts:7-9`).
- 실제 ms 단위 TTI는 **미확인**(실기기 벤치 없음). 다만 저사양 모바일에서 wasm 컴파일+6.48MB 파싱은 체감 지연 요인으로 **추정**된다.

### 2.2 메모리

- ChinSpeak: meta + 사용한 권 JSON + `word-dict` 객체.
- ChinSpeak2: `content.sqlite` 전체(6.48MB)가 WASM 선형 메모리에 상주. 현재 규모에선 치명적이지 않으나, **콘텐츠가 커지면 메모리·파싱 비용이 선형 증가**(음성을 DB에 넣지 않은 결정은 옳음).
- iOS PWA 메모리 한도는 **미확인**(기기별 상이).

### 2.3 사전 조회

- SQL `IN` 조회는 이론상 인덱스로 유리하나, 실제로는 문장당 후보 단어 수십 개 수준이라 **체감 차이 미미(추정)**. 단 ChinSpeak2는 첫 조회 전 DB 전체 로드가 선행된다.

---

## 3. 용량 비교 (실측, 확인됨)

### 3.1 소스/배포

| 구성 | ChinSpeak | ChinSpeak2 |
|---|---|---|
| `public/data` | 15 파일 / 6.50MB (JSON) | 5 파일 / 8.07MB |
| └ 콘텐츠 | JSON 6.09MB + meta | `content.sqlite` 6.18MB |
| └ 사전 | `word-dict.json` 1.02MB 포함 | `word-dict.sqlite` **1.24MB(미사용)** |
| └ manifests | 0.70MB | 0.70MB |
| `public/tts` | 13,588 / 215.78MB | 동일 |
| `dist` | 222.32MB | 225.08MB |

> SQLite 자체도 JSON 합계보다 약간 크다(페이지/행 오버헤드). 여기에 dead 파일 1.24MB가 더해져 ChinSpeak2 데이터가 **1.57MB 더 크다**.

### 3.2 캐시 중복 (확인됨, 결함 S2)

ChinSpeak2는 `content.sqlite`를 **두 곳**에 저장한다.
1. 브라우저 HTTP 캐시 — `Cache-Control: max-age=600`(라이브 헤더 실측)
2. 커스텀 `CORE_CACHE`(`pwa.ts:6-8,96-125`)

그러나 SW는 `content.sqlite`를 **서빙하지 않는다**(아래 S1). 결과적으로 CORE 캐시 6.48MB는 **쓰기만 하고 읽지 않는 중복 저장**이며, 업데이트 시마다 재다운로드된다.

---

## 4. 목소리 종류별(기기 음성 / 녹음 음성) 성능 비교

설정값: `voiceMode: 'device' | 'recorded'`(기본 `device`), `autoDownload`, `wifiOnlyDownloads`, `koVoice`, `deviceAB`(`useSettingsStore.ts:24-46,83-86`).

| 항목 | 기기 음성(device) | 녹음 음성(recorded) |
|---|---|---|
| 음원 | OS/브라우저 `speechSynthesis` | 사전 합성 mp3 (msedge-tts) |
| 네트워크 | 없음(로컬 음성 시) | 최초 재생 시 스트리밍, 캐시 후 오프라인 |
| 음질 일관성 | 기기·OS마다 상이 | 전 기기 동일(사전 합성) |
| 화자 분리 | `deviceAB`로 A/B 다른 음성 | zh-b(Yunxi) 남성 음원 고정 |
| 다운로드 | 없음 | 전체 215.78MB 옵션(autoDownload) |
| 저장 위치 | – | IndexedDB(`audioStore`) |
| 지연 | 첫 utterance 초기화 지연 가능 | 첫 재생 시 fetch 지연, 캐시 후 즉시 |
| iOS 위험 | 음성팩 없으면 재생 불가/무음 | 대용량 IndexedDB 쿼터/축출 위험 |

핵심: **이 계층은 두 앱이 100% 동일**하다. SQLite 도입은 음성 성능에 아무 영향이 없다(음성을 DB에 넣지 않았으므로). 따라서 "SQLite라서 음성이 빠르다/느리다"는 주장은 **틀림**.

음성별 사전 합성 정보(`tts-texts.ts:12-21`, `build-tts.ts`):
- 중국어 A: `zh-CN-XiaoxiaoNeural`(여성)
- 중국어 B: `zh-CN-YunxiNeural`(남성, `B_VOICE`)
- 한국어: `ko-KR-SunHiNeural`
- 해시: `sha1(normalize).slice(0,12)` — 텍스트 정규화 규칙이 합성/재생 양쪽에서 일치해야 함(`tts-texts.ts:16-21` vs `tts.ts:7,10,47`).

---

## 5. 업데이트 비교

공통: `vite-plugin-pwa` `registerType: 'prompt'`, `skipWaiting: false`, `clientsClaim: true`, 자체 등록/적용(`pwa.ts`). 버전 = `__APP_VERSION__-__APP_BUILD__(GITHUB_SHA)`.

| | ChinSpeak | ChinSpeak2 |
|---|---|---|
| Workbox precache | JS/CSS/HTML/아이콘 + **`data/lessons-meta.json`** (`vite.config.ts:66`) | JS/CSS/HTML/아이콘만 (`vite.config.ts:66`) |
| 데이터 런타임 캐시 | `data/*.json` **StaleWhileRevalidate** (`vite.config.ts:71-79`) | `data/*.json`만 SWR, **`.sqlite` 라우트 없음** (`vite.config.ts:71-92`) |
| 커스텀 CORE | meta/word-dict/vol1..8/manifests (`pwa.ts:7-9`) | `content.sqlite`/wasm/manifests (`pwa.ts:7-8`) |
| 버전 변경 시 | CORE 재적재(단, SWR/precache가 실서빙) | `content.sqlite` 6.48MB 재적재 + 중복 저장 |

### 5.1 결함 S1 — 오프라인 콜드스타트 콘텐츠 로드 실패 (확인됨, 심각도 높음)

근거:
- `sqlite.ts:10-14`: `fetch(content.sqlite)`; 실패 시 **빈 DB** 반환.
- `vite.config.ts:66`: `globPatterns`에 `.sqlite` 없음.
- `vite.config.ts:71-92`: 런타임 라우트는 `\.json$`와 `\.mp3$`뿐.
- `dist/sw.js` precache 목록 실측: `content.sqlite` **없음**.
- `pwa.ts:96-125`: `content.sqlite`를 `CORE_CACHE`에 `put`하지만, 이 캐시를 **읽어서 응답하는 fetch 핸들러가 없음**.

실패 시나리오:
1. PWA 설치 후 1회 사용(HTTP 캐시 `max-age=600` 채움).
2. 10분 이상 경과 후 **오프라인**으로 앱 재실행.
3. `getDb()`의 `fetch` 실패 → `new SQL.Database()`(빈 DB).
4. `loadMeta()`가 `[]` 반환 → 교재 목록/학습 화면 빈 상태 또는 오류. **사용자에게 원인 미표시.**

대조: ChinSpeak은 `lessons-meta.json`이 precache되고 나머지 JSON은 SWR이라 오프라인에서 동작한다. 즉 **SQLite 전환이 오프라인 회귀를 도입했다.**

추가: 온라인이라도 10분 초과 콜드스타트마다 6.48MB 재다운로드 가능(HTTP 캐시 만료). CORE 캐시는 이를 막지 못한다.

---

## 6. 음성 다운로드 비교

두 앱 동일(`offline.ts` 해시상 캐시명 1줄 외 동일).
- 전체 목록: `offline.ts:43-55` — `zh`, `zh-b`, `ko` manifest의 파일명을 합집합 → `tts/*.mp3`
- 권별: `offline.ts:33-41` — `loadVol(vol)`로 텍스트 수집 후 URL 산출
- 다운로드: `offline.ts:90-150` — IndexedDB, 4 worker, 20초 타임아웃, 2회 재시도, `QuotaExceededError` 시 중단
- 자동 다운로드 트리거: `pwa.ts:35-40` — `voiceMode==='recorded' && autoDownload && !(wifiOnly && cellular)`
- 저장: `audioStore.ts:43-79` — IndexedDB `files` 스토어, 블롭

SQLite 차이는 단 하나: `volUrls`가 `loadVol`(SQL)를 호출한다는 것뿐(`offline.ts:1,34`). 결과 동작 동일. 다만 S1 때문에 **오프라인 상태에서 `loadVol`이 빈 DB를 읽으면 권별 다운로드 목록이 비어** 다운로드 재개가 실패할 수 있다.

용량: 전체 음성 13,588개 / 215.78MB. iOS IndexedDB 쿼터·축출 위험은 두 앱 공통이며 **미확인**(실기기 검증 필요).

---

## 7. 신규 구축 시 처리 절차

대상: ChinSpeak2 같은 "콘텐츠 SQLite + 정적 음성" 앱을 새로 만드는 절차.

### 7.1 사전 준비
1. Node 20+, npm, (음성 생성 시) 네트워크.
2. 콘텐츠 원본 배치:
   - `Doc/Markdown/vol1..8/*.md`
   - `Doc/Dictionary/dict-*.md`
   - `Doc/Dictionary/approved-examples.json` (`app` 필드 확인)
   - `Doc/Dictionary/ai-glosses.json`
3. 템플릿 복사(예: ChinSpeak2) — `node_modules`, `dist`, `.git` 제외.

### 7.2 앱 정체성/저장소 키 변경
- `package.json` name/version
- `vite.config.ts`: `base`, manifest `id/name/scope/start_url`
- `index.html`: 아이콘 경로/title/스플래시
- 저장 키 접두어: `src/lib/storage.ts`, `useSettingsStore.ts`, `useProgressStore.ts`, `useReviewStore.ts`, `useHighlightStore.ts`, `useFlashcardStore.ts`, `audioStore.ts`, `offline.ts`, `pwa.ts`, `Footer/TopBar/About/Help/Settings`
- **중요:** 같은 오리진에서 두 앱을 함께 운영하면 SW scope·캐시·IndexedDB 키를 반드시 분리(현재 `chinspeak2-*` 방식).

### 7.3 콘텐츠 생성
```
npm run build:content
```
→ `public/data/lessons-vol1..8.json`, `lessons-meta.json`, `vocabulary-groups.json`, `word-dict.json`, `ai-glosses.json`

### 7.4 음성 생성(정적 mp3)
```
# 중국어 A
npm run build:tts -- --vol 1    # 볼륨별 반복(1..8)
# 한국어
npm run build:tts -- --vol 1 --lang ko
# 대화 B 화자
npm run build:tts -- --vol 1 --b
```
→ `public/tts/<sha1-12>.mp3` + `public/data/{zh,zh-b,ko}-tts-manifest.json`
- 이미 있는 파일은 건너뜀(`build-tts.ts`).
- 네트워크 실패 시 3회 재시도, 최종 실패는 exit 1.

### 7.5 검증
```
npm run verify:dict     # (build 시 --strict 자동)
npm run test:grammar
npm run verify:tts
```
- `verify:tts`는 vol별 커버리지(누락 0)와 manifest 유효성을 검사. 누락이면 exit 1.
- **순서 주의:** `build:sqlite`가 중간 JSON을 삭제하므로, JSON 의존 검증(`test:grammar`, `verify:tts`)은 **`build:content` 직후, `build:sqlite` 이전**에 실행해야 한다. (ChinSpeak2 CI에서 이 순서 버그를 수정함)

### 7.6 빌드/배포
```
npm run build   # verify-dict --strict → build:content → build:sqlite → tsc → vite build
```
- `build:sqlite`가 `public/data/content.sqlite` 생성 + `sql-wasm.wasm` 복사 + 중간 JSON 삭제.
- 커밋 대상: `public/tts/*`, `public/data/*-tts-manifest.json`, `public/data/content.sqlite`.
- GitHub Pages(Actions): `build:content` → `test:grammar` → `verify:tts` → `build` → `404.html` → 업로드 → 배포.

### 7.7 SQLite 앱인 경우 필수 후처리
S1/S2/S3 수정 없이 배포하면 **오프라인·용량 결함이 그대로 재현**된다. 8장 권고를 먼저 적용할 것.

---

## 8. 적대적 결함 목록

| ID | 결함 | 심각도 | 상태 | 근거 |
|---|---|---|---|---|
| S1 | 오프라인 콜드스타트 시 `content.sqlite` 미서빙 → 빈 DB로 콘텐츠 소실 | **높음** | 확인됨 | `sqlite.ts:10-14`, `vite.config.ts:66-92`, `dist/sw.js` |
| S2 | `content.sqlite` 이중 저장(HTTP 캐시 + 미사용 CORE 캐시), 업데이트마다 6.48MB 재적재 | 중간 | 확인됨 | `pwa.ts:6-8,96-125` |
| S3 | 미사용 `word-dict.sqlite` 1.24MB 배포 + AboutPage 문서 오표기 | 중간 | 확인됨 | `public/data`, `AboutPage.tsx:23`, `dict.ts` |
| S4 | `build_meta.builtAt` 타임스탬프로 `content.sqlite`가 빌드마다 바이너리 변경 → git diff/재다운로드 churn | 낮음 | 확인됨 | `build-sqlite.mjs:64` |
| S5 | 메인 JS +57.6KB, wasm +688KB, DB 전체 로드로 콜드스타트 비용 증가 | 중간 | 확인됨(수치), TTI 미확인 | 실측 |
| S6 | 데이터 `app` 검증이 여전히 `'ChinSpeak'` 하드코딩 | 낮음 | 확인됨 | `build-content.ts:361,392` |
| S7 | DB fetch 실패를 조용히 빈 DB로 처리 → 원인 미표면화 | 중간 | 확인됨 | `sqlite.ts:11,14` |
| S8 | 두 앱 동시 오리진 운영 시 저장소 분리는 되어 있으나, 음성 215MB 중복 배포 | 낮음 | 확인됨 | 실측 |

### 결함별 실패 시나리오 요약 (심각도순)

1. **S1(높음):** 오프라인 재실행 → 교재/학습 화면 빈 상태. 오프라인 학습이 핵심 가치인데 회귀.
2. **S7(중간):** 네트워크 일시 오류/부분 응답 → 조용히 빈 DB → "콘텐츠가 사라진" 것처럼 보임. 복구 안내 없음.
3. **S2(중간):** 모바일 데이터·배터리 소모, 저장 공간 6.48MB 중복, 업데이트마다 재다운로드.
4. **S3(중간):** 배포 1.24MB 낭비 + 사용자 문서가 실제 소스와 불일치(신뢰도 훼손).
5. **S5(중간):** 저사양 기기 첫 진입 지연.
6. **S4(낮음):** 빌드마다 DB 해시 변경 → 캐시 무효화·불필요한 6.48MB diff.
7. **S6(낮음):** 앱 이름 변경 시 빌드 실패(운영 실수 유발).

---

## 9. 권고 (우선순위)

1. **(S1) `content.sqlite`를 SW가 서빙하도록 수정.**
   - `vite.config.ts` runtimeCaching에 `urlPattern: /\/data\/content\.sqlite$/`, `CacheFirst`, `cacheName: 'chinspeak2-core'` 추가. 또는 `sqlite.ts`에서 `caches.match(content.sqlite)` 후 없으면 fetch.
   - 동시에 `pwa.ts` CORE의 `content.sqlite` 항목을 제거해 이중 저장(S2) 해소.
2. **(S7) 빈 DB 폴백 제거.** fetch/파싱 실패 시 명시적 오류 상태로 승격하고 재시도 UI 제공. `new SQL.Database()`로 조용히 넘어가지 말 것.
3. **(S3) `word-dict.sqlite` 삭제 + AboutPage 문구를 `content.sqlite`로 정정.**
4. **(S5) wasm/DB 초기 로드 지연 완화:** meta만 별도 경량 JSON으로 남기거나, DB를 첫 사용자 상호작용 후 로드. (단 S1 수정이 선행)
5. **(S4) `build_meta`에서 `builtAt` 제거 또는 별도 비바이너리 파일로 분리**해 DB 결정성 확보.
6. **(S6) `app` 검증을 앱별 상수(예: `ChinSpeak2`)로 파라미터화.**
7. **공통:** iOS 실기기에서 오프라인 콜드스타트, IndexedDB 215MB 저장/축출, TTI를 **실측**(현재 미확인).

---

## 10. 검증 한계 (미확인)

- 실제 기기에서의 콜드스타트 TTI(ms), 메모리 사용량, 발열/배터리.
- iOS Safari/PWA의 IndexedDB 215MB 저장 성공률과 축출 정책.
- Android Chrome의 wasm 컴파일 시간.
- GitHub Pages 장기 HTTP 캐시 동작(현재 `max-age=600` 실측만 확인).
- 위 항목은 실기기 벤치 없이는 단정하지 않는다.
