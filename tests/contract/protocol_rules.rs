//! AC7, AC8: names and lobby codes.

use dubparty_protocol::{name_key, normalize_code, validate_name, NameError, CODE_LEN, MAX_PLAYERS};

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

#[test]
fn names_compare_ignoring_case() {
    assert_eq!(name_key("Jakub"), name_key("jAKUB"));
    assert_ne!(name_key("Jakub"), name_key("Jakob"));
}

#[test]
fn codes_ignore_case_and_spaces() {
    assert_eq!(normalize_code(" k7q p2m "), Some("K7QP2M".to_string()));
    assert_eq!(CODE_LEN, 6);
}

#[test]
fn invalid_codes_are_refused() {
    assert_eq!(normalize_code("K7QP2"), None);
    assert_eq!(normalize_code("K7QP2MM"), None);
    assert_eq!(normalize_code("K0QP2M"), None, "0 is a look-alike");
    assert_eq!(normalize_code("KIQP2M"), None, "I is a look-alike");
    assert_eq!(normalize_code("K7QP2!"), None);
}

#[test]
fn a_lobby_holds_eight_players() {
    assert_eq!(MAX_PLAYERS, 8);
}
