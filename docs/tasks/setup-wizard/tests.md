# Tests: Setup wizard (DUB-21)

| AC | Test | Where |
| --- | --- | --- |
| AC1 | opens on first launch with the Settings steps in order; Profile has no Skip | tests/ui/setup-wizard.test.tsx |
| AC2 | keeps Next off and says why while the name is wrong | same |
| AC3 | Next, Back and Skip move through the steps; Finish saves without a relay and opens Projects | same |
| AC3 | `a_profile_needs_no_relay_address` | tests/contract/core_profile.rs |
| AC4 | Lines recognition offers the models; the download goes on after Finish | tests/ui/setup-wizard.test.tsx |
| AC5 | Settings ends with Setup; Run setup again; Cancel changes nothing; Finish saves | same |
| AC6 | every Settings group has a wizard step, in the same order | same |
| AC7 | a profile without a relay opens Settings without an error; "is skipped once a profile exists" | same; tests/ui/host-flow.test.tsx |
| AC8 | Manual against the canvas | gameplay-tests.md GP5 |

Changed test: host-flow.test.tsx's two first-launch tests asked for a relay server and a Continue button; the wizard replaces that screen (Jakub, 16 Dec), so they are removed in their own commit and covered here.
