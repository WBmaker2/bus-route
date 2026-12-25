import { expect, test } from '@playwright/test';

test.describe('BusRoute 핵심 워크플로우 E2E 검증', () => {
  test('등교/하교 전환, 혼잡계수 재계산, 정원초과/Undo, SVG 타임라인, Maps 딥링크, HWPX ZIP 다운로드', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    await page.goto('/');
    await expect(page).toHaveTitle(/BusRoute/);

    // 1. 3대 호차 카드, SVG 노선 타임라인, Google Maps 다중 경유지 경로 링크 확인
    await expect(page.getByTestId('bus-card-1')).toBeVisible();
    await expect(page.getByTestId('bus-svg-timeline-1')).toBeVisible();
    const routeLink = page.getByTestId('bus-1-maps-route-link');
    await expect(routeLink).toHaveAttribute('href', /google\.com\/maps\/dir\/\?/);

    // 2. 공식 Google Maps 귀속 표기(translate="no") 확인
    const gmSpan = page.locator('span[translate="no"]', { hasText: 'Google Maps' }).first();
    await expect(gmSpan).toBeVisible();

    // 3. 혼잡 계수 슬라이더(1.0x -> 1.2x) 조작 시 첫 정류장 탑승 시각 즉시 재계산
    const timeBefore = await page.getByTestId('stop-time-stop-1').innerText();
    await page.locator('#traffic-factor-slider').fill('1.2');
    await expect(page.getByTestId('traffic-factor-value')).toHaveText('1.2x');
    const timeAfter = await page.getByTestId('stop-time-stop-1').innerText();
    expect(timeAfter).not.toBe(timeBefore);

    // 4. 정류장 호차 이동으로 실정원(44석) 초과 경고 트리거 → Undo로 원복 확인
    const moveSelect = page.locator('select[aria-label*="호수공원 자이파밀리에 호차 변경"]');
    await moveSelect.selectOption('1');
    await expect(page.getByTestId('bus-1-overcapacity-alert')).toBeVisible();

    await page.getByTestId('undo-btn').click();
    await expect(page.getByTestId('bus-1-overcapacity-alert')).toHaveCount(0);

    // 5. 1안 vs 2안 후보안 비교 테이블 토글
    await page.getByTestId('toggle-compare-plans-btn').click();
    await expect(page.getByTestId('plan-comparison-table')).toBeVisible();

    // 6. 하교 1차 독립 세션 탭 전환 → 학교 출발 기준 정방향 시간표 표시 확인
    await page.getByTestId('session-tab-dismissal1').click();
    await expect(page.getByTestId('bus-card-1')).toContainText('학교 출발');

    // 7. 엑셀/CSV 일괄 붙여넣기 모달 열기/닫기
    await page.getByTestId('open-bulk-import-btn').click();
    await expect(page.getByTestId('bulk-stop-import-modal')).toBeVisible();
    await page.getByRole('button', { name: '취소' }).click();

    // 8. 로컬 탑승자 명단 모달(Zero-PII) 열기/닫기
    await page.getByRole('button', { name: /명단 관리/ }).click();
    await expect(page.getByTestId('local-rider-modal')).toBeVisible();
    await page.getByRole('button', { name: '확인 및 닫기' }).click();

    // 9. 탭 3 이동 → 3종 .hwpx 일괄 ZIP 다운로드 확인
    await page.getByRole('tab', { name: /학부모 안내문/ }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-zip-btn').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.zip$/);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
