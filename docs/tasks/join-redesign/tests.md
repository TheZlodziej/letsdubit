# Tests: Join a party redesign (DUB-35)

| AC | Test | Where |
| --- | --- | --- |
| AC1 | browser Join has no sidebar and shows the picture | tests/ui/join-redesign.test.tsx |
| AC2 | desktop Join has no picture | same |
| AC3 | no Allowed label | same |
| AC4 | blocked and missing: picker disabled, red line, Join party off | same |
| AC5 | Try again asks again and turns Join party on | same |
| AC6 | wizard steps are dashes (stylesheet rule) and keep their names | same |

Changed tests: ui-feedback.test.tsx expected the app layout with a sidebar on browser Join; DUB-35 brings the split screen back. review-fixes.test.tsx checks the phone sidebar in the lobby, since Join has none now. player-flow.test.tsx looked for "Allowed" and the old blocked help text; both are gone by design (Jakub, 18 Dec). setup-wizard.test.tsx reads step names from the dashes' hidden labels.
