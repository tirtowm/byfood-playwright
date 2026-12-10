import { expect, test } from '@playwright/test';

const pdpPath = process.env.PDP_PATH ?? '/experiences/the-ultimate-osaka-night-tour-254';

async function openPdp(page: import('@playwright/test').Page) {
  const response = await page.goto(pdpPath);
  const title = await page.title();
  if (response?.status() === 403 || /just a moment/i.test(title)) {
    test.skip(true, 'Test environment is presenting a Cloudflare verification page (HTTP 403).');
  }
  await expect(page).toHaveURL(/\/experiences\/the-ultimate-osaka-night-tour-254/);
}

test.describe('PDP scenarios', () => {
  test('BF-01 product identity and content sections', async ({ page }) => {
    await openPdp(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Osaka Night Tour/i);
    for (const section of ['Highlights', 'Dietary info', 'Meeting point', 'Cancellation policy']) {
      await expect(page.getByText(section, { exact: false }).first()).toBeVisible();
    }
  });

  test('BF-02 photos and expanded product details', async ({ page }) => {
    await openPdp(page);
    await expect(page.getByText('Show all photos').nth(1)).toBeVisible();
    await page.getByText('Show all photos').nth(1).click();
    await expect(page.getByText(/photos by host/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /close/i })).toBeVisible();
  });

  test('BF-03.1 wishlist prompts for sign-in and share exposes copy link', async ({ page, context }) => {
    await openPdp(page);
    await page.locator('div').filter({ hasText: /^Add to Wishlist$/ }).nth(1).click();
    await expect(page.getByText('Login or Sign Up')).toBeVisible();
    await page.getByRole('img', { name: 'Close icon' }).click();
    await page.locator('div').filter({ hasText: /^Share$/ }).nth(2).click();
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await expect(page.locator('div').filter({ hasText: /^Copy Link$/ }).nth(1)).toBeVisible();
    await page.locator('div').filter({ hasText: /^Copy Link$/ }).nth(1).click();
    await expect.poll(() =>
      page.evaluate(() => navigator.clipboard.readText())
      ).toContain('https://test.byfood.com/experiences/the-ultimate-osaka-night-tour-254');
    await page.waitForTimeout(2000); // wait 2 seconds    
    await expect(page.getByText('Link Copied')).toBeVisible();
  });
  
  test('BF-03.2 share Facebook', async ({ page }) => {
    const popupPromise = page.waitForEvent("popup");
    await openPdp(page);
    await page.locator('div').filter({ hasText: /^Share$/ }).nth(2).click();
    await page.locator('div').filter({ hasText: /^Facebook$/ }).nth(1).click();
      const popup = await popupPromise;
      await expect(popup).toHaveURL(/facebook\.com/);
    // await page.waitForTimeout(20000); 
  });

  test('BF-03.3 share X', async ({ page }) => {
    const popupPromise = page.waitForEvent("popup");
    await openPdp(page);
    await page.locator('div').filter({ hasText: /^Share$/ }).nth(2).click();
    await page.getByText('X (formerly Twitter)').click();
      const popup = await popupPromise;
      await expect(popup).toHaveURL(/x\.com/);
    // await page.waitForTimeout(20000); 
  });

  test('BF-03.4 share Pinterest', async ({ page }) => {
    const popupPromise = page.waitForEvent("popup");
    await openPdp(page);
    await page.locator('div').filter({ hasText: /^Share$/ }).nth(2).click();
    await page.getByText('Pinterest').click();
      const popup = await popupPromise;
      await expect(popup).toHaveURL(/pinterest\.com/);
    // await page.waitForTimeout(20000); 
  });

  test('BF-03.5 share Reddit', async ({ page }) => {
    const popupPromise = page.waitForEvent("popup");
    await openPdp(page);
    await page.locator('div').filter({ hasText: /^Share$/ }).nth(2).click();
    await page.getByText('Reddit').click();
      const popup = await popupPromise;
      await expect(popup).toHaveURL(/reddit\.com/);
    // await page.waitForTimeout(20000); 
  });

  test('BF-03.5 share Email', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as typeof window & { openedMailto?: string };
      const originalOpen = window.open.bind(window);

      window.open = ((url?: string | URL, ...args: unknown[]) => {
        if (String(url).startsWith('mailto:')) {
          w.openedMailto = String(url);
          return null;
        }
        return originalOpen(url, ...args);
      }) as typeof window.open;
    });

    await openPdp(page);
    await page.locator('div').filter({ hasText: /^Share$/ }).nth(2).click();
    await page.getByRole('button', { name: 'Email', exact: true }).click();

    const mailtoUrl = await page.evaluate(
      () => (window as typeof window & { openedMailto?: string }).openedMailto
    );
    expect(mailtoUrl, 'Share Email should open a mailto URL').toBeDefined();

    const mailto = new URL(mailtoUrl!);
    expect(mailto.protocol).toBe('mailto:');
    expect(mailto.pathname).toBe('');
    expect(mailto.searchParams.get('subject')).toBe('Access issue');
    expect(mailto.searchParams.get('body')).toContain('Please help');
  });

  test('BF-04 guest composition can be applied and retained', async ({ page }) => {
    await openPdp(page);
    await expect(page.getByText(/guest/i).first()).toBeVisible();
    test.skip(true, 'Guest counter controls need a stable locator confirmed after test-environment access is restored.');
  });
  test('BF-05 guest minimum and maximum are enforced', async ({ page }) => { await openPdp(page); test.skip(true, 'Requires operating the guest counter and selecting a dated option.'); });
  test('BF-06 Reset clears the guest selection', async ({ page }) => { await openPdp(page); test.skip(true, 'Requires operating the guest counter and Reset control.'); });
  test('BF-07 child age eligibility is communicated consistently', async ({ page }) => { await openPdp(page); test.skip(true, 'Conditional: product owner must confirm the observed 20+ option rule against child guest selection.'); });
  test('BF-08 Select Options asks the user to choose a date', async ({ page }) => {
    await openPdp(page);
    await page.getByRole('button', { name: /select options/i }).click();
    await expect(page.getByRole('button', { name: /next month|previous month/i }).first()).toBeVisible();
  });
  test('BF-09 unavailable dates cannot be booked', async ({ page }) => { await openPdp(page); test.skip(true, 'Calendar availability is dynamic and needs a currently unavailable date fixture.'); });
  test('BF-10 changing the date refreshes the selected time and checkout summary', async ({ page }) => { await openPdp(page); test.skip(true, 'Requires two confirmed available dates and a full booking-details fixture.'); });
  test('BF-11 the last selected time slot is carried forward', async ({ page }) => { await openPdp(page); test.skip(true, 'Requires a date with two available time slots and booking-details navigation.'); });
  test('BF-12 price details match the selected guest composition', async ({ page }) => { await openPdp(page); test.skip(true, 'Requires selecting a date and guest composition before comparing the option total.'); });
});
