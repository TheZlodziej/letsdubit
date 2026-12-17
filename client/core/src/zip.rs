//! Zip files with stored (uncompressed) entries, standard library only (DUB-31).
//! Players get the host's whole export as one zip (Jakub, 17 Dec 22:14); videos
//! barely compress, so storing keeps it simple. No zip64: each entry and the
//! whole file stay under 4 GB.

/// A zip holding these files; names use `/` between folders.
pub fn zip(entries: &[(String, Vec<u8>)]) -> Vec<u8> {
    let _ = entries;
    Vec::new()
}

/// The files in a zip this module made, or `None` if it isn't one.
pub fn unzip(bytes: &[u8]) -> Option<Vec<(String, Vec<u8>)>> {
    let _ = bytes;
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn files() -> Vec<(String, Vec<u8>)> {
        vec![
            ("Space Pirates 2026-12-17/Space Pirates (dubbed).mp4".into(), vec![7u8; 70_000]),
            ("Space Pirates 2026-12-17/subtitles/dubbed.srt".into(), b"1\n".to_vec()),
            ("Space Pirates 2026-12-17/empty.txt".into(), vec![]),
        ]
    }

    #[test]
    fn what_goes_in_comes_out() {
        assert_eq!(unzip(&zip(&files())), Some(files()));
    }

    #[test]
    fn other_programs_can_open_it() {
        let z = zip(&files());
        assert_eq!(&z[..4], b"PK\x03\x04", "a local file header first");
        let end = z.len() - 22;
        assert_eq!(&z[end..end + 4], b"PK\x05\x06", "the end of the central directory last");
        assert_eq!(u16::from_le_bytes([z[end + 10], z[end + 11]]), 3, "three entries");
        // The CRC-32 of "1\n", as every zip tool computes it.
        let at = z.windows(2).position(|w| w == b"1\n").unwrap();
        let header = at - 30 - "Space Pirates 2026-12-17/subtitles/dubbed.srt".len();
        assert_eq!(u32::from_le_bytes(z[header + 14..header + 18].try_into().unwrap()), 0x6751_fc53);
    }

    #[test]
    fn anything_else_is_not_a_zip() {
        assert_eq!(unzip(b"not a zip"), None);
        assert_eq!(unzip(&[]), None);
    }
}
