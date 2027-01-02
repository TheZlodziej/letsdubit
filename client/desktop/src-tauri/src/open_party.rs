//! The party that is open, kept in a file for as long as it is: after a crash the server holds it for a few minutes, and
//! the app started again can go on with it, and with its game (DUB-148).

use crate::dto::id_from;
use crate::local_server::{LocalServer, Port};
use crate::{next_party, party_script, script_of, takes_lock, AppState, Game, Host};
use letsdubit_codec_json::views::PartJson;
use letsdubit_core::host::{OpenGame, OpenParty};
use letsdubit_core::id::Id;
use letsdubit_core::ports::ProjectStore;
use letsdubit_core::reason::why;
use letsdubit_core::session::Effect;
use letsdubit_project_folder::{left_games, GameFolder, Stage};
use letsdubit_protocol::display_code;
use letsdubit_relay::rooms::Held;
use letsdubit_relay_ws::WsConnector;
use letsdubit_versioned_json::Versions;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Manager, State};

const FILE: Versions = Versions(&[]);

/// A party left open, with its project.
#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LeftOpen {
    relay_url: String,
    code: String,
    host_token: String,
    host_name: String,
    project: Option<String>,
    #[serde(default)]
    people: Vec<(u32, String)>,
    #[serde(default)]
    cast: Vec<(String, PartJson)>,
    #[serde(default)]
    game: Option<LeftGame>,
    #[serde(default)]
    cancelled: bool,
    /// The port of the server in this app that the party was on (DUB-151).
    #[serde(default)]
    local: Option<u16>,
    /// The party is gone; its game goes on alone (DUB-151).
    #[serde(default)]
    over: bool,
}

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
struct LeftGame {
    /// Its folder's id; the takes are there.
    folder: String,
    number: u32,
    recording: bool,
    dubbed: Vec<String>,
    tries: Vec<(String, u32)>,
    takers: Vec<(String, String)>,
    played: Vec<(String, Option<String>)>,
}

/// The rows whose id can be read.
fn rows<T: Clone, U>(of: &[(String, T)], to: impl Fn(T) -> U) -> Vec<(Id, U)> {
    of.iter().filter_map(|(id, t)| Some((id_from(id).ok()?, to(t.clone())))).collect()
}

fn texts<T, U>(of: Vec<(Id, T)>, to: impl Fn(T) -> U) -> Vec<(String, U)> {
    of.into_iter().map(|(id, t)| (id.to_string(), to(t))).collect()
}

impl LeftGame {
    fn of(g: OpenGame, folder: Id) -> Self {
        Self {
            folder: folder.to_string(),
            number: g.number,
            recording: g.recording,
            dubbed: g.dubbed.iter().map(Id::to_string).collect(),
            tries: texts(g.tries, |n| n),
            takers: texts(g.takers, |n| n),
            played: texts(g.played, |n| n),
        }
    }
}

impl LeftOpen {
    /// `folder`: the game's. Without it the game is over. `port`: the local server's, 0 when it isn't running.
    fn of(party: OpenParty, project: Option<String>, folder: Option<Id>, port: u16) -> Self {
        let game = party.game.zip(folder).map(|(g, folder)| LeftGame::of(g, folder));
        let local = (port != 0 && party.relay_url == format!("ws://127.0.0.1:{port}")).then_some(port);
        Self {
            relay_url: party.relay_url,
            code: party.code,
            host_token: party.host_token,
            host_name: party.host_name,
            project,
            people: party.people,
            cast: texts(party.cast, |p| PartJson::from(&p)),
            game,
            cancelled: party.cancelled,
            local,
            over: false,
        }
    }

