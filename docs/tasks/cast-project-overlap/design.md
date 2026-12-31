# DUB-205: Cast and Project no longer overlap in the lobby

Jakub, 31 Dec: "cast and project overlaps each other sometimes"

## Why

The Cast heading could shrink to nothing, so "Project" was drawn over it. In a player's lobby this happened whenever a long project name filled the row. In the host's it happened only in a narrow band of window widths, just above where the word "Project" is hidden.

## What happens

- The heading keeps its width at every size, in the host's lobby and in a player's.
- A long project name is cut with "…" instead.

Test: `tests/ui/last-small-slips.test.tsx`.
