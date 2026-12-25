import type {
  BusAssignment,
  BusRoutePlan,
  LocalRiderMap,
  LocalRiderRecord,
  RiderCareTag,
} from '../../types/busRoute';

export interface SeatSlot {
  seatCode: string; // 예: "1A", "1B", "1C", "1D"
  row: number;
  side: 'left' | 'right' | 'rear';
  role: 'escort' | 'student' | 'empty';
  studentName?: string;
  gradeClass?: string;
  stopName?: string;
  careTags?: RiderCareTag[];
  siblingGroup?: string;
}

export interface BusSeatMap {
  busNumber: number;
  busLabel: string;
  seatCapacity: number;
  layoutType: '2+2' | '2+1';
  rows: Array<{
    rowNumber: number;
    left: SeatSlot[];
    right: SeatSlot[];
    rear?: SeatSlot[];
  }>;
  assignedStudentCount: number;
  unassignedOverflowCount: number;
}

export interface SiblingSplitWarning {
  siblingGroup: string;
  members: Array<{ studentName: string; busLabel: string; stopName: string }>;
  message: string;
}

function parseGradeNumber(gradeClass?: string): number {
  const m = /^(\d+)/.exec((gradeClass || '').trim());
  return m ? Number(m[1]) : 9;
}

/**
 * 형제·자매 동승 그룹(`siblingGroup`)이 서로 다른 호차로 갈라졌는지 검사
 */
export function checkSiblingSplits(
  plan: BusRoutePlan,
  localRiderMap: LocalRiderMap
): SiblingSplitWarning[] {
  const groups = new Map<
    string,
    Array<{ studentName: string; busNumber: number; busLabel: string; stopName: string }>
  >();

  for (const bus of plan.buses) {
    for (const stop of bus.stops) {
      const riders = localRiderMap[stop.stopId] ?? [];
      for (const r of riders) {
        const key = r.siblingGroup?.trim();
        if (!key) continue;
        const arr = groups.get(key) ?? [];
        arr.push({
          studentName: r.studentName,
          busNumber: bus.busNumber,
          busLabel: bus.busLabel,
          stopName: stop.stopName,
        });
        groups.set(key, arr);
      }
    }
  }

  const warnings: SiblingSplitWarning[] = [];
  for (const [siblingGroup, members] of groups.entries()) {
    const distinctBuses = new Set(members.map((m) => m.busNumber));
    if (distinctBuses.size > 1) {
      warnings.push({
        siblingGroup,
        members: members.map(({ studentName, busLabel, stopName }) => ({
          studentName,
          busLabel,
          stopName,
        })),
        message: `형제·자매 그룹 "${siblingGroup}"이 여러 호차(${Array.from(
          new Set(members.map((m) => m.busLabel))
        ).join(', ')})로 분리 배정되었습니다.`,
      });
    }
  }
  return warnings;
}

/**
 * 호차별 좌석 배치도 자동 생성 (100% 브라우저 로컬 연산, Zero-PII)
 * - 1열 우측(출입구 앞) 좌석은 동승 안전도우미 지정석으로 우선 예약
 * - 멀미(`motion_sickness`), 앞좌석 배려(`front_seat`), 휠체어 보조(`wheelchair_assist`), 1~2학년 저학년을 앞열 우선 배정
 * - 같은 `siblingGroup` 학생은 연속 슬롯(같은 행 인접 좌석)에 우선 배치
 */
