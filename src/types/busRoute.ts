export type OperationMode = 'commute' | 'afterschool' | 'fieldtrip';

export type ScheduleDirection = 'to_school' | 'from_school';

/**
 * 기본 3개 세션('commute' | 'dismissal1' | 'dismissal2') + 사용자 추가 커스텀 차수 키
 */
export type RouteSessionKey = string;

export type WeatherAlertMode = 'normal' | 'rain' | 'heavy_snow';

export interface Coordinates {
  lat: number;
  lng: number;
}

/**
 * 호차별 개별 차량 스펙
 * - plateNumber, driverName, escortName, safetyEducationDate는 브라우저 로컬 전용 (API 전송 절대 금지)
 */
export interface BusVehicleSpec {
  busNumber: number;
  label: string;
  seatCapacity: number;
  escortSeats: number;
  /** 다회전(1회전 / 2회전) 운행 구분 (소규모 농어촌·방과후 셔틀) */
  tripRound?: 1 | 2;
  /** 회전 간 최소 회차 여유 시간 (분, 기본 5분) */
  turnaroundMinutes?: number;
  // 아래 필드는 브라우저 로컬 전용 (Zero-PII)
  plateNumber?: string;
  driverName?: string;
  escortName?: string;
  safetyEducationDate?: string;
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
  /** 호차별 이종 정원 및 로컬 차량/인력 정보 */
  vehicles?: BusVehicleSpec[];
  /** 기준 시각 (등교: 학교 목표 도착 시각, 하교: 학교 출발 시각, HH:MM) */
  targetArrivalTime: string;
  /** 운행 방향 (기본값: 'to_school') */
  direction?: ScheduleDirection;
  /** 정류장당 평균 승·하차 대기 시간 (분, 예: 2) */
  dwellMinutesPerStop: number;
  /** 도로 혼잡 계수 (1.0 ~ 1.5) */
  trafficFactor: number;
  /** 1회전 최장 탑승 시간 경고 기준 (분, 기본 45) */
  maxRideMinutes: number;
  /** 기상특보 비상 모드 (normal / rain / heavy_snow) */
  weatherAlert?: WeatherAlertMode;
  /** 학교 행정실/담당자 비상 연락처 (안내문·체크리스트 표기용, API 미전송) */
  emergencyContact: string;
}

/**
 * 정류장 안전점검 체크 항목 (법정 어린이 통학버스 안전점검표 출력용)
 */
export interface StopSafetyAudit {
  schoolZoneSign: boolean;
  crosswalkClearance: boolean;
  noIllegalParking: boolean;
  waitingSpaceSafe: boolean;
  auditMemo?: string;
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
  /** 정류장 ↔ 학교 기본 주행 시간(분) */
  estimatedMinutesToSchool: number;
  /** 이전 정류장/인접 정류장 간 기본 주행 시간(분) */
  legMinutesFromPrev: number;
  /** 안전한 승하차 위치 참고 메모 */
  boardingNote: string;
  /** 선택적 정류장 좌표 (방위각 섹터 클러스터링용) */
  coords?: Coordinates;
  /** 선택적 안전점검 항목 */
  safetyAudit?: StopSafetyAudit;
}

export type RiderCareTag =
  | 'front_seat'
  | 'motion_sickness'
  | 'guardian_handoff'
  | 'wheelchair_assist';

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
  /** 특수 배려 태그 (멀미/앞좌석/보호자 필수인계 등) */
  careTags?: RiderCareTag[];
  /** 형제·자매 동승 그룹명 (예: "김씨남매") — 같은 호차·인접 좌석 배치 및 분리 경고 */
  siblingGroup?: string;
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

export interface StopDriveTimeEstimate {
  stopId: string;
  stopName: string;
  verifiedContext: string;
  safeBoardingNote: string;
  minutesToSchool: number;
  minutesToNextDefault: number;
}

export interface MapsSnapshot {
  cacheKey: string;
  createdAt: string;
  schoolName: string;
  rawSummaryText: string;
  placeCitations: PlaceCitation[];
  stopEstimates: StopDriveTimeEstimate[];
}

