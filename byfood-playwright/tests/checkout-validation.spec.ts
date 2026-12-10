import { expect, test } from '@playwright/test';

const pdpPath = process.env.PDP_PATH ?? '/experiences/the-ultimate-osaka-night-tour-254';

const scenarios = [
  ['BF-26', 'valid voucher applies the documented ¥500 discount'],
  ['BF-27', 'invalid voucher is rejected and valid correction applies once'],
  ['BF-28', 'voucher minimum spend boundary is checked at ¥1,999 and ¥2,000'],
  ['BF-29', 'the same voucher cannot apply a duplicate discount'],
  ['BF-30', 'Back preserves booking details and the payment summary'],
  ['BF-31', 'pay-later and cancellation deadlines remain consistent through payment selection'],
] as const;

test.describe('Checkout, voucher, and payment scenarios', () => {
  for (const [id, title] of scenarios) {
    test(`${id} ${title}`, async ({ page }) => {
      const response = await page.goto(pdpPath);
      if (response?.status() === 403 || /just a moment/i.test(await page.title())) {
        test.skip(true, 'Test environment is presenting a Cloudflare verification page (HTTP 403).');
      }
      await expect(page).toHaveURL(/\/experiences\/the-ultimate-osaka-night-tour-254/);
      test.skip(true, 'Scenario mapped; checkout interactions need stable selectors and a reusable valid booking fixture.');
    });
  }
});
