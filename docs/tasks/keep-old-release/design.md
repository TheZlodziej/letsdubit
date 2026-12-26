# DUB-170: the old download stays until the new one is complete

On 26 Dec, 12:26 UTC, GitHub timed out while it received the Windows installer of the dev build. The release step had deleted the old release first, so there was no download, and no update for the app to find, until the step was run again. On main that would be every player's download.

## Now

`scripts/publish-release.mjs` does what the step did in Bash, in another order:

1. Every file goes to a draft, `desktop-latest-next` or `desktop-dev-next`, which only people with write access see. A failed upload is tried again, three times in all.
2. It checks that the draft has every file, whole.
3. Only then is the old release deleted, with its tag, and the draft gets its name and is published. If GitHub refuses that, it's tried again, five times in all.

If 1 or 2 fails, the step fails and the old release is untouched. Between deleting and publishing there is no release for a second or two: GitHub has no way to swap two. A draft left by a failed run is deleted by the next one.

The names, addresses, What's new and latest.json stay as they are, and so do Windows, macOS and Linux builds.

Tests: `tests/deploy/publish-release.test.ts`, with a stand-in for GitHub.
