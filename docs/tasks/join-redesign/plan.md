# Plan: Join a party redesign (DUB-35)

| Module | Change |
| --- | --- |
| client/ui features/player useMic | `retry()` opens the mic again |
| client/ui features/player MicPanel | Blocked or missing: disabled picker, Try again, red line |
| client/ui features/join JoinScreen | Browser: split form with the wizard picture. Desktop: centred form. MicField without Allowed |
| client/ui features/setup SetupWizard | Steps as dashes with hidden names |
| client/ui components | `redo` icon; SplitForm.css dashes, centred form, narrow window |
| client/ui App | No sidebar while joining in the browser |
