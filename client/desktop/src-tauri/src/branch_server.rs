//! The server a branch deploys to (DUB-33). build.rs uses it for the build's default Online server and browser link base.

pub fn branch_server(branch: &str) -> &'static str {
    if branch == "main" { "play.letsdubit.pl" } else { "dev.letsdubit.pl" }
}

/// Whether an Online server or browser link base is one that builds come with, this build's or another's. Such an
/// address is never kept: the app would go on using dev.letsdubit.pl after an update to a release (DUB-192).
#[allow(dead_code)] // build.rs reads this file too.
pub fn is_builds_own(url: &str) -> bool {
    let host = url.trim().split_once("://").map_or("", |(_, rest)| rest).split('/').next().unwrap_or("");
    [branch_server("main"), branch_server("dev")].contains(&host.to_ascii_lowercase().as_str())
}

#[cfg(test)]
mod tests {
    use super::*;

    // "if the build is on dev branch, it should be dev.letsdubit.pl ... for main it should be play.letsdubit.pl"
    // (Jakub, 19 Dec 19:58).
    #[test]
    fn main_plays_on_play_and_everything_else_on_dev() {
        assert_eq!(branch_server("main"), "play.letsdubit.pl");
        assert_eq!(branch_server("dev"), "dev.letsdubit.pl");
        assert_eq!(branch_server("fix/DUB-36-play-cards"), "dev.letsdubit.pl");
    }

    // DUB-192: a Mac updated from a test build to the release hosted on dev, so its codes didn't exist on play.
    #[test]
    fn the_servers_builds_come_with_are_known() {
        for own in ["wss://play.letsdubit.pl/relay", " wss://dev.letsdubit.pl/relay ", "https://DEV.letsdubit.pl"] {
            assert!(is_builds_own(own), "{own}");
        }
        for other in ["", "wss://party.example/relay", "wss://dev.letsdubit.pl.example/relay", "ws://192.168.1.20:6767"] {
            assert!(!is_builds_own(other), "{other}");
        }
    }

    #[test]
    fn the_build_has_a_default_server_and_link_base_on_the_same_host() {
        let (relay, web) = (option_env!("LETSDUBIT_RELAY_URL").unwrap(), option_env!("LETSDUBIT_WEB_URL").unwrap());
        assert_eq!(relay, web.replacen("http", "ws", 1) + "/relay");
        assert!(!web.contains("localhost"));
    }
}
