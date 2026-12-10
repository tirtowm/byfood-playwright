import { expect, Page, test } from '@playwright/test';

const pdpPath = process.env.PDP_PATH ?? '/experiences/the-ultimate-osaka-night-tour-254';

async function openPdp(page: Page) {
  const response = await page.goto(pdpPath);
  if (response?.status() === 403 || /just a moment/i.test(await page.title())) {
    test.skip(true, 'Test environment is presenting a Cloudflare verification page (HTTP 403).');
  }
  await expect(page).toHaveURL(/\/experiences\/the-ultimate-osaka-night-tour-254/);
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

async function fillValidBookingDetails(
  page: Page,
  overrides: {
    fullName?: string;
    gender?: string;
    phone?: string;
    dietary?: 'Yes' | 'No';
    dietaryDetail?: string;
    notes?: string;
  } = {},
) {
  const fullNameInput = page.getByLabel(/Full name/i).or(page.getByPlaceholder(/Full name/i)).first();
  await fullNameInput.fill(overrides.fullName ?? 'QA Tester');

  const genderLabel = overrides.gender ?? 'Prefer not say';
  const genderSelect = page.getByLabel(/Gender/i).first();
  if (await genderSelect.isVisible()) {
    await genderSelect.click();
    await page.getByText(genderLabel, { exact: false }).first().click();
  }

  const countrySelect = page.getByLabel(/Country/i).or(page.getByText(/Country/i)).first();
  if (await countrySelect.isVisible()) {
    await countrySelect.click();
    await page.getByText(/United States/i).first().click();
  }

  const phoneInput = page.getByLabel(/Phone/i).or(page.getByPlaceholder(/Phone/i)).first();
  await phoneInput.fill(overrides.phone ?? '2025550147');

  const dietaryChoice = overrides.dietary ?? 'No';
  await page.getByRole('radio', { name: new RegExp(`^${dietaryChoice}$`, 'i') }).first().check();

  if (dietaryChoice === 'Yes' && overrides.dietaryDetail) {
    const detailInput = page.getByPlaceholder(/detail|specify|other/i).first();
    await detailInput.fill(overrides.dietaryDetail);
  }

  if (overrides.notes !== undefined) {
    const notesInput = page.getByLabel(/Additional Notes/i).or(page.getByPlaceholder(/notes/i)).first();
    await notesInput.fill(overrides.notes);
  }
}

async function removeFirstCartItem(page: Page) {
  const removeIcon = page.getByRole('button', { name: /remove|delete|trash/i }).first();
  if (await removeIcon.isVisible()) {
    await removeIcon.click();
    const confirmRemove = page.getByRole('button', { name: /^Remove$/i }).first();
    if (await confirmRemove.isVisible()) {
      await confirmRemove.click();
    }
  }
}

test.describe('Booking flow and booking details scenarios', () => {
  test('BF-13 direct booking reaches Payment Method without submitting the final booking', async ({ page }) => {
    await openPdp(page);
    await proceedToBookingDetails(page, { dayIndex: 0 });

    await expect(page.getByText(/Ultimate Osaka Night Experience/i).first()).toBeVisible();
    await fillValidBookingDetails(page);

    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Select your payment method/i)).toBeVisible();
    // Stop before clicking the final Book Now / submit CTA
  });

  test('BF-14 Add to Cart creates an item with the selected product and schedule', async ({ page }) => {
    await openPdp(page);
    const selectedDay = await selectDateAndTime(page, { dayIndex: 0 });

    await page.getByRole('button', { name: /^Add to Cart$/i }).first().click();
    await expect(page.getByText(/Item added to your cart/i)).toBeVisible();

    await page.getByRole('button', { name: /Go to Cart/i }).or(page.getByRole('link', { name: /Go to Cart/i })).first().click();
    await expect(page.getByText(/Ultimate Osaka Night/i).first()).toBeVisible();
    await expect(page.getByText(new RegExp(selectedDay)).first()).toBeVisible();

    await removeFirstCartItem(page);
  });

  test('BF-15 checkout from Travel Cart preserves the selected item', async ({ page }) => {
    await openPdp(page);
    const selectedDay = await selectDateAndTime(page, { dayIndex: 0 });

    await page.getByRole('button', { name: /^Add to Cart$/i }).first().click();
    await page.getByRole('button', { name: /Go to Cart/i }).or(page.getByRole('link', { name: /Go to Cart/i })).first().click();

    await page.getByRole('button', { name: /^Book Now$/i }).first().click();
    await expect(page.getByText(/Booking Details/i).first()).toBeVisible();
    await expect(page.getByText(new RegExp(selectedDay)).first()).toBeVisible();
  });

  test('BF-16 editing a cart item updates the existing item instead of duplicating it', async ({ page }) => {
    await openPdp(page);
    await selectDateAndTime(page, { dayIndex: 0 });

    await page.getByRole('button', { name: /^Add to Cart$/i }).first().click();
    await page.getByRole('button', { name: /Go to Cart/i }).or(page.getByRole('link', { name: /Go to Cart/i })).first().click();

    await page.getByRole('button', { name: /^Edit$/i }).first().click();
    await expect(page).toHaveURL(/\/experiences\/the-ultimate-osaka-night-tour-254/);

    const updatedDay = await selectDateAndTime(page, { dayIndex: 1 });
    await page.getByRole('button', { name: /^Add to Cart$/i }).first().click();
    await page.getByRole('button', { name: /Go to Cart/i }).or(page.getByRole('link', { name: /Go to Cart/i })).first().click();

    await expect(page.getByText(new RegExp(updatedDay)).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Edit$/i })).toHaveCount(1);

    await removeFirstCartItem(page);
  });

  test('BF-17 Keep It preserves a cart item and Remove deletes it', async ({ page }) => {
    await openPdp(page);
    await selectDateAndTime(page, { dayIndex: 0 });

    await page.getByRole('button', { name: /^Add to Cart$/i }).first().click();
    await page.getByRole('button', { name: /Go to Cart/i }).or(page.getByRole('link', { name: /Go to Cart/i })).first().click();

    const deleteBtn = page.getByRole('button', { name: /remove|delete|trash/i }).first();
    await deleteBtn.click();
    await page.getByRole('button', { name: /^Keep It$/i }).click();
    await expect(page.getByText(/Ultimate Osaka Night/i).first()).toBeVisible();

    await deleteBtn.click();
    await page.getByRole('button', { name: /^Remove$/i }).click();
    await expect(page.getByText(/Your travel cart is empty/i)).toBeVisible();
  });

  test('BF-18 required contact fields show validation when Continue is clicked empty', async ({ page }) => {
    await openPdp(page);
    await proceedToBookingDetails(page);

    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Almost done! Fill in the required details to continue\./i)).toBeVisible();
    await expect(page.getByText(/Find missing information/i)).toBeVisible();
    await expect(page.getByText(/This field is required/i).first()).toBeVisible();
    await expect(page.getByText(/Booking Details/i).first()).toBeVisible();
  });

  test('BF-19 session email is prefilled and read-only', async ({ page }) => {
    await openPdp(page);
    await proceedToBookingDetails(page);

    const emailInput = page.getByLabel(/Email/i).or(page.locator('input[type="email"]')).first();
    await expect(emailInput).toBeVisible();
    await expect(emailInput).not.toHaveValue('');
    const isReadOnly = await emailInput.evaluate((el) => (el as HTMLInputElement).readOnly);
    expect(isReadOnly).toBe(true);

    await fillValidBookingDetails(page);
    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Select your payment method/i)).toBeVisible();
  });

  test('BF-20 invalid editable email is rejected and can be corrected', async ({ page }) => {
    await openPdp(page);
    await proceedToBookingDetails(page);

    const emailInput = page.getByLabel(/Email/i).or(page.locator('input[type="email"]')).first();
    const isReadOnly = await emailInput.evaluate((el) => (el as HTMLInputElement).readOnly);

    if (isReadOnly) {
      // Session fixture locks email as readOnly; verify it cannot be edited
      await expect(emailInput).toHaveAttribute('readonly', '');
      return;
    }

    await fillValidBookingDetails(page);
    await emailInput.fill('qa@');
    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Booking Details/i).first()).toBeVisible();

    await emailInput.fill('qa.tester@example.com');
    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Select your payment method/i)).toBeVisible();
  });

  test('BF-21 phone country selection enables and validates the phone number', async ({ page }) => {
    await openPdp(page);
    await proceedToBookingDetails(page);

    const phoneInput = page.getByLabel(/Phone/i).or(page.getByPlaceholder(/Phone/i)).first();
    await expect(phoneInput).toBeDisabled();

    await fillValidBookingDetails(page, { phone: '12' });
    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Booking Details/i).first()).toBeVisible();

    await phoneInput.fill('2025550147');
    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Select your payment method/i)).toBeVisible();
  });

  test('BF-22 gender is required before continuing', async ({ page }) => {
    await openPdp(page);
    await proceedToBookingDetails(page);

    const fullNameInput = page.getByLabel(/Full name/i).or(page.getByPlaceholder(/Full name/i)).first();
    await fullNameInput.fill('QA Tester');

    const countrySelect = page.getByLabel(/Country/i).or(page.getByText(/Country/i)).first();
    if (await countrySelect.isVisible()) {
      await countrySelect.click();
      await page.getByText(/United States/i).first().click();
    }

    const phoneInput = page.getByLabel(/Phone/i).or(page.getByPlaceholder(/Phone/i)).first();
    await phoneInput.fill('2025550147');
    await page.getByRole('radio', { name: /^No$/i }).first().check();

    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Booking Details/i).first()).toBeVisible();

    const genderSelect = page.getByLabel(/Gender/i).first();
    await genderSelect.click();
    await page.getByText(/Prefer not say/i).first().click();

    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Select your payment method/i)).toBeVisible();
  });

  test('BF-23 dietary Yes reveals choices and No clears the conditional choices', async ({ page }) => {
    await openPdp(page);
    await proceedToBookingDetails(page);

    await page.getByRole('radio', { name: /^Yes$/i }).first().check();
    await expect(page.getByText(/Halal/i).first()).toBeVisible();
    await expect(page.getByText(/Kosher/i).first()).toBeVisible();
    await expect(page.getByText(/Other/i).first()).toBeVisible();

    await page.getByLabel(/Halal/i).or(page.getByText(/^Halal$/i)).first().click();
    await page.getByRole('radio', { name: /^No$/i }).first().check();
    await expect(page.getByText(/^Halal$/i)).toBeHidden();

    await fillValidBookingDetails(page, { dietary: 'No' });
    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Select your payment method/i)).toBeVisible();
  });

  test('BF-24 Other dietary detail is required and retained when returning', async ({ page }) => {
    await openPdp(page);
    await proceedToBookingDetails(page);

    await fillValidBookingDetails(page, { dietary: 'Yes' });
    await page.getByLabel(/Halal/i).or(page.getByText(/^Halal$/i)).first().click();
    await page.getByLabel(/Other/i).or(page.getByText(/^Other$/i)).first().click();

    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Booking Details/i).first()).toBeVisible();

    const detailInput = page.getByPlaceholder(/detail|specify|other/i).first();
    await detailInput.fill('QA dietary detail');
    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Select your payment method/i)).toBeVisible();

    await page.getByRole('button', { name: /^Back$/i }).click();
    await expect(detailInput).toHaveValue('QA dietary detail');
  });

  test('BF-25 Additional Notes enforces the observed 200-character boundary', async ({ page }) => {
    await openPdp(page);
    await proceedToBookingDetails(page);

    const notesInput = page.getByLabel(/Additional Notes/i).or(page.getByPlaceholder(/notes/i)).first();
    await notesInput.fill('a'.repeat(199));
    await expect(page.getByText(/199 \/ 200/)).toBeVisible();

    await notesInput.fill('a'.repeat(200));
    await expect(page.getByText(/200 \/ 200/)).toBeVisible();

    await notesInput.fill('a'.repeat(201));
    await expect(page.getByText(/201 \/ 200/)).toBeVisible();

    await fillValidBookingDetails(page, { notes: 'a'.repeat(201) });
    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Booking Details/i).first()).toBeVisible();

    await notesInput.fill('');
    await expect(page.getByText(/0 \/ 200/)).toBeVisible();

    await notesInput.fill('a'.repeat(200));
    await page.getByRole('button', { name: /^Continue$/i }).click();
    await expect(page.getByText(/Select your payment method/i)).toBeVisible();
  });
});
