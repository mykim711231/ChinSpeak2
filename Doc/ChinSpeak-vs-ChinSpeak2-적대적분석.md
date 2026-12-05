# ChinSpeak vs ChinSpeak2 적대적 분석

- 최초 작성: 2026-12-05 / **재검토·개정: 2026-12-06** (ChinSpeak2 HEAD `9953de9` 기준)
- 대상: `D:\_Git_PWA\ChinSpeak`(원본, JSON 콘텐츠) vs `D:\_Git_PWA\ChinSpeak2`(사본, SQLite 콘텐츠)
- 방법: 정적 코드 분석 + 빌드 산출물(`dist/sw.js`, 파일 크기) 실측 + 라이브 응답 헤더 확인
- 표기: **확인됨**(코드/실측 근거 있음), **미확인**(실기기·벤치 미측정), **틀림**(가정이 사실과 다름)
- 용량 단위: 파일 크기는 바이트 또는 MiB(1MiB=1,048,576B). 이전판의 KB/MB 혼용은 바로잡았다.

> 이 문서는 "동의"가 아니라 **반증 가능한 결함 목록**을 우선한다. 각 결함에는 실패 시나리오와 심각도를 붙였다.

## 개정 요약 (이전판 대비)

| 구분 | 내용 | 상태 |
|---|---|---|
| 틀림 → 정정 | S1을 "빈 DB로 소실"로 기술했으나, 오프라인에서는 그 앞 단계인 **`sql-wasm.wasm` 로드가 먼저 실패**한다. SW precache(`dist/sw.js`)에 wasm·sqlite 모두 없고, `caches.match`로 CORE 캐시를 읽는 코드가 앱 전체에 없다. 빈 DB 경로는 wasm만 HTTP 캐시에 남은 부분 상황에서만 발생 | 확인됨 |
| 누락 → 추가 | **S9** CORE 캐시 기준 `core: 'ready'` 표시가 실제 오프라인 가능 여부와 무관(거짓 양성) | 확인됨 |
| 누락 → 추가 | `loadMeta()` 호출부(Home/Lesson/Daily/Mastery/Path)에 `.catch` 없음 → 거부 시 로딩 정지·미처리 거부 | 확인됨 |
| 낡음 → 갱신 | 번들·dist 수치가 현재 빌드와 달랐음(아래 2·3장 재측정) | 확인됨 |
| 낡음 → 갱신 | 기기 음성이 없으면 녹음 음성으로 자동 대체 재생(`tts.ts:63`, 커밋 `7f5ef64`). 이전판 "iOS 무음" 서술은 현재 코드와 다름 | 확인됨 |
| 유지 | S2, S3, S4, S6, S8, `tts.ts` 동일, `offline.ts` 캐시명 1줄 차이, 음성 13,588개 | 재확인 |

---

## 0. 한눈 요약

**핵심 결론(확인됨):** 두 앱은 화면·음성 재생·음원 다운로드 로직이 사실상 **동일**하다. 실제 차이는 "콘텐츠 적재 계층" 하나다. ChinSpeak2의 SQLite 계층에는 **오프라인 콜드스타트 회귀(wasm+DB 미서빙)**, **중복 캐시와 거짓 "오프라인 준비됨" 표시**, **미사용 dead 파일**이 있어 현재 상태로는 **ChinSpeak보다 성능·용량·오프라인 신뢰성이 모두 불리**하다.

| 항목 | ChinSpeak (JSON) | ChinSpeak2 (SQLite) | 우열 |
|---|---|---|---|
| 콘텐츠 적재 | 런타임 `fetch` JSON, 권 단위 lazy | sql.js(WASM) + `content.sqlite` **전체 로드** | ChinSpeak |
| 콜드스타트 비용 | meta 19,165B + 필요한 권(≈0.5MB) | wasm 688,280B + DB 6,479,872B + WASM 컴파일/파싱 | ChinSpeak |
| 오프라인 콘텐츠 | meta precache + 나머지 JSON SWR | **wasm·DB 모두 SW 미서빙** → 앱 재실행 시 콘텐츠 실패 | ChinSpeak |
| 배포 데이터 | 6.50MiB (15 JSON) | 8.07MiB (5 파일, dead 1.19MiB 포함) | ChinSpeak |
| 메인 JS | 249,665B | 306,934B (+57,269B) | ChinSpeak |
| 음성 로직 | 기기/녹음 이원화 | **동일 코드** | 동일 |
| 음성 용량 | 13,588개 / 215.78MiB | **동일** | 동일 |
| 업데이트 | precache+SWR 자동 갱신 | 6.48MB 단일 파일, 중복 저장, 서빙 안 됨 | ChinSpeak |
| 데이터 일관성 | 다수 JSON 개별 갱신(파일 간 버전 불일치 가능성, **추정·실사례 미확인**) | 단일 파일이라 구조상 일관(**추정**). 단 S1·S7(오프라인 미서빙, 조용한 빈 DB)·S4(빌드마다 전체 변경)로 이점이 실현되지 않음 | 판정 보류(미검증) |

