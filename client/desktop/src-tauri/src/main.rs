//! Desktop composition root: picks the adapters (profile file, OS random,
//! WebSocket relay, JSON codec, whisper.cpp, sherpa-onnx, HTTP download) and answers the UI's ports through Tauri commands.

// Hide the extra console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod branch_server;
mod firewall;
mod dto;
mod export;
#[cfg(target_os = "linux")]
mod linux;
mod local_server;
mod models;
mod open_party;
#[cfg(any(target_os = "macos", test))]
mod own_files;
mod party_links;
mod project_files;
#[cfg(target_os = "macos")]
mod quit;
mod updates;
mod working;

use dto::{id_from, DraftDto, ProfileDto, ProjectDto, ScriptDto};
use letsdubit_codec_json::views::{CharacterJson, LobbyJson, PartJson, PlayerJson};
use letsdubit_codec_json::JsonCodec;
use letsdubit_core::host::{no_room, HostSession};
use letsdubit_core::player::PlayerSession;
use letsdubit_core::ports::{ProfileStore, ProjectStore, Random};
use letsdubit_core::script::{save_script, SaveScriptError, Script, ScriptError};
use letsdubit_core::take::{cut_takes, clear_take, keep_take, leave_for_later, line_takes, move_take, normalize_take, room_needed, save_sent_take, save_take, use_take, TakeError};
use letsdubit_core::reason::{reason, why};
use letsdubit_core::profile::{check_relay, local_server, new_computer_id, save_profile, Profile, SaveError};
use letsdubit_core::clip::ClipError;
use letsdubit_core::prep::{Prep, Stage as PrepStage};
use letsdubit_core::project::{recut, start_import_part, RecutError, download_link, needs_download, start_link_import, Link, finish_import, list_projects, mend_projects, preview_video, project_picture, project_waveform, NotAVideo, remove_project, rename_project, retry_import, ImportError, Project, ProjectNameError, ProjectState, RenameError, RetryError, Then, import_done};
use letsdubit_ffmpeg::Ffmpeg;
use letsdubit_project_folder::{free_room, move_projects, ClipFolder, GameFolder, ProjectFolder, ResultFolder};
use letsdubit_core::id::Id;
use letsdubit_core::game::{Character, LineInfo};
use letsdubit_core::host::Wanted;
use letsdubit_core::ports::Media;
use letsdubit_system_clock::SystemClock;
use letsdubit_core::session::{Effect, Session};
use letsdubit_one_copy::OnlyCopy;
use letsdubit_os_random::OsRandom;
use letsdubit_profile_file::ProfileFile;
use letsdubit_protocol::Device;
use letsdubit_relay_ws::WsConnector;
use letsdubit_runtime::{channel, run, Handle};
use letsdubit_core::original::{forget_voices, voices_made};
use letsdubit_core::detect::Rules;
use letsdubit_core::speech::{check_models, download_model, find_again, find_and_save, missing, model_bytes, ready, remove_model, DetectError, Hints, Step};
use letsdubit_http_download::Http;
use letsdubit_versioned_json::write_whole;
use letsdubit_yt_dlp::YtDlp;
use letsdubit_core::ports::VideoSource;
use letsdubit_core::work::news;
use letsdubit_core::youtube::{check_part, parse_link, PartError};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};

use branch_server::is_builds_own;
use local_server::defaults_relay;
use working::Working;

type Host = HostSession<JsonCodec>;
type Player = PlayerSession<JsonCodec>;
/// The current game's folder (DUB-79). It is deleted once nothing holds it: an export that is running finishes first.
type Game = Arc<Mutex<Option<Arc<GameFolder>>>>;

struct AppState {
    profiles: ProfileFile,
    host: Handle<Host>,
    lobby: Arc<Mutex<LobbyJson>>,
    player: Handle<Player>,
    player_view: Arc<Mutex<PlayerJson>>,
    /// Where projects go (Settings, Storage), kept in `projects-folder.txt`.
    projects_root: Arc<Mutex<PathBuf>>,
    data: PathBuf,
    /// The projects being made, cut or having their lines found again.
    working: Working,
    /// Set by Stop; the speech model download that is running ends.
    speech_stop: Arc<AtomicBool>,
    /// Set by Stop while projects or dubbed videos move to another folder (DUB-68).
    move_stop: Arc<AtomicBool>,
    /// A model download is running (a second one would write the same files).
    speech_downloading: Arc<AtomicBool>,
    /// The project the lobby's cast is from; its clips are made from its playback copy (DUB-10).
    party_project: Arc<Mutex<Option<String>>>,
    /// Who played each character in the party's game, for Export (DUB-13).
    party_cast: export::Cast,
    /// The game being played, or whose Result is open.
    game: Game,
    /// The party the last run of the app left open, until the host said what to do with it (DUB-148).
    left_open: Mutex<Option<open_party::LeftOpen>>,
}

/// The folder the app's own programs ship in (Tauri sidecars sit next to the app's exe).
/// A debug build also takes yt-dlp and Deno from `src-tauri/binaries` (fetched by `pnpm sidecars`).
fn bundled(name: &str) -> Option<PathBuf> {
    let file = format!("{name}{}", std::env::consts::EXE_SUFFIX);
    let path = std::env::current_exe().ok()?.parent()?.join(file);
    if path.exists() {
        return Some(path);
    }
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries").join(format!("{name}-{}{}", env!("TAURI_ENV_TARGET_TRIPLE"), std::env::consts::EXE_SUFFIX));
    (cfg!(debug_assertions) && dev.exists()).then_some(dev)
}

/// The ONNX Runtime with Core ML in the Mac app, which splits voices from music on the GPU (DUB-111); without it that
/// runs on the processor. Only for Apple Silicon: nobody has tried it on an Intel Mac.
fn gpu_runtime() -> Option<PathBuf> {
    if !cfg!(all(target_os = "macos", target_arch = "aarch64")) {
        return None;
    }
    const FILE: &str = "libonnxruntime.dylib";
    let shipped = std::env::current_exe().ok()?.parent()?.join("../Frameworks").join(FILE);
    if shipped.exists() {
        return Some(shipped);
    }
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries").join(FILE);
    (cfg!(debug_assertions) && dev.exists()).then_some(dev)
}

/// FFmpeg: LETSDUBIT_FFMPEG_DIR, else the copy shipped with the app, else PATH.
fn ffmpeg_dir() -> Option<PathBuf> {
    match std::env::var_os("LETSDUBIT_FFMPEG_DIR") {
        Some(d) if !d.is_empty() => Some(d.into()),
        // Only next to the exe: the fetched copies have the target in their names.
        _ => bundled("ffmpeg").filter(|p| p.file_stem().is_some_and(|n| n == "ffmpeg")).and_then(|p| p.parent().map(PathBuf::from)),
    }
}

fn ffmpeg() -> Ffmpeg {
    Ffmpeg::new(ffmpeg_dir().unwrap_or_default())
}

/// yt-dlp. The shipped copy is copied into `<data>/tools` (and kept when it's newer), so it can
/// update itself when YouTube changes; without a shipped copy, the one on PATH.
fn yt_dlp(data: &std::path::Path) -> YtDlp {
    let deno = bundled("deno");
    let Some(shipped) = bundled("yt-dlp") else { return YtDlp::new("yt-dlp", deno, ffmpeg_dir(), false) };
    let own = data.join("tools").join(shipped.file_name().unwrap());
    let modified = |p: &std::path::Path| std::fs::metadata(p).and_then(|m| m.modified()).ok();
    if !own.exists() || modified(&shipped) > modified(&own) {
        if copy_program(&shipped, &own).is_err() {
            return YtDlp::new(shipped, deno, ffmpeg_dir(), false);
        }
    }
    YtDlp::new(own, deno, ffmpeg_dir(), true)
}

/// Copies a shipped program out of the app, so that it runs from there too. Not `fs::copy`: on macOS that also
/// copies the mark of a downloaded file, and macOS refuses to run a marked program outside the app (DUB-90).
fn copy_program(from: &std::path::Path, to: &std::path::Path) -> std::io::Result<()> {
    if let Some(dir) = to.parent() {
        std::fs::create_dir_all(dir)?;
    }
    // A new file: writing into one that ran before makes macOS end the new program at once.
    let _ = std::fs::remove_file(to);
    std::fs::write(to, std::fs::read(from)?)?;
    std::fs::set_permissions(to, std::fs::metadata(from)?.permissions())
}

impl AppState {
    fn store(&self) -> ProjectFolder {
        ProjectFolder::new(self.projects_root.lock().unwrap().clone())
    }
    /// The profile's name, or "Host" before there is one.
    fn profiles_name(&self) -> String {
        self.profiles.load().ok().flatten().map(|p| p.name).unwrap_or_else(|| "Host".into())
    }
    /// The speech model's files.
    fn models(&self) -> PathBuf {
        self.data.join("models")
    }
}

/// Copy browser link's default base, set when building the app
/// (LETSDUBIT_WEB_URL; build.rs sets it per branch); Play can change it. A build
/// without it links to the relay's server when the relay sits under /relay.
const WEB_URL: &str = match option_env!("LETSDUBIT_WEB_URL") {
    Some(url) => url,
    None => "",
};

/// The profile without a server another build came with (DUB-192), and with this build's link base when it has none.
fn with_default_web(mut p: Profile) -> Profile {
    p.relay_url = own_relay(&p.relay_url).into();
    p.web_url = own_web(&p.web_url).into();
    if p.web_url.is_empty() {
        p.web_url = WEB_URL.trim_end_matches('/').into();
    }
    p
}

/// The link base to keep: none when it's the build's own, so a later build's default takes over.
fn own_web(url: &str) -> &str {
    if is_builds_own(url) || url.trim().trim_end_matches('/') == WEB_URL.trim_end_matches('/') { "" } else { url }
}

/// The Online server to keep: none when it's a build's own, so this build's default is used.
fn own_relay(url: &str) -> &str {
    if is_builds_own(url) || url.trim() == defaults_relay() { "" } else { url }
}

/// The build's browser link base, for Use default on Play.
#[tauri::command]
fn defaults_web() -> String {
    WEB_URL.trim_end_matches('/').into()
}

#[tauri::command]
fn profile_load(state: State<AppState>) -> Result<Option<ProfileDto>, String> {
    state.profiles.load().map(|p| p.map(|p| with_default_web(p).into())).map_err(why)
}

#[tauri::command]
fn profile_save(state: State<AppState>, draft: DraftDto) -> Result<ProfileDto, String> {
    match save_profile(&state.profiles, &mut OsRandom, &draft.name, own_relay(&draft.relay_url), own_web(&draft.web_url), dto::theme_from(&draft.theme), draft.colours.into()) {
        Ok(p) => {
            let p = with_default_web(p);
            let web = p.web_url.clone();
            state.host.act(move |s| {
                s.set_web_url(web);
                vec![]
            });
            Ok(p.into())
        }
        Err(SaveError::Invalid(e)) => Err(format!("{e:?}")),
        Err(SaveError::Io(e)) => Err(why(e)),
    }
}

#[tauri::command]
fn profile_new_id(state: State<AppState>) -> Result<ProfileDto, String> {
    match new_computer_id(&state.profiles, &mut OsRandom) {
        Ok(p) => Ok(with_default_web(p).into()),
        Err(SaveError::Invalid(e)) => Err(format!("{e:?}")),
        Err(SaveError::Io(e)) => Err(why(e)),
    }
}

#[tauri::command]
fn host_start(state: State<AppState>, relay: String) -> Result<(), String> {
    // The relay picked in Host a party: the local server or the Online one (DUB-22).
    let relay = check_relay(&relay).map_err(|_| "@bad_relay")?;
    next_party(&state, relay, |s| s.host())?;
    open_party::close_for_another(&state);
    Ok(())
}

/// Replaces the host's session with one for the next party, which `open`s it. Nothing changes while a party is running.
fn next_party(state: &AppState, relay: String, open: impl FnOnce(&mut Host) -> Vec<Effect> + Send + 'static) -> Result<(), String> {
    let p = with_default_web(state.profiles.load().map_err(why)?.ok_or("@no_profile")?);
    let (roots, party, game) = (state.projects_root.clone(), state.party_project.clone(), state.game.clone());
    let root_now = state.projects_root.lock().unwrap().clone();
    let mut first = [0; 4];
    OsRandom.fill(&mut first);
    state.host.act(move |s| {
        let mut fresh = HostSession::new(p.install_id, relay, p.name, JsonCodec).with_web_url(p.web_url).counting_from(u32::from_le_bytes(first)).following(s);
        fresh.set_takes(Box::new(PartyTakes { root: roots, project: party.clone(), game: game.clone() }));
        if let Some(p) = party.lock().unwrap().as_deref() {
            fresh.set_kept(kept_lines(&ProjectFolder::new(root_now.clone()), &game, p));
        }
        let fx = open(&mut fresh);
        // One whose party is gone has nothing to connect to (DUB-151).
        if !fx.is_empty() || fresh.game_alone().is_some() {
            *s = fresh;
        }
        fx
    });
    Ok(())
}

/// Leaves the party: hosting moved elsewhere or the local server stops under it (DUB-25).
#[tauri::command]
async fn host_leave(state: State<'_, AppState>) -> Result<(), String> {
    // It goes on without this, for as long as the server would keep the party for its host.
    let host = state.host.clone();
    let end = tauri::async_runtime::spawn(async move { letsdubit_runtime::end_party(&WsConnector, &host, Duration::from_secs(5 * 60)).await });
    let _ = tokio::time::timeout(Duration::from_secs(2), end).await;
    Ok(())
}

/// A new name for the host: in the party, and for the next one (DUB-36).
#[tauri::command]
fn host_rename(state: State<AppState>, name: String) {
    state.host.act(move |s| s.rename(&name));
}

