# Jakub's requests: done and not done

Every request, newest first. Status is one of: **Done** (with the commit), **In progress**, **Not started**, **Can't reproduce**.

## 14 Dec, evening (Find lines round)

| Request | Status | Notes |
| --- | --- | --- |
| YouTube link in New project, with start and end marks so only that part downloads | Not started | Next after DUB-7. Needs a downloader tool (yt-dlp): I'll ask before adding it. |
| Settings don't scroll on a small screen | Done | DUB-7 branch, regression test in tests/ui/regressions.test.ts |
| Speech model in Settings: no AI model names, just one plain name; no status | Done | Now "Lines recognition model", shows Downloaded (611 MB) or Download; regression test in tests/ui/find-lines.test.tsx |
| Keep this log | Done | This file |
| "No characters yet", "No lines yet" and "Pick a line…" styled like "No projects yet" | Done | DUB-7 branch, regression test in tests/ui/line-editor.test.tsx (round 3) |
| Find lines runs when a project is created, not in the editor; the editor opens only once it finished (0 lines is fine) | Done | New project takes the hints and needs the model; the row shows each step; no Edit until done. Tests in tests/ui/find-lines.test.tsx and tests/contract/core_speech.rs |
| "Can't find lines: can't write down the words: Generic whisper error … -6" | Done | A bug in whisper-rs's stop handling; replaced, with a regression test in client/adapters/whisper |
| No right-click menu on the video | Done | DUB-7 branch, regression test (round 3) |
| Line recognition tested with several voice actors and checked | Done | 3-voice clip: 81 of 84 words right, line times within 0.4 s, the male voice always right, the two female voices mixed up on 2–3 of 8 lines. docs/tasks/line-detection/results.md |
| "i want the accurate one" (speech model) | Done | Whisper large-v3-turbo |

## 14 Dec, line editor round 2 (DUB-8, commit 643ca93)

| Request | Status | Notes |
| --- | --- | --- |
| Sound missing after rewinding | Can't reproduce | Waiting for which project and where you clicked |
| Remove the project name field from the line editor | Done | 643ca93 |
| Splitters to resize the editor's areas | Done | 643ca93 |
| Merge lines | Done | 643ca93 (Merge with next, Split at playhead) |
| Check the design for what's missing | Done | 643ca93 (Loop line, Original waveform lane, track menu) |
| Ctrl+scroll zooms the timeline | Done | 643ca93 |
| Add and move lines on the timeline (right-click menu, drag and drop) | Done | 643ca93 |
| A picture from the video on each project row | Done | 643ca93 |
| Rename a character by clicking its name, no Rename button | Done | 643ca93 |
| Colour picker for characters | Done | 643ca93 |
| Volume control for the video | Done | 643ca93 |
| Port 1420 already in use | Done | My test copy now uses port 1520 |

## Standing rules

- Every mistake Jakub points out gets a regression test that fails without the fix.
- Ask before pushing or merging. Never commit to main or dev.
