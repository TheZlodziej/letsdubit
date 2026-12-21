# Design: Setup wizard (DUB-21)

Who: host (desktop app). Browser players never see it.
Problem: "The first launch asks for a relay server before I know what that is. I want the app to walk me through what I can set, and I don't need a server to dub alone."

## Flows

1. First launch: instead of the name-and-relay screen, a setup wizard opens, one step a page, with Back, Next and Skip, and dots for where you are. Steps follow the Settings groups, in Settings order:
   1. Profile: your name (the only step that can't be skipped; the computer ID is made here, unseen).
   2. Audio: pick the microphone, Test mic, Hear myself.
   3. Appearance: System, Light or Dark, applied at once.
   4. Storage: the projects folder and the Library folder (DUB-59), each showing the default; Change opens the folder picker.
   5. Lines recognition: pick a speech model; Download now, or Later (the default). Downloading goes on after the wizard ends.
   Finish saves everything and opens Projects.
2. Settings: a last group at the very bottom, "Setup", with "Run setup again". It opens the wizard filled with the current values; Finish saves, Cancel (top right) leaves everything as it was.
3. Kept in step with Settings: every Settings group except Setup has a wizard step, in the same order. A new setting added to Settings goes into its group's step (a test checks the two lists match).
4. Connection (relay server, browser link base) leaves Settings and the wizard: where to host moves to Host a party (DUB-22).

Edge flows:
- Closing the app mid-wizard: nothing saved; the wizard opens again next time.
- An existing profile from before (name and relay): no wizard; the relay address is kept for Online hosting.
- A folder that can't be written: the Storage step says why and Next stays off until another is picked or the default is restored.
- Model download fails: the step says so and offers Try again or Later.

## Screens and states

- New: "H0 Setup" artboards (one per step, plus the Setup group in H1 Settings). Built from existing components: split form layout of H0, set-group fields from Settings, the model list from Settings, mic panel from Settings. Proposed sheet changes: step dots, Skip as a text button.
- H1 Settings: Connection group removed; Setup group added at the bottom.

## What it touches

- Project data: none. Profile: relay address no longer required to finish setup.
- Network messages: none.
- Adapters: none new (profile store, folder picker, mic, speech model, all existing).
- Platform specifics: folder picker per OS, mic permission prompt on macOS during the Audio step.