### 0.1 우열 판정 근거 (항목별)

판정 기준: ① 코드·산출물로 확인된 사실만 근거로 쓴다. ② 실기기 측정이 필요한 부분은 "추정"으로 표시하고 판정에 가중하지 않는다. ③ 같은 코드면 "동일"로 둔다.

**1) 콘텐츠 적재 — ChinSpeak 우세 (확인됨)**
- ChinSpeak은 `lessons-meta.json`(19,165B)과 지금 여는 권 JSON(≈0.5MB)만 받는다(`contentLoader.ts`).
- ChinSpeak2는 어떤 화면이든 먼저 `getDb()`가 끝나야 한다. wasm 688,280B + DB 6,479,872B를 모두 받고 DB 전체를 메모리에 올린다(`sqlite.ts:7-16`). 필요한 것은 meta 하나여도 6.48MB를 받는다.
- SQLite의 장점인 "필요한 행만 질의"는 이 구조에서는 쓰이지 않는다. DB 파일을 통째로 읽기 때문이다. 질의가 빠른 이득보다 전체 적재 비용이 크다.

**2) 콜드스타트 비용 — ChinSpeak 우세 (바이트 수치 확인됨, 시간은 미확인)**
- 첫 화면에 필요한 데이터: ChinSpeak 약 19KB vs ChinSpeak2 약 7.17MB(wasm+DB). 약 370배 차이다.
- ChinSpeak2에는 wasm 컴파일과 DB 파싱 단계가 추가된다.
- 실제 ms 차이와 저사양 기기 체감은 측정하지 않았다(**미확인**). 그래서 "바이트 기준 우세"만 확정한다.

**3) 오프라인 콘텐츠 — ChinSpeak 우세 (확인됨, 실기기 재현은 미확인)**
- ChinSpeak: `lessons-meta.json`이 Workbox precache에 들어 있고 `data/*.json`은 SWR 런타임 캐시로 서빙된다. 오프라인에서 meta가 뜨고, 이미 열어 본 권도 열린다.
- ChinSpeak2: `dist/sw.js` precache에 wasm·sqlite가 없고(grep 0건), 런타임 라우트도 json·mp3뿐이다. CORE 캐시에 저장은 하지만 읽는 코드가 없다(`caches.match` 없음). 그래서 SW가 이 두 파일을 서빙하지 않는다.
- 결과: ChinSpeak2는 HTTP 캐시(`max-age=600`)가 살아 있는 동안만 오프라인이 되고, 이후 재실행은 실패 가능성이 높다. 같은 오프라인 조건에서 ChinSpeak은 동작하고 ChinSpeak2는 실패한다. 이 차이가 가장 큰 판정 근거다.

**4) 배포 데이터 — ChinSpeak 우세 (확인됨, 차이는 작음)**
- `public/data`: ChinSpeak 6.50MiB vs ChinSpeak2 8.07MiB, 1.57MiB 차이.
- 원인: 미사용 `word-dict.sqlite` 1.19MiB(dead) + SQLite 페이지/행 오버헤드.
- 다만 음성이 전체의 약 96%(215.78MiB)라 총 배포 용량 차이는 1% 수준이다. 우열은 있으나 실질 영향은 작다.

**5) 메인 JS — ChinSpeak 우세 (확인됨, 차이는 작음)**
- 249,665B vs 306,934B, +57,269B. sql.js glue 코드 때문이다.
- 첫 방문 다운로드와 파싱 비용이 늘지만, 재방문은 precache로 흡수된다.

