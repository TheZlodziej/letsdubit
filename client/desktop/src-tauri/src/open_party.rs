//! The party that is open, kept in a file for as long as it is: after a crash the server holds it for a few minutes, and
//! the app started again can go on with it, and with its game (DUB-148).

use crate::dto::id_from;
use crate::{next_party, party_script, script_of, takes_lock, AppState, Game};
use letsdubit_codec_json::views::PartJson;
use letsdubit_core::host::{OpenGame, OpenParty};
use letsdubit_core::id::Id;
use letsdubit_core::ports::ProjectStore;
use letsdubit_project_folder::GameFolder;
use letsdubit_relay_ws::WsConnector;
use letsdubit_versioned_json::Versions;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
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

impl LeftOpen {
    /// `folder`: the game's. Without it the game is over.
    fn of(party: OpenParty, project: Option<String>, folder: Option<Id>) -> Self {
        let game = party.game.zip(folder).map(|(g, folder)| LeftGame {
            folder: folder.to_string(),
            number: g.number,
            recording: g.recording,
            dubbed: g.dubbed.iter().map(Id::to_string).collect(),
            tries: texts(g.tries, |n| n),
            takers: texts(g.takers, |n| n),
            played: texts(g.played, |n| n),
        });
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
    pub fn keeping(self, project: Arc<Mutex<Option<String>>>, game: Game) -> Keeping {
        Keeping { file: self, project, game, now: None }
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
    now: Option<LeftOpen>,
}

impl Keeping {
    pub fn keep(&mut self, party: Option<OpenParty>) {
        let party = party.map(|p| {
            let folder = self.game.lock().unwrap().as_ref().and_then(|g| g.id());
            LeftOpen::of(p, self.project.lock().unwrap().clone(), folder)
        });
        if party != self.now {
            self.file.write(party.as_ref());
            self.now = party;
        }
    }
}

#[derive(Serialize)]
pub struct LeftOpenDto {
    project: Option<String>,
}

/// The party the last run of the app left open, if the server still has it.
#[tauri::command]
pub async fn host_left_open(state: State<'_, AppState>) -> Result<Option<LeftOpenDto>, String> {
    let Some(left) = state.left_open.lock().unwrap().clone() else { return Ok(None) };
    match letsdubit_runtime::is_open(&WsConnector, &left.party()).await {
        Some(true) => Ok(Some(LeftOpenDto { project: left.project })),
        Some(false) => {
            PartyFile::in_folder(&state.data).write(None);
            forget(&state);
            Ok(None)
        }
        // No answer: it may still be there at the next start.
        None => Ok(None),
    }
}

/// The party isn't gone on with, so its game's takes go.
pub fn forget(state: &AppState) {
    let left = state.left_open.lock().unwrap().take();
    drop(left.and_then(|l| l.resume_game()));
}

/// Goes on with it, and with its game. Answers whether that is being recorded (`true`) or was (`false`); `null` without one.
#[tauri::command]
pub fn host_reopen(app: AppHandle, state: State<AppState>) -> Result<Option<bool>, String> {
    let Some(left) = state.left_open.lock().unwrap().take() else { return Err("That party is over".into()) };
    let store = state.store();
    let script = left.project.as_deref().and_then(|p| script_of(&store, p).ok());
    let mut party = left.party();
    let game = left.resume_game().filter(|g| script.is_some() && left.project.as_deref() == Some(g.project()));
    if let Some(game) = game {
        // Record plays the takes straight from the folder.
        let _ = app.asset_protocol_scope().allow_directory(game.folder(), true);
        let _takes = takes_lock();
        *state.game.lock().unwrap() = Some(Arc::new(game));
    } else {
        party.lose_game();
    }
    let recording = party.game.as_ref().map(|g| g.recording);
    let name = left.project.as_deref().and_then(|p| store.get(p).ok()?.map(|p| p.name)).unwrap_or_default();
    *state.party_project.lock().unwrap() = left.project;
    next_party(&state, left.relay_url, move |s| {
        if let Some(script) = script {
            let (lines, cast) = party_script(&script);
            s.set_lines(lines);
            s.set_cast(cast);
        }
        s.set_project(name);
        s.reopen(party)
    })?;
    Ok(recording)
}

/// Closes it, so its players don't wait for the host.
#[tauri::command]
pub async fn host_close_left(state: State<'_, AppState>) -> Result<(), String> {
    let left = state.left_open.lock().unwrap().clone();
    if let Some(left) = left {
        PartyFile::in_folder(&state.data).write(None);
        forget(&state);
        letsdubit_runtime::close_party(&WsConnector, &left.party()).await;
    }
    Ok(())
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

    /// DUB-148: after a crash the host couldn't get back into their party; and then not into its game, nor did it know who
    /// played whom.
    #[test]
    fn a_party_is_kept_while_its_open_and_left_after_a_crash() {
        let dir = std::env::temp_dir().join(format!("letsdubit-open-party-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = || PartyFile::in_folder(&dir);
        assert_eq!(file().read(), None);
        let game = Game::default();
        let mut now = file().keeping(Arc::new(Mutex::new(Some("p1".into()))), game.clone());
        now.keep(None);
        now.keep(Some(party(None)));
        let left = file().read().expect("left open");
        assert_eq!((left.party(), left.folder()), (party(None), None));
        *game.lock().unwrap() = Some(Arc::new(GameFolder::start(&dir, &id(9), "p1").unwrap()));
        let played = OpenGame { number: 7, recording: true, dubbed: vec![id(1), id(2)], tries: vec![(id(4), 3)], takers: vec![(id(4), "Ola".into())], played: vec![(id(1), Some("Ola".into())), (id(3), None)] };
        now.keep(Some(party(Some(played.clone()))));
        // The app crashes: the next run still finds it, also once its idle session was looked at.
        let left = file().read().expect("left open");
        assert_eq!((left.party(), left.project.as_deref(), left.folder()), (party(Some(played.clone())), Some("p1"), Some(id(9))));
        let mut next = file().keeping(Arc::default(), Game::default());
        next.keep(None);
        assert_eq!(file().read(), Some(left));
        // A game whose takes went is over.
        *game.lock().unwrap() = None;
        now.keep(Some(party(Some(played))));
        assert_eq!(file().read().unwrap().party(), party(None));
        // Ended properly, it's gone.
        now.keep(None);
        assert_eq!(file().read(), None);
        // A file of the first version of this, tried on 25 Dec, has only the party.
        let old = r#"{"version":1,"relayUrl":"r","code":"c","hostToken":"t","hostName":"n","recording":true,"project":null}"#;
        std::fs::write(dir.join("open-party.json"), old).unwrap();
        assert_eq!(file().read().unwrap().party().cast, vec![]);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
