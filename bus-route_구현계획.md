# 🚌 BusRoute (`bus-route`) — 통학버스·체험학습 차량 정류장별 탑승 시간표 & 정원 균형 배차 플래너 구현 계획서

> [!NOTE]
> **프로젝트 개요**: Google AI Studio 무료 API 키(BYOK)와 **`gemini-3.5-flash-lite`** 모델의 **`Google Maps Grounding`(실제 정류장 위치·학교까지 구간 이동 시간 근거 조회) + `Code Execution`(호차별 실정원 균형 배차·정류장 도착 시각 역산) + `Structured Outputs`**를 결합하여, 통학버스·방과후 셔틀·다학급 체험학습 차량 운영 시 **45인승 실정원(안전도우미 1석 제외 44석) 기준 호차 배정, 정류장별 탑승 시간표, 학부모 안내문, 동승자용 탑승 체크리스트(`.hwpx`/CSV)**를 자동 완성하는 **Vite + React + TypeScript 기반 학교 통학·배차 지원 웹앱**입니다.
>
> * **영어 프로젝트명**: `BusRoute`
> * **권장 프로젝트 폴더명**: `bus-route`

> [!IMPORTANT]
> **공식 Google Maps Grounding 영문 제약 & 출처 표기(Attribution) 의무 준수**
> 1. **영문 질의 분리 (3단계 파이프라인):** 공식 문서상 `google_maps` 그라운딩은 현재 **영문 프롬프트 및 응답** 기준이며 `response_format`(JSON 스키마)과 단일 호출에서 결합할 수 없습니다. 따라서 **Stage 1(`google_maps` 영문 질의로 정류장 좌표·구간 이동 시간 + `place_citation` 확보)** → **Stage 2(`code_execution` Python 배차·시간 역산 JSON)** → **Stage 3(한국어 가정통신문·안전 매뉴얼 생성)**의 3단계 파이프라인으로 설계합니다.
> 2. **출처 표기 정책 의무:** Google Maps 기반 결과 바로 아래에 반환된 `place_citation`(`name`, `url`) 링크를 1클릭 이내로 표시하고, 귀속 표기 텍스트는 변형·줄바꿈·번역 없이 `<span translate="no">Google Maps</span>`로 고정 렌더링합니다.

> [!CAUTION]
> **학생 탑승자 개인정보 보호(Zero-PII) 원칙**
> * 학생 실명, 자택 상세 주소, 보호자 휴대전화번호는 **절대 Gemini API로 전송하지 않습니다.**
> * API에는 오직 **정류장명(공공 랜드마크/버스정류장 기준)과 정류장별 탑승 인원수(숫자)**만 전송하며, 학생 실명·연락처는 브라우저 로컬 메모리(`LocalRiderMap`)에만 보관해 **동승 안전도우미용 탑승 체크리스트(`.hwpx`/CSV) 출력 시에만 로컬에서 결합**합니다.

---

## 1. 기획 목표 및 현장 업무 해결 가치

* **대상 사용자**: 농어촌·신도시 통학버스 담당 교사(행정실), 방과후·늘봄 셔틀 담당자, 다학급 현장체험학습 배차 담당 교사
* **해결하는 현장 Pain Point**:
  1. **호차별 정원 균형 & 등교 시각 역산 노가다**: 정류장 10~25곳의 탑승 인원을 보고 45인승 버스 2~6대에 나누어 태울 때, **동승 안전도우미/인솔교사 좌석을 뺀 실정원(44석 이하)**을 넘지 않으면서 등교 목표 시각(예: `08:30` 학교 도착)에 맞춰 각 정류장 출발 시각과 승차 대기 여유 시간(정류장당 2~3분)을 역산하는 작업이 매우 번거로움.
  2. **실제 도로·정류장 위치 근거 확보**: 지도 앱을 수십 번 찍어 보며 구간 소요 시간을 추정하다 출근 시간대 지연을 놓치는 문제를 **`Google Maps Grounding`** 기반 실제 구간 이동 정보 + 교사 수동 보정 슬라이더(혼잡 가중치 `1.0x~1.5x`)로 해결.
  3. **배차 후 3종 문서(시간표·가정통신문·동승자 체크리스트) 반복 작성**: 배차가 확정되면 학부모 안내용 노선표, 동승 안전도우미용 정류장별 출석 체크리스트, 행정실 보고용 배차표를 한 번에 `.hwpx`로 출력.

