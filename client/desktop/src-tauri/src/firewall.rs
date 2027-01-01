//! Whether the Mac's firewall refuses the app's players, and allowing them (DUB-192). It asks about an app once at most, then
//! refuses other devices without a word, while the host's own computer still gets in. Windows asks by itself.

use serde::Serialize;

/// What it refuses.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(not(target_os = "macos"), allow(dead_code))] // Only a Mac says either.
pub enum Blocks {
    /// This app: it can be allowed.
    App,
    /// Every app, whatever is allowed.
    All,
}

#[cfg(target_os = "macos")]
const FIREWALL: &str = "/usr/libexec/ApplicationFirewall/socketfilterfw";

/// Asks macOS now. `None` when it can't tell, and on other systems.
#[cfg(target_os = "macos")]
pub async fn blocks_players() -> Option<Blocks> {
    // The program itself: for the .app around it, macOS says "permitted" also when it's blocked.
    let program = std::env::current_exe().ok()?;
    // These questions change nothing and need no password.
    let out = tokio::process::Command::new(FIREWALL).args(["--getglobalstate", "--getblockall", "--getappblocked"]).arg(program).output().await.ok()?;
    says_blocked(&String::from_utf8_lossy(&out.stdout))
}

#[cfg(not(target_os = "macos"))]
pub async fn blocks_players() -> Option<Blocks> {
    None
}

/// Allows this app, after macOS has asked for an administrator's password with `prompt` as the reason. It stays allowed, as
/// on Windows: taking it back would need the password again. Whether it worked, `blocks_players` says.
#[cfg(target_os = "macos")]
pub async fn allow_players(prompt: &str) -> std::io::Result<()> {
    let program = std::env::current_exe()?;
    let mut ask = tokio::process::Command::new("/usr/bin/osascript");
    for line in ALLOW {
        ask.args(["-e", line]);
    }
    ask.args([FIREWALL.as_ref(), program.as_os_str(), prompt.as_ref()]).output().await.map(|_| ())
}

#[cfg(not(target_os = "macos"))]
pub async fn allow_players(_prompt: &str) -> std::io::Result<()> {
    Ok(())
}

/// The paths and the reason come as arguments and are quoted by AppleScript, so nothing in them runs as root.
#[cfg(any(target_os = "macos", test))]
const ALLOW: [&str; 3] = [
    "on run {firewall, program, reason}",
    "do shell script (quoted form of firewall) & \" --unblockapp \" & (quoted form of program) with prompt reason with administrator privileges",
    "end run",
];

/// Reads the three answers, a line each: is the firewall on, does it block everything, does it block the app.
#[cfg(any(target_os = "macos", test))]
fn says_blocked(answers: &str) -> Option<Blocks> {
    let mut lines = answers.lines().map(|l| l.trim().to_ascii_lowercase());
    let (on, all, app) = (lines.next()?, lines.next()?, lines.next()?);
    if !on.contains("enabled") {
        None
    } else if all.contains("block all") && !all.contains("disabled") {
        Some(Blocks::All)
    } else {
        app.ends_with("is blocked.").then_some(Blocks::App)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Jakub, 26 Dec: "mac didnt ask me if it could go through firewall". The answers are his Mac's (macOS 26.6), but for
    // the ones of a firewall that is off or blocks everything.
    #[test]
    fn a_blocked_app_is_told_from_an_allowed_one() {
        let answers = |on: &str, all: &str, app: &str| {
            format!("Firewall is {on}\nFirewall has block all state set to {all}.\nIncoming connection to /Applications/Let’s dub it!.app/Contents/MacOS/letsdubit-desktop is {app}.\n")
        };
        let on = "enabled. (State = 1)";
        assert_eq!(says_blocked(&answers(on, "disabled", "blocked")), Some(Blocks::App));
        assert_eq!(says_blocked(&answers(on, "disabled", "permitted")), None);
        assert_eq!(says_blocked(&answers(on, "enabled", "blocked")), Some(Blocks::All));
        assert_eq!(says_blocked(&answers("disabled. (State = 0)", "disabled", "blocked")), None);
        assert_eq!(says_blocked(""), None);
    }

    #[test]
    fn only_the_apps_own_entry_changes_and_nothing_is_put_into_the_command_unquoted() {
        let script = ALLOW.join("\n");
        assert!(script.contains("--unblockapp") && script.contains("quoted form of program") && script.contains("quoted form of firewall"));
        assert!(!script.contains("--set"), "the firewall itself stays as it is");
    }
}
