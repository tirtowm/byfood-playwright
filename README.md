# byFood booking tests

Playwright and TypeScript tests for **The Ultimate Osaka Night Tour** on the byFood test environment. The booking flow ends at **Select your payment method**, before the final booking action.

## Install and run

### Prerequisites (Node.js and npm)

This project requires Node.js (LTS) and `npm`, which is bundled with Node.js. Check whether they are already installed in PowerShell:

```powershell
node -v
npm -v
```

If either command is not recognized, install Node.js LTS using one of the options below:

- **Windows (`winget` in PowerShell):**
  ```powershell
  winget install OpenJS.NodeJS.LTS
  ```
- **Installer (Windows, macOS, or Linux):** Download and run the **LTS** installer from [nodejs.org](https://nodejs.org/) (includes `npm`).

After installation completes, open a new PowerShell window and run `node -v` and `npm -v` to confirm both commands are available.

### Project setup and test execution

From the project root in PowerShell, with Node.js and npm installed:

```powershell
npm ci
npx playwright install chromium
npm test
npx playwright test --ui 
```

To inspect the suite or run one booking scenario in a visible browser:

```powershell
npx playwright test --list
npx playwright test tests/booking-flow.spec.ts -g "BF-13" --headed --workers=1
```

## Coverage and test data

| Spec | Scenarios |
|---|---|
| `tests/pdp.spec.ts` | BF-01–12 cover page content, sharing, guest selection, dates, availability and price details. |
| `tests/booking-flow.spec.ts` | BF-13–25 cover direct booking, cart operations, contact validation, dietary requests and notes. |
| `tests/checkout-validation.spec.ts` | BF-26–31 cover voucher rules in JPY, repeat application, back navigation and cancellation terms. |

### PDP schedule and price checks

| Case | What the test verifies |
|---|---|
| BF-09 | Clicking an unavailable day leaves the booking date unchanged. A bookable day then exposes the booking action. This case skips if the displayed calendars contain no unavailable day. |
| BF-10 | After changing from date A to date B, checkout shows date B, its selected time, the guest count and the quoted total. |
| BF-11 | After choosing two different slots on the same date, checkout shows the second time. This check needs a date with at least two slots. |
| BF-12 | In JPY, both the booking panel and Price Details show a total equal to three adult fares plus one child fare. |

All three specs use `tests/booking-helpers.ts` to open the PDP. Schedule selection and checkout navigation also use shared helpers. Tests use Tokyo time. Cart tests require an empty test cart and clean up the item they create.

The defaults target the assigned test PDP. To configure a local run, copy `.env.example` to `.env` if you do not already have one. Keep `BASE_URL` on the test environment and `PDP_PATH` on the assigned tour. BF-28 accepts approved fixture paths through `BELOW_MIN_PDP_PATH` and `EXACT_MIN_PDP_PATH`. Each case skips when its path is absent and checks its exact subtotal before applying the voucher. BF-19 and BF-20 require different email states. BF-31 requires a schedule offering deferred payment.

## Execution evidence

Playwright retains screenshots and traces for failures under `test-results/`. For PDP navigation and availability requests, HTTP 403 or a detected Cloudflare challenge marks the current test as skipped. The skip reason records the stage, HTTP status, UTC timestamp and CF-Ray when available. Report these details to the byFood access contact. A skip leaves the affected business checks unverified. The recorded blocker, exploratory findings and remaining checks are in [test-notes.md](test-notes.md).

For submission, include the project or repository link, the one-page notes and the complete, unedited AI conversation history.
