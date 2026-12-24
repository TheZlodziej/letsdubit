//! Export (DUB-13): the dubbed video, subtitles, voices and the original, in one folder.

use super::{ffmpeg, AppState};
use letsdubit_core::export::{file_name, folder_name, plan, srt, vtt, Plan};
use letsdubit_core::id::Id;
use letsdubit_core::game::Part;
use letsdubit_core::original;
use letsdubit_core::ports::{Media, ProjectStore, TakeStore};
use letsdubit_core::speech::{segmentation_model, speakers_model, split_ready, uvr_model, voice_model};
use letsdubit_sherpa::{Diarization, Separation};
use letsdubit_core::script::Script;
use letsdubit_project_folder::{move_folders, GameFolder, ProjectFolder};
use letsdubit_versioned_json::Versions;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::sync::atomic::Ordering;
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, Manager, State};

/// Who plays each character of the party, by character id (kept by the lobby).
pub type Cast = Arc<Mutex<Vec<(Id, Part)>>>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sizes {
    video: u64,
    subtitles: u64,
    voices: u64,
    original: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    folder: String,
    name: String,
    project: String,
    voices: Vec<String>,
    original_lines: usize,
    sizes: Sizes,
    /// Every character, to mute one by one (DUB-56).
    characters: Vec<CharacterInfo>,
    /// The voice split files are here: the original voices are split from the music, and nothing is turned down.
    split: bool,
}

#[derive(Serialize)]
pub struct CharacterInfo {
    id: String,
    name: String,
    muted: bool,
}

/// Now on the user's clock: the UI sends its offset from UTC in minutes (the app has no time-zone library).
fn local_ms(offset_min: Option<i64>) -> u64 {
    (now_ms() as i64 + offset_min.unwrap_or(0) * 60_000).max(0) as u64
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Options {
    video: bool,
    subtitles: bool,
    voices: bool,
    original: bool,
    duck_db: f32,
    /// Silent under the takes (Jakub, 17 Dec 12:58).
    mute_original: bool,
    /// The characters left out of the dubbed video, by id (DUB-56).
    muted: Vec<String>,
    folder: String,
    /// The last export's folder, which this one replaces (Jakub, 17 Dec 22:14).
    replace: Option<String>,
}

fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn size(p: &Path) -> u64 {
    std::fs::metadata(p).map(|m| m.len()).unwrap_or(0)
}

/// The export folder: the one last used, else Videos/Let's dub it!.
fn folder(app: &AppHandle, data: &Path) -> String {
    std::fs::read_to_string(data.join("export-folder.txt"))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            let base = app.path().video_dir().unwrap_or_else(|_| data.to_path_buf());
            base.join("Let's dub it!").display().to_string()
        })
}

struct Job {
    project: letsdubit_core::project::Project,
    script: Script,
    plan: Plan,
    store: ProjectFolder,
    /// Where each line is spoken.
    speech: original::Speech,
    models: PathBuf,
    /// The game whose takes these are; held, so they stay until the export is done.
    game: Arc<GameFolder>,
}

/// `muted`: the characters left out; `None` takes the ones saved with the project.
fn job(state: &AppState, id: &str, muted: Option<&[Id]>) -> Result<Job, String> {
    let store = state.store();
    let project = store.get(id).map_err(|e| e.to_string())?.ok_or("The project is gone")?;
    let script = store.load_script(id).map_err(|e| e.to_string())?;
    let game = super::game_of(&state.game, id).map_err(|e| e.to_string())?;
    let takes = game.load_takes().map_err(|e| e.to_string())?;
    let host = state.profiles_name();
    let cast = state.party_cast.lock().unwrap().clone();
    let party = state.party_project.lock().unwrap().as_deref() == Some(id);
    let who = |ch: &Id| -> Option<String> {
        if !party {
            return Some(host.clone());
        }
        match cast.iter().find(|(c, _)| c == ch).map(|(_, p)| p) {
            Some(Part::Player(name)) => Some(name.clone()),
            Some(Part::Host) => Some(host.clone()),
            _ => None,
        }
    };
    let speech = original::load(&store, id);
    let plan = plan(&script, &takes, &who, &speech, muted.unwrap_or(&project.muted));
    Ok(Job { project, script, plan, store, speech, models: state.models(), game })
}

#[tauri::command]
pub fn export_info(app: AppHandle, state: State<AppState>, project: String, offset_min: Option<i64>) -> Result<Info, String> {
    let j = job(&state, &project, None)?;
    let split = split_ready(&j.models);
    let voices = voice_folders(&j.plan, split);
    let voice_bytes = j.plan.takes.iter().map(|t| size(&j.game.take_path(&t.line, t.number))).sum();
    Ok(Info {
        folder: folder(&app, &state.data),
        name: folder_name(&j.project.name, local_ms(offset_min)),
        project: file_name(&j.project.name),
        voices,
        original_lines: j.plan.original_lines,
        sizes: Sizes {
            video: size(&j.store.proxy_path(&project)),
            subtitles: (srt(&j.script).len() + vtt(&j.script).len()) as u64,
            voices: voice_bytes,
            original: size(&j.store.folder_of(&project).join(&j.project.video)),
        },
        characters: j.script.characters.iter().map(|c| CharacterInfo { id: c.id.to_string(), name: c.name.clone(), muted: j.project.muted.contains(&c.id) }).collect(),
        split,
    })
}

/// The folders under `voices/`: one for each character with kept takes, then, when the original voices are split,
/// one for each character with lines that keep theirs.
fn voice_folders(plan: &Plan, split: bool) -> Vec<String> {
    let mut voices: Vec<String> = Vec::new();
    for t in plan.takes.iter().chain(plan.originals.iter().filter(|_| split)) {
        if !voices.contains(&t.dir) {
            voices.push(t.dir.clone());
        }
    }
    voices
}

