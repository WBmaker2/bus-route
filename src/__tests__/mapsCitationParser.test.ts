import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { extractPlaceCitations } from '../services/gemini/geminiClient';
import { parseStopEstimatesFromMapsText } from '../services/gemini/busRoutePipeline';
import { MapsAttributionBlock } from '../components/MapsAttributionBlock';

describe('Google Maps place_citation 추출 및 귀속 표기 정책 검증', () => {
  it('Interactions API 응답의 annotations와 google_maps_result에서 place_citation을 중복 없이 추출한다', () => {
    const mockInteraction = {
      steps: [
        {
          type: 'google_maps_result',
          result: {
            places: [
              {
                name: 'Dongtan Station',
                url: 'https://maps.google.com/?cid=1001',
                place_id: 'places/ChIJ1001',
              },
            ],
          },
        },
        {
          type: 'model_output',
          content: [
            {
              type: 'text',
              text: 'Dongtan Station is about 18 minutes away.',
              annotations: [
                {
                  type: 'place_citation',
                  name: 'Dongtan Station',
                  url: 'https://maps.google.com/?cid=1001', // 중복 URL
                  place_id: 'places/ChIJ1001',
                },
                {
                  type: 'place_citation',
                  name: 'Dongtan Lake Park',
                  url: 'https://maps.google.com/?cid=2002',
                  place_id: 'places/ChIJ2002',
                },
              ],
            },
          ],
        },
      ],
    };

    const citations = extractPlaceCitations(mockInteraction);
    expect(citations).toHaveLength(2);
    expect(citations[0]).toMatchObject({
      name: 'Dongtan Station',
      url: 'https://maps.google.com/?cid=1001',
    });
    expect(citations[1]).toMatchObject({
      name: 'Dongtan Lake Park',
      url: 'https://maps.google.com/?cid=2002',
    });
  });

  it('MapsAttributionBlock은 translate="no" 속성의 Google Maps 고정 텍스트와 1클릭 출처 링크를 렌더링한다', () => {
    render(
      createElement(MapsAttributionBlock, {
        placeCitations: [
          { name: 'Dongtan Station', url: 'https://maps.google.com/?cid=1001' },
          { name: 'Cheonggye Park', url: 'https://maps.google.com/?cid=2002' },
        ],
        fromCache: true,
      })
    );

    const googleMapsSpan = screen.getByText('Google Maps');
    expect(googleMapsSpan.tagName.toLowerCase()).toBe('span');
    expect(googleMapsSpan).toHaveAttribute('translate', 'no');
    expect(googleMapsSpan).toHaveClass('whitespace-nowrap');

    const link1 = screen.getByRole('link', { name: 'Dongtan Station' });
    expect(link1).toHaveAttribute('href', 'https://maps.google.com/?cid=1001');
    expect(link1).toHaveAttribute('target', '_blank');
    expect(link1).toHaveAttribute('rel', 'noopener noreferrer');

    const link2 = screen.getByRole('link', { name: 'Cheonggye Park' });
    expect(link2).toHaveAttribute('href', 'https://maps.google.com/?cid=2002');
  });

  it('Stage 1 구조화 영문 라인에서 to_school_min, to_next_min, boarding_note를 정밀 파싱한다', () => {
    const rawMapsText = `
[STOP id=stop-1] to_school_min=16 | to_next_min=4 | boarding_note=Safe bus bay near Main Gate
[STOP id=stop-2] to_school_min=11 | to_next_min=5 | boarding_note=Dedicated school zone drop-off
`;
    const parsed = parseStopEstimatesFromMapsText(rawMapsText, [
      {
        id: 'stop-1',
        name: '롯데캐슬 정문',
        nameEn: 'Lotte Castle Main Gate',
        areaHint: '북측',
        areaHintEn: 'North',
        riderCount: 10,
        estimatedMinutesToSchool: 20,
        legMinutesFromPrev: 6,
        boardingNote: '기존 메모',
      },
      {
        id: 'stop-2',
        name: '한화꿈에그린',
        nameEn: 'Hanwha Forena',
        areaHint: '중앙',
        areaHintEn: 'Center',
        riderCount: 8,
        estimatedMinutesToSchool: 15,
        legMinutesFromPrev: 6,
        boardingNote: '기존 메모2',
      },
    ]);

    expect(parsed[0].minutesToSchool).toBe(16);
    expect(parsed[0].minutesToNextDefault).toBe(4);
    expect(parsed[0].safeBoardingNote).toBe('Safe bus bay near Main Gate');
    expect(parsed[1].minutesToSchool).toBe(11);
    expect(parsed[1].minutesToNextDefault).toBe(5);
  });
});
