//! What travels inside `Send` and `Deliver`: a game message (encoded by the
//! client's codec) or a file piece.

use crate::chunk::Chunk;
use crate::wire::{Reader, Writer};
use crate::DecodeError;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Payload {
    Message(Vec<u8>),
    Chunk(Chunk),
}

impl Payload {
    pub fn encode(&self) -> Vec<u8> {
        match self {
            Self::Message(m) => Writer::default().u8(1).bytes(m),
            Self::Chunk(c) => Writer::default()
                .u8(2)
                .u64(c.file_id)
                .u32(c.index)
                .u32(c.count)
                .u64(c.total_size)
                .raw(&c.sha256)
                .bytes(&c.data),
        }
        .done()
    }

    pub fn decode(bytes: &[u8]) -> Result<Self, DecodeError> {
        let mut r = Reader::new(bytes);
        let p = match r.u8()? {
            1 => Self::Message(r.bytes()?),
            2 => Self::Chunk(Chunk {
                file_id: r.u64()?,
                index: r.u32()?,
                count: r.u32()?,
                total_size: r.u64()?,
                sha256: r.raw()?,
                data: r.bytes()?,
            }),
            _ => return Err(DecodeError::Malformed),
        };
        r.end()?;
        Ok(p)
    }
}