    fn party(&self) -> OpenParty {
        OpenParty {
            relay_url: self.relay_url.clone(),
            code: self.code.clone(),
            host_token: self.host_token.clone(),
            host_name: self.host_name.clone(),
            people: self.people.clone(),
            cast: rows(&self.cast, Into::into),
            game: self.game.as_ref().map(|g| OpenGame {
                number: g.number,
                recording: g.recording,
                dubbed: g.dubbed.iter().filter_map(|id| id_from(id).ok()).collect(),
                tries: rows(&g.tries, |n| n),
                takers: rows(&g.takers, |n| n),
                played: rows(&g.played, |n| n),
            }),
            cancelled: self.cancelled,
        }
    }

    /// The folder of its game.
    pub fn folder(&self) -> Option<Id> {
        id_from(&self.game.as_ref()?.folder).ok()
    }

    /// Its game, if its takes are still there. Dropped, it's deleted.
    fn resume_game(&self) -> Option<GameFolder> {
        GameFolder::resume(&std::env::temp_dir(), &self.folder()?).ok()
    }
}

pub struct PartyFile(PathBuf);

impl PartyFile {
    pub fn in_folder(data: &Path) -> Self {
        Self(data.join("open-party.json"))
    }

    /// The party the last run left open; a file that can't be read is none.
    pub fn read(&self) -> Option<LeftOpen> {
        FILE.load(&self.0).ok().flatten()
    }

    /// Keeps the file up to date with the party from now on. What the last run left stays until there is another party.
    pub fn keeping(self, project: Arc<Mutex<Option<String>>>, game: Game, port: Port) -> Keeping {
        Keeping { file: self, project, game, port, now: None }
    }

    fn write(&self, party: Option<&LeftOpen>) {
        let _ = match party {
            Some(p) => FILE.save(&self.0, p),
            None => std::fs::remove_file(&self.0),
        };
    }
}

pub struct Keeping {
    file: PartyFile,
    project: Arc<Mutex<Option<String>>>,
    game: Game,
    port: Port,
    now: Option<LeftOpen>,
}

impl Keeping {
    /// `alone`: the game that goes on without its party.
    pub fn keep(&mut self, party: Option<OpenParty>, alone: Option<OpenGame>) {
        let (folder, played) = self.game.lock().unwrap().as_ref().map_or((None, None), |g| (g.id(), Some(g.project().to_string())));
        let party = match party {
            // The game's own project: the host may have picked another for the next one (DUB-213).
            Some(p) => Some(LeftOpen::of(p.clone(), played.filter(|_| p.game.is_some()).or_else(|| self.project.lock().unwrap().clone()), folder, self.port.load(Ordering::Relaxed))),
            None => self.now.clone().zip(alone.zip(folder)).map(|(was, (g, folder))| LeftOpen { game: Some(LeftGame::of(g, folder)), over: true, ..was }),
        };
        if party != self.now {
            self.file.write(party.as_ref());
            self.now = party;
        }
    }
}

#[derive(Serialize)]
pub struct LeftOpenDto {
    project: Option<String>,
    local: bool,
    /// The server said that it's still open; false: it didn't answer (DUB-220).
    answered: bool,
    /// As players see it; none for a party on the server in this app.
    code: Option<String>,
    /// Who was in it.
    people: Vec<String>,
}

impl LeftOpenDto {
    fn of(left: LeftOpen, answered: bool) -> Self {
        let local = left.local.is_some();
        Self { code: (!local).then(|| display_code(&left.code)), people: left.people.into_iter().map(|p| p.1).collect(), project: left.project, local, answered }
    }
}

/// The party the last run of the app left open, if the server still has it or doesn't answer.
#[tauri::command]
pub async fn host_left_open(state: State<'_, AppState>) -> Result<Option<LeftOpenDto>, String> {
    let Some(mut left) = state.left_open.lock().unwrap().clone().filter(|l| !l.over) else { return Ok(None) };
    if left.local.is_some() {
        // Its server ended with the app and starts again with it, however long ago that was (DUB-151).
        return Ok(Some(LeftOpenDto::of(left, true)));
    }
    match letsdubit_runtime::is_open(&WsConnector, &left.party()).await {
        Some(true) => Ok(Some(LeftOpenDto::of(left, true))),
        Some(false) => {
            // Its game can still go on alone.
            left.over = true;
            PartyFile::in_folder(&state.data).write(Some(&left));
            *state.left_open.lock().unwrap() = Some(left);
            Ok(None)
        }
        // It may still be there: the app asks again (DUB-220).
        None => Ok(Some(LeftOpenDto::of(left, false))),
    }
}

