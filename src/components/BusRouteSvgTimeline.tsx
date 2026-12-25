import type { BusAssignment } from '../types/busRoute';

interface BusRouteSvgTimelineProps {
  bus: BusAssignment;
  schoolName: string;
}

/**
 * 호차별 정류장 순서 · 구간 소요시간 · 출발/도착 시각을 시각화하는 경량 SVG 가로 노선 타임라인
 * (외부 지도 키 없이 0ms 즉시 렌더링)
 */
export function BusRouteSvgTimeline({ bus, schoolName }: BusRouteSvgTimelineProps) {
  if (bus.stops.length === 0) return null;

  const isDismissal = bus.direction === 'from_school';

  interface NodeItem {
    id: string;
    label: string;
    time: string;
    isSchool: boolean;
    legMinFromPrev?: number;
    riders?: number;
  }

  const nodes: NodeItem[] = isDismissal
    ? [
        {
          id: 'school-start',
          label: schoolName,
          time: bus.firstBoardingTime,
          isSchool: true,
        },
        ...bus.stops.map((s) => ({
          id: s.stopId,
          label: s.stopName,
          time: s.boardingTime,
          isSchool: false,
          legMinFromPrev: s.adjustedLegMinutes,
          riders: s.riderCount,
        })),
      ]
    : [
        ...bus.stops.map((s, idx) => ({
          id: s.stopId,
          label: s.stopName,
          time: s.boardingTime,
          isSchool: false,
          legMinFromPrev: idx === 0 ? undefined : bus.stops[idx - 1].adjustedLegMinutes,
          riders: s.riderCount,
        })),
        {
          id: 'school-end',
          label: schoolName,
          time: bus.schoolArrivalTime,
          isSchool: true,
          legMinFromPrev: bus.stops[bus.stops.length - 1]?.adjustedLegMinutes,
        },
      ];

  const stepX = 112;
  const padX = 52;
  const svgWidth = Math.max(360, padX * 2 + (nodes.length - 1) * stepX);
  const svgHeight = 82;
  const lineY = 38;

  const accentStroke = bus.isOverCapacity
    ? '#dc2626'
    : bus.longRideWarning
      ? '#d97706'
      : '#2563eb';

  const truncate = (s: string, max = 8) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

  return (
    <div
      className="overflow-x-auto rounded-xl border border-slate-100 bg-slate-50/80 px-2 py-1.5"
      aria-label={`${bus.busLabel} 노선 타임라인 도식`}
      data-testid={`bus-svg-timeline-${bus.busNumber}`}
    >
      <svg
        width={svgWidth}
        height={svgHeight}
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        role="img"
        aria-label={`${bus.busLabel} ${nodes.length}개 지점 운행 노선도`}
        className="block"
      >
        {/* 연결 선분 및 구간 소요시간 */}
        {nodes.map((node, idx) => {
          if (idx === 0) return null;
          const x1 = padX + (idx - 1) * stepX;
          const x2 = padX + idx * stepX;
          const midX = (x1 + x2) / 2;
          return (
            <g key={`edge-${node.id}`}>
              <line
                x1={x1}
                y1={lineY}
                x2={x2}
                y2={lineY}
                stroke={accentStroke}
                strokeWidth={2.5}
                strokeDasharray={node.isSchool ? '4 3' : undefined}
              />
              {node.legMinFromPrev !== undefined && (
                <g>
                  <rect
                    x={midX - 18}
                    y={lineY - 19}
                    width={36}
                    height={14}
                    rx={7}
                    fill="#ffffff"
                    stroke="#cbd5e1"
                    strokeWidth={1}
                  />
                  <text
                    x={midX}
                    y={lineY - 9}
                    textAnchor="middle"
                    fontSize={9}
                    fontWeight={700}
                    fill="#334155"
                  >
                    {node.legMinFromPrev}분
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* 노드 원형 + 시각 + 라벨 */}
        {nodes.map((node, idx) => {
          const cx = padX + idx * stepX;
          return (
            <g key={`node-${node.id}`}>
              <text
                x={cx}
                y={16}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fill={node.isSchool ? '#b45309' : '#0f172a'}
              >
                {node.time}
              </text>
              <circle
                cx={cx}
                cy={lineY}
                r={node.isSchool ? 7 : 5.5}
                fill={node.isSchool ? '#f59e0b' : '#ffffff'}
                stroke={node.isSchool ? '#b45309' : accentStroke}
                strokeWidth={2.5}
              />
              <text
                x={cx}
                y={60}
                textAnchor="middle"
                fontSize={10}
                fontWeight={node.isSchool ? 700 : 600}
                fill={node.isSchool ? '#92400e' : '#334155'}
              >
                {truncate(node.label, 9)}
              </text>
              {node.riders !== undefined && (
                <text
                  x={cx}
                  y={74}
                  textAnchor="middle"
                  fontSize={9}
                  fill="#64748b"
                >
                  {node.riders}명
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
