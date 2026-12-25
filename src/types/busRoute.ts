export type OperationMode = 'commute' | 'afterschool' | 'fieldtrip';

export type ScheduleDirection = 'to_school' | 'from_school';

export type RouteSessionKey = 'commute' | 'dismissal1' | 'dismissal2';

export interface Coordinates {
  lat: number;
  lng: number;
}

/**
 * 호차별 개별 차량 스펙
 * - plateNumber, driverName, escortName은 브라우저 로컬 전용 (Gemini API 전송 절대 금지)
 */
export interface BusVehicleSpec {
  busNumber: number;
  label: string;
  seatCapacity: number;
  escortSeats: number;
  plateNumber?: string;
  driverName?: string;
  escortName?: string;
}

export interface BusConfig {
  schoolName: string;
  schoolNameEn: string;
  regionName: string;
  regionNameEn: string;
  schoolCoords: Coordinates | null;
  operationMode: OperationMode;
  busCount: number;
  /** 차량 기본 총 정원 (신규 호차 추가 시 기본값, 예: 45인승) */
  seatCapacity: number;
  /** 기본 동승 안전도우미/인솔교사 좌석 수 (예: 1석 → 실정원 44석) */
  escortSeats: number;
  /** 호차별 이종 정원 및 로컬 차량/인력 정보 (선택 — 미지정 시 기본 정원 사용) */
  vehicles?: BusVehicleSpec[];
  /** 기준 시각 (등교: 학교 목표 도착 시각, 하교: 학교 출발 시각, HH:MM) */
  targetArrivalTime: string;
  /** 운행 방향 (기본값: 'to_school') */
  direction?: ScheduleDirection;
  /** 정류장당 평균 승·하차 대기 시간 (분, 예: 2) */
  dwellMinutesPerStop: number;
  /** 출근·등교 시간대 혼잡 계수 (1.0 ~ 1.5) */
  trafficFactor: number;
  /** 1회전 최장 탑승 시간 경고 기준 (분, 기본 45) */
  maxRideMinutes: number;
  /** 학교 행정실/담당자 비상 연락처 (안내문·체크리스트 표기용, API 미전송) */
  emergencyContact: string;
}

/**
 * Gemini API에 전송 가능한 익명 정류장 입력 (학생 개인정보 절대 미포함)
 */
export interface StopInput {
  id: string;
  name: string;
  nameEn: string;
  areaHint: string;
  areaHintEn: string;
  riderCount: number;
  /** 정류장 ↔ 학교 기본 주행 시간(분, 교사 수동 보정 및 Maps 결과 반영) */
  estimatedMinutesToSchool: number;
  /** 이전 정류장/인접 정류장 간 기본 주행 시간(분) */
  legMinutesFromPrev: number;
  /** 안전한 승하차 위치 참고 메모 */
  boardingNote: string;
}

/**
 * 브라우저 로컬 전용 학생 탑승자 레코드 (절대 Gemini API로 전송하지 않음)
 */
export interface LocalRiderRecord {
  id: string;
  stopId: string;
  studentName: string;
  gradeClass: string;
  guardianPhone: string;
  memo?: string;
}

/** 정류장 ID → 로컬 학생 명단 맵 */
export type LocalRiderMap = Record<string, LocalRiderRecord[]>;

/**
 * Google Maps Grounding place_citation 출처 항목
 */
export interface PlaceCitation {
  name: string;
  url: string;
  placeId?: string;
  reviewSnippets?: string[];
}

/**
 * 정류장 간 또는 정류장→학교 구간 이동 시간 스냅샷 항목
 */
export interface StopDriveTimeEstimate {
  stopId: string;
  stopName: string;
  verifiedContext: string;
  safeBoardingNote: string;
  minutesToSchool: number;
  minutesToNextDefault: number;
}

/**
 * Stage 1 Google Maps Grounding 스냅샷 (IndexedDB 캐싱 대상)
 */
export interface MapsSnapshot {
  cacheKey: string;
  createdAt: string;
  schoolName: string;
  rawSummaryText: string;
  placeCitations: PlaceCitation[];
  stopEstimates: StopDriveTimeEstimate[];
}

/**
 * 검증 및 시간 계산이 완료된 개별 정류장 스케줄 항목
 */
