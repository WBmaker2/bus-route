import { z } from 'zod';

/**
 * Stage 2 (Code Execution) 호차별 배차 결과 Zod 스키마
 */
export const Stage2StopAssignmentSchema = z.object({
  stopId: z.string().min(1),
  baseLegMinutes: z.number().min(1).max(120),
});

export const Stage2BusSchema = z.object({
  busNumber: z.number().int().min(1),
  busLabel: z.string().min(1),
  stops: z.array(Stage2StopAssignmentSchema),
  note: z.string().optional(),
});

export const Stage2CandidatePlanSchema = z.object({
  planName: z.string().min(1),
  strategySummary: z.string().min(1),
  buses: z.array(Stage2BusSchema).min(1),
});

export const Stage2AllocationResponseSchema = z.object({
  candidates: z.array(Stage2CandidatePlanSchema).min(1).max(3),
  verificationNote: z.string().optional(),
});

export type Stage2AllocationResponse = z.infer<typeof Stage2AllocationResponseSchema>;

/**
 * Stage 3 (학부모 가정통신문 & 동승자 안전 매뉴얼) Zod 스키마
 */
export const Stage3NoticeResponseSchema = z.object({
  documentTitle: z.string().min(1),
  schoolGreeting: z.string().min(1),
  operationPeriodNote: z.string().min(1),
  routeSummaries: z.array(
    z.object({
      busLabel: z.string().min(1),
      firstStopTime: z.string().min(1),
      schoolArrivalTime: z.string().min(1),
      stopHighlights: z.string().min(1),
    })
  ),
  parentSafetyRules: z.array(z.string().min(1)).min(3),
  escortChecklistGuide: z.array(z.string().min(1)).min(3),
  emergencyProtocol: z.string().min(1),
  closingNote: z.string().min(1),
});

export type Stage3NoticeResponse = z.infer<typeof Stage3NoticeResponseSchema>;

/**
 * Gemini Interactions API `response_format.schema`용 JSON Schema (Stage 2)
 */
export const busAllocationJsonSchema: Record<string, unknown> = {
  type: 'object',
  properties: {
    candidates: {
      type: 'array',
      minItems: 1,
      maxItems: 2,
      description: '정원 균형 배차 후보안 2종 (예: 균형 배차안, 최단 탑승시간 우선안)',
      items: {
        type: 'object',
        properties: {
          planName: { type: 'string', description: '후보안 이름 (예: 1안 - 정원 균형 배차)' },
          strategySummary: { type: 'string', description: '배차 전략 핵심 요약' },
          buses: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              properties: {
                busNumber: { type: 'integer', minimum: 1 },
                busLabel: { type: 'string', description: '예: 1호차' },
                stops: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      stopId: { type: 'string', description: '입력 데이터의 정류장 ID' },
                      baseLegMinutes: {
                        type: 'number',
                        description: '이 정류장에서 다음 정류장(마지막 정류장이면 학교)까지의 기본 주행 시간(분)',
                      },
                    },
                    required: ['stopId', 'baseLegMinutes'],
                  },
                },
                note: { type: 'string' },
              },
              required: ['busNumber', 'busLabel', 'stops'],
            },
          },
        },
        required: ['planName', 'strategySummary', 'buses'],
      },
    },
    verificationNote: {
      type: 'string',
      description: 'Python code_execution 검증 결과 요약 (실정원 초과 0건 확인 등)',
    },
  },
  required: ['candidates'],
};

/**
 * Gemini Interactions API `response_format.schema`용 JSON Schema (Stage 3)
 */
export const parentNoticeJsonSchema: Record<string, unknown> = {
  type: 'object',
  properties: {
    documentTitle: { type: 'string', description: '가정통신문 제목' },
    schoolGreeting: { type: 'string', description: '학부모 인사말 및 배차 운영 취지 (2~3문장)' },
    operationPeriodNote: { type: 'string', description: '운행 기준 및 탑승 준비 안내' },
    routeSummaries: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          busLabel: { type: 'string' },
          firstStopTime: { type: 'string' },
          schoolArrivalTime: { type: 'string' },
          stopHighlights: { type: 'string' },
        },
        required: ['busLabel', 'firstStopTime', 'schoolArrivalTime', 'stopHighlights'],
      },
    },
    parentSafetyRules: {
      type: 'array',
      minItems: 4,
      maxItems: 7,
      items: { type: 'string' },
      description: '학부모·학생 승하차 안전 수칙 (5분 전 대기, 안전벨트 착용, 무단 하차 금지 등)',
    },
    escortChecklistGuide: {
      type: 'array',
      minItems: 4,
      maxItems: 6,
      items: { type: 'string' },
      description: '동승 안전도우미 탑승 확인 및 하차 후 잔류 인원 점검 매뉴얼',
    },
    emergencyProtocol: {
      type: 'string',
      description: '차량 지연·결원·기상 악화 시 비상 연락 및 대응 절차',
    },
    closingNote: { type: 'string', description: '맺음말' },
  },
  required: [
    'documentTitle',
    'schoolGreeting',
    'operationPeriodNote',
    'routeSummaries',
    'parentSafetyRules',
    'escortChecklistGuide',
    'emergencyProtocol',
    'closingNote',
  ],
};

/**
 * Stage 1 Maps 텍스트에서 구간 시간 구조화 추출 보조용(선택적 로컬 파싱)
 */
export const BusConfigSchema = z.object({
  schoolName: z.string().min(1),
  busCount: z.number().int().min(1).max(20),
  seatCapacity: z.number().int().min(10).max(60),
  escortSeats: z.number().int().min(0).max(5),
  targetArrivalTime: z.string().regex(/^\d{2}:\d{2}$/),
  dwellMinutesPerStop: z.number().min(0).max(15),
  trafficFactor: z.number().min(0.8).max(2.0),
  maxRideMinutes: z.number().min(15).max(120),
});
