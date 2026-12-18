//! Files travel as pieces of at most 256 KB, so no single message is large
//! (Steam caps messages at 512 KB) and the relay never holds a whole file.

use crate::sha256::sha256;
use std::collections::BTreeMap;

pub const CHUNK_SIZE: usize = 256 * 1024;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Chunk {
    pub file_id: u64,
    pub index: u32,
    pub count: u32,
    pub total_size: u64,
    /// SHA-256 of the whole file.
    pub sha256: [u8; 32],
    pub data: Vec<u8>,
}

/// Cuts a file into pieces. An empty file is one empty piece.
pub fn split(file_id: u64, data: &[u8]) -> Vec<Chunk> {
    let sum = sha256(data);
    let count = data.len().div_ceil(CHUNK_SIZE).max(1) as u32;
    (0..count)
        .map(|i| {
            let start = i as usize * CHUNK_SIZE;
            let end = (start + CHUNK_SIZE).min(data.len());
            Chunk {
                file_id,
                index: i,
                count,
                total_size: data.len() as u64,
                sha256: sum,
                data: data[start..end].to_vec(),
            }
        })
        .collect()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AssembleError {
    WrongFile,
    BadPiece,
    Incomplete,
    Checksum,
}

/// Rebuilds a file from pieces arriving in any order.
pub struct Assembler {
    file_id: u64,
    count: u32,
    total_size: u64,
    sha256: [u8; 32],
    /// Received pieces by index. A map, not a pre-sized list, so a piece that
    /// claims a huge file cannot make the receiver allocate for it up front.
    pieces: BTreeMap<u32, Vec<u8>>,
}

impl Assembler {
    /// Starts from any piece of the file (only its file details are used).
    pub fn new(any: &Chunk) -> Self {
        Self {
            file_id: any.file_id,
            count: any.count,
            total_size: any.total_size,
            sha256: any.sha256,
            pieces: BTreeMap::new(),
        }
    }

    fn expected_len(&self, index: u32) -> usize {
        let start = index as u64 * CHUNK_SIZE as u64;
        (self.total_size.saturating_sub(start)).min(CHUNK_SIZE as u64) as usize
    }

    pub fn add(&mut self, c: Chunk) -> Result<(), AssembleError> {
        if (c.file_id, c.count, c.total_size, c.sha256) != (self.file_id, self.count, self.total_size, self.sha256) {
            return Err(AssembleError::WrongFile);
        }
        let consistent = self.count as u64 == self.total_size.div_ceil(CHUNK_SIZE as u64).max(1);
        if !consistent || c.index >= self.count || c.data.len() != self.expected_len(c.index) {
            return Err(AssembleError::BadPiece);
        }
        self.pieces.insert(c.index, c.data);
        Ok(())
    }

    /// Piece numbers not received yet, in order.
    /// Pieces in so far.
    pub fn have(&self) -> u32 {
        self.pieces.len() as u32
    }

    pub fn missing(&self) -> Vec<u32> {
        (0..self.count).filter(|i| !self.pieces.contains_key(i)).collect()
    }

    pub fn finish(self) -> Result<Vec<u8>, AssembleError> {
        if self.pieces.len() != self.count as usize {
            return Err(AssembleError::Incomplete);
        }
        let data: Vec<u8> = self.pieces.into_values().flatten().collect();
        if sha256(&data) != self.sha256 {
            return Err(AssembleError::Checksum);
        }
        Ok(data)
    }
}
