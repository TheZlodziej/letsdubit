//! Export (DUB-13): the dubbed video, subtitles, voices and the original, in one folder.

use super::{ffmpeg, AppState, Host};
use letsdubit_runtime::Handle;
use letsdubit_core::export::{file_name, folder_name, lines_without_take, plan, srt, vtt, Placed, Plan};
use letsdubit_core::id::Id;
use letsdubit_core::original;
use letsdubit_core::project::Project;
use letsdubit_core::ports::{Media, ProjectStore, TakeStore};
use letsdubit_core::reason::{reason, why};
use letsdubit_core::speech::{check_models, split_ready};
use letsdubit_core::script::Script;
use letsdubit_core::zip::ZipWriter;
use letsdubit_project_folder::{free_room, move_folders, GameFile, GameFolder, ProjectFolder};
use letsdubit_protocol::chunk::File as SentFile;
use letsdubit_versioned_json::{whole_items, write_whole, Versions};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, Manager, State};

/// Who played each character in the party's game, by character id (kept by the lobby).
pub type Cast = Arc<Mutex<Vec<(Id, Option<String>)>>>;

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
    /// The game's last export, wherever it is: the players get it back if this one isn't finished.
    last: Option<String>,
}

fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn size(p: &Path) -> u64 {
    std::fs::metadata(p).map(|m| m.len()).unwrap_or(0)
}

/// The Library folder, where exports go unless another is picked for one: the one set in Settings, else Videos/Let's dub it!.
pub fn folder(app: &AppHandle, data: &Path) -> String {
    crate::saved_folder(data, "export-folder.txt")
        .unwrap_or_else(|| {
            let base = app.path().video_dir().unwrap_or_else(|_| data.to_path_buf());
            base.join("Let's dub it!").display().to_string()
        })
}

struct Job {
    project: Project,
    script: Script,
    plan: Plan,
    /// Lines without a take of characters someone dubs.
    missing: usize,
    store: ProjectFolder,
    models: PathBuf,
    /// The game whose takes these are; held, so they stay until the export is done.
    game: Arc<GameFolder>,
}

/// `muted`: the characters left out; `None` takes the ones saved with the project.
fn job(state: &AppState, id: &str, muted: Option<&[Id]>) -> Result<Job, String> {
    let store = state.store();
    let project = store.get(id).map_err(why)?.ok_or("@project_gone")?;
    let script = store.load_script(id).map_err(why)?;
    let game = super::game_of(&state.game, id).map_err(why)?;
    let takes = game.load_takes().map_err(why)?;
    let host = state.profiles_name();
    let cast = state.party_cast.lock().unwrap().clone();
    // A party the server gave up is over, but its game's cast isn't (DUB-148).
    let party = plays(!cast.is_empty(), &state.game, id);
    let who = |ch: &Id| player_of(ch, party.then_some(&cast), &host);
    let speech = original::load(&store, id);
    let plan = plan(&script, &takes, &who, &speech, muted.unwrap_or(&project.muted));
    let missing = lines_without_take(&script, &plan, &who);
    Ok(Job { project, script, plan, missing, store, models: state.models(), game })
}

/// Every part's size, in bytes.
fn sizes(j: &Job, id: &str) -> Sizes {
    Sizes {
        video: size(&j.store.proxy_path(id)),
        subtitles: (srt(&j.script).len() + vtt(&j.script).len()) as u64,
        voices: j.plan.takes.iter().map(|t| j.game.take_path(&t.line, t.number)).chain(originals(j, id).into_iter().map(|(_, file)| file)).map(|f| size(&f)).sum(),
        original: size(&j.store.folder_of(id).join(&j.project.video)),
    }
}

impl Sizes {
    fn of(&self, o: &Options) -> u64 {
        [(o.video, self.video), (o.subtitles, self.subtitles), (o.voices, self.voices), (o.original, self.original)].iter().filter(|(on, _)| *on).map(|(_, bytes)| bytes).sum()
    }
}

/// The free room where an export goes. Its folder may not be there yet, and a disk that doesn't say has room.
fn room_in(folder: &Path) -> u64 {
    folder.ancestors().find(|f| f.is_dir()).and_then(|f| free_room(f).ok()).unwrap_or(u64::MAX)
}

#[tauri::command]
pub fn export_info(app: AppHandle, state: State<AppState>, project: String, offset_min: Option<i64>) -> Result<Info, String> {
    let j = job(&state, &project, None)?;
    let split = split_ready(&j.models);
    let voices = voice_folders(&j.plan, split);
    Ok(Info {
        folder: folder(&app, &state.data),
        name: folder_name(&j.project.name, local_ms(offset_min)),
        project: file_name(&j.project.name),
        voices,
        original_lines: j.missing,
        sizes: sizes(&j, &project),
        characters: j.script.characters.iter().map(|c| CharacterInfo { id: c.id.to_string(), name: c.name.clone(), muted: j.project.muted.contains(&c.id) }).collect(),
        split,
    })
}

/// The original voices that stay, with their files: they go with the voice lines. None until the project's sound is split.
fn originals<'a>(j: &'a Job, id: &str) -> Vec<(&'a Placed, PathBuf)> {
    if !original::takes_made(&j.store, id, &j.script, &original::load(&j.store, id)) {
        return Vec::new();
    }
    let made = original::takes(&j.store, id);
    j.plan.originals.iter().filter_map(|o| made.iter().find(|t| t.line == o.line).map(|t| (o, t.file.clone()))).collect()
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
    /// Stop was pressed.
    stop: bool,
}
static MAKING: Mutex<Vec<Making>> = Mutex::new(Vec::new());

fn making() -> std::sync::MutexGuard<'static, Vec<Making>> {
    MAKING.lock().unwrap_or_else(|e| e.into_inner())
}

/// Whether the project's voices are being made again right now.
pub fn is_making(id: &str) -> bool {
    making().iter().any(|m| m.id == id)
}

/// Stops making the project's voices, if they are being made: they stay out of date.
pub fn stop_making(id: &str) {
    making().iter_mut().filter(|m| m.id == id).for_each(|m| m.stop = true);
}

/// Refuses, saying why, while the project's voices are being made (Jakub, 24 Dec: "block edit when its regenerating").
pub fn not_making(id: &str) -> Result<(), String> {
    if is_making(id) { Err("@voices_busy".into()) } else { Ok(()) }
}

/// Refuses, saying why, unless the project's voices are made and match its lines: only then can it be played.
pub fn playable(store: &ProjectFolder, id: &str) -> Result<(), String> {
    not_making(id)?;
    let script = store.load_script(id).map_err(why)?;
    if original::voices_made(store, id, &script) { Ok(()) } else { Err("@voices_old".into()) }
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

/// [`voices_busy`], for work that can be stopped while it waits for another project's: `Interrupted` then.
fn voices_turn(go_on: &mut dyn FnMut() -> bool) -> std::io::Result<std::sync::MutexGuard<'static, ()>> {
    while go_on() {
        match VOICES.try_lock() {
            Ok(turn) => return Ok(turn),
            Err(std::sync::TryLockError::Poisoned(e)) => return Ok(e.into_inner()),
            Err(std::sync::TryLockError::WouldBlock) => std::thread::sleep(Duration::from_millis(100)),
        }
    }
    Err(std::io::ErrorKind::Interrupted.into())
}

