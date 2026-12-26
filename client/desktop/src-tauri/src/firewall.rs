//! Whether the Mac's firewall refuses the app's players (DUB-192). It asks about an app once at most, then refuses other
//! devices without a word, while the host's own computer still gets in.

/// Asks macOS now. `false` when it can't tell, and on other systems.
#[cfg(target_os = "macos")]
pub async fn blocks_players() -> bool {
    // The program itself: for the .app around it, macOS says "permitted" also when it's blocked.
    let Ok(program) = std::env::current_exe() else { return false };
    // These questions change nothing and need no password.
    let out = tokio::process::Command::new("/usr/libexec/ApplicationFirewall/socketfilterfw")
        .args(["--getglobalstate", "--getblockall", "--getappblocked"])
        .arg(program)
        .output()
        .await;
    out.is_ok_and(|o| says_blocked(&String::from_utf8_lossy(&o.stdout)))
}

#[cfg(not(target_os = "macos"))]
pub async fn blocks_players() -> bool {
    false
}

/// Reads the three answers, a line each: is the firewall on, does it block everything, does it block the app.
#[cfg(any(target_os = "macos", test))]
fn says_blocked(answers: &str) -> bool {
    let mut lines = answers.lines().map(|l| l.trim().to_ascii_lowercase());
    let (Some(on), Some(all), Some(app)) = (lines.next(), lines.next(), lines.next()) else { return false };
    on.contains("enabled") && (all.contains("block all") && !all.contains("disabled") || app.ends_with("is blocked."))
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
        assert!(says_blocked(&answers(on, "disabled", "blocked")));
        assert!(!says_blocked(&answers(on, "disabled", "permitted")));
        assert!(says_blocked(&answers(on, "enabled", "permitted")));
        assert!(!says_blocked(&answers("disabled. (State = 0)", "disabled", "blocked")));
        assert!(!says_blocked(""));
    }
}
