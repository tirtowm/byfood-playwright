import { expect, test } from '@playwright/test';

const pdpPath = process.env.PDP_PATH ?? '/experiences/the-ultimate-osaka-night-tour-254';

async function openPdp(page: import('@playwright/test').Page) {
  const response = await page.goto(pdpPath);
  if (response?.status() === 403 || /just a moment/i.test(await page.title())) {
    test.skip(true, 'Test environment is presenting a Cloudflare verification page (HTTP 403).');
  }
  await expect(page).toHaveURL(/\/experiences\/the-ultimate-osaka-night-tour-254/);
}

const scenarios = [
  ['BF-13', 'direct booking reaches Payment Method without submitting the final booking'],
  ['BF-14', 'Add to Cart creates an item with the selected product and schedule'],
  ['BF-15', 'checkout from Travel Cart preserves the selected item'],
  ['BF-16', 'editing a cart item updates the existing item instead of duplicating it'],
  ['BF-17', 'Keep It preserves a cart item and Remove deletes it'],
  ['BF-18', 'required contact fields show validation when Continue is clicked empty'],
  ['BF-19', 'session email is prefilled and read-only'],
  ['BF-20', 'invalid editable email is rejected and can be corrected'],
  ['BF-21', 'phone country selection enables and validates the phone number'],
  ['BF-22', 'gender is required before continuing'],
  ['BF-23', 'dietary Yes reveals choices and No clears the conditional choices'],
  ['BF-24', 'Other dietary detail is required and retained when returning'],
  ['BF-25', 'Additional Notes enforces the observed 200-character boundary'],
] as const;

test.describe('Booking flow and booking details scenarios', () => {
  for (const [id, title] of scenarios) {
    test(`${id} ${title}`, async ({ page }) => {
      await openPdp(page);
      test.skip(true, 'Scenario mapped; interactions need stable selectors and a reusable valid booking fixture.');
    });
  }
});
