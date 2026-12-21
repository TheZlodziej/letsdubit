# DUB-60 tests

Written failing first: `core::id::Id` was there with `todo!()`, and every core type that holds a character or line id
was switched to it, so the tests below compile and fail on the missing id.

| AC | Tests | Level |
| --- | --- | --- |
| AC1 | `client/core/src/detect.rs`: `every_character_and_line_gets_its_own_random_uuid`; `id.rs`: `a_new_id_is_a_version_4_uuid_from_the_random_bytes` | Unit |
| AC2 | `client/core/src/id.rs`: `a_uuid_reads_back_as_the_same_text_in_lowercase`, `what_is_not_a_uuid_does_not_parse`; `client/adapters/codec-json`: clip and take messages carry UUID text | Unit, contract |
| AC3 | `client/core/src/id.rs`: `an_older_id_reads_as_the_same_uuid_every_time`; `client/adapters/project-folder`: `an_older_projects_ids_read_as_uuids_and_its_takes_follow_them` | Unit, integration |
| AC4 | `client/adapters/project-folder`: `an_older_projects_ids_read_as_uuids_and_its_takes_follow_them` (take listed and its WAV renamed, Mute) | Integration |
| AC5 | `tests/contract/core_original.rs`: `older_original_takes_point_at_the_uuids_their_ids_read_as` | Contract |
| AC6 | `tests/ui/uuid-ids.test.ts` | UI |

Changed to build with ids (they used `"v1"`, `"a"`, … as text): the core's unit tests, `tests/contract/core_*.rs`, the
project folder, codec, wasm and desktop tests. They now make ids with `Id::read("a")`, and Find lines' tests compare
characters by their order rather than by `v1`.

`tests/architecture` stays green: the id type is standard library only.
