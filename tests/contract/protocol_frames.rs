//! AC1-AC3: every frame round-trips; bad input is an error, never a panic.

use letsdubit_protocol::{ClientFrame, DecodeError, Device, ErrorCode, PlayerInfo, RelayFrame, Route, MAX_FRAME, VERSION};

fn client_frames() -> Vec<ClientFrame> {
    vec![
        ClientFrame::CreateLobby { install_id: "0b9c3c2e-6d1f-4a7e-9f43-0a1b2c3d4e5f".into(), host_name: "Jakub".into() },
        ClientFrame::ResumeHost { code: "KXR428".into(), host_token: "a".repeat(32) },
        ClientFrame::Join { code: "KXR428".into(), name: "Zoë".into(), device: Device::Browser, key: "new".into(), last: "before".into() },
        ClientFrame::Send { to: Route::Host, payload: vec![] },
        ClientFrame::Send { to: Route::Peer(7), payload: vec![1, 2, 3] },
        ClientFrame::Send { to: Route::AllPlayers, payload: vec![0; 200_000] },
        ClientFrame::Kick { peer: 3 },
        ClientFrame::Leave,
        // DUB-36: renaming yourself in the lobby.
        ClientFrame::Rename { name: "Zoë".into() },
        // DUB-196: whether the lobby waits for a game.
        ClientFrame::Idle { on: true },
        ClientFrame::Idle { on: false },
    ]
}

fn relay_frames() -> Vec<RelayFrame> {
    vec![
        RelayFrame::LobbyCreated { code: "KXR428".into(), host_token: "b".repeat(32) },
        RelayFrame::HostResumed {
            code: "KXR428".into(),
            players: vec![
                PlayerInfo { peer: 1, name: "Marta".into(), device: Device::Desktop, connected: true },
                PlayerInfo { peer: 2, name: "Ola".into(), device: Device::Browser, connected: false },
            ],
        },
        // DUB-220.
        RelayFrame::People { host_name: "Ola".into(), players: vec![PlayerInfo { peer: 1, name: "Marta".into(), device: Device::Browser, connected: false }] },
        RelayFrame::Joined { peer: 4, rejoined: true },
        RelayFrame::PeerJoined { peer: 4, name: "Marta".into(), device: Device::Desktop, rejoined: false },
        RelayFrame::PeerLeft { peer: 4 },
        RelayFrame::PeerAway { peer: 5 },
        RelayFrame::HostAway,
        RelayFrame::HostBack,
        RelayFrame::LobbyClosed,
        RelayFrame::Kicked,
        RelayFrame::Deliver { from: 0, payload: vec![9; 1024] },
        RelayFrame::Error(ErrorCode::NameTaken),
        RelayFrame::Error(ErrorCode::VersionMismatch),
        RelayFrame::Error(ErrorCode::AlreadyInLobby),
        RelayFrame::Error(ErrorCode::LobbyExists),
        RelayFrame::Error(ErrorCode::TooMany),
        RelayFrame::Error(ErrorCode::ServerFull),
        RelayFrame::Closing { seconds: Some(300) },
        RelayFrame::Closing { seconds: Some(0) },
        RelayFrame::Closing { seconds: None },
        RelayFrame::Renamed { peer: 0, name: "Kuba".into() },
        RelayFrame::Renamed { peer: 3, name: "Zoë".into() },
    ]
}

#[test]
fn client_frames_round_trip() {
    for f in client_frames() {
        assert_eq!(ClientFrame::decode(&f.encode()), Ok(f.clone()), "{f:?}");
    }
}

#[test]
fn relay_frames_round_trip() {
    for f in relay_frames() {
        assert_eq!(RelayFrame::decode(&f.encode()), Ok(f.clone()), "{f:?}");
    }
}

#[test]
fn frames_start_with_the_version() {
    assert_eq!(ClientFrame::Leave.encode()[0], VERSION);
    assert_eq!(RelayFrame::HostAway.encode()[0], VERSION);
}

#[test]
fn another_version_is_reported() {
    let mut bytes = ClientFrame::Leave.encode();
    bytes[0] = VERSION + 1;
    assert_eq!(ClientFrame::decode(&bytes), Err(DecodeError::Version(VERSION + 1)));
}

/// DUB-74: whatever a relay of another version answers, older or newer, says the versions differ.
#[test]
fn a_relay_of_another_version_reads_as_a_version_mismatch() {
    for version in [VERSION - 1, VERSION + 1] {
        for bytes in [vec![version, 11, 1], vec![version, 200, 7, 7]] {
            assert_eq!(RelayFrame::decode(&bytes), Ok(RelayFrame::Error(ErrorCode::VersionMismatch)));
        }
    }
}

#[test]
fn truncated_frames_are_errors() {
    for f in client_frames() {
        let bytes = f.encode();
        for cut in 0..bytes.len().min(64) {
            assert!(ClientFrame::decode(&bytes[..cut]).is_err(), "{f:?} cut at {cut}");
        }
    }
    for f in relay_frames() {
        let bytes = f.encode();
        for cut in 0..bytes.len().min(64) {
            assert!(RelayFrame::decode(&bytes[..cut]).is_err(), "{f:?} cut at {cut}");
        }
    }
}

#[test]
fn trailing_bytes_are_errors() {
    let mut bytes = ClientFrame::Leave.encode();
    bytes.push(0);
    assert_eq!(ClientFrame::decode(&bytes), Err(DecodeError::Malformed));
}

#[test]
fn garbage_never_panics() {
    let mut seed = 0x2545_F491_4F6C_DD1Du64;
    for len in 0..512 {
        let bytes: Vec<u8> = (0..len)
            .map(|_| {
                seed ^= seed << 13;
                seed ^= seed >> 7;
                seed ^= seed << 17;
                seed as u8
            })
            .collect();
        let _ = ClientFrame::decode(&bytes);
        let _ = RelayFrame::decode(&bytes);
    }
}

#[test]
fn oversized_frames_are_rejected() {
    let mut bytes = ClientFrame::Send { to: Route::Host, payload: vec![0; MAX_FRAME] }.encode();
    assert_eq!(ClientFrame::decode(&bytes), Err(DecodeError::TooLarge));
    bytes.truncate(MAX_FRAME + 1);
    assert_eq!(ClientFrame::decode(&bytes), Err(DecodeError::TooLarge));
}

#[test]
fn a_length_that_lies_is_an_error_not_an_allocation() {
    // Join with a name length of 4 GB but no data behind it.
    let bytes = [VERSION, 3, 0, 0, 0, 0xFF, 0xFF, 0xFF, 0xFF];
    assert!(ClientFrame::decode(&bytes).is_err());
}