#[derive(Serialize)]
pub struct Reopened {
    /// Whether its game is being recorded (`true`) or was (`false`); `null` without one.
    recording: Option<bool>,
    /// The folder that game is exported to, if it's still there (DUB-216).
    exported: Option<String>,
}

/// Goes on with it, and with its game.
#[tauri::command]
pub async fn host_reopen(app: AppHandle, state: State<'_, AppState>, server: State<'_, LocalServer>) -> Result<Reopened, String> {
    let left = state.left_open.lock().unwrap().clone().ok_or("@party_over")?;
    if let Some(port) = left.local {
        let held = Held { code: left.code.clone(), host_token: left.host_token.clone(), host_name: left.host_name.clone(), players: left.people.clone() };
        server.start(port, true, Some(held)).await?;
    }
    *state.left_open.lock().unwrap() = None;
    let recording = go_on(&app, &state, &left, |s, party| s.reopen(party))?;
    let game = state.game.lock().unwrap().clone().filter(|_| recording == Some(false));
    let exported = game.and_then(|g| g.stage().folder).filter(|f| Path::new(f).is_dir());
    Ok(Reopened { recording, exported })
}

/// Puts back what the last run left, for the host's session to go on with.
fn go_on(app: &AppHandle, state: &AppState, left: &LeftOpen, open: impl FnOnce(&mut Host, OpenParty) -> Vec<Effect> + Send + 'static) -> Result<Option<bool>, String> {
    let store = state.store();
    let script = left.project.as_deref().and_then(|p| script_of(&store, p).ok());
    let mut party = left.party();
    let game = left.resume_game().filter(|g| script.is_some() && left.project.as_deref() == Some(g.project()));
    match game {
        Some(game) => play(app, state, game),
        None => party.lose_game(),
    }
    let recording = party.game.as_ref().map(|g| g.recording);
    let (name, origin) = left.project.as_deref().and_then(|p| store.get(p).ok()?.map(named)).unwrap_or_default();
    *state.party_project.lock().unwrap() = left.project.clone();
    next_party(state, left.relay_url.clone(), move |s| {
        if let Some(script) = script {
            let (lines, cast) = party_script(&script);
            s.set_lines(lines);
            s.set_cast(cast);
        }
        s.set_origin(origin);
        s.set_project(name);
        open(s, party)
    })?;
    Ok(recording)
}

/// What players hear of a project: its name, and the id it goes by in every copy of it (DUB-219).
pub fn named(p: letsdubit_core::project::Project) -> (String, String) {
    let origin = letsdubit_core::project_file::origin_of(&p).to_string();
    (p.name, origin)
}

fn play(app: &AppHandle, state: &AppState, game: GameFolder) {
    // Record plays the takes straight from the folder.
    let _ = app.asset_protocol_scope().allow_directory(game.folder(), true);
    let _takes = takes_lock();
    *state.game.lock().unwrap() = Some(Arc::new(game));
}

/// The host starts another party: the players of the one left open don't wait for them any more (DUB-220). Its game stays
/// for the next start.
pub fn close_for_another(state: &AppState) {
    let left = state.left_open.lock().unwrap().take();
    if let Some(left) = left.filter(|l| !l.over && l.local.is_none()) {
        tauri::async_runtime::spawn(async move { letsdubit_runtime::close_for_sure(&WsConnector, &left.party(), Duration::from_secs(5 * 60)).await });
    }
}

