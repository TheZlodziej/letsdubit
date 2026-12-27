//! AC7, AC8: names and lobby codes.

use letsdubit_protocol::{clean_name, display_code, name_key, normalize_code, validate_name, NameError, CODE_LEN, MAX_PLAYERS};

#[test]
fn names_are_trimmed_and_limited() {
    assert_eq!(validate_name("  Jakub "), Ok("Jakub".to_string()));
    assert_eq!(validate_name("Zoë"), Ok("Zoë".to_string()));
    assert_eq!(validate_name(&"x".repeat(24)), Ok("x".repeat(24)));
    assert_eq!(validate_name(""), Err(NameError::Empty));
    assert_eq!(validate_name("   "), Err(NameError::Empty));
    assert_eq!(validate_name(&"x".repeat(25)), Err(NameError::TooLong));
    assert_eq!(validate_name("a\u{0007}b"), Err(NameError::BadCharacter));
}

/// DUB-196: a name made of any text keeps what is allowed in one.
#[test]
fn a_name_is_cleaned_of_what_is_not_allowed() {
    assert_eq!(clean_name("  \u{1f525} Zażółć\tgęślą \u{202e}jaźń | 2 <3 ", 80), "Zażółć gęślą jaźń 2 3");
    assert_eq!(clean_name(&"ab ".repeat(20), 24), "ab ab ab ab ab ab ab ab");
    assert_eq!(clean_name("\u{1f525}\u{200b}", 24), "");
}

#[test]
fn names_compare_ignoring_case() {
    assert_eq!(name_key("Jakub"), name_key("jAKUB"));
    assert_ne!(name_key("Jakub"), name_key("Jakob"));
}

#[test]
fn codes_ignore_case_and_spaces() {
    assert_eq!(normalize_code(" kxr 428 "), Some("KXR428".to_string()));
    assert_eq!(normalize_code("kxr-428"), Some("KXR428".to_string()));
    assert_eq!(display_code("KXR428"), "KXR-428");
    assert_eq!(CODE_LEN, 6);
}

#[test]
fn invalid_codes_are_refused() {
    assert_eq!(normalize_code("KXR42"), None);
    assert_eq!(normalize_code("KXR4288"), None);
    assert_eq!(normalize_code("KXR408"), None, "0 is a look-alike");
    assert_eq!(normalize_code("KIR428"), None, "I is a look-alike");
    assert_eq!(normalize_code("428KXR"), None, "letters come first");
    assert_eq!(normalize_code("KXR42!"), None);
}

#[test]
fn a_lobby_holds_eight_players() {
    assert_eq!(MAX_PLAYERS, 8);
}
