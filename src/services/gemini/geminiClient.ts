import { GoogleGenAI } from '@google/genai';
import type { PlaceCitation } from '../../types/busRoute';

export const GEMINI_MODEL = 'gemini-3.5-flash-lite';

export function createGeminiClient(apiKey: string): GoogleGenAI {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    throw new Error('Google AI Studio API 키를 먼저 입력해주세요.');
  }
  return new GoogleGenAI({ apiKey: trimmed });
}

interface RawAnnotation {
  type?: string;
  name?: string;
  title?: string;
  url?: string;
  uri?: string;
  place_id?: string;
  review_snippets?: Array<{ title?: string; text?: string; url?: string } | string>;
}

interface RawContentItem {
  type?: string;
  text?: string;
  annotations?: RawAnnotation[];
}

interface RawStep {
  type?: string;
  content?: RawContentItem[];
  result?: unknown;
  arguments?: { code?: string };
}

export interface InteractionLike {
  id?: string;
  output_text?: string | null;
  steps?: RawStep[];
  outputs?: RawContentItem[];
}

/**
 * Interactions API 응답에서 최종 텍스트를 안전하게 추출
 */
export function extractInteractionText(response: InteractionLike): string {
  if (typeof response.output_text === 'string' && response.output_text.trim().length > 0) {
    return response.output_text.trim();
  }

  const chunks: string[] = [];
  if (Array.isArray(response.steps)) {
    for (const step of response.steps) {
      if (step.type === 'model_output' && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (item.type === 'text' && typeof item.text === 'string') {
            chunks.push(item.text);
          }
        }
      }
    }
  }

  if (chunks.length === 0 && Array.isArray(response.outputs)) {
    for (const item of response.outputs) {
      if (item.type === 'text' && typeof item.text === 'string') {
        chunks.push(item.text);
      }
    }
  }

  return chunks.join('\n').trim();
}

/**
 * Interactions API 응답에서 Google Maps `place_citation` 및 place 결과를 모두 추출
 * (URL 기준 중복 제거, 유효 http(s) URL만 유지)
 */
export function extractPlaceCitations(response: InteractionLike): PlaceCitation[] {
  const citationMap = new Map<string, PlaceCitation>();

  const pushCitation = (candidate: {
    name?: string;
    url?: string;
    placeId?: string;
    reviewSnippets?: string[];
  }) => {
    const rawUrl = candidate.url?.trim();
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return;

    const cleanName = (candidate.name || 'Google Maps Place').trim();
    if (!citationMap.has(rawUrl)) {
      citationMap.set(rawUrl, {
        name: cleanName,
        url: rawUrl,
        placeId: candidate.placeId,
        reviewSnippets: candidate.reviewSnippets?.length ? candidate.reviewSnippets : undefined,
      });
    }
  };

  const inspectAnnotations = (annotations?: RawAnnotation[]) => {
    if (!Array.isArray(annotations)) return;
    for (const ann of annotations) {
      if (ann.type === 'place_citation' || ann.place_id) {
        const snippets = Array.isArray(ann.review_snippets)
          ? ann.review_snippets
              .map((s) => (typeof s === 'string' ? s : s.text || s.title || ''))
              .filter(Boolean)
          : undefined;
        pushCitation({
          name: ann.name || ann.title,
          url: ann.url || ann.uri,
          placeId: ann.place_id,
          reviewSnippets: snippets,
        });
      }
    }
  };

  if (Array.isArray(response.steps)) {
    for (const step of response.steps) {
      if (Array.isArray(step.content)) {
        for (const item of step.content) {
          inspectAnnotations(item.annotations);
        }
      }
      // google_maps_result step에 배열 형태로 places가 포함되는 경우도 방어적으로 추출
      if (step.type === 'google_maps_result' && step.result) {
        const res = step.result as Record<string, unknown> | Array<Record<string, unknown>>;
        const list = Array.isArray(res)
          ? res
          : Array.isArray((res as Record<string, unknown>).places)
            ? ((res as Record<string, unknown>).places as Array<Record<string, unknown>>)
            : [];
        for (const place of list) {
          pushCitation({
            name: typeof place.name === 'string' ? place.name : typeof place.title === 'string' ? place.title : undefined,
            url: typeof place.url === 'string' ? place.url : typeof place.uri === 'string' ? place.uri : undefined,
            placeId: typeof place.place_id === 'string' ? place.place_id : undefined,
          });
        }
      }
    }
  }

  if (Array.isArray(response.outputs)) {
    for (const item of response.outputs) {
      inspectAnnotations(item.annotations);
    }
  }

  return Array.from(citationMap.values());
}

/**
 * Code Execution 실행 로그(Python 코드 + 표준출력) 추출
 */
export function extractCodeExecutionLog(response: InteractionLike): string | undefined {
  if (!Array.isArray(response.steps)) return undefined;
  const logs: string[] = [];

  for (const step of response.steps) {
    if (step.type === 'code_execution_call' && step.arguments?.code) {
      logs.push(`# Python Code Execution\n${step.arguments.code}`);
    } else if (step.type === 'code_execution_result') {
      const out =
        typeof step.result === 'string'
          ? step.result
          : JSON.stringify(step.result ?? '', null, 2);
      if (out.trim()) {
        logs.push(`# Output\n${out}`);
      }
    }
  }

  return logs.length > 0 ? logs.join('\n\n') : undefined;
}