fn prepare(store: &ProjectFolder, models: &Path, id: &str, script: &Script, progress: &mut dyn FnMut(original::Stage, u8) -> bool) -> std::io::Result<()> {
    // Nothing to do is found out before the models are loaded: this runs each time the lines are opened.
    if original::is_split(store, id) && original::takes_made(store, id, script, &original::load(store, id)) {
        return Ok(());
    }
    if !check_models(models) {
        return Err(std::io::Error::other(crate::MODEL_DAMAGED));
    }
    let models = crate::models::models(models)?;
    match original::hear(store, &ffmpeg(), &models, id, script, &mut |_| progress(original::Stage::Split, 0)) {
        Err(e) if e.kind() == std::io::ErrorKind::Interrupted => return Err(e),
        // Without the turns the words' times do.
        Err(e) => eprintln!("can't tell where the voices are heard: {e}"),
        Ok(()) => {}
    }
    original::prepare(store, &ffmpeg(), &models, &models, id, script, &original::load(store, id), progress)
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
pub fn prepare_voices(store: &ProjectFolder, models: &Path, id: &str, progress: &mut dyn FnMut(original::Stage, u8) -> bool) -> std::io::Result<()> {
    if !split_ready(models) {
        return Ok(());
    }
    let _busy = voices_turn(&mut || progress(original::Stage::Split, 0))?;
    prepare(store, models, id, &store.load_script(id)?, progress)
}

/// Makes the project's voices when the host asks for it (DUB-102): what's missing or out of date, or all of them again
/// when they're up to date. Every screen hears how far it is (`voices-progress`), then gets the project's row and
/// `voices` with its id, sent either way. A Stop isn't an error: the voices are out of date then.
pub fn regenerate_voices(app: &AppHandle, store: &ProjectFolder, models: &Path, id: &str) -> Result<(), String> {
    if !split_ready(models) {
        return Err(crate::NO_MODEL.into());
    }
    {
        let mut making = making();
        if making.iter().any(|m| m.id == id) {
            return Err("@voices_busy".into());
        }
        making.push(Making { id: id.into(), percent: 0, step: None, stop: false });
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
    done.or_else(|e| if e.kind() == std::io::ErrorKind::Interrupted { Ok(()) } else { Err(why(e)) })
}

fn remake(app: &AppHandle, store: &ProjectFolder, models: &Path, id: &str) -> std::io::Result<()> {
    let go_on = || !making().iter().any(|m| m.id == id && m.stop);
    let _busy = voices_turn(&mut || go_on())?;
    let script = store.load_script(id)?;
    if original::voices_made(store, id, &script) {
        original::forget_voices(store, id);
    }
    let mut new = letsdubit_core::work::news();
    prepare(store, models, id, &script, &mut |stage, n| {
        // The split is most of it.
        let percent = match stage {
            original::Stage::Split => n / 2,
            original::Stage::Takes => 50 + n / 2,
        };
        if new((stage, percent)) {
            if let Some(m) = making().iter_mut().find(|m| m.id == id) {
                (m.percent, m.step) = (percent, Some(step_of(stage)));
            }
            let _ = app.emit("voices-progress", (id, step_of(stage), percent));
        }
        go_on()
    })
}

/// The dubbed video's voices from the project's original takes (DUB-56), written to `bed.wav`: splits the sound and
/// makes the takes first when the project doesn't have them yet, or the lines changed since.
fn voices_bed(app: &AppHandle, j: &Job, id: &str) -> std::io::Result<PathBuf> {
    let _busy = voices_turn(&mut going)?;
    let mut new = letsdubit_core::work::news();
    prepare(&j.store, &j.models, id, &j.script, &mut |stage, percent| {
        let name = match stage {
            original::Stage::Split => "split",
            original::Stage::Takes => "voices",
        };
        if new((stage, percent)) {
            let _ = app.emit("export-step", (name, percent));
        }
        going()
    })?;
    let bed = j.store.cache_path(id, "bed.part.wav");
    if let Err(e) = original::bed(&j.store, id, &j.script, &|line| j.plan.originals.iter().any(|o| o.line == *line), &bed) {
        let _ = std::fs::remove_file(&bed);
        return Err(e);
    }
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

/// One export runs at a time: two would write the same files (DUB-119).
static EXPORTING: AtomicBool = AtomicBool::new(false);
/// Stop was pressed for the one that runs.
static STOP: AtomicBool = AtomicBool::new(false);
struct Exporting;

/// Whether the running export goes on.
fn going() -> bool {
    !STOP.load(Ordering::Acquire)
}

fn go_on() -> std::io::Result<()> {
    if going() { Ok(()) } else { Err(std::io::ErrorKind::Interrupted.into()) }
}

/// Stops the running export (finding 134): nothing of it is left, and the last one stays.
#[tauri::command]
pub fn export_stop() {
    STOP.store(true, Ordering::Release);
}

impl Exporting {
    fn begin() -> Result<Self, String> {
        if EXPORTING.swap(true, Ordering::AcqRel) {
            return Err("@export_busy".into());
        }
        STOP.store(false, Ordering::Release);
        Ok(Self)
    }
}

impl Drop for Exporting {
    fn drop(&mut self) {
        EXPORTING.store(false, Ordering::Release);
    }
}

const DRAFT: &str = ".letsdubit-export";
const REPLACED: &str = ".letsdubit-replaced";

/// An export in the making, in a folder of its own beside where it goes, so the last export stays until this one is
/// done (DUB-119). It's deleted if it never is.
struct Draft {
    parent: PathBuf,
    dir: PathBuf,
}

impl Draft {
    fn start(parent: &Path) -> std::io::Result<Self> {
        let draft = Self { parent: parent.to_path_buf(), dir: parent.join(DRAFT) };
        // Left by an export the app didn't live to finish.
        if draft.dir.exists() {
            std::fs::remove_dir_all(&draft.dir)?;
        }
        std::fs::create_dir_all(&draft.dir)?;
        Ok(draft)
    }

    /// Puts the finished export in its place: a new folder called `name`, or the `last` export's, which goes. If the
    /// last one can't be moved (on Windows, while a file in it is open) it stays and this one gets a folder of its own.
    fn finish(self, name: &str, last: Option<&Path>) -> std::io::Result<PathBuf> {
        if let Some(last) = last {
            let aside = fresh(&self.parent, REPLACED);
            let there = last.is_dir();
            if !there || rename(last, &aside).is_ok() {
                if let Err(e) = rename(&self.dir, last) {
                    if there {
                        let _ = rename(&aside, last);
                    }
                    return Err(e);
                }
                let _ = std::fs::remove_dir_all(&aside);
                return Ok(last.to_path_buf());
            }
        }
        let to = fresh(&self.parent, name);
        rename(&self.dir, &to)?;
        Ok(to)
    }
}

impl Drop for Draft {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

/// Makes an export with `work` in a draft in `folder`, or beside the `last` one when it replaces that, so it only takes a
/// rename. One that fails or is stopped before it's in its place leaves nothing.
fn make(data: &Path, folder: &Path, name: &str, last: Option<&Path>, work: impl FnOnce(&Path) -> std::io::Result<()>, go_on: impl Fn() -> std::io::Result<()>) -> std::io::Result<PathBuf> {
    go_on()?;
    let parent = last.and_then(Path::parent).unwrap_or(folder);
    let _underway = Underway::note(data, parent, last);
    let draft = Draft::start(parent)?;
    work(&draft.dir)?;
    go_on()?;
    draft.finish(name, last)
}

/// Where the running export is made and which one it replaces, noted in the app's data: an app that is closed or crashes
/// meanwhile finds what it left (DUB-127).
struct Underway(PathBuf);

impl Underway {
    fn note(data: &Path, parent: &Path, last: Option<&Path>) -> Self {
        let file = underway_file(data);
        let _ = std::fs::write(&file, serde_json::json!({ "parent": parent, "replaces": last }).to_string());
        Self(file)
    }
}

impl Drop for Underway {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn underway_file(data: &Path) -> PathBuf {
    data.join("export-underway.json")
}

/// Deletes what an export that was cut off left where it was made, and puts back the one it was replacing.
pub fn clean_up(data: &Path) {
    let file = underway_file(data);
    let Some(noted) = std::fs::read(&file).ok().and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok()) else { return };
    let Some(parent) = noted["parent"].as_str().map(Path::new) else { return };
    let _ = std::fs::remove_dir_all(parent.join(DRAFT));
    if let Some(last) = noted["replaces"].as_str().map(Path::new) {
        let aside = parent.join(REPLACED);
        // It can be the only copy: moved aside, and the new one not in its place yet.
        if last.exists() {
            let _ = std::fs::remove_dir_all(&aside);
        } else if aside.is_dir() {
            let _ = rename(&aside, last);
        }
    }
    // A folder that can't be reached or emptied now waits for the next start.
    if parent.is_dir() && !parent.join(DRAFT).exists() {
        let _ = std::fs::remove_file(&file);
    }
}

/// Renames a folder, trying for two seconds: on Windows a virus scanner can hold a file that was just written.
fn rename(from: &Path, to: &Path) -> std::io::Result<()> {
    let mut tries = 10;
    loop {
        match std::fs::rename(from, to) {
            Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied && tries > 0 => tries -= 1,
            done => return done,
        }
        std::thread::sleep(Duration::from_millis(200));
    }
}

/// The last export's folder, if this one replaces it: only one that Library knows.
fn replaced(data: &Path, last: Option<&str>) -> Option<PathBuf> {
    last.filter(|r| read_videos(data).unwrap_or_default().iter().any(|v| v.folder == *r)).map(PathBuf::from)
}

/// Says so when the project's copy of the video isn't there, before FFmpeg does in its own words (DUB-216).
fn has_video(store: &ProjectFolder, id: &str, original: &Path, dubbed: bool, copied: bool) -> std::io::Result<()> {
    let missing = (dubbed && !store.proxy_path(id).is_file()) || (copied && !store.folder_of(id).join(original).is_file());
    if missing { Err(std::io::Error::new(std::io::ErrorKind::NotFound, "@copy_missing")) } else { Ok(()) }
}

fn run(app: &AppHandle, j: Job, id: &str, o: &Options, dir: &Path) -> std::io::Result<()> {
    has_video(&j.store, id, &j.project.video, o.video, o.original)?;
    let name = file_name(&j.project.name);
    // 100 says it's in its place, and can't be stopped any more.
    let progress = |p: u8| {
        let _ = app.emit("export", p.min(99));
        going()
    };
    let split = split_ready(&j.models);
    if o.video {
        let takes: Vec<(PathBuf, i64)> = j.plan.takes.iter().map(|t| (j.game.take_path(&t.line, t.number), t.at_ms)).collect();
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
    let originals = originals(&j, id);
    go_on()?;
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
    go_on()?;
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
    let originals: Vec<&Placed> = originals.iter().map(|(o, _)| *o).collect();
    std::fs::write(dir.join("letsdubit.json"), serde_json::to_vec_pretty(&description(&j.project, &j.script, &j.plan, &originals, o, split))?)
}

/// An export's letsdubit.json. It names the cast itself, as the host's Library does: `voices/` is only there when the
/// voice lines are exported (DUB-203). `originals`: the original voices the project has as takes.
fn description(project: &Project, script: &Script, plan: &Plan, originals: &[&Placed], o: &Options, split: bool) -> serde_json::Value {
    let lines: Vec<_> = script
        .lines
        .iter()
        .map(|l| {
            let t = plan.takes.iter().find(|t| t.line == l.id).or_else(|| originals.iter().copied().find(|o| o.line == l.id).filter(|_| o.voices));
            serde_json::json!({
                "id": l.id.to_string(), "character": l.character.map(|c| c.to_string()), "startMs": l.start_ms, "endMs": l.end_ms, "text": l.text,
                "voice": t.map(|t| format!("voices/{}/{}", t.dir, t.file)), "atMs": t.map(|t| t.at_ms),
            })
        })
        .collect();
    serde_json::json!({
        "version": 1,
        "project": project.name,
        "lengthMs": project.length_ms,
        "exportedMs": now_ms(),
        "cast": voice_folders(plan, split),
        "characters": script.characters.iter().map(|c| serde_json::json!({ "id": c.id.to_string(), "name": c.name, "colour": c.colour })).collect::<Vec<_>>(),
        "lines": lines,
        "originalVoiceDb": if split { serde_json::json!(0.0) } else if o.mute_original { serde_json::Value::Null } else { serde_json::json!(-o.duck_db.abs()) },
        "muted": o.muted,
    })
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
    /// Its name was given in Library: exporting again keeps it (DUB-217).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    named: bool,
    /// The disk space its folder took when it was last there (DUB-222).
    #[serde(default)]
    size_bytes: u64,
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

/// Held while the list is read, changed and saved: two changes at once would lose one of them.
fn list_lock() -> std::sync::MutexGuard<'static, ()> {
    static LIST: Mutex<()> = Mutex::new(());
    LIST.lock().unwrap_or_else(|e| e.into_inner())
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

/// Makes a damaged list again (DUB-145), from what is still whole in it and the exports in the Library folder.
fn mend_videos(data: &Path, library: &Path, media: &impl Media) {
    let _list = list_lock();
    if !read_videos(data).is_err_and(|e| e.kind() == std::io::ErrorKind::InvalidData) {
        return;
    }
    let mut all: Vec<Video> = whole_items(&std::fs::read(videos_file(data)).unwrap_or_default());
    let folders = std::fs::read_dir(library).into_iter().flatten().flatten().filter(|e| !e.file_name().to_string_lossy().starts_with('.')).map(|e| e.path());
    // An export's letsdubit.json says when it was made; a project's own doesn't.
    for dir in folders.filter(|d| about(d)["exportedMs"].is_u64()) {
        if !all.iter().any(|v| Path::new(&v.folder) == dir) {
            all.extend(video_in(data, &dir, media));
        }
    }
    let used: Vec<PathBuf> = all.iter().filter_map(|v| v.picture.as_deref().map(PathBuf::from)).collect();
    if let Err(e) = write_videos(data, all) {
        eprintln!("can't save the list of dubbed videos: {e}");
        return;
    }
    // The pictures of entries that were lost: theirs were made again (DUB-222).
    for picture in std::fs::read_dir(data.join("video-pictures")).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| !used.contains(p)) {
        let _ = std::fs::remove_file(picture);
    }
}

/// Adds an export to the list, in place of the one that was in its folder.
fn remember(data: &Path, mut v: Video) -> std::io::Result<()> {
    let _list = list_lock();
    let mut all = read_videos(data)?;
    let gone: Vec<Video> = all.extract_if(.., |o| o.folder == v.folder).collect();
    if let Some(o) = gone.iter().find(|o| o.named) {
        (v.project, v.named) = (o.project.clone(), true);
    }
    all.push(v);
    write_videos(data, all)?;
    for p in gone.iter().filter_map(|o| o.picture.as_deref()) {
        let _ = std::fs::remove_file(p);
    }
    Ok(())
}

/// Every export, newest first, also one whose folder is gone: it can come back (DUB-222).
fn listed(data: &Path) -> std::io::Result<Vec<Video>> {
    let mut all = read_videos(data)?;
    all.sort_by(|a, b| b.dubbed_ms.cmp(&a.dubbed_ms));
    Ok(all)
}

/// Whether the video's folder is in `library`. Other exports stay where they were saved (Jakub, 2 Jan).
fn is_in(library: &Path, v: &Video) -> bool {
    let real = |p: &Path| std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    Path::new(&v.folder).parent().is_some_and(|p| p == library || real(p) == real(library))
}

/// Refuses, saying so, when the videos are gone with the Library folder: its disk may be unplugged (DUB-222). A folder
/// that isn't there because nothing was exported yet is no reason.
fn refuse_missing(library: &Path, all: &[Video]) -> Result<(), String> {
    if library.is_dir() || !all.iter().any(|v| is_in(library, v)) { Ok(()) } else { Err(reason("no_library", &[("folder", &library.display().to_string())])) }
}

const DELETED: &str = ".letsdubit-deleted";

/// Deletes what is left of videos that were deleted from `library` while a file of theirs was in use.
pub fn sweep(library: &Path) {
    for dir in std::fs::read_dir(library).into_iter().flatten().flatten().filter(|e| e.file_name().to_string_lossy().starts_with(DELETED)) {
        let _ = std::fs::remove_dir_all(dir.path());
    }
}

/// Deletes a dubbed video's folder, its picture and its entry, for good (Jakub, 17 Dec 15:49). Only a folder the
/// list knows is deleted.
fn forget(data: &Path, folder: &str) -> std::io::Result<()> {
    forget_with(data, folder, &rename)
}

/// The folder is moved aside first, which takes all of it or nothing: one with a file in use stays whole (DUB-217).
fn forget_with(data: &Path, folder: &str, rename: &dyn Fn(&Path, &Path) -> std::io::Result<()>) -> std::io::Result<()> {
    let _list = list_lock();
    let mut all = read_videos(data)?;
    let Some(i) = all.iter().position(|v| v.folder == folder) else {
        return Err(std::io::Error::other("@not_dubbed_video"));
    };
    let v = all.remove(i);
    let dir = Path::new(&v.folder);
    let aside = dir.parent().filter(|_| dir.is_dir()).map(|library| fresh(library, DELETED));
    if let Some(aside) = &aside {
        rename(dir, aside)?;
    }
    if let Err(e) = write_videos(data, all) {
        if let Some(aside) = &aside {
            let _ = rename(aside, dir);
        }
        // Nothing of it is left: it's deleted, whatever the list says (DUB-222).
        if dir.exists() {
            return Err(e);
        }
    }
    if let Some(p) = &v.picture {
        let _ = std::fs::remove_file(p);
    }
    if let Some(library) = dir.parent() {
        sweep(library);
    }
    Ok(())
}

/// Gives a dubbed video another name in the list; its folder and files keep theirs (Jakub, 17 Dec 16:07).
fn rename_video(data: &Path, folder: &str, name: &str) -> std::io::Result<()> {
    let name = name.trim();
    if name.is_empty() {
        return Err(std::io::Error::other("@no_name"));
    }
    let _list = list_lock();
    let mut all = read_videos(data)?;
    let Some(v) = all.iter_mut().find(|v| v.folder == folder) else {
        return Err(std::io::Error::other("@not_dubbed_video"));
    };
    v.project = name.to_string();
    v.named = true;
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
    crate::try_folder(Path::new(path))?;
    write_whole(&data.join("export-folder.txt"), path.as_bytes()).map_err(why)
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

/// The folders that go along with the Library folder.
fn that_move(library: &Path, all: &[Video]) -> Vec<PathBuf> {
    all.iter().filter(|v| is_in(library, v)).map(|v| PathBuf::from(&v.folder)).filter(|f| f.is_dir()).collect()
}

/// Moves every dubbed video in the Library folder into `path`, points the list there and uses it; on a failure nothing has changed.
#[tauri::command]
pub async fn library_move_folder(app: AppHandle, state: State<'_, AppState>, path: String, progress: Channel<u8>) -> Result<crate::MovedDto, String> {
    let data = state.data.clone();
    let folders = that_move(Path::new(&folder(&app, &data)), &listed(&data).map_err(why)?);
    crate::try_folder(Path::new(&path))?;
    let to = PathBuf::from(&path);
    let stop = state.move_stop.clone();
    stop.store(false, Ordering::Relaxed);
    let moved = tauri::async_runtime::spawn_blocking(move || move_folders(folders, &to, &mut |p| { let _ = progress.send(p); }, &|| !stop.load(Ordering::Relaxed)))
        .await
        .map_err(|e| e.to_string())?
        .map_err(crate::stopped_or)?;
    let saved = {
        let _list = list_lock();
        read_videos(&data).and_then(|mut all| {
            follow(&mut all, moved.dirs());
            write_videos(&data, all)
        })
    };
    if let Err(e) = saved.map_err(why).and_then(|()| set_library(&data, &path)) {
        moved.undo();
        return Err(e);
    }
    let went = moved.dirs().iter().map(|(old, new)| (old.display().to_string(), new.display().to_string())).collect();
    let done = tauri::async_runtime::spawn_blocking(move || moved.finish()).await.unwrap_or(false);
    Ok(crate::MovedDto { left: !done, moved: went })
}

#[tauri::command]
pub fn videos_rename(state: State<AppState>, folder: String, name: String) -> Result<(), String> {
    rename_video(&state.data, &folder, &name).map_err(why)
}

#[tauri::command(async)]
pub fn videos_remove(state: State<AppState>, folder: String) -> Result<(), String> {
    forget(&state.data, &folder).map_err(why)
}

/// A dubbed video as the list shows it: whether its file is gone (DUB-162) and where it is, looked up each time and not
/// kept in `videos.json`.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListedVideo {
    #[serde(flatten)]
    video: Video,
    /// Its video's file, or its whole folder, was moved or deleted.
    missing: bool,
    /// Its folder is there, in the Library folder: it goes along when that one is moved.
    in_library: bool,
}

fn as_listed(library: &Path, all: Vec<Video>) -> Vec<ListedVideo> {
    all.into_iter()
        .map(|mut video| {
            let folder = Path::new(&video.folder);
            let there = folder.is_dir();
            if there {
                video.size_bytes = letsdubit_project_folder::folder_size(folder);
            }
            ListedVideo { missing: !there || video.video.as_ref().is_some_and(|f| !Path::new(f).is_file()), in_library: there && is_in(library, &video), video }
        })
        .collect()
}

/// Keeps the sizes just read, for when a folder is gone (DUB-222).
fn keep_sizes(data: &Path, rows: &[ListedVideo]) {
    let _list = list_lock();
    let Ok(mut all) = read_videos(data) else { return };
    let mut new = false;
    for v in &mut all {
        if let Some(row) = rows.iter().find(|r| r.video.folder == v.folder && r.video.size_bytes != v.size_bytes) {
            v.size_bytes = row.video.size_bytes;
            new = true;
        }
    }
    if new {
        let _ = write_videos(data, all);
    }
}

#[tauri::command(async)]
pub fn videos_list(app: AppHandle, state: State<AppState>) -> Result<Vec<ListedVideo>, String> {
    let library = PathBuf::from(folder(&app, &state.data));
    mend_videos(&state.data, &library, &ffmpeg());
    let all = listed(&state.data).map_err(why)?;
    refuse_missing(&library, &all)?;
    let rows = as_listed(&library, all);
    keep_sizes(&state.data, &rows);
    Ok(rows)
}

/// An export that is done, as the screen hears of it.
#[derive(Serialize)]
pub struct Exported {
    folder: String,
    /// Whether the party's players are being sent it; `None` outside a party.
    sent: Option<bool>,
    /// Why not.
    #[serde(rename = "notSent")]
    not_sent: Option<String>,
    /// Whether it's in Library's list. The files are saved either way (DUB-222).
    listed: bool,
}

impl Exported {
    fn new(dir: &Path, sent: Option<Result<(), String>>, listed: bool) -> Self {
        Self { folder: dir.display().to_string(), sent: sent.as_ref().map(Result::is_ok), not_sent: sent.and_then(Result::err), listed }
    }
}

/// Sends the players the game's last export again, without exporting (DUB-220).
#[tauri::command]
pub async fn export_send(state: State<'_, AppState>, project: String, folder: String) -> Result<Exported, String> {
    let _one = Exporting::begin()?;
    let _lobby_stays = LobbyStays::begin(&state.host);
    let j = job(&state, &project, None)?;
    let dir = PathBuf::from(folder);
    let sent = share(&state, &project, &j.game, dir.clone(), (srt(&j.script), vtt(&j.script))).await;
    Ok(Exported::new(&dir, sent, true))
}

#[tauri::command]
pub async fn export_run(app: AppHandle, state: State<'_, AppState>, project: String, options: Options, offset_min: Option<i64>) -> Result<Exported, String> {
    if !(options.video || options.subtitles || options.voices || options.original) {
        return Err("@nothing_included".into());
    }
    let _one = Exporting::begin()?;
    let muted: Vec<Id> = options.muted.iter().map(|c| crate::dto::id_from(c)).collect::<Result<_, _>>()?;
    let _lobby_stays = LobbyStays::begin(&state.host);
    if in_party(&state, &project) {
        // Exporting again: the players can't download the last one meanwhile (Jakub, 17 Dec 23:54).
        state.host.act(|h| h.withdraw_result());
        last_takes(&state.host, going).await;
    }
    let mut j = job(&state, &project, Some(&muted))?;
    // The muted characters are remembered with the project (DUB-56).
    if j.project.muted != muted {
        j.project.muted = muted;
        j.store.save(&j.project).map_err(why)?;
    }
    let last = replaced(&state.data, options.replace.as_deref());
    // Known before it starts (DUB-222).
    crate::refuse_full(room_in(last.as_deref().unwrap_or(Path::new(&options.folder))), sizes(&j, &project).of(&options))?;
    let a = app.clone();
    let video_name = format!("{} (dubbed).mp4", file_name(&j.project.name));
    let folder = folder_name(&j.project.name, local_ms(offset_min));
    let texts = (srt(&j.script), vtt(&j.script));
    let id = project.clone();
    let video = options.video;
    let voices = voice_folders(&j.plan, split_ready(&j.models));
    let (project_name, length_ms) = (j.project.name.clone(), j.project.length_ms.unwrap_or(0));
    let (store, shown, game) = (state.store(), j.project.clone(), j.game.clone());
    let before = replaced(&state.data, options.last.as_deref());
    let data = state.data.clone();
    let made = tauri::async_runtime::spawn_blocking(move || {
        let dir = make(&data, Path::new(&options.folder), &folder, last.as_deref(), |draft| run(&a, j, &id, &options, draft), go_on)?;
        let _ = a.emit("export", 100);
        Ok(dir)
    })
    .await
    .map_err(|e| e.to_string())
    .and_then(|r: std::io::Result<PathBuf>| r.map_err(crate::stopped_or));
    let dir = match made {
        Ok(dir) => dir,
        Err(e) => {
            // The last export is still there: the players get it back.
            if let Some(last) = before.filter(|l| l.is_dir()) {
                share(&state, &project, &game, last, texts).await;
            }
            return Err(e);
        }
    };
    // Listed under Dubbed videos (DUB-29), with a copy of the project's picture, before the players are sent it: whatever
    // happens then, it's in Library (DUB-119).
    let file = dir.join(video_name);
    let at = now_ms();
    let (data, library) = (state.data.clone(), PathBuf::from(self::folder(&app, &state.data)));
    let taken = tauri::async_runtime::spawn_blocking(move || {
        mend_videos(&data, &library, &ffmpeg());
        letsdubit_core::project::project_picture(&store, &ffmpeg(), &shown).ok()
    }).await.ok().flatten();
    let picture = taken.and_then(|p| keep_picture(&state.data, &p, at));
    let listed = remember(
        &state.data,
        Video {
            folder: dir.display().to_string(),
            video: if video && file.is_file() { Some(file.display().to_string()) } else { None },
            project: project_name,
            voices,
            length_ms,
            dubbed_ms: at,
            picture,
            named: false,
            size_bytes: letsdubit_project_folder::folder_size(&dir),
        },
    )
    .inspect_err(|e| eprintln!("can't list the dubbed video in {}: {e}", dir.display()))
    .is_ok();
    let sent = share(&state, &project, &game, dir.clone(), texts).await;
    Ok(Exported::new(&dir, sent, listed))
}

/// While a game's video is made, the server doesn't count its lobby as waiting for the next game (DUB-196).
struct LobbyStays(Handle<Host>);

impl LobbyStays {
    fn begin(host: &Handle<Host>) -> Self {
        host.act(|h| h.set_exporting(true));
        Self(host.clone())
    }
}

impl Drop for LobbyStays {
    fn drop(&mut self) {
        self.0.act(|h| h.set_exporting(false));
    }
}

/// Whether a party is open and its last game was this project's. The host may have picked the next one already (DUB-213).
fn in_party(state: &AppState, project: &str) -> bool {
    state.lobby.lock().unwrap().is_running() && plays(!state.party_cast.lock().unwrap().is_empty(), &state.game, project)
}

/// Whether this project's game was played in a party, which has a cast. Alone the lobby picks a project too, so that
/// isn't what tells a party (DUB-127).
fn plays(party: bool, game: &crate::Game, project: &str) -> bool {
    party && game.lock().unwrap().as_ref().is_some_and(|g| g.project() == project)
}

/// Who played a character: in a party its cast says, and alone it's all the host.
fn player_of(character: &Id, party: Option<&Vec<(Id, Option<String>)>>, host: &str) -> Option<String> {
    match party {
        Some(cast) => cast.iter().find(|(c, _)| c == character).and_then(|(_, name)| name.clone()),
        None => Some(host.into()),
    }
}

/// Sends the players an export of `game` as a zip (Jakub, 17 Dec 22:14); the subtitles go along even when they weren't
/// exported. `None` when nobody is to get it: no party, or it plays another game by now.
async fn share(state: &AppState, project: &str, game: &Arc<GameFolder>, dir: PathBuf, (srt, vtt): (String, String)) -> Option<Result<(), String>> {
    let playing = || in_party(state, project) && state.game.lock().unwrap().as_ref().is_some_and(|now| Arc::ptr_eq(now, game));
    if !playing() {
        return None;
    }
    let g = game.clone();
    let zipped = tauri::async_runtime::spawn_blocking(move || zip_folder(&dir, g)).await;
    if !playing() {
        return None;
    }
    match zipped.map_err(|e| e.to_string()).and_then(|z| z.map_err(why)) {
        Ok((zip, name)) => {
            state.host.act(move |h| h.share_result(zip, name, srt, vtt));
            Some(Ok(()))
        }
        Err(e) => {
            state.host.act(|h| h.result_failed());
            Some(Err(e))
        }
    }
}

/// Waits for the takes players kept before recording ended to come in (DUB-119). Not for ever: a player with an older
/// app doesn't say when that is, so without a take coming in it's 10 seconds at most, and a minute in all.
async fn last_takes(host: &Handle<Host>, going: impl Fn() -> bool) {
    let wait = async {
        let mut quiet = 0;
        while quiet < 100 && going() {
            let (tell, told) = tokio::sync::oneshot::channel();
            // Asked in the session, so ending the recording, asked for just before, is done by then.
            host.act(move |h| {
                let _ = tell.send((h.takes_coming(), h.take_arriving()));
                vec![]
            });
            match told.await {
                Ok((true, arriving)) => quiet = if arriving { 0 } else { quiet + 1 },
                _ => return,
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
    };
    let _ = tokio::time::timeout(Duration::from_secs(60), wait).await;
}

#[tauri::command]
pub fn export_show(path: String) -> Result<(), String> {
    letsdubit_project_folder::reveal(Path::new(&path)).map_err(why)
}

/// An export folder as a zip named after it, its files under that folder's name. It's written to a file in the game's
/// folder: a big export doesn't fit in memory (DUB-119).
fn zip_folder(dir: &Path, game: Arc<GameFolder>) -> std::io::Result<(SentFile, String)> {
    let top = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "Export".into());
    let file = GameFile::write(game, |out| {
        let mut zip = ZipWriter::new(out);
        let mut todo = vec![(dir.to_path_buf(), top.clone())];
        while let Some((at, inside)) = todo.pop() {
            let mut entries: Vec<_> = std::fs::read_dir(&at)?.flatten().collect();
            entries.sort_by_key(|e| e.file_name());
            for e in entries {
                let name = format!("{inside}/{}", e.file_name().to_string_lossy());
                if e.file_type()?.is_dir() {
                    todo.push((e.path(), name));
                } else {
                    zip.add(&name, &mut std::fs::File::open(e.path())?)?;
                }
            }
        }
        zip.finish().map(|_| ())
    })?;
    Ok((SentFile::open(file)?, format!("{top}.zip")))
}

/// The dubbed video in an export folder, for the host to watch after exporting (Jakub, 17 Dec 21:26)
/// and to watch in Library (DUB-80).
#[tauri::command]
pub fn export_preview(app: AppHandle, folder: String) -> Option<String> {
    let video = std::fs::read_dir(&folder).ok()?.flatten().map(|e| e.path()).find(|p| p.to_string_lossy().ends_with(" (dubbed).mp4"))?;
    app.asset_protocol_scope().allow_file(&video).ok()?;
    Some(video.display().to_string())
}

/// The subtitles in an export folder, to show with its video; `None` when they weren't exported.
#[tauri::command]
pub fn export_subtitles(folder: String) -> Option<String> {
    std::fs::read_to_string(Path::new(&folder).join("subtitles").join("dubbed.vtt")).ok()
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
    let zip = result_zip(&state.data).ok_or("@nothing_to_save")?;
    let (data, library) = (state.data.clone(), PathBuf::from(folder(&app, &state.data)));
    let v = tauri::async_runtime::spawn_blocking(move || unpack_result(&data, &zip, &library, &ffmpeg()))
        .await
        .map_err(|e| e.to_string())?
        .map_err(why)?;
    state.player.act(|s| s.result_downloaded());
    Ok(SavedDto { path: v.folder, name: v.project, tab: "Library", already: false })
}

/// Unzips an export the host sent into a new folder under `library`, named as the zip, and lists it as a dubbed
/// video. Nothing is left behind if it fails.
fn unpack_result(data: &Path, zip: &Path, library: &Path, media: &impl Media) -> std::io::Result<Video> {
    let top = zip.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "Dubbed".into());
    std::fs::create_dir_all(library)?;
    mend_videos(data, library, media);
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
    let v = video_in(data, &dir, media)?;
    remember(data, v.clone())?;
    Ok(v)
}

/// What an export's letsdubit.json says of it.
fn about(dir: &Path) -> serde_json::Value {
    std::fs::read(dir.join("letsdubit.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

/// The dubbed video in an export's folder: its project, cast and picture come from the export itself.
fn video_in(data: &Path, dir: &Path, media: &impl Media) -> std::io::Result<Video> {
    let about = about(dir);
    let video = std::fs::read_dir(dir)?.flatten().map(|e| e.path()).find(|p| p.to_string_lossy().ends_with(" (dubbed).mp4"));
    // An export from before DUB-203 doesn't say its cast: then only its voice lines do, if it has them.
    let voices = serde_json::from_value(about["cast"].clone()).unwrap_or_else(|_| {
        let mut dirs: Vec<String> = std::fs::read_dir(dir.join("voices")).map(|d| d.flatten().filter(|e| e.path().is_dir()).map(|e| e.file_name().to_string_lossy().into_owned()).collect()).unwrap_or_default();
        dirs.sort();
        dirs
    });
    // Without a video, only the export itself knows (DUB-222).
    let length_ms = video.as_deref().and_then(|v| media.length_ms(v)).or_else(|| about["lengthMs"].as_u64()).unwrap_or(0);
    let at = now_ms();
    let picture = video.as_deref().and_then(|v| {
        let pictures = data.join("video-pictures");
        std::fs::create_dir_all(&pictures).ok()?;
        let to = (at..).map(|at| pictures.join(format!("{at}.jpg"))).find(|to| !to.exists())?;
        media.picture(v, if length_ms > 2000 { 1000 } else { 0 }, &to).ok()?;
        Some(to.display().to_string())
    });
    Ok(Video {
        folder: dir.display().to_string(),
        video: video.map(|v| v.display().to_string()),
        project: about["project"].as_str().map(str::to_string).unwrap_or_else(|| dir.file_name().unwrap_or_default().to_string_lossy().into_owned()),
        voices,
        length_ms,
        dubbed_ms: about["exportedMs"].as_u64().unwrap_or(at),
        picture,
        named: false,
        size_bytes: letsdubit_project_folder::folder_size(dir),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// DUB-153: while another project's voices were made, a Stop waited for them.
    #[test]
    fn work_that_waits_for_other_voices_can_be_stopped() {
        let busy = voices_busy();
        let mut asked = 0;
        let stopped = voices_turn(&mut || { asked += 1; asked < 3 }).map(|_| ());
        assert_eq!(stopped.unwrap_err().kind(), std::io::ErrorKind::Interrupted);
        drop(busy);
        assert!(voices_turn(&mut || true).is_ok());
    }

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
        making().push(Making { id: "playable".into(), percent: 0, step: None, stop: false });
        assert_eq!(not_making("playable"), Err("@voices_busy".into()));
        assert_eq!(playable(&store, "playable"), Err("@voices_busy".into()));
        making().retain(|m| m.id != "playable");
        let lines = vec![letsdubit_core::script::Line { id: Id::new(&mut letsdubit_os_random::OsRandom), character: None, start_ms: 0, end_ms: 1000, text: "Hi".into() }];
        store.save_script("playable", &Script { lines, ..Script::default() }).unwrap();
        assert_eq!(playable(&store, "playable"), Err("@voices_old".into()));
        let _ = std::fs::remove_dir_all(&root);
    }

    fn video(folder: &Path, project: &str, at: u64) -> Video {
        Video { folder: folder.display().to_string(), video: None, project: project.into(), voices: vec!["Vela, Ola".into()], length_ms: 1000, dubbed_ms: at, picture: None, named: false, size_bytes: 0 }
    }

    /// The list, empty while it can't be read.
    fn there(data: &Path) -> Vec<Video> {
        listed(data).unwrap_or_default()
    }

    fn project(name: &str) -> Project {
        Project { id: "p".into(), name: name.into(), source: "".into(), video: "".into(), length_ms: Some(61_000), edited_ms: 1, state: letsdubit_core::project::ProjectState::Ready, link: None, clip: None, origin: None, muted: vec![], find: None }
    }

    /// A list with a video in the Library folder and one exported somewhere else.
    fn two_places(name: &str) -> (PathBuf, PathBuf, PathBuf, Video, Video) {
        let root = std::env::temp_dir().join(format!("letsdubit-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let (data, library) = (root.join("data"), root.join("Library"));
        std::fs::create_dir_all(&data).unwrap();
        let [mine, other] = [(library.join("Pilot"), "Pilot", 2), (root.join("Desktop").join("Other"), "Other", 1)].map(|(folder, name, at)| {
            std::fs::create_dir_all(&folder).unwrap();
            std::fs::write(folder.join("v.mp4"), b"12345").unwrap();
            let v = Video { video: Some(folder.join("v.mp4").display().to_string()), ..video(&folder, name, at) };
            remember(&data, v.clone()).unwrap();
            v
        });
        (root, data, library, mine, other)
    }

    /// DUB-222 (U77): "No dubbed videos yet" while the disk was unplugged.
    #[test]
    fn a_missing_library_folder_is_told_from_an_empty_one() {
        let (root, data, library, _, other) = two_places("missing-library");
        assert_eq!(refuse_missing(&library, &there(&data)), Ok(()));
        std::fs::rename(&library, root.join("unplugged")).unwrap();
        assert_eq!(refuse_missing(&library, &there(&data)), Err(reason("no_library", &[("folder", &library.display().to_string())])));
        assert_eq!(refuse_missing(&library, &[]), Ok(()), "nothing was exported yet");
        assert_eq!(refuse_missing(&library, &[other]), Ok(()), "none was in it");
        let _ = std::fs::remove_dir_all(root);
    }

    /// DUB-222 (U78): a video whose folder was renamed left the list without a word.
    #[test]
    fn a_video_whose_folder_is_gone_stays_with_its_size_and_works_again_when_its_back() {
        let (root, data, library, mine, _) = two_places("gone-folder");
        let row = || {
            let rows = as_listed(&library, there(&data));
            keep_sizes(&data, &rows);
            serde_json::to_value(&rows[0]).unwrap()
        };
        assert_eq!((row()["missing"].clone(), row()["sizeBytes"].clone()), (false.into(), 5.into()));
        std::fs::rename(&mine.folder, library.join("Renamed")).unwrap();
        assert_eq!((row()["project"].clone(), row()["missing"].clone(), row()["sizeBytes"].clone()), ("Pilot".into(), true.into(), 5.into()));
        std::fs::rename(library.join("Renamed"), &mine.folder).unwrap();
        assert_eq!(row()["missing"], false);
        std::fs::remove_dir_all(&mine.folder).unwrap();
        forget(&data, &mine.folder).unwrap();
        assert_eq!(there(&data).len(), 1, "and it can be taken off the list");
        let _ = std::fs::remove_dir_all(root);
    }

    /// DUB-222 (U79). Jakub, 2 Jan: "others should stay where you exported them".
    #[test]
    fn only_videos_in_the_library_folder_move_with_it() {
        let (root, data, library, mine, _) = two_places("move-some");
        assert_eq!(that_move(&library, &there(&data)), [PathBuf::from(&mine.folder)]);
        let rows = as_listed(&library, there(&data));
        assert_eq!(rows.iter().map(|r| (r.video.project.as_str(), r.in_library)).collect::<Vec<_>>(), [("Pilot", true), ("Other", false)]);
        std::fs::remove_dir_all(&mine.folder).unwrap();
        assert!(that_move(&library, &there(&data)).is_empty(), "one that is gone can't be moved");
        let _ = std::fs::remove_dir_all(root);
    }

    /// DUB-222 (U63): a full disk was found out in the middle, in FFmpeg's words.
    #[test]
    fn an_export_needs_room_for_the_parts_that_are_ticked() {
        let options = |video, original| -> Options {
            serde_json::from_value(serde_json::json!({ "video": video, "subtitles": false, "voices": false, "original": original, "duckDb": 0.0, "muteOriginal": false, "muted": [], "folder": "", "replace": null, "last": null })).unwrap()
        };
        let sizes = Sizes { video: 35_500_000, subtitles: 1, voices: 2, original: 90_000_000 };
        assert_eq!([sizes.of(&options(true, false)), sizes.of(&options(true, true))], [35_500_000, 125_500_000]);
        assert_eq!(crate::refuse_full(20_000_000, sizes.of(&options(true, false))), Err(reason("disk_needs", &[("mb", "36")])));
        assert!(room_in(&std::env::temp_dir().join("letsdubit-not-there").join("yet")) < u64::MAX, "asked of the disk it will be on");
        let source = include_str!("export.rs").split("mod tests").next().unwrap();
        let (check, made) = (source.find("crate::refuse_full(room_in(").unwrap(), source.find("let made = tauri").unwrap());
        assert!(check < made, "before anything is made");
    }

    /// DUB-222 (U84): the files were gone and Delete said it failed.
    #[test]
    fn a_deleted_video_counts_as_deleted_when_the_list_cant_be_saved() {
        let (root, data, _, mine, other) = two_places("unsaved-list");
        std::fs::remove_dir_all(&mine.folder).unwrap();
        // Nothing can be saved over a folder.
        let text = std::fs::read(videos_file(&data)).unwrap();
        let cant_save = |folder: &str| {
            forget_with(&data, folder, &|from, to| {
                rename(from, to)?;
                let _ = std::fs::remove_file(videos_file(&data));
                let _ = std::fs::create_dir_all(videos_file(&data).join("x"));
                Ok(())
            })
        };
        assert!(cant_save(&other.folder).is_err() && Path::new(&other.folder).is_dir(), "its files were put back, so it isn't deleted");
        std::fs::remove_dir_all(videos_file(&data)).unwrap();
        std::fs::write(videos_file(&data), text).unwrap();
        assert!(forget(&data, &mine.folder).is_ok());
        let _ = std::fs::remove_dir_all(root);
    }

    /// DUB-222 (U84): a list made again said 0:00 for an export without a video, and left the old pictures.
    #[test]
    fn a_list_made_again_has_the_lengths_and_no_unused_pictures() {
        let root = std::env::temp_dir().join(format!("letsdubit-mend-length-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let (data, library) = (root.join("data"), root.join("Library"));
        std::fs::create_dir_all(data.join("video-pictures")).unwrap();
        std::fs::write(data.join("video-pictures").join("1.jpg"), b"old").unwrap();
        let export = library.join("Sound only");
        std::fs::create_dir_all(&export).unwrap();
        let only_voices: Options = serde_json::from_value(serde_json::json!({ "video": false, "subtitles": false, "voices": true, "original": false, "duckDb": 0.0, "muteOriginal": false, "muted": [], "folder": "", "replace": null, "last": null })).unwrap();
        std::fs::write(export.join("letsdubit.json"), description(&project("Sound only"), &Script::default(), &Plan::default(), &[], &only_voices, true).to_string()).unwrap();
        std::fs::write(videos_file(&data), [0; 20]).unwrap();
        mend_videos(&data, &library, &FakeMedia);
        assert_eq!(there(&data).iter().map(|v| (v.project.as_str(), v.length_ms)).collect::<Vec<_>>(), [("Sound only", 61_000)]);
        assert!(!data.join("video-pictures").join("1.jpg").exists());
        std::fs::write(videos_file(&data), r#"{"version":99}"#).unwrap();
        assert_eq!(listed(&data).map_err(why).unwrap_err(), "@newer", "said, and not an empty Library");
        let _ = std::fs::remove_dir_all(root);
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

    fn game(root: &Path) -> Arc<GameFolder> {
        Arc::new(GameFolder::start(root, &Id::new(&mut letsdubit_os_random::OsRandom), "p").unwrap())
    }

    /// The zip a host sends: an export folder with voice lines, from before DUB-203.
    fn sent_zip(root: &Path) -> PathBuf {
        let export = root.join("host").join("Pilot 2026-12-17 15-07");
        std::fs::create_dir_all(export.join("voices").join("Vela, Ola")).unwrap();
        std::fs::write(export.join("Pilot (dubbed).mp4"), b"mp4").unwrap();
        std::fs::write(export.join("voices").join("Vela, Ola").join("1.wav"), b"wav").unwrap();
        std::fs::write(export.join("letsdubit.json"), br#"{"project":"Pilot","exportedMs":5}"#).unwrap();
        zipped(root, &export)
    }

    fn zipped(root: &Path, export: &Path) -> PathBuf {
        let (sent, name) = zip_folder(export, game(root)).unwrap();
        let zip = root.join("result").join(name);
        std::fs::create_dir_all(zip.parent().unwrap()).unwrap();
        std::fs::write(&zip, (0..sent.count()).flat_map(|i| sent.piece(1, i).unwrap().data).collect::<Vec<u8>>()).unwrap();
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
        assert_eq!(there(&data), vec![v.clone()]);
        // Downloading it again makes a second folder; the first stays.
        let again = unpack_result(&data, &zip, &library, &FakeMedia).unwrap();
        assert_eq!(Path::new(&again.folder), library.join("Pilot 2026-12-17 15-07 (2)"));
        assert_eq!(there(&data).len(), 2);
        let _ = std::fs::remove_dir_all(&root);
    }

    /// DUB-203, Jakub, 31 Dec: "cast not showing when downloaded the video from host". Since DUB-184 an export has no
    /// `voices/` unless the host ticks Voice lines.
    #[test]
    fn a_download_without_voice_lines_still_says_its_cast() {
        let root = std::env::temp_dir().join(format!("letsdubit-unpack-cast-{}", now_ms()));
        let (data, library) = (root.join("data"), root.join("Library"));
        std::fs::create_dir_all(&data).unwrap();
        let placed = |dir: &str| Placed { line: Id::new(&mut letsdubit_os_random::OsRandom), number: 1, at_ms: 0, length_ms: 1, dir: dir.into(), file: "001.wav".into() };
        let plan = Plan { takes: vec![placed("Vela, Ola"), placed("Muffin, Jakub")], originals: vec![placed("Cook, Original voice")], ..Plan::default() };
        let only_video: Options = serde_json::from_value(serde_json::json!({
            "video": true, "subtitles": false, "voices": false, "original": false, "duckDb": 15.0, "muteOriginal": false, "muted": [], "folder": "", "replace": null, "last": null,
        })).unwrap();
        let export = root.join("host").join("Pilot");
        std::fs::create_dir_all(&export).unwrap();
        std::fs::write(export.join("Pilot (dubbed).mp4"), b"mp4").unwrap();
        std::fs::write(export.join("letsdubit.json"), description(&project("Pilot"), &Script::default(), &plan, &[], &only_video, true).to_string()).unwrap();
        let v = unpack_result(&data, &zipped(&root, &export), &library, &FakeMedia).unwrap();
        assert_eq!(v.voices, voice_folders(&plan, true), "as in the host's Library");
        assert_eq!(v.voices, ["Vela, Ola", "Muffin, Jakub", "Cook, Original voice"]);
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
        assert!(there(&data).is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }

    /// DUB-145: a damaged list emptied Library, with every video still on the disk.
    #[test]
    fn a_damaged_list_is_made_again_from_what_is_left_of_it_and_the_library_folder() {
        let root = std::env::temp_dir().join(format!("letsdubit-mend-{}", now_ms()));
        let (data, library) = (root.join("data"), root.join("Library"));
        std::fs::create_dir_all(&data).unwrap();
        let export = |dir: PathBuf, about: &str| {
            std::fs::create_dir_all(dir.join("voices").join("Vela, Ola")).unwrap();
            std::fs::write(dir.join("Pilot (dubbed).mp4"), b"mp4").unwrap();
            std::fs::write(dir.join("letsdubit.json"), about).unwrap();
            dir
        };
        let of = |project: &str, at: u32| format!(r#"{{"project":"{project}","exportedMs":{at}}}"#);
        let (one, two) = (export(library.join("One"), &of("One", 1)), export(library.join("Two"), &of("Two", 2)));
        let elsewhere = export(root.join("Elsewhere"), &of("Three", 3));
        // Not exports: a project, one being made, and a folder of the user's own.
        export(library.join("project"), r#"{"id":"p","name":"Mine","editedMs":1}"#);
        export(library.join(".letsdubit-export"), &of("Half", 4));
        std::fs::create_dir_all(library.join("Holiday")).unwrap();
        for (folder, name, at) in [(&elsewhere, "Three", 3), (&one, "Renamed", 1), (&two, "Two", 2)] {
            remember(&data, video(folder, name, at)).unwrap();
        }
        let names = || there(&data).into_iter().map(|v| v.project).collect::<Vec<_>>();
        mend_videos(&data, &library, &FakeMedia);
        assert_eq!(names(), ["Three", "Two", "Renamed"], "one that can be read stays as it is");

        let text = std::fs::read_to_string(videos_file(&data)).unwrap();
        std::fs::write(videos_file(&data), &text[..text.find("\"Two\"").unwrap()]).unwrap();
        assert!(names().is_empty());
        mend_videos(&data, &library, &FakeMedia);
        assert_eq!(names(), ["Three", "Two", "Renamed"], "cut short: the whole entries stay, the rest is found");
        let found = there(&data).remove(1);
        assert_eq!((found.voices, found.length_ms, found.video.as_deref().map(Path::new)), (vec!["Vela, Ola".to_string()], 4000, Some(two.join("Pilot (dubbed).mp4").as_path())));
        assert!(Path::new(&found.picture.unwrap()).is_file());

        std::fs::write(videos_file(&data), [0; 200]).unwrap();
        mend_videos(&data, &library, &FakeMedia);
        assert_eq!(names(), ["Two", "One"], "nothing left of it: the ones in the Library folder");
        // One from a newer app is left for that app.
        std::fs::write(videos_file(&data), r#"{"version":99}"#).unwrap();
        mend_videos(&data, &library, &FakeMedia);
        assert_eq!(std::fs::read_to_string(videos_file(&data)).unwrap(), r#"{"version":99}"#);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn the_list_says_how_much_space_each_export_folder_takes() {
        let folder = std::env::temp_dir().join(format!("letsdubit-size-{}", now_ms()));
        std::fs::create_dir_all(folder.join("voices")).unwrap();
        std::fs::write(folder.join("Pilot (dubbed).mp4"), vec![0u8; 2000]).unwrap();
        std::fs::write(folder.join("voices").join("Vela.wav"), vec![0u8; 48]).unwrap();
        let json = serde_json::to_value(as_listed(Path::new("/"), vec![video(&folder, "Pilot", 5)])).unwrap();
        assert_eq!(json[0]["sizeBytes"], 2048);
        assert_eq!(json[0]["project"], "Pilot");
        // DUB-162: and whether its file is still there.
        let listed = |file: Option<&str>| serde_json::to_value(as_listed(Path::new("/"), vec![Video { video: file.map(|f| folder.join(f).display().to_string()), ..video(&folder, "Pilot", 5) }])).unwrap()[0]["missing"].clone();
        assert_eq!([Some("Pilot (dubbed).mp4"), Some("gone.mp4"), None].map(listed), [false, true, false]);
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
        assert_eq!(there(&data).iter().map(|v| v.project.as_str()).collect::<Vec<_>>(), ["B"]);
        let stranger = data.join("not-listed");
        std::fs::create_dir_all(&stranger).unwrap();
        assert!(forget(&data, &stranger.display().to_string()).is_err(), "a folder the list doesn't know");
        assert!(stranger.exists());
    }

    // Jakub, 17 Dec 22:14: "Ask if user wants to export again if he already did and that it's gonna override the previous export".
    #[test]
    fn exporting_again_replaces_the_last_export_once_the_new_one_is_done() {
        let data = std::env::temp_dir().join(format!("letsdubit-again-{}", now_ms()));
        let last = data.join("Space Pirates 2026-12-17");
        std::fs::create_dir_all(last.join("voices")).unwrap();
        std::fs::write(last.join("voices").join("1.wav"), b"x").unwrap();
        remember(&data, video(&last, "Space Pirates", 1)).unwrap();
        let known = replaced(&data, Some(&last.display().to_string()));
        assert_eq!(known.as_deref(), Some(last.as_path()));
        let draft = Draft::start(&data).unwrap();
        std::fs::write(draft.dir.join("new.mp4"), b"new").unwrap();
        assert!(last.join("voices").join("1.wav").exists(), "the last one stays while the new one is made (DUB-119)");
        assert_eq!(draft.finish("Space Pirates 2026-12-18", known.as_deref()).unwrap(), last, "the same folder");
        assert!(!last.join("voices").exists(), "the old files are gone");
        assert_eq!(std::fs::read(last.join("new.mp4")).unwrap(), b"new");
        remember(&data, video(&last, "Space Pirates", 2)).unwrap();
        assert_eq!(there(&data).iter().map(|v| v.dubbed_ms).collect::<Vec<_>>(), [2], "one entry, the new one's");
        // A folder the list doesn't know is never replaced: the export goes to a new one.
        let stranger = data.join("Mine");
        std::fs::create_dir_all(&stranger).unwrap();
        assert_eq!(replaced(&data, Some(&stranger.display().to_string())), None);
        assert_eq!(Draft::start(&data).unwrap().finish("Mine", None).unwrap(), data.join("Mine (2)"));
        assert!(stranger.exists());
        let mut left: Vec<_> = std::fs::read_dir(&data).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).collect();
        left.sort();
        assert_eq!(left, ["Mine", "Mine (2)", "Space Pirates 2026-12-17", "videos.json"]);
        let _ = std::fs::remove_dir_all(&data);
    }

    // DUB-119: "A failed Export again deletes the good video."
    #[test]
    fn an_export_that_fails_leaves_the_last_one_and_nothing_of_its_own() {
        let data = std::env::temp_dir().join(format!("letsdubit-failed-{}", now_ms()));
        let last = data.join("Pilot");
        std::fs::create_dir_all(&last).unwrap();
        std::fs::write(last.join("Pilot (dubbed).mp4"), b"good").unwrap();
        let draft = Draft::start(&data).unwrap();
        std::fs::write(draft.dir.join("half.mp4"), b"ha").unwrap();
        drop(draft);
        assert_eq!(std::fs::read(last.join("Pilot (dubbed).mp4")).unwrap(), b"good");
        assert_eq!(std::fs::read_dir(&data).unwrap().count(), 1);
        // One the app didn't live to finish goes with the next.
        std::fs::create_dir_all(data.join(".letsdubit-export")).unwrap();
        std::fs::write(data.join(".letsdubit-export").join("old.mp4"), b"x").unwrap();
        let draft = Draft::start(&data).unwrap();
        assert_eq!(std::fs::read_dir(&draft.dir).unwrap().count(), 0);
        drop(draft);
        let _ = std::fs::remove_dir_all(&data);
    }

    // DUB-127: "A game played alone is exported without the player's name."
    #[test]
    fn alone_everyone_is_played_by_the_host() {
        let [vela, muffin] = std::array::from_fn(|_| Id::new(&mut letsdubit_os_random::OsRandom));
        let cast = vec![(vela, Some("Ola".to_string())), (muffin, None)];
        let tmp = std::env::temp_dir().join(format!("letsdubit-plays-{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        let game = crate::Game::default();
        assert!(!plays(true, &game, "p"), "no game");
        *game.lock().unwrap() = Some(Arc::new(GameFolder::start(&tmp, &Id::new(&mut letsdubit_os_random::OsRandom), "p").unwrap()));
        assert!(!plays(false, &game, "p"), "played alone");
        assert!(plays(true, &game, "p") && !plays(true, &game, "other"));
        *game.lock().unwrap() = None;
        let _ = std::fs::remove_dir_all(&tmp);
        assert_eq!(player_of(&muffin, None, "Jakub").as_deref(), Some("Jakub"));
        assert_eq!([vela, muffin].map(|c| player_of(&c, Some(&cast), "Jakub")), [Some("Ola".to_string()), None]);
    }

    // DUB-127: "Changing Destination for one export also changes the Library folder in Settings."
    #[test]
    fn only_settings_changes_the_library_folder() {
        let source = include_str!("export.rs").split("mod tests").next().unwrap();
        assert_eq!(source.matches("export-folder.txt").count(), 2, "read by `folder`, written by `set_library`");
        assert!(source.split("fn set_library").nth(1).unwrap().contains(r#"write_whole(&data.join("export-folder.txt")"#));
    }

    // DUB-216: with the project's copy of the video gone, FFmpeg's own words came up.
    #[test]
    fn an_export_says_when_the_copy_of_the_video_is_missing() {
        let root = std::env::temp_dir().join(format!("letsdubit-no-copy-{}", now_ms()));
        let store = ProjectFolder::new(root.clone());
        let original = Path::new("video.mkv");
        std::fs::create_dir_all(store.folder_of("p")).unwrap();
        let missing = |dubbed, copied| has_video(&store, "p", original, dubbed, copied).err().map(|e| e.to_string());
        assert_eq!(missing(true, false).as_deref(), Some("@copy_missing"));
        assert_eq!(missing(false, true).as_deref(), Some("@copy_missing"));
        assert_eq!(missing(false, false), None, "only the sound or the subtitles need no video");
        std::fs::write(store.proxy_path("p"), b"v").unwrap();
        assert_eq!(missing(true, false), None);
        std::fs::write(store.folder_of("p").join(original), b"v").unwrap();
        assert_eq!(missing(true, true), None);
        std::fs::remove_dir_all(&root).unwrap();
    }

    // DUB-127: "An export that is cut off leaves half-made files."
    #[test]
    fn what_an_export_that_was_cut_off_left_is_cleaned_up_at_the_next_start() {
        let root = std::env::temp_dir().join(format!("letsdubit-cut-off-{}", now_ms()));
        let (data, library) = (root.join("data"), root.join("Library"));
        let last = library.join("Pilot");
        let names = || {
            let mut n: Vec<_> = std::fs::read_dir(&library).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).collect();
            n.sort();
            n
        };
        std::fs::create_dir_all(&data).unwrap();
        std::fs::create_dir_all(&last).unwrap();
        std::fs::write(last.join("Pilot (dubbed).mp4"), b"good").unwrap();
        // The app is gone: nothing is dropped.
        let cut_off = || {
            std::mem::forget(Underway::note(&data, &library, Some(&last)));
            let draft = Draft::start(&library).unwrap();
            std::fs::write(draft.dir.join("half.mp4"), b"ha").unwrap();
            std::mem::forget(draft);
        };
        cut_off();
        clean_up(&data);
        assert_eq!(names(), ["Pilot"]);
        assert_eq!(std::fs::read_dir(&data).unwrap().count(), 0, "and it's done once");
        // Between moving the last one aside and putting the new one in its place: the only whole one comes back.
        cut_off();
        std::fs::rename(&last, library.join(REPLACED)).unwrap();
        clean_up(&data);
        assert_eq!(names(), ["Pilot"]);
        assert_eq!(std::fs::read(last.join("Pilot (dubbed).mp4")).unwrap(), b"good");
        // After: the old one goes.
        std::mem::forget(Underway::note(&data, &library, Some(&last)));
        std::fs::create_dir_all(library.join(REPLACED)).unwrap();
        clean_up(&data);
        assert_eq!(names(), ["Pilot"]);
        // A disk that isn't there now is cleaned when it's back.
        cut_off();
        std::fs::rename(&library, root.join("away")).unwrap();
        clean_up(&data);
        std::fs::rename(root.join("away"), &library).unwrap();
        clean_up(&data);
        assert_eq!(names(), ["Pilot"]);
        // One that ended by itself leaves no note.
        drop(Underway::note(&data, &library, None));
        assert_eq!(std::fs::read_dir(&data).unwrap().count(), 0);
        let _ = std::fs::remove_dir_all(&root);
    }

    // DUB-119: "A second export of the same game can spoil the video."
    /// Finding 134: "Export has no Stop."
    #[test]
    fn a_stopped_export_leaves_the_last_one_and_nothing_of_its_own() {
        let root = std::env::temp_dir().join(format!("letsdubit-export-stop-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let (data, library, last) = (root.join("data"), root.join("Library"), root.join("Library").join("Pirates"));
        std::fs::create_dir_all(&data).unwrap();
        std::fs::create_dir_all(&last).unwrap();
        std::fs::write(last.join("dubbed.mp4"), "last").unwrap();
        let stop = std::cell::Cell::new(false);
        // Pressed while its files are written, the last moment it can be.
        let work = |draft: &Path| { stop.set(true); std::fs::write(draft.join("dubbed.mp4"), "half") };
        let go_on = || if stop.get() { Err(std::io::ErrorKind::Interrupted.into()) } else { Ok(()) };
        for replaces in [Some(last.as_path()), None] {
            stop.set(false);
            let e = make(&data, &library, "Pirates 2", replaces, work, go_on).unwrap_err();
            assert_eq!(e.kind(), std::io::ErrorKind::Interrupted);
            let there: Vec<_> = std::fs::read_dir(&library).unwrap().flatten().map(|e| e.file_name()).collect();
            assert_eq!(there, ["Pirates"]);
            assert_eq!(std::fs::read_to_string(last.join("dubbed.mp4")).unwrap(), "last");
            assert!(!underway_file(&data).exists());
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_second_export_is_refused_while_one_runs() {
        let one = Exporting::begin().unwrap();
        assert_eq!(Exporting::begin().err(), Some("@export_busy".to_string()));
        drop(one);
        assert!(Exporting::begin().is_ok());
    }

    // DUB-119: "Exporting a big video can run out of memory": the players' zip is a file, and goes when it's not needed.
    #[test]
    fn the_players_zip_is_a_file_in_the_games_folder() {
        let root = std::env::temp_dir().join(format!("letsdubit-zipped-{}", now_ms()));
        let export = root.join("Pilot");
        std::fs::create_dir_all(&export).unwrap();
        std::fs::write(export.join("Pilot (dubbed).mp4"), vec![7u8; 600_000]).unwrap();
        let game = game(&root);
        let folder = game.folder().to_path_buf();
        let sent = || std::fs::read_dir(&folder).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().starts_with("sent-")).count();
        let (zip, name) = zip_folder(&export, game.clone()).unwrap();
        assert_eq!((name.as_str(), zip.count(), sent()), ("Pilot.zip", 3, 1));
        drop(game);
        let bytes: Vec<u8> = (0..zip.count()).flat_map(|i| zip.piece(1, i).unwrap().data).collect();
        assert_eq!(letsdubit_core::zip::unzip(&bytes).unwrap(), [("Pilot/Pilot (dubbed).mp4".to_string(), vec![7u8; 600_000])]);
        drop(zip);
        assert!(!folder.exists(), "the game's folder goes with the last thing that needs it");
        let _ = std::fs::remove_dir_all(&root);
    }

    // DUB-119: "Exporting right after End recording leaves out takes that are still on their way."
    #[test]
    fn an_export_waits_for_the_last_takes() {
        use letsdubit_core::session::Session;
        use letsdubit_core::ports::Codec;
        use letsdubit_protocol::{Device, Payload, RelayFrame};
        let rt = tokio::runtime::Builder::new_current_thread().enable_time().build().unwrap();
        rt.block_on(async {
            let mut s = Host::new("me".into(), "ws://x".into(), "Jakub".into(), letsdubit_codec_json::JsonCodec);
            s.host();
            s.frame(RelayFrame::LobbyCreated { code: "KXR428".into(), host_token: "t".into() });
            s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
            s.start_recording();
            let (host, mut cmds) = letsdubit_runtime::channel::<Host>();
            host.act(|h| h.stop_recording());
            let session = tokio::spawn(async move {
                while let Some(letsdubit_runtime::Cmd::Do(f)) = cmds.recv().await {
                    f(&mut s);
                }
            });
            let waiting = tokio::spawn({ let host = host.clone(); async move { last_takes(&host, || true).await } });
            tokio::time::sleep(Duration::from_millis(300)).await;
            assert!(!waiting.is_finished(), "Ola's takes may still be on their way");
            let sent = Payload::Message(letsdubit_codec_json::JsonCodec.encode(&letsdubit_core::game::GameMessage::TakesSent)).encode();
            host.act(move |h| h.frame(RelayFrame::Deliver { from: 1, payload: sent }));
            tokio::time::timeout(Duration::from_secs(2), waiting).await.expect("they're in").unwrap();
            drop(host);
            session.await.unwrap();
        });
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
        assert_eq!(there(&data).iter().map(|v| v.project.as_str()).collect::<Vec<_>>(), ["Muffin", "Pilot"]);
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
        assert_eq!(there(&data)[0].project, "Pilot, take two");
        assert!(a.is_dir(), "the folder keeps its name");
        assert!(rename_video(&data, &a.display().to_string(), "  ").is_err(), "a name is needed");
        assert!(rename_video(&data, "C:\\nowhere", "X").is_err());
    }

    /// DUB-217 (B112): Export again put the project's name back.
    #[test]
    fn a_video_exported_again_keeps_the_name_it_was_given() {
        let data = std::env::temp_dir().join(format!("letsdubit-named-{}", now_ms()));
        let (a, b) = (data.join("a"), data.join("b"));
        for dir in [&a, &b] {
            std::fs::create_dir_all(dir).unwrap();
            remember(&data, video(dir, "Pilot", 1)).unwrap();
        }
        rename_video(&data, &a.display().to_string(), "For Ola").unwrap();
        for at in [2, 3] {
            remember(&data, video(&a, "Pilot", at)).unwrap();
            assert_eq!((there(&data)[0].project.as_str(), there(&data)[0].dubbed_ms), ("For Ola", at));
        }
        // One nobody named goes by its project's name.
        remember(&data, video(&b, "Pilot 2", 4)).unwrap();
        assert_eq!(there(&data)[0].project, "Pilot 2");
        let _ = std::fs::remove_dir_all(data);
    }

    /// DUB-217 (B115): with one file in use, Windows deleted the others, and a video without its parts stayed in the list.
    #[test]
    fn a_video_that_cant_be_deleted_stays_whole() {
        let data = std::env::temp_dir().join(format!("letsdubit-in-use-{}", now_ms()));
        let a = data.join("a");
        std::fs::create_dir_all(a.join("voices")).unwrap();
        std::fs::write(a.join("voices").join("1.wav"), b"x").unwrap();
        remember(&data, video(&a, "Pilot", 1)).unwrap();
        let in_use = |_: &Path, _: &Path| Err(std::io::ErrorKind::PermissionDenied.into());
        assert!(forget_with(&data, &a.display().to_string(), &in_use).is_err());
        assert!(a.join("voices").join("1.wav").is_file());
        assert_eq!(there(&data).len(), 1);
        // What another one left goes with the next that is deleted.
        std::fs::create_dir_all(data.join(DELETED)).unwrap();
        forget(&data, &a.display().to_string()).unwrap();
        assert!(there(&data).is_empty());
        assert!(std::fs::read_dir(&data).unwrap().flatten().all(|e| !e.path().is_dir()), "nothing is left aside");
        let _ = std::fs::remove_dir_all(data);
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

    /// One whose folder is gone stays too, as Moved or deleted (DUB-222, U78).
    #[test]
    fn exports_are_listed_newest_first() {
        let data = std::env::temp_dir().join(format!("letsdubit-videos-{}", now_ms()));
        let (a, b, gone) = (data.join("a"), data.join("b"), data.join("gone"));
        std::fs::create_dir_all(&a).unwrap();
        std::fs::create_dir_all(&b).unwrap();
        assert!(there(&data).is_empty(), "nothing exported yet");
        remember(&data, video(&a, "Pilot", 1)).unwrap();
        remember(&data, video(&gone, "Gone", 3)).unwrap();
        remember(&data, video(&b, "Muffin", 2)).unwrap();
        let names: Vec<String> = there(&data).into_iter().map(|v| v.project).collect();
        assert_eq!(names, vec!["Gone", "Muffin", "Pilot"]);
        let _ = std::fs::remove_dir_all(&data);
    }
}
