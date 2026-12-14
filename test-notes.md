# Test notes | The Ultimate Osaka Night Tour

Test Scenario: https://docs.google.com/spreadsheets/d/1VM-wdsJp4MoD-MqNEQ_r00-nq2aqW96m5TBVv9Wmxu4/edit?usp=sharing

## What the suite checks and why

- **Tour selection (BF-01–12).** I prioritized product details, guest limits, unavailable dates, slot changes and mixed adult/child fares. A traveler could otherwise reach checkout with the wrong tour, time or price.
- **Booking and contact details (BF-13–25).** I included direct booking and cart checkout, including edits and removal. I also included missing or invalid contact details, dietary requests and notes of 199, 200 and 201 characters to catch validation errors and lost input.
- **Vouchers and payment selection (BF-26–31).** I included valid, invalid and repeated codes, the ¥2,000 minimum, Back navigation and pay-later terms. These checks target incorrect totals and unexpected changes before payment.

## Findings and execution status

All Bug and Suggestions already noted at https://docs.google.com/spreadsheets/d/1Jgm_NI-0wzlMWjO3J0R0tx1_sTKmC-GybXp58l4aToI/edit?gid=0#gid=0

**Voucher discrepancy.** On 8 December 2026, interactive checkout showed the same result for two dates. For two adults at ¥140,000, the supplied code deducted ¥1,000, leaving ¥139,000. The brief specifies ¥500, so BF-26 expects ¥139,500. The cause is unconfirmed.

**Access blocker.** On 11 December, BF-13 reached the PDP, then received HTTP 403 when requesting availability in both headed and headless Chromium. One response carried `cf-mitigated: challenge` and Ray ID `a680f6ff09639d15-SIN`. The revised helper skips a test on HTTP 403 or a detected Cloudflare challenge at either stage and records the stage, status, UTC time and available Ray ID. Type checking passed and Playwright discovered 37 tests. Live verification of the revised checks is pending.

## Assumptions and next checks

For now, all scenario that impacted by cloudflare 403 issue are scripted manually from UI with help by AI and not tested yet, all this scenario are skipped when it is impacted by cloudflare 403 issue. 
For Playwright tests we have to wait until cloudflare issue resolved.

If i got more time, actually right now im very curious about my playwright project result, because of that maybe if i got a whitelisted IP, i can check my project and want to solve if any error with my code. 
And for the second, I need to confirm the issue with byFood team, how actually the business flow and business rules works on this system. Based on that I can create a better scenario without any assumptions, and testing with bigger scope.



