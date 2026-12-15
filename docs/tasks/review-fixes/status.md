# DUB-18 status

| # | Finding | Status | Reproduction / test |
| --- | --- | --- | --- |
| 1 | Try again kills recoverable projects | Fixed | Reproduced: `trying_again_uses_the_copy_already_in_the_project` (tests/contract/core_project.rs) failed with Unreadable |
| 2 | Clip dialog shows old parts | Fixed | Reproduced: "#2 Clip shows the parts after a cut" (tests/ui/review-fixes.test.tsx) showed 1 part instead of 2 |
| 3 | Failed cut reported as success | Fixed | Reproduced: two "#3" tests in tests/ui/review-fixes.test.tsx (editor said "Saved…", row showed nothing) |