/// One at a time: making the original takes and anything that reads or drops them.
static VOICES: Mutex<()> = Mutex::new(());
/// A project whose voices `regenerate_voices` makes, or is about to, and how far it is.
struct Making {
    id: String,
    percent: u8,
    /// `None` until it has begun.
    step: Option<&'static str>,
}
static MAKING: Mutex<Vec<Making>> = Mutex::new(Vec::new());

fn making() -> std::sync::MutexGuard<'static, Vec<Making>> {
    MAKING.lock().unwrap_or_else(|e| e.into_inner())
}

/// Whether the project's voices are being made again right now.
pub fn is_making(id: &str) -> bool {
    making().iter().any(|m| m.id == id)
}

/// Refuses, saying why, while the project's voices are being made (Jakub, 24 Dec: "block edit when its regenerating").
pub fn not_making(id: &str) -> Result<(), String> {
    if is_making(id) { Err("Wait until the voices are made".into()) } else { Ok(()) }
}

/// Refuses, saying why, unless the project's voices are made and match its lines: only then can it be played.
pub fn playable(store: &ProjectFolder, id: &str) -> Result<(), String> {
    not_making(id)?;
    let script = store.load_script(id).map_err(|e| format!("Can't read the lines: {e}"))?;
    if original::voices_made(store, id, &script) { Ok(()) } else { Err("Regenerate the voices first".into()) }
}

/// How far making a project's voices is, for a screen opened meanwhile.
#[derive(Serialize)]
pub struct VoicingDto {
    percent: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    step: Option<&'static str>,
}

/// How far the project's voices are; `None` when nothing makes them.
#[tauri::command]
pub fn project_voicing(id: String) -> Option<VoicingDto> {
    making().iter().find(|m| m.id == id).map(|m| VoicingDto { percent: m.percent, step: m.step })
}

/// Held while the project's split sound and original takes are made, read or dropped.
pub fn voices_busy() -> std::sync::MutexGuard<'static, ()> {
    VOICES.lock().unwrap_or_else(|e| e.into_inner())
}

fn prepare(store: &ProjectFolder, models: &Path, id: &str, script: &Script, progress: &mut dyn FnMut(original::Stage, u8)) -> std::io::Result<()> {
    let speech = original::load(store, id);
    // Nothing to do is found out before the models are loaded: this runs each time the lines are opened.
    if original::is_split(store, id) && original::takes_made(store, id, script, &speech) {
        return Ok(());
    }
    let separation = Separation::new(uvr_model(models), speakers_model(models));
    let prints = Diarization::new(segmentation_model(models), voice_model(models));
    original::prepare(store, &ffmpeg(), &separation, &prints, id, script, &speech, progress)
}

/// The name the screens know a stage by.
pub fn step_of(stage: original::Stage) -> &'static str {
    match stage {
        original::Stage::Split => "split",
        original::Stage::Takes => "takes",
    }
}

/// Splits the project's sound and saves each line's original voice in it, or brings them up to date (DUB-56).
/// Does nothing without the voice split files: Export does it once they're here.
pub fn prepare_voices(store: &ProjectFolder, models: &Path, id: &str, progress: &mut dyn FnMut(original::Stage, u8)) -> std::io::Result<()> {
    if !split_ready(models) {
        return Ok(());
    }
    let _busy = voices_busy();
    prepare(store, models, id, &store.load_script(id)?, progress)
}

/// Makes the project's voices when the host asks for it (DUB-102): what's missing or out of date, or all of them again
/// when they're up to date. Every screen hears how far it is (`voices-progress`), then gets the project's row and
/// `voices` with its id, sent either way.
pub fn regenerate_voices(app: &AppHandle, store: &ProjectFolder, models: &Path, id: &str) -> Result<(), String> {
    if !split_ready(models) {
        return Err(crate::NO_MODEL.into());
    }
    {
        let mut making = making();
        if making.iter().any(|m| m.id == id) {
            return Err("The voices are already being made".into());
        }
        making.push(Making { id: id.into(), percent: 0, step: None });
    }
    let row = |store: &ProjectFolder| {
        if let Ok(Some(p)) = store.get(id) {
            let _ = app.emit("project", crate::project_row(store, &p));
        }
    };
    // Every screen hears it can't be used until they're done, the lobby too.
    row(store);
    let done = remake(app, store, models, id);
    making().retain(|m| m.id != id);
    row(store);
    let _ = app.emit("voices", id);
    done.map_err(|e| format!("Can't make the voices: {e}"))
}

fn remake(app: &AppHandle, store: &ProjectFolder, models: &Path, id: &str) -> std::io::Result<()> {
    let _busy = voices_busy();
    let script = store.load_script(id)?;
    if original::voices_made(store, id, &script) {
        original::forget_voices(store, id);
    }
    let mut new = letsdubit_core::work::news();
    prepare(store, models, id, &script, &mut |stage, n| {
        // The split is most of it.
        let percent = match stage {
            original::Stage::Split => (u16::from(n) * 4 / 5) as u8,
            original::Stage::Takes => 80 + n / 5,
        };
        if new((stage, percent)) {
            if let Some(m) = making().iter_mut().find(|m| m.id == id) {
                (m.percent, m.step) = (percent, Some(step_of(stage)));
            }
            let _ = app.emit("voices-progress", (id, step_of(stage), percent));
        }
    })
}

/// The dubbed video's voices from the project's original takes (DUB-56), written to `bed.wav`: splits the sound and
/// makes the takes first when the project doesn't have them yet, or the lines changed since.
fn voices_bed(app: &AppHandle, j: &Job, id: &str) -> std::io::Result<PathBuf> {
    let _busy = voices_busy();
    prepare(&j.store, &j.models, id, &j.script, &mut |stage, percent| {
        let name = match stage {
            original::Stage::Split => "split",
            original::Stage::Takes => "voices",
        };
        let _ = app.emit("export-step", (name, percent));
    })?;
    let bed = j.store.cache_path(id, "bed.part.wav");
    original::bed(&j.store, id, &j.script, &|line| j.plan.originals.iter().any(|o| o.line == *line), &bed)?;
    Ok(bed)
}

