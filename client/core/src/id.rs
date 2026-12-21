//! Ids of characters and lines: UUIDs, held as their 16 bytes (DUB-60).
//! They're text only where they're written down: the project's files, the messages to players and the UI.

use crate::ports::Random;
use std::fmt;

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Id([u8; 16]);

impl Id {
    /// A fresh random (version 4) UUID.
    pub fn new(random: &mut impl Random) -> Self {
        let mut b = [0u8; 16];
        random.fill(&mut b);
        Self::versioned(b, 4)
    }

    /// A UUID written as 32 hex digits in groups of 8-4-4-4-12, either case.
    pub fn parse(text: &str) -> Option<Self> {
        let groups: Vec<&str> = text.split('-').collect();
        if groups.iter().map(|g| g.len()).ne([8, 4, 4, 4, 12]) {
            return None;
        }
        let hex: String = groups.concat();
        if !hex.bytes().all(|c| c.is_ascii_hexdigit()) {
            return None;
        }
        let mut b = [0u8; 16];
        for (i, byte) in b.iter_mut().enumerate() {
            *byte = u8::from_str_radix(hex.get(i * 2..i * 2 + 2)?, 16).ok()?;
        }
        Some(Self(b))
    }

    /// An id as a file or message has it: a UUID, or an older id (`v1`, `l1`, anything else) as the same fixed
    /// (version 8) UUID every time, so every file that names it agrees.
    pub fn read(text: &str) -> Self {
        Self::parse(text).unwrap_or_else(|| {
            // 128-bit FNV-1a: the same everywhere and in every version, unlike std's hasher.
            let mut h: u128 = 0x6c62272e07bb014262b821756295c58d;
            for byte in text.bytes() {
                h = (h ^ byte as u128).wrapping_mul(0x0000000001000000000000000000013b);
            }
            Self::versioned(h.to_be_bytes(), 8)
        })
    }

    fn versioned(mut b: [u8; 16], version: u8) -> Self {
        b[6] = (b[6] & 0x0f) | (version << 4);
        b[8] = (b[8] & 0x3f) | 0x80;
        Self(b)
    }
}

/// Lowercase with dashes, as `crypto.randomUUID()` writes it.
impl fmt::Display for Id {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for (i, byte) in self.0.iter().enumerate() {
            if matches!(i, 4 | 6 | 8 | 10) {
                f.write_str("-")?;
            }
            write!(f, "{byte:02x}")?;
        }
        Ok(())
    }
}

impl fmt::Debug for Id {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        fmt::Display::fmt(self, f)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Hands out 0, 1, 2, … so two ids in a row differ.
    struct Counting(u8);
    impl Random for Counting {
        fn fill(&mut self, buf: &mut [u8]) {
            for b in buf {
                *b = self.0;
                self.0 = self.0.wrapping_add(1);
            }
        }
    }

    fn is_v4(text: &str) -> bool {
        let parts: Vec<&str> = text.split('-').collect();
        parts.iter().map(|p| p.len()).collect::<Vec<_>>() == [8, 4, 4, 4, 12]
            && text.chars().all(|c| c == '-' || c.is_ascii_digit() || ('a'..='f').contains(&c))
            && parts[2].starts_with('4')
            && parts[3].starts_with(['8', '9', 'a', 'b'])
    }

    #[test]
    fn a_new_id_is_a_version_4_uuid_from_the_random_bytes() {
        let mut r = Counting(0);
        let (a, b) = (Id::new(&mut r), Id::new(&mut r));
        assert_eq!(a.to_string(), "00010203-0405-4607-8809-0a0b0c0d0e0f");
        assert!(is_v4(&b.to_string()), "{b}");
        assert_ne!(a, b);
    }

    #[test]
    fn a_uuid_reads_back_as_the_same_text_in_lowercase() {
        let text = "3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c";
        assert_eq!(Id::parse(text).map(|i| i.to_string()).as_deref(), Some(text));
        assert_eq!(Id::read(&text.to_uppercase()).to_string(), text);
        assert_eq!(Id::read(text), Id::parse(text).unwrap());
    }

    #[test]
    fn what_is_not_a_uuid_does_not_parse() {
        for bad in ["", "v1", "l12", "3f2b8c1e9a4d4e7fb2c61d0e5a9f8b7c", "3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7", "3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7g", "3f2b8c1e-9a4d-4e7f-b2c61-d0e5a9f8b7c"] {
            assert_eq!(Id::parse(bad), None, "{bad}");
        }
    }

    #[test]
    fn an_older_id_reads_as_the_same_uuid_every_time() {
        let v1 = Id::read("v1");
        assert_eq!(Id::read("v1"), v1);
        assert_eq!(Id::parse(&v1.to_string()), Some(v1));
        assert_eq!(&v1.to_string()[14..15], "8", "version 8: made, not random");
        let others = ["v2", "l1", "l2", "lkq3x-9f2a", ""].map(Id::read);
        for (i, a) in others.iter().enumerate() {
            assert_ne!(*a, v1);
            assert!(others[i + 1..].iter().all(|b| b != a));
        }
    }
}
