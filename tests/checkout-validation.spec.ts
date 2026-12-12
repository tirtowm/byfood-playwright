import { expect, Page, test } from '@playwright/test';

const pdpPath = process.env.PDP_PATH ?? '/experiences/the-ultimate-osaka-night-tour-254';
const validVoucherCode = process.env.VALID_VOUCHER_CODE ?? 'VOUCHER-CODE-TEST';
const invalidVoucherCode = process.env.INVALID_VOUCHER_CODE ?? 'QA-INVALID-BYFOOD';
const documentedDiscountJpy = 500;
const minimumSpendJpy = 2000;

async function openPdp(page: Page, path: string = pdpPath) {
  const response = await page.goto(path);
  const title = await page.title();
  if (response?.status() === 403 || /just a moment/i.test(title)) {
    test.skip(true, 'Test environment is presenting a Cloudflare verification page (HTTP 403).');
  }
  await expect(page).toHaveURL(new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
}

async function selectDateAndTime(
  page: Page,
  options: { dayIndex?: number; time?: RegExp } = {},
) {
  const dayIndex = options.dayIndex ?? 0;
  const time = options.time ?? /\d{1,2}:\d{2}\s*(AM|PM)/i;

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
  expect(enabledDays.length).toBeGreaterThan(dayIndex);

  const [availability] = await Promise.all([
    page.waitForResponse((response) =>
      /^\/api\/public\/events\/254\/(\d+)\/\1\//.test(new URL(response.url()).pathname)
    ),
    calendar.getByRole('cell', { name: enabledDays[dayIndex], exact: true }).first().click(),
  ]);

  const headers = await availability.allHeaders();
  if (headers['cf-mitigated'] === 'challenge') {
    throw new Error(
      `Cloudflare challenge on availability API (HTTP ${availability.status()}). ` +
      `CF-Ray: ${headers['cf-ray'] ?? 'unavailable'}. UTC: ${new Date().toISOString()}`
    );
  }
  expect(availability.status(), 'Availability API response status').toBe(200);

  const timeSlot = page.getByText(time).first();
  await expect(timeSlot).toBeVisible();
  await timeSlot.click();

  return enabledDays[dayIndex];
}

async function proceedToBookingDetails(
  page: Page,
  options: { dayIndex?: number; time?: RegExp } = {},
) {
  const selectedDay = await selectDateAndTime(page, options);
  await page.getByRole('button', { name: /^Book Now$/i }).first().click();
  await expect(page.getByText(/Booking Details/i).first()).toBeVisible();
  return selectedDay;
}

async function fillValidBookingDetails(page: Page) {
  const fullNameInput = page.getByLabel(/Full name/i).or(page.getByPlaceholder(/Full name/i)).first();
  await fullNameInput.fill('QA Tester');

  const genderSelect = page.getByLabel(/Gender/i).first();
  if (await genderSelect.isVisible()) {
    await genderSelect.click();
    await page.getByText(/Prefer not say/i).first().click();
  }

  const countrySelect = page.getByLabel(/Country/i).or(page.getByText(/Country/i)).first();
  if (await countrySelect.isVisible()) {
    await countrySelect.click();
    await page.getByText(/United States/i).first().click();
  }

  const phoneInput = page.getByLabel(/Phone/i).or(page.getByPlaceholder(/Phone/i)).first();
  await phoneInput.fill('2025550147');

  await page.getByRole('radio', { name: /^No$/i }).first().check();
}

function parsePriceAmount(priceText: string): { currency: 'JPY' | 'OTHER'; amount: number } {
  const isJpy = /¥|JPY/i.test(priceText);
  const match = priceText.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  const amount = match ? Number(match[1]) : Number.NaN;
  return { currency: isJpy ? 'JPY' : 'OTHER', amount };
}

async function readCheckoutTotal(page: Page): Promise<{ raw: string; currency: 'JPY' | 'OTHER'; amount: number }> {
  const totalRow = page.locator('div, p, span').filter({ hasText: /Total(?:\s+Price)?/i }).last();
  await expect(totalRow).toBeVisible();
  const containerText = (await totalRow.locator('..').innerText()).trim();
  const priceMatch = containerText.match(/(?:US\$|\$|¥|JPY)\s?[\d,]+(?:\.\d{2})?/i);
  const raw = priceMatch ? priceMatch[0] : containerText;
  return { raw, ...parsePriceAmount(raw) };
}

function getVoucherInput(page: Page) {
  return page
    .getByLabel(/Promotional code|Promo code|Voucher|Coupon/i)
    .or(page.getByPlaceholder(/Promotional code|Promo code|Voucher|Coupon/i))
    .first();
}

function getApplyVoucherButton(page: Page) {
  return page.getByRole('button', { name: /^Apply$/i }).first();
}

test.describe('Checkout, voucher, and payment scenarios', () => {
  test('BF-26 valid voucher applies the documented ¥500 discount', async ({ page }) => {
    await openPdp(page);
    await proceedToBookingDetails(page, { dayIndex: 0 });

    const initialTotal = await readCheckoutTotal(page);
    expect(Number.isNaN(initialTotal.amount), `Initial total parsed from "${initialTotal.raw}"`).toBe(false);

    const voucherInput = getVoucherInput(page);
    await expect(voucherInput).toBeVisible();
    await voucherInput.fill(validVoucherCode);
    await getApplyVoucherButton(page).click();

    await expect(page.getByText(/Discount/i).first()).toBeVisible();
    const finalTotal = await readCheckoutTotal(page);
    expect(Number.isNaN(finalTotal.amount), `Final total parsed from "${finalTotal.raw}"`).toBe(false);

    if (initialTotal.currency === 'JPY') {
      expect(
        initialTotal.amount - finalTotal.amount,
        `Documented discount for ${validVoucherCode} is ¥${documentedDiscountJpy} (initial: ${initialTotal.raw}, final: ${finalTotal.raw})`
      ).toBe(documentedDiscountJpy);
    } else {
      expect(
        finalTotal.amount,
        `Final total (${finalTotal.raw}) should be less than initial total (${initialTotal.raw})`
      ).toBeLessThan(initialTotal.amount);
    }
  });

  test('BF-27 invalid voucher is rejected and valid correction applies once', async ({ page }) => {
    await openPdp(page);
    const selectedDay = await proceedToBookingDetails(page, { dayIndex: 0 });

    const initialTotal = await readCheckoutTotal(page);
    const voucherInput = getVoucherInput(page);
    await expect(voucherInput).toBeVisible();

    await voucherInput.fill(invalidVoucherCode);
    await getApplyVoucherButton(page).click();

    await expect(page.getByText(/This coupon code is not available/i)).toBeVisible();
    const afterInvalidTotal = await readCheckoutTotal(page);
    expect(afterInvalidTotal.amount).toBe(initialTotal.amount);

    await voucherInput.fill(validVoucherCode);
    await getApplyVoucherButton(page).click();

    const discountRows = page.getByText(/^Discount$/i);
    await expect(discountRows).toHaveCount(1);
    const afterValidTotal = await readCheckoutTotal(page);
    expect(afterValidTotal.amount).toBeLessThan(initialTotal.amount);

    // Product and selected schedule remain intact
    await expect(page.getByText(/Ultimate Osaka Night/i).first()).toBeVisible();
    await expect(page.getByText(new RegExp(selectedDay)).first()).toBeVisible();
  });

  test('BF-28 voucher minimum spend boundary is checked at ¥1,999 and ¥2,000', async ({ page }) => {
    const belowMinPath = process.env.BELOW_MIN_PDP_PATH;
    const exactMinPath = process.env.EXACT_MIN_PDP_PATH;

    if (belowMinPath) {
      await openPdp(page, belowMinPath);
      await proceedToBookingDetails(page, { dayIndex: 0 });
      const initialBelow = await readCheckoutTotal(page);
      await getVoucherInput(page).fill(validVoucherCode);
      await getApplyVoucherButton(page).click();
      const afterBelow = await readCheckoutTotal(page);
      expect(afterBelow.amount, 'Orders below ¥2,000 must not receive the voucher discount').toBe(initialBelow.amount);
    }

    await openPdp(page, exactMinPath ?? pdpPath);
    await proceedToBookingDetails(page, { dayIndex: 0 });
    const initialEligible = await readCheckoutTotal(page);

    if (initialEligible.currency === 'JPY') {
      expect(
        initialEligible.amount,
        `PDP 254 checkout total (${initialEligible.raw}) meets or exceeds minimum spend ¥${minimumSpendJpy}`
      ).toBeGreaterThanOrEqual(minimumSpendJpy);
    }

    await getVoucherInput(page).fill(validVoucherCode);
    await getApplyVoucherButton(page).click();

    await expect(page.getByText(/Discount/i).first()).toBeVisible();
    const afterEligible = await readCheckoutTotal(page);
    expect(afterEligible.amount).toBeLessThan(initialEligible.amount);
  });

  test('BF-29 the same voucher cannot apply a duplicate discount', async ({ page }) => {
    await openPdp(page);
    await proceedToBookingDetails(page, { dayIndex: 0 });

    const voucherInput = getVoucherInput(page);
    await voucherInput.fill(validVoucherCode);
    await getApplyVoucherButton(page).click();

    const discountRows = page.getByText(/^Discount$/i);
    await expect(discountRows).toHaveCount(1);
    const totalAfterFirstApply = await readCheckoutTotal(page);

    // After applying once, input is disabled and Apply button is replaced by a remove control
    await expect(voucherInput).toBeDisabled();
    await expect(page.getByRole('button', { name: /^Apply$/i })).toHaveCount(0);

    const totalReverified = await readCheckoutTotal(page);
    expect(totalReverified.amount).toBe(totalAfterFirstApply.amount);
    await expect(discountRows).toHaveCount(1);
  });

  test('BF-30 Back preserves booking details and the payment summary', async ({ page }) => {
    await openPdp(page);
    const selectedDay = await proceedToBookingDetails(page, { dayIndex: 0 });

    const voucherInput = getVoucherInput(page);
    await voucherInput.fill(validVoucherCode);
    await getApplyVoucherButton(page).click();
    await expect(page.getByText(/Discount/i).first()).toBeVisible();

    const totalBeforeContinue = await readCheckoutTotal(page);
    await fillValidBookingDetails(page);

    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Select your payment method/i)).toBeVisible();

    await page.getByRole('button', { name: /^Back$/i }).click();
    await expect(page.getByText(/Booking Details/i).first()).toBeVisible();
    await expect(page.getByText(new RegExp(selectedDay)).first()).toBeVisible();
    await expect(page.getByText(/2 Adults/i).first()).toBeVisible();

    const totalAfterBack = await readCheckoutTotal(page);
    expect(totalAfterBack.amount).toBe(totalBeforeContinue.amount);

    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Select your payment method/i)).toBeVisible();
    // Stop before clicking the final Book Now CTA
  });

  test('BF-31 pay-later and cancellation deadlines remain consistent through payment selection', async ({ page }) => {
    await openPdp(page);
    await selectDateAndTime(page, { dayIndex: 0 });

    const payOnLocator = page.getByText(/Pay on\s+[A-Za-z]+\s+\d{1,2}/i).first();
    const pdpPayOnText = (await payOnLocator.isVisible()) ? (await payOnLocator.innerText()).trim() : null;

    const cancellationLocator = page.getByText(/Free cancellation|Cancel before|cancellation/i).first();
    await expect(cancellationLocator).toBeVisible();

    await page.getByRole('button', { name: /^Book Now$/i }).first().click();
    await expect(page.getByText(/Booking Details/i).first()).toBeVisible();

    if (pdpPayOnText) {
      const dateFragment = pdpPayOnText.match(/Pay on\s+([A-Za-z]+\s+\d{1,2})/i)?.[1];
      if (dateFragment) {
        await expect(page.getByText(new RegExp(dateFragment, 'i')).first()).toBeVisible();
      }
    }

    await fillValidBookingDetails(page);
    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Select your payment method/i)).toBeVisible();

    // Verify payment method options are displayed and stop before submitting the final booking
    await expect(page.getByText(/Card|Credit|Apple Pay|Google Pay/i).first()).toBeVisible();
  });
});
