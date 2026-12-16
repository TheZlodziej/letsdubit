//! Export (DUB-13): the dubbed video, subtitles, voices and the original, in one folder.

use super::{ffmpeg, AppState};
use letsdubit_core::export::{file_name, folder_name, plan, srt, vtt, Plan};
use letsdubit_core::game::Part;
use letsdubit_core::ports::{Media, ProjectStore, TakeStore};
use letsdubit_core::script::Script;
use letsdubit_project_folder::ProjectFolder;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

/// Who plays each character of the party, by character id (kept by the lobby).
pub type Cast = Arc<Mutex<Vec<(String, Part)>>>;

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
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Options {
    video: bool,
    subtitles: bool,
    voices: bool,
    original: bool,
    duck_db: f32,
    folder: String,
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
}

fn job(state: &AppState, id: &str) -> Result<Job, String> {
    let store = state.store();
    let project = store.list().map_err(|e| e.to_string())?.into_iter().find(|p| p.id == id).ok_or("The project is gone")?;
    let script = store.load_script(id).map_err(|e| e.to_string())?;
    let takes = store.load_takes(id).map_err(|e| e.to_string())?;
    let host = state.profiles_name();
    let cast = state.party_cast.lock().unwrap().clone();
    let party = state.party_project.lock().unwrap().as_deref() == Some(id);
    let who = |ch: &str| -> Option<String> {
        if !party {
            return Some(host.clone());
        }
        match cast.iter().find(|(c, _)| c == ch).map(|(_, p)| p) {
            Some(Part::Player(name)) => Some(name.clone()),
            Some(Part::Host) => Some(host.clone()),
            _ => None,
        }
    };
    let plan = plan(&script, &takes, &who);
    Ok(Job { project, script, plan, store })
}

#[tauri::command]
pub fn export_info(app: AppHandle, state: State<AppState>, project: String) -> Result<Info, String> {
    let j = job(&state, &project)?;
    let mut voices: Vec<String> = Vec::new();
    for t in &j.plan.takes {
        if !voices.contains(&t.dir) {
            voices.push(t.dir.clone());
        }
    }
    let voice_bytes = j.plan.takes.iter().filter_map(|t| j.store.take_path(&project, &t.line).ok()).map(|p| size(&p)).sum();
    Ok(Info {
        folder: folder(&app, &state.data),
        name: folder_name(&j.project.name, now_ms()),
        project: file_name(&j.project.name),
        voices,
        original_lines: j.plan.original_lines,
        sizes: Sizes {
            video: size(&j.store.proxy_path(&project)),
            subtitles: (srt(&j.script).len() + vtt(&j.script).len()) as u64,
            voices: voice_bytes,
            original: size(&j.store.folder_of(&project).join(&j.project.video)),
        },
    })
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

fn run(app: &AppHandle, j: Job, id: &str, o: &Options) -> std::io::Result<PathBuf> {
    let dir = fresh(Path::new(&o.folder), &folder_name(&j.project.name, now_ms()));
    std::fs::create_dir_all(&dir)?;
    let name = file_name(&j.project.name);
    let progress = |p: u8| {
        let _ = app.emit("export", p);
    };
    if o.video {
        let takes: Vec<(PathBuf, u64)> = j.plan.takes.iter().map(|t| j.store.take_path(id, &t.line).map(|p| (p, t.at_ms))).collect::<Result<_, _>>()?;
        let gain = -o.duck_db.abs();
        ffmpeg().mix(&j.store.proxy_path(id), &takes, &j.plan.ducks, gain, &dir.join(format!("{name} (dubbed).mp4")), &mut |p| progress(p))?;
    }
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
            std::fs::copy(j.store.take_path(id, &t.line)?, to.join(&t.file))?;
        }
    }
    let lines: Vec<_> = j
        .script
        .lines
        .iter()
        .map(|l| {
            let t = j.plan.takes.iter().find(|t| t.line == l.id);
            serde_json::json!({
                "id": l.id, "character": l.character, "startMs": l.start_ms, "endMs": l.end_ms, "text": l.text,
                "voice": t.map(|t| format!("voices/{}/{}", t.dir, t.file)), "atMs": t.map(|t| t.at_ms),
            })
        })
        .collect();
    let about = serde_json::json!({
        "version": 1,
        "project": j.project.name,
        "exportedMs": now_ms(),
        "characters": j.script.characters.iter().map(|c| serde_json::json!({ "id": c.id, "name": c.name, "colour": c.colour })).collect::<Vec<_>>(),
        "lines": lines,
        "originalVoiceDb": -o.duck_db.abs(),
    });
    std::fs::write(dir.join("letsdubit.json"), serde_json::to_vec_pretty(&about)?)?;
    progress(100);
    Ok(dir)
}