**6) 음성 로직·음성 용량 — 동일 (확인됨)**
- `tts.ts`는 파일 해시가 일치한다. `offline.ts`는 캐시 이름 1줄만 다르다. `public/tts`는 둘 다 13,588개 / 215.78MiB다.
- 음성은 DB에 들어 있지 않으므로 SQLite 도입이 기기/녹음 음성 성능에 직접 영향을 주지 않는다.
- 예외 1건: 권별 음성 다운로드 목록 산출은 `loadVol`로 DB를 읽는다. 오프라인 콘텐츠 실패(S1)가 이 경로에 간접 영향을 준다. 이것은 음성 계층 차이가 아니라 콘텐츠 계층 결함의 파급이다.

**7) 업데이트 — ChinSpeak 우세 (확인됨)**
- ChinSpeak: precache된 meta와 SWR JSON이 새 버전을 받아 자동 갱신한다. SW가 실제로 서빙하는 경로와 갱신 경로가 일치한다.
- ChinSpeak2: 갱신 대상인 CORE 캐시 6.48MB는 서빙되지 않는다(S2). 실제 서빙은 HTTP 캐시 `max-age=600`에 의존하므로 갱신 시점이 SW 버전과 연동되지 않는다.
- `builtAt`(S4) 때문에 코드 변경이 없어도 빌드마다 6.48MB 파일이 바뀐다. 파일 하나라 일부만 갱신하는 이점도 없다.
- 단 "갱신 실패 시 사용자가 보는 증상"은 실기기 검증 전이다(**미확인**).

**8) 데이터 일관성 — 판정 보류 (추정)**
- ChinSpeak2의 단일 파일 구조는 파일 간 버전 불일치가 생기지 않는다는 점에서 구조상 유리하다고 **추정**한다.
- 반대로 ChinSpeak의 JSON 15개가 실제로 불일치한 사례는 확인하지 못했고, SWR이 옛 파일을 유지하는 정도를 측정하지 않았다(**미확인**).
- ChinSpeak2는 S1·S7·S4 때문에 구조상 이점이 실현되지 않는다. 그래서 어느 한쪽 우세로 단정하지 않는다.

**종합:** 표 9행 중 6행은 ChinSpeak 우세(적재·콜드스타트·오프라인·배포 데이터·메인 JS·업데이트, 모두 확인됨이며 그중 배포 데이터·메인 JS는 차이가 작음), 2행은 동일(음성 로직·음성 용량), 1행은 보류(데이터 일관성)다. 우열을 가르는 실질 요인은 오프라인 서빙(3·7)이고, 용량·번들(4·5)은 영향이 작다. 이 판정은 "현재 구현" 기준이다. 9장 권고(S1·S9·S2·S7 수정)를 적용하면 3·7 항목은 동률 이상이 될 수 있다. 이것은 가능성이며 수정 후 재검증이 필요하다.

---

## 1. 처리 방식·구조 비교

### 1.1 데이터 파이프라인

두 앱 모두 원본은 `Doc/Markdown/vol1..8/*.md` + `Doc/Dictionary/*`(사람/AI 검증용)이고, `app/scripts/build-content.ts`가 Markdown을 JSON으로 변환한다.

- `build-content.ts:310-334` vol별 `lessons-vol{n}.json`, `:335-352` `dict-*.md` 병합, `:385` `word-dict.json`, `:398` `ai-glosses.json`, `:401` `lessons-meta.json`
- `build-content.ts:361,392` 승인 예문/AI 뜻의 `app` 값이 **`ChinSpeak`** 인지 검사

> **확인됨/S6:** ChinSpeak2도 `app === 'ChinSpeak'`를 요구한다. 데이터의 `app`를 `ChinSpeak2`로 바꾸면 빌드가 실패한다.

ChinSpeak2만 `build-sqlite.mjs`가 JSON을 SQLite로 적재한다.

- 테이블 `words`, `lesson_meta`, `lessons`, `vocabulary_groups`, `ai_glosses`, `build_meta` (`:31-36`)
- `build_meta`에 counts + `builtAt: new Date().toISOString()` (`:58-65`)
- `content.sqlite` export(`:68`), `sql-wasm.wasm` 복사(`:71-73`), 중간 JSON 삭제(`:75-79`)

빌드 명령(`package.json`): ChinSpeak `verify-dict --strict && build:content && tsc --noEmit && vite build` / ChinSpeak2 `verify-dict --strict && build:content && build:sqlite && tsc --noEmit && vite build`.

### 1.2 런타임 콘텐츠 적재

