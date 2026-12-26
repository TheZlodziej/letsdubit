//! What the relay does with clients. Standard library (and the std-only protocol crate) only.

mod hub;

pub use self::hub::{ConnId, Held, Hub, Member, Out, HOST_AWAY_LIMIT};

/// Answer to a text message: "ping" gets "pong" (a cheap liveness check);
/// everything else gets nothing.
pub fn reply_text(text: &str) -> Option<String> {
    (text == "ping").then(|| "pong".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ping_gets_pong() {
        assert_eq!(reply_text("ping").as_deref(), Some("pong"));
    }

    #[test]
    fn anything_else_gets_nothing() {
        assert_eq!(reply_text("PING"), None);
    }
}
