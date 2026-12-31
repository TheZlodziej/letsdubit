//! Party links (DUB-201): `letsdubit://…` links a web page opens the app with. The UI reads what is in them.

use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

const SCHEME: &str = "letsdubit://";

/// The link the app was opened with that the UI hasn't taken yet. Only the last one matters.
#[derive(Default)]
pub struct Opened(Mutex<Option<String>>);

pub fn is_party_link(arg: &str) -> bool {
    arg.get(..SCHEME.len()).is_some_and(|s| s.eq_ignore_ascii_case(SCHEME))
}

/// Keeps the link among `args`, if there is one, and tells the UI.
pub fn open(app: &AppHandle, args: &[String]) {
    let Some(link) = args.iter().rfind(|a| is_party_link(a)) else { return };
    *app.state::<Opened>().0.lock().unwrap() = Some(link.clone());
    let _ = app.emit("party-link", ());
}

/// The party link the app was opened with; given once.
#[tauri::command]
pub fn party_link_opened(opened: State<Opened>) -> Option<String> {
    opened.0.lock().unwrap().take()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_apps_own_links_are_party_links() {
        assert!(is_party_link("letsdubit://join/KXR-428?server=wss%3A%2F%2Fa.b%2Frelay"));
        assert!(is_party_link("LetsDubIt://join/local"));
        for other in ["https://a.b/j/KXR-428", "/home/j/letsdubit://x", "letsdubit", "żółć żółć żółć.dubit", ""] {
            assert!(!is_party_link(other), "{other}");
        }
    }
}
