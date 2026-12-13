//! Player names and lobby codes.

pub const MAX_PLAYERS: usize = 8;
pub const MAX_NAME_CHARS: usize = 24;
/// Codes are three letters and three digits, shown as "KXR-428" (design canvas, H4 Lobby).
pub const CODE_LEN: usize = 6;
/// Letters without I and O, digits without 0 and 1, so codes can be read out loud.
pub const CODE_LETTERS: &[u8; 24] = b"ABCDEFGHJKLMNPQRSTUVWXYZ";
pub const CODE_DIGITS: &[u8; 8] = b"23456789";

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

/// Uppercases, drops spaces and dashes, and checks the letters-then-digits shape.
/// Returns the code without the dash ("KXR428").
pub fn normalize_code(raw: &str) -> Option<String> {
    let code: String = raw
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .collect::<String>()
        .to_uppercase();
    let b = code.as_bytes();
    let ok = b.len() == CODE_LEN
        && b[..3].iter().all(|c| CODE_LETTERS.contains(c))
        && b[3..].iter().all(|c| CODE_DIGITS.contains(c));
    ok.then_some(code)
}

/// "KXR428" as players see it: "KXR-428".
pub fn display_code(code: &str) -> String {
    if code.len() == CODE_LEN { format!("{}-{}", &code[..3], &code[3..]) } else { code.to_string() }
}
