import type {
  BusConfig,
  BusRoutePlan,
  LocalRiderMap,
} from '../../../types/busRoute';
import { buildBusSeatMap, type SeatSlot } from '../../verifier/seatAllocator';
import { buildParagraph, buildTable, wrapSectionDocument, type TableCellSpec } from './xmlUtils';

function formatSeatCellText(slot?: SeatSlot): string {
  if (!slot) return '';
  if (slot.role === 'escort') {
    return `[${slot.seatCode}]\n★ ${slot.studentName || '안전도우미석'}`;
  }
  if (slot.role === 'empty') {
    return `[${slot.seatCode}]\n(빈 좌석)`;
  }
  const careMark =
    slot.careTags && slot.careTags.length > 0 ? ' [배려]' : '';
  const sibMark = slot.siblingGroup ? ` (${slot.siblingGroup})` : '';
  return `[${slot.seatCode}] ${slot.studentName}${careMark}${sibMark}\n${slot.gradeClass || ''} ${slot.stopName || ''}`;
}

export function buildSeatMapSectionXml(params: {
  config: BusConfig;
  plan: BusRoutePlan;
  localRiderMap: LocalRiderMap;
  sessionLabel?: string;
}): { sectionXml: string; previewText: string } {
  const { config, plan, localRiderMap, sessionLabel = '등교' } = params;
  const blocks: string[] = [];
  const previewLines: string[] = [];

  plan.buses.forEach((bus, busIdx) => {
    const seatMap = buildBusSeatMap(bus, localRiderMap);
    const title = `[${bus.busLabel} · ${sessionLabel}] 호차별 좌석 배치도 (${bus.seatCapacity}인승 · ${seatMap.layoutType})`;
    previewLines.push(title);

    blocks.push(
      buildParagraph(title, {
        paraPrIDRef: 1,
        charPrIDRef: 1,
        pageBreak: busIdx > 0,
      })
    );
    blocks.push(
      buildParagraph(
        `${config.schoolName} | 차량번호: ${bus.plateNumber || '-'} | 운전원: ${bus.driverName || '-'} | 동승 안전도우미: ${bus.escortName || '-'} | 배정: ${seatMap.assignedStudentCount}명 / 실정원 ${bus.effectiveCapacity}석`,
        { paraPrIDRef: 1, charPrIDRef: 5 }
      )
    );
    blocks.push(
      buildParagraph('▲ 차량 앞쪽 (운전석 · 출입문) — 멀미/저학년 앞좌석 우선 배정 · 1열 우측 안전도우미 지정석', {
        paraPrIDRef: 1,
        charPrIDRef: 3,
      })
    );

    const isMini = seatMap.layoutType === '2+1';
    const headerRow: TableCellSpec[] = isMini
      ? [
          { text: '열', isHeader: true, align: 'center' },
          { text: '좌측 창가 (A)', isHeader: true, align: 'center' },
          { text: '좌측 복도 (B)', isHeader: true, align: 'center' },
          { text: '복도', isHeader: true, align: 'center' },
          { text: '우측 단독 (C)', isHeader: true, align: 'center' },
        ]
      : [
          { text: '열', isHeader: true, align: 'center' },
          { text: '좌측 창가 (A)', isHeader: true, align: 'center' },
          { text: '좌측 복도 (B)', isHeader: true, align: 'center' },
          { text: '복도', isHeader: true, align: 'center' },
          { text: '우측 복도 (C)', isHeader: true, align: 'center' },
          { text: '우측 창가 (D)', isHeader: true, align: 'center' },
        ];

    const rows: TableCellSpec[][] = [headerRow];

    for (const row of seatMap.rows) {
      if (row.rear) {
        const rearCells: TableCellSpec[] = [
          { text: `${row.rowNumber}열\n(후열)`, isHeader: true, align: 'center' },
          ...row.rear.map(
            (slot): TableCellSpec => ({
              text: formatSeatCellText(slot),
              align: 'center',
              borderFillIDRef: slot.role === 'escort' ? 5 : 3,
              charPrIDRef: slot.role === 'escort' ? 3 : 4,
            })
          ),
        ];
        // 열 개수를 표 컬럼 수에 맞춤
        while (rearCells.length < headerRow.length) {
          rearCells.push({ text: '', align: 'center' });
        }
        rows.push(rearCells.slice(0, headerRow.length));
      } else if (isMini) {
        rows.push([
          { text: `${row.rowNumber}열`, isHeader: true, align: 'center' },
          { text: formatSeatCellText(row.left[0]), align: 'center' },
          { text: formatSeatCellText(row.left[1]), align: 'center' },
          { text: '｜', align: 'center', borderFillIDRef: 2 },
          {
            text: formatSeatCellText(row.right[0]),
            align: 'center',
            borderFillIDRef: row.right[0]?.role === 'escort' ? 5 : 3,
          },
        ]);
      } else {
        rows.push([
          { text: `${row.rowNumber}열`, isHeader: true, align: 'center' },
          { text: formatSeatCellText(row.left[0]), align: 'center' },
          { text: formatSeatCellText(row.left[1]), align: 'center' },
          { text: '｜', align: 'center', borderFillIDRef: 2 },
          {
            text: formatSeatCellText(row.right[0]),
            align: 'center',
            borderFillIDRef: row.right[0]?.role === 'escort' ? 5 : 3,
          },
          {
            text: formatSeatCellText(row.right[1]),
            align: 'center',
            borderFillIDRef: row.right[1]?.role === 'escort' ? 5 : 3,
          },
        ]);
      }
    }

    blocks.push(
      buildTable({
        colWidths: isMini ? [8, 28, 28, 8, 28] : [7, 22, 22, 5, 22, 22],
        rows,
        tableId: 4000 + busIdx,
      })
    );

    blocks.push(
      buildParagraph(
        '※ [배려] 표기 학생은 멀미·저학년·앞좌석 우선 배정 대상입니다. 주행 중 전 좌석 안전벨트 착용을 확인하세요.',
        { paraPrIDRef: 0, charPrIDRef: 5 }
      )
    );
  });

  return {
    sectionXml: wrapSectionDocument(blocks.join('\n')),
    previewText: previewLines.join('\n'),
  };
}
