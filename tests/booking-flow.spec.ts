import { expect, test, type Page } from '@playwright/test';

const pdpPath = process.env.PDP_PATH ?? '/experiences/the-ultimate-osaka-night-tour-254';
const tour = 'The Ultimate Osaka Night Tour';
const option = 'Ultimate Osaka Night Experience';
const slotPattern = /^\d{1,2}:\d{2}\s*(AM|PM)$/i;
const datePattern = /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), [A-Za-z]+ \d{1,2}, \d{4}$/;

async function openPdp(page: Page) {
  const response = await page.goto(pdpPath);
  expect(response?.ok(), 'PDP must be accessible to the test runner').toBe(true);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(tour);
}

async function selectSchedule(page: Page, excludeDate?: string) {
  await page.getByRole('button', { name: /^Date\b/i }).first().click();
  const calendars = page.getByRole('table').filter({ hasText: 'SuMoTuWeThFrSa' });
  await expect(calendars.first()).toBeVisible();
  const candidates = await calendars.locator('tbody td').evaluateAll(cells =>
    cells.flatMap((cell, index) => {
      const style = getComputedStyle(cell.firstElementChild || cell);
      return style.cursor === 'pointer' && !style.textDecorationLine.includes('line-through') ? [index] : [];
    })
  );
  expect(candidates.length, 'Available dates in the displayed calendars').toBeGreaterThan(0);
  for (const index of candidates) {
    const day = calendars.locator('tbody td').nth(index);
    const [availability] = await Promise.all([
      page.waitForResponse(r => /\/api\/public\/events\/\d+\/\d+\/\d+\//.test(new URL(r.url()).pathname)),
      day.click(),
    ]);
    const headers = await availability.allHeaders();
    expect(availability.ok(), 'Availability HTTP ' + availability.status() + ', cf-mitigated=' +
      (headers['cf-mitigated'] ?? 'none') + ', CF-Ray=' + (headers['cf-ray'] ?? 'unavailable')).toBe(true);
    const date = page.getByText(datePattern).filter({ visible: true }).first();
    const slot = page.getByText(slotPattern).filter({ visible: true }).first();
    const noSlots = page.getByText(/no (available |starting )?(time slots|times)|no availability/i).filter({ visible: true }).first();
    await expect(slot.or(noSlots).first()).toBeVisible();
    if (await slot.isVisible() && (await date.innerText()) !== excludeDate) {
      const selectedDate = await date.innerText();
      const rawTime = (await slot.innerText()).trim();
      await slot.click();
      const cartAction = page.getByText('Add to Cart', { exact: true }).filter({ visible: true });
      const actions = cartAction.locator('../..');
      const total = page.getByText('Total', { exact: true }).filter({ visible: true }).first().locator('..');
      const amount = (await total.innerText()).match(/(?:[A-Z]{0,3}[$¥€£]|JPY|USD)\s*[\d,.]+/);
      expect(amount, 'Selected PDP total').toBeTruthy();
      const [, hours, minutes, suffix] = rawTime.match(/^(\d+):(\d+)\s*(AM|PM)$/i)!;
      return { date: selectedDate, time: (Number(hours) % 12 || 12) + ':' + minutes + ' ' + suffix.toUpperCase(), price: amount![0], actions };
    }
    await page.getByRole('button', { name: /^Date\b/i }).first().click();
  }
  throw new Error('No distinct bookable date in the displayed calendars.');
}

type Schedule = Awaited<ReturnType<typeof selectSchedule>>;

async function checkSummary(page: Page, selection: Schedule, cart = false) {
  const [, month, day, year] = selection.date.replace(',', '').replace(',', '').split(' ');
  const date = cart ? month.slice(0, 3) + ' ' + day + ', ' + year : month + ' ' + day + ' ' + year;
  for (const value of [tour, option, date, selection.time, cart ? 'Adult x2' : '2 Adults', selection.price]) {
    await expect(page.getByText(value, { exact: false }).filter({ visible: true }).first()).toBeVisible();
  }
}

async function openCheckout(page: Page) {
  await openPdp(page);
  const selected = await selectSchedule(page);
  await selected.actions.getByText('Book Now', { exact: true }).click();
  await expect(page).toHaveURL(/\/checkout\b/);
  await expect(page.getByText('Contact information', { exact: true })).toBeVisible();
  return selected;
}

const field = (page: Page, name: string) => page.getByText(name, { exact: true }).locator('../..').locator('input');
const phone = (page: Page) => page.locator('input[type="tel"]');
const notes = (page: Page) => page.getByPlaceholder(/special requests/i);
const detail = (page: Page) => page.locator('textarea:visible:not([placeholder*="special requests"])');
const click = (page: Page, label: string) => page.getByText(label, { exact: true }).filter({ visible: true }).click();

async function chooseGender(page: Page) {
  await page.getByPlaceholder('Select gender').click();
  await click(page, 'Prefer not say');
}

async function fillContact(page: Page, options: { number?: string; gender?: boolean; dietary?: 'Yes' | 'No' } = {}) {
  await field(page, 'Full name').fill('QA Tester');
  const email = field(page, 'Email');
  if (await email.isEditable()) await email.fill('qa.tester@example.com');
  if (options.gender !== false) await chooseGender(page);
  await click(page, 'Select country');
  await page.getByText(/^United States\s*\+1$/).click();
  await phone(page).fill(options.number ?? '2025550147');
  await click(page, options.dietary ?? 'No');
}

async function expectBlocked(page: Page) {
  await click(page, 'Continue');
  await expect(page.getByText(/Almost done! Fill in the required details to continue/i)).toBeVisible();
  await expect(page.getByText('Select your payment method', { exact: true })).toBeHidden();
}

async function reachPayment(page: Page) {
  await click(page, 'Continue');
  await expect(page.getByText('Select your payment method', { exact: true })).toBeVisible();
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