---

## 2. 시스템 아키텍처 및 기술 스택 (Vite + React + TypeScript)

```mermaid
flowchart TD
    subgraph Client["🖥️ bus-route (Vite + React + TypeScript Zero-PII BYOK SPA)"]
        Input["📍 학교 위치 · 정류장 · 차량 조건 입력<br/>학교명/좌표 · 정류장별 탑승 인원수 · 차량 대수/정원(실정원 44석) · 목표 도착시각"]
        LocalRider["🔐 로컬 탑승자 명단 (브라우저 전용)<br/>정류장별 학생 실명·보호자 연락처 (API 전송 절대 금지!)"]
        Verify["✅ 결정론적 배차·시각 검증기 (routeVerifier.ts)<br/>호차별 실정원 초과 0건 · 도착시각 역산 일치 · 혼잡 계수 반영"]
        Dash["📊 3-Tab 통학·배차 워크스페이스<br/>호차별 노선·시간표(드래그 이동) · Google Maps 출처 · 학부모 안내문"]
        Export["📦 배차 3종 출력 엔진<br/>운행시간표 · 가정통신문 · 동승자 체크리스트 .hwpx 3종/ZIP · CSV"]
        DB[("💾 IndexedDB & localStorage<br/>API 키 · 정류장 구간 시간 스냅샷(Maps 무료 한도 절약) · 노선 프리셋")]
    end

    subgraph Gemini["⚡ Gemini 3.5 Flash-Lite 3단계 Maps + 배차 최적화 파이프라인"]
        S1["Stage 1: 정류장 위치·구간 이동 시간 조회<br/>tools: google_maps (영문 질의 + 학교 좌표) · thinking: minimal<br/>실제 정류장 확인 · 구간 소요시간 + place_citation"]
        S2["Stage 2: 호차별 정원 균형 배차 & 시각 역산<br/>tools: code_execution · thinking: medium/high · JSON Schema<br/>실정원(44석) 준수 · 정류장별 탑승 시각 계산 · 후보안 2종"]
        S3["Stage 3: 학부모 안내문 & 동승자 안전 매뉴얼 생성<br/>response_format: JSON Schema · thinking: medium<br/>정류장별 탑승 안내 · 승하차 안전 수칙 · 지연 시 비상 연락 절차"]
    end

    Input -->|"정류장명·인원수만 전송"| S1
    S1 -->|"구간 소요시간 + place_citation"| S2
    S2 -->|"호차 배차·시간표 JSON"| Verify --> Dash
    Dash --> S3 --> Dash
    LocalRider -.->|"동승자 체크리스트 출력 시에만 로컬 결합"| Export
    Dash --> Export
    Dash <--> DB
```

### 핵심 기술 스택

| 영역 | 기술 / 라이브러리 | 선정 이유 |
| :--- | :--- | :--- |
| **프레임워크 / 빌드** | **Vite 6 + React 19 + TypeScript** | 정류장 호차 간 드래그 배차 보드, 실시간 정원·시각 재계산, GitHub Pages 배포 |
| **스타일링** | **Tailwind CSS v4** + `lucide-react` | 호차별 타임라인 카드, 실정원 초과 경고 바, Maps 출처 귀속 블록, A4 인쇄 |
| **Gemini API 연동** | **`@google/genai` (최신 Interactions API)** | `gemini-3.5-flash-lite` `google_maps`(`place_citation`), `code_execution`, `response_format` JSON |
| **검산 / 저장 / 스키마** | **Zod** + **`papaparse`** + **`idb` (IndexedDB)** | 정류장 구간 소요시간 로컬 캐싱(월 5,000건 무료 Maps 쿼리 보호) 및 명단 CSV 파싱 |
| **`.hwpx` 3종 패키지** | **`jszip`** + 커스텀 **OWPML(KS X 6101) `.hwpx` 빌더** | 운행 시간표·학부모 가정통신문·동승자 탑승 체크리스트 `.hwpx` 3종/일괄 ZIP 생성 |
| **테스트** | **Vitest** + **Playwright** | 실정원 초과 검산, 도착시각 역산 정확도, `<span translate="no">Google Maps</span>` 표기, Zero-PII·HWPX 검증 |

---

## 3. `gemini-3.5-flash-lite` 3단계 Maps + 배차 최적화 파이프라인

