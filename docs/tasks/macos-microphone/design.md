# DUB-69: The Mac app can use the microphone

Jakub, 21 Dec: "macos does not detect microphone".

## What happens

macOS gives an app the microphone only when the app declares it, in two places. The published Mac build (`desktop-dev`, 0.1.72) has neither:

1. Its `Info.plist` has no `NSMicrophoneUsageDescription`, the text macOS shows when it asks for the microphone. Without it macOS never asks.
2. It is signed with the hardened runtime (Tauri's default, also for our ad-hoc signature) and no entitlements. The hardened runtime refuses the microphone unless the signature has `com.apple.security.device.audio-input`.

The web view is not the problem: wry already answers its microphone question with yes, so only macOS's own question is left.

## The fix

- `Info.plist` gets `NSMicrophoneUsageDescription`: "Let’s dub it! uses the microphone to record your lines."
- A new `Entitlements.plist` holds only `com.apple.security.device.audio-input`, and `bundle.macOS.entitlements` in `tauri.conf.json` names it.

No change to the UI, Windows or Linux.

## To know

The builds are ad-hoc signed, so macOS sees each update as a new app and may ask for the microphone again after one. An Apple Developer ID would end that (see desktop-releases/design.md).
