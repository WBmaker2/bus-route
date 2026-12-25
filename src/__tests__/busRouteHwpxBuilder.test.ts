import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { ROUTE_PRESETS } from '../data/samplePresets';
import { generateLocalCandidatePlans } from '../services/verifier/routeVerifier';
import { buildDefaultParentNotice } from '../services/gemini/busRoutePipeline';
import {
  buildBusRouteBundleZip,
  HWPX_MIMETYPE,
} from '../services/export/busRouteHwpxBuilder';

/**
 * ZIP 로컬 파일 헤더(offset 0)를 직접 검사하여
 * 첫 번째 엔트리가 mimetype이고 compression method가 0(STORE)인지 검증한다.
 */
function assertMimetypeFirstAndStored(zipBytes: Uint8Array) {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  // PK\x03\x04 local file header signature
  expect(view.getUint32(0, true)).toBe(0x04034b50);
  // compression method at byte offset 8 (0 = STORE)
  const compressionMethod = view.getUint16(8, true);
  expect(compressionMethod).toBe(0);
  // filename length at offset 26
  const fileNameLen = view.getUint16(26, true);
  const fileName = new TextDecoder().decode(zipBytes.slice(30, 30 + fileNameLen));
  expect(fileName).toBe('mimetype');
}

function assertValidXml(xmlString: string) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  expect(parseError).toBeNull();
}

describe('busRouteHwpxBuilder OWPML 3종 .hwpx 및 일괄 ZIP 검증', () => {
  it('3종 .hwpx와 일괄 ZIP을 생성하며, 각 .hwpx는 mimetype 무압축 최우선 배치와 유효한 XML을 만족한다', async () => {
    const preset = ROUTE_PRESETS[0];
    // XML 특수문자 이스케이프 검증을 위해 특수문자 포함 학교명 사용
    const config = {
      ...preset.config,
      schoolName: '한빛초 <통학&안전>',
      vehicles: [
        {
          busNumber: 1,
          label: '1호차',
          seatCapacity: 45,
          escortSeats: 1,
          plateNumber: '72어1234',
          driverName: '김운전',
          escortName: '박도우미',
        },
        { busNumber: 2, label: '2호차', seatCapacity: 45, escortSeats: 1 },
        { busNumber: 3, label: '3호차', seatCapacity: 45, escortSeats: 1 },
      ],
    };
    const plans = generateLocalCandidatePlans(preset.stops, config, {});
    const plan = plans[0];
    const notice = buildDefaultParentNotice(config, plan);

    const bundle = await buildBusRouteBundleZip({
      config,
      plan,
      notice,
      localRiderMap: preset.sampleLocalRiders,
      citations: preset.sampleCitations,
    });

    // 1. 각 .hwpx 바이너리의 mimetype STORE 최우선 검증
    for (const hwpxBytes of [
      bundle.timetableBytes,
      bundle.noticeBytes,
      bundle.checklistBytes,
    ]) {
      assertMimetypeFirstAndStored(hwpxBytes);

      const hwpxZip = await JSZip.loadAsync(hwpxBytes);
      const mimetypeText = await hwpxZip.file('mimetype')?.async('string');
      expect(mimetypeText).toBe(HWPX_MIMETYPE);

      const requiredFiles = [
        'version.xml',
        'settings.xml',
        'META-INF/container.xml',
        'META-INF/manifest.xml',
        'Contents/content.hpf',
        'Contents/header.xml',
        'Contents/section0.xml',
        'Preview/PrvText.txt',
      ];
      for (const path of requiredFiles) {
        expect(hwpxZip.file(path)).not.toBeNull();
      }

      // XML 파싱 에러 0건 검증
      for (const xmlPath of [
        'version.xml',
        'META-INF/container.xml',
        'Contents/content.hpf',
        'Contents/header.xml',
        'Contents/section0.xml',
      ]) {
        const xmlText = await hwpxZip.file(xmlPath)!.async('string');
        assertValidXml(xmlText);
      }
    }

    // 2. 동승자 체크리스트에 브라우저 로컬 실명 재결합 및 월~금 체크 칸, 호차별 페이지 나눔 확인
    const checklistZip = await JSZip.loadAsync(bundle.checklistBytes);
    const checklistSection = await checklistZip
      .file('Contents/section0.xml')!
      .async('string');
    expect(checklistSection).toContain('김민준');
    expect(checklistSection).toContain('010-1234-0001');
    expect(checklistSection).toContain('72어1234');
    expect(checklistSection).toContain('김운전');
    expect(checklistSection).toContain('박도우미');
    expect(checklistSection).toContain('하차확인장치');
    expect(checklistSection).toContain('pageBreak="1"');
    expect(checklistSection).toContain('□');
    expect(checklistSection).toContain('&lt;통학&amp;안전&gt;');

    // 3. 일괄 ZIP 내 6개 파일(5종 hwpx + csv) 포함 확인
    const outerZip = await JSZip.loadAsync(bundle.bundleZipBytes);
    expect(outerZip.file('1_호차별_운행시간표.hwpx')).not.toBeNull();
    expect(outerZip.file('2_통학버스_가정통신문.hwpx')).not.toBeNull();
    expect(outerZip.file('3_동승안전도우미_탑승체크리스트.hwpx')).not.toBeNull();
    expect(outerZip.file('4_호차별_좌석배치도.hwpx')).not.toBeNull();
    expect(outerZip.file('5_어린이통학버스_안전점검표.hwpx')).not.toBeNull();
    expect(outerZip.file('6_호차별_탑승명단.csv')).not.toBeNull();

    const csvInside = await outerZip.file('6_호차별_탑승명단.csv')!.async('string');
    expect(csvInside).toContain('김민준');
    expect(csvInside).toContain('1호차');
  });
});
