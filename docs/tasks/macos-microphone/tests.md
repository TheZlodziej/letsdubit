# DUB-69: tests

| What | Test |
| --- | --- |
| The Mac app says why it wants the microphone | tests/deploy/macos-microphone.test.ts |
| The Mac app is signed with the microphone entitlement, and only that one (since DUB-90, also the three its shipped programs need) | tests/deploy/macos-microphone.test.ts |

macOS's own question can't be tested in CI: see gameplay-tests.md.
