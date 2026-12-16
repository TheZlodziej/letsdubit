# Plan: Shared protocol

Summary: one std-only crate with the frame types, a small binary reader/writer, file pieces and SHA-256.

| Module / file | Change |
| --- | --- |
| shared/protocol/src/wire.rs | `Writer`, `Reader` (u8, u32, u64, string, bytes; lengths checked against what is left) |
| shared/protocol/src/frames.rs | `ClientFrame`, `RelayFrame`, `Route`, `PlayerInfo`, `ErrorCode`, `DecodeError`, `VERSION`, `MAX_FRAME` |
| shared/protocol/src/chunk.rs | `Chunk`, `split`, `Assembler`, `CHUNK_SIZE` (256 KB) |
| shared/protocol/src/payload.rs | `Payload::{Message, Chunk}` inside `Send`/`Deliver` |
| shared/protocol/src/sha256.rs | SHA-256 (FIPS 180-4) |
| shared/protocol/src/rules.rs | `validate_name`, `name_key`, `normalize_code`, `CODE_ALPHABET`, `MAX_PLAYERS` |

Frame layout: `[version u8][kind u8][fields...]`, integers little-endian, strings and bytes as u32 length + data. Host is peer 0.
Interfaces: none. New dependencies: none.
Commit order: 1. wire + frames 2. sha256 + chunk + payload 3. rules.
Deviations: (filled in during phase 6)