/// Closes it, so its players don't wait for the host. Its game's takes go.
#[tauri::command]
pub async fn host_close_left(state: State<'_, AppState>) -> Result<(), String> {
    let left = state.left_open.lock().unwrap().take();
    if let Some(left) = left {
        PartyFile::in_folder(&state.data).write(None);
        drop(left.resume_game());
        // The players of a local one lost its server with the app.
        if left.local.is_none() {
            letsdubit_runtime::close_party(&WsConnector, &left.party()).await;
        }
    }
    Ok(())
}

#[derive(Serialize)]
pub struct LeftGameDto {
    id: String,
    project: String,
    /// The project's name.
    name: String,
}

/// The game played alone when the app crashed, or whose party is gone (DUB-151).
#[tauri::command]
pub fn game_left(state: State<AppState>) -> Option<LeftGameDto> {
    let party = state.left_open.lock().unwrap().as_ref().filter(|l| !l.over).and_then(|l| l.folder());
    let games = left_games(&std::env::temp_dir(), party);
    // A party that is over matters only for its game.
    if state.left_open.lock().unwrap().take_if(|l| l.over && !l.folder().is_some_and(|f| games.contains(&f))).is_some() {
        PartyFile::in_folder(&state.data).write(None);
    }
    games.into_iter().find_map(|id| {
        let game = GameFolder::resume(&std::env::temp_dir(), &id).ok()?;
        let project = game.project().to_string();
        game.leave();
        // One whose project isn't there now stays: its folder may be back at the next start.
        state.store().load_script(&project).ok()?;
        let name = state.store().get(&project).ok()??.name;
        Some(LeftGameDto { id: id.to_string(), project, name })
    })
}

/// The party that left this game when it ended, if one did.
fn party_of(state: &AppState, game: Id) -> Option<LeftOpen> {
    state.left_open.lock().unwrap().take_if(|l| l.over && l.folder() == Some(game))
}

/// Goes on with it. Answers whether its Result was open.
#[tauri::command]
pub fn game_go_on(app: AppHandle, state: State<AppState>, id: String) -> Result<bool, String> {
    let id = id_from(&id)?;
    let game = GameFolder::resume(&std::env::temp_dir(), &id).map_err(why)?;
    let mut ended = game.stage().ended;
    if let Some(left) = party_of(&state, id) {
        // Who played whom comes back too, for Result.
        ended |= left.game.as_ref().is_some_and(|g| !g.recording) && !game.has_stage();
        game.leave();
        go_on(&app, &state, &left, |s, party| {
            s.go_on_alone(party);
            vec![]
        })?;
    } else {
        play(&app, &state, game);
    }
    Ok(ended)
}

/// Deletes its takes.
#[tauri::command]
pub fn game_drop(state: State<AppState>, id: String) -> Result<(), String> {
    let id = id_from(&id)?;
    if party_of(&state, id).is_some() {
        PartyFile::in_folder(&state.data).write(None);
    }
    drop(GameFolder::resume(&std::env::temp_dir(), &id));
    Ok(())
}

