//! Zip files with stored (uncompressed) entries, standard library only (DUB-31).
//! Players get the host's whole export as one zip (Jakub, 17 Dec 22:14); videos
//! barely compress, so storing keeps it simple. No zip64: each entry and the
//! whole file stay under 4 GB.

const LOCAL: u32 = 0x0403_4b50;
const CENTRAL: u32 = 0x0201_4b50;
const END: u32 = 0x0605_4b50;
/// Names are UTF-8.
const UTF8: u16 = 0x0800;
/// 1 January 1980, the earliest date a zip can hold.
const DATE: u16 = 0x21;

/// A zip holding these files; names use `/` between folders.
pub fn zip(entries: &[(String, Vec<u8>)]) -> Vec<u8> {
    let mut out = Vec::with_capacity(entries.iter().map(|(n, b)| 30 + n.len() + b.len()).sum::<usize>() + 22);
    let mut central = Vec::new();
    for (name, bytes) in entries {
        let (offset, crc, size) = (out.len() as u32, crc32(bytes), bytes.len() as u32);
        header(&mut out, LOCAL, None, name, crc, size);
        out.extend_from_slice(bytes);
        header(&mut central, CENTRAL, Some(offset), name, crc, size);
    }
    let (at, count) = (out.len() as u32, entries.len() as u16);
    out.extend_from_slice(&central);
    for v in [END.to_le_bytes().as_slice(), &[0; 4], &count.to_le_bytes(), &count.to_le_bytes(), &(central.len() as u32).to_le_bytes(), &at.to_le_bytes(), &[0; 2]] {
        out.extend_from_slice(v);
    }
    out
}

/// A local header, or a central directory one when it has the local header's offset.
fn header(out: &mut Vec<u8>, sig: u32, offset: Option<u32>, name: &str, crc: u32, size: u32) {
    out.extend_from_slice(&sig.to_le_bytes());
    if offset.is_some() {
        out.extend_from_slice(&20u16.to_le_bytes());
    }
    for v in [20u16, UTF8, 0, 0, DATE] {
        out.extend_from_slice(&v.to_le_bytes());
    }
    for v in [crc, size, size] {
        out.extend_from_slice(&v.to_le_bytes());
    }
    out.extend_from_slice(&(name.len() as u16).to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes());
    if let Some(offset) = offset {
        // Comment length, first disk, internal and external attributes.
        out.extend_from_slice(&[0; 10]);
        out.extend_from_slice(&offset.to_le_bytes());
    }
    out.extend_from_slice(name.as_bytes());
}

/// The files in a zip this module made, or `None` if it isn't one.
pub fn unzip(bytes: &[u8]) -> Option<Vec<(String, Vec<u8>)>> {
    let u16_at = |i: usize| bytes.get(i..i + 2).map(|b| u16::from_le_bytes([b[0], b[1]]));
    let u32_at = |i: usize| bytes.get(i..i + 4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]));
    let mut files = Vec::new();
    let mut at = 0;
    loop {
        match u32_at(at)? {
            LOCAL => {}
            CENTRAL | END if at > 0 || bytes.len() >= 22 => return Some(files),
            _ => return None,
        }
        if u16_at(at + 8)? != 0 {
            return None; // compressed: not one of ours
        }
        let (crc, size) = (u32_at(at + 14)?, u32_at(at + 22)? as usize);
        let (name_len, extra) = (u16_at(at + 26)? as usize, u16_at(at + 28)? as usize);
        let name = String::from_utf8(bytes.get(at + 30..at + 30 + name_len)?.to_vec()).ok()?;
        let start = at + 30 + name_len + extra;
        let data = bytes.get(start..start + size)?;
        if crc32(data) != crc {
            return None;
        }
        files.push((name, data.to_vec()));
        at = start + size;
    }
}

/// CRC-32 as zip uses it (IEEE, reflected).
fn crc32(bytes: &[u8]) -> u32 {
    let mut table = [0u32; 256];
    for (i, t) in table.iter_mut().enumerate() {
        let mut c = i as u32;
        for _ in 0..8 {
            c = if c & 1 != 0 { 0xEDB8_8320 ^ (c >> 1) } else { c >> 1 };
        }
        *t = c;
    }
    !bytes.iter().fold(!0u32, |c, &b| table[((c ^ b as u32) & 0xff) as usize] ^ (c >> 8))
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

    // Python's zipfile and Windows refused the first zips: the central directory had two bytes too many.
    #[test]
    fn the_central_directory_is_where_its_end_says_and_names_each_file() {
        let z = zip(&files());
        let end = z.len() - 22;
        let mut at = u32::from_le_bytes(z[end + 16..end + 20].try_into().unwrap()) as usize;
        let mut offsets = vec![];
        for (name, _) in files() {
            assert_eq!(&z[at..at + 4], b"PK\x01\x02");
            let n = u16::from_le_bytes([z[at + 28], z[at + 29]]) as usize;
            offsets.push(u32::from_le_bytes(z[at + 42..at + 46].try_into().unwrap()) as usize);
            assert_eq!(&z[at + 46..at + 46 + n], name.as_bytes());
            at += 46 + n;
        }
        assert_eq!(at, end, "the end follows the last entry");
        for o in offsets {
            assert_eq!(&z[o..o + 4], b"PK\x03\x04", "each entry points at its local header");
        }
    }

    #[test]
    fn anything_else_is_not_a_zip() {
        assert_eq!(unzip(b"not a zip"), None);
        assert_eq!(unzip(&[]), None);
    }
}
