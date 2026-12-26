//! What every lobby session (host or player) has in common: it is driven by
//! connection events and answers with effects for the runner to carry out.

use std::time::Duration;

use letsdubit_protocol::{ClientFrame, RelayFrame};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Effect {
    Connect(String),
    Send(ClientFrame),
    /// Call `retry_due` after this long.
    RetryAfter(Duration),
    Disconnect,
}

pub trait Session {
    fn connected(&mut self) -> Vec<Effect>;
    fn frame(&mut self, frame: RelayFrame) -> Vec<Effect>;
    fn connection_lost(&mut self) -> Vec<Effect>;
    /// The server is there, but it can't encrypt.
    fn not_encrypted(&mut self) -> Vec<Effect> {
        self.connection_lost()
    }
    fn retry_due(&mut self) -> Vec<Effect>;
    fn leave(&mut self) -> Vec<Effect>;
    /// How many frames wait to be sent, before each frame that comes in and after each one sent: a session that sends a
    /// lot holds back while it's many (DUB-157).
    fn waiting(&mut self, _frames: usize) -> Vec<Effect> {
        vec![]
    }
}

/// Waits between reconnect attempts.
const BACKOFF_SECS: [u64; 5] = [1, 2, 4, 8, 15];

/// The wait before reconnect attempt number `attempt` (0-based).
pub fn backoff(attempt: usize) -> Duration {
    Duration::from_secs(BACKOFF_SECS[attempt.min(BACKOFF_SECS.len() - 1)])
}
