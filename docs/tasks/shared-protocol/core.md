# Core: Shared protocol

Core sentence: The relay and every client can encode and decode every lobby, routing and file-piece message with one shared standard-library crate, so that features can send anything without knowing how it travels.

## Acceptance criteria

AC1 Given any client or relay frame, when it is encoded and decoded, then the result equals the original.
AC2 Given a frame with another protocol version, when it is decoded, then the error says the version does not match.
AC3 Given truncated, malformed or oversized bytes, when they are decoded, then decoding returns an error and never panics.
AC4 Given a file of any size (including 0 bytes and exact multiples of 256 KB), when it is cut into pieces and the pieces arrive in any order, then the rebuilt file equals the original and every piece is at most 256 KB.
AC5 Given some pieces are missing, when the receiver is asked, then it lists exactly the missing piece numbers.
AC6 Given a piece whose data was changed, when the file is finished, then the checksum check fails.
AC7 Given a name, when it is checked, then it is trimmed, 1 to 24 characters, has no control characters, and compares ignoring case.
AC8 Given a lobby code typed by a player, when it is normalized, then case, spaces and the dash do not matter, and only three letters followed by three digits pass (shown as KXR-428, as in the design canvas).
AC9 Given the protocol crate, when the tests run, then it uses no third-party crate.

## In scope

shared/protocol: frame types, binary encoding with a version byte, size limit, file pieces, SHA-256, name and code rules, max players (8).

## Deferred to backlog

Flow control and acknowledgements (DUB-10), game message types (each feature).

## Modules touched (rough)

shared/protocol, tests/contract.