export function buildBusSeatMap(
  bus: BusAssignment,
  localRiderMap: LocalRiderMap
): BusSeatMap {
  const isMiniBus = bus.seatCapacity <= 29;
  const layoutType: '2+2' | '2+1' = isMiniBus ? '2+1' : '2+2';

  // 이 호차에 배정된 로컬 학생 목록 + 미등록 익명 슬롯 결합
  interface RiderEntry {
    studentName: string;
    gradeClass: string;
    stopName: string;
    careTags: RiderCareTag[];
    siblingGroup?: string;
    priority: number;
  }

  const allEntries: RiderEntry[] = [];
  for (const stop of bus.stops) {
    const localList: LocalRiderRecord[] = localRiderMap[stop.stopId] ?? [];
    const total = Math.max(localList.length, stop.riderCount);

    for (let i = 0; i < total; i++) {
      const rec = localList[i];
      if (rec) {
        const tags = rec.careTags ?? [];
        const grade = parseGradeNumber(rec.gradeClass);
        const hasFrontCare =
          tags.includes('motion_sickness') ||
          tags.includes('front_seat') ||
          tags.includes('wheelchair_assist');
        // 우선순위 낮을수록 앞좌석
        const priority = hasFrontCare ? 1 : grade <= 2 ? 2 : 3;
        allEntries.push({
          studentName: rec.studentName,
          gradeClass: rec.gradeClass || '-',
          stopName: stop.stopName,
          careTags: tags,
          siblingGroup: rec.siblingGroup?.trim() || undefined,
          priority,
        });
      } else {
        allEntries.push({
          studentName: `(미등록 #${i + 1})`,
          gradeClass: '-',
          stopName: stop.stopName,
          careTags: [],
          priority: 4,
        });
      }
    }
  }

  // 형제 그룹은 그룹 내 최고 우선순위(최소값)로 묶어 인접하게 정렬
  const groupMinPriority = new Map<string, number>();
  for (const e of allEntries) {
    if (e.siblingGroup) {
      const cur = groupMinPriority.get(e.siblingGroup) ?? 99;
      groupMinPriority.set(e.siblingGroup, Math.min(cur, e.priority));
    }
  }

  allEntries.sort((a, b) => {
    const pa = a.siblingGroup ? (groupMinPriority.get(a.siblingGroup) ?? a.priority) : a.priority;
    const pb = b.siblingGroup ? (groupMinPriority.get(b.siblingGroup) ?? b.priority) : b.priority;
    if (pa !== pb) return pa - pb;
    if (a.siblingGroup && b.siblingGroup && a.siblingGroup !== b.siblingGroup) {
      return a.siblingGroup.localeCompare(b.siblingGroup);
    }
    return a.priority - b.priority;
  });

  // 좌석 뼈대 생성
  const leftPerRow = 2;
  const rightPerRow = isMiniBus ? 1 : 2;
  const perRegularRow = leftPerRow + rightPerRow;
  const rearCount = isMiniBus ? 4 : 5;
  const regularSeatsTarget = Math.max(perRegularRow, bus.seatCapacity - rearCount);
  const regularRowCount = Math.ceil(regularSeatsTarget / perRegularRow);

  const flatSlots: SeatSlot[] = [];
  const rows: BusSeatMap['rows'] = [];

  for (let r = 1; r <= regularRowCount; r++) {
    const left: SeatSlot[] = [];
    const right: SeatSlot[] = [];
    const leftCodes = ['A', 'B'];
    const rightCodes = isMiniBus ? ['C'] : ['C', 'D'];

    for (let c = 0; c < leftPerRow; c++) {
      const slot: SeatSlot = {
        seatCode: `${r}${leftCodes[c]}`,
        row: r,
        side: 'left',
        role: 'empty',
      };
      left.push(slot);
      flatSlots.push(slot);
    }
    for (let c = 0; c < rightPerRow; c++) {
      const slot: SeatSlot = {
        seatCode: `${r}${rightCodes[c]}`,
        row: r,
        side: 'right',
        role: 'empty',
      };
      right.push(slot);
      flatSlots.push(slot);
    }
    rows.push({ rowNumber: r, left, right });
  }

  // 맨 뒷열 (4석 또는 5석)
  const rearRowNum = regularRowCount + 1;
  const rearLetters = ['A', 'B', 'C', 'D', 'E'].slice(0, rearCount);
  const rear: SeatSlot[] = rearLetters.map((ltr) => {
    const slot: SeatSlot = {
      seatCode: `${rearRowNum}${ltr}`,
      row: rearRowNum,
      side: 'rear',
      role: 'empty',
    };
    flatSlots.push(slot);
    return slot;
  });
  rows.push({ rowNumber: rearRowNum, left: [], right: [], rear });

  // 1) 동승 안전도우미 좌석 예약 (출입구 방향 1열 우측부터)
  let escortRemaining = bus.escortSeats;
  for (const row of rows) {
    for (const slot of row.right) {
      if (escortRemaining > 0 && slot.role === 'empty') {
        slot.role = 'escort';
        slot.studentName = bus.escortName ? `동승:${bus.escortName}` : '안전도우미석';
        escortRemaining -= 1;
      }
    }
  }
  // 남은 동승자석이 있으면 일반 앞열에서 예약
  for (const slot of flatSlots) {
    if (escortRemaining > 0 && slot.role === 'empty') {
      slot.role = 'escort';
      slot.studentName = '동승교사석';
      escortRemaining -= 1;
    }
  }

  // 2) 학생 앞열부터 순차 배정 (실정원 한도 내)
  let entryIdx = 0;
  for (const slot of flatSlots) {
    if (slot.role !== 'empty') continue;
    if (entryIdx >= allEntries.length) break;
    const entry = allEntries[entryIdx++];
    slot.role = 'student';
    slot.studentName = entry.studentName;
    slot.gradeClass = entry.gradeClass;
    slot.stopName = entry.stopName;
    slot.careTags = entry.careTags;
    slot.siblingGroup = entry.siblingGroup;
  }

  return {
    busNumber: bus.busNumber,
    busLabel: bus.busLabel,
    seatCapacity: bus.seatCapacity,
    layoutType,
    rows,
    assignedStudentCount: entryIdx,
    unassignedOverflowCount: Math.max(0, allEntries.length - entryIdx),
  };
}