| | ChinSpeak | ChinSpeak2 |
|---|---|---|
| 방식 | `fetch(data/lessons-meta.json)`, `fetch(data/lessons-vol{n}.json)` (`contentLoader.ts`) | `getDb()` → `initSqlJs`(wasm fetch) → `fetch(content.sqlite)` → `new SQL.Database(전체 바이트)` (`sqlite.ts:7-16`) |
| 단위 | 권 단위 lazy(`volCache`) | **DB 전체**를 WASM 메모리에 상주 |
| 사전 | `word-dict.json` 전체 fetch 후 선형 조회(`dict.ts`) | `SELECT … FROM words WHERE term IN (…)`, `ai_glosses` |
| 실패 처리 | fetch 거부 → 호출부로 전파 | wasm 실패 → **거부 전파**, sqlite 실패/비정상 응답 → **빈 DB 반환**(`sqlite.ts:11,14`) |

### 1.3 사전

> **확인됨/S3:** `public/data/word-dict.sqlite`(1,245,184B)가 `dist/data/`에도 배포되지만 런타임은 `content.sqlite`만 쓴다. 참조는 `AboutPage.tsx:23` 설명 문구 1곳뿐이다. dead asset + 문서 오표기.

### 1.4 음성 계층 (동일)

`src/lib/tts.ts`는 두 앱 **해시 일치**. 1차 사전 합성 mp3(manifest 조회), 2차 기기 음성 폴백, 대화 B 화자 분리, 녹음 음원은 `new Audio(url)` 재생. `offline.ts`는 캐시 이름 1줄(`TTS_CACHE`, 6행)만 다르고, `audioStore.ts`는 IndexedDB 이름만 다르다.

---

## 2. 성능 비교

### 2.1 번들·초기 비용 (2026-12-06 재측정, 확인됨)

| 지표 | ChinSpeak | ChinSpeak2 | 차이 |
|---|---|---|---|
| 메인 JS(`index-*.js`) | 249,665B | 306,934B | **+57,269B** |
| `sql-wasm.wasm` | 없음 | 688,280B | +688,280B |
| 초기 필수 콘텐츠 | `lessons-meta.json` 19,165B (precache) | `content.sqlite` **6,479,872B 전체** | 약 340배 |
| DB/WASM 컴파일 | 없음 | WASM init + 전체 파싱 | 추가 |
| `dist` 전체(du) | ≈250MB | ≈253MB | ≈+3MB |

**콜드스타트 경로(확인됨):**
- ChinSpeak: index JS + precache된 meta로 첫 화면 가능. 본문은 해당 권 진입 시 lazy.
- ChinSpeak2: `loadMeta()` → `getDb()` → **wasm 다운로드/컴파일 → DB 6.48MB 다운로드 → 전체 파싱** 후에야 meta 반환(`contentLoader.ts:7-10`). 화면 대부분이 이 완료를 기다린다.
- 실제 ms 단위 TTI는 **미확인**(실기기 벤치 없음). 저사양 모바일의 체감 지연은 **추정**.

### 2.2 메모리
- ChinSpeak: meta + 열어 본 권 JSON + `word-dict` 객체.
- ChinSpeak2: `content.sqlite` 6.48MB가 WASM 선형 메모리에 상주(+sql.js 힙). 현재 규모는 치명적이지 않으나 콘텐츠가 커지면 선형 증가. iOS PWA 메모리 한도는 **미확인**.

### 2.3 사전 조회
- SQL `IN` 조회는 이론상 유리하나 문장당 후보 단어 수십 개 수준이라 **체감 차이 미미(추정)**. ChinSpeak2는 첫 조회 전 DB 전체 로드가 선행된다.

---

## 3. 용량 비교 (실측, 확인됨)

### 3.1 소스/배포

| 구성 | ChinSpeak | ChinSpeak2 |
|---|---|---|
| `public/data` | 15 파일 / 6.50MiB | 5 파일 / 8.07MiB |
| └ 콘텐츠 | lessons vol1..8 JSON(권당 ≈0.48–0.56MB) + `vocabulary-groups.json` 834,875B | `content.sqlite` 6,479,872B |
| └ 사전 | `word-dict.json` 1,074,331B(사용) | `word-dict.sqlite` 1,245,184B(**미사용**) |
| └ manifests | zh/zh-b/ko | 306,503 / 110,427 / 316,333B (동일) |
| `public/tts` | 13,588개 / 215.78MiB(226.26MB) | 동일 |
| `dist`(du) | ≈250MB | ≈253MB |

