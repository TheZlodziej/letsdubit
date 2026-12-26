//! DUB-4 AC2: profile rules, checked against the same cases as the UI.

use letsdubit_core::profile::{check_name, check_relay, check_web, join_link, Profile, ProfileError, RelayError, Theme, WebError};
use letsdubit_protocol::NameError;
use serde_json::Value;

fn cases() -> Value {
    let text = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/fixtures/profile-cases.json")).unwrap();
    serde_json::from_str(&text).unwrap()
}

#[test]
fn names_follow_the_shared_cases() {
    for c in cases()["names"].as_array().unwrap() {
        let got = check_name(c["input"].as_str().unwrap());
        let want = match c["error"].as_str() {
            None => None,
            Some("empty") => Some(NameError::Empty),
            Some("too_long") => Some(NameError::TooLong),
            Some("bad_character") => Some(NameError::BadCharacter),
            Some(e) => panic!("unknown error {e}"),
        };
        assert_eq!(got.err(), want, "{c}");
    }
}

#[test]
fn relays_follow_the_shared_cases() {
    for c in cases()["relays"].as_array().unwrap() {
        let got = check_relay(c["input"].as_str().unwrap());
        let want = match c["error"].as_str() {
            None => None,
            Some("empty") => Some(RelayError::Empty),
            Some("scheme") => Some(RelayError::Scheme),
            Some("no_host") => Some(RelayError::NoHost),
            Some("ipv6_brackets") => Some(RelayError::Ipv6Brackets),
            Some(e) => panic!("unknown error {e}"),
        };
        assert_eq!(got.err(), want, "{c}");
    }
}

#[test]
fn join_links_follow_the_shared_cases() {
    for c in cases()["links"].as_array().unwrap() {
        assert_eq!(
            join_link(c["relay"].as_str().unwrap(), c["web"].as_str().unwrap(), c["code"].as_str().unwrap()).as_deref(),
            c["link"].as_str(),
            "{c}"
        );
    }
}

#[test]
fn a_profile_is_built_from_checked_fields() {
    let p = Profile::new(" Jakub ", " wss://dub.example.net/relay ", "", Theme::System, "install-1".into()).unwrap();
    assert_eq!((p.name.as_str(), p.relay_url.as_str()), ("Jakub", "wss://dub.example.net/relay"));
    let bad = Profile::new("", "https://x", "ws://x", Theme::Dark, "install-1".into()).unwrap_err();
    assert_eq!(bad, ProfileError { name: Some(NameError::Empty), relay: Some(RelayError::Scheme), web: Some(WebError::Scheme) });
}

/// Jakub: Copy browser link's base is a setting (dev builds fill in the web app's address).
#[test]
fn browser_link_bases_follow_the_shared_cases() {
    for c in cases()["webs"].as_array().unwrap() {
        let got = check_web(c["input"].as_str().unwrap());
        match c["error"].as_str() {
            None => assert!(got.is_ok(), "{c}"),
            Some("scheme") => assert_eq!(got, Err(WebError::Scheme), "{c}"),
            Some(_) => assert_eq!(got, Err(WebError::NoHost), "{c}"),
        }
    }
}

/// DUB-21 AC3: the setup wizard saves a profile without a relay address.
#[test]
fn a_profile_needs_no_relay_address() {
    let p = Profile::new("Jakub", "", "", Theme::System, "install-1".into()).unwrap();
    assert_eq!(p.relay_url, "");
    // A relay typed in must still be right.
    assert_eq!(Profile::new("Jakub", "http://x", "", Theme::System, "i".into()).unwrap_err().relay, Some(RelayError::Scheme));
}

/// DUB-164 (Jakub, 26 Dec: "I think you can force encrypted one because its safer").
#[test]
fn a_local_partys_server_is_never_reached_unencrypted() {
    use letsdubit_core::profile::local_server;
    assert_eq!(local_server("ws://192.168.1.20:6767"), "local://192.168.1.20:6767");
    assert_eq!(local_server("ws://jakub-pc:6767"), "local://jakub-pc:6767");
    assert_eq!(local_server("wss://192.168.1.20:6767"), "local://192.168.1.20:6767");
    assert_eq!(local_server("wss://[fd00::20]:6767"), "local://[fd00::20]:6767");
    // Its certificate can be checked, so it is.
    assert_eq!(local_server("wss://dub.example.net:8443"), "wss://dub.example.net:8443");
}