/// A folder that isn't there yet: `name`, else `name (2)`, `name (3)`...
fn fresh(parent: &Path, name: &str) -> PathBuf {
    let mut dir = parent.join(name);
    let mut n = 2;
    while dir.exists() {
        dir = parent.join(format!("{name} ({n})"));
        n += 1;
    }
    dir
}

/// Where an export goes: a new folder, or the last export's when it replaces it.
/// Only a folder the Dubbed videos list knows is replaced; it is deleted with its entry first.
fn target(data: &Path, parent: &Path, name: &str, replace: Option<&str>) -> std::io::Result<PathBuf> {
    if let Some(last) = replace.filter(|r| read_videos(data).unwrap_or_default().iter().any(|v| v.folder == *r)) {
        forget(data, last)?;
        return Ok(PathBuf::from(last));
    }
    Ok(fresh(parent, name))
}

fn run(app: &AppHandle, j: Job, id: &str, o: &Options, dir: PathBuf) -> std::io::Result<PathBuf> {
    std::fs::create_dir_all(&dir)?;
    let name = file_name(&j.project.name);
    let progress = |p: u8| {
        let _ = app.emit("export", p);
    };
    let split = split_ready(&j.models);
    if o.video {
        let takes: Vec<(PathBuf, u64)> = j.plan.takes.iter().map(|t| (j.game.take_path(&t.line, t.number), t.at_ms)).collect();
        let out = dir.join(format!("{name} (dubbed).mp4"));
        if split {
            // The background whole, each line's original voice that stays, and the takes: nothing is turned down.
            let bed = voices_bed(app, &j, id)?;
            // What the split left of a dubbed voice in the music isn't heard either (Jakub, 21 Dec 00:24 and 00:49).
            let background = j.store.cache_path(id, "background-ducked.part.wav");
            let stays = |line: &Id| j.plan.originals.iter().any(|o| o.line == *line);
            if let Err(e) = original::ducked_background(&j.store, id, &j.script, &stays, &background) {
                let _ = std::fs::remove_file(&bed);
                return Err(e);
            }
            let mixed = ffmpeg().mix_split(&j.store.proxy_path(id), &background, &bed, &[], &takes, &out, &mut |p| progress(p));
            let _ = std::fs::remove_file(&bed);
            let _ = std::fs::remove_file(&background);
            mixed?;
        } else {
            let gain = if o.mute_original { f32::NEG_INFINITY } else { -o.duck_db.abs() };
            // Characters nobody dubbed stay audible where they speak under a take, unless it's muted (DUB-37).
            let ducks = letsdubit_core::export::under_takes(&j.plan, gain);
            ffmpeg().mix(&j.store.proxy_path(id), &takes, &ducks, &out, &mut |p| progress(p))?;
        }
    }
    // The original voices that stay are in the project once it's split: they go with the voice lines.
    let originals: Vec<(&letsdubit_core::export::Placed, PathBuf)> = if original::takes_made(&j.store, id, &j.script, &j.speech) {
        let made = original::takes(&j.store, id);
        j.plan.originals.iter().filter_map(|o| made.iter().find(|t| t.line == o.line).map(|t| (o, t.file.clone()))).collect()
    } else {
        Vec::new()
    };
    if o.original {
        let video = j.store.folder_of(id).join(&j.project.video);
        let ext = video.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_else(|| "mp4".into());
        std::fs::create_dir_all(dir.join("original"))?;
        std::fs::copy(&video, dir.join("original").join(format!("{name}.{ext}")))?;
    }
    if o.subtitles {
        std::fs::create_dir_all(dir.join("subtitles"))?;
        std::fs::write(dir.join("subtitles").join("dubbed.srt"), srt(&j.script))?;
        std::fs::write(dir.join("subtitles").join("dubbed.vtt"), vtt(&j.script))?;
    }
    if o.voices {
        for t in &j.plan.takes {
            let to = dir.join("voices").join(&t.dir);
            std::fs::create_dir_all(&to)?;
            std::fs::copy(j.game.take_path(&t.line, t.number), to.join(&t.file))?;
        }
        for (o, file) in &originals {
            let to = dir.join("voices").join(&o.dir);
            std::fs::create_dir_all(&to)?;
            std::fs::copy(file, to.join(&o.file))?;
        }
    }
    let lines: Vec<_> = j
        .script
        .lines
        .iter()
        .map(|l| {
            let t = j.plan.takes.iter().find(|t| t.line == l.id).or_else(|| originals.iter().map(|(o, _)| *o).find(|o| o.line == l.id).filter(|_| o.voices));
            serde_json::json!({
                "id": l.id.to_string(), "character": l.character.map(|c| c.to_string()), "startMs": l.start_ms, "endMs": l.end_ms, "text": l.text,
                "voice": t.map(|t| format!("voices/{}/{}", t.dir, t.file)), "atMs": t.map(|t| t.at_ms),
            })
        })
        .collect();
    let about = serde_json::json!({
        "version": 1,
        "project": j.project.name,
        "exportedMs": now_ms(),
        "characters": j.script.characters.iter().map(|c| serde_json::json!({ "id": c.id.to_string(), "name": c.name, "colour": c.colour })).collect::<Vec<_>>(),
        "lines": lines,
        "originalVoiceDb": if split { serde_json::json!(0.0) } else if o.mute_original { serde_json::Value::Null } else { serde_json::json!(-o.duck_db.abs()) },
        "muted": o.muted,
    });
    std::fs::write(dir.join("letsdubit.json"), serde_json::to_vec_pretty(&about)?)?;
    progress(100);
    Ok(dir)
}

