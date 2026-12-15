# Core: Keep only parts of the video

Core sentence: The host keeps only the parts of a video they want, when importing a file or later in the line editor, and the lines move with the video.

## Acceptance criteria

AC1 Given a picked file, then New project offers From and To (digits only, kept inside the video); the playback copy is just that part.
AC2 Given the line editor with nothing unsaved, then Clip lists the parts kept (whole video's time), lets the host change From and To, add parts and remove parts (at least one, each at least 1 s), and shows how long they play.
AC3 Given Keep, then a new playback copy is made of the parts one after another, with progress on the project's row; the old copy stays until the new one is done.
AC4 Given a recut, then each line moves with the video; a line in a cut-out part is removed; one crossing a cut ends at it (or starts after it).
AC5 Given a cut project, then Clip shows its parts again, and keeping the whole video puts every line still there back in place.
AC6 client/core stays std-only; FFmpeg stays behind Media; the project folder stores the parts.

## Modules touched

client/core (clip.rs, project.rs, ports), client/adapters (ffmpeg, project-folder), client/desktop, client/ui (ClipTime, ClipDialog, NewProjectDialog, EditorScreen, ports, adapters).
