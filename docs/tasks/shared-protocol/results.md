# Results: Shared protocol

Run 2026-12-13 on Windows 11.

| Check | Covers | Result | Notes |
| --- | --- | --- | --- |
| tests/contract/protocol_frames.rs | AC1, AC2, AC3 | pass | 9 tests incl. 512 random inputs, lying lengths |
| tests/contract/protocol_chunks.rs | AC4, AC5, AC6 | pass | sizes 0, 1, 256 KB +-1, 768 KB, ~1 MB |
| SHA-256 vectors (inline) | AC6 | pass | NIST vectors incl. 1,000,000 x "a" |
| tests/contract/protocol_rules.rs | AC7, AC8 | pass | |
| tests/architecture dependency_rule | AC9 | pass | shared/protocol has no dependencies |

Deviations from plan.md: the assembler stores pieces in a map and checks that the piece count matches the file size, so a forged piece cannot make a player allocate memory for a huge file. Test added for it.
