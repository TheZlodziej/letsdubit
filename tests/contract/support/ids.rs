//! Readable ids for tests: the label's letters are the id's bytes.

use super::Id;

pub fn named(label: &str) -> Id {
    let mut hex: String = label.bytes().map(|b| format!("{b:02x}")).collect();
    assert!(hex.len() <= 32, "a test id has at most 16 letters: {label}");
    while hex.len() < 32 {
        hex.push('0');
    }
    Id::parse(&format!("{}-{}-{}-{}-{}", &hex[..8], &hex[8..12], &hex[12..16], &hex[16..20], &hex[20..])).unwrap()
}
