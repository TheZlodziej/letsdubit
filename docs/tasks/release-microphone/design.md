# DUB-105: Leaving the microphone test lets the microphone go

Jakub, 24 Dec: "when you exit settings (the microphone test tab) it should also stop using your microphone".

## Why

The microphone was on for the whole of Settings and the whole of setup, whichever section or step was open. Leaving Audio for Appearance, or opening Settings at Profile, kept it in use.

## What happens

- In Settings the microphone is on only while Audio is shown, also when a search shows it. Another section, or leaving Settings, turns it off, with Hear myself and a test recording.
- Setup does the same with its Audio step.
- A lobby still has it on, as Microphone is shown there: going there from Settings turns it on again or keeps it on.

## Where

`SettingsView` and `SetupWizard` tell the app whether Audio is shown (`onMic`). `App` opens the microphone only then. It still closes in the same step as the screen changes, so it never closes one the next screen has just opened.