/// A new name for the player in the party they joined (DUB-36).
#[tauri::command]
fn player_rename(state: State<AppState>, name: String) {
    state.player.act(move |s| s.rename(&name));
}

#[tauri::command]
fn host_remove(state: State<AppState>, peer: u32) {
    state.host.act(move |s| s.remove(peer));
}

/// The lines someone says, for the clips (DUB-10).
fn party_lines(script: &Script) -> Vec<LineInfo> {
    script.lines.iter().filter_map(|l| Some(LineInfo { id: l.id, character: l.character?, start_ms: l.start_ms, end_ms: l.end_ms, text: l.text.clone() })).collect()
}

/// They and the characters, for the party.
fn party_script(script: &Script) -> (Vec<LineInfo>, Vec<Character>) {
    let lines = party_lines(script);
    let count = |c: &Id| lines.iter().filter(|l| l.character == *c).count() as u32;
    let cast = script.characters.iter().map(|c| Character { id: c.id, name: c.name.clone(), colour: c.colour.clone(), lines: count(&c.id) }).collect();
    (lines, cast)
}

/// The party's project changed while the lobby is open: the players get what changed (DUB-122). `cut`: its video did.
fn tell_party(host: &Handle<Host>, party: &Mutex<Option<String>>, store: &ProjectFolder, id: &str, cut: bool) {
    if party.lock().unwrap().as_deref() != Some(id) {
        return;
    }
    let Ok(script) = store.load_script(id) else { return };
    let (lines, cast) = party_script(&script);
    host.act(move |s| {
        s.set_lines(lines);
        if cut {
            s.video_changed();
        }
        s.set_cast(cast)
    });
}

/// Refuses, saying why, to change the project that is being recorded with the party (Jakub, 24 Dec: "I dont think
/// editing a project when you are playing should be allowed").
fn not_recorded(state: &AppState, id: &str) -> Result<(), String> {
    refuse_recorded(&state.lobby.lock().unwrap(), state.party_project.lock().unwrap().as_deref(), id)
}

fn refuse_recorded(lobby: &LobbyJson, party: Option<&str>, id: &str) -> Result<(), String> {
    if lobby.is_recording() && party == Some(id) { Err("@recording".into()) } else { Ok(()) }
}

/// The picked project's characters (DUB-9), and its lines for the clips (DUB-10).
#[tauri::command]
fn host_set_cast(state: State<AppState>, cast: Vec<CharacterJson>, project: Option<String>) {
    let lines: Vec<LineInfo> = project
        .as_deref()
        .and_then(|p| state.store().load_script(p).ok())
        .map(|sc| party_lines(&sc))
        .unwrap_or_default();
    let (store, game) = (state.store(), state.game.clone());
    // Players see the project by name (DUB-36).
    let (name, origin) = project
        .as_deref()
        .and_then(|id| state.store().get(id).ok()?.map(open_party::named))
        .unwrap_or_default();
    let was = std::mem::replace(&mut *state.party_project.lock().unwrap(), project.clone());
    state.host.act(move |s| {
        // Read in the session, so a player's take it just kept is in the game already.
        let kept = project.as_deref().map(|p| kept_lines(&store, &game, p)).unwrap_or_default();
        s.set_origin(origin);
        s.pick_project(was != project, name, lines, kept, cast.into_iter().filter_map(CharacterJson::character).collect())
    });
}

/// Recording starts for everyone (DUB-12).
#[tauri::command]
fn host_start_recording(state: State<AppState>) {
    state.host.act(|s| s.start_recording());
}

/// The host left Record: recording ends for everyone (DUB-26).
#[tauri::command]
fn host_end_recording(state: State<AppState>) {
    state.host.act(|s| s.stop_recording());
}

/// The host left the game before its end: everyone goes back to the lobby (DUB-62).
#[tauri::command]
fn host_cancel_game(state: State<AppState>) {
    state.host.act(|s| s.cancel_game());
}

/// The host is in the lobby, or left it for a game (DUB-138).
#[tauri::command]
fn host_in_lobby(state: State<AppState>, here: bool) {
    state.host.act(move |s| s.set_in_lobby(here));
}

/// The current game, when it is one of `project`.
fn game_of(game: &Game, project: &str) -> std::io::Result<Arc<GameFolder>> {
    let now = game.lock().unwrap().clone();
    now.filter(|g| g.project() == project).ok_or_else(|| std::io::Error::other("@game_over"))
}

/// The lines of the party's project that have a kept take in this game (DUB-12).
fn kept_lines(store: &ProjectFolder, game: &Game, project: &str) -> Vec<Id> {
    let _takes = takes_lock();
    game_of(game, project)
        .map_err(TakeError::Io)
        .and_then(|g| line_takes(&*g, &script_of(store, project)?).map_err(TakeError::Io))
        .map(|t| t.into_iter().filter(|l| l.state == letsdubit_core::take::LineState::Kept).map(|l| l.line).collect())
        .unwrap_or_default()
}

/// Takes from players become kept takes of the party's game (DUB-12).
struct PartyTakes {
    root: Arc<Mutex<PathBuf>>,
    project: Arc<Mutex<Option<String>>>,
    game: Game,
}

impl letsdubit_core::ports::TakeSink for PartyTakes {
    fn take(&self, line: &Id, start_ms: u64, wav: &[u8], normalize: bool) -> std::io::Result<()> {
        let id = self.project.lock().unwrap().clone().ok_or_else(|| std::io::Error::other("no party project"))?;
        let store = ProjectFolder::new(self.root.lock().unwrap().clone());
        let (samples, rate) = letsdubit_core::wav::mono16(wav)?;
        // A full disk is told to the players (DUB-148).
        let fail = |e: TakeError| match e {
            TakeError::Io(e) => e,
            e => std::io::Error::other(format!("{e:?}")),
        };
        let _takes = takes_lock();
        let game = game_of(&self.game, &id)?;
        let sc = script_of(&store, &id).map_err(fail)?;
        let level = voice_level(&store, &id, &sc, *line, normalize);
        save_sent_take(&*game, &sc, *line, start_ms, &samples, rate, level, normalize).map_err(fail)?;
        Ok(())
    }
}

/// The clips the host sent this party: each line, its lead, and the file (DUB-10).
#[tauri::command]
fn player_clips(state: State<AppState>) -> Vec<serde_json::Value> {
    let dir = state.data.join("clips");
    let Ok(read) = std::fs::read_dir(&dir) else { return vec![] };
    read.filter_map(|e| e.ok())
        .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
        .filter_map(|e| {
            let v: serde_json::Value = serde_json::from_slice(&std::fs::read(e.path()).ok()?).ok()?;
            let video = e.path().with_extension("mp4");
            video.exists().then(|| {
                serde_json::json!({
                    "line": { "id": v["id"], "character": v["character"], "startMs": v["startMs"], "endMs": v["endMs"], "text": v["text"] },
                    "leadMs": v["leadMs"],
                    "voice": v["voice"],
                    "url": video.to_string_lossy(),
                })
            })
        })
        .collect()
}

/// A kept take goes to the host (DUB-12): the body is the samples (32-bit
/// floats, little-endian); the headers say which line, where it starts and the rate.
#[tauri::command]
fn player_send_take(state: State<AppState>, request: tauri::ipc::Request) -> Result<(), String> {
    let send = || -> Result<_, String> {
        let t = Recording::read(&request)?;
        // How many takes the line took (DUB-36).
        Ok((header(&request, "tries")?, t))
    };
    let (tries, t) = send()?;
    let wav = letsdubit_core::wav::encode_mono16(&t.samples, t.rate);
    state.player.act(move |s| s.send_take(t.line, t.start_ms, wav, tries, t.normalize));
    Ok(())
}

/// A recording sent from the screen: the samples (32-bit floats, little-endian) are the body, the rest the headers.
struct Recording {
    line: Id,
    start_ms: u64,
    rate: u32,
    /// As loud as the voice it replaces (DUB-64).
    normalize: bool,
    samples: Vec<f32>,
}

impl Recording {
    fn read(request: &tauri::ipc::Request) -> Result<Self, String> {
        let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("no sound".into()) };
        Ok(Self {
            line: id_from(&header::<String>(request, "line")?)?,
            start_ms: header(request, "start-ms")?,
            rate: header(request, "rate")?,
            normalize: header(request, "normalize")?,
            samples: bytes.chunks_exact(4).map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect(),
        })
    }
}

fn header<T: std::str::FromStr>(request: &tauri::ipc::Request, name: &str) -> Result<T, String> {
    let text = request.headers().get(name).and_then(|v| v.to_str().ok()).ok_or(format!("no {name}"))?;
    text.parse().map_err(|_| format!("bad {name}"))
}

/// A clip starts this long before its line and ends this long after it (DUB-10).
const CLIP_LEAD_MS: u64 = 2000;
const CLIP_TAIL_MS: u64 = 1000;

/// The clips already made or being made, so none is made twice.
#[derive(Default)]
struct Made(Vec<(String, Id, u32)>);

impl Made {
    /// Someone who came back gets their clips again (a new round).
    fn key(w: &Wanted) -> (String, Id, u32) {
        (w.player.clone(), w.line.id, w.round)
    }

    /// Forgets what isn't wanted any more.
    fn keep(&mut self, batch: &[Wanted]) {
        self.0.retain(|k| batch.iter().any(|w| Self::key(w) == *k));
    }

    /// False when it was made or is being made already.
    fn start(&mut self, w: &Wanted) -> bool {
        let key = Self::key(w);
        let new = !self.0.contains(&key);
        if new {
            self.0.push(key);
        }
        new
    }

    /// It wasn't made: wanted again (Try again in the lobby), it is made again.
    fn failed(&mut self, w: &Wanted) {
        self.0.retain(|k| *k != Self::key(w));
    }
}

/// DUB-122.
#[cfg(test)]
mod edited_lines_tests {
    use super::*;
    use letsdubit_core::game::Part;
    use letsdubit_core::script::{Character, Line};
    use letsdubit_protocol::RelayFrame;

    fn party() -> Host {
        let mut s = Host::new("me".into(), "ws://x".into(), "Jakub".into(), JsonCodec);
        s.host();
        s.frame(RelayFrame::LobbyCreated { code: "KXR428".into(), host_token: "t".into() });
        s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
        s
    }

    #[test]
    fn only_the_project_being_recorded_is_locked_until_the_recording_ends() {
        let mut s = party();
        let refused = |s: &Host, id| refuse_recorded(&LobbyJson::from(&s.view()), Some("a"), id).is_err();
        assert!(!refused(&s, "a"), "in the lobby it can be edited");
        s.start_recording();
        assert!(refused(&s, "a"));
        assert!(!refused(&s, "b"), "other projects can");
        s.connection_lost();
        assert!(refused(&s, "a"), "a lost connection doesn't end it");
        s.stop_recording();
        assert!(!refused(&s, "a"));
    }

    #[test]
    fn saving_or_cutting_the_partys_project_tells_the_party() {
        let root = std::env::temp_dir().join(format!("letsdubit-tell-party-{}", std::process::id()));
        let store = ProjectFolder::new(&root);
        let (vela, line) = (Id::new(&mut OsRandom), Id::new(&mut OsRandom));
        let save = |start_ms: u64| {
            let script = Script { characters: vec![Character { id: vela, name: "Vela".into(), colour: "#A98BFF".into() }], lines: vec![Line { id: line, character: Some(vela), start_ms, end_ms: 9_000, text: "Hi".into() }] };
            std::fs::create_dir_all(store.folder_of("a")).unwrap();
            store.save_script("a", &script).unwrap();
        };
        let mut s = party();
        let (host, mut cmds) = channel::<Host>();
        let mut told = |s: &mut Host, party: &str, cut: bool| {
            tell_party(&host, &Mutex::new(Some(party.to_string())), &store, "a", cut);
            let Ok(letsdubit_runtime::Cmd::Do(f)) = cmds.try_recv() else { return false };
            f(s);
            true
        };
        save(1_000);
        assert!(told(&mut s, "a", false));
        s.assign(&vela, Part::Player("Ola".into()));
        let send = |s: &mut Host| {
            let w = s.wanted().remove(0);
            s.send_clip(&w, 0, vec![], vec![1]);
            assert!(s.wanted().is_empty());
            w.line.start_ms
        };
        assert_eq!(send(&mut s), 1_000);
        save(2_000);
        assert!(!told(&mut s, "another", false), "another project's lines aren't the party's");
        assert!(told(&mut s, "a", false));
        assert_eq!(send(&mut s), 2_000, "the new line, sent again");
        // A cut after the line leaves its times as they are, but its clip may show what was cut out.
        assert!(told(&mut s, "a", true));
        assert_eq!(send(&mut s), 2_000);
        let _ = std::fs::remove_dir_all(&root);
    }
}

#[cfg(test)]
mod made_tests {
    use super::*;

    #[test]
    fn a_failed_clip_is_made_again_when_wanted_again() {
        let line = letsdubit_core::game::LineInfo { id: Id::new(&mut OsRandom), character: Id::new(&mut OsRandom), text: "Hi".into(), start_ms: 0, end_ms: 1000 };
        let w = Wanted { player: "Ola".into(), line, round: 0 };
        let mut made = Made::default();
        assert!(made.start(&w));
        made.keep(std::slice::from_ref(&w));
        assert!(!made.start(&w), "being made already");
        made.failed(&w);
        made.keep(std::slice::from_ref(&w));
        assert!(made.start(&w));
    }
}

/// DUB-145: a power cut while a clip was made left half of one, which was taken for the clip ever after.
#[cfg(test)]
mod clip_tests {
    use super::*;
    use std::cell::Cell;

    fn mp4(boxes: &[(&[u8; 4], usize)]) -> Vec<u8> {
        boxes.iter().flat_map(|(name, n)| [&(*n as u32 + 8).to_be_bytes()[..], *name, &vec![1; *n]].concat()).collect()
    }