> ChinSpeak2 데이터는 dead 파일(1.19MiB)과 SQLite 오버헤드로 **1.57MiB 더 크다**. 음성이 전체의 약 96%라 **총 용량 차이는 1% 수준**이다(용량 이슈의 본질은 크기보다 "서빙되지 않는 캐시"다).

### 3.2 캐시 중복 (확인됨, S2)

`content.sqlite`가 **두 곳**에 저장된다.
1. 브라우저 HTTP 캐시 — 라이브 `Cache-Control: max-age=600`, `Content-Length: 6479872`
2. 커스텀 `CORE_CACHE`(`chinspeak2-core-v1`, `pwa.ts:6-8,96-125`)

SW에는 이 캐시를 읽는 핸들러가 없다(`caches.match/open` 호출은 `offline.ts:64`, `pwa.ts:29,97`, `storage.ts:28`뿐이며 모두 앱 코드에서 상태 확인·쓰기·삭제용). 따라서 CORE 캐시의 6.48MB+wasm 688KB는 **쓰기만 하고 읽지 않는 중복 저장**이다.

---

## 4. 목소리 종류별(기기 음성 / 녹음 음성) 성능 비교

설정(`useSettingsStore.ts`): `voiceMode: 'device' | 'recorded'`(기본 `device`), `autoDownload`(기본 `true`), `wifiOnlyDownloads`(기본 `false`), `koVoice`, `deviceAB`.

| 항목 | 기기 음성(device) | 녹음 음성(recorded) |
|---|---|---|
| 음원 | OS/브라우저 `speechSynthesis` | 사전 합성 mp3(msedge-tts) |
| 네트워크 | 없음(로컬 음성 시) | 최초 재생 스트리밍, 저장 후 오프라인 |
| 음질 일관성 | 기기·OS마다 상이 | 전 기기 동일 |
| 화자 | `deviceAB`로 A/B 선택 | A=Xiaoxiao(여), B=Yunxi(남), 한국어=SunHi 고정 |
| 다운로드 | 없음 | 전체 215.78MiB 선택(`autoDownload`) |
| 저장 위치 | – | IndexedDB(`audioStore`), HTTP/SW `chinspeak2-tts-audio` |
| 지연 | 첫 utterance 초기화 지연 가능 | 첫 재생 fetch 지연, 저장 후 즉시 |
| 기기 음성 없음 | **녹음 음성으로 자동 대체**(`tts.ts:63`, 확인됨) | 음원 재생 실패 시 기기 음성 폴백 + 안내(`tts.ts:107-126`) |
| 위험 | 브라우저 미지원 시 안내 메시지(`tts.ts:78`) | IndexedDB 쿼터/축출(iOS **미확인**) |

핵심: **이 계층은 두 앱이 100% 동일**하다. SQLite 도입은 음성 성능과 무관(음성을 DB에 넣지 않음). "SQLite라서 음성이 빠르다/느리다"는 주장은 **틀림**. 단 **간접 영향 1건**: 권별 음성 다운로드 목록은 `loadVol`로 DB를 읽으므로(§6) 오프라인 콘텐츠 실패가 음성 다운로드 재개를 막는다.

합성 규칙(`tts-texts.ts`, `build-tts.ts`): 해시 `sha1(normalize).slice(0,12)`, 정규화 규칙이 합성/재생 양쪽에서 일치해야 한다.

---

## 5. 업데이트 비교

공통: `vite-plugin-pwa` `registerType: 'prompt'`, `skipWaiting: false`, `clientsClaim: true`, 자체 등록/적용(`pwa.ts`). 버전 = `__APP_VERSION__-__APP_BUILD__(GITHUB_SHA)`.

| | ChinSpeak | ChinSpeak2 |
|---|---|---|
| Workbox precache | JS/CSS/HTML/아이콘 + **`data/lessons-meta.json`** | JS/CSS/HTML/아이콘만 (`globPatterns: ['**/*.{js,css,html,svg,webmanifest}']`) |
| 데이터 런타임 캐시 | `data/*.json` StaleWhileRevalidate | `data/*.json` SWR만, **`.sqlite`·`.wasm` 라우트 없음** |
| 음성 | `*.mp3` CacheFirst(rangeRequests) | 동일 |
| 커스텀 CORE | meta/word-dict/vol1..8/manifests (`pwa.ts:7-9`) | index/`content.sqlite`/`sql-wasm.wasm`/manifests (`pwa.ts:7-8`) |
| 버전 변경 시 | precache·SWR이 실서빙, CORE는 보조 | `content.sqlite` 재적재(CORE 6.48MB) + 실서빙은 HTTP 캐시 의존 |

