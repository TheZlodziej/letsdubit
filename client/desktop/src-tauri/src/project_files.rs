//! Project files (DUB-52): Export project and Import project, and `.dubit` files the system
//! opens the app with.

use crate::dto::ProjectDto;
use crate::export::SavedDto;
use crate::party_links::is_party_link;
use crate::AppState;
use letsdubit_project_folder::ProjectFolder;
use letsdubit_core::ports::ProjectStore;
use letsdubit_core::reason::{reason, why};
use letsdubit_core::project_file::{export_project, file_name, import_project, ProjectFileError, EXTENSION};
use letsdubit_os_random::OsRandom;
use letsdubit_system_clock::SystemClock;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

/// Project files the app was opened with that Projects hasn't imported yet.
#[derive(Default)]
pub struct Opened(Mutex<Vec<String>>);

/// The `.dubit` files among the app's arguments (Windows and Linux pass an opened file so).
pub fn project_files_in(args: impl IntoIterator<Item = String>) -> Vec<String> {
    args.into_iter().map(|a| from_file_url(&a).unwrap_or(a)).filter(|a| !is_party_link(a) && Path::new(a).extension().is_some_and(|e| e.eq_ignore_ascii_case(EXTENSION))).collect()
}

/// The path in file:///home/j/Space%20Pirates.dubit: file managers on Linux pass files so to an app that opens links too (DUB-201).
fn from_file_url(arg: &str) -> Option<String> {
    let url = arg.starts_with("file://").then(|| tauri::Url::parse(arg).ok())??;
    Some(url.to_file_path().ok()?.display().to_string())
}

/// Keeps files to import and tells Projects (macOS hands them to the running app).
pub fn open(app: &AppHandle, paths: Vec<String>) {
    if paths.is_empty() {
        return;
    }
    app.state::<Opened>().0.lock().unwrap().extend(paths);
    let _ = app.emit("project-file", ());
}

/// The project files opened since Projects last asked; each is given once.
#[tauri::command]
pub fn projects_opened(opened: State<Opened>) -> Vec<String> {
    std::mem::take(&mut *opened.0.lock().unwrap())
}

/// The name Export project's save dialog fills in.
#[tauri::command]
pub fn project_file_name(name: String) -> String {
    file_name(&name)
}

fn message(e: ProjectFileError) -> String {
    match e {
        ProjectFileError::Gone => "@project_gone".into(),
        ProjectFileError::NotReady => "@not_ready".into(),
        ProjectFileError::NotAProjectFile => "@not_project_file".into(),
        ProjectFileError::AlreadyThere(name) => reason("already_there", &[("name", &name)]),
        ProjectFileError::Io(e) => why(e),
    }
}

/// `path` with the ending of project files.
fn with_ending(path: &str) -> PathBuf {
    let mut to = PathBuf::from(path);
    if !to.extension().is_some_and(|e| e.eq_ignore_ascii_case(EXTENSION)) {
        to.as_mut_os_string().push(format!(".{EXTENSION}"));
    }
    to
}

/// The file Export project would replace, when the save dialog hasn't asked about it: on Linux it gives a name typed
/// without its ending as it is (DUB-217).
#[tauri::command]
pub fn project_file_there(path: String) -> Option<String> {
    let to = with_ending(&path);
    (to != Path::new(&path) && to.exists()).then(|| to.display().to_string())
}

