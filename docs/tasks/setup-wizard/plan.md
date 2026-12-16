# Plan: Setup wizard (DUB-21)

| Module | Change |
| --- | --- |
| client/core profile | `Profile::new` accepts an empty relay address (a typed one is still checked) |
| client/ui features/setup | `SetupWizard`: steps list, one step a page, Back / Skip / Next / Finish, Cancel when run again; reuses MicField, SpeechModel, the theme switch and the folder row from Settings |
| client/ui features/settings | Group bodies moved into small shared pieces; Setup group last with Run setup again; empty relay allowed |
| client/ui App | No profile, or Run setup again: the wizard; theme applied while picking |
| features/welcome | Removed (the wizard replaces it) |

Deviations:
- The Connection group stays in Settings until DUB-22 moves the relay address into Host a party, so hosting keeps working in between. An empty relay is allowed there.
- When run again, Profile has Skip too (the name is already filled in); on first launch it has none.
- Three test changes in their own commits: the old first-launch tests removed, one ambiguous Download click, and the Settings section list gaining Setup.