/// How far the game is, for after a crash. `exported`: the folder it's exported to.
#[tauri::command]
pub fn game_stage(state: State<AppState>, ended: bool, exported: Option<String>) -> Result<(), String> {
    let game = state.game.lock().unwrap().clone();
    game.map_or(Ok(()), |g| g.set_stage(Stage { ended, exported: exported.is_some(), folder: exported })).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use letsdubit_core::game::Part;

    fn id(n: u32) -> Id {
        Id::parse(&format!("00000000-0000-4000-8000-{n:012}")).unwrap()
    }

    fn party(game: Option<OpenGame>) -> OpenParty {
        OpenParty {
            relay_url: "wss://relay.example".into(),
            code: "KXR428".into(),
            host_token: "t".into(),
            host_name: "Jakub".into(),
            people: vec![(1, "Ola".into())],
            cast: vec![(id(1), Part::Player("Ola".into())), (id(2), Part::Host), (id(3), Part::Original)],
            game,
            cancelled: false,
        }
    }

    /// DUB-220: the reminder names the party and who waits in it; the code of one on this computer is nobody's business.
    #[test]
    fn a_party_left_open_says_which_it_is_and_who_waits() {
        let left = |port| LeftOpen::of(OpenParty { relay_url: format!("ws://127.0.0.1:{}", 6767), ..party(None) }, None, None, port);
        let online = LeftOpenDto::of(left(0), false);
        assert_eq!((online.code.as_deref(), online.people, online.local, online.answered), (Some("KXR-428"), vec!["Ola".to_string()], false, false));
        let local = LeftOpenDto::of(left(6767), true);
        assert_eq!((local.code, local.local, local.answered), (None, true, true));
    }

    /// DUB-148: after a crash the host couldn't get back into their party; and then not into its game, nor did it know who
    /// played whom.
    #[test]
    fn a_party_is_kept_while_its_open_and_left_after_a_crash() {
        let dir = std::env::temp_dir().join(format!("letsdubit-open-party-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = || PartyFile::in_folder(&dir);
        assert_eq!(file().read(), None);
        let (game, port) = (Game::default(), Port::default());
        let mut now = file().keeping(Arc::new(Mutex::new(Some("p1".into()))), game.clone(), port.clone());
        now.keep(None, None);
        now.keep(Some(party(None)), None);
        let left = file().read().expect("left open");
        assert_eq!((left.party(), left.folder()), (party(None), None));
        *game.lock().unwrap() = Some(Arc::new(GameFolder::start(&dir, &id(9), "p1").unwrap()));
        let played = OpenGame { number: 7, recording: true, dubbed: vec![id(1), id(2)], tries: vec![(id(4), 3)], takers: vec![(id(4), "Ola".into())], played: vec![(id(1), Some("Ola".into())), (id(3), None)] };
        now.keep(Some(party(Some(played.clone()))), None);
        // The app crashes: the next run still finds it, also once its idle session was looked at.
        let left = file().read().expect("left open");
        assert_eq!((left.party(), left.project.as_deref(), left.folder()), (party(Some(played.clone())), Some("p1"), Some(id(9))));
        let mut next = file().keeping(Arc::default(), Game::default(), Port::default());
        next.keep(None, None);
        assert_eq!(file().read(), Some(left));
        // A game whose takes went is over.
        *game.lock().unwrap() = None;
        now.keep(Some(party(Some(played.clone()))), None);
        assert_eq!(file().read().unwrap().party(), party(None));
        // DUB-151: the party is gone and the host goes on alone: who played whom is still known after a crash.
        *game.lock().unwrap() = Some(Arc::new(GameFolder::start(&dir, &id(8), "p1").unwrap()));
        now.keep(None, Some(played.clone()));
        let left = file().read().unwrap();
        assert_eq!((left.over, left.folder(), left.party().game), (true, Some(id(8)), Some(played)));
        // One on the server in this app says so, for it to start again.
        port.store(6767, Ordering::Relaxed);
        now.keep(Some(party(None)), None);
        assert_eq!(file().read().unwrap().local, None);
        now.keep(Some(OpenParty { relay_url: "ws://127.0.0.1:6767".into(), ..party(None) }), None);
        assert_eq!(file().read().unwrap().local, Some(6767));
        // Ended properly, it's gone.
        now.keep(None, None);
        assert_eq!(file().read(), None);
        // A file of the first version of this, tried on 25 Dec, has only the party.
        let old = r#"{"version":1,"relayUrl":"r","code":"c","hostToken":"t","hostName":"n","recording":true,"project":null}"#;
        std::fs::write(dir.join("open-party.json"), old).unwrap();
        assert_eq!(file().read().unwrap().party().cast, vec![]);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
