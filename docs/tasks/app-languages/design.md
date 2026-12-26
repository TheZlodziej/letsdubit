# DUB-181: App languages and messages that read as speech

Jakub, 26 Dec: "Add different app languages based on yaml files. The language should be chosen in wizard first. Add support for english and polish for now. Save information about necessity of adding translations (and using translated text) for every UI component" and "look at every message and and correct it if its wrong. I dont like the “Error: {text}” or “{name}: {reason}” format".

## Languages

- **Files** One YAML file for a language in `client/ui/src/language`, by sections. The build turns them into the app's own data (`client/ui/yaml.ts`), so the app has no YAML reader in it. A new file is a new language.
- **Use** `t("section.name", values)`. The library is `Intl` only: plural forms, numbers, months and names of languages come from the browser.
- **Choice** The setup wizard's first step, and Settings, Appearance for those who already use the app. It shows at once and is kept with Finish or Save, on this computer. The wizard starts in the computer's language.
- **Before a choice** Someone who already uses the app stays in English. A player's page follows the browser.
- **Desktop and server** They answer with codes and values ("@port_used"), in `reason.rs`, and the UI says them. An error without a code is "an unexpected error happened (…)" with its own words.

## Messages

The formats, with examples in both languages, are in [messages.md](../../messages.md). All messages were read and rewritten to them; labels stay as they were.

## Stays in English

- What becomes part of a project or an export: "Person 1", which the host renames, and the "Original voice" folder.
- The Mac's own menu, and what the server and the app write to their logs.

Tests: `tests/ui/languages.test.ts`, `tests/ui/reasons.test.ts`, `tests/ui/app-language.test.tsx`, `reason.rs`, `coded.rs`.