export interface ScheduledStop {
  stopId: string;
  stopName: string;
  areaHint: string;
  riderCount: number;
  boardingTime: string;
  departureTime: string;
  dwellMinutes: number;
  baseLegMinutes: number;
  adjustedLegMinutes: number;
  rideMinutesToSchool: number;
  boardingNote: string;
}

export interface BusAssignment {
  busNumber: number;
  busLabel: string;
  seatCapacity: number;
  escortSeats: number;
  tripRound: 1 | 2;
  plateNumber?: string;
  driverName?: string;
  escortName?: string;
  safetyEducationDate?: string;
  direction: ScheduleDirection;
  stops: ScheduledStop[];
  totalRiders: number;
  effectiveCapacity: number;
  remainingSeats: number;
  isOverCapacity: boolean;
  overflowCount: number;
  firstBoardingTime: string;
  schoolArrivalTime: string;
  totalRideMinutes: number;
  longRideWarning: boolean;
  warningFlags: string[];
}

export interface MultiRoundTurnaroundConflict {
  plateNumber: string;
  round1BusLabel: string;
  round2BusLabel: string;
  round1EndTime: string;
  round2StartTime: string;
  requiredBufferMinutes: number;
  actualGapMinutes: number;
  message: string;
}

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
  turnaroundConflicts?: MultiRoundTurnaroundConflict[];
  isValid: boolean;
  validationMessages: string[];
  source: 'gemini_code_execution' | 'local_balanced' | 'manual_adjusted';
  pythonExecutionLog?: string;
  fallbackNotice?: string;
}

/**
 * 등교 / 하교 1차 / 하교 2차 / 사용자 커스텀 차수(월수금·화목·단축 등) 독립 노선 세션 상태
 */
export interface RouteSessionState {
  key: RouteSessionKey;
  label: string;
  /** 운행 요일 표기 (예: '월~금', '월·수·금', '화·목') */
  daysLabel: string;
  direction: ScheduleDirection;
  /** 등교: 학교 도착 목표 시각 / 하교: 학교 출발 시각 */
  anchorTime: string;
  stops: StopInput[];
  legOverrides: LegDurationOverrides;
  candidatePlans: BusRoutePlan[];
  activePlanIndex: number;
}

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

export type LegDurationOverrides = Record<string, number>;

export type PipelineStageStatus = 'idle' | 'running' | 'done' | 'cached' | 'error';

export interface PipelineProgress {
  stage1: PipelineStageStatus;
  stage2: PipelineStageStatus;
  stage3: PipelineStageStatus;
  message: string;
  error?: string;
}

export type PersistedSessionMeta = Pick<
  RouteSessionState,
  'key' | 'label' | 'daysLabel' | 'direction' | 'anchorTime' | 'stops' | 'legOverrides'
>;

export interface SavedRoutePreset {
  id: string;
  name: string;
  savedAt: string;
  config: BusConfig;
  stops: StopInput[];
  sessions?: Record<RouteSessionKey, PersistedSessionMeta>;
  sessionOrder?: RouteSessionKey[];
}

export interface WorkspaceBackupPayload {
  version: 2 | 3;
  exportedAt: string;
  includesLocalRiders: boolean;
  config: BusConfig;
  sessions: Record<RouteSessionKey, PersistedSessionMeta>;
  sessionOrder?: RouteSessionKey[];
  localRiderMap?: LocalRiderMap;
}

/**
 * 동승 안전도우미 모바일 현장 출석 체크 상태 (브라우저 IndexedDB 로컬 전용)
 */
export type AttendanceStatus = 'pending' | 'boarded' | 'absent' | 'handed_off';

export interface DailyBusAttendanceRecord {
  /** 키: `${date}_${sessionKey}_bus${busNumber}` */
  id: string;
  date: string;
  sessionKey: RouteSessionKey;
  sessionLabel: string;
  busNumber: number;
  busLabel: string;
  /** 키: `${stopId}::${slotIndex}` */
  entries: Record<
    string,
    {
      studentName: string;
      stopName: string;
      status: AttendanceStatus;
      checkedAt?: string;
    }
  >;
  /** 디지털 하차확인장치: 맨 뒷좌석 잔류 인원 0명 최종 확인 시각 */
  finalEmptyCheckAt?: string;
  escortNote?: string;
  updatedAt: string;
}