/// A dubbed video made on this computer (DUB-29), kept in `videos.json` in the app's data.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Video {
    folder: String,
    video: Option<String>,
    project: String,
    voices: Vec<String>,
    length_ms: u64,
    dubbed_ms: u64,
    /// A picture of it (`keep_picture`), when one could be made.
    picture: Option<String>,
}

/// A copy of the project's picture for a dubbed video, kept in the app's data as `video-pictures/<at>.jpg` (Jakub,
/// 17 Dec 15:17: "Dubbed videos should show a preview image").
fn keep_picture(data: &Path, from: &Path, at: u64) -> Option<String> {
    let dir = data.join("video-pictures");
    std::fs::create_dir_all(&dir).ok()?;
    let to = dir.join(format!("{at}.jpg"));
    std::fs::copy(from, &to).ok()?;
    Some(to.display().to_string())
}

fn videos_file(data: &Path) -> PathBuf {
    data.join("videos.json")
}

/// Version 1 was the list alone.
const VIDEOS: Versions = Versions(&[|list| serde_json::json!({ "videos": list })]);

#[derive(Serialize, Deserialize)]
struct Videos {
    videos: Vec<Video>,
}

/// One that can't be read is an error, so it's never saved over.
fn read_videos(data: &Path) -> std::io::Result<Vec<Video>> {
    Ok(VIDEOS.load::<Videos>(&videos_file(data))?.map(|v| v.videos).unwrap_or_default())
}

fn write_videos(data: &Path, videos: Vec<Video>) -> std::io::Result<()> {
    VIDEOS.save(&videos_file(data), &Videos { videos })
}

/// Adds an export to the list.
fn remember(data: &Path, v: Video) -> std::io::Result<()> {
    let mut all = read_videos(data)?;
    all.push(v);
    write_videos(data, all)
}

/// The exports whose folder is still there, newest first.
fn listed(data: &Path) -> Vec<Video> {
    let mut all: Vec<Video> = read_videos(data).unwrap_or_default().into_iter().filter(|v| Path::new(&v.folder).is_dir()).collect();
    all.sort_by(|a, b| b.dubbed_ms.cmp(&a.dubbed_ms));
    all
}

/// Deletes a dubbed video's folder, its picture and its entry, for good (Jakub, 17 Dec 15:49). Only a folder the
/// list knows is deleted.
fn forget(data: &Path, folder: &str) -> std::io::Result<()> {
    let mut all = read_videos(data)?;
    let Some(i) = all.iter().position(|v| v.folder == folder) else {
        return Err(std::io::Error::other("that isn't a dubbed video"));
    };
    let v = all.remove(i);
    if Path::new(&v.folder).is_dir() {
        std::fs::remove_dir_all(&v.folder)?;
    }
    if let Some(p) = &v.picture {
        let _ = std::fs::remove_file(p);
    }
    write_videos(data, all)
}

/// Gives a dubbed video another name in the list; its folder and files keep theirs (Jakub, 17 Dec 16:07).
fn rename_video(data: &Path, folder: &str, name: &str) -> std::io::Result<()> {
    let name = name.trim();
    if name.is_empty() {
        return Err(std::io::Error::other("Type a name"));
    }
    let mut all = read_videos(data)?;
    let Some(v) = all.iter_mut().find(|v| v.folder == folder) else {
        return Err(std::io::Error::other("that isn't a dubbed video"));
    };
    v.project = name.to_string();
    write_videos(data, all)
}

/// Points the list at the folders' new places after a move (DUB-59); the video file moved with its folder.
fn follow(all: &mut [Video], moved: &[(PathBuf, PathBuf)]) {
    for v in all.iter_mut() {
        let Some((old, new)) = moved.iter().find(|(old, _)| Path::new(&v.folder) == old) else { continue };
        v.folder = new.display().to_string();
        if let Some(rest) = v.video.as_deref().and_then(|f| Path::new(f).strip_prefix(old).ok()) {
            v.video = Some(new.join(rest).display().to_string());
        }
    }
}

fn set_library(data: &Path, path: &str) -> Result<(), String> {
    std::fs::create_dir_all(path).map_err(|e| format!("Can't use that folder: {e}"))?;
    std::fs::write(data.join("export-folder.txt"), path).map_err(|e| format!("Can't save the folder: {e}"))
}

/// The Library folder (DUB-59): where Export puts dubbed videos.
#[tauri::command]
pub fn library_folder(app: AppHandle, state: State<AppState>) -> String {
    folder(&app, &state.data)
}

#[tauri::command]
pub fn library_set_folder(state: State<AppState>, path: String) -> Result<String, String> {
    set_library(&state.data, &path)?;
    Ok(path)
}

/// Moves every dubbed video into `path`, points the list there and uses it; on a failure nothing has changed.
#[tauri::command]
pub async fn library_move_folder(state: State<'_, AppState>, path: String, progress: Channel<u8>) -> Result<crate::MovedDto, String> {
    let data = state.data.clone();
    let folders: Vec<PathBuf> = listed(&data).into_iter().map(|v| PathBuf::from(v.folder)).collect();
    let to = PathBuf::from(&path);
    let stop = state.move_stop.clone();
    stop.store(false, Ordering::Relaxed);
    let moved = tauri::async_runtime::spawn_blocking(move || move_folders(folders, &to, &mut |p| { let _ = progress.send(p); }, &|| !stop.load(Ordering::Relaxed)))
        .await
        .map_err(|e| e.to_string())?
        .map_err(crate::stopped_or)?;
    let saved = read_videos(&data).and_then(|mut all| {
        follow(&mut all, moved.dirs());
        write_videos(&data, all)
    });
    if let Err(e) = saved.map_err(|e| e.to_string()).and_then(|()| set_library(&data, &path)) {
        moved.undo();
        return Err(e);
    }
    let done = tauri::async_runtime::spawn_blocking(move || moved.finish()).await.unwrap_or(false);
    Ok(crate::MovedDto { left: !done })
}