### 5.1 결함 S1 — 오프라인 콜드스타트 콘텐츠 로드 실패 (확인됨, 심각도 높음)

> **개정:** 이전판은 "빈 DB로 소실"이라고만 적었다. 실제 실패 지점은 더 앞이다.

근거:
- `sqlite.ts:8`: `initSqlJs`가 `sql-wasm.wasm`을 먼저 fetch한다. 이 실패는 `try` 밖이라 **빈 DB 폴백이 적용되지 않고** 거부된다(`:16`의 `.catch`가 `dbP`만 초기화하고 재던짐).
- `dist/sw.js` precache에 `content.sqlite`·`sql-wasm.wasm` **0건**(`grep` 실측).
- `vite.config.ts` 런타임 라우트는 `\.json$`, `\.mp3$`뿐.
- 라이브 두 파일 모두 `Cache-Control: max-age=600`(GitHub Pages 기본)이라 SW 없이 브라우저 휴리스틱 캐시에만 의존.
- 앱 코드에 CORE 캐시를 응답으로 되돌리는 `caches.match`가 없다.

실패 시나리오(오프라인 앱 재실행, 10분 이상 경과):
1. SW가 index/JS는 precache로 서빙 → 앱 셸은 뜬다.
2. `loadMeta()` → `getDb()` → wasm fetch 실패 → **`getDb()` 거부**.
3. `HomePage`, `LessonPage`, `DailyPage`, `MasteryPage`, `PathPage`의 `loadMeta().then(setMeta)`에 `.catch` 없음 → 미처리 거부, meta 상태가 비어 있는 채 로딩/빈 화면 지속. **사용자에게 원인 미표시.**
4. wasm만 HTTP 캐시에 남고 sqlite가 없으면 `new SQL.Database()` 빈 DB → 목록 `[]` (이쪽이 이전판 시나리오).

대조: ChinSpeak은 `lessons-meta.json` precache + JSON SWR이라 오프라인에서도 meta가 뜨고, 이미 열어 본 권은 SWR 캐시로 열린다. **SQLite 전환이 오프라인 회귀를 도입했다.**

참고: 온라인에서도 10분 초과 콜드스타트마다 wasm 688KB + DB 6.48MB를 재검증/재다운로드할 수 있다(HTTP 캐시 만료). CORE 캐시는 이를 막지 못한다.

### 5.2 결함 S9 — "오프라인 준비됨" 거짓 양성 (확인됨, 심각도 높음)

- `pwa.ts:29-31`: CORE 캐시의 `core-version`이 현재 버전과 같으면 `core: 'ready'`. `pwa.ts:124-127` 적재 완료 시에도 `'ready'`.
- 이 상태는 오프라인 실서빙과 무관하다(S1). 사용자는 "코어 준비됨"을 보지만 오프라인 재실행은 실패한다.
- `pwa.ts:43`: 음성 자동 다운로드가 `core === 'ready'`를 선행 조건으로 삼는다.
- 실패 시나리오: 설치 직후 상태가 "준비됨" → 사용자가 비행기 모드에서 앱을 열어 콘텐츠 없음 → 원인 불명. 신뢰도 훼손.

---

## 6. 음성 다운로드 비교

두 앱 동일(`offline.ts` 캐시명 1줄 외 동일).
- 전체 목록: `zh`, `zh-b`, `ko` manifest의 파일명 합집합 → `tts/*.mp3`
- 권별: `loadVol(vol)`로 텍스트 수집 후 URL 산출
- 다운로드: IndexedDB 저장, 4 worker, 타임아웃/재시도, `QuotaExceededError` 시 중단
- 자동 다운로드: `pwa.ts:43` — `core === 'ready'`(S9 영향) + `voiceMode==='recorded'` + `autoDownload` + `!(wifiOnly && cellular)` 조건(`shouldDownloadAudio`)
- 저장: `audioStore.ts` — IndexedDB `files` 스토어, 블롭

SQLite 차이: `volUrls`가 `loadVol`(SQL)을 호출한다. S1 때문에 **오프라인에서는 `getDb()` 거부로 권별 목록 산출이 실패**한다. 전체 manifest 방식은 JSON이라 SWR 캐시로 가능성이 있으나 **미확인**.

용량: 13,588개 / 215.78MiB. iOS IndexedDB 쿼터·축출은 두 앱 공통이며 **미확인**.

