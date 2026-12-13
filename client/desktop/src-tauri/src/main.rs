//! Desktop composition root: picks the adapters (profile file, OS random,
//! WebSocket relay) and answers the UI's ports through Tauri commands.

// Hide the extra console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod dto;
mod host_driver;

use dto::{DraftDto, LobbyDto, ProfileDto};
use dubparty_core::host::{LobbyView, Status};
use dubparty_core::ports::ProfileStore;
use dubparty_core::profile::{save_profile, SaveError};
use dubparty_os_random::OsRandom;
use dubparty_profile_file::ProfileFile;
use dubparty_relay_ws::WsConnector;
use host_driver::Cmd;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Emitter, Manager, RunEvent, State};
use tokio::sync::{mpsc, oneshot};

struct AppState {
    profiles: ProfileFile,
    host: mpsc::UnboundedSender<Cmd>,
    lobby: std::sync::Arc<Mutex<LobbyView>>,
}

#[tauri::command]
fn profile_load(state: State<AppState>) -> Result<Option<ProfileDto>, String> {
    state.profiles.load().map(|p| p.map(ProfileDto::from)).map_err(|e| e.to_string())
}

#[tauri::command]
fn profile_save(state: State<AppState>, draft: DraftDto) -> Result<ProfileDto, String> {
    match save_profile(&state.profiles, &mut OsRandom, &draft.name, &draft.relay_url, dto::theme_from(&draft.theme)) {
        Ok(p) => Ok(p.into()),
        Err(SaveError::Invalid(e)) => Err(format!("{e:?}")),
        Err(SaveError::Io(e)) => Err(format!("Can't save your settings: {e}")),
    }
}

#[tauri::command]
fn host_start(state: State<AppState>) -> Result<(), String> {
    let profile = state.profiles.load().map_err(|e| e.to_string())?.ok_or("Set up a profile first")?;
    state
        .host
        .send(Cmd::Start { relay_url: profile.relay_url, install_id: profile.install_id })
        .map_err(|_| "The host task stopped".to_string())
}

#[tauri::command]
fn host_view(state: State<AppState>) -> LobbyDto {
    state.lobby.lock().unwrap().clone().into()
}

fn main() {
    let app = tauri::Builder::default()
        .setup(|app| {
            let data = app.path().app_data_dir()?;
            let (tx, rx) = mpsc::unbounded_channel();
            let lobby = std::sync::Arc::new(Mutex::new(LobbyView { status: Status::Idle, code: None, join_link: None, players: vec![] }));
            let handle = app.handle().clone();
            let shared = lobby.clone();
            tauri::async_runtime::spawn(host_driver::run(WsConnector, rx, move |view: LobbyView| {
                *shared.lock().unwrap() = view.clone();
                let _ = handle.emit("lobby", LobbyDto::from(view));
            }));
            app.manage(AppState { profiles: ProfileFile::in_folder(data), host: tx, lobby });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![profile_load, profile_save, host_start, host_view])
        .build(tauri::generate_context!())
        .expect("failed to start DubParty");

    app.run(|app, event| {
        if let RunEvent::Exit = event {
            // Closing the app ends the party: tell the relay, but never hang on it.
            let state = app.state::<AppState>();
            let (done, wait) = oneshot::channel();
            if state.host.send(Cmd::Leave(done)).is_ok() {
                let _ = tauri::async_runtime::block_on(async { tokio::time::timeout(Duration::from_secs(2), wait).await });
            }
        }
    });
}