#[tauri::command]
pub fn videos_rename(state: State<AppState>, folder: String, name: String) -> Result<(), String> {
    rename_video(&state.data, &folder, &name).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn videos_remove(state: State<AppState>, folder: String) -> Result<(), String> {
    forget(&state.data, &folder).map_err(|e| format!("Couldn't delete it: {e}"))
}

/// A dubbed video as the list shows it: with the disk space its export folder takes (DUB-51), read each time and not
/// kept in `videos.json`.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListedVideo {
    #[serde(flatten)]
    video: Video,
    size_bytes: u64,
}

fn with_sizes(all: Vec<Video>) -> Vec<ListedVideo> {
    all.into_iter().map(|v| ListedVideo { size_bytes: letsdubit_project_folder::folder_size(Path::new(&v.folder)), video: v }).collect()
}

#[tauri::command]
pub fn videos_list(state: State<AppState>) -> Vec<ListedVideo> {
    with_sizes(listed(&state.data))
}

#[tauri::command]
pub async fn export_run(app: AppHandle, state: State<'_, AppState>, project: String, options: Options, offset_min: Option<i64>) -> Result<String, String> {
    if !(options.video || options.subtitles || options.voices || options.original) {
        return Err("Include something first".into());
    }
    let muted: Vec<Id> = options.muted.iter().map(|c| crate::dto::id_from(c)).collect::<Result<_, _>>()?;
    let mut j = job(&state, &project, Some(&muted))?;
    // The muted characters are remembered with the project (DUB-56).
    if j.project.muted != muted {
        j.project.muted = muted;
        j.store.save(&j.project).map_err(|e| e.to_string())?;
    }
    let _ = std::fs::write(state.data.join("export-folder.txt"), &options.folder);
    let a = app.clone();
    let name = file_name(&j.project.name);
    let srt_text = srt(&j.script);
    let vtt_text = vtt(&j.script);
    let id = project.clone();
    let video = options.video;
    let voices = voice_folders(&j.plan, split_ready(&j.models));
    let (project_name, length_ms) = (j.project.name.clone(), j.project.length_ms.unwrap_or(0));
    let (store, shown) = (state.store(), j.project.clone());
    let to = target(&state.data, Path::new(&options.folder), &folder_name(&j.project.name, local_ms(offset_min)), options.replace.as_deref()).map_err(|e| format!("Couldn't replace the last export: {e}"))?;
    // Exporting again: the players can't download the last one meanwhile (Jakub, 17 Dec 23:54).
    if state.party_project.lock().unwrap().as_deref() == Some(project.as_str()) {
        state.host.act(|h| h.withdraw_result());
    }
    let dir = tauri::async_runtime::spawn_blocking(move || run(&a, j, &id, &options, to))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("Couldn't export: {e}"))?;
    // The players get the whole export, zipped (Jakub, 17 Dec 22:14); the subtitles go along even when they weren't exported.
    if state.party_project.lock().unwrap().as_deref() == Some(project.as_str()) {
        let (s, v, from) = (srt_text, vtt_text, dir.clone());
        if let Ok(Ok((zip, zip_name))) = tauri::async_runtime::spawn_blocking(move || zip_folder(&from)).await {
            state.host.act(move |h| h.share_result(zip, zip_name, s, v));
        }
    }
    // Listed under Dubbed videos (DUB-29), with a copy of the project's picture.
    let file = dir.join(format!("{name} (dubbed).mp4"));
    let at = now_ms();
    let taken = tauri::async_runtime::spawn_blocking(move || letsdubit_core::project::project_picture(&store, &ffmpeg(), &shown).ok()).await.ok().flatten();
    let picture = taken.and_then(|p| keep_picture(&state.data, &p, at));
    let _ = remember(
        &state.data,
        Video {
            folder: dir.display().to_string(),
            video: if video && file.is_file() { Some(file.display().to_string()) } else { None },
            project: project_name,
            voices,
            length_ms,
            dubbed_ms: at,
            picture,
        },
    );
    Ok(dir.display().to_string())
}

#[tauri::command]
pub fn export_show(path: String) -> Result<(), String> {
    letsdubit_project_folder::reveal(Path::new(&path)).map_err(|e| format!("Can't show the folder: {e}"))
}

/// An export folder as a zip named after it, its files under that folder's name.
fn zip_folder(dir: &Path) -> std::io::Result<(Vec<u8>, String)> {
    let top = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "Export".into());
    let mut files = Vec::new();
    let mut todo = vec![(dir.to_path_buf(), top.clone())];
    while let Some((at, inside)) = todo.pop() {
        let mut entries: Vec<_> = std::fs::read_dir(&at)?.flatten().collect();
        entries.sort_by_key(|e| e.file_name());
        for e in entries {
            let name = format!("{inside}/{}", e.file_name().to_string_lossy());
            if e.file_type()?.is_dir() {
                todo.push((e.path(), name));
            } else {
                files.push((name, std::fs::read(e.path())?));
            }
        }
    }
    Ok((letsdubit_core::zip::zip(&files), format!("{top}.zip")))
}

