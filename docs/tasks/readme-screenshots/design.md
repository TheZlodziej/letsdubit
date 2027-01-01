# DUB-211: README pictures that stay up to date

Jakub, 1 Jan: "update readme with new screenshots. Whenever UI changes, always update the readme screenshots and
description. I also don't like that there is no clear distinction between mobile and desktop version (e.g. record your lines
screen). No information that only the host needs the app and everyone else can just use" (a browser).

## What changes

- "Who needs the app?" comes before "How to play": only the host installs the app, everyone else uses a browser.
- Each step says who does it and where. "Record your lines" has "On a computer" and "On a phone", each with its picture.
- Phone pictures have a phone around them, and the browser one has an address bar, so neither passes for the desktop app.
- `pnpm screenshots` takes all the pictures again (`tools/screenshots`), from the app's UI with the tests' stand-ins. Before,
  the page that made them was thrown away. Playwright is not a dependency: only who takes pictures needs it.
- CLAUDE.md has the rule: a UI change updates the README in the same pull request.

## Tests

`tests/docs/readme.test.ts`: only the host is said before "How to play", computer and phone have their own headings and
pictures, and every picture is one the command takes.