> [!IMPORTANT]
> **무료 Maps Grounding 한도 보호 & 실도로 혼잡 보정 설계**
> * **구간 시간 로컬 스냅샷 캐싱**: Gemini 3 계열 `google_maps` Grounding은 월 5,000건 무료 쿼리 한도를 공유하므로, 한 번 조사한 정류장 구간 정보와 `place_citation`을 `IndexedDB`에 저장해 호차 수·도착 시각·혼잡 계수를 바꿔 시뮬레이션할 때는 Maps API를 재호출하지 않습니다.
> * **출근 시간 혼잡 계수 (`trafficFactor`)**: 교사가 슬라이더(`1.0x 원활` ~ `1.4x 등교 혼잡`)를 조절하면 로컬 `routeVerifier.ts`가 정류장별 탑승 시각을 즉시 재계산합니다.
> * **구형 파라미터 제거**: `temperature`, `top_p`, `top_k`를 제거하고 `generation_config.thinking_level`만 단계별로 제어합니다.

### 3.1. 단계별 API 호출 시퀀스

```mermaid
sequenceDiagram
    autonumber
    actor Manager as 통학·체험 담당 교사
    participant App as bus-route 앱 (Zero-PII)
    participant S1 as Stage 1: 정류장·구간 조회<br/>(google_maps 영문 + minimal)
    participant S2 as Stage 2: 정원 균형 배차·역산<br/>(code_execution + medium/high)
    participant S3 as Stage 3: 가정통신문·안전수칙<br/>(medium + JSON)

    Manager->>App: 학교 좌표 + 정류장명·익명 인원수 + 차량 대수/정원(실정원 44석) + 목표 도착시각(08:30) 입력
    App->>S1: 영문 정류장 위치·구간 주행시간 질의 (tools: google_maps)
    S1-->>App: 정류장 구간 소요시간 텍스트 + place_citation (name, url)
    App->>App: IndexedDB에 정류장 구간 정보 & Maps 출처 스냅샷 저장
    App->>S2: 정류장 인원 + 구간 시간 + 정류장당 승차 2분 + 실정원(44석) + code_execution
    S2-->>App: 호차별 정류장 순서 · 출발/도착 시각 · 잔여 좌석 JSON (2종 후보안)
    App->>App: routeVerifier.ts 실정원 초과 0건 & 시간 역산 100% 재검증
    Manager->>App: 노선 확인(필요 시 정류장 드래그 이동) → [✉️ 안내문 생성]
    App->>S3: 확정 호차별 시간표 JSON 전달 → 한국어 가정통신문 & 동승자 안전 매뉴얼 생성
    S3-->>App: 안내문·안전수칙 JSON
    App-->>Manager: Maps 출처 귀속 대시보드 & .hwpx 3종/ZIP · 로컬 실명 체크리스트 활성화
```

### 3.2. 핵심 Interactions API 요청 코드 스니펫

```typescript
// Stage 1: Google Maps Grounding 영문 정류장 위치·구간 소요시간 조회 (thinking_level: minimal)
const stage1Response = await ai.interactions.create({
  model: "gemini-3.5-flash-lite",
  input: `Find factual location details and typical driving distances/times for a Korean school bus route ending at "${schoolNameEn}" (${regionEn}).
Stops to verify:
${stopsEn.map((s, i) => `${i + 1}. ${s.nameEn} (${s.areaHintEn})`).join("\n")}
Provide:
1) Verified landmark/bus stop location context and safe bus boarding notes
2) Approximate driving duration (in minutes) between neighboring stops and from each stop to the school.`,
  tools: [
    schoolCoords
      ? { type: "google_maps", latitude: schoolCoords.lat, longitude: schoolCoords.lng }
      : { type: "google_maps" },
  ],
  generation_config: { thinking_level: "minimal" },
});
```

```typescript
// Stage 2: Python Code Execution 호차별 실정원 균형 배차 & 등교 시각 역산
const stage2Response = await ai.interactions.create({
  model: "gemini-3.5-flash-lite",
  input: `반드시 Python code_execution으로 아래 정류장별 탑승 인원과 구간 소요시간을 바탕으로
차량 ${config.busCount}대(차량당 총 ${config.seatCapacity}석 중 동승 안전도우미 ${config.escortSeats}석 제외 실정원 ${effectiveCap}석)에
정류장을 배정하고, 학교 목표 도착 시각("${config.targetArrivalTime}")에서 정류장별 승차 시간(${config.dwellMinutesPerStop}분)과
구간 주행 시간(혼잡 계수 ${config.trafficFactor}배)을 역산해 정류장별 탑승 시각(HH:MM)을 계산해 JSON으로 반환해줘.
- 모든 호차의 탑승 인원 합 <= ${effectiveCap} assert 검증 필수.
- 1회전 최장 탑승 시간(첫 정류장~학교)이 45분 초과 시 warningFlag 표시.

