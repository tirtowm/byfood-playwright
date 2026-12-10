# byFood Playwright QA project

Playwright/TypeScript suite for the byFood test environment and **The Ultimate Osaka Night Tour** PDP.

## Project structure

```text
byfood-qa/
  tests/
    pdp.spec.ts                  # BF-01–BF-12
    booking-flow.spec.ts         # BF-13–BF-25
    checkout-validation.spec.ts  # BF-26–BF-31
  README.md
  test-notes.md
```

## Install

```bash
npm install
npx playwright install chromium
```

Copy `.env.example` to `.env` to adjust the test environment or PDP. `.env` is ignored by Git.

## Run

```bash
npm test
npm run test:headed
npx playwright test byfood-qa/tests/pdp.spec.ts
```

The booking flow must stop at **Select your payment method**. Do not click the final booking CTA on that screen.

## Current environment limitation

On 9 December 2026, headless Chromium received HTTP 403 and a Cloudflare “Just a moment…” interstitial from the test PDP. Specs skip with an explicit reason when this is detected. The spreadsheet records earlier interactive exploration and notes that some booking and checkout scenarios need stable selectors or dedicated fixtures. See [test-notes.md](test-notes.md).