/// Writes the project to `path` as a project file; gives the path it was saved to.
#[tauri::command]
pub async fn project_export(state: State<'_, AppState>, id: String, path: String) -> Result<String, String> {
    let to = with_ending(&path);
    let store = state.store();
    tauri::async_runtime::spawn_blocking(move || {
        crate::export::playable(&store, &id)?;
        export_project(&store, &store, &id, &to).map(|_| to.display().to_string()).map_err(message)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// An import: the new project, or the name of the one already in Projects (nothing imported).
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportDto {
    #[serde(skip_serializing_if = "Option::is_none")]
    project: Option<ProjectDto>,
    #[serde(skip_serializing_if = "Option::is_none")]
    already_there: Option<String>,
}

/// Makes a new project from the project file at `path`. Unless `again`, a project that is
/// already in Projects comes back as `alreadyThere`, for the UI to ask.
#[tauri::command]
pub async fn project_import(app: AppHandle, state: State<'_, AppState>, path: String, again: Option<bool>) -> Result<ImportDto, String> {
    let store = state.store();
    tauri::async_runtime::spawn_blocking(move || {
        let p = match import_project(&store, &store, &SystemClock, &mut OsRandom, Path::new(&path), again.unwrap_or(false)) {
            Ok(p) => p,
            Err(ProjectFileError::AlreadyThere(name)) => return Ok(ImportDto { project: None, already_there: Some(name) }),
            Err(e) => return Err(message(e)),
        };
        let row = crate::project_row(&store, &p);
        // Projects may have been left and opened again meanwhile (DUB-222).
        let _ = app.emit("project", row.clone());
        Ok(ImportDto { project: Some(row), already_there: None })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Players can (`on`) or can't save the party's project (DUB-55). Allowing it packs the project as a project file
/// once, for the host to send to whoever asks.
#[tauri::command]
pub async fn host_project_offer(state: State<'_, AppState>, on: bool) -> Result<(), String> {
    if !on {
        state.host.act(|h| h.withdraw_project());
        return Ok(());
    }
    // Result's: the host may have picked another for the next game (DUB-213).
    let played = state.game.lock().unwrap().as_ref().map(|g| g.project().to_string()).filter(|_| !state.party_cast.lock().unwrap().is_empty());
    let id = played.or_else(|| state.party_project.lock().unwrap().clone()).ok_or("@no_project_picked")?;
    let (store, tmp) = (state.store(), state.data.join("party-project.dubit"));
    let (file, name) = tauri::async_runtime::spawn_blocking(move || {
        let name = store.get(&id).map_err(ProjectFileError::Io)?.map(|p| file_name(&p.name)).ok_or(ProjectFileError::Gone)?;
        export_project(&store, &store, &id, &tmp)?;
        let file = std::fs::read(&tmp).map_err(ProjectFileError::Io);
        let _ = std::fs::remove_file(&tmp);
        Ok((file?, name))
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(message)?;
    state.host.act(move |h| h.offer_project(file, name));
    Ok(())
}

/// The party's project file the host sent (DUB-55), added to Projects (Jakub, 21 Dec 19:07: "it's available in
/// corresponding tabs"). One already there stays as it is and is named.
#[tauri::command]
pub async fn player_project_save(state: State<'_, AppState>) -> Result<SavedDto, String> {
    let from = std::fs::read_dir(state.data.join("result").join("project")).ok().and_then(|d| d.flatten().map(|e| e.path()).find(|p| p.is_file())).ok_or("@nothing_to_save")?;
    let store = state.store();
    let saved = tauri::async_runtime::spawn_blocking(move || into_projects(&store, &from)).await.map_err(|e| e.to_string())??;
    state.player.act(|s| s.project_downloaded());
    Ok(saved)
}

fn into_projects(store: &ProjectFolder, from: &Path) -> Result<SavedDto, String> {
    match import_project(store, store, &SystemClock, &mut OsRandom, from, false) {
        Ok(p) => Ok(SavedDto { path: store.folder_of(&p.id).display().to_string(), name: p.name, tab: "Projects", already: false }),
        Err(ProjectFileError::AlreadyThere(name)) => Ok(SavedDto { path: store.root().display().to_string(), name, tab: "Projects", already: true }),
        Err(e) => Err(message(e)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// DUB-217 (B107): on Linux "Pilot" typed over an existing Pilot.dubit replaced it without asking.
    #[test]
    fn a_name_without_its_ending_says_which_file_it_would_replace() {
        let d = std::env::temp_dir().join(format!("letsdubit-ending-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let (typed, file) = (d.join("Pilot v1.2").display().to_string(), d.join("Pilot v1.2.dubit").display().to_string());
        assert_eq!(project_file_there(typed.clone()), None, "nothing there");
        std::fs::write(&file, b"mine").unwrap();
        assert_eq!(project_file_there(typed), Some(file.clone()));
        assert_eq!(project_file_there(file), None, "the dialog asked about that one");
        let _ = std::fs::remove_dir_all(d);
    }

    // DUB-66, Jakub, 21 Dec 19:07: the party's project is "available in corresponding tabs": in Projects.
    #[test]
    fn a_players_project_goes_into_projects_once() {
        let root = std::env::temp_dir().join(format!("letsdubit-into-projects-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let host = ProjectFolder::new(root.join("host"));
        let dir = host.folder_of("a");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("original.mp4"), b"mp4").unwrap();
        let p = letsdubit_core::project::Project {
            id: "a".into(), name: "Pilot".into(), source: dir.join("original.mp4"), video: dir.join("original.mp4"), length_ms: Some(1000), edited_ms: 1,
            state: letsdubit_core::project::ProjectState::Ready, link: None, clip: None, origin: None, muted: vec![], find: None,
        };
        host.save(&p).unwrap();
        let file = root.join("Pilot.dubit");
        export_project(&host, &host, "a", &file).unwrap();
        let player = ProjectFolder::new(root.join("player"));
        let saved = into_projects(&player, &file).unwrap();
        assert_eq!((saved.name.as_str(), saved.tab, saved.already), ("Pilot", "Projects", false));
        assert_eq!(player.list().unwrap().iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["Pilot"]);
        assert!(Path::new(&saved.path).starts_with(player.root()));
        let again = into_projects(&player, &file).unwrap();
        assert_eq!((again.name.as_str(), again.already), ("Pilot", true));
        assert_eq!(player.list().unwrap().len(), 1);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    #[cfg(unix)]
    fn a_file_passed_as_a_url_is_opened_by_its_path() {
        assert_eq!(project_files_in(["file:///home/j/Zo%C3%AB%20one.dubit".to_string()]), ["/home/j/Zoë one.dubit"]);
        assert!(project_files_in(["file:///home/j/x.mp4".to_string()]).is_empty());
    }

    #[test]
    fn only_project_files_among_the_arguments_are_opened() {
        let args = ["C:\\Program Files\\Let's dub it\\letsdubit.exe", "C:\\Users\\j\\Space Pirates.dubit", "--flag", "/home/j/x.DUBIT", "/home/j/x.mp4", "letsdubit://join/x.dubit"].map(String::from);
        assert_eq!(project_files_in(args.into_iter().skip(1)), ["C:\\Users\\j\\Space Pirates.dubit", "/home/j/x.DUBIT"]);
    }
}