입력 데이터(익명 인원수):
${JSON.stringify({ stopsWithCounts, stage1DriveTimes, config })}`,
  tools: [{ type: "code_execution" }],
  response_format: {
    type: "text",
    mime_type: "application/json",
    schema: busAllocationJsonSchema,
  },
  generation_config: { thinking_level: "medium" },
});
```

### 3.3. Google Maps 출처 귀속(Attribution) 필수 렌더링 규칙
```tsx
<div className="maps-attribution">
  <span>
    출처: <span translate="no" className="whitespace-nowrap">Google Maps</span>
  </span>
  <ul>
    {placeCitations.map((c) => (
      <li key={c.url}>
        <a href={c.url} target="_blank" rel="noopener noreferrer">{c.name}</a>
      </li>
    ))}
  </ul>
</div>
```

---

## 4. 출력 엔진 설계 (배차 3종 `.hwpx` 패키지 & 동승자 체크리스트)

`busRouteHwpxBuilder.ts`는 `JSZip` + OWPML(KS X 6101, `mimetype` 무압축 `STORE`, A4 공문 여백, XML 이스케이프)로 **3종 `.hwpx` 문서**를 생성합니다.

1. **`[🚌 1_호차별_운행시간표.hwpx]`**: 호차별 정류장 순서·탑승 시각·구간 소요·탑승 인원·잔여 좌석 표(`<hp:tbl>`) + 하단 `Google Maps` 출처 참고.
2. **`[✉️ 2_통학버스_가정통신문.hwpx]`**: 학부모 배부용 노선별 정류장 위치·탑승 시각 안내(5분 전 대기, 무단 하차 금지, 지연 시 비상연락 안내 포함).
3. **`[✅ 3_동승안전도우미_탑승체크리스트.hwpx]`**: 브라우저 로컬 `LocalRiderMap` 실명을 재결합해 호차별·정류장별 학생 등·하교 출석 체크 칸(`월/화/수/목/금`)과 비상연락망 표를 호차당 1페이지씩 구성.
4. **`[📦 배차 3종 일괄 ZIP]`** + **`[📊 탑승 명단 CSV]`**.

---

## 5. UI/UX 화면 구성 명세 및 프로젝트 디렉토리 구조 (`bus-route/`)

### 화면 레이아웃
* **좌측 노선·차량 조건 패널 (35%)**: 학교명·좌표, 차량 대수·정원(동승자 좌석 자동 차감), 목표 도착 시각, 혼잡 계수 슬라이더(`1.0x~1.4x`), 정류장 목록 & 인원수 입력 + `[🔐 로컬 탑승자 명단(선택)]` 모달
* **우측 3-Tab 배차 워크스페이스 (65%)**:
  * **탭 1 — 호차별 노선·시간표 드래그 보드**: 1호차~N호차 타임라인 카드, 정류장 칩을 호차 간 드래그 이동 시 **실정원 초과 여부와 정류장별 탑승 시각이 즉시 재계산**, 최장 탑승 시간(45분 초과) 경고 배지
  * **탭 2 — 정류장 검증 & `<span translate="no">Google Maps</span>` 출처 패널**: `place_citation` 1클릭 지도 링크, 구간 소요시간 수동 미세조정 입력칸
  * **탭 3 — 학부모 안내문 & 동승자 체크리스트**: 안내문 인라인 편집 + `[📦 3종 .hwpx 일괄 ZIP]` · `[🖨️ A4 인쇄]` · `[📊 CSV]`

### 프로젝트 디렉토리 구조

