import { expect, test, type Page } from '@playwright/test';
import { bookSelectedOption, calendarDays, checkSummary, chooseTime, click, dateButton, getEnabledDays, openPdp, selectJapaneseYen, selectSchedule } from './booking-helpers';

const guestButton = (page: Page) => page.getByRole('button', { name: /Guest/i }).first();

test.describe('PDP scenarios', () => {
  test.beforeEach(async ({ page }) => {
    await openPdp(page);
  });

  test('BF-01 product identity and content sections', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Osaka Night Tour/i);
    for (const section of ['Highlights', 'Dietary info', 'Meeting point', 'Cancellation policy']) {
      await expect(page.getByText(section, { exact: false }).first()).toBeVisible();
    }
  });

  test('BF-02 photos and expanded product details', async ({ page }) => {
    await click(page, 'Show all photos');
    await expect(page.getByText(/photos by host/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /close/i })).toBeVisible();
  });

  test('BF-03.1 wishlist prompts for sign-in and share exposes copy link', async ({ page, context }) => {
    await click(page, 'Add to Wishlist');
    await expect(page.getByText('Login or Sign Up')).toBeVisible();
    await page.getByRole('img', { name: 'Close icon' }).click();
    await click(page, 'Share');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await click(page, 'Copy Link');
    await expect(page.getByText(/^link copied$/i)).toBeVisible();
    await expect.poll(() =>
      page.evaluate(() => navigator.clipboard.readText())
    ).toContain('https://test.byfood.com/experiences/the-ultimate-osaka-night-tour-254');
  });

  const shareChannels = [
    { id: 'BF-03.2', name: 'Facebook', label: 'Facebook', host: 'facebook.com' },
    { id: 'BF-03.3', name: 'X', label: 'X (formerly Twitter)', host: 'x.com' },
    { id: 'BF-03.4', name: 'Pinterest', label: 'Pinterest', host: 'pinterest.com' },
    { id: 'BF-03.5', name: 'Reddit', label: 'Reddit', host: 'reddit.com' },
  ];

  for (const { id, name, label, host } of shareChannels) {
    test(id + ' share ' + name, async ({ page }) => {
      await click(page, 'Share');
      const [popup] = await Promise.all([page.waitForEvent('popup'), click(page, label)]);
      await expect(popup).toHaveURL(url => url.hostname === host || url.hostname.endsWith('.' + host));
    });
  }

  test('BF-03.6 share Email', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.enable');

    let mailtoUrl: string | undefined;
    cdp.on('Page.frameRequestedNavigation', (event) => {
      if (event.url.startsWith('mailto:')) {
        mailtoUrl = event.url;
      }
    });

    await click(page, 'Share');
    await page.getByRole('button', { name: 'Email', exact: true }).click();

    await expect.poll(() => mailtoUrl, {
      message: 'Share Email should trigger a mailto navigation',
    }).toBeDefined();

    const mailto = new URL(mailtoUrl!);
    expect(mailto.protocol).toBe('mailto:');
  });

  test('BF-04 guest composition can be applied and retained', async ({ page }) => {
    await guestButton(page).click();
    await page.getByRole('button', { name: 'Increase Adult' }).click();
    await click(page, 'Apply');
    await expect(guestButton(page)).toContainText(/Adult x3/i);
  });

  test('BF-05 guest minimum and maximum are enforced', async ({ page }) => {
    await guestButton(page).click();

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
    await guestButton(page).click();
    await page.getByRole('button', { name: 'Increase Adult' }).click();
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(guestButton(page)).not.toContainText(/Adult x3/i);
  });

  test('BF-07 child age eligibility is communicated consistently', async ({ page }) => {
    await guestButton(page).click();
    await expect(page.getByText(/Adult\s*\(18\s*-\s*81\)/i)).toBeVisible();
    await expect(page.getByText(/Child\s*\(7\s*-\s*17\)/i)).toBeVisible();
    await expect(page.getByText(/Infant\s*\(1\s*-\s*6\)/i)).toBeVisible();
  });
  test('BF-08 Select Options asks the user to choose a date', async ({ page }) => {
    await page.getByText('Select Options', { exact: true }).click();
    await expect(page.getByRole('table').filter({ hasText: 'SuMoTuWeThFrSa' }).locator('thead').first()).toBeVisible();
  });

  test('BF-09 an unavailable date leaves the booking date unchanged', async ({ page }) => {
    const date = dateButton(page);
    const before = await date.innerText();
    const { cells, days } = await calendarDays(page);
    const unavailable = days.find(day => !day.enabled);
    test.skip(!unavailable, 'Requires an unavailable date in the displayed calendars.');
    await cells.nth(unavailable!.index).click({ force: true });
    await expect(date).toHaveText(before, { useInnerText: true });
    await expect(page.getByText('Add to Cart', { exact: true })).toBeHidden();
    const selected = await selectSchedule(page);
    await expect(selected.actions.getByText('Book Now', { exact: true })).toBeVisible();
  });

  test('BF-10 checkout reflects the second date and its slot', async ({ page }) => {
    const first = await selectSchedule(page);
    const updated = await selectSchedule(page, first.date);
    expect(updated.date).not.toBe(first.date);
    await bookSelectedOption(page, updated);
    await checkSummary(page, updated);
  });

  test('BF-11 checkout retains the last selected time on the same date', async ({ page }) => {
    const first = await selectSchedule(page, undefined, false, 2);
    const updated = await chooseTime(page, 1);
    expect(updated.date).toBe(first.date);
    expect(updated.time).not.toBe(first.time);
    await bookSelectedOption(page, updated);
    await checkSummary(page, updated);
  });

  test('BF-12 the total matches three adult fares and one child fare', async ({ page }) => {
    await selectJapaneseYen(page);
    await guestButton(page).click();
    await page.getByRole('button', { name: 'Increase Adult' }).click();
    await page.getByRole('button', { name: 'Increase Child' }).click();
    await click(page, 'Apply');
    const selected = await selectSchedule(page);
    await page.getByText('Price Details', { exact: true }).filter({ visible: true }).click();

    const totalLabel = page.getByText('Total Price:', { exact: true });
    await expect(totalLabel).toBeVisible();
    const details = totalLabel.locator('xpath=ancestor::*[.//*[contains(text(),"Adults") ] and .//*[contains(text(),"Child")]][1]');
    const unitFare = async (pattern: RegExp) => {
      const row = details.getByText(pattern).first();
      await expect(row).toBeVisible();
      const match = (await row.innerText()).match(/¥\s*([\d,]+)/);
      expect(match, 'Unit fare in JPY').toBeTruthy();
      return Number(match![1].replace(/,/g, ''));
    };
    const adult = await unitFare(/^3 Adults\s*[x×]\s*¥/i);
    const child = await unitFare(/^1 Child\s*[x×]\s*¥/i);
    const expected = '¥' + (3 * adult + child).toLocaleString('en-US');
    expect(selected.price).toBe(expected);
    await expect(totalLabel.locator('..').getByText(expected, { exact: true })).toBeVisible();
  });

  test('BF-12 OLD the total matches three adult fares and one child fare', async ({ page }) => {
    await selectJapaneseYen(page);
    await guestButton(page).click();
    await page.getByRole('button', { name: 'Increase Adult' }).click();
    await page.getByRole('button', { name: 'Increase Child' }).click();
    await page.getByText('Apply', { exact: true }).click();
    await expect(page.getByText(/3 Adults x/i).first()).toBeAttached();
    const calendar = page.getByRole('table').filter({ hasText: 'SuMoTuWeThFrSa' }).first();
    const enabledDays = await getEnabledDays(calendar);
    expect(enabledDays.length).toBeGreaterThanOrEqual(2);
    await calendar.locator('tbody td', { hasText: new RegExp(`^${enabledDays[0]}$`) }).first().click();
    await page.locator('span').filter({ hasText: 'Price Details' }).click();
    await expect(page.locator('div').filter({ hasText: 'Price Details' }).first()).toBeVisible();
    await expect(page.getByText('Total Price:')).toBeVisible();
  });
});