/// The dubbed video in an export folder, for the host to watch after exporting (Jakub, 17 Dec 21:26)
/// and to watch in Library (DUB-80).
#[tauri::command]
pub fn export_preview(app: AppHandle, folder: String) -> Option<String> {
    let video = std::fs::read_dir(&folder).ok()?.flatten().map(|e| e.path()).find(|p| p.to_string_lossy().ends_with(" (dubbed).mp4"))?;
    app.asset_protocol_scope().allow_file(&video).ok()?;
    Some(video.display().to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultFiles {
    video: Option<String>,
    subtitles: String,
    zip: ResultZip,
}

#[derive(Serialize)]
pub struct ResultZip {
    name: String,
    size: u64,
}

/// The zip the host sent in a player's result folder.
fn result_zip(data: &Path) -> Option<PathBuf> {
    std::fs::read_dir(data.join("result").join("zip")).ok()?.flatten().map(|e| e.path()).find(|p| p.is_file())
}

/// What the host sent, once it is all in (DUB-14): the dubbed video if the export had it, and the zip.
#[tauri::command]
pub fn player_result(state: State<AppState>) -> Option<ResultFiles> {
    let dir = state.data.join("result");
    let zip = result_zip(&state.data)?;
    let video = dir.join("dubbed.mp4");
    Some(ResultFiles {
        video: video.exists().then(|| video.display().to_string()),
        subtitles: dir.join("dubbed.vtt").display().to_string(),
        zip: ResultZip { name: zip.file_name()?.to_string_lossy().into_owned(), size: size(&zip) },
    })
}

/// What a player saved (DUB-66): where it is, its name, and the tab that lists it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedDto {
    pub path: String,
    pub name: String,
    pub tab: &'static str,
    /// It was in that tab already, so nothing was added.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub already: bool,
}

/// The host's export, unzipped into the Library folder and listed in Library (Jakub, 21 Dec 19:07: "It should also
/// unzip it in the user's library folder").
#[tauri::command]
pub async fn player_result_save(app: AppHandle, state: State<'_, AppState>) -> Result<SavedDto, String> {
    let zip = result_zip(&state.data).ok_or("Nothing to save")?;
    let (data, library) = (state.data.clone(), PathBuf::from(folder(&app, &state.data)));
    let v = tauri::async_runtime::spawn_blocking(move || unpack_result(&data, &zip, &library, &ffmpeg()))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("Couldn't save: {e}"))?;
    state.player.act(|s| s.result_downloaded());
    Ok(SavedDto { path: v.folder, name: v.project, tab: "Library", already: false })
}