    /// Makes a whole clip, or writes half of one and fails.
    struct Clips {
        made: Cell<u32>,
        fails: Cell<bool>,
    }
    impl Media for Clips {
        fn available(&self) -> bool { true }
        fn length_ms(&self, _: &std::path::Path) -> Option<u64> { None }
        fn make_proxy(&self, _: &std::path::Path, _: &std::path::Path, _: &[(u64, u64)], _: &mut dyn FnMut(u8) -> bool) -> std::io::Result<()> { Ok(()) }
        fn picture(&self, _: &std::path::Path, _: u64, _: &std::path::Path) -> std::io::Result<()> { Ok(()) }
        fn waveform(&self, _: &std::path::Path, _: u32, _: &std::path::Path) -> std::io::Result<()> { Ok(()) }
        fn speech(&self, _: &std::path::Path, _: &std::path::Path) -> std::io::Result<()> { Ok(()) }
        fn clip(&self, _: &std::path::Path, out: &std::path::Path, _: u64, _: u64) -> std::io::Result<()> {
            self.made.set(self.made.get() + 1);
            let dir = out.parent().unwrap();
            assert!(std::fs::read_dir(dir).unwrap().next().is_none(), "nothing has the clip's name while it's made");
            if self.fails.get() {
                std::fs::write(out, b"half")?;
                return Err(std::io::Error::other("cut off"));
            }
            std::fs::write(out, mp4(&[(b"ftyp", 16), (b"moov", 40), (b"mdat", 90)]))
        }
    }

