<div align="center">

<img src="client/desktop/app-icon.svg" width="96" alt="">

# Let's dub it!

A party game where you and your friends dub a video together.

[Download](#download-the-desktop-app) · [How to play](#how-to-play) · [Host your own server](docs/server-setup.md) · [Development](docs/development.md)

<img src="docs/images/record.webp" width="900" alt="Recording a line: the video plays, your subtitle is on it, and your take's waveform grows under the original one">

</div>

You pick a video. The app finds the characters and writes down what they say. Give each character to a friend, record your lines, and watch the video again with your own voices in it.

- Up to 8 people in a party, or play alone.
- Videos come from a file or a YouTube link.
- Music and effects stay in the dubbed video: the app separates them from the original voices.
- Projects and dubbed videos stay on the host's computer. The server only passes data between players and stores no files.
- In English and Polish.

## Who needs the app?

**Only the host installs the app.** Everyone else opens the host's link in a browser, on a computer or a phone, with nothing to install.

| | Host | Everyone else |
| --- | --- | --- |
| Needs | The [desktop app](#download-the-desktop-app) on Windows, macOS or Linux | A browser on a computer or a phone |
| Does | Makes the project, hosts the party, records, exports the video | Joins with the link or the code, records, gets the dubbed video |

Players who have the desktop app can join from it too.

## How to play

### 1. Make a project

**Host, in the desktop app.** Open **Projects**, press **New project** and add a video. The app finds the lines and who says them. You can fix the text, the times and the characters in the editor.

<img src="docs/images/editor.webp" width="800" alt="The editor: characters, lines, the video and a timeline with each character's lines">

The first project needs the speech models, a download of about 900 MB. Only the host needs them.

### 2. Invite your friends

**Host, in the desktop app.** Press **Host party** in **Play** and send the lobby code or the browser link. Pick the project and who plays each character.

<img src="docs/images/lobby.webp" width="800" alt="The lobby: each character with its player, the lobby code, the people in the party and the browser link">

**Everyone else, in a browser.** Open the link, type your name and press **Join party**. If you have the desktop app, the link can open there instead.

### 3. Record your lines

Everyone records at the same time, each on their own device. A countdown runs before each line. Listen to your take, then keep it or try again. Under **What you hear** you set how loud the background, the original voice and the other voices are. When you're done, **Play your takes** plays them one after another.

#### On a computer

The browser has the same screen as the desktop app, without the menu on the left.

<img src="docs/images/browser.webp" width="800" alt="Recording in a browser on a computer: the video, the waveforms under it and the list of your lines on the right">

#### On a phone

The phone has its own layout, with one line at a time and a big **Record** button. From left to right: joining, the lobby and recording.

<img src="docs/images/phone.webp" width="700" alt="Three phone screens: joining a party, the lobby with the cast, and recording a line">

### 4. Watch it

**Host, in the desktop app.** End the recording and export the dubbed video. You can also export the subtitles and each character's voice.

**Everyone else, in a browser.** You get the dubbed video too, and can watch it or download it.

<img src="docs/images/result.webp" width="800" alt="The result: the dubbed video and what to export">

## Download the desktop app

Only the host needs it. If you're joining a friend's party, open their link in a browser.

| System | File |
| --- | --- |
| Windows (x64) | [letsdubit-windows-x64-setup.exe](https://github.com/thezlodziej/letsdubit/releases/latest/download/letsdubit-windows-x64-setup.exe) |
| macOS, Apple Silicon | [letsdubit-macos-apple-silicon.dmg](https://github.com/thezlodziej/letsdubit/releases/latest/download/letsdubit-macos-apple-silicon.dmg) |
| macOS, Intel | [letsdubit-macos-intel.dmg](https://github.com/thezlodziej/letsdubit/releases/latest/download/letsdubit-macos-intel.dmg) |
| Ubuntu, Debian | [letsdubit-linux-amd64.deb](https://github.com/thezlodziej/letsdubit/releases/latest/download/letsdubit-linux-amd64.deb) |
| Other Linux (x64) | [letsdubit-linux-x86_64.AppImage](https://github.com/thezlodziej/letsdubit/releases/latest/download/letsdubit-linux-x86_64.AppImage) |

These links always give the newest version. After that, the app offers updates by itself.

### Why your computer warns you

The app isn't code-signed. Windows and macOS check who made an app through a certificate that the developer pays for: Apple's costs [$99 a year](https://developer.apple.com/support/enrollment/), and one for Windows starts at [about $10 a month](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options). This project doesn't have them, so both systems warn you about an unknown developer. You need to allow the app once, as below.

Download it only from the links above. The code is in this repository, and GitHub [builds the app from it](.github/workflows/desktop-release.yml). If you'd rather not install it, join a party from a browser.

### Windows

1. Run `letsdubit-windows-x64-setup.exe`.
2. On "Windows protected your PC", click **More info**, then **Run anyway**.
3. Follow the installer.

If there is no **Run anyway** and Windows says that Smart App Control blocked the app, that feature can't make an exception for one app. You can [turn it off](https://support.microsoft.com/windows/smart-app-control-faq-285ea03d-fa88-4d56-882e-6698afdb7003) for the whole computer, or join from a browser.

### macOS

1. Pick the right file: open the Apple menu, **About This Mac**. **Chip** with an Apple M-something is Apple Silicon, **Processor** with Intel is Intel.
2. Open the `.dmg` and drag the app to **Applications**.
3. Open the app. macOS blocks it: close the warning, but don't move the app to the Trash.
4. Open **System Settings**, **Privacy & Security**, scroll down to **Security** and click **Open Anyway**. The button is there for [about an hour](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unidentified-developer-mh40616/mac) after you try to open the app.
5. Confirm with your password.

If **Open Anyway** isn't there, run this in Terminal and open the app again:

```
xattr -cr "/Applications/Let’s dub it!.app"
```

You need macOS 11 (Big Sur) to join a party, and macOS 12 (Monterey) to make projects and export.

### Linux

Linux doesn't show a warning like that, but the AppImage needs permission to run.

Ubuntu and Debian:

```
sudo apt install ./letsdubit-linux-amd64.deb
```

Other distributions:

```
chmod +x letsdubit-linux-x86_64.AppImage
./letsdubit-linux-x86_64.AppImage
```

To host, also install [FFmpeg](https://ffmpeg.org/download.html), and for YouTube links [yt-dlp](https://github.com/yt-dlp/yt-dlp/wiki/Installation) and [Deno](https://docs.deno.com/runtime/getting_started/installation/). The Windows and macOS apps have them inside.

If videos don't play in the `.deb` version, run `sudo apt install gstreamer1.0-libav`.

## Set up your own

| What you want | Where to look |
| --- | --- |
| Play on your home network, without the online server | In the app: **Play**, **Host a party**, **Local** |
| Run your own server | [Server setup](docs/server-setup.md) |
| Build the app or change the code | [Development](docs/development.md) |

## Credits

The screenshots show [Sintel](https://durian.blender.org/), © copyright Blender Foundation | durian.blender.org, under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
