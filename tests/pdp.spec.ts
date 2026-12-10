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

  test('BF-03.6 share Email', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.enable');

    let mailtoUrl: string | undefined;
    cdp.on('Page.frameRequestedNavigation', (event) => {
      if (event.url.startsWith('mailto:')) {
        mailtoUrl = event.url;
      }
    });

    await openPdp(page);
    await page.locator('div').filter({ hasText: /^Share$/ }).nth(2).click();
    await page.getByRole('button', { name: 'Email', exact: true }).click();

    await expect.poll(() => mailtoUrl, {
      message: 'Share Email should trigger a mailto navigation',
    }).toBeDefined();

    const mailto = new URL(mailtoUrl!);
    expect(mailto.protocol).toBe('mailto:');
  });

  test('BF-04 guest composition can be applied and retained', async ({ page }) => {
    await openPdp(page);
    const guestButton = page.getByRole('button', { name: /Guest/i }).first();
    await guestButton.click();
    await page.getByRole('button', { name: 'Increase Adult' }).click();
    await page.getByText('Apply', { exact: true }).click();
    await expect(guestButton).toContainText(/Adult x3/i);
  });

  test('BF-05 guest minimum and maximum are enforced', async ({ page }) => {
    await openPdp(page);
    await page.getByRole('button', { name: /Guest/i }).first().click();

    const decAdult = page.getByRole('button', { name: 'Decrease Adult' });
    const incAdult = page.getByRole('button', { name: 'Increase Adult' });
    const incChild = page.getByRole('button', { name: 'Increase Child' });

    await decAdult.click();
    if (await decAdult.isEnabled()) {
      await decAdult.click();
    }
    await expect(decAdult).toBeDisabled();

    while (await incAdult.isEnabled()) {
      await incAdult.click();
    }
    await expect(incAdult).toBeDisabled();
    await expect(incChild).toBeDisabled();
  });

  test('BF-06 Reset clears the guest selection', async ({ page }) => {
    await openPdp(page);
    const guestButton = page.getByRole('button', { name: /Guest/i }).first();
    await guestButton.click();
    await page.getByRole('button', { name: 'Increase Adult' }).click();
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(guestButton).not.toContainText(/Adult x3/i);
  });

  test('BF-07 child age eligibility is communicated consistently', async ({ page }) => {
    await openPdp(page);
    await page.getByRole('button', { name: /Guest/i }).first().click();
    await expect(page.getByText(/Adult\s*\(18\s*-\s*81\)/i)).toBeVisible();
    await expect(page.getByText(/Child\s*\(7\s*-\s*17\)/i)).toBeVisible();
    await expect(page.getByText(/Infant\s*\(1\s*-\s*6\)/i)).toBeVisible();
  });
  test('BF-08 Select Options asks the user to choose a date', async ({ page }) => {
    await openPdp(page);
    await page.getByText('Select Options', { exact: true }).click();
    await expect(page.getByRole('table').filter({ hasText: 'SuMoTuWeThFrSa' }).locator('thead').first()).toBeVisible();
  });
  test('BF-09 unavailable dates cannot be booked', async ({ page }) => {
    await openPdp(page);
    await page.getByRole('button', { name: /Date/i }).first().click();
    await expect(page.getByRole('table').filter({ hasText: 'SuMoTuWeThFrSa' }).locator('thead').first()).toBeVisible();
    const disabledDate = page.locator('button:disabled').first();
    await expect(disabledDate).toBeDisabled();
  });

  test('BF-10 changing the date refreshes the selected time and checkout summary', async ({ page }) => {
    await openPdp(page);
    await page.getByRole('button', { name: /Date/i }).first().click();
    const calendar = page.getByRole('table').filter({ hasText: 'SuMoTuWeThFrSa' }).first();
    await expect(calendar.locator('thead')).toBeVisible();

    const enabledDays = await calendar.locator('tbody td').evaluateAll((cells) =>
      cells
        .map((td) => (td.textContent || '').trim())
        .filter((text, i) => {
          const style = getComputedStyle(cells[i].firstElementChild || cells[i]);
          return /^\d{1,2}$/.test(text) && !style.textDecorationLine.includes('line-through') && style.cursor === 'pointer';
        })
    );
    expect(enabledDays.length).toBeGreaterThanOrEqual(2);

    await calendar.locator('tbody td', { hasText: new RegExp(`^${enabledDays[0]}$`) }).first().click();
    await page.getByRole('button', { name: /Date/i }).first().click();
    await calendar.locator('tbody td', { hasText: new RegExp(`^${enabledDays[1]}$`) }).first().click();
    await expect(page.getByRole('button', { name: /Date/i }).first()).toContainText(enabledDays[1]);
  });

  test('BF-11 the last selected time slot and Book Now', async ({ page }) => {
    await openPdp(page);
    await page.getByRole('button', { name: /Date/i }).first().click();
    const calendar = page.getByRole('table').filter({ hasText: 'SuMoTuWeThFrSa' }).first();
    await expect(calendar.locator('thead')).toBeVisible();

    const enabledDays = await calendar.locator('tbody td').evaluateAll((cells) =>
      cells
        .map((td) => (td.textContent || '').trim())
        .filter((text, i) => {
          const style = getComputedStyle(cells[i].firstElementChild || cells[i]);
          return /^\d{1,2}$/.test(text) && !style.textDecorationLine.includes('line-through') && style.cursor === 'pointer';
        })
    );
    expect(enabledDays.length).toBeGreaterThanOrEqual(5);
    const [availability] = await Promise.all([
      page.waitForResponse(response =>
        /^\/api\/public\/events\/254\/(\d+)\/\1\//.test(new URL(response.url()).pathname)
      ),
      calendar.getByRole('cell', { name: enabledDays[4], exact: true }).first().click(),
    ]);
    const headers = await availability.allHeaders();
    if (headers['cf-mitigated'] === 'challenge') {
      throw new Error(
        `Cloudflare challenge on availability API (HTTP ${availability.status()}). ` +
        `CF-Ray: ${headers['cf-ray'] ?? 'unavailable'}. UTC: ${new Date().toISOString()}`
      );
    }
    expect(availability.status(), 'Availability API response status').toBe(200);
    await expect(page.getByText(/\d{1,2}:\d{2}\s*(AM|PM)/i).first()).toBeVisible();
    // if (await timeSlot.isVisible().catch(() => false)) {
    //   await timeSlot.click();
    //   await expect(timeSlot).toBeVisible();
    // }
  });

  test('BF-12 price details match the selected guest composition', async ({ page }) => {
    await openPdp(page);
    await page.getByRole('button', { name: /Guest/i }).first().click();
    await page.getByRole('button', { name: 'Increase Adult' }).click();
    await page.getByRole('button', { name: 'Increase Child' }).click();
    await page.getByText('Apply', { exact: true }).click();
    await expect(page.getByText(/3 Adults x/i).first()).toBeAttached();
    const calendar = page.getByRole('table').filter({ hasText: 'SuMoTuWeThFrSa' }).first();
    await expect(calendar.locator('thead')).toBeVisible();

    const enabledDays = await calendar.locator('tbody td').evaluateAll((cells) =>
      cells
        .map((td) => (td.textContent || '').trim())
        .filter((text, i) => {
          const style = getComputedStyle(cells[i].firstElementChild || cells[i]);
          return /^\d{1,2}$/.test(text) && !style.textDecorationLine.includes('line-through') && style.cursor === 'pointer';
        })
    );
    expect(enabledDays.length).toBeGreaterThanOrEqual(2);

    await calendar.locator('tbody td', { hasText: new RegExp(`^${enabledDays[0]}$`) }).first().click();
    await page.locator('span').filter({ hasText: 'Price Details' }).click();
    await expect(page.locator('div').filter({ hasText: 'Price Details' }).first()).toBeVisible();
    await expect(page.getByText('Total Price:')).toBeVisible();
  });
});
