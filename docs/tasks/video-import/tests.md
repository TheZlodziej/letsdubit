# Tests: Import a video and make the playback proxy

| AC | Tests | Level |
| --- | --- | --- |
| AC1 | tests/ui/projects.test.tsx "AC1"; tests/contract/core_project.rs "importing shows the row at once" | Component, contract |
| AC2 | projects "AC2"; core_project "importing…"; client/adapters/ffmpeg "makes a 720p h264 proxy from a real video" (moov before mdat); project-folder "saves, lists, copies and removes" | Component, contract, adapter |
| AC3 | projects "AC3"; core_project "listing puts the newest first" | Component, contract |
| AC4 | projects "AC4"; core_project "not a video", "a source that is gone" | Component, contract |
| AC5 | projects "AC5"; core_project "without ffmpeg nothing is added" | Component, contract |
| AC6 | projects "AC6"; core_project "listing … marks cut-off copies" | Component, contract |
| AC7 | projects "Settings Storage" | Component |
| AC8 | Real app vs canvas H1 Projects, light and dark (results.md) | Manual with screenshots |
| AC9 | tests/architecture | Architecture |
