//! Desktop composition root: picks the adapters (profile file, OS random,
//! WebSocket relay, JSON codec) and answers the UI's ports through Tauri commands.

// Hide the extra console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod dto;

use dto::{DraftDto, ProfileDto};
use dubparty_codec_json::views::{LobbyJson, PlayerJson};
use dubparty_codec_json::JsonCodec;
use dubparty_core::host::HostSession;
use dubparty_core::player::PlayerSession;
use dubparty_core::ports::ProfileStore;
use dubparty_core::profile::{new_computer_id, save_profile, Profile, SaveError};
use dubparty_core::session::Session;
use dubparty_os_random::OsRandom;
use dubparty_profile_file::ProfileFile;
use dubparty_protocol::Device;
use dubparty_relay_ws::WsConnector;
use dubparty_runtime::{channel, run, Handle};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};

type Host = HostSession<JsonCodec>;
type Player = PlayerSession<JsonCodec>;

struct AppState {
    profiles: ProfileFile,
    host: Handle<Host>,
    lobby: Arc<Mutex<LobbyJson>>,
    player: Handle<Player>,
    player_view: Arc<Mutex<PlayerJson>>,
}

/// Copy browser link's default base, set when building the app
/// (DUBPARTY_WEB_URL); Settings can change it. Debug builds default to the
/// local web client; a release built without it links to the relay's server
/// when the relay sits under /relay.
const WEB_URL: &str = match option_env!("DUBPARTY_WEB_URL") {
    Some(url) => url,
    None if cfg!(debug_assertions) => "http://localhost:8080",
    None => "",
};

/// The profile with the build's link base filled in when none was saved.
fn with_default_web(mut p: Profile) -> Profile {
    if p.web_url.is_empty() {
        p.web_url = WEB_URL.trim_end_matches('/').into();
    }
    p
}

#[tauri::command]
fn profile_load(state: State<AppState>) -> Result<Option<ProfileDto>, String> {
    state.profiles.load().map(|p| p.map(|p| with_default_web(p).into())).map_err(|e| e.to_string())
}

#[tauri::command]
fn profile_save(state: State<AppState>, draft: DraftDto) -> Result<ProfileDto, String> {
    match save_profile(&state.profiles, &mut OsRandom, &draft.name, &draft.relay_url, &draft.web_url, dto::theme_from(&draft.theme)) {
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
        Err(SaveError::Io(e)) => Err(format!("Can't save your settings: {e}")),
    }
}

#[tauri::command]
fn profile_new_id(state: State<AppState>) -> Result<ProfileDto, String> {
    match new_computer_id(&state.profiles, &mut OsRandom) {
        Ok(p) => Ok(with_default_web(p).into()),
        Err(SaveError::Invalid(e)) => Err(format!("{e:?}")),
        Err(SaveError::Io(e)) => Err(format!("Can't save your settings: {e}")),
    }
}

#[tauri::command]
fn host_start(state: State<AppState>) -> Result<(), String> {
    let p = with_default_web(state.profiles.load().map_err(|e| e.to_string())?.ok_or("Set up a profile first")?);
    state.host.act(move |s| {
        let mut fresh = HostSession::new(p.install_id, p.relay_url, p.name, JsonCodec).with_web_url(p.web_url);
        let fx = fresh.host();
        // Only start over when no party is running; host() is a no-op otherwise.
        if !fx.is_empty() {
            *s = fresh;
        }
        fx
    });
    Ok(())
}

#[tauri::command]
fn host_remove(state: State<AppState>, peer: u32) {
    state.host.act(move |s| s.remove(peer));
}

#[tauri::command]
fn host_view(state: State<AppState>) -> LobbyJson {
    state.lobby.lock().unwrap().clone()
}

#[tauri::command]
fn player_join(state: State<AppState>, code: String, name: String) -> Result<(), String> {
    let p = state.profiles.load().map_err(|e| e.to_string())?.ok_or("Set up a profile first")?;
    state.player.act(move |s| s.start(p.relay_url, code, name));
    Ok(())
}

#[tauri::command]
async fn player_leave(state: State<'_, AppState>) -> Result<(), String> {
    state.player.leave(Duration::from_secs(2)).await;
    Ok(())
}

#[tauri::command]
fn player_mic(state: State<AppState>, ready: bool) {
    state.player.act(move |s| s.set_mic_ready(ready));
}

#[tauri::command]
fn player_view(state: State<AppState>) -> PlayerJson {
    state.player_view.lock().unwrap().clone()
}

/// Runs a session; keeps its latest view for `*_view` and emits it as `event`.
fn spawn<S: Session + Send + 'static, V: serde::Serialize + Clone + Send + 'static>(
    app: &AppHandle,
    session: S,
    event: &'static str,
    view: impl Fn(&S) -> V + Send + 'static,
) -> (Handle<S>, Arc<Mutex<V>>) {
    let shared = Arc::new(Mutex::new(view(&session)));
    let (handle, cmds) = channel();
    let (app, keep) = (app.clone(), shared.clone());
    tauri::async_runtime::spawn(run(WsConnector, session, cmds, move |s: &S| {
        let v = view(s);
        *keep.lock().unwrap() = v.clone();
        let _ = app.emit(event, v);
    }));
    (handle, shared)
}

fn main() {
    let app = tauri::Builder::default()
        .setup(|app| {
            // DUBPARTY_DATA_DIR keeps test runs away from your own profile.
            let data = match std::env::var_os("DUBPARTY_DATA_DIR") {
                Some(dir) => dir.into(),
                None => app.path().app_data_dir()?,
            };
            let idle_host = HostSession::new(String::new(), String::new(), String::new(), JsonCodec);
            let (host, lobby) = spawn(app.handle(), idle_host, "lobby", |s: &Host| LobbyJson::from(&s.view()));
            let idle_player = PlayerSession::new(String::new(), String::new(), String::new(), Device::Desktop, JsonCodec);
            let (player, player_view) = spawn(app.handle(), idle_player, "player", |s: &Player| PlayerJson::from(&s.view()));
            app.manage(AppState { profiles: ProfileFile::in_folder(data), host, lobby, player, player_view });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            profile_load, profile_save, profile_new_id,
            host_start,
            host_view,
            host_remove,
            player_join,
            player_leave,
            player_mic,
            player_view
        ])
        .build(tauri::generate_context!())
        .expect("failed to start DubParty");

    app.run(|app, event| {
        if let RunEvent::Exit = event {
            // Closing the app ends the party or leaves it: tell the relay, but never hang on it.
            let state = app.state::<AppState>();
            tauri::async_runtime::block_on(async {
                tokio::join!(state.host.leave(Duration::from_secs(2)), state.player.leave(Duration::from_secs(2)));
            });
        }
    });
}
