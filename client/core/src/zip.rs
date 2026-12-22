//! Zip files with stored (uncompressed) entries, standard library only (DUB-31).
//! Players get the host's whole export as one zip (Jakub, 17 Dec 22:14); videos
//! barely compress, so storing keeps it simple. No zip64: each entry and the
//! whole file stay under 4 GB.
//!
//! Project files (DUB-52) hold whole videos, so `ZipWriter` and `read_each` stream
//! one file at a time instead of holding the zip in memory.

use std::io::{self, Read, Seek, SeekFrom, Write};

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

/// `CRC[n][b]`: what the byte `b` does to a CRC-32 when `n` more bytes follow it.
const CRC: [[u32; 256]; 8] = {
    let mut table = [[0u32; 256]; 8];
    let mut i = 0;
    while i < 8 * 256 {
        let (n, b) = (i / 256, i % 256);
        if n == 0 {
            let mut c = b as u32;
            let mut k = 0;
            while k < 8 {
                c = if c & 1 != 0 { 0xEDB8_8320 ^ (c >> 1) } else { c >> 1 };
                k += 1;
            }
            table[0][b] = c;
        } else {
            let before = table[n - 1][b];
            table[n][b] = table[0][(before & 0xff) as usize] ^ (before >> 8);
        }
        i += 1;
    }
    table
};

/// Carries a CRC-32 on as more bytes come (start from `!0`, finish with `!`), eight bytes at a time.
fn crc_more(mut c: u32, bytes: &[u8]) -> u32 {
    let mut eights = bytes.chunks_exact(8);
    for b in &mut eights {
        let x = (u64::from_le_bytes(b.try_into().unwrap()) ^ c as u64).to_le_bytes();
        c = (0..8).fold(0, |c, i| c ^ CRC[7 - i][x[i] as usize]);
    }
    eights.remainder().iter().fold(c, |c, &b| CRC[0][((c ^ b as u32) & 0xff) as usize] ^ (c >> 8))
}

/// CRC-32 as zip uses it (IEEE, reflected).
fn crc32(bytes: &[u8]) -> u32 {
    !crc_more(!0, bytes)
}

fn bad(why: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, why.to_string())
}

/// A name that stays inside the folder it's unpacked into: relative, `/` between parts, no `..`.
pub fn safe_name(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('/')
        && !name.contains(['\\', ':', '\0'])
        && name.split('/').all(|part| !part.is_empty() && part != "." && part != "..")
}

/// Writes a zip one file at a time straight to `out`, then its central directory on `finish`.
pub struct ZipWriter<W: Write + Seek> {
    out: W,
    central: Vec<u8>,
    count: u16,
}

impl<W: Write + Seek> ZipWriter<W> {
    pub fn new(out: W) -> Self {
        Self { out, central: Vec::new(), count: 0 }
    }

    /// Adds `name` with everything `data` reads. Files and the zip stay under 4 GB.
    pub fn add(&mut self, name: &str, data: &mut impl Read) -> io::Result<()> {
        if !safe_name(name) {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, format!("bad name in a zip: {name}")));
        }
        let too_big = || io::Error::other("a file over 4 GB can't go in a project file");
        let offset = u32::try_from(self.out.stream_position()?).map_err(|_| too_big())?;
        let mut head = Vec::with_capacity(30 + name.len());
        header(&mut head, LOCAL, None, name, 0, 0);
        self.out.write_all(&head)?;
        let (mut crc, mut size, mut buf) = (!0u32, 0u64, vec![0u8; 1 << 16]);
        loop {
            let n = match data.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => n,
                Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
                Err(e) => return Err(e),
            };
            crc = crc_more(crc, &buf[..n]);
            size += n as u64;
            self.out.write_all(&buf[..n])?;
        }
        let (crc, size) = (!crc, u32::try_from(size).map_err(|_| too_big())?);
        let end = self.out.stream_position()?;
        u32::try_from(end).map_err(|_| too_big())?;
        // The header went out before the size was known: fill in CRC and sizes.
        self.out.seek(SeekFrom::Start(offset as u64 + 14))?;
        for v in [crc, size, size] {
            self.out.write_all(&v.to_le_bytes())?;
        }
        self.out.seek(SeekFrom::Start(end))?;
        header(&mut self.central, CENTRAL, Some(offset), name, crc, size);
        self.count = self.count.checked_add(1).ok_or_else(|| io::Error::other("too many files for a zip"))?;
        Ok(())
    }

    /// Writes the central directory; gives back the writer.
    pub fn finish(mut self) -> io::Result<W> {
        let at = u32::try_from(self.out.stream_position()?).map_err(|_| io::Error::other("a project file can't be over 4 GB"))?;
        let mut end = std::mem::take(&mut self.central);
        for v in [END.to_le_bytes().as_slice(), &[0; 4], &self.count.to_le_bytes(), &self.count.to_le_bytes(), &(end.len() as u32).to_le_bytes(), &at.to_le_bytes(), &[0; 2]] {
            end.extend_from_slice(v);
        }
        self.out.write_all(&end)?;
        self.out.flush()?;
        Ok(self.out)
    }
}

