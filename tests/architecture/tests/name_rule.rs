//! DUB-23 (Jakub, 16 Dec: "it's Let's dub it! not DubParty"; "rename everything
//! to let's dub it"): the old name is gone, except where saved data is carried
//! over. Such a line names an `OLD_` constant.

use std::path::Path;
use std::process::Command;

fn root() -> &'static Path {
    Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../.."))
}

/// Docs that record the rename itself, and this test.
const ALLOWED: [&str; 3] = ["docs/tasks/rename/", "docs/feedback-log.md", "tests/architecture/tests/name_rule.rs"];

#[test]
fn nothing_is_called_dubparty_any_more() {
    let out = Command::new("git")
        .args(["ls-files", "--cached", "--others", "--exclude-standard"])
        .current_dir(root())
        .output()
        .expect("git runs");
    let mut found = Vec::new();
    for file in String::from_utf8(out.stdout).unwrap().lines() {
        if ALLOWED.iter().any(|a| file.starts_with(a)) {
            continue;
        }
        if file.to_lowercase().contains("dubparty") {
            found.push(format!("{file}: file name"));
        }
        // Binary files (videos, the wasm, sidecars) are skipped.
        let Ok(text) = std::fs::read_to_string(root().join(file)) else { continue };
        for (n, line) in text.lines().enumerate() {
            if line.to_lowercase().contains("dubparty") && !line.contains("OLD_") {
                found.push(format!("{file}:{}: {}", n + 1, line.trim()));
            }
        }
    }
    assert!(found.is_empty(), "{} places still say dubparty:\n{}", found.len(), found.join("\n"));
}

#[test]
fn the_app_is_named_lets_dub_it() {
    let conf: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(root().join("client/desktop/src-tauri/tauri.conf.json")).unwrap()).unwrap();
    assert_eq!(conf["identifier"], "app.letsdubit.desktop");
    // Tauri writes a straight apostrophe into the exe's description as \' and
    // Windows shows the backslash ("Let\'s dub it!"), so the name uses ’.
    assert_eq!(conf["productName"], "Let\u{2019}s dub it!");
}