    #[test]
    fn a_clip_is_kept_once_whole_and_a_broken_one_is_made_again() {
        let root = std::env::temp_dir().join(format!("letsdubit-line-clip-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let store = ProjectFolder::new(&root);
        let line = LineInfo { id: Id::new(&mut OsRandom), character: Id::new(&mut OsRandom), text: "Hi".into(), start_ms: 0, end_ms: 1000 };
        let media = Clips { made: Cell::new(0), fails: Cell::new(true) };
        let get = || line_clip(&store, &media, "p", &line, 0, 2000);
        let out = store.clip_path("p", &line);
        assert!(get().is_err());
        assert_eq!(std::fs::read_dir(out.parent().unwrap()).unwrap().count(), 0, "nothing is left of one that failed");
        media.fails.set(false);
        let whole = get().unwrap();
        assert_eq!((get().unwrap(), media.made.get()), (whole.clone(), 2), "made once");
        for broken in [&whole[..whole.len() - 1], b"", &[0; 162]] {
            std::fs::write(&out, broken).unwrap();
            let before = media.made.get();
            assert_eq!((get().unwrap(), media.made.get()), (whole.clone(), before + 1));
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    /// DUB-202: a player can always record, also when the voices can't be added.
    #[test]
    fn a_clip_whose_sounds_cant_be_made_goes_out_as_it_is() {
        let root = std::env::temp_dir().join(format!("letsdubit-no-sounds-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let store = ProjectFolder::new(&root);
        let line = LineInfo { id: Id::new(&mut OsRandom), character: Id::new(&mut OsRandom), text: "Hi".into(), start_ms: 0, end_ms: 1000 };
        let media = Clips { made: Cell::new(0), fails: Cell::new(false) };
        let clip = line_clip(&store, &media, "p", &line, 0, 2000).unwrap();
        assert_eq!(with_sounds(&store, &media, "p", &line, 0, 2000, clip.clone()), clip);
        assert_eq!(std::fs::read_dir(store.clip_path("p", &line).parent().unwrap()).unwrap().count(), 1, "only the clip is left");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_whole_mp4_has_its_index_and_every_byte() {
        assert!(is_whole_mp4(&mp4(&[(b"ftyp", 16), (b"moov", 40), (b"free", 0), (b"mdat", 90)])));
        assert!(!is_whole_mp4(&mp4(&[(b"ftyp", 16), (b"free", 0), (b"mdat", 90)])), "cut off before the index");
        assert!(!is_whole_mp4(&mp4(&[(b"ftyp", 16), (b"moov", 40)])));
    }
}

#[cfg(test)]
mod speech_tests {
    use letsdubit_core::ports::{Separator, SpeechToText, TwoVoices};

    /// DUB-117: whisper.cpp and ONNX Runtime were built with different C++ strings on Linux. In one program they shared
    /// std::regex code, so the app closed as soon as ONNX Runtime started. Only a program with both can show it.
    #[test]
    fn both_speech_libraries_work_in_one_program() {
        let dir = std::env::temp_dir().join(format!("letsdubit-both-libraries-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let bad = dir.join("not-a-model");
        std::fs::write(&bad, b"not a model").unwrap();
        let wav = dir.join("sound.wav");
        std::fs::write(&wav, letsdubit_core::wav::encode_mono16(&[0.0; 16_000], 16_000)).unwrap();

        assert!(letsdubit_whisper::Whisper::new(&bad).words(&wav, None, &mut |_| true).is_err());
        let two = TwoVoices { both: wav, a: dir.join("a.wav"), b: dir.join("b.wav") };
        // ONNX Runtime starts, then refuses the file.
        assert!(letsdubit_sherpa::Separation::new(&bad, &bad, None).speakers(&[two], &mut |_| true).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}

/// The clip of a line: the one made before, unless it's damaged, or a new one. It has its name only once it's whole
/// and on the disk (DUB-145).
fn line_clip(store: &ProjectFolder, media: &impl Media, project: &str, line: &LineInfo, from_ms: u64, to_ms: u64) -> std::io::Result<Vec<u8>> {
    let out = store.clip_path(project, line);
    if let Some(made) = std::fs::read(&out).ok().filter(|b| is_whole_mp4(b)) {
        return Ok(made);
    }
    store.drop_line_clips(project, line)?;
    let part = out.with_extension("part.mp4");
    let made = media
        .clip(&store.proxy_path(project), &part, from_ms, to_ms)
        .and_then(|()| std::fs::File::options().write(true).open(&part)?.sync_all())
        .and_then(|()| std::fs::rename(&part, &out));
    if let Err(e) = made {
        let _ = std::fs::remove_file(&part);
        return Err(e);
    }
    std::fs::read(&out)
}

/// What Record plays of a line, as `clip_sounds` boxes at the end of `to` (DUB-207); false when the project's voices aren't
/// made for its lines as they are. `scratch` names the files made on the way; `read` gives a sound as it's sent.
fn add_sounds(store: &ProjectFolder, project: &str, line: &Id, span: (u64, u64), scratch: &std::path::Path, read: &dyn Fn(&std::path::Path) -> std::io::Result<Vec<u8>>, to: &mut Vec<u8>) -> std::io::Result<bool> {
    let made = ["voice.wav", "others.wav", "background.wav"].map(|ext| scratch.with_extension(ext));
    let sounds = store
        .load_script(project)
        .and_then(|script| letsdubit_core::original::line_sounds(store, project, &script, line, span, made.each_ref().map(|f| f.as_path())))
        .and_then(|has| if has { made.iter().map(|f| read(f)).collect::<std::io::Result<Vec<_>>>() } else { Ok(vec![]) });
    for file in &made {
        let _ = std::fs::remove_file(file);
    }
    let sounds = sounds?;
    for (which, sound) in letsdubit_core::clip_sounds::SOUNDS.into_iter().zip(&sounds) {
        letsdubit_core::clip_sounds::add(to, which, sound);
    }
    Ok(!sounds.is_empty())
}

/// The clip with its sounds (DUB-202), when the project has them. Without them a player's Record still works, so a
/// failure only says so.
fn with_sounds(store: &ProjectFolder, media: &impl Media, project: &str, line: &LineInfo, from_ms: u64, to_ms: u64, mut clip: Vec<u8>) -> Vec<u8> {
    let made = store.clip_path(project, line);
    let small = made.with_extension("small.m4a");
    let read = |wav: &std::path::Path| media.small_sound(wav, &small).and_then(|()| std::fs::read(&small));
    if let Err(e) = add_sounds(store, project, &line.id, (from_ms, to_ms), &made, &read, &mut clip) {
        eprintln!("can't add the voices to the clip of line {}: {e}", line.id);
    }
    let _ = std::fs::remove_file(&small);
    clip
}

/// Whether every box of an MP4 is all there, with its index (`moov`) and its picture and sound (`mdat`): one that
/// FFmpeg was cut off in isn't.
fn is_whole_mp4(mut file: &[u8]) -> bool {
    let (mut index, mut media) = (false, false);
    while let Some((head, _)) = file.split_first_chunk::<8>() {
        let size = u32::from_be_bytes([head[0], head[1], head[2], head[3]]) as usize;
        if size < 8 || size > file.len() {
            return false;
        }
        index |= &head[4..] == b"moov";
        media |= &head[4..] == b"mdat";
        file = &file[size..];
    }
    file.is_empty() && index && media
}

/// Makes the clips players are waiting for and hands them to the host session.
/// Each batch is the full list still wanted; a clip already being made is not
/// made twice.
fn clip_maker(jobs: std::sync::mpsc::Receiver<Vec<Wanted>>, host: Handle<Host>, root: Arc<Mutex<PathBuf>>, project: Arc<Mutex<Option<String>>>) {
    let mut made = Made::default();
    while let Ok(mut batch) = jobs.recv() {
        // Only the newest list matters.
        while let Ok(newer) = jobs.try_recv() {
            batch = newer;
        }
        made.keep(&batch);
        let Some(id) = project.lock().unwrap().clone() else { continue };
        let store = ProjectFolder::new(root.lock().unwrap().clone());
        for w in batch {
            if !made.start(&w) {
                continue;
            }
            let from = w.line.start_ms.saturating_sub(CLIP_LEAD_MS);
            let to = w.line.end_ms + CLIP_TAIL_MS;
            let bytes = line_clip(&store, &ffmpeg(), &id, &w.line, from, to).map(|clip| with_sounds(&store, &ffmpeg(), &id, &w.line, from, to, clip));
            if bytes.is_err() {
                made.failed(&w);
            }
            let lead = w.line.start_ms - from;
            let voice = letsdubit_core::original::voice_wave(&store, &id, &w.line.id, &w.line.character, from, to);
            match bytes {
                Ok(b) => host.act(move |s| s.send_clip(&w, lead, voice, b)),
                Err(e) => {
                    eprintln!("can't make the clip of line {}: {e}", w.line.id);
                    host.act(move |s| {
                        s.clip_failed(&w);
                        vec![]
                    })
                }
            };
        }
    }
}

/// Gives a character to someone (DUB-9).
#[tauri::command]
fn host_assign(state: State<AppState>, id: String, part: PartJson) {
    let Some(id) = Id::parse(&id) else { return };
    state.host.act(move |s| s.assign(&id, part.into()));
}

#[tauri::command]
fn host_view(state: State<AppState>) -> LobbyJson {
    state.lobby.lock().unwrap().clone()
}

#[tauri::command]
/// Joins through the party server the player typed (DUB-24).
fn player_join(state: State<AppState>, code: String, name: String, relay: String) -> Result<(), String> {
    let relay = check_relay(&relay).map_err(|_| "@bad_relay")?;
    // A Local party has no code.
    let relay = if code.is_empty() { local_server(&relay) } else { relay };
    // Clips are for one party (DUB-10).
    let _ = std::fs::remove_dir_all(state.data.join("clips"));
    let _ = std::fs::remove_dir_all(state.data.join("result"));
    let key = Id::new(&mut OsRandom).to_string();
    state.player.act(move |s| s.start(relay, code, name, key));
    Ok(())
}

#[tauri::command]
async fn player_leave(state: State<'_, AppState>) -> Result<(), String> {
    state.player.leave(Duration::from_secs(2)).await;
    Ok(())
}

/// Asks the host for the party's project file (DUB-55).
#[tauri::command]
fn player_want_project(state: State<AppState>) {
    state.player.act(|s| s.want_project());
}

/// Tries again to keep the dubbed video there was no room for (DUB-157).
#[tauri::command]
fn player_keep_result(state: State<AppState>) {
    state.player.act(|s| s.keep_result());
}

#[tauri::command]
fn player_in_lobby(state: State<AppState>, here: bool) {
    state.player.act(move |s| s.set_in_lobby(here));
}

/// On Record, or done there: its last take is kept (DUB-213).
#[tauri::command]
fn player_at_record(state: State<AppState>, on: bool) {
    state.player.act(move |s| s.set_at_record(on));
}

/// A line is being recorded, or no longer (DUB-219).
#[tauri::command]
fn player_taking(state: State<AppState>, on: bool) {
    state.player.act(move |s| s.set_taking(on));
}

/// Asks the host for the clips there was no room for (DUB-219).
#[tauri::command]
fn player_want_clips(state: State<AppState>) {
    state.player.act(|s| s.want_clips());
}

#[tauri::command]
fn player_view(state: State<AppState>) -> PlayerJson {
    state.player_view.lock().unwrap().clone()
}

#[tauri::command]
fn projects_list(state: State<AppState>) -> Result<Vec<ProjectDto>, String> {
    let store = state.store();
    refuse_missing(store.root())?;
    if let Err(e) = mend_projects(&store, &ffmpeg()) {
        eprintln!("can't put back a damaged project: {e}");
    }
    let list = list_projects(&store, &state.working.ids()).map_err(why)?;
    // One that is worked on can't be edited or played until it's done, whatever it is on disk.
    // An unfinished one still says why after another page was open (DUB-222).
    let row = |p: &Project| project_row(&store, p).with_error(state.working.why(&p.id).filter(|_| p.state == ProjectState::Unfinished));
    Ok(list.iter().map(|p| state.working.row(&p.id).unwrap_or_else(|| row(p))).collect())
}

/// Its disk may be unplugged, which isn't the same as no projects (DUB-149).
fn refuse_missing(root: &std::path::Path) -> Result<(), String> {
    if root.is_dir() { Ok(()) } else { Err(reason("no_folder", &[("folder", &root.display().to_string())])) }
}

/// A project's row when nothing works on it: its size and, once it's ready, how many characters and lines it has and
/// whether its voices are out of date or being made: until they're done it can't be used.
fn project_row(store: &ProjectFolder, p: &Project) -> ProjectDto {
    let row = ProjectDto::new(p, None).with_size(letsdubit_project_folder::folder_size(&store.folder_of(&p.id)));
    match store.load_script(&p.id) {
        Ok(s) if p.state == ProjectState::Ready => row.with_counts(&s).with_needs_voices(export::is_making(&p.id) || !voices_made(store, &p.id, &s)),
        _ => row,
    }
}

/// Tells the screens how far the work on a project is.
fn show(app: &AppHandle, working: &Working, row: ProjectDto) {
    let _ = app.emit("project", working.at(row));
}

/// What to show when a script can't be saved. Lines count from 1, in the order the editor lists them.
fn script_message(e: ScriptError, s: &Script) -> String {
    let who = |i: usize| s.characters.get(i).map(|c| c.name.trim().to_string()).unwrap_or_default();
    let at = |i: usize| (i + 1).to_string();
    match e {
        ScriptError::TooManyCharacters => reason("characters_max", &[("max", "40")]),
        ScriptError::NameEmpty(i) => reason("character_no_name", &[("n", &at(i))]),
        ScriptError::NameTooLong(i) => reason("character_name_long", &[("name", &who(i)), ("max", "40")]),
        ScriptError::NameControl(i) => reason("character_name_line", &[("name", &who(i))]),
        ScriptError::NameTaken(i) => reason("character_twice", &[("name", &who(i))]),
        ScriptError::Colour(i) => reason("character_colour", &[("name", &who(i))]),
        ScriptError::SameId => reason("same_id", &[]),
        ScriptError::UnknownCharacter(i) => reason("line_unassigned", &[("line", &at(i))]),
        ScriptError::TooShort(i) => reason("line_short", &[("line", &at(i))]),
        ScriptError::PastEnd(i) => reason("line_past", &[("line", &at(i))]),
        ScriptError::TextTooLong(i) => reason("line_long", &[("line", &at(i)), ("max", "500")]),
    }
}

/// A small picture from the start of the project's video (made the first time).
#[tauri::command]
async fn project_picture_path(state: State<'_, AppState>, id: String) -> Result<String, String> {
    let store = state.store();
    let running = state.working.ids();
    let p = list_projects(&store, &running).map_err(why)?.into_iter().find(|p| p.id == id && matches!(p.state, ProjectState::Ready | ProjectState::Finding)).ok_or("@not_ready")?;
    tauri::async_runtime::spawn_blocking(move || project_picture(&store, &ffmpeg(), &p))
        .await
        .map_err(|e| e.to_string())?
        .map(|p| p.display().to_string())
        .map_err(why)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct PreviewDto {
    length_ms: u64,
    picture: Option<String>,
}

/// A look at a video picked in New project. Errors when it can't be read.
#[tauri::command]
async fn video_preview(app: tauri::AppHandle, state: State<'_, AppState>, path: String) -> Result<PreviewDto, String> {
    let dir = state.data.join("previews");
    std::fs::create_dir_all(&dir).map_err(why)?;
    let _ = app.asset_protocol_scope().allow_directory(&dir, false);
    let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let out = dir.join(format!("{n}.jpg"));
    tauri::async_runtime::spawn_blocking(move || {
        // Only the newest preview is kept.
        if let Ok(old) = std::fs::read_dir(out.parent().unwrap()) {
            for f in old.flatten() {
                let _ = std::fs::remove_file(f.path());
            }
        }
        preview_video(&ffmpeg(), std::path::Path::new(&path), &out)
            .map(|(length_ms, pic)| PreviewDto { length_ms, picture: pic.then(|| out.display().to_string()) })
            .map_err(|e| match e {
                NotAVideo::MediaMissing => FFMPEG_MISSING.to_string(),
                NotAVideo::Unreadable => "@unreadable".to_string(),
                NotAVideo::OnlySound => "@only_sound".to_string(),
                NotAVideo::TooLong => "@too_long".to_string(),
            })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The picture at `at_ms` of a video picked in New project (DUB-149). The next preview deletes it.
#[tauri::command]
async fn video_picture(state: State<'_, AppState>, path: String, at_ms: u64) -> Result<String, String> {
    let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let out = state.data.join("previews").join(format!("{n}.jpg"));
    tauri::async_runtime::spawn_blocking(move || ffmpeg().picture(std::path::Path::new(&path), at_ms, &out).map(|()| out.display().to_string()))
        .await
        .map_err(|e| e.to_string())?
        .map_err(why)
}

/// How loud the video is, 50 bytes per second (made the first time).
#[tauri::command]
async fn project_waveform_bytes(state: State<'_, AppState>, id: String) -> Result<tauri::ipc::Response, String> {
    let store = state.store();
    let bytes = tauri::async_runtime::spawn_blocking(move || project_waveform(&store, &ffmpeg(), &id).and_then(std::fs::read))
        .await
        .map_err(|e| e.to_string())?
        .map_err(why)?;
    Ok(tauri::ipc::Response::new(bytes))
}

/// A line's original take for the editor (DUB-57): where it was cut from, its file and its loudness.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct OriginalDto {
    line: String,
    character: String,
    from_ms: u64,
    to_ms: u64,
    path: String,
    wave: Vec<u8>,
}

/// Every original take the project holds, each with its wave; none before its voices are split.
#[tauri::command]
async fn project_originals(state: State<'_, AppState>, id: String) -> Result<Vec<OriginalDto>, String> {
    let store = state.store();
    tauri::async_runtime::spawn_blocking(move || {
        letsdubit_core::original::takes(&store, &id)
            .into_iter()
            .filter_map(|t| {
                let wave = letsdubit_core::original::wave(&t).ok()?;
                Some(OriginalDto { path: t.file.display().to_string(), line: t.line.to_string(), character: t.character.map(|c| c.to_string()).unwrap_or_default(), from_ms: t.from_ms, to_ms: t.to_ms, wave })
            })
            .collect()
    })
    .await
    .map_err(|e| e.to_string())
}

/// What Record plays of a line, `from_ms` to `to_ms` of the video, as `clip_sounds` boxes (DUB-207); nothing before the
/// project's voices are split and its original takes are made for its lines as they are.
#[tauri::command]
async fn project_line_sounds(state: State<'_, AppState>, id: String, line: String, from_ms: u64, to_ms: u64) -> Result<tauri::ipc::Response, String> {
    let (store, game) = (state.store(), game_of(&state.game, &id).map_err(|e| e.to_string())?);
    let line = id_from(&line)?;
    let sounds = tauri::async_runtime::spawn_blocking(move || line_sounds(&store, &game, &line, (from_ms, to_ms))).await.map_err(|e| e.to_string())?.map_err(why)?;
    Ok(tauri::ipc::Response::new(sounds))
}

/// Made for the line's few seconds and not kept: whole sounds as long as the video stayed for every character (DUB-110).
fn line_sounds(store: &ProjectFolder, game: &GameFolder, line: &Id, span: (u64, u64)) -> std::io::Result<Vec<u8>> {
    let _busy = export::voices_busy();
    let mut sounds = vec![];
    add_sounds(store, game.project(), line, span, &game.folder().join(format!("line-{line}")), &|wav| std::fs::read(wav), &mut sounds)?;
    Ok(sounds)
}

/// The project's characters and lines.
#[tauri::command]
fn project_script(state: State<AppState>, id: String) -> Result<ScriptDto, String> {
    state.store().load_script(&id).map(|s| ScriptDto::from(&s)).map_err(why)
}

/// Whether the project's voices are out of date (DUB-102).
#[tauri::command]
fn project_needs_voices(state: State<AppState>, id: String) -> Result<bool, String> {
    let store = state.store();
    let script = store.load_script(&id).map_err(why)?;
    Ok(!voices_made(&store, &id, &script))
}

/// Makes the project's voices again; answers once they're made.
#[tauri::command]
async fn project_regenerate_voices(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    if state.working.has(&id) {
        return Err("@not_ready".into());
    }
    not_recorded(&state, &id)?;
    let (store, models) = (state.store(), state.models());
    tauri::async_runtime::spawn_blocking(move || export::regenerate_voices(&app, &store, &models, &id)).await.map_err(|e| e.to_string())?
}

/// Finds the project's characters and lines again, then makes its voices when `voices`. Answers once it started; the
/// row shows the progress and the result, as `project` events.
#[tauri::command]
fn project_regenerate_lines(app: AppHandle, state: State<AppState>, id: String, voices: bool, hints: dto::FindDto) -> Result<(), String> {
    let (store, models) = (state.store(), state.models());
    if !ready(&models) {
        return Err(NO_MODEL.into());
    }
    // The takes and the cast belong to the lines it has now.
    if state.lobby.lock().unwrap().is_running() && state.party_project.lock().unwrap().as_deref() == Some(id.as_str()) {
        return Err("@in_lobby".into());
    }
    if game_of(&state.game, &id).is_ok() {
        return Err("@in_game".into());
    }
    export::not_making(&id)?;
    let p = store.get(&id).map_err(why)?.ok_or("@project_gone")?;
    let finding = Project { state: ProjectState::Finding, ..p.clone() };
    let first = ProjectDto::new(&finding, Some(0)).with_step(step_name(Step::Sound));
    let working = state.working.clone();
    if !working.start(first.clone()) {
        return Err("@not_ready".into());
    }
    let _ = app.emit("project", first);
    // Asked to find them, also in a project made without.
    let hints = Hints { skip: false, ..hints.into() };
    std::thread::spawn(move || {
        let go_on = || working.go_on(&id);
        let bar = Prep::again(voices);
        let mut new = news();
        let mut tell = |stage: PrepStage, step: &'static str, n: u8| {
            if new((stage, n)) {
                show(&app, &working, ProjectDto::new(&finding, Some(bar.percent(stage, n))).with_step(step));
            }
        };
        let sound = check_models(&models);
        let ran = if sound { models::models(&models) } else { Err(std::io::Error::other(MODEL_DAMAGED)) };
        let found = ran.map_err(DetectError::Io).and_then(|m| find_again(&store, &ffmpeg(), &m, &m, &SystemClock, &mut OsRandom, &models, p.clone(), &hints, &mut |step, n| {
            tell(step.into(), step_name(step), n);
            go_on()
        }));
        let (p, error) = match found {
            Ok(p) => {
                let mut error = None;
                if voices && go_on() {
                    // All of them from the video: the split it has was fitted to the old lines.
                    {
                        let _busy = export::voices_busy();
                        forget_voices(&store, &id);
                    }
                    let made = export::prepare_voices(&store, &models, &id, &mut |stage, n| {
                        tell(stage.into(), export::step_of(stage), n);
                        go_on()
                    });
                    // Stopped: its new lines stay, with their voices out of date.
                    error = made.err().filter(|e| e.kind() != std::io::ErrorKind::Interrupted).map(why);
                }
                (p, error)
            }
            Err(e) => (p, Some(detect_message(e))),
        };
        working.end(&id);
        let _ = app.emit("project", project_row(&store, &p).with_error(error));
    });
    Ok(())
}

#[tauri::command]
fn project_script_save(state: State<AppState>, id: String, script: ScriptDto) -> Result<ScriptDto, String> {
    if state.working.has(&id) {
        return Err("@copy_busy".into());
    }
    not_recorded(&state, &id)?;
    export::not_making(&id)?;
    let script = script.script()?;
    match save_script(&state.store(), &SystemClock, &id, &script) {
        // The voices wait until the host asks for them (Jakub, 23 Dec: "let the user decide").
        Ok(s) => {
            tell_party(&state.host, &state.party_project, &state.store(), &id, false);
            Ok(ScriptDto::from(&s))
        }
        Err(SaveScriptError::Script(e)) => Err(script_message(e, &script)),
        Err(SaveScriptError::Gone) => Err("@project_gone".into()),
        Err(SaveScriptError::NotReady) => Err("@copy_busy".into()),
        Err(SaveScriptError::Io(e)) => Err(why(e)),
    }
}

type TakesResult = Result<Vec<dto::LineTakeDto>, String>;

fn takes_answer(r: Result<Vec<letsdubit_core::take::LineTake>, TakeError>) -> TakesResult {
    match r {
        Ok(v) => Ok(v.iter().map(dto::LineTakeDto::from).collect()),
        Err(TakeError::NoSuchLine) => Err("@line_gone".into()),
        Err(TakeError::NoTake) => Err("@no_take".into()),
        Err(TakeError::Empty) => Err("@no_sound".into()),
        Err(TakeError::Io(e)) => Err(why(e)),
    }
}

/// Held while a game's takes change. The host's own takes (commands) and the players' (the party's session) are
/// saved on different threads; each reads the takes file and writes it back, so without it one can undo the other
/// (Jakub, 20 Dec: Progress said 6 / 7 while the player's Record had all 7 kept).
static TAKES: Mutex<()> = Mutex::new(());

fn takes_lock() -> std::sync::MutexGuard<'static, ()> {
    TAKES.lock().unwrap_or_else(|e| e.into_inner())
}

/// How loud the line's original voice is, for a take to match; not looked for with Match original volume off.
fn voice_level(store: &ProjectFolder, project: &str, script: &Script, line: Id, normalize: bool) -> Option<f32> {
    normalize.then(|| letsdubit_core::original::loudness(store, &ffmpeg(), project, script, line)).flatten()
}

fn script_of(store: &ProjectFolder, id: &str) -> Result<Script, TakeError> {
    store.load_script(id).map_err(TakeError::Io)
}

/// Starts a game of the project (DUB-79): it has no takes yet, and the last game's go (DUB-29).
#[tauri::command]
fn game_start(app: AppHandle, state: State<AppState>, project: String) -> Result<(), String> {
    let temp = std::env::temp_dir();
    let script = state.store().load_script(&project).map_err(why)?;
    // A game that can't keep its takes doesn't start (DUB-148). A disk that doesn't say how full it is has room.
    refuse_full(free_room(&temp).unwrap_or(u64::MAX), room_needed(&script))?;
    let _takes = takes_lock();
    let mut now = state.game.lock().unwrap();
    // The last game's takes stay when this one can't start.
    let game = GameFolder::start(&temp, &Id::new(&mut OsRandom), &project).map_err(why)?;
    state.host.act(|s| {
        s.forget_game();
        vec![]
    });
    // Record plays the takes straight from the folder.
    let _ = app.asset_protocol_scope().allow_directory(game.folder(), true);
    let _ = state.store().drop_old_takes(&project);
    *now = Some(Arc::new(game));
    Ok(())
}

pub fn refuse_full(free: u64, needed: u64) -> Result<(), String> {
    if free < needed { Err(reason("disk_needs", &[("mb", &needed.div_ceil(1_000_000).to_string())])) } else { Ok(()) }
}

/// The game is over: its takes go.
#[tauri::command]
fn game_end(state: State<AppState>) {
    state.host.act(|s| {
        s.forget_game();
        vec![]
    });
    let _takes = takes_lock();
    *state.game.lock().unwrap() = None;
}

/// One change to the takes of the project's game, while nothing else changes them.
fn change_takes(store: &ProjectFolder, game: &Game, project: &str, change: impl FnOnce(&GameFolder, &Script) -> Result<Vec<letsdubit_core::take::LineTake>, TakeError>) -> TakesResult {
    let _takes = takes_lock();
    takes_answer(game_of(game, project).map_err(TakeError::Io).and_then(|g| change(&g, &script_of(store, project)?)))
}

/// Every line of the project with its take, in time order (DUB-11).
#[tauri::command]
fn takes_list(state: State<AppState>, project: String) -> TakesResult {
    change_takes(&state.store(), &state.game, &project, |g, s| line_takes(g, s).map_err(TakeError::Io))
}

/// A new recording for a line: the body is the samples (32-bit floats, little-endian);
/// the headers say which project and line, where in the video it began and its rate.
/// Off the window's thread: the sound to match may have to be made from the video first (DUB-97).
#[tauri::command(async)]
fn take_save(state: State<AppState>, request: tauri::ipc::Request) -> TakesResult {
    let read = || Ok::<_, String>((header::<String>(&request, "project")?, Recording::read(&request)?));
    let (project, t) = read()?;
    let store = state.store();
    change_takes(&store, &state.game, &project, |g, s| {
        // The host's own takes count for the stats at the end (DUB-36).
        let in_party = state.party_project.lock().unwrap().as_deref() == Some(project.as_str());
        if in_party {
            state.host.act(move |h| h.tried(t.line));
        }
        let level = voice_level(&store, &project, s, t.line, t.normalize);
        let saved = save_take(g, s, t.line, t.start_ms, &t.samples, t.rate, level, t.normalize);
        // The players hear when there is no room for takes, or there is again (DUB-148).
        let full = matches!(&saved, Err(TakeError::Io(e)) if no_room(e));
        if in_party && (full || saved.is_ok()) {
            state.host.act(move |h| h.disk(full));
        }
        saved
    })
}

/// Match original volume turned on or off for the line's take (DUB-64).
#[tauri::command(async)]
fn take_normalize(state: State<AppState>, project: String, line: String, on: bool) -> TakesResult {
    set_normalize(&state.store(), &state.game, &project, id_from(&line)?, on)
}

fn set_normalize(store: &ProjectFolder, game: &Game, project: &str, line: Id, on: bool) -> TakesResult {
    change_takes(store, game, project, |g, s| {
        let level = voice_level(store, project, s, line, on);
        normalize_take(g, s, line, on, level)
    })
}

#[tauri::command]
fn take_keep(state: State<AppState>, project: String, line: String) -> TakesResult {
    let (store, line) = (state.store(), id_from(&line)?);
    let answer = change_takes(&store, &state.game, &project, |g, s| keep_take(g, s, line));
    // The host's own takes count in everyone's progress (DUB-12). Only this line is added: the kept lines read from
    // the game here could miss a player's take the session keeps meanwhile, and would take it off Progress.
    if answer.is_ok() && state.party_project.lock().unwrap().as_deref() == Some(project.as_str()) {
        state.host.act(move |s| s.kept(line, true));
    }
    answer
}

#[tauri::command]
fn take_move(state: State<AppState>, project: String, line: String, offset_ms: i64) -> TakesResult {
    let (store, line) = (state.store(), id_from(&line)?);
    change_takes(&store, &state.game, &project, |g, s| move_take(g, s, line, offset_ms))
}

#[tauri::command]
fn take_later(state: State<AppState>, project: String, line: String, on: bool) -> TakesResult {
    let (store, line) = (state.store(), id_from(&line)?);
    change_takes(&store, &state.game, &project, |g, s| leave_for_later(g, s, line, on))
}

/// Goes back to a previous take of the line (DUB-93).
#[tauri::command]
fn take_use(state: State<AppState>, project: String, line: String, number: u32) -> TakesResult {
    let (store, line) = (state.store(), id_from(&line)?);
    change_takes(&store, &state.game, &project, |g, s| use_take(g, s, line, number))
}

/// Retake: the line's take goes under its previous ones and the line is to do again (DUB-185).
#[tauri::command]
fn take_clear(state: State<AppState>, project: String, line: String) -> TakesResult {
    let (store, line) = (state.store(), id_from(&line)?);
    let answer = change_takes(&store, &state.game, &project, |g, s| clear_take(g, s, line));
    // It doesn't count in everyone's progress any more.
    if answer.is_ok() && state.party_project.lock().unwrap().as_deref() == Some(project.as_str()) {
        state.host.act(move |s| s.kept(line, false));
    }
    answer
}

/// A take's loudness, for its waveform (DUB-26).
#[tauri::command]
async fn take_waveform(state: State<'_, AppState>, project: String, line: String, number: u32) -> Result<tauri::ipc::Response, String> {
    let path = game_of(&state.game, &project).map_err(why)?.take_path(&id_from(&line)?, number);
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        letsdubit_core::wav::read_mono16(&path).map(|(s, rate)| letsdubit_core::wav::peaks(&s, rate, letsdubit_core::project::WAVEFORM_PER_SECOND))
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(why)?;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Where a take of the line is on disk, for the player.
#[tauri::command]
fn take_path(state: State<AppState>, project: String, line: String, number: u32) -> Result<String, String> {
    let path = game_of(&state.game, &project).map_err(why)?.take_path(&id_from(&line)?, number);
    if path.exists() { Ok(path.display().to_string()) } else { Err("@no_take".into()) }
}

const MODEL_DAMAGED: &str = "@model_damaged";
const NO_MODEL: &str = "@no_models";
const FFMPEG_MISSING: &str = "@no_ffmpeg";
const YT_DLP_MISSING: &str = "@no_ytdlp";

/// Makes the playback copy, then finds the characters and lines, on its own
/// thread, sending `project` events. The project's row until then.
fn import_in_background(app: AppHandle, state: &AppState, p: Project, hints: Hints) -> ProjectDto {
    // Try again does the same, also when nothing more than this gets saved.
    let p = Project { find: Some(hints.clone()), ..p };
    let first = ProjectDto::new(&p, Some(0));
    let (store, working, data) = (state.store(), state.working.clone(), state.data.clone());
    if !working.start(first.clone()) {
        return working.row(&p.id).unwrap_or(first);
    }
    if let Err(e) = store.save(&p) {
        eprintln!("can't save how to find the lines of {}: {e}", p.name);
    }
    let models = data.join("models");
    let id = p.id.clone();
    let going = working.clone();
    let go_on = move || going.go_on(&id);
    std::thread::spawn(move || {
        // Before anything else: a damaged model would close the app halfway (DUB-145).
        if !hints.skip && !check_models(&models) {
            working.end(&p.id);
            let failed = Project { state: ProjectState::Unfinished, ..p };
            let _ = app.emit("project", ProjectDto::new(&failed, None).with_error(Some(MODEL_DAMAGED.into())));
            return;
        }
        // One bar for every stage, each with its rough share (DUB-65).
        let bar = Prep::import(needs_download(&p), !hints.skip, letsdubit_core::speech::split_ready(&models));
        // A project from a link downloads its part first.
        let p = if needs_download(&p) {
            let downloading = Project { state: ProjectState::Downloading, ..p.clone() };
            let mut new = news();
            let got = download_link(&store, &yt_dlp(&data), &SystemClock, p.clone(), &mut |n| {
                if new(n) {
                    show(&app, &working, ProjectDto::new(&downloading, Some(bar.percent(PrepStage::Download, n))));
                }
                go_on()
            });
            match got {
                Ok(p) => p,
                Err(e) => {
                    let error = match e.kind() {
                        std::io::ErrorKind::Interrupted => "Stopped".to_string(),
                        std::io::ErrorKind::NotFound => YT_DLP_MISSING.to_string(),
                        _ => why(e),
                    };
                    working.end(&p.id);
                    if error != "Stopped" {
                        working.failed(&p.id, &error);
                    }
                    let failed = Project { state: ProjectState::Unfinished, ..p };
                    let _ = app.emit("project", ProjectDto::new(&failed, None).with_error(Some(error)));
                    return;
                }
            }
        } else {
            p
        };
        let row = p.clone();
        let mut new = news();
        let done = finish_import(&store, &ffmpeg(), &SystemClock, p, if hints.skip { Then::Done } else { Then::More }, &mut |n| {
            if new(n) {
                show(&app, &working, ProjectDto::new(&row, Some(bar.percent(PrepStage::Copy, n))));
            }
            go_on()
        });
        let mut error = None;
        let p = match done {
            Ok(p) if p.state == ProjectState::Ready => {
                let finding = Project { state: ProjectState::Finding, ..p.clone() };
                let mut new = news();
                let found = models::models(&models).map_err(DetectError::Io).and_then(|m| find_and_save(&store, &ffmpeg(), &m, &m, &SystemClock, &mut OsRandom, &models, p.clone(), &hints, Then::More, &mut |step, n| {
                    if new((step, n)) {
                        show(&app, &working, ProjectDto::new(&finding, Some(bar.percent(step.into(), n))).with_step(step_name(step)));
                    }
                    go_on()
                }));
                match found {
                    Ok(p) => {
                        // The voices are split and saved in the project right away (Jakub, 20 Dec 17:36). Export
                        // does it if this fails or is stopped, or once the voice split files are downloaded.
                        if !hints.skip && go_on() {
                            let mut new = news();
                            let _ = export::prepare_voices(&store, &models, &p.id, &mut |stage, n| {
                                if new((stage, n)) {
                                    show(&app, &working, ProjectDto::new(&finding, Some(bar.percent(stage.into(), n))).with_step(export::step_of(stage)));
                                }
                                go_on()
                            });
                        }
                        // Only now it's ready on the disk too: closed before this, it's one to try again (finding 85).
                        import_done(&store, p.clone()).unwrap_or_else(|e| {
                            eprintln!("can't save that {} is ready: {e}", p.name);
                            p
                        })
                    }
                    Err(e) => {
                        error = Some(detect_message(e));
                        Project { state: ProjectState::Unfinished, ..p }
                    }
                }
            }
            Ok(p) => {
                if p.state == ProjectState::Unfinished {
                    error = Some("Stopped".into());
                }
                p
            }
            Err(e) => {
                error = Some(why(e));
                Project { state: ProjectState::Unfinished, ..row.clone() }
            }
        };
        working.end(&row.id);
        if let Some(why) = error.as_ref().filter(|e| *e != "Stopped") {
            working.failed(&row.id, why);
        }
        let _ = app.emit("project", project_row(&store, &p).with_error(error));
    });
    first
}

fn import_message(e: ImportError) -> String {
    match e {
        ImportError::MediaMissing => FFMPEG_MISSING.into(),
        ImportError::Name(e) => name_message(e),
        ImportError::Io(e) => why(e),
    }
}

fn detect_message(e: DetectError) -> String {
    match e {
        DetectError::Stopped => "Stopped".into(),
        DetectError::NotReady => "@copy_missing".into(),
        DetectError::NoModel => NO_MODEL.into(),
        DetectError::Io(e) => why(e),
    }
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn project_create(app: AppHandle, state: State<AppState>, path: String, name: Option<String>, hints: dto::FindDto, from_ms: Option<u64>, to_ms: Option<u64>) -> Result<ProjectDto, String> {
    let hints = Hints::from(hints);
    if !hints.skip && !ready(&state.models()) {
        return Err(NO_MODEL.into());
    }
    let store = state.store();
    // The part to keep; the end is checked against the video once it's copied in.
    let part = (from_ms.is_some() || to_ms.is_some()).then(|| (from_ms.unwrap_or(0), to_ms.unwrap_or(u64::MAX)));
    let p = start_import_part(&store, &ffmpeg(), &SystemClock, &mut OsRandom, std::path::Path::new(&path), name.as_deref(), part).map_err(import_message)?;
    Ok(import_in_background(app, &state, p, hints))
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct LinkDto {
    url: String,
    title: String,
    length_ms: u64,
    picture_url: Option<String>,
    heights: Vec<u32>,
    frames: Option<FramesDto>,
}

/// The core's `Frames`.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct FramesDto {
    width: u32,
    height: u32,
    columns: u32,
    rows: u32,
    every_ms: u64,
    sheets: Vec<String>,
}

/// The text on the clipboard, for New project's Paste button (the webview won't read it). Not in the window's thread on
/// Linux: there, the window itself hands over what was copied in the app, and waiting for it froze it (DUB-168).
#[cfg_attr(target_os = "linux", tauri::command(async))]
#[cfg_attr(not(target_os = "linux"), tauri::command)]
fn clipboard_text() -> Result<String, String> {
    arboard::Clipboard::new().and_then(|mut c| c.get_text()).map_err(|_| "@no_clipboard".to_string())
}

/// Looks up a pasted link: only YouTube video links are taken.
#[tauri::command]
async fn link_look(state: State<'_, AppState>, text: String) -> Result<LinkDto, String> {
    let url = parse_link(&text).ok_or("@not_link")?;
    let data = state.data.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let info = yt_dlp(&data).look(&url).map_err(|e| match e.kind() {
            std::io::ErrorKind::NotFound => YT_DLP_MISSING.to_string(),
            _ => why(e),
        })?;
        let frames = info.frames.map(|f| FramesDto { width: f.width, height: f.height, columns: f.columns, rows: f.rows, every_ms: f.every_ms, sheets: f.sheets });
        Ok(LinkDto { url, title: info.title, length_ms: info.length_ms, picture_url: info.picture, heights: info.heights, frames })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// New project from a link: downloads From to To (in ms, `None` = start, end) at most
/// `max_height` high (`None`: the best), then as `project_create`.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn project_create_link(app: AppHandle, state: State<AppState>, url: String, length_ms: u64, from_ms: Option<u64>, to_ms: Option<u64>, max_height: Option<u32>, name: String, hints: dto::FindDto) -> Result<ProjectDto, String> {
    let hints = Hints::from(hints);
    if !hints.skip && !ready(&state.models()) {
        return Err(NO_MODEL.into());
    }
    let url = parse_link(&url).ok_or("@not_link")?;
    let (from_ms, to_ms) = check_part(from_ms, to_ms, length_ms).map_err(|e| match e {
        PartError::FromPastEnd => "@from_past",
        PartError::ToPastEnd => "@to_past",
        PartError::TooShort => "@too_short",
    })?;
    let store = state.store();
    let p = start_link_import(&store, &ffmpeg(), &SystemClock, &mut OsRandom, Link { url, from_ms, to_ms, max_height }, &name).map_err(import_message)?;
    Ok(import_in_background(app, &state, p, hints))
}

/// Makes the playback copy again from `parts` of the whole video ([from, to] ms) and moves the
/// lines with it. The row shows the progress; the result comes as a "project" event.
#[tauri::command]
fn project_recut(app: AppHandle, state: State<AppState>, id: String, parts: Vec<[u64; 2]>) -> Result<ProjectDto, String> {
    if state.working.has(&id) {
        return Err("@copy_busy".into());
    }
    not_recorded(&state, &id)?;
    export::not_making(&id)?;
    let store = state.store();
    let p = store.get(&id).map_err(why)?.ok_or("@project_gone")?;
    let copying = Project { state: ProjectState::Copying, ..p.clone() };
    let row = ProjectDto::new(&copying, Some(0));
    let working = state.working.clone();
    if !working.start(row.clone()) {
        return Err("@copy_busy".into());
    }
    // Every screen hears it at once: until the cut is done the project still holds the old lines (DUB-124).
    let _ = app.emit("project", row.clone());
    let (host, party, game) = (state.host.clone(), state.party_project.clone(), state.game.clone());
    let parts: Vec<(u64, u64)> = parts.into_iter().map(|[a, b]| (a, b)).collect();
    std::thread::spawn(move || {
        let mut new = news();
        // Not while the old sound's voices are being saved: they'd outlive the cut.
        let busy = export::voices_busy();
        let was = store.load_script(&id);
        let done = recut(&store, &ffmpeg(), &SystemClock, &id, &parts, &mut |n| {
            if new(n) {
                show(&app, &working, ProjectDto::new(&copying, Some(n)));
            }
            working.go_on(&id)
        });
        drop(busy);
        if let Ok(now) = &done {
            // A game on Result has takes of the lines that just moved (DUB-213).
            if let (Ok(was), Ok(game)) = (was, game_of(&game, &id)) {
                let _takes = takes_lock();
                let _ = cut_takes(&*game, &was, &playback_parts(&p), &playback_parts(now));
            }
            tell_party(&host, &party, &store, &id, true);
        }
        working.end(&id);
        let (p, error) = match done {
            Ok(p) => (p, None),
            Err(e) => (p, Some(match e {
                RecutError::Parts(ClipError::Empty) => "@no_part_left".to_string(),
                RecutError::Parts(ClipError::PastEnd) => "@from_past".to_string(),
                RecutError::Parts(ClipError::TooShort) => "@too_short".to_string(),
                RecutError::VideoMissing => "@copy_missing".to_string(),
                RecutError::Gone => "@project_gone".to_string(),
                RecutError::Io(e) if e.kind() == std::io::ErrorKind::Interrupted => "Stopped".to_string(),
                RecutError::Io(e) => why(e),
            })),
        };
        let _ = app.emit("project", project_row(&store, &p).with_error(error));
    });
    Ok(row)
}

/// The parts of the whole video a project plays.
fn playback_parts(p: &Project) -> Vec<(u64, u64)> {
    p.clip.as_ref().map_or_else(|| vec![(0, u64::MAX)], |c| c.parts.clone())
}

#[tauri::command]
fn project_retry(app: AppHandle, state: State<AppState>, id: String) -> Result<ProjectDto, String> {
    let store = state.store();
    let running = state.working.ids();
    let p = match retry_import(&store, &ffmpeg(), &running, &id) {
        Ok(p) => p,
        Err(RetryError::MediaMissing) => return Err(FFMPEG_MISSING.into()),
        Err(RetryError::Running) => return Err("@copy_busy".into()),
        Err(RetryError::Gone) => return Err("@project_gone".into()),
        Err(RetryError::Io(e)) => return Err(why(e)),
    };
    let hints = p.find.clone().unwrap_or_default();
    if !hints.skip && !ready(&state.models()) {
        return Err(NO_MODEL.into());
    }
    Ok(import_in_background(app, &state, p, hints))
}

/// Stops a project's download, copy or line finding; it ends up Unfinished, to try again or delete. A stopped cut
/// leaves the project as it was, and stopped voices leave them out of date.
#[tauri::command]
fn project_stop(app: AppHandle, state: State<AppState>, id: String) {
    if let Some(row) = state.working.stop(&id) {
        let _ = app.emit("project", row);
    }
    export::stop_making(&id);
}

#[tauri::command]
fn project_remove(state: State<AppState>, id: String) -> Result<(), String> {
    if state.working.has(&id) {
        return Err("@copy_busy".into());
    }
    not_recorded(&state, &id)?;
    export::not_making(&id)?;
    remove_project(&state.store(), &id).map_err(why)
}

fn name_message(e: ProjectNameError) -> String {
    match e {
        ProjectNameError::Empty => reason("no_name", &[]),
        ProjectNameError::TooLong => reason("name_long", &[("max", "80")]),
        ProjectNameError::Character => reason("name_characters", &[]),
    }
}

#[tauri::command]
fn project_rename(state: State<AppState>, id: String, name: String) -> Result<ProjectDto, String> {
    let running = state.working.ids();
    if running.contains(&id) {
        return Err("@copy_busy".into());
    }
    not_recorded(&state, &id)?;
    match rename_project(&state.store(), &SystemClock, &id, &name) {
        Ok(p) => Ok(project_row(&state.store(), &list_projects(&state.store(), &running).ok().and_then(|l| l.into_iter().find(|x| x.id == p.id)).unwrap_or(p))),
        Err(RenameError::Name(e)) => Err(name_message(e)),
        Err(RenameError::Gone) => Err("@project_gone".into()),
        Err(RenameError::Io(e)) => Err(why(e)),
    }
}

#[tauri::command]
fn project_reveal(state: State<AppState>, id: String) -> Result<(), String> {
    letsdubit_project_folder::reveal(&state.store().folder_of(&id)).map_err(why)
}

/// The playback copy, for the editor's player.
#[tauri::command]
fn project_video(state: State<AppState>, id: String) -> Result<String, String> {
    let path = letsdubit_core::ports::ProjectStore::proxy_path(&state.store(), &id);
    if path.exists() { Ok(path.display().to_string()) } else { Err("@copy_missing".into()) }
}

#[tauri::command]
fn projects_folder(state: State<AppState>) -> String {
    state.projects_root.lock().unwrap().display().to_string()
}

/// Refuses, saying why, to change the Projects folder while a game or a lobby needs its project there (DUB-145).
fn nothing_on(state: &AppState) -> Result<(), String> {
    refuse_folder(&state.lobby.lock().unwrap(), &state.game)
}

fn refuse_folder(lobby: &LobbyJson, game: &Game) -> Result<(), String> {
    if lobby.is_running() || game.lock().unwrap().is_some() { Err("@games_open".into()) } else { Ok(()) }
}

#[tauri::command]
fn projects_set_folder(app: AppHandle, state: State<AppState>, path: String) -> Result<String, String> {
    // A project that is being made is in the old one (DUB-217).
    if !state.working.is_empty() {
        return Err("@projects_busy".into());
    }
    nothing_on(&state)?;
    try_folder(std::path::Path::new(&path))?;
    use_folder(&app, &state, &path)?;
    Ok(path)
}

/// Makes the folder and a file in it, to refuse one the app can't write in before anything is kept there (DUB-222).
/// The system's own folders are refused even where it can: Windows lets an administrator write in them (Jakub, 2 Jan).
pub fn try_folder(folder: &std::path::Path) -> Result<(), String> {
    if in_any(folder, &system_folders()) {
        return Err("@folder_refused".into());
    }
    let file = folder.join(".letsdubit-test");
    std::fs::create_dir_all(folder).and_then(|()| std::fs::write(&file, b"")).map_err(refused)?;
    let _ = std::fs::remove_file(file);
    Ok(())
}

/// Where the system and its programs are.
fn system_folders() -> Vec<PathBuf> {
    #[cfg(windows)]
    return ["SystemRoot", "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432"].iter().filter_map(std::env::var_os).map(PathBuf::from).collect();
    #[cfg(target_os = "macos")]
    return ["/System", "/Library", "/Applications", "/usr", "/bin", "/sbin", "/etc", "/dev"].map(PathBuf::from).to_vec();
    #[cfg(not(any(windows, target_os = "macos")))]
    return ["/usr", "/bin", "/sbin", "/lib", "/lib64", "/boot", "/etc", "/dev", "/proc", "/sys"].map(PathBuf::from).to_vec();
}

/// Whether `folder` is one of `roots` or inside one, however it's written: links and `..` are followed, and capitals
/// don't matter. It doesn't have to be there yet.
fn in_any(folder: &std::path::Path, roots: &[PathBuf]) -> bool {
    let real = |path: &std::path::Path| {
        let there = path.ancestors().find_map(|a| Some((a.canonicalize().ok()?, path.strip_prefix(a).ok()?)));
        let whole = there.map_or_else(|| path.to_path_buf(), |(a, rest)| a.join(rest));
        PathBuf::from(whole.to_string_lossy().to_lowercase())
    };
    let folder = real(folder);
    roots.iter().filter(|r| !r.as_os_str().is_empty()).any(|r| folder.starts_with(real(r)))
}

fn refused(e: std::io::Error) -> String {
    // A system's own folder, such as /proc, has no place for files at all.
    match e.kind() {
        std::io::ErrorKind::PermissionDenied | std::io::ErrorKind::ReadOnlyFilesystem | std::io::ErrorKind::NotFound => "@folder_refused".into(),
        _ => why(e),
    }
}

/// Keeps the projects folder in `projects-folder.txt`. On a first start the app's own folder isn't there yet.
fn save_folder(data: &std::path::Path, path: &str) -> std::io::Result<()> {
    write_whole(&data.join("projects-folder.txt"), path.as_bytes())
}

/// A folder kept in the app's data as `file`; none, or a damaged one, is the default.
fn saved_folder(data: &std::path::Path, file: &str) -> Option<String> {
    let text = std::fs::read_to_string(data.join(file)).ok()?;
    Some(text.trim().to_string()).filter(|s| !s.is_empty() && !s.contains('\0'))
}

fn use_folder(app: &AppHandle, state: &AppState, path: &str) -> Result<(), String> {
    save_folder(&state.data, path).map_err(why)?;
    let _ = app.asset_protocol_scope().allow_directory(path, true);
    *state.projects_root.lock().unwrap() = path.into();
    Ok(())
}

#[derive(serde::Serialize)]
struct MovedDto {
    /// Some old files couldn't be deleted.
    left: bool,
    /// Each dubbed video's folder before and now (DUB-217).
    #[serde(skip_serializing_if = "Vec::is_empty")]
    moved: Vec<(String, String)>,
}

/// Moves the projects to `path` and uses it, unless a project is being made or a party uses them.
#[tauri::command]
async fn projects_move_folder(app: AppHandle, state: State<'_, AppState>, path: String, progress: Channel<u8>) -> Result<MovedDto, String> {
    if !state.working.is_empty() {
        return Err("@projects_busy".into());
    }
    nothing_on(&state)?;
    try_folder(std::path::Path::new(&path))?;
    let (from, to) = (state.projects_root.lock().unwrap().clone(), PathBuf::from(&path));
    let stop = state.move_stop.clone();
    stop.store(false, Ordering::Relaxed);
    let moved = tauri::async_runtime::spawn_blocking(move || move_projects(&from, &to, &mut |p| { let _ = progress.send(p); }, &|| !stop.load(Ordering::Relaxed)))
        .await
        .map_err(|e| e.to_string())?
        .map_err(stopped_or)?;
    if let Err(e) = use_folder(&app, &state, &path) {
        moved.undo();
        return Err(e);
    }
    let done = tauri::async_runtime::spawn_blocking(move || moved.finish()).await.unwrap_or(false);
    Ok(MovedDto { left: !done, moved: vec![] })
}

/// Stops moving the projects or the dubbed videos to another folder.
#[tauri::command]
fn move_stop(state: State<AppState>) {
    state.move_stop.store(true, Ordering::Relaxed);
}

/// The message for work that failed, or that the host stopped (the UI knows "Stopped").
fn stopped_or(e: std::io::Error) -> String {
    if e.kind() == std::io::ErrorKind::Interrupted { "Stopped".into() } else { why(e) }
}

#[derive(serde::Serialize)]
struct SpeechModelDto {
    /// Every model file is here.
    ready: bool,
    /// The size of all of them.
    bytes: u64,
    /// What is left to download.
    left: u64,
    /// The files not here yet, by their path in the models folder.
    missing: Vec<&'static str>,
}

/// How far one model file's download is, and all of them together (0–100).
#[derive(serde::Serialize, Clone)]
struct ModelProgress {
    path: String,
    percent: u8,
    all: u8,
}

#[tauri::command]
fn speech_model(state: State<AppState>) -> SpeechModelDto {
    let dir = state.models();
    let missing = missing(&dir);
    SpeechModelDto { ready: ready(&dir), bytes: model_bytes(), left: missing.iter().map(|f| f.bytes).sum(), missing: missing.iter().map(|f| f.path).collect() }
}

#[derive(serde::Serialize)]
struct LanguageDto {
    code: String,
    name: String,
}

/// The languages the lines recognition model knows (DUB-135).
#[tauri::command]
fn speech_languages() -> Vec<LanguageDto> {
    models::languages().into_iter().map(|l| LanguageDto { code: l.code, name: l.name }).collect()
}

/// The Advanced settings as they are when nobody changes them (DUB-142).
#[tauri::command]
fn find_defaults() -> dto::RulesDto {
    Rules::default().into()
}

#[tauri::command]
async fn speech_model_download(state: State<'_, AppState>, progress: Channel<ModelProgress>) -> Result<(), String> {
    let (dir, stop, running) = (state.models(), state.speech_stop.clone(), state.speech_downloading.clone());
    if running.swap(true, Ordering::SeqCst) {
        return Err("@models_busy".into());
    }
    stop.store(false, Ordering::Relaxed);
    let done = tauri::async_runtime::spawn_blocking(move || {
        std::fs::create_dir_all(&dir)?;
        let todo = missing(&dir);
        let total = todo.iter().map(|f| f.bytes).sum::<u64>().max(1);
        // How many bytes of each file are here; a message goes out when a file's percent moves.
        let got: Mutex<std::collections::HashMap<String, u64>> = Mutex::default();
        download_model(&Http, &dir, &|path, done| {
            let size = todo.iter().find(|f| f.path == path).map_or(1, |f| f.bytes);
            let mut got = got.lock().unwrap();
            let before = got.insert(path.into(), done);
            if before.map(|b| b * 100 / size) != Some(done * 100 / size) {
                let all = got.values().sum::<u64>() * 100 / total;
                let _ = progress.send(ModelProgress { path: path.into(), percent: (done * 100 / size) as u8, all: all as u8 });
            }
            !stop.load(Ordering::Relaxed)
        })
    })
    .await;
    running.store(false, Ordering::SeqCst);
    done
    .map_err(|e| e.to_string())?
    .map_err(stopped_or)
}

fn step_name(s: Step) -> &'static str {
    match s {
        Step::Sound => "sound",
        Step::Words => "words",
        Step::Voices => "voices",
        Step::Group => "group",
    }
}

/// Removes the downloaded model, unless it's downloading or a project is being made.
#[tauri::command]
fn speech_model_remove(state: State<AppState>) -> Result<(), String> {
    if state.speech_downloading.load(Ordering::SeqCst) {
        return Err("@models_busy".into());
    }
    if !state.working.is_empty() {
        return Err("@projects_busy".into());
    }
    remove_model(&state.models()).map_err(why)
}

#[tauri::command]
fn speech_stop(state: State<AppState>) {
    state.speech_stop.store(true, Ordering::Relaxed);
}

/// Runs a session; keeps its latest view for `*_view` and emits it as `event`.
fn spawn<S: Session + Send + 'static, V: serde::Serialize + Clone + PartialEq + Send + 'static>(
    app: &AppHandle,
    session: S,
    event: &'static str,
    mut view: impl FnMut(&S) -> V + Send + 'static,
) -> (Handle<S>, Arc<Mutex<V>>) {
    let shared = Arc::new(Mutex::new(view(&session)));
    let (handle, cmds) = channel();
    let (app, keep) = (app.clone(), shared.clone());
    tauri::async_runtime::spawn(run(WsConnector, session, cmds, move |s: &S| {
        let v = view(s);
        let mut last = keep.lock().unwrap();
        // Most of what comes while a file goes out changes nothing on screen.
        if *last != v {
            *last = v.clone();
            drop(last);
            let _ = app.emit(event, v);
        }
    }));
    (handle, shared)
}

/// The app's own folder. LETSDUBIT_DATA_DIR keeps test runs away from your own profile.
fn data_folder(app: &AppHandle) -> tauri::Result<PathBuf> {
    match std::env::var_os("LETSDUBIT_DATA_DIR") {
        Some(dir) => Ok(dir.into()),
        None => app.path().app_data_dir(),
    }
}

/// One copy of the app for each data folder (DUB-124): a later one hands its files to the first and ends. A plugin,
/// because those start before the first window is made.
fn only_copy() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("only-copy")
        .setup(|app, _| {
            match letsdubit_one_copy::claim(&data_folder(app)?, &opened_with(), &mut OsRandom) {
                Ok(Some(copy)) => {
                    app.manage(copy);
                }
                Ok(None) => std::process::exit(0),
                // Better two copies than none.
                Err(e) => eprintln!("can't tell whether the app is open already: {e}"),
            }
            Ok(())
        })
        .build()
}

/// The project files among the app's arguments, by their full paths: the copy that opens them may run in another folder.
/// And the party links (DUB-201).
fn opened_with() -> Vec<String> {
    let files = project_files::project_files_in(std::env::args().skip(1)).into_iter().map(|f| std::path::absolute(&f).map_or(f, |p| p.display().to_string()));
    files.chain(std::env::args().skip(1).filter(|a| party_links::is_party_link(a))).collect()
}

/// Opens the project files and the party link the app was started with.
fn open(app: &AppHandle, with: Vec<String>) {
    party_links::open(app, &with);
    project_files::open(app, project_files::project_files_in(with));
}

/// The app was started again: it comes to the front, with what it was started with.
fn started_again(app: &AppHandle, with: Vec<String>) {
    to_front(app);
    open(app, with);
}

fn to_front(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn main() {
    if models::ran() {
        return;
    }
    let context = tauri::generate_context!();
    #[cfg(target_os = "linux")]
    linux::play_own_files(context.config().product_name.as_deref());
    // A playback copy in progress must stop when the app closes.
    if let Err(e) = letsdubit_ffmpeg::end_with_app() {
        eprintln!("can't tie FFmpeg to the app: {e}");
    }
    // From the start: macOS hands over the file or link that opened the app before setup runs.
    let builder = tauri::Builder::default().manage(project_files::Opened::default()).manage(party_links::Opened::default());
    #[cfg(target_os = "macos")]
    let builder = builder.menu(quit::menu).on_menu_event(quit::on_menu);
    #[cfg(target_os = "macos")]
    let builder = builder.register_asynchronous_uri_scheme_protocol("asset", |page, request, responder| own_files::answer(page.app_handle(), request, responder));
    let app = builder
        .setup(|app| {
            #[cfg(target_os = "linux")]
            if let Some(window) = app.get_webview_window("main") {
                linux::allow_microphone(&window, app.config().build.dev_url.clone().filter(|_| tauri::is_dev()))?;
            }
            let data = data_folder(app.handle())?;
            let projects_root = saved_folder(&data, "projects-folder.txt").map_or_else(|| data.join("projects"), PathBuf::from);
            // The app's own: only a folder the host picked can be missing.
            let _ = std::fs::create_dir_all(data.join("projects"));
            let idle_host = HostSession::new(String::new(), String::new(), String::new(), JsonCodec);
            let (clip_jobs, clip_rx) = std::sync::mpsc::channel::<Vec<Wanted>>();
            let clip_jobs = Mutex::new(clip_jobs);
            let roots = Arc::new(Mutex::new(projects_root.clone()));
            let party_project: Arc<Mutex<Option<String>>> = Arc::default();
            let party_file = open_party::PartyFile::in_folder(&data);
            let left_open = party_file.read();
            // Deletes the games that are over.
            letsdubit_project_folder::left_games(&std::env::temp_dir(), left_open.as_ref().and_then(|l| l.folder()));
            let server_port = local_server::Port::default();
            export::clean_up(&data);
            let library = PathBuf::from(export::folder(app.handle(), &data));
            std::thread::spawn(move || export::sweep(&library));
            let projects = ProjectFolder::new(projects_root.clone());
            std::thread::spawn(move || projects.drop_old_sounds());
            let game = Game::default();
            let idle_host = idle_host.with_takes(Box::new(PartyTakes { root: roots.clone(), project: party_project.clone(), game: game.clone() }));
            let party_cast: export::Cast = Arc::default();
            let cast_of = party_cast.clone();
            let mut party_file = party_file.keeping(party_project.clone(), game.clone(), server_port.clone());
            let (host, lobby) = spawn(app.handle(), idle_host, "lobby", move |s: &Host| {
                let v = s.view();
                party_file.keep(s.open_party(), s.game_alone());
                *cast_of.lock().unwrap() = v.played.iter().map(|(c, r)| (*c, r.played_by.clone())).collect();
                let w = s.wanted();
                if !w.is_empty() {
                    let _ = clip_jobs.lock().unwrap().send(w);
                }
                LobbyJson::from(&v)
            });
            let idle_player = PlayerSession::new(String::new(), String::new(), String::new(), Device::Desktop, JsonCodec)
                .with_clips(Box::new(ClipFolder::new(data.join("clips"))))
                .with_result(Box::new(ResultFolder::new(data.join("result"))));
            let (player, player_view) = spawn(app.handle(), idle_player, "player", |s: &Player| PlayerJson::from(&s.view()));
            // The editor plays each project's proxy.mp4 straight from its folder.
            let _ = app.asset_protocol_scope().allow_directory(&projects_root, true);
            // A player's clips from the host (DUB-10, DUB-12).
            let _ = app.asset_protocol_scope().allow_directory(data.join("clips"), false);
            let _ = app.asset_protocol_scope().allow_directory(data.join("result"), false);
            // Dubbed videos' pictures (DUB-29).
            let _ = app.asset_protocol_scope().allow_directory(data.join("video-pictures"), false);
            let maker = host.clone();
            app.manage(AppState {
                profiles: ProfileFile::in_folder(&data),
                host,
                lobby,
                player,
                player_view,
                projects_root: roots.clone(),
                data: data.clone(),
                party_project: party_project.clone(),
                party_cast,
                game,
                left_open: Mutex::new(left_open),
                working: Working::default(),
                speech_stop: Arc::default(),
                move_stop: Arc::default(),
                speech_downloading: Arc::default(),
            });
            std::thread::spawn(move || clip_maker(clip_rx, maker, roots, party_project));
            app.manage(local_server::LocalServer::new(data.clone(), local_server::web_dir(app), server_port));
            // A .dubit file opened from the file manager (DUB-52) starts the app with its path.
            open(app.handle(), opened_with());
            if let Some(copy) = app.try_state::<OnlyCopy>() {
                let app = app.handle().clone();
                copy.listen(move |with| started_again(&app, with))?;
            }
            Ok(())
        })
        .plugin(only_copy())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            profile_load, profile_save, profile_new_id,
            host_start,
            open_party::host_left_open, open_party::host_reopen, open_party::host_close_left,
            open_party::game_left, open_party::game_go_on, open_party::game_drop, open_party::game_stage,
            host_in_lobby,
            host_leave,
            host_view,
            local_server::server_status, local_server::server_start, local_server::server_allow, local_server::server_stop,
            local_server::server_disconnect, local_server::server_logs, local_server::server_clear_logs,
            local_server::defaults_relay,
            defaults_web,
            updates::update_check, updates::update_install, updates::update_open_page,
            host_remove,
            host_rename,
            player_rename,
            host_set_cast,
            host_start_recording,
            export::export_info,
            export::export_run,
            export::export_send,
            export::export_show,
            export::export_preview,
            export::videos_list,
            export::library_folder,
            export::library_set_folder,
            export::library_move_folder,
            export::export_stop,
            export::export_subtitles,
            export::videos_remove,
            export::videos_rename,
            export::player_result,
            export::player_result_save,
            player_clips,
            player_send_take, player_at_record,
            host_assign,
            player_join,
            player_leave,
            player_want_project,
            player_keep_result,
            player_taking,
            player_want_clips,
            player_in_lobby,
            player_view,
            project_files::host_project_offer, project_files::player_project_save,
            project_files::project_export, project_files::project_import, project_files::projects_opened, party_links::party_link_opened, project_files::project_file_name, project_files::project_file_there,
            projects_list, project_create, project_retry, project_remove, project_rename, project_reveal, project_video, project_script, project_script_save, project_needs_voices, export::project_voicing, project_regenerate_voices, project_regenerate_lines, project_picture_path, video_preview, video_picture, clipboard_text, project_recut, link_look, project_create_link, project_waveform_bytes, project_originals, project_line_sounds, projects_folder, projects_set_folder, projects_move_folder,
            speech_model, speech_languages, find_defaults, speech_model_download, speech_model_remove, speech_stop, project_stop, move_stop,
            game_start, game_end, takes_list, take_save, take_keep, take_move, take_later, take_normalize, take_use, take_clear, take_path, take_waveform, host_end_recording, host_cancel_game
        ])
        .build(context)
        .expect("failed to start Let's dub it!");

    app.run(|app, event| {
        // macOS hands a .dubit file opened from Finder to the app as an event (DUB-52), and a party link (DUB-201).
        #[cfg(target_os = "macos")]
        if let RunEvent::Opened { urls } = &event {
            project_files::open(app, urls.iter().filter_map(|u| u.to_file_path().ok()).map(|p| p.display().to_string()).collect());
            let links: Vec<String> = urls.iter().map(|u| u.to_string()).filter(|u| party_links::is_party_link(u)).collect();
            if !links.is_empty() {
                to_front(app);
                party_links::open(app, &links);
            }
        }
        if let RunEvent::Exit = event {
            if let Some(copy) = app.try_state::<OnlyCopy>() {
                copy.closing();
            }
            // Closing the app ends the party or leaves it: tell the relay, but never hang on it.
            let state = app.state::<AppState>();
            tauri::async_runtime::block_on(async {
                let end = letsdubit_runtime::end_party(&WsConnector, &state.host, Duration::from_secs(2));
                let _ = tokio::join!(tokio::time::timeout(Duration::from_secs(6), end), state.player.leave(Duration::from_secs(2)));
            });
            export::clean_up(&state.data);
            // The game ends with the app.
            *state.game.lock().unwrap() = None;
            // Last, so nothing takes their end for a failure.
            letsdubit_ffmpeg::stop_all();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    /// DUB-192: a Mac kept the test server after an update to the release: "lobby with this code does not exist".
    #[test]
    fn a_profile_drops_the_server_of_another_build() {
        let profile = |relay: &str, web: &str| Profile::new("Jakub", relay, web, letsdubit_core::profile::Theme::System, "i".into()).unwrap();
        for own in ["dev", "play"] {
            let p = with_default_web(profile(&format!("wss://{own}.letsdubit.pl/relay"), &format!("https://{own}.letsdubit.pl")));
            assert_eq!((p.relay_url.as_str(), p.web_url.as_str()), ("", WEB_URL.trim_end_matches('/')));
        }
        let mine = with_default_web(profile("wss://party.example/relay", "https://party.example"));
        assert_eq!((mine.relay_url.as_str(), mine.web_url.as_str()), ("wss://party.example/relay", "https://party.example"));
        assert_eq!(own_relay(&defaults_relay()), "");
    }

    /// DUB-222 (U66): it said "successfully changed", and importing failed later.
    #[test]
    fn a_folder_the_app_cant_write_in_is_refused() {
        let folder = std::env::temp_dir().join(format!("letsdubit-try-{}", std::process::id()));
        assert_eq!(try_folder(&folder), Ok(()));
        assert_eq!(std::fs::read_dir(&folder).unwrap().count(), 0, "nothing is left in it");
        let _ = std::fs::remove_dir_all(&folder);
        #[cfg(target_os = "linux")]
        assert_eq!(try_folder(std::path::Path::new("/proc")), Err("@folder_refused".into()));
        let source = include_str!("main.rs");
        for changes in ["fn projects_set_folder", "async fn projects_move_folder"] {
            let body = source.split(changes).nth(1).unwrap();
            assert!(body.find("try_folder(").unwrap() < body.find("use_folder(").unwrap(), "{changes} keeps the old one");
        }
    }

    /// Jakub, 2 Jan: "4. it wasn't refused", about C:\Windows: an administrator can write in it.
    #[test]
    fn the_systems_own_folders_are_refused_even_when_they_can_be_written_in() {
        let temp = std::env::temp_dir().join(format!("letsdubit-system-{}", std::process::id()));
        let windows = temp.join("Windows");
        std::fs::create_dir_all(windows.join("System32")).unwrap();
        std::fs::create_dir_all(temp.join("Videos")).unwrap();
        let system = [windows.clone()];
        for inside in [windows.clone(), windows.join("System32"), windows.join("new").join("dubs"), temp.join("Videos").join("..").join("Windows")] {
            assert!(in_any(&inside, &system), "{}", inside.display());
        }
        for outside in [temp.clone(), temp.join("Videos"), temp.join("Windows dubs")] {
            assert!(!in_any(&outside, &system), "{}", outside.display());
        }
        assert!(!in_any(&temp, &[PathBuf::new()]), "a folder this computer doesn't have");
        std::fs::remove_dir_all(&temp).unwrap();

        // The CI's Windows runs as an administrator, and a container as root.
        let real = if cfg!(windows) { PathBuf::from(std::env::var_os("SystemRoot").unwrap()) } else { PathBuf::from("/usr") };
        for folder in [real.clone(), PathBuf::from(real.to_string_lossy().to_uppercase()).join("letsdubit-never-made")] {
            if cfg!(target_os = "linux") && folder != real { continue; }
            assert_eq!(try_folder(&folder), Err("@folder_refused".into()), "{}", folder.display());
            assert!(!folder.ends_with("letsdubit-never-made") || !folder.exists());
        }
        assert_eq!(try_folder(&std::env::temp_dir().join("letsdubit-allowed")), Ok(()));
        let _ = std::fs::remove_dir_all(std::env::temp_dir().join("letsdubit-allowed"));
    }

    /// Jakub, 19 Dec 22:22: "when setting the up for the first time (wizard) you cannot change project's folder".
    /// The app's own folder isn't there until the profile is saved, at the wizard's end.
    #[test]
    fn the_projects_folder_is_kept_before_the_first_profile() {
        let data = std::env::temp_dir().join(format!("letsdubit-first-{}", std::process::id())).join("app");
        let _ = std::fs::remove_dir_all(&data);
        save_folder(&data, "D:\\Dubs").unwrap();
        assert_eq!(saved_folder(&data, "projects-folder.txt").as_deref(), Some("D:\\Dubs"));
        // DUB-145: a power cut can leave zeros.
        for damaged in [&[0; 7][..], b"", &[0xff; 7]] {
            std::fs::write(data.join("projects-folder.txt"), damaged).unwrap();
            assert_eq!(saved_folder(&data, "projects-folder.txt"), None);
        }
        let _ = std::fs::remove_dir_all(data.parent().unwrap());
    }

    /// Finding 138: a missing folder read "No projects yet".
    #[test]
    fn a_missing_projects_folder_is_not_an_empty_one() {
        let dir = std::env::temp_dir().join(format!("letsdubit-missing-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(refuse_missing(&dir), Ok(()));
        std::fs::remove_dir_all(&dir).unwrap();
        assert!(refuse_missing(&dir).unwrap_err().starts_with("@no_folder\u{1f}"));
    }

    /// DUB-145: with the folder changed, a finished game's project was gone and it couldn't be exported.
    #[test]
    fn the_projects_folder_stays_while_a_game_or_a_lobby_is_on() {
        let temp = std::env::temp_dir().join(format!("letsdubit-folder-{}", std::process::id()));
        std::fs::create_dir_all(&temp).unwrap();
        let mut s = Host::new("me".into(), "ws://x".into(), "Jakub".into(), JsonCodec);
        let game = Game::default();
        let refused = |s: &Host| refuse_folder(&LobbyJson::from(&s.view()), &game).is_err();
        assert!(!refused(&s));
        *game.lock().unwrap() = Some(Arc::new(GameFolder::start(&temp, &Id::new(&mut OsRandom), "p").unwrap()));
        assert!(refused(&s), "a game alone, until Back to lobby");
        *game.lock().unwrap() = None;
        s.host();
        assert!(refused(&s), "a lobby");
        let _ = std::fs::remove_dir_all(&temp);
    }

    /// DUB-90: the app's own yt-dlp runs from its data folder, also when the app was downloaded.
    #[test]
    #[cfg(unix)]
    fn a_shipped_program_runs_from_its_copy() {
        let dir = std::env::temp_dir().join(format!("letsdubit-program-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let (shipped, own) = (dir.join("shipped"), dir.join("tools").join("own"));
        std::fs::copy("/bin/echo", &shipped).unwrap();
        #[cfg(target_os = "macos")]
        assert!(std::process::Command::new("xattr").args(["-w", "com.apple.quarantine", "0081;00000000;Safari;"]).arg(&shipped).status().unwrap().success());
        for _ in 0..2 {
            copy_program(&shipped, &own).unwrap();
            assert_eq!(std::process::Command::new(&own).arg("hi").output().unwrap().stdout, b"hi\n");
        }
        #[cfg(target_os = "macos")]
        assert!(!String::from_utf8_lossy(&std::process::Command::new("xattr").arg(&own).output().unwrap().stdout).contains("quarantine"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// DUB-148: a game started on a disk with no room for its takes.
    #[test]
    fn a_game_needs_room_for_its_takes() {
        assert_eq!(refuse_full(300_000_000, 300_000_000), Ok(()));
        assert_eq!(refuse_full(299_999_999, 300_000_001), Err(reason("disk_needs", &[("mb", "301")])));
        let line = letsdubit_core::script::Line { id: Id::new(&mut OsRandom), character: None, start_ms: 1000, end_ms: 4000, text: String::new() };
        // Two takes of 5 s, each as recorded and with its loudness matched.
        assert_eq!(room_needed(&Script { characters: vec![], lines: vec![line] }) - room_needed(&Script::default()), 2 * 5 * 192_000);
        assert!(free_room(&std::env::temp_dir()).unwrap() > 0);
    }

    /// Jakub, 20 Dec: Progress said 6 / 7 while the player's Record had all 7 kept. A player's take is saved on the
    /// party's thread while the host saves their own on another; both rewrite the takes file, so they take turns.
    #[test]
    fn a_players_take_waits_while_the_host_changes_the_takes() {
        let root = std::env::temp_dir().join(format!("letsdubit-takes-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let store = ProjectFolder::new(root.clone());
        std::fs::create_dir_all(store.folder_of("p")).unwrap();
        let [h, p, c] = [(); 3].map(|()| Id::new(&mut OsRandom));
        let line = |id: Id| letsdubit_core::script::Line { id, character: Some(c), start_ms: 0, end_ms: 1000, text: "Hi".into() };
        store.save_script("p", &Script { characters: vec![], lines: vec![line(h), line(p)] }).unwrap();
        let game: Game = Arc::new(Mutex::new(Some(Arc::new(GameFolder::start(&root, &Id::new(&mut OsRandom), "p").unwrap()))));
        let sink = PartyTakes { root: Arc::new(Mutex::new(root.clone())), project: Arc::new(Mutex::new(Some("p".into()))), game: game.clone() };
        let wav = letsdubit_core::wav::encode_mono16(&[0.0; 480], 48_000);
        let held = takes_lock();
        let player = std::thread::spawn(move || letsdubit_core::ports::TakeSink::take(&sink, &p, 0, &wav, false).unwrap());
        std::thread::sleep(std::time::Duration::from_millis(300));
        assert!(!player.is_finished(), "the player's take waits for the host's change");
        drop(held);
        player.join().unwrap();
        assert_eq!(kept_lines(&store, &game, "p"), vec![p]);
        assert_eq!(kept_lines(&store, &game, "q"), vec![], "another project's game isn't on");
        // DUB-79: nothing of the game is in the project.
        assert_eq!(std::fs::read_dir(store.folder_of("p")).unwrap().flatten().map(|e| e.file_name()).collect::<Vec<_>>(), ["script.json"]);

        // Match original volume waits too (DUB-76): it used to save over a take a player had just sent.
        let held = takes_lock();
        let (of_host, on) = (ProjectFolder::new(root.clone()), game.clone());
        let host = std::thread::spawn(move || set_normalize(&of_host, &on, "p", p, true).map(|_| ()).unwrap());
        std::thread::sleep(std::time::Duration::from_millis(300));
        assert!(!host.is_finished(), "Match original volume waits for the player's take");
        drop(held);
        host.join().unwrap();
        let _ = std::fs::remove_dir_all(&root);
    }

    /// Jakub, 24 Dec: "the project grows up in size a lot". Recording a line leaves nothing in the project, and
    /// nothing in the game either.
    #[test]
    fn the_sounds_of_a_line_leave_no_files() {
        use letsdubit_core::original::{BACKGROUND_FILE, TAKES_DIR, VOICES16_FILE, VOICES_FILE};
        let root = std::env::temp_dir().join(format!("letsdubit-without-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let store = ProjectFolder::new(root.join("projects"));
        let project = store.folder_of("p");
        std::fs::create_dir_all(project.join(TAKES_DIR)).unwrap();
        let [line, character] = [(); 2].map(|()| Id::new(&mut OsRandom));
        store.save_script("p", &Script { characters: vec![], lines: vec![letsdubit_core::script::Line { id: line, character: Some(character), start_ms: 0, end_ms: 1000, text: "Hi".into() }] }).unwrap();
        let sound = letsdubit_core::wav::encode_pcm16(&[&[0.1; 8_000], &[0.1; 8_000]], 8_000);
        for f in [project.join(VOICES_FILE), project.join(VOICES16_FILE), project.join(BACKGROUND_FILE), project.join(TAKES_DIR).join("001.wav")] {
            std::fs::write(f, &sound).unwrap();
        }
        std::fs::write(project.join(TAKES_DIR).join("index.txt"), format!("{line}\t0\t1000\t{character}\n")).unwrap();
        let files = || std::fs::read_dir(&project).unwrap().count();
        let before = files();
        let game = GameFolder::start(&root, &Id::new(&mut OsRandom), "p").unwrap();
        let in_game = || std::fs::read_dir(game.folder()).unwrap().count();
        let was = in_game();
        let sounds = line_sounds(&store, &game, &line, (0, 1000)).unwrap();
        assert_eq!(sounds.windows(16).filter(|w| w == b"letsdubit-sounds").count(), 3);
        assert_eq!((files(), in_game()), (before, was));
        let _ = std::fs::remove_dir_all(&root);
    }
}
