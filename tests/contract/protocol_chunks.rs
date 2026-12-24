//! AC4-AC6: files travel as 256 KB pieces, in any order, checked by SHA-256.

use letsdubit_protocol::chunk::{split, Assembler, AssembleError, Chunk, CHUNK_SIZE};
use letsdubit_protocol::{Payload, sha256};

fn file(len: usize) -> Vec<u8> {
    (0..len).map(|i| (i * 31 % 251) as u8).collect()
}

fn rebuild(chunks: Vec<Chunk>) -> Result<Vec<u8>, AssembleError> {
    let mut asm = Assembler::new(&chunks[0]);
    for c in chunks {
        asm.add(c)?;
    }
    asm.finish()
}

#[test]
fn any_size_round_trips_in_any_order() {
    for len in [0, 1, CHUNK_SIZE - 1, CHUNK_SIZE, CHUNK_SIZE + 1, 3 * CHUNK_SIZE, 1_000_003] {
        let data = file(len);
        let mut chunks = split(42, data.clone());
        assert!(chunks.iter().all(|c| c.data.len() <= CHUNK_SIZE), "len {len}");
        assert_eq!(chunks.len(), len.div_ceil(CHUNK_SIZE).max(1), "len {len}");
        chunks.reverse();
        assert_eq!(rebuild(chunks), Ok(data), "len {len}");
    }
}

#[test]
fn every_chunk_carries_the_file_details() {
    let data = file(2 * CHUNK_SIZE + 5);
    let chunks = split(7, data.clone());
    for (i, c) in chunks.iter().enumerate() {
        assert_eq!((c.file_id, c.index, c.count, c.total_size), (7, i as u32, 3, data.len() as u64));
        assert_eq!(c.sha256, sha256(&data));
    }
}

#[test]
fn missing_pieces_are_counted() {
    let chunks = split(1, file(5 * CHUNK_SIZE));
    let mut asm = Assembler::new(&chunks[0]);
    for c in chunks.into_iter().filter(|c| c.index != 1 && c.index != 3) {
        asm.add(c).unwrap();
    }
    assert_eq!((asm.have(), asm.complete()), ((3, 5), false));
    assert_eq!(asm.finish(), Err(AssembleError::Incomplete));
}

#[test]
fn changed_data_fails_the_checksum() {
    let mut chunks = split(1, file(CHUNK_SIZE + 10));
    chunks[1].data[3] ^= 0xFF;
    assert_eq!(rebuild(chunks), Err(AssembleError::Checksum));
}

#[test]
fn a_chunk_from_another_file_is_refused() {
    let a = split(1, file(10));
    let b = split(2, file(10));
    let mut asm = Assembler::new(&a[0]);
    assert_eq!(asm.add(b[0].clone()), Err(AssembleError::WrongFile));
}

#[test]
fn a_duplicate_chunk_is_harmless() {
    let chunks = split(1, file(CHUNK_SIZE + 1));
    let mut asm = Assembler::new(&chunks[0]);
    asm.add(chunks[0].clone()).unwrap();
    asm.add(chunks[0].clone()).unwrap();
    asm.add(chunks[1].clone()).unwrap();
    assert_eq!(asm.finish(), Ok(file(CHUNK_SIZE + 1)));
}

#[test]
fn chunk_payloads_round_trip() {
    for c in split(9, file(CHUNK_SIZE + 3)) {
        let p = Payload::Chunk(c);
        assert_eq!(Payload::decode(&p.encode()), Ok(p.clone()));
    }
    let m = Payload::Message(br#"{"type":"Hello"}"#.to_vec());
    assert_eq!(Payload::decode(&m.encode()), Ok(m.clone()));
}

#[test]
fn a_chunk_payload_fits_in_one_frame() {
    use letsdubit_protocol::{ClientFrame, Route};
    let c = split(9, file(CHUNK_SIZE)).remove(0);
    let frame = ClientFrame::Send { to: Route::AllPlayers, payload: Payload::Chunk(c).encode() };
    assert!(ClientFrame::decode(&frame.encode()).is_ok());
}

#[test]
fn a_piece_with_an_inconsistent_count_is_refused() {
    let mut c = split(1, file(10)).remove(0);
    c.count = u32::MAX;
    let mut asm = Assembler::new(&c);
    assert_eq!(asm.add(c), Err(AssembleError::BadPiece));
}

/// DUB-119: a file too big for memory is read as its pieces go.
#[test]
fn a_file_read_as_it_goes_is_the_same_file() {
    use letsdubit_protocol::chunk::{File, Source};
    use std::sync::{atomic::{AtomicUsize, Ordering}, Arc};
    struct Disk(Vec<u8>, Arc<AtomicUsize>);
    impl Source for Disk {
        fn size(&self) -> u64 {
            self.0.len() as u64
        }
        fn read(&self, at: u64, len: usize) -> std::io::Result<Vec<u8>> {
            self.1.fetch_max(len, Ordering::Relaxed);
            self.0.read(at, len)
        }
    }
    for len in [0, 1, CHUNK_SIZE, 2 * CHUNK_SIZE + 5] {
        let most = Arc::new(AtomicUsize::new(0));
        let f = File::open(Disk(file(len), most.clone())).unwrap();
        let pieces: Vec<Chunk> = (0..f.count()).map(|i| f.piece(9, i).unwrap()).collect();
        assert_eq!(pieces, split(9, file(len)), "len {len}");
        assert!(most.load(Ordering::Relaxed) <= CHUNK_SIZE, "a piece at a time");
    }
}