export interface ScheduledStop {
  stopId: string;
  stopName: string;
  areaHint: string;
  riderCount: number;
  /** 등교: 정류장 도착(탑승 시작) 시각 / 하교: 정류장 도착(하차 시작) 시각 HH:MM */
  boardingTime: string;
  /** 정류장 출발 시각 HH:MM */
  departureTime: string;
  /** 승·하차 대기 시간(분) */
  dwellMinutes: number;
  /** 등교: 다음 정류장(또는 학교)까지 기본 주행 시간 / 하교: 이전 지점(또는 학교)에서 이 정류장까지 기본 주행 시간(분) */
  baseLegMinutes: number;
  /** 혼잡 계수가 반영된 실제 주행 시간(분) */
  adjustedLegMinutes: number;
  /** 등교: 학교 도착까지 탑승 시간 / 하교: 학교 출발 후 하차까지 탑승 시간(분) */
  rideMinutesToSchool: number;
  boardingNote: string;
}

/**
 * 호차별 배차 및 시간표
 */
export interface BusAssignment {
  busNumber: number;
  busLabel: string;
  seatCapacity: number;
  escortSeats: number;
  plateNumber?: string;
  driverName?: string;
  escortName?: string;
  direction: ScheduleDirection;
  stops: ScheduledStop[];
  totalRiders: number;
  effectiveCapacity: number;
  remainingSeats: number;
  isOverCapacity: boolean;
  overflowCount: number;
  /** 등교: 첫 정류장 탑승 시각 / 하교: 학교 출발 시각 */
  firstBoardingTime: string;
  /** 등교: 학교 도착 시각 / 하교: 마지막 정류장 하차 완료 시각 */
  schoolArrivalTime: string;
  totalRideMinutes: number;
  longRideWarning: boolean;
  warningFlags: string[];
}

/**
 * 전체 배차안 (후보안 A/B 포함)
 */
export interface BusRoutePlan {
  id: string;
  planName: string;
  strategySummary: string;
  direction: ScheduleDirection;
  buses: BusAssignment[];
  totalRiders: number;
  totalCapacity: number;
  effectiveCapacityPerBus: number;
  overCapacityBusCount: number;
  longRideBusCount: number;
  unassignedStopIds: string[];
  isValid: boolean;
  validationMessages: string[];
  source: 'gemini_code_execution' | 'local_balanced' | 'manual_adjusted';
  pythonExecutionLog?: string;
  fallbackNotice?: string;
}

/**
 * 등교 / 하교 1차 / 하교 2차 독립 노선 세션 상태
 */
export interface RouteSessionState {
  key: RouteSessionKey;
  label: string;
  direction: ScheduleDirection;
  /** 등교: 학교 도착 목표 시각 / 하교: 학교 출발 시각 */
  anchorTime: string;
  stops: StopInput[];
  legOverrides: LegDurationOverrides;
  candidatePlans: BusRoutePlan[];
  activePlanIndex: number;
}

/**
 * Stage 3 학부모 가정통신문 & 동승 안전도우미 매뉴얼
 */
export interface ParentNoticeAndManual {
  documentTitle: string;
  schoolGreeting: string;
  operationPeriodNote: string;
  routeSummaries: Array<{
    busLabel: string;
    firstStopTime: string;
    schoolArrivalTime: string;
    stopHighlights: string;
  }>;
  parentSafetyRules: string[];
  escortChecklistGuide: string[];
  emergencyProtocol: string;
  closingNote: string;
  generatedAt: string;
}

/**
 * 구간 소요시간 수동 오버라이드 키 ("stopA->stopB", "stopA->SCHOOL", "SCHOOL->stopA")
 */
export type LegDurationOverrides = Record<string, number>;

export type PipelineStageStatus = 'idle' | 'running' | 'done' | 'cached' | 'error';

export interface PipelineProgress {
  stage1: PipelineStageStatus;
  stage2: PipelineStageStatus;
  stage3: PipelineStageStatus;
  message: string;
  error?: string;
}

/**
 * 사용자 저장 노선 프리셋 및 JSON 백업 포맷
 */
export interface SavedRoutePreset {
  id: string;
  name: string;
  savedAt: string;
  config: BusConfig;
  stops: StopInput[];
  sessions?: Record<RouteSessionKey, Pick<RouteSessionState, 'key' | 'label' | 'direction' | 'anchorTime' | 'stops' | 'legOverrides'>>;
}

export interface WorkspaceBackupPayload {
  version: 2;
  exportedAt: string;
  includesLocalRiders: boolean;
  config: BusConfig;
  sessions: Record<
    RouteSessionKey,
    Pick<RouteSessionState, 'key' | 'label' | 'direction' | 'anchorTime' | 'stops' | 'legOverrides'>
  >;
  localRiderMap?: LocalRiderMap;
}