---

## 7. 신규 구축 시 처리 절차

대상: "콘텐츠 SQLite + 정적 음성" 앱을 새로 만드는 절차. 신규 Speak 앱은 `my-pwa/skills/speak-create` 템플릿을 통해 만든다(JSON 방식). SQLite 방식이 꼭 필요할 때만 아래를 따른다.

### 7.1 사전 준비
1. Node 20+, npm, (음성 생성 시) 네트워크.
2. 원본 배치: `Doc/Markdown/vol1..8/*.md`, `Doc/Dictionary/dict-*.md`, `approved-examples.json`(`app` 필드 확인), `ai-glosses.json`.
3. 템플릿 복사 — `node_modules`, `dist`, `.git` 제외.

### 7.2 정체성/저장소 키 변경
- `package.json` name/version, `vite.config.ts`(`base`, manifest `id/name/scope/start_url`), `index.html`
- 저장 키 접두어: `storage.ts`, `useSettingsStore.ts`, `useProgressStore.ts`, `useReviewStore.ts`, `useHighlightStore.ts`, `useFlashcardStore.ts`, `audioStore.ts`, `offline.ts`, `pwa.ts`, 화면 문구
- 같은 오리진에서 두 앱을 함께 운영하면 SW scope·캐시·IndexedDB 키를 분리(`chinspeak2-*`).
- `build-content.ts`의 `app === 'ChinSpeak'` 검사(S6)를 새 앱 이름으로 바꿔야 빌드가 통과한다.

### 7.3 콘텐츠 생성
```
npm run build:content
```
→ `public/data/lessons-vol1..8.json`, `lessons-meta.json`, `vocabulary-groups.json`, `word-dict.json`, `ai-glosses.json`

### 7.4 음성 생성(정적 mp3)
```
npm run build:tts -- --vol 1            # 1..8 반복(중국어 A)
npm run build:tts -- --vol 1 --lang ko  # 한국어
npm run build:tts -- --vol 1 --b        # 대화 B 화자
```
→ `public/tts/<sha1-12>.mp3` + `public/data/{zh,zh-b,ko}-tts-manifest.json`. 기존 파일은 건너뛰고, 네트워크 실패는 재시도 후 exit 1.

### 7.5 검증
```
npm run verify:dict
npm run test:grammar
npm run verify:tts
```
- **순서 주의:** `build:sqlite`가 중간 JSON을 삭제하므로 JSON 의존 검증(`test:grammar`, `verify:tts`)은 **`build:content` 직후, `build:sqlite` 이전**에 실행한다.

### 7.6 빌드/배포
```
npm run build   # verify-dict --strict → build:content → build:sqlite → tsc → vite build
```
- 커밋 대상: `public/tts/*`, `public/data/*-tts-manifest.json`, `public/data/content.sqlite`.
- GitHub Pages(Actions): `build:content` → `test:grammar` → `verify:tts` → `build` → `404.html` → 업로드 → 배포.
- **배포 전 오프라인 검증(필수):** 설치 후 비행기 모드에서 앱을 **완전히 종료 후 재실행**해 목록·본문이 뜨는지 확인한다(S1/S9가 이 한 번으로 드러난다).

### 7.7 SQLite 앱 필수 후처리
S1/S2/S3/S9 수정 없이 배포하면 오프라인·용량 결함이 그대로 재현된다. 9장 권고를 먼저 적용한다.

---

## 8. 적대적 결함 목록

| ID | 결함 | 심각도 | 상태 | 근거 |
|---|---|---|---|---|
| S1 | 오프라인 재실행 시 wasm·DB 미서빙 → `getDb()` 거부(또는 빈 DB), 콘텐츠 소실 | **높음** | 확인됨(실기기 미확인) | `sqlite.ts:8-16`, `dist/sw.js`, `vite.config.ts` |
| S9 | CORE 캐시 기준 `core: 'ready'`가 실서빙과 무관 → 오프라인 준비 거짓 표시 | **높음** | 확인됨 | `pwa.ts:29-31,43,124-127` |
| S7 | `.catch` 없는 `loadMeta()` 호출 + sqlite 실패 시 조용한 빈 DB → 원인 미표면화 | 중간 | 확인됨 | `sqlite.ts:11,14`, `HomePage/LessonPage/DailyPage/MasteryPage/PathPage` |
| S2 | `content.sqlite` 이중 저장(HTTP 캐시 + 미사용 CORE 캐시) | 중간 | 확인됨 | `pwa.ts:6-8,96-125` |
| S3 | 미사용 `word-dict.sqlite` 1.19MiB 배포 + AboutPage 오표기 | 중간 | 확인됨 | `public/data`, `AboutPage.tsx:23` |
| S5 | 메인 JS +57KB, wasm +688KB, DB 전체 로드로 콜드스타트 증가 | 중간 | 수치 확인됨, TTI 미확인 | 2.1절 |
| S4 | `builtAt` 때문에 빌드마다 `content.sqlite` 바이너리 변경(커밋 `9953de9`가 이 churn의 사례) | 낮음 | 확인됨 | `build-sqlite.mjs:64` |
| S6 | 데이터 `app` 검증이 `'ChinSpeak'` 하드코딩 | 낮음 | 확인됨 | `build-content.ts:361,392` |
| S8 | 두 앱 음성 215.78MiB 중복 배포(저장소 분리는 되어 있음) | 낮음 | 확인됨 | 실측 |

