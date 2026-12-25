import Papa from 'papaparse';
import type { BusConfig, BusRoutePlan, LocalRiderMap, LocalRiderRecord } from '../../types/busRoute';

export interface RiderCsvRow {
  호차: string;
  정류장순번: number;
  정류장명: string;
  탑승시각: string;
  출발시각: string;
  학년반: string;
  학생성명: string;
  보호자연락처: string;
  비고: string;
  학교도착시각: string;
}

/**
 * 브라우저 로컬 LocalRiderMap 실명을 확정된 호차별 시간표와 결합해 CSV 생성
 */
export function buildRiderCsvString(params: {
  config: BusConfig;
  plan: BusRoutePlan;
  localRiderMap: LocalRiderMap;
}): string {
  const { config, plan, localRiderMap } = params;
  const rows: RiderCsvRow[] = [];

  for (const bus of plan.buses) {
    bus.stops.forEach((stop, stopIdx) => {
      const localRiders = localRiderMap[stop.stopId] ?? [];
      const totalRows = Math.max(localRiders.length, stop.riderCount);

      for (let i = 0; i < totalRows; i++) {
        const rider = localRiders[i];
        rows.push({
          호차: bus.busLabel,
          정류장순번: stopIdx + 1,
          정류장명: stop.stopName,
          탑승시각: stop.boardingTime,
          출발시각: stop.departureTime,
          학년반: rider?.gradeClass || '',
          학생성명: rider?.studentName || `(미등록 학생 #${i + 1})`,
          보호자연락처: rider?.guardianPhone || '',
          비고: rider?.memo || stop.boardingNote || '',
          학교도착시각: config.targetArrivalTime,
        });
      }
    });
  }

  return Papa.unparse(rows, {
    quotes: false,
    newline: '\r\n',
  });
}

/**
 * CSV 파일에서 로컬 학생 명단 파싱 (정류장명으로 stopId 자동 매핑)
 * 지원 컬럼: 정류장명(stopName), 학생성명(studentName), 학년반(gradeClass), 보호자연락처(guardianPhone), 비고(memo)
 */
export function parseLocalRidersFromCsv(
  csvText: string,
  stopNameToId: Map<string, string>
): { imported: LocalRiderRecord[]; skippedCount: number } {
  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
  });

  const imported: LocalRiderRecord[] = [];
  let skippedCount = 0;

  parsed.data.forEach((row, idx) => {
    const rawStop = (
      row['정류장명'] ||
      row['정류장'] ||
      row['stopName'] ||
      row['stop'] ||
      ''
    ).trim();
    const studentName = (
      row['학생성명'] ||
      row['성명'] ||
      row['이름'] ||
      row['studentName'] ||
      ''
    ).trim();
    const gradeClass = (row['학년반'] || row['학년/반'] || row['gradeClass'] || '').trim();
    const guardianPhone = (
      row['보호자연락처'] ||
      row['연락처'] ||
      row['전화번호'] ||
      row['guardianPhone'] ||
      ''
    ).trim();
    const memo = (row['비고'] || row['메모'] || row['memo'] || '').trim();

    if (!rawStop || !studentName) {
      skippedCount += 1;
      return;
    }

    // 정확 일치 또는 부분 포함으로 정류장 매칭
    let matchedStopId = stopNameToId.get(rawStop);
    if (!matchedStopId) {
      for (const [name, id] of stopNameToId.entries()) {
        if (name.includes(rawStop) || rawStop.includes(name)) {
          matchedStopId = id;
          break;
        }
      }
    }

    if (!matchedStopId) {
      skippedCount += 1;
      return;
    }

    imported.push({
      id: `csv-${Date.now()}-${idx}`,
      stopId: matchedStopId,
      studentName,
      gradeClass,
      guardianPhone,
      memo: memo || undefined,
    });
  });

  return { imported, skippedCount };
}
