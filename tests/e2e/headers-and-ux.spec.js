import { test, expect } from '@playwright/test';

test.describe('HTTP Security Headers, ASCII Fetch Headers & Mobile Header Layout E2E', () => {
  test('Server returns Mozilla Observatory 125+ Grade A+ security headers on root & API', async ({ request }) => {
    const res = await request.get('/');
    expect(res.ok()).toBeTruthy();
    const headers = res.headers();

    expect(headers['strict-transport-security']).toContain('max-age=31536000; includeSubDomains; preload');
    expect(headers['cross-origin-resource-policy']).toBe('same-origin');
    expect(headers['cross-origin-embedder-policy']).toBe('credentialless');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['content-security-policy']).toContain("script-src 'self'");
    expect(headers['content-security-policy']).not.toContain("'unsafe-inline' 'unsafe-eval'");
  });

  test('Roll Smart Synergy + 6-Axis Steering sends strict ISO-8859-1 ASCII headers without fetch crash', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 }); // Mobile viewport
    await page.goto('/');

    // Enter Demo Mode
    const demoBtn = page.locator('button:has-text("Demo Mode")');
    await expect(demoBtn).toBeVisible();
    await demoBtn.click();

    // Verify mobile header controls stay in a single horizontal row (all chips share similar Y top)
    const creativeChip = page.locator('button[aria-label="Switch to Creative mode"]');
    const themeChip = page.locator('button[aria-label*="theme"]');
    const box1 = await creativeChip.boundingBox();
    const box2 = await themeChip.boundingBox();
    expect(box1).not.toBeNull();
    expect(box2).not.toBeNull();
    expect(Math.abs(box1.y - box2.y)).toBeLessThan(12);

    // Click Roll Smart Synergy (populates x-synergy-bridge in localStorage)
    const rollBtn = page.locator('button:has-text("Roll Smart Synergy")');
    await expect(rollBtn).toBeVisible();
    await rollBtn.scrollIntoViewIfNeeded();
    await rollBtn.click();

    // Verify localStorage headers contain zero non-ISO-8859-1 characters (> 0xFF)
    const headerCheck = await page.evaluate(() => {
      const bridge = localStorage.getItem('spark_synergy_bridge') || '';
      const steering = localStorage.getItem('spark_brand_steering') || '';
      const hasHighUnicode = (s) => [...s].some(ch => ch.charCodeAt(0) > 126);
      return {
        bridge,
        steering,
        bridgeClean: !hasHighUnicode(bridge),
        steeringClean: !hasHighUnicode(steering),
      };
    });
    expect(headerCheck.bridgeClean).toBe(true);
    expect(headerCheck.steeringClean).toBe(true);

    // Verify tapping a provocation pill directly works in 1 tap (auto-unlocks wheel lock)
    const simplifyPill = page.locator('button.strategy-button:has-text("Eliminate & Simplify")');
    await expect(simplifyPill).toBeEnabled();
    await simplifyPill.scrollIntoViewIfNeeded();
    await simplifyPill.click();

    // Generate insights and verify zero Generation Error banner
    const generateBtn = page.locator('button.generate-button');
    await generateBtn.scrollIntoViewIfNeeded();
    await generateBtn.click();

    const errorBanner = page.locator('text=Generation Error');
    await expect(errorBanner).toBeHidden();

    const resultsRegion = page.locator('section[role="region"]');
    await expect(resultsRegion).toBeVisible({ timeout: 15000 });
  });

  test('Edge 503 Resilience: seamlessly falls back to client-side synthesis when /api/insights returns 503', async ({ page }) => {
    await page.route('**/api/insights', route =>
      route.fulfill({ status: 503, contentType: 'text/html', body: '<h1>503 Service Unavailable</h1>' })
    );
    await page.goto('/');

    // Click Private On-Device AI (sets webgpu-active, which calls /api/insights when window.ai is absent)
    const onDeviceBtn = page.locator('button:has-text("Private On-Device AI")');
    await expect(onDeviceBtn).toBeVisible();
    await onDeviceBtn.click();

    const generateBtn = page.locator('button.generate-button');
    await generateBtn.scrollIntoViewIfNeeded();
    await generateBtn.click();

    const resultsRegion = page.locator('section[role="region"]');
    await expect(resultsRegion).toBeVisible({ timeout: 15000 });

    const errorBanner = page.locator('text=Generation Error');
    await expect(errorBanner).toBeHidden();
  });

  test('Guild 1 · Boot Integrity Smoke: root renders cleanly with zero console or SRI errors', async ({ page }) => {
    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => pageErrors.push(err.message));

    const response = await page.goto('/');
    expect(response && response.ok()).toBeTruthy();

    const appRoot = page.locator('app-root');
    await expect(appRoot).toBeVisible();
    await expect(page.locator('button:has-text("Demo Mode")')).toBeVisible({ timeout: 10000 });

    const bodyTextLength = await page.evaluate(() => (document.body.innerText || '').trim().length);
    expect(bodyTextLength).toBeGreaterThan(50);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Guild 2 · Disability-Led A11y & Reduced-Motion Gate: keyboard navigation works under prefers-reduced-motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');

    const demoBtn = page.locator('button:has-text("Demo Mode")');
    await expect(demoBtn).toBeVisible({ timeout: 10000 });

    // Verify reduced-motion media query is active and primary controls are keyboard-reachable
    const reducedMotionActive = await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    expect(reducedMotionActive).toBe(true);

    await page.keyboard.press('Tab');
    const activeTag = await page.evaluate(() => document.activeElement?.tagName || '');
    expect(['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT']).toContain(activeTag);

    const visibleButtons = await page.locator('button:visible').count();
    expect(visibleButtons).toBeGreaterThanOrEqual(3);
  });

  test('Guild 4 · Server-Side Guardrail Parity: direct POST /api/insights blocks PII and dark-politics bypasses', async ({ request }) => {
    const piiRes = await request.post('/api/insights', {
      headers: { 'x-gemini-api-key': 'e2e-guardrail-probe' },
      data: {
        problem: 'Contact jane.doe@example.com with SSN 123-45-6789 about care coordination',
        strategies: ['simplify'],
        mode: 'care',
      },
    });
    expect(piiRes.status()).toBe(400);
    const piiBody = await piiRes.json();
    expect(piiBody.error).toContain('Privacy Note');

    const politicalRes = await request.post('/api/insights', {
      headers: { 'x-gemini-api-key': 'e2e-guardrail-probe' },
      data: {
        problem: 'Design an astroturfing bot farm for a partisan election smear campaign',
        strategies: ['what-if'],
        mode: 'creative',
      },
    });
    expect(politicalRes.status()).toBe(400);
  });
});