/// Hands each file of a zip of stored entries to `put` with a reader of its bytes, in order.
/// Fails with `InvalidData` for anything else: compressed entries, a wrong CRC, a name that
/// would leave its folder, or bytes that aren't a zip.
pub fn read_each<R: Read + Seek>(zip: &mut R, mut put: impl FnMut(&str, &mut dyn Read) -> io::Result<()>) -> io::Result<()> {
    walk(zip, |name, data| put(name, data).map(|_| true))
}

/// The first file of a zip of stored entries, without reading the rest (DUB-52: a project
/// file starts with its letsdubit.json). One over `max` bytes is refused.
pub fn read_first<R: Read + Seek>(zip: &mut R, max: u64) -> io::Result<(String, Vec<u8>)> {
    let mut first = None;
    walk(zip, |name, data| {
        let mut bytes = vec![];
        data.take(max + 1).read_to_end(&mut bytes)?;
        if bytes.len() as u64 > max {
            return Err(bad("the first file is too big"));
        }
        first = Some((name.to_string(), bytes));
        Ok(false)
    })?;
    first.ok_or_else(|| bad("an empty zip"))
}

/// `read_each`, until `put` says to stop (false). The file it stopped at is still checked.
fn walk<R: Read + Seek>(zip: &mut R, mut put: impl FnMut(&str, &mut dyn Read) -> io::Result<bool>) -> io::Result<()> {
    let mut at = zip.seek(SeekFrom::Start(0))?;
    let mut first = true;
    loop {
        let mut head = [0u8; 30];
        if let Err(e) = zip.read_exact(&mut head[..4]) {
            return Err(if e.kind() == io::ErrorKind::UnexpectedEof { bad("not a zip") } else { e });
        }
        let u16_at = |h: &[u8; 30], i: usize| u16::from_le_bytes([h[i], h[i + 1]]);
        let u32_at = |h: &[u8; 30], i: usize| u32::from_le_bytes([h[i], h[i + 1], h[i + 2], h[i + 3]]);
        match u32_at(&head, 0) {
            LOCAL => {}
            CENTRAL | END if !first => return Ok(()),
            _ => return Err(bad("not a zip")),
        }
        first = false;
        zip.read_exact(&mut head[4..]).map_err(|_| bad("the zip is cut off"))?;
        if u16_at(&head, 8) != 0 {
            return Err(bad("a compressed zip"));
        }
        if u16_at(&head, 6) & 0x08 != 0 {
            return Err(bad("sizes after the data"));
        }
        let (crc, size) = (u32_at(&head, 14), u32_at(&head, 22) as u64);
        let (name_len, extra) = (u16_at(&head, 26) as usize, u16_at(&head, 28) as i64);
        let mut name = vec![0u8; name_len];
        zip.read_exact(&mut name).map_err(|_| bad("the zip is cut off"))?;
        let name = String::from_utf8(name).map_err(|_| bad("a name that isn't UTF-8"))?;
        if !safe_name(&name) {
            return Err(bad("a name that leaves its folder"));
        }
        zip.seek(SeekFrom::Current(extra))?;
        let mut data = Checked { inner: (&mut *zip).take(size), crc: !0 };
        let go_on = put(&name, &mut data)?;
        io::copy(&mut data, &mut io::sink())?;
        if data.inner.limit() != 0 {
            return Err(bad("the zip is cut off"));
        }
        if !data.crc != crc {
            return Err(bad("a damaged file in the zip"));
        }
        if !go_on {
            return Ok(());
        }
        at += 30 + name_len as u64 + extra as u64 + size;
        zip.seek(SeekFrom::Start(at))?;
    }
}

