import { expect, test, type Page } from '@playwright/test';
import { checkSummary, click, fillContact, openCheckout, openPdp, reachPayment, selectSchedule } from './booking-helpers';

const validCode = process.env.VALID_VOUCHER_CODE ?? 'VOUCHER-CODE-TEST';
const invalidCode = process.env.INVALID_VOUCHER_CODE ?? 'QA-INVALID-BYFOOD';
const minimum = 2000;
const discount = 500;

function priceRow(page: Page, label: 'Total' | 'Discount') {
  return page.getByText(label + ' (JPY)', { exact: true }).filter({ visible: true }).locator('..');
}

async function yen(page: Page, label: 'Total' | 'Discount') {
  const row = priceRow(page, label);
  await expect(row).toContainText(/¥\s*[\d,]+/);
  const value = (await row.innerText()).match(/([−-]?)\s*¥\s*([\d,]+)/)!;
  return (value[1] ? -1 : 1) * Number(value[2].replace(/,/g, ''));
}

async function applyCode(page: Page, code: string) {
  await page.getByPlaceholder('Promotional code').fill(code);
  await click(page, 'Apply');
}

async function expectDocumentedDiscount(page: Page, subtotal: number) {
  await expect.poll(() => yen(page, 'Discount')).toBe(-discount);
  await expect.poll(() => yen(page, 'Total')).toBe(subtotal - discount);
}

test.describe('Checkout, voucher, and payment scenarios', () => {
  test('BF-26 valid voucher applies the documented JPY 500 discount', async ({ page }) => {
    await openCheckout(page, { jpy: true });
    const before = await yen(page, 'Total');
    expect(before).toBeGreaterThanOrEqual(minimum);
    await applyCode(page, validCode);
    await expectDocumentedDiscount(page, before);
  });

  test('BF-27 invalid voucher can be corrected without losing the booking', async ({ page }) => {
    const selected = await openCheckout(page, { jpy: true });
    const before = await yen(page, 'Total');
    expect(before).toBeGreaterThanOrEqual(minimum);
    await applyCode(page, invalidCode);
    await expect(page.getByText(/this coupon code is not available/i)).toBeVisible();
    expect(await yen(page, 'Total')).toBe(before);
    await expect(priceRow(page, 'Discount')).toHaveCount(0);

    await applyCode(page, validCode);
    await expect(priceRow(page, 'Discount')).toHaveCount(1);
    const after = await yen(page, 'Total');
    expect(after).toBeLessThan(before);
    await checkSummary(page, { ...selected, price: '¥' + after.toLocaleString('en-US') });
  });

  for (const [subtotal, path] of [
    [1999, process.env.BELOW_MIN_PDP_PATH],
    [2000, process.env.EXACT_MIN_PDP_PATH],
  ] as const) {
    test('BF-28 voucher eligibility at JPY ' + subtotal, async ({ page }) => {
      test.skip(!path, 'Requires an official PDP 254 fixture priced at JPY ' + subtotal);
      await openCheckout(page, { jpy: true, path });
      expect(await yen(page, 'Total'), 'Verify the exact fixture subtotal').toBe(subtotal);
      await applyCode(page, validCode);
      if (subtotal === minimum) {
        await expectDocumentedDiscount(page, subtotal);
      } else {
        await expect(page.getByText(/minimum (spend|purchase|order)|not eligible|coupon code is not available/i).first()).toBeVisible();
        await expect(priceRow(page, 'Discount')).toHaveCount(0);
        expect(await yen(page, 'Total')).toBe(subtotal);
      }
    });
  }

  test('BF-29 the same code cannot apply a second discount', async ({ page }) => {
    await openCheckout(page, { jpy: true });
    await applyCode(page, validCode);
    await expect(priceRow(page, 'Discount')).toHaveCount(1);
    const afterFirst = await yen(page, 'Total');
    const apply = page.getByText('Apply', { exact: true }).filter({ visible: true });
    if (await apply.isVisible() && await apply.isEnabled()) {
      await apply.click();
      await expect(page.getByText(/already (used|applied)|cannot be applied again/i)).toBeVisible();
    } else {
      await expect(page.getByPlaceholder('Promotional code')).toBeDisabled();
    }
    await expect(priceRow(page, 'Discount')).toHaveCount(1);
    expect(await yen(page, 'Total')).toBe(afterFirst);
  });

  test('BF-30 Back preserves the schedule and total', async ({ page }) => {
    const selected = await openCheckout(page);
    await fillContact(page);
    await reachPayment(page);
    await checkSummary(page, selected);
    await click(page, 'Back');
    await expect(page.getByText('Contact information', { exact: true })).toBeVisible();
    await checkSummary(page, selected);
    await reachPayment(page);
    await checkSummary(page, selected);
  });

  test('BF-31 pay-later terms and cancellation deadline through payment selection', async ({ page }) => {
    await openPdp(page);
    const selected = await selectSchedule(page, undefined, true);
    const payLater = page.getByText(/Book Now and Pay on [A-Za-z]+ \d{1,2} \d{4}/i).filter({ visible: true }).first();
    test.skip(!(await payLater.isVisible()), 'Selected schedule does not offer pay later.');
    const payDate = (await payLater.innerText()).match(/Pay on ([A-Za-z]+ \d{1,2} \d{4})/i)![1];
    const pdpPolicy = page.getByText(/Free cancellation\s*before.*Japan Standard Time/i).filter({ visible: true }).first();
    const deadline = (await pdpPolicy.innerText()).match(/before\s+(\d{1,2}:\d{2}\s*[AP]M)\s+on\s+([A-Za-z]+)\s+(\d{1,2})/i);
    expect(deadline, 'PDP cancellation deadline and time').toBeTruthy();

    await selected.actions.getByText('Book Now', { exact: true }).click();
    await expect(page).toHaveURL(/\/checkout\b/);
    const policy = page.getByText(/cancel free of charge before/i).first();
    const [, time, month, day] = deadline!;
    const expected = new RegExp(time + '\\s+on\\s+' + month.slice(0, 3) + '[a-z]*\\s+' + day + '\\b.*Japan Standard Time', 'i');
    await expect(policy).toHaveText(expected);
    await fillContact(page);
    await reachPayment(page);
    await expect(policy).toHaveText(expected);
    const paymentTiming = page.getByText(/pay on [A-Za-z]+ \d/i).filter({ visible: true }).first();
    if (await paymentTiming.isVisible()) await expect(paymentTiming).toContainText(payDate);
    await expect(page.getByText(/pay securely with your credit card|Apple Pay|Google Pay/i).first()).toBeVisible();
  });
});