#[tauri::command]
pub async fn export_run(app: AppHandle, state: State<'_, AppState>, project: String, options: Options) -> Result<String, String> {
    if !(options.video || options.subtitles || options.voices || options.original) {
        return Err("Include something first".into());
    }
    let j = job(&state, &project)?;
    let _ = std::fs::write(state.data.join("export-folder.txt"), &options.folder);
    let a = app.clone();
    let name = file_name(&j.project.name);
    let srt_text = srt(&j.script);
    let vtt_text = vtt(&j.script);
    let id = project.clone();
    let video = options.video;
    let dir = tauri::async_runtime::spawn_blocking(move || run(&a, j, &id, &options))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("Couldn't export: {e}"))?;
    if video {
        // The subtitles go along even when they weren't exported.
        let (s, v) = (srt_text, vtt_text);
        if state.party_project.lock().unwrap().as_deref() == Some(project.as_str()) {
            if let Ok(bytes) = std::fs::read(dir.join(format!("{name} (dubbed).mp4"))) {
                state.host.act(move |h| h.share_result(bytes, s, v));
            }
        }
    }
    Ok(dir.display().to_string())
}

#[tauri::command]
pub fn export_show(path: String) -> Result<(), String> {
    letsdubit_project_folder::reveal(Path::new(&path)).map_err(|e| format!("Can't show the folder: {e}"))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultFiles {
    video: String,
    subtitles: String,
    sizes: ResultSizes,
}

#[derive(Serialize)]
pub struct ResultSizes {
    video: u64,
    subtitles: u64,
}

/// The dubbed video the host sent, once it is all in (DUB-14).
#[tauri::command]
pub fn player_result(state: State<AppState>) -> Option<ResultFiles> {
    let dir = state.data.join("result");
    let video = dir.join("dubbed.mp4");
    video.exists().then(|| ResultFiles {
        video: video.display().to_string(),
        subtitles: dir.join("dubbed.vtt").display().to_string(),
        sizes: ResultSizes { video: size(&video), subtitles: size(&dir.join("dubbed.srt")) },
    })
}

/// A copy of the dubbed video or its subtitles in the export folder; answers with the file.
#[tauri::command]
pub fn player_result_save(app: AppHandle, state: State<AppState>, what: String) -> Result<String, String> {
    let (from, ext) = match what.as_str() {
        "video" => ("dubbed.mp4", "mp4"),
        "subtitles" => ("dubbed.srt", "srt"),
        _ => return Err("Nothing to save".into()),
    };
    let to_dir = PathBuf::from(folder(&app, &state.data));
    std::fs::create_dir_all(&to_dir).map_err(|e| format!("Couldn't save: {e}"))?;
    let base = folder_name("Dubbed", now_ms());
    let mut to = to_dir.join(format!("{base}.{ext}"));
    let mut n = 2;
    while to.exists() {
        to = to_dir.join(format!("{base} ({n}).{ext}"));
        n += 1;
    }
    std::fs::copy(state.data.join("result").join(from), &to).map_err(|e| format!("Couldn't save: {e}"))?;
    Ok(to.display().to_string())
}