/// Unzips an export the host sent into a new folder under `library`, named as the zip, and lists it as a dubbed
/// video: its project, voices and picture come from the export itself. Nothing is left behind if it fails.
fn unpack_result(data: &Path, zip: &Path, library: &Path, media: &impl Media) -> std::io::Result<Video> {
    let top = zip.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "Dubbed".into());
    std::fs::create_dir_all(library)?;
    let dir = fresh(library, &top);
    let unzipped = std::fs::File::open(zip).and_then(|mut f| {
        letsdubit_core::zip::read_each(&mut f, |name, bytes| {
            // The export's files are under one folder named as the export; that folder is `dir`.
            let rest = name.split_once('/').filter(|(first, _)| *first == top).map_or(name, |(_, rest)| rest);
            let to = dir.join(rest);
            if let Some(parent) = to.parent() {
                std::fs::create_dir_all(parent)?;
            }
            std::io::copy(bytes, &mut std::fs::File::create(&to)?).map(|_| ())
        })
    });
    if let Err(e) = unzipped {
        let _ = std::fs::remove_dir_all(&dir);
        return Err(e);
    }
    let about: serde_json::Value = std::fs::read(dir.join("letsdubit.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    let video = std::fs::read_dir(&dir)?.flatten().map(|e| e.path()).find(|p| p.to_string_lossy().ends_with(" (dubbed).mp4"));
    let mut voices: Vec<String> = std::fs::read_dir(dir.join("voices")).map(|d| d.flatten().filter(|e| e.path().is_dir()).map(|e| e.file_name().to_string_lossy().into_owned()).collect()).unwrap_or_default();
    voices.sort();
    let length_ms = video.as_deref().and_then(|v| media.length_ms(v)).unwrap_or(0);
    let at = now_ms();
    let picture = video.as_deref().and_then(|v| {
        let pictures = data.join("video-pictures");
        std::fs::create_dir_all(&pictures).ok()?;
        let to = pictures.join(format!("{at}.jpg"));
        media.picture(v, if length_ms > 2000 { 1000 } else { 0 }, &to).ok()?;
        Some(to.display().to_string())
    });
    let v = Video {
        folder: dir.display().to_string(),
        video: video.map(|v| v.display().to_string()),
        project: about["project"].as_str().map(str::to_string).unwrap_or(top),
        voices,
        length_ms,
        dubbed_ms: about["exportedMs"].as_u64().unwrap_or(at),
        picture,
    };
    remember(data, v.clone())?;
    Ok(v)
}

#[cfg(test)]
mod tests {
    use super::*;

    // Jakub, 24 Dec: "block edit when its regenerating lines/voices. Also options like exporting should not be allowed then."
    #[test]
    fn a_project_is_playable_only_with_its_voices_made() {
        let root = std::env::temp_dir().join(format!("letsdubit-playable-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let store = ProjectFolder::new(root.clone());
        std::fs::create_dir_all(store.folder_of("playable")).unwrap();
        // Without lines there are no voices to make.
        store.save_script("playable", &Script::default()).unwrap();
        assert_eq!(playable(&store, "playable"), Ok(()));
        making().push(Making { id: "playable".into(), percent: 0, step: None });
        assert_eq!(not_making("playable"), Err("Wait until the voices are made".into()));
        assert_eq!(playable(&store, "playable"), Err("Wait until the voices are made".into()));
        making().retain(|m| m.id != "playable");
        let lines = vec![letsdubit_core::script::Line { id: Id::new(&mut letsdubit_os_random::OsRandom), character: None, start_ms: 0, end_ms: 1000, text: "Hi".into() }];
        store.save_script("playable", &Script { lines, ..Script::default() }).unwrap();
        assert_eq!(playable(&store, "playable"), Err("Regenerate the voices first".into()));
        let _ = std::fs::remove_dir_all(&root);
    }

    fn video(folder: &Path, project: &str, at: u64) -> Video {
        Video { folder: folder.display().to_string(), video: None, project: project.into(), voices: vec!["Vela, Ola".into()], length_ms: 1000, dubbed_ms: at, picture: None }
    }

    /// A video four seconds long whose picture is a few bytes.
    struct FakeMedia;
    impl Media for FakeMedia {
        fn available(&self) -> bool { true }
        fn length_ms(&self, _: &Path) -> Option<u64> { Some(4000) }
        fn make_proxy(&self, _: &Path, _: &Path, _: &[letsdubit_core::clip::Span], _: &mut dyn FnMut(u8) -> bool) -> std::io::Result<()> { Ok(()) }
        fn picture(&self, _: &Path, at_ms: u64, out: &Path) -> std::io::Result<()> { std::fs::write(out, at_ms.to_string()) }
        fn waveform(&self, _: &Path, _: u32, _: &Path) -> std::io::Result<()> { Ok(()) }
        fn speech(&self, _: &Path, _: &Path) -> std::io::Result<()> { Ok(()) }
    }

    /// The zip a host sends: an export folder zipped by `zip_folder`.
    fn sent_zip(root: &Path) -> PathBuf {
        let export = root.join("host").join("Pilot 2026-12-17 15-07");
        std::fs::create_dir_all(export.join("voices").join("Vela, Ola")).unwrap();
        std::fs::write(export.join("Pilot (dubbed).mp4"), b"mp4").unwrap();
        std::fs::write(export.join("voices").join("Vela, Ola").join("1.wav"), b"wav").unwrap();
        std::fs::write(export.join("letsdubit.json"), br#"{"project":"Pilot","exportedMs":5}"#).unwrap();
        let (bytes, name) = zip_folder(&export).unwrap();
        let zip = root.join("result").join(name);
        std::fs::create_dir_all(zip.parent().unwrap()).unwrap();
        std::fs::write(&zip, bytes).unwrap();
        zip
    }

    // DUB-66, Jakub, 21 Dec 19:07: "It should also unzip it in the user's library folder."
    #[test]
    fn a_players_download_is_unzipped_into_the_library_and_listed() {
        let root = std::env::temp_dir().join(format!("letsdubit-unpack-{}", now_ms()));
        let (data, library) = (root.join("data"), root.join("Library"));
        std::fs::create_dir_all(&data).unwrap();
        let zip = sent_zip(&root);
        let v = unpack_result(&data, &zip, &library, &FakeMedia).unwrap();
        let dir = library.join("Pilot 2026-12-17 15-07");
        assert_eq!(Path::new(&v.folder), dir);
        assert_eq!(std::fs::read(dir.join("Pilot (dubbed).mp4")).unwrap(), b"mp4");
        assert_eq!(std::fs::read(dir.join("voices").join("Vela, Ola").join("1.wav")).unwrap(), b"wav");
        assert_eq!(v.video.as_deref().map(Path::new), Some(dir.join("Pilot (dubbed).mp4").as_path()));
        assert_eq!((v.project.as_str(), v.voices.clone(), v.length_ms, v.dubbed_ms), ("Pilot", vec!["Vela, Ola".to_string()], 4000, 5));
        assert_eq!(std::fs::read_to_string(v.picture.as_deref().unwrap()).unwrap(), "1000");
        assert_eq!(listed(&data), vec![v.clone()]);
        // Downloading it again makes a second folder; the first stays.
        let again = unpack_result(&data, &zip, &library, &FakeMedia).unwrap();
        assert_eq!(Path::new(&again.folder), library.join("Pilot 2026-12-17 15-07 (2)"));
        assert_eq!(listed(&data).len(), 2);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_download_that_isnt_a_zip_leaves_nothing() {
        let root = std::env::temp_dir().join(format!("letsdubit-unpack-bad-{}", now_ms()));
        let (data, library) = (root.join("data"), root.join("Library"));
        std::fs::create_dir_all(&data).unwrap();
        let zip = root.join("Broken.zip");
        std::fs::write(&zip, b"not a zip").unwrap();
        assert!(unpack_result(&data, &zip, &library, &FakeMedia).is_err());
        assert!(!library.join("Broken").exists());
        assert!(listed(&data).is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn the_list_says_how_much_space_each_export_folder_takes() {
        let folder = std::env::temp_dir().join(format!("letsdubit-size-{}", now_ms()));
        std::fs::create_dir_all(folder.join("voices")).unwrap();
        std::fs::write(folder.join("Pilot (dubbed).mp4"), vec![0u8; 2000]).unwrap();
        std::fs::write(folder.join("voices").join("Vela.wav"), vec![0u8; 48]).unwrap();
        let json = serde_json::to_value(with_sizes(vec![video(&folder, "Pilot", 5)])).unwrap();
        assert_eq!(json[0]["sizeBytes"], 2048);
        assert_eq!(json[0]["project"], "Pilot");
        let _ = std::fs::remove_dir_all(&folder);
    }

    #[test]
    fn a_dubbed_video_keeps_a_copy_of_its_picture() {
        let data = std::env::temp_dir().join(format!("letsdubit-pictures-{}", now_ms()));
        std::fs::create_dir_all(&data).unwrap();
        let from = data.join("picture.jpg");
        std::fs::write(&from, b"jpeg").unwrap();
        let kept = keep_picture(&data, &from, 42).expect("kept");
        assert_eq!(Path::new(&kept), data.join("video-pictures").join("42.jpg"));
        assert_eq!(std::fs::read(&kept).unwrap(), b"jpeg");
        assert_eq!(keep_picture(&data, &data.join("missing.jpg"), 43), None);
    }

    /// Without it the WebView may not load the pictures (seen in the app, 17 Dec).
    #[test]
    fn the_pictures_folder_may_be_shown() {
        assert!(include_str!("main.rs").contains(r#"allow_directory(data.join("video-pictures"), false)"#));
    }

    #[test]
    fn deleting_a_dubbed_video_removes_its_folder_picture_and_entry_but_nothing_else() {
        let data = std::env::temp_dir().join(format!("letsdubit-forget-{}", now_ms()));
        let (a, b) = (data.join("a"), data.join("b"));
        std::fs::create_dir_all(a.join("voices")).unwrap();
        std::fs::write(a.join("voices").join("1.wav"), b"x").unwrap();
        std::fs::create_dir_all(&b).unwrap();
        let from = data.join("p.jpg");
        std::fs::write(&from, b"jpeg").unwrap();
        let mut va = video(&a, "A", 1);
        va.picture = keep_picture(&data, &from, 1);
        remember(&data, va.clone()).unwrap();
        remember(&data, video(&b, "B", 2)).unwrap();
        forget(&data, &a.display().to_string()).unwrap();
        assert!(!a.exists(), "the folder is gone");
        assert!(!Path::new(va.picture.as_deref().unwrap()).exists(), "the picture is gone");
        assert_eq!(listed(&data).iter().map(|v| v.project.as_str()).collect::<Vec<_>>(), ["B"]);
        let stranger = data.join("not-listed");
        std::fs::create_dir_all(&stranger).unwrap();
        assert!(forget(&data, &stranger.display().to_string()).is_err(), "a folder the list doesn't know");
        assert!(stranger.exists());
    }

    // Jakub, 17 Dec 22:14: "Ask if user wants to export again if he already did and that it's gonna override the previous export".
    #[test]
    fn exporting_again_replaces_the_last_export_and_nothing_else() {
        let data = std::env::temp_dir().join(format!("letsdubit-again-{}", now_ms()));
        let last = data.join("Space Pirates 2026-12-17");
        std::fs::create_dir_all(last.join("voices")).unwrap();
        std::fs::write(last.join("voices").join("1.wav"), b"x").unwrap();
        remember(&data, video(&last, "Space Pirates", 1)).unwrap();
        let again = target(&data, &data, "Space Pirates 2026-12-17", Some(&last.display().to_string())).unwrap();
        assert_eq!(again, last, "the same folder");
        assert!(!last.join("voices").exists(), "the old files are gone");
        assert!(listed(&data).is_empty(), "the old entry is gone; the new export adds its own");
        // A folder the list doesn't know is never deleted: the export goes to a new one.
        let stranger = data.join("Mine");
        std::fs::create_dir_all(&stranger).unwrap();
        let elsewhere = target(&data, &data, "Mine", Some(&stranger.display().to_string())).unwrap();
        assert_eq!(elsewhere, data.join("Mine (2)"));
        assert!(stranger.exists());
        assert_eq!(target(&data, &data, "Mine", None).unwrap(), data.join("Mine (2)"));
    }

    /// DUB-74: the list from before it had a version keeps its dubbed videos, and one from a newer app isn't saved over.
    #[test]
    fn the_plain_list_from_before_is_read_and_a_newer_one_stays() {
        let data = std::env::temp_dir().join(format!("letsdubit-videos-versions-{}", now_ms()));
        let (a, b) = (data.join("a"), data.join("b"));
        std::fs::create_dir_all(&a).unwrap();
        std::fs::create_dir_all(&b).unwrap();
        std::fs::write(videos_file(&data), serde_json::to_vec(&[video(&a, "Pilot", 1)]).unwrap()).unwrap();
        remember(&data, video(&b, "Muffin", 2)).unwrap();
        assert_eq!(listed(&data).iter().map(|v| v.project.as_str()).collect::<Vec<_>>(), ["Muffin", "Pilot"]);
        let newer = r#"{"version":99,"videos":[]}"#;
        std::fs::write(videos_file(&data), newer).unwrap();
        assert!(remember(&data, video(&a, "Pilot", 3)).is_err());
        assert_eq!(std::fs::read_to_string(videos_file(&data)).unwrap(), newer);
    }

    #[test]
    fn a_dubbed_video_can_be_renamed_in_the_list() {
        let data = std::env::temp_dir().join(format!("letsdubit-rename-{}", now_ms()));
        let a = data.join("a");
        std::fs::create_dir_all(&a).unwrap();
        remember(&data, video(&a, "Pilot", 1)).unwrap();
        rename_video(&data, &a.display().to_string(), "  Pilot, take two ").unwrap();
        assert_eq!(listed(&data)[0].project, "Pilot, take two");
        assert!(a.is_dir(), "the folder keeps its name");
        assert!(rename_video(&data, &a.display().to_string(), "  ").is_err(), "a name is needed");
        assert!(rename_video(&data, "C:\\nowhere", "X").is_err());
    }

    #[test]
    fn the_list_follows_a_move_of_the_library() {
        let (old, new) = (PathBuf::from("C:/V/Pilot"), PathBuf::from("E:/Dubs/Pilot"));
        let mut all = vec![
            Video { video: Some(old.join("Pilot.mp4").display().to_string()), ..video(&old, "Pilot", 1) },
            video(Path::new("C:/V/Stays"), "Stays", 2),
        ];
        follow(&mut all, &[(old, new.clone())]);
        assert_eq!(all[0].folder, new.display().to_string());
        assert_eq!(all[0].video.as_deref(), Some(new.join("Pilot.mp4").display().to_string().as_str()));
        assert_eq!(all[1].folder, "C:/V/Stays");
    }

    #[test]
    fn exports_are_listed_newest_first_while_their_folder_is_there() {
        let data = std::env::temp_dir().join(format!("letsdubit-videos-{}", now_ms()));
        let (a, b, gone) = (data.join("a"), data.join("b"), data.join("gone"));
        std::fs::create_dir_all(&a).unwrap();
        std::fs::create_dir_all(&b).unwrap();
        assert!(listed(&data).is_empty(), "nothing exported yet");
        remember(&data, video(&a, "Pilot", 1)).unwrap();
        remember(&data, video(&gone, "Gone", 3)).unwrap();
        remember(&data, video(&b, "Muffin", 2)).unwrap();
        let names: Vec<String> = listed(&data).into_iter().map(|v| v.project).collect();
        assert_eq!(names, vec!["Muffin", "Pilot"]);
        let _ = std::fs::remove_dir_all(&data);
    }
}
