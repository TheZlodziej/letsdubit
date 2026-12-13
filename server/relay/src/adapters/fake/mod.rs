//! In-memory Connection and Listener for tests: scripted input, recorded output.

use crate::ports::{Connection, Incoming, Listener, Outgoing};
use std::collections::VecDeque;
use std::io;
use std::sync::{Arc, Mutex};

/// What a fake connection has sent so far, readable while the relay runs.
pub type SentLog = Arc<Mutex<Vec<Outgoing>>>;

pub struct FakeConnection {
    input: VecDeque<Incoming>,
    sent: SentLog,
    /// After the script, stay open (pending) or hang up.
    stay_open: bool,
}

impl FakeConnection {
    /// Plays `input`, then hangs up.
    pub fn new(input: Vec<Incoming>) -> (Self, SentLog) {
        let sent = SentLog::default();
        (Self { input: input.into(), sent: sent.clone(), stay_open: false }, sent)
    }

    /// Plays `input`, then stays connected.
    pub fn open(input: Vec<Incoming>) -> (Self, SentLog) {
        let (mut c, sent) = Self::new(input);
        c.stay_open = true;
        (c, sent)
    }
}

impl Connection for FakeConnection {
    async fn recv(&mut self) -> Option<Incoming> {
        match self.input.pop_front() {
            Some(m) => Some(m),
            None if self.stay_open => std::future::pending().await,
            None => None,
        }
    }

    async fn send(&mut self, msg: Outgoing) -> io::Result<()> {
        self.sent.lock().unwrap().push(msg);
        Ok(())
    }
}

/// Hands out the given connections, then waits forever.
pub struct FakeListener(VecDeque<FakeConnection>);

impl FakeListener {
    pub fn new(conns: Vec<FakeConnection>) -> Self {
        Self(conns.into())
    }
}

impl Listener for FakeListener {
    type Conn = FakeConnection;

    async fn accept(&mut self) -> io::Result<FakeConnection> {
        match self.0.pop_front() {
            Some(c) => Ok(c),
            None => std::future::pending().await,
        }
    }
}
