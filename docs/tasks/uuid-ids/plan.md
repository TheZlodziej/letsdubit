# Plan: DUB-60 character and line ids are UUIDs

Summary: the core gets `Id` (16 bytes, std only) for character and line ids; Find lines makes them with the Random
port; adapters turn ids into text and back with `Id::read`, which also reads older ids as fixed UUIDs.

| Module / file | Change |
| --- | --- |
| client/core/src/id.rs (new) | `Id::new(random)` (version 4), `Id::parse` (UUID text only), `Id::read` (UUID, or a fixed version 8 UUID from older text: 128-bit FNV-1a), `Display` lowercase with dashes |
| client/core/src/detect.rs, speech.rs | `script(..., random)`, `find_and_save(..., random, ...)`: fresh UUIDs for characters and lines |
| client/core/src/{script, game, take, original, export, host, player, project}.rs | `String` → `Id` for every character and line id; `OriginalTake::character` is `Option<Id>` |
| client/core/src/profile.rs | `new_install_id` uses `Id::new` |
| client/core/src/ports | `TakeStore`, `TakeSink`, `ClipStore` take `&Id` |
| client/adapters/project-folder | script, takes, Mute read with `Id::read`, written as UUIDs; `load_takes` renames older `takes/<id>.wav` to the UUID once and saves takes.json; `take_path(project, &Id)`; clips no longer check ids (a UUID is always a plain file name) |
| client/adapters/codec-json, client/wasm | ids as UUID text in messages and clip lists |
| client/desktop/src-tauri | commands read ids with `Id::read`; DTOs and export's `about.json` write them as text; Find lines gets `OsRandom` |
| client/ui/src/features/editor/script.ts | `newId` falls back to a version 4 UUID from `crypto.getRandomValues` |

No new interfaces or adapters; no UI change.
