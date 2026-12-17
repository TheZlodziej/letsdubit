//! A Codec for tests: each message becomes its index in a shared table.

use letsdubit_core::game::GameMessage;
use letsdubit_core::ports::Codec;
use std::sync::{Arc, Mutex};

#[derive(Clone, Default)]
pub struct TableCodec(pub Arc<Mutex<Vec<GameMessage>>>);

impl Codec for TableCodec {
    fn encode(&self, m: &GameMessage) -> Vec<u8> {
        let mut t = self.0.lock().unwrap();
        t.push(m.clone());
        ((t.len() - 1) as u32).to_le_bytes().to_vec()
    }
    fn decode(&self, b: &[u8]) -> Option<GameMessage> {
        let i = u32::from_le_bytes(b.try_into().ok()?) as usize;
        self.0.lock().unwrap().get(i).cloned()
    }
}

/// The game message inside a relay Send frame, if it is one.
pub fn sent_message(
    codec: &TableCodec,
    frame: &letsdubit_protocol::ClientFrame,
) -> Option<(letsdubit_protocol::Route, GameMessage)> {
    use letsdubit_protocol::{ClientFrame, Payload};
    let ClientFrame::Send { to, payload } = frame else {
        return None;
    };
    let Ok(Payload::Message(bytes)) = Payload::decode(payload) else {
        return None;
    };
    Some((*to, codec.decode(&bytes)?))
}

/// A relay Deliver frame carrying a game message.
pub fn deliver(codec: &TableCodec, from: u32, m: &GameMessage) -> letsdubit_protocol::RelayFrame {
    use letsdubit_protocol::{Payload, RelayFrame};
    RelayFrame::Deliver {
        from,
        payload: Payload::Message(codec.encode(m)).encode(),
    }
}