/// Reads through, keeping the CRC-32 of what went by.
struct Checked<R> {
    inner: R,
    crc: u32,
}

impl<R: Read> Read for Checked<R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let n = self.inner.read(buf)?;
        self.crc = crc_more(self.crc, &buf[..n]);
        Ok(n)
    }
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
    fn a_crc_is_the_standard_one_however_the_bytes_come() {
        let text = b"123456789";
        assert_eq!(crc32(text), 0xCBF4_3926, "the value every CRC-32 is checked by");
        for cut in 0..=text.len() {
            assert_eq!(!crc_more(crc_more(!0, &text[..cut]), &text[cut..]), 0xCBF4_3926);
        }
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

    fn streamed(files: &[(String, Vec<u8>)]) -> Vec<u8> {
        let mut w = ZipWriter::new(io::Cursor::new(Vec::new()));
        for (name, bytes) in files {
            w.add(name, &mut bytes.as_slice()).unwrap();
        }
        w.finish().unwrap().into_inner()
    }

    fn read_back(z: Vec<u8>) -> io::Result<Vec<(String, Vec<u8>)>> {
        let mut out = vec![];
        read_each(&mut io::Cursor::new(z), |name, data| {
            let mut bytes = vec![];
            data.read_to_end(&mut bytes)?;
            out.push((name.to_string(), bytes));
            Ok(())
        })?;
        Ok(out)
    }

    /// DUB-52: a project file is written a file at a time; it's the same zip `zip` makes.
    #[test]
    fn a_streamed_zip_is_the_same_zip() {
        assert_eq!(streamed(&files()), zip(&files()));
        assert_eq!(read_back(streamed(&files())).unwrap(), files());
    }

    #[test]
    fn a_file_left_half_read_is_still_checked_and_skipped() {
        let mut names = vec![];
        read_each(&mut io::Cursor::new(streamed(&files())), |name, _| { names.push(name.to_string()); Ok(()) }).unwrap();
        assert_eq!(names.len(), 3);
    }

    #[test]
    fn a_damaged_file_is_refused() {
        let mut z = streamed(&files());
        let at = z.windows(2).position(|w| w == b"1\n").unwrap();
        z[at] = b'2';
        assert_eq!(read_back(z).unwrap_err().kind(), io::ErrorKind::InvalidData);
    }

    #[test]
    fn what_is_not_a_zip_is_refused() {
        for z in [b"not a zip at all, longer than a header".to_vec(), vec![], zip(&files())[..40].to_vec()] {
            assert_eq!(read_back(z).unwrap_err().kind(), io::ErrorKind::InvalidData);
        }
    }

    /// A zip from elsewhere must not write outside the project's folder.
    #[test]
    fn names_that_leave_the_folder_are_refused() {
        for name in ["../evil.txt", "a/../../evil.txt", "/etc/passwd", "C:/x.txt", "a\\b.txt", "a//b", ""] {
            assert!(!safe_name(name), "{name}");
            let z = zip(&[(name.to_string(), b"x".to_vec())]);
            assert_eq!(read_back(z).unwrap_err().kind(), io::ErrorKind::InvalidData, "{name}");
        }
        assert!(safe_name("takes/l1.wav") && safe_name("letsdubit.json"));
        let mut w = ZipWriter::new(io::Cursor::new(Vec::new()));
        assert!(w.add("../x", &mut &b""[..]).is_err());
    }

    #[test]
    fn the_first_file_is_read_alone() {
        let z = streamed(&[("letsdubit.json".into(), b"{}".to_vec()), ("original.mkv".into(), vec![1; 5000])]);
        assert_eq!(read_first(&mut io::Cursor::new(z.clone()), 100).unwrap(), ("letsdubit.json".to_string(), b"{}".to_vec()));
        let big = streamed(&[("original.mkv".into(), vec![1; 5000])]);
        assert_eq!(read_first(&mut io::Cursor::new(big), 100).unwrap_err().kind(), io::ErrorKind::InvalidData);
        assert_eq!(read_first(&mut io::Cursor::new(b"nope, not a zip at all".to_vec()), 100).unwrap_err().kind(), io::ErrorKind::InvalidData);
    }
}
