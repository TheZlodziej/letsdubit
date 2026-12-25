//! The party that is open, kept in a file for as long as it is: after a crash the server holds it for a few minutes, and
//! the app started again can go on with it (DUB-148).

use crate::{next_party, AppState};
use letsdubit_core::host::OpenParty;
use letsdubit_relay_ws::WsConnector;
use letsdubit_versioned_json::Versions;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::State;

const FILE: Versions = Versions(&[]);

/// A party left open, with its project.
#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LeftOpen {
    relay_url: String,
    code: String,
    host_token: String,
    host_name: String,
    recording: bool,
    project: Option<String>,
}

impl LeftOpen {
    fn party(&self) -> OpenParty {
        OpenParty { relay_url: self.relay_url.clone(), code: self.code.clone(), host_token: self.host_token.clone(), host_name: self.host_name.clone(), recording: self.recording }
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
    pub fn keeping(self, project: Arc<Mutex<Option<String>>>) -> Keeping {
        Keeping { file: self, project, now: None }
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
    now: Option<LeftOpen>,
}

impl Keeping {
    pub fn keep(&mut self, party: Option<OpenParty>) {
        let party = party.map(|p| LeftOpen {
            relay_url: p.relay_url,
            code: p.code,
            host_token: p.host_token,
            host_name: p.host_name,
            recording: p.recording,
            project: self.project.lock().unwrap().clone(),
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
    Ok(letsdubit_runtime::is_open(&WsConnector, &left.party()).await.then_some(LeftOpenDto { project: left.project }))
}

/// Goes on with it.
#[tauri::command]
pub fn host_reopen(state: State<AppState>) -> Result<(), String> {
    let Some(left) = state.left_open.lock().unwrap().take() else { return Err("That party is over".into()) };
    next_party(&state, left.relay_url.clone(), move |s| s.reopen(left.party()))
}

/// Closes it, so its players don't wait for the host.
#[tauri::command]
pub async fn host_close_left(state: State<'_, AppState>) -> Result<(), String> {
    let left = state.left_open.lock().unwrap().take();
    if let Some(left) = left {
        PartyFile::in_folder(&state.data).write(None);
        letsdubit_runtime::close_party(&WsConnector, &left.party()).await;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn party(recording: bool) -> OpenParty {
        OpenParty { relay_url: "wss://relay.example".into(), code: "KXR428".into(), host_token: "t".into(), host_name: "Jakub".into(), recording }
    }

    /// DUB-148: after a crash the host couldn't get back into their party.
    #[test]
    fn a_party_is_kept_while_its_open_and_left_after_a_crash() {
        let dir = std::env::temp_dir().join(format!("letsdubit-open-party-{}", std::process::id()));
        let file = || PartyFile::in_folder(&dir);
        assert_eq!(file().read(), None);
        let mut now = file().keeping(Arc::new(Mutex::new(Some("p1".into()))));
        now.keep(None);
        now.keep(Some(party(false)));
        now.keep(Some(party(true)));
        // The app crashes: the next run still finds it, also once its idle session was looked at.
        let left = file().read().expect("left open");
        assert_eq!((left.party(), left.project.as_deref()), (party(true), Some("p1")));
        let mut next = file().keeping(Arc::default());
        next.keep(None);
        assert_eq!(file().read(), Some(left));
        // Ended properly, it's gone.
        now.keep(None);
        assert_eq!(file().read(), None);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
