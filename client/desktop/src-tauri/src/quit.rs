//! ⌘Q and Quit in a Mac's menu close the window, so they ask first as its Close does (DUB-114). The system's own Quit
//! ends the app without telling it, and the takes with it.

use tauri::menu::{Menu, MenuEvent, MenuItem};
use tauri::{AppHandle, Manager};

const QUIT: &str = "quit";

/// Tauri's usual menu, with a Quit of ours in place of the system's.
pub fn menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::default(app)?;
    if let Some(first) = menu.items()?.first().and_then(|m| m.as_submenu()) {
        // Quit is the last one in the app's own menu.
        if let Some(last) = first.items()?.len().checked_sub(1) {
            first.remove_at(last)?;
        }
        first.append(&MenuItem::with_id(app, QUIT, format!("Quit {}", app.package_info().name), true, Some("CmdOrCtrl+Q"))?)?;
    }
    Ok(menu)
}

/// Closes the window; the page asks if something would be lost. The app ends with its window.
pub fn on_menu(app: &AppHandle, event: MenuEvent) {
    if event.id() != QUIT {
        return;
    }
    match app.get_webview_window("main") {
        Some(w) => {
            // The question has to be seen.
            let _ = w.unminimize();
            let _ = w.set_focus();
            let _ = w.close();
        }
        None => app.exit(0),
    }
}
