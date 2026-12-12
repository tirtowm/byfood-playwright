import { expect, test, type Page } from '@playwright/test';

import {
  checkSummary, chooseGender, click, field, fillContact, openCheckout, openPdp,
  option, phone, reachPayment, selectSchedule, type Schedule,
} from './booking-helpers';

const notes = (page: Page) => page.getByPlaceholder(/special requests/i);
const detail = (page: Page) => page.locator('textarea:visible:not([placeholder*="special requests"])');
async function expectBlocked(page: Page) {
  await click(page, 'Continue');
  await expect(page.getByText(/Almost done! Fill in the required details to continue/i)).toBeVisible();
  await expect(page.getByText('Select your payment method', { exact: true })).toBeHidden();
}

const trash = (page: Page) => page.locator('img[src*="/trash.svg"]:visible');

async function withCart(page: Page, run: (selection: Schedule) => Promise<void>) {
  await page.goto('/cart');
  await expect(page.getByText('Your travel cart is empty')).toBeVisible();
  await openPdp(page);
  const selected = await selectSchedule(page);
  try {
    await selected.actions.getByText('Add to Cart', { exact: true }).click();
    await expect(page.getByText(/Item added to your cart/i)).toBeVisible();
    await page.getByRole('img', { name: 'cart', exact: true }).click();
    await click(page, 'Go to Cart');
    await expect(page).toHaveURL(/\/cart\b/);
    await checkSummary(page, selected, true);
    await run(selected);
  } finally {
    await page.goto('/cart');
    const empty = page.getByText('Your travel cart is empty');
    await expect(empty.or(trash(page)).first()).toBeVisible();
    if (await trash(page).count() === 1 && await page.getByText(option, { exact: true }).first().isVisible()) {
      await trash(page).click();
      await click(page, 'Remove');
    }
    await expect(empty).toBeVisible();
  }
}

test.describe('Booking flow and booking details scenarios', () => {
  test('BF-13 direct booking reaches Payment Method', async ({ page }) => {
    const selection = await openCheckout(page);
    await checkSummary(page, selection);
    await fillContact(page);
    await reachPayment(page);
  });

  test('BF-14 Add to Cart retains the selected product and schedule', async ({ page }) => {
    await withCart(page, async () => { await expect(trash(page)).toHaveCount(1); });
  });

  test('BF-15 checkout from Travel Cart preserves the selected item', async ({ page }) => {
    await withCart(page, async selection => {
      await click(page, 'Book Now');
      await expect(page).toHaveURL(/\/checkout\b/);
      await checkSummary(page, selection);
    });
  });

  test('BF-16 editing updates the same cart item', async ({ page }) => {
    await withCart(page, async original => {
      await click(page, 'Edit');
      await expect(page).toHaveURL(/\/experiences\//);
      const updated = await selectSchedule(page, original.date);
      await updated.actions.getByText('Add to Cart', { exact: true }).click();
      await expect(page.getByText('Item added to your cart')).toBeVisible();
      await page.goto('/cart');
      await checkSummary(page, updated, true);
      await expect(trash(page)).toHaveCount(1);
    });
  });

  test('BF-17 Keep It retains and Remove deletes the cart item', async ({ page }) => {
    await withCart(page, async selection => {
      await trash(page).click();
      await click(page, 'Keep It');
      await checkSummary(page, selection, true);
      await trash(page).click();
      await click(page, 'Remove');
      await expect(page.getByText('Your travel cart is empty')).toBeVisible();
    });
  });

  test('BF-18 missing contact details prevent Continue', async ({ page }) => {
    await openCheckout(page);
    await expectBlocked(page);
    await click(page, 'Find missing information');
    await expect(page.getByText('This field is required').first()).toBeVisible();
  });

  test('BF-19 session email is prefilled and read-only', async ({ page }) => {
    await openCheckout(page);
    const email = field(page, 'Email');
    test.skip(await email.isEditable(), 'Requires a session with a locked email.');
    await expect(email).toHaveJSProperty('readOnly', true);
    await expect(email).not.toHaveValue('');
    await fillContact(page);
    await reachPayment(page);
  });

  test('BF-20 invalid editable email can be corrected', async ({ page }) => {
    await openCheckout(page);
    const email = field(page, 'Email');
    test.skip(!(await email.isEditable()), 'Requires an editable email.');
    await fillContact(page);
    await email.fill('qa@');
    await expectBlocked(page);
    await email.fill('qa.tester@example.com');
    await reachPayment(page);
  });

  test('BF-21 phone requires country and a valid number', async ({ page }) => {
    await openCheckout(page);
    await expect(phone(page)).toBeDisabled();
    await fillContact(page, { number: '12' });
    await expectBlocked(page);
    await phone(page).fill('2025550147');
    await reachPayment(page);
  });

  test('BF-22 gender is required', async ({ page }) => {
    await openCheckout(page);
    await fillContact(page, { gender: false });
    await expectBlocked(page);
    await chooseGender(page);
    await reachPayment(page);
  });

  test('BF-23 dietary Yes reveals choices and No hides them', async ({ page }) => {
    await openCheckout(page);
    await fillContact(page, { dietary: 'Yes' });
    for (const choice of ['Halal', 'Kosher', 'Other']) await expect(page.getByText(choice, { exact: true })).toBeVisible();
    await click(page, 'Halal');
    await click(page, 'No');
    await expect(page.getByText('Halal', { exact: true })).toBeHidden();
    await reachPayment(page);
  });

  test('BF-24 Other requires details and retains them on Back', async ({ page }) => {
    await openCheckout(page);
    await fillContact(page, { dietary: 'Yes' });
    await click(page, 'Halal');
    await click(page, 'Other');
    await expectBlocked(page);
    await detail(page).fill('QA dietary detail');
    await reachPayment(page);
    await click(page, 'Back');
    await expect(detail(page)).toHaveValue('QA dietary detail');
  });

  test('BF-25 Additional Notes validates the 200-character boundary', async ({ page }) => {
    await openCheckout(page);
    await fillContact(page);
    for (const length of [199, 200, 201]) {
      await notes(page).fill('a'.repeat(length));
      await expect(page.getByText(length + ' / 200', { exact: true })).toBeVisible();
    }
    await expectBlocked(page);
    await notes(page).clear();
    await expect(page.getByText('0 / 200', { exact: true })).toBeVisible();
    await notes(page).fill('a'.repeat(200));
    await reachPayment(page);
  });
});
