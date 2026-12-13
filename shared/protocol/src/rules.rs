//! Player names and lobby codes.

pub const MAX_PLAYERS: usize = 8;
pub const MAX_NAME_CHARS: usize = 24;
pub const CODE_LEN: usize = 6;
/// No 0/O or 1/I, so codes can be read out loud and typed without mistakes.
pub const CODE_ALPHABET: &[u8; 32] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NameError {
    Empty,
    TooLong,
    BadCharacter,
}

/// Trims a name and checks it. Returns the name as it should be shown.
pub fn validate_name(raw: &str) -> Result<String, NameError> {
    let name = raw.trim();
    if name.is_empty() {
        return Err(NameError::Empty);
    }
    if name.chars().count() > MAX_NAME_CHARS {
        return Err(NameError::TooLong);
    }
    if name.chars().any(char::is_control) {
        return Err(NameError::BadCharacter);
    }
    Ok(name.to_string())
}

/// Key for comparing names: "Jakub" and "jakub" are the same player.
pub fn name_key(name: &str) -> String {
    name.trim().to_lowercase()
}

/// Uppercases, drops spaces, and checks length and alphabet.
pub fn normalize_code(raw: &str) -> Option<String> {
    let code: String = raw.chars().filter(|c| !c.is_whitespace()).collect::<String>().to_uppercase();
    let ok = code.len() == CODE_LEN && code.bytes().all(|b| CODE_ALPHABET.contains(&b));
    ok.then_some(code)
}
