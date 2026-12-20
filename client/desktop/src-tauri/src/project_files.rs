//! Project files (DUB-52): Export project and Import project, and `.dubit` files the system
//! opens the app with.

use crate::dto::ProjectDto;
use crate::AppState;
use letsdubit_core::ports::ProjectStore;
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
    args.into_iter().filter(|a| Path::new(a).extension().is_some_and(|e| e.eq_ignore_ascii_case(EXTENSION))).collect()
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
        ProjectFileError::Gone => "That project is gone".into(),
        ProjectFileError::NotReady => "Export it once its lines are found".into(),
        ProjectFileError::NotAProjectFile => "That isn\u{2019}t a Let\u{2019}s dub it! project file".into(),
        ProjectFileError::Io(e) => e.to_string(),
    }
}

/// Writes the project to `path` as a project file; gives the path it was saved to.
#[tauri::command]
pub async fn project_export(state: State<'_, AppState>, id: String, path: String) -> Result<String, String> {
    let mut to = PathBuf::from(&path);
    if !to.extension().is_some_and(|e| e.eq_ignore_ascii_case(EXTENSION)) {
        to.as_mut_os_string().push(format!(".{EXTENSION}"));
    }
    let store = state.store();
    tauri::async_runtime::spawn_blocking(move || export_project(&store, &store, &id, &to).map(|_| to.display().to_string()))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| match e {
            ProjectFileError::Io(e) => format!("Can't export the project: {e}"),
            e => message(e),
        })
}

/// Makes a new project from the project file at `path`.
#[tauri::command]
pub async fn project_import(state: State<'_, AppState>, path: String) -> Result<ProjectDto, String> {
    let store = state.store();
    tauri::async_runtime::spawn_blocking(move || {
        let p = import_project(&store, &store, &SystemClock, &mut OsRandom, Path::new(&path)).map_err(|e| match e {
            ProjectFileError::Io(e) => format!("Can't import the project: {e}"),
            e => message(e),
        })?;
        Ok(store.load_script(&p.id).map(|s| ProjectDto::new(&p, None).with_counts(&s)).unwrap_or_else(|_| ProjectDto::new(&p, None)))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_project_files_among_the_arguments_are_opened() {
        let args = ["C:\\Program Files\\Let's dub it\\letsdubit.exe", "C:\\Users\\j\\Space Pirates.dubit", "--flag", "/home/j/x.DUBIT", "/home/j/x.mp4"].map(String::from);
        assert_eq!(project_files_in(args.into_iter().skip(1)), ["C:\\Users\\j\\Space Pirates.dubit", "/home/j/x.DUBIT"]);
    }
}
