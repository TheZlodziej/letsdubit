//! Files travel as pieces of at most 256 KB, so no single message is large
//! (Steam caps messages at 512 KB) and the relay never holds a whole file.

use crate::sha256::{sha256, Sha256};
use std::collections::BTreeMap;
use std::io;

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

/// Where a file's bytes are read from as its pieces go: memory, or a file on disk too big for it (DUB-119).
pub trait Source: Send + Sync {
    fn size(&self) -> u64;
    /// The `len` bytes from `at` on.
    fn read(&self, at: u64, len: usize) -> io::Result<Vec<u8>>;
}

impl Source for Vec<u8> {
    fn size(&self) -> u64 {
        self.len() as u64
    }

    fn read(&self, at: u64, len: usize) -> io::Result<Vec<u8>> {
        let part = usize::try_from(at).ok().and_then(|at| self.get(at..at.checked_add(len)?));
        part.map(<[u8]>::to_vec).ok_or_else(|| io::ErrorKind::UnexpectedEof.into())
    }
}

/// A file ready to be sent: hashed once, each piece cut out only when it goes.
pub struct File {
    source: Box<dyn Source>,
    sha256: [u8; 32],
}

impl From<Vec<u8>> for File {
    fn from(data: Vec<u8>) -> Self {
        Self { sha256: sha256(&data), source: Box::new(data) }
    }
}

impl File {
    /// Reads the file through once, a piece at a time, for its hash.
    pub fn open(source: impl Source + 'static) -> io::Result<Self> {
        let mut hash = Sha256::default();
        for index in 0..count(source.size()) {
            hash.update(&read_piece(&source, index)?);
        }
        Ok(Self { source: Box::new(source), sha256: hash.finish() })
    }

    pub fn sha256(&self) -> [u8; 32] {
        self.sha256
    }

    pub fn size(&self) -> u64 {
        self.source.size()
    }

    /// How many pieces it goes in; an empty file is one empty piece.
    pub fn count(&self) -> u32 {
        count(self.size())
    }

    /// Piece `index` of the file, sent as `file_id`.
    pub fn piece(&self, file_id: u64, index: u32) -> io::Result<Chunk> {
        Ok(Chunk { file_id, index, count: self.count(), total_size: self.size(), sha256: self.sha256, data: read_piece(&*self.source, index)? })
    }
}

fn count(size: u64) -> u32 {
    size.div_ceil(CHUNK_SIZE as u64).max(1) as u32
}

fn read_piece(source: &dyn Source, index: u32) -> io::Result<Vec<u8>> {
    let at = index as u64 * CHUNK_SIZE as u64;
    source.read(at, source.size().saturating_sub(at).min(CHUNK_SIZE as u64) as usize)
}

/// Cuts a file into all its pieces.
pub fn split(file_id: u64, data: Vec<u8>) -> Vec<Chunk> {
    let file = File::from(data);
    (0..file.count()).map(|i| file.piece(file_id, i).expect("it's in memory")).collect()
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

    pub fn file_id(&self) -> u64 {
        self.file_id
    }

    /// The first piece that isn't in yet: how many are in when they come in order.
    pub fn next(&self) -> u32 {
        (0..self.count).find(|i| !self.pieces.contains_key(i)).unwrap_or(self.count)
    }

    /// Pieces in so far, and how many the file has.
    pub fn have(&self) -> (u32, u32) {
        (self.pieces.len() as u32, self.count)
    }

    /// Whether every piece is in.
    pub fn complete(&self) -> bool {
        self.pieces.len() == self.count as usize
    }

    pub fn finish(self) -> Result<Vec<u8>, AssembleError> {
        if !self.complete() {
            return Err(AssembleError::Incomplete);
        }
        let mut data = Vec::with_capacity(self.pieces.values().map(Vec::len).sum());
        for piece in self.pieces.into_values() {
            data.extend_from_slice(&piece);
        }
        if sha256(&data) != self.sha256 {
            return Err(AssembleError::Checksum);
        }
        Ok(data)
    }
}
