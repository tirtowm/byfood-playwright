# Test notes — byFood QA automation

## Scenario organization

- `tests/pdp.spec.ts`: BF-01–BF-12, covering product content, photos/details, wishlist/share, guests, calendar, time slots, and pricing.
- `tests/booking-flow.spec.ts`: BF-13–BF-25, covering direct booking, cart, contact validation, dietary choices, and notes.
- `tests/checkout-validation.spec.ts`: BF-26–BF-31, covering vouchers, payment-step back navigation, and payment/cancellation information.

## Findings from the supplied execution sheet

- BF-26: the valid voucher produced a ¥1,000 discount on a ¥140,000 JPY subtotal, while the brief says ¥500. The cause is unconfirmed; treat this as a defect investigation and do not encode ¥1,000 as the expected result.
- BF-20: the observed checkout email was read-only, so invalid editable-email validation was not exercised.
- BF-28: no official fixture was available for the ¥1,999/¥2,000 minimum-spend boundary.
- BF-07: confirm the apparent conflict between child guest selection and the option's “20+” eligibility rule with the product owner.
- The supplied sheet records that the final booking CTA was not used. The suite must stop at the payment-method step.

## Automation status and assumptions

The scenario IDs and intent are mapped into the requested three specs. BF-01–03 and BF-08 have executable PDP assertions. Other scenarios remain explicit skipped stubs until the environment is accessible and stable locator/fixture setup is confirmed. This avoids reporting unimplemented or blocked behavior as passing.

On 9 December 2026, headless Chromium received HTTP 403 and a Cloudflare verification interstitial at the test PDP. Specs detect this condition and skip with a clear reason. Booking scenarios need a reusable valid guest/contact fixture; the voucher boundary also needs an approved low-value booking fixture.

## Add next

After access is restored, stabilize date/guest/option locators, build a valid booking-details fixture, automate BF-13 through the payment-method screen, and then implement field-level validation and voucher cases. Investigate BF-26's discount discrepancy with the expected voucher rules before deciding the assertion.
