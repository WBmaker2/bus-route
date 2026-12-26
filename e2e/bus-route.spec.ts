import { expect, test } from '@playwright/test';

test.describe('BusRoute v3 핵심 워크플로우 E2E 검증', () => {
  test('등교/하교·커스텀차수·기상특보·좌석표·QR 학부모뷰·현장출석체크·전차수통합 ZIP', async ({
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

    // 0. API 키 오버레이 팝업, 발급 링크, 테스트 버튼, 공용 PC 미저장 체크박스 검증
    await page.getByTestId('open-api-key-modal-btn').click();
    await expect(page.getByTestId('api-key-modal')).toBeVisible();
    await expect(page.getByTestId('api-key-create-link')).toHaveAttribute(
      'href',
      'https://aistudio.google.com/apikey'
    );
    await expect(page.getByTestId('api-key-test-btn')).toBeDisabled();

    await page.getByTestId('api-key-modal-input').fill('AIzaTestKey1234567890');
    await expect(page.getByTestId('api-key-test-btn')).toBeEnabled();
    const storedBefore = await page.evaluate(() =>
      localStorage.getItem('bus_route_gemini_api_key')
    );
    expect(storedBefore).toBe('AIzaTestKey1234567890');

    // 공용 PC 저장 안 함 체크 시 localStorage에서 즉시 삭제 확인
    await page.getByTestId('shared-pc-no-save-checkbox').check();
    const storedAfter = await page.evaluate(() =>
      localStorage.getItem('bus_route_gemini_api_key')
    );
    expect(storedAfter).toBeNull();

    await page.getByTestId('api-key-modal-close-btn').click();
    await expect(page.getByTestId('open-api-key-modal-btn')).toContainText('API 키 (임시)');

    // 다시 열어 키 지우기
    await page.getByTestId('open-api-key-modal-btn').click();
    await page.getByTestId('api-key-clear-btn').click();
    await page.getByTestId('api-key-modal-close-btn').click();

    // 1. 3대 호차 카드, SVG 노선 타임라인, Google Maps 다중 경유지 경로 링크 확인
    await expect(page.getByTestId('bus-card-1')).toBeVisible();
    await expect(page.getByTestId('bus-svg-timeline-1')).toBeVisible();
    await expect(page.getByTestId('bus-1-maps-route-link')).toHaveAttribute(
      'href',
      /google\.com\/maps\/dir\/\?/
    );

    // 2. 공식 Google Maps 귀속 표기(translate="no") 확인
    await expect(
      page.locator('span[translate="no"]', { hasText: 'Google Maps' }).first()
    ).toBeVisible();

    // 3. 기상특보 1클릭 폭설 모드(1.4x) 토글 → 첫 정류장 탑승 시각 즉시 재계산
    const timeBefore = await page.getByTestId('stop-time-stop-1').innerText();
    await page.getByTestId('weather-btn-heavy_snow').click();
    await expect(page.getByTestId('traffic-factor-value')).toHaveText('1.4x');
    await expect(page.getByTestId('stop-time-stop-1')).not.toHaveText(timeBefore);

    // 4. 정류장 호차 이동으로 실정원(44석) 초과 경고 → Undo로 원복 확인
    const moveSelect = page.locator('select[aria-label*="호수공원 자이파밀리에 호차 변경"]');
    await moveSelect.selectOption('1');
    await expect(page.getByTestId('bus-1-overcapacity-alert')).toBeVisible();
    await page.getByTestId('undo-btn').click();
    await expect(page.getByTestId('bus-1-overcapacity-alert')).toHaveCount(0);

    // 5. 좌석 배치도 모달 열기/닫기 확인
    await page.getByTestId('open-seat-map-btn').click();
    await expect(page.getByTestId('seat-map-modal')).toBeVisible();
    await page.getByTestId('seat-map-modal').getByRole('button', { name: '닫기', exact: true }).click();

    // 6. 학부모 QR 공유 모달에서 SVG QR 및 익명 링크 추출 → 읽기 전용 학부모 뷰 확인
    await page.getByTestId('open-qr-share-btn').click();
    await expect(page.getByTestId('parent-qr-share-modal')).toBeVisible();
    const shareHref = await page
      .getByTestId('preview-parent-view-link')
      .getAttribute('href');
    expect(shareHref).toContain('#view=');
    await page
      .getByTestId('parent-qr-share-modal')
      .getByRole('button', { name: '닫기', exact: true })
      .click();

    // 7. 커스텀 차수(월·수·금 방과후) 추가 확인
    await page.getByTestId('open-add-session-btn').click();
    await page.getByTestId('custom-session-label-input').fill('방과후 월수금');
    await page.getByTestId('confirm-add-session-btn').click();
    await expect(page.getByRole('tab', { name: /방과후 월수금/ })).toBeVisible();

    // 8. 현장 출석 체크 탭(PWA) 및 디지털 하차확인장치 확인
    await page.getByRole('tab', { name: /현장 출석 체크/ }).click();
    await expect(page.getByTestId('field-attendance-tab')).toBeVisible();
    await page.getByTestId('confirm-empty-bus-btn').click();
    await expect(page.getByTestId('confirm-empty-bus-btn')).toContainText('확인 완료');

    // 9. 탭 3(공문서) 이동 → 전 차수 통합 패키지 ZIP 다운로드 확인
    await page.getByRole('tab', { name: /안내문·공문서/ }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-integrated-zip-btn').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/전차수통합.*\.zip$/);

    // 10. 학부모 익명 QR 공유 링크 직접 진입 시 읽기 전용 모바일 화면 렌더링 확인
    await page.goto(shareHref!);
    await expect(page.getByTestId('parent-readonly-view')).toBeVisible();
    await expect(page.getByTestId('parent-readonly-view')).toContainText('통학차량 시간표 안내');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
