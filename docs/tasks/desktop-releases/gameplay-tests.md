# Gameplay tests: Desktop builds on every push to main (DUB-34)

GP1 After the merge to main, Actions → Desktop release goes green; Releases shows `desktop-latest` (Latest) with the four files and the commit in the notes.
GP2 Windows: download `letsdubit-windows-x64-setup.exe` from the fixed link, get past SmartScreen, install, start; New project from a YouTube link works (bundled yt-dlp).
GP3 macOS: open the dmg, drag to Applications, Open Anyway in Privacy & Security; the app starts and hosts a party on Apple Silicon (and Intel if one is around).
GP4 Linux: `chmod +x` the AppImage and run it; `sudo apt install ./letsdubit-linux-amd64.deb` installs and starts.
GP6 Fresh install of the main build: Lobby, Online shows `wss://play.letsdubit.pl/relay`; host a party and a browser joins from the copied `https://play.letsdubit.pl` link. Same with the dev build and dev.letsdubit.pl (from `desktop-dev`).
GP5 Push again to main: the release is replaced (still one release), the fixed links give the new build.