### 결함별 실패 시나리오 (심각도순)

1. **S1(높음):** 비행기 모드에서 앱 재실행 → 앱 셸만 뜨고 교재·학습 화면이 비거나 로딩 정지. 오프라인 학습이 핵심 가치인데 회귀.
2. **S9(높음):** 앱은 "준비됨"을 표시하는데 오프라인에서 실제로 동작하지 않아 사용자가 원인을 알 수 없다.
3. **S7(중간):** 네트워크 일시 오류 → 거부가 처리되지 않거나 빈 DB → "콘텐츠가 사라진" 것처럼 보임. 복구 안내 없음.
4. **S2(중간):** 데이터·저장 공간 중복(최대 약 7.2MB), 업데이트마다 재다운로드.
5. **S3(중간):** 1.19MiB 낭비 + 설명이 실제 소스와 불일치.
6. **S5(중간):** 저사양 기기 첫 진입 지연.
7. **S4/S6/S8(낮음):** 불필요한 diff·캐시 무효화, 이름 변경 시 빌드 실패, 저장소 중복.

---

## 9. 권고 (우선순위)

1. **(S1·S9·S2) wasm·`content.sqlite`를 SW가 서빙하게 만들고 CORE 이중 저장을 없앤다.**
   - 안 A: `vite.config.ts` precache에 `wasm,sqlite` 추가하고 `maximumFileSizeToCacheInBytes` 확인(현 8MB, sqlite 6.18MiB 통과). 업데이트는 precache가 담당, `pwa.ts` CORE에서 두 항목 제거.
   - 안 B: runtimeCaching에 `/\.(sqlite|wasm)$/` CacheFirst 추가(첫 방문 후에만 오프라인 가능하므로 설치 직후 prepare 단계 필요).
   - `core: 'ready'` 판정은 **실제 서빙 가능 여부**(SW 캐시에 응답 존재)로 바꾼다.
2. **(S7) 오류 표면화.** wasm/DB 실패 시 명시적 오류 상태 + 재시도 UI. 빈 DB 폴백 제거, 모든 `loadMeta()` 호출에 `.catch`.
3. **(S3) `word-dict.sqlite` 삭제 + AboutPage 문구 정정.**
4. **(S5) meta만 경량 JSON으로 분리**해 첫 화면 대기를 줄이거나 DB를 첫 사용 시 로드(S1 수정 선행).
5. **(S4) `builtAt` 제거 또는 비바이너리 파일로 분리**(DB 결정성).
6. **(S6) `app` 검증을 앱별 상수로 파라미터화.**
7. **공통:** 실기기 오프라인 콜드스타트, 215MiB IndexedDB 저장/축출, TTI 실측.

---

## 10. 검증 한계 (미확인)

- 실기기 콜드스타트 TTI(ms), 메모리, 발열/배터리.
- iOS Safari/PWA IndexedDB 215MiB 저장 성공률과 축출 정책.
- Android Chrome wasm 컴파일 시간.
- 오프라인 재실행에서 브라우저 휴리스틱 HTTP 캐시가 `max-age=600` 이후 실제로 만료·재검증되는 정도(응답 헤더만 확인, 실기기 재현 안 함). S1의 실패 지점(wasm 거부 vs 빈 DB)은 이 캐시 상태에 따라 달라진다.
- 전체 manifest 기반 음성 다운로드의 오프라인 재개(§6).
- 위 항목은 실기기 벤치 없이는 단정하지 않는다.
