import { expect, test, type Locator, type Page, type Response } from '@playwright/test';

const pdpPath = process.env.PDP_PATH ?? '/experiences/the-ultimate-osaka-night-tour-254';
const tour = 'The Ultimate Osaka Night Tour';
export const option = 'Ultimate Osaka Night Experience';
const slotPattern = /^\d{1,2}:\d{2}\s*(AM|PM)$/i;
const datePattern = /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), [A-Za-z]+ \d{1,2}, \d{4}$/;

async function checkAccess(response: Response | null, stage: string, title = '') {
  if (!response) throw new Error(stage + ': no HTTP response');
  const headers = await response.allHeaders();
  const diagnostic = stage + ': HTTP ' + response.status() + ', CF-Ray=' +
    (headers['cf-ray'] ?? 'unavailable') + ', UTC=' + new Date().toISOString();
  test.skip(response.status() === 403 || headers['cf-mitigated'] === 'challenge' ||
    /just a moment/i.test(title), 'Environment access blocked. ' + diagnostic);
  expect(response.ok(), diagnostic).toBe(true);
}

export async function openPdp(page: Page, path = pdpPath) {
  const response = await page.goto(path);
  await checkAccess(response, 'PDP', await page.title());
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(tour);
}

export const dateButton = (page: Page) => page.getByRole('button', { name: /^Date\b/i }).first();

export async function calendarDays(page: Page) {
  const calendars = page.getByRole('table').filter({ hasText: 'SuMoTuWeThFrSa', visible: true });
  if (!(await calendars.first().isVisible())) await dateButton(page).click();
  const cells = calendars.locator('tbody td');
  await expect(cells.first()).toBeVisible();
  const days = await cells.evaluateAll(elements => elements.flatMap((cell, index) => {
    const text = cell.textContent?.trim() ?? '';
    if (!/^\d{1,2}$/.test(text)) return [];
    const control = cell.firstElementChild || cell;
    const style = getComputedStyle(control);
    const enabled = !control.closest(':disabled, [aria-disabled="true"]') &&
      style.cursor === 'pointer' && !style.textDecorationLine.includes('line-through');
    return [{ index, text, enabled }];
  }));
  return { cells, days };
}

export async function getEnabledDays(calendar: Locator): Promise<string[]> {
  await expect(calendar.locator('thead')).toBeVisible();
  return calendar.locator('tbody td').evaluateAll((cells) =>
    cells
      .map((td) => (td.textContent || '').trim())
      .filter((text, i) => {
        const style = getComputedStyle(cells[i].firstElementChild || cells[i]);
        return /^\d{1,2}$/.test(text) && !style.textDecorationLine.includes('line-through') && style.cursor === 'pointer';
      })
  );
}

export async function chooseTime(page: Page, slotIndex: number) {
  const slot = page.getByText(slotPattern).filter({ visible: true }).nth(slotIndex);
  const rawTime = (await slot.innerText()).trim();
  await slot.click();
  const date = await page.getByText(datePattern).filter({ visible: true }).first().innerText();
  const cartAction = page.getByText('Add to Cart', { exact: true }).filter({ visible: true });
  const actions = cartAction.locator('../..');
  const total = page.getByText('Total', { exact: true }).filter({ visible: true }).first().locator('..');
  const amount = (await total.innerText()).match(/(?:[A-Z]{0,3}[$¥€£]|JPY|USD)\s*[\d,.]+/);
  expect(amount, 'Selected PDP total').toBeTruthy();
  const [, hours, minutes, suffix] = rawTime.match(/^(\d+):(\d+)\s*(AM|PM)$/i)!;
  return { date, time: (Number(hours) % 12 || 12) + ':' + minutes + ' ' + suffix.toUpperCase(), price: amount![0], actions };

}

export async function selectSchedule(page: Page, excludeDate?: string, preferLater = false, minimumSlots = 1) {
  const { cells, days } = await calendarDays(page);
  const available = days.filter(day => day.enabled);
  // Clicking an already selected date may leave the calendar open without a request.
  const oldDay = excludeDate?.match(/ (\d{1,2}), \d{4}$/)?.[1];
  for (const candidate of preferLater ? available.reverse() : available) {
    if (candidate.text === oldDay) continue;
    await calendarDays(page);
    const [response] = await Promise.all([
      page.waitForResponse(r => /\/api\/public\/events\/\d+\/\d+\/\d+\//.test(new URL(r.url()).pathname)),
      cells.nth(candidate.index).click(),
    ]);
    await checkAccess(response, 'Availability');
    const slots = page.getByText(slotPattern).filter({ visible: true });
    const empty = page.getByText(/no (available |starting )?(time slots|times)|no availability/i);
    await expect(slots.first().or(empty).first()).toBeVisible();
    if (await slots.count() >= minimumSlots) return chooseTime(page, 0);
  }
  throw new Error('No matching bookable schedule in the displayed calendars.');
}

export async function bookSelectedOption(page: Page, selected: Schedule) {
  await selected.actions.getByText('Book Now', { exact: true }).click();
  await expect(page).toHaveURL(/\/checkout\b/);
  await expect(page.getByText('Contact information', { exact: true })).toBeVisible();
}

export type Schedule = Awaited<ReturnType<typeof chooseTime>>;

export async function checkSummary(page: Page, selection: Schedule, cart = false) {
  const [, month, day, year] = selection.date.replace(/,/g, '').split(' ');
  const date = cart ? month.slice(0, 3) + ' ' + day + ', ' + year : month + ' ' + day + ' ' + year;
  for (const value of [tour, option, date, selection.time, cart ? 'Adult x2' : '2 Adults', selection.price]) {
    await expect(page.getByText(value, { exact: false }).filter({ visible: true }).first()).toBeVisible();
  }
}

export async function selectJapaneseYen(page: Page) {
  const currency = page.getByRole('button', { name: 'Select currency' });
  if ((await currency.innerText()).trim() !== 'JPY') {
    await currency.click();
    await click(page, 'Japanese Yen');
    await expect(currency).toHaveText('JPY');
    await page.getByRole('button', { name: 'Close' }).click();
  }
}

export async function openCheckout(page: Page, options: { jpy?: boolean; path?: string } = {}) {
  await openPdp(page, options.path);
  if (options.jpy) await selectJapaneseYen(page);
  const selected = await selectSchedule(page);
  await bookSelectedOption(page, selected);
  return selected;
}

export const field = (page: Page, name: string) => page.getByText(name, { exact: true }).locator('../..').locator('input');
export const phone = (page: Page) => page.locator('input[type="tel"]');
export const click = (page: Page, label: string) => page.getByText(label, { exact: true }).filter({ visible: true }).click();

export async function chooseGender(page: Page) {
  await page.getByPlaceholder('Select gender').click();
  await click(page, 'Prefer not say');
}

export async function fillContact(page: Page, options: { number?: string; gender?: boolean; dietary?: 'Yes' | 'No' } = {}) {
  await field(page, 'Full name').fill('QA Tester');
  const email = field(page, 'Email');
  if (await email.isEditable()) await email.fill('qa.tester@example.com');
  if (options.gender !== false) await chooseGender(page);
  await click(page, 'Select country');
  await page.getByText(/^United States\s*\+1$/).click();
  await phone(page).fill(options.number ?? '2025550147');
  await click(page, options.dietary ?? 'No');
}

export async function reachPayment(page: Page) {
  await click(page, 'Continue');
  await expect(page.getByText('Select your payment method', { exact: true })).toBeVisible();
}
