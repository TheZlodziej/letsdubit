//! The server a branch deploys to (DUB-33). build.rs uses it for the build's default Online server and browser link base.

pub fn branch_server(branch: &str) -> &'static str {
    if branch == "main" { "play.letsdubit.pl" } else { "dev.letsdubit.pl" }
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

    #[test]
    fn the_build_has_a_default_server_and_link_base_on_the_same_host() {
        let (relay, web) = (option_env!("LETSDUBIT_RELAY_URL").unwrap(), option_env!("LETSDUBIT_WEB_URL").unwrap());
        assert_eq!(relay, web.replacen("http", "ws", 1) + "/relay");
        assert!(!web.contains("localhost"));
    }
}
