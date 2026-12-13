//! What the relay does with each client. Standard library only.

use crate::ports::{Connection, Incoming, Outgoing};

/// The relay's answer to one message, if any.
fn reply(msg: &Incoming) -> Option<Outgoing> {
    match msg {
        Incoming::Text(t) if t == "ping" => Some(Outgoing::Text("pong".into())),
        _ => None,
    }
}

/// Serves one client until it disconnects.
pub async fn serve_connection<C: Connection>(conn: &mut C) {
    while let Some(msg) = conn.recv().await {
        if let Some(answer) = reply(&msg) {
            if conn.send(answer).await.is_err() {
                return;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ping_gets_pong() {
        assert_eq!(reply(&Incoming::Text("ping".into())), Some(Outgoing::Text("pong".into())));
    }

    #[test]
    fn anything_else_gets_nothing() {
        assert_eq!(reply(&Incoming::Text("PING".into())), None);
        assert_eq!(reply(&Incoming::Binary(b"ping".to_vec())), None);
    }
}