```text
bus-route/
├── index.html
├── package.json                        # react, vite, tailwindcss, @google/genai, zod, papaparse, jszip, idb, lucide-react, vitest
├── vite.config.ts
├── tsconfig.json
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── types/
    │   └── busRoute.ts                 # BusConfig, StopInput, PlaceCitation, BusRoutePlan, LocalRiderRecord
    ├── schemas/
    │   └── busRouteSchemas.ts          # Stage 2·3 JSON Schema & Zod 검증기
    ├── services/
    │   ├── verifier/
    │   │   └── routeVerifier.ts        # 실정원(총정원-동승자석) 초과 0건, 혼잡계수 반영 도착시각 역산 결정론적 검산
    │   ├── gemini/
    │   │   ├── geminiClient.ts         # @google/genai 래퍼, place_citation 추출기
    │   │   └── busRoutePipeline.ts     # Stage 1(google_maps 영문) → Stage 2(code_execution 배차) → Stage 3(안내문)
    │   ├── export/
    │   │   ├── busRouteHwpxBuilder.ts  # 운행시간표·가정통신문·동승자 체크리스트 .hwpx 3종/ZIP (mimetype STORE)
    │   │   ├── riderCsvExporter.ts     # 로컬 실명 재결합 호차별 CSV
    │   │   └── templates/              # containerXml.ts, contentHpf.ts, headerXml.ts, timetable/notice/checklistSectionXml.ts
    │   └── storage/
    │       └── busRouteDb.ts           # IndexedDB 구간 시간 스냅샷(Maps 쿼리 절약) · 로컬 탑승자 명단
    ├── hooks/
    │   └── useBusRoutePlanner.ts
    ├── components/
    │   ├── RouteSetupPanel.tsx         # 학교·정류장·차량 조건 입력 + 혼잡 계수 슬라이더
    │   ├── LocalRiderModal.tsx         # 브라우저 전용 정류장별 학생 실명/연락처 관리 (API 미전송 고지)
    │   ├── MapsAttributionBlock.tsx    # <span translate="no">Google Maps</span> 및 place_citation 1클릭 링크
    │   └── tabs/
    │       ├── BusAllocationBoardTab.tsx # 호차 간 정류장 드래그 보드 & 실시간 시각 재계산
    │       ├── StopVerificationTab.tsx # 정류장 구간 소요시간 수동 보정 & Maps 출처
    │       └── NoticeAndChecklistTab.tsx # 가정통신문·동승자 체크리스트 미리보기 & .hwpx/ZIP
    └── __tests__/
        ├── routeVerifier.test.ts       # 실정원 44석 초과 탐지, 08:30 도착 역산(혼잡 1.2x), 45분 경고 테스트
        ├── mapsCitationParser.test.ts  # place_citation 추출 및 translate="no" 속성 렌더링 검증
        └── busRouteHwpxBuilder.test.ts # 3종 .hwpx ZIP 구조(mimetype STORE) 및 XML 유효성 테스트
```

---

## 6. 단계별 개발 로드맵 및 검증 체크리스트

```mermaid
flowchart LR
    P1["Phase 1<br/>정류장/차량 설정 · 로컬명단 &<br/>도착시각 역산 검증기"] --> P2["Phase 2<br/>Stage 1 google_maps 조회 &<br/>스냅샷 캐싱 · 출처 귀속"]
    P2 --> P3["Phase 3<br/>Stage 2 code_execution 배차 &<br/>호차 드래그 보드"]
    P3 --> P4["Phase 4<br/>Stage 3 안내문 &<br/>3종 .hwpx/ZIP 출력"]
    P4 --> P5["Phase 5<br/>Vitest/Playwright 검증 &<br/>배포"]
```

* **자동화 검증 (`npx vitest run` / Playwright)**:
  * `routeVerifier`: 45인승(동승자 1석 제외 실정원 44석) 차량에 45명 배정 시 즉시 정원 초과 경고를 띄우고, `08:30` 목표 도착에서 3개 정류장(구간 8분·6분·10분, 승차 각 2분) 역산 시 첫 정류장 출발 시각이 정확히 `08:00`인지 검증.
  * `MapsAttributionBlock`: `<span translate="no">Google Maps</span>` 속성 및 `place_citation` 링크 존재 여부 검증.
  * `busRouteHwpxBuilder`: 3종 `.hwpx` 및 ZIP 생성, `mimetype` 무압축 최우선 배치 검증.
* **수동 실사용 검증**: 실제 학교 좌표와 주변 아파트·정류장 12곳(총 115명, 45인승 3대)으로 ① `Google Maps` 출처 링크가 실제 지도로 연결되는지, ② 혼잡 계수 슬라이더(`1.2x`) 변경 시 모든 정류장 탑승 시각이 즉시 재계산되는지, ③ 한컴 한글에서 운행시간표·가정통신문·동승자 체크리스트 `.hwpx` 3종이 깨짐 없이 열리는지 확인.
