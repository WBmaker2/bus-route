import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { extractPlaceCitations } from '../services/gemini/geminiClient';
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
});
