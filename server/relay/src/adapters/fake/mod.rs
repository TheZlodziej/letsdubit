//! In-memory Connection for tests: plays scripted input, records what was sent.

use crate::ports::{Connection, Incoming, Outgoing};
use std::collections::VecDeque;
use std::io;

pub struct FakeConnection {
    input: VecDeque<Incoming>,
    sent: Vec<Outgoing>,
}

impl FakeConnection {
    pub fn new(input: Vec<Incoming>) -> Self {
        Self { input: input.into(), sent: Vec::new() }
    }

    pub fn sent(&self) -> &[Outgoing] {
        &self.sent
    }
}

impl Connection for FakeConnection {
    async fn recv(&mut self) -> Option<Incoming> {
        self.input.pop_front()
    }

    async fn send(&mut self, msg: Outgoing) -> io::Result<()> {
        self.sent.push(msg);
        Ok(())
    }
}
