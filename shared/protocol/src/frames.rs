//! Frames between clients and the relay. Every frame is `[VERSION][kind][fields]`.

use crate::wire::{Reader, Writer};

/// The version of everything apps send each other. Raise it whenever a frame or a party message (`codec-json`)
/// changes: apps of different versions then say so instead of misreading each other (DUB-74).
pub const VERSION: u8 = 4;
/// Largest frame accepted: one 256 KB file piece plus headers.
pub const MAX_FRAME: usize = crate::chunk::CHUNK_SIZE + 4096;

/// A connection inside a lobby. The host is always peer 0.
pub type PeerId = u32;
pub const HOST: PeerId = 0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DecodeError {
    /// The frame was made by another protocol version.
    Version(u8),
    TooLarge,
    Malformed,
}

/// Where the relay should forward a payload.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Route {
    Host,
    Peer(PeerId),
    AllPlayers,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ErrorCode {
    VersionMismatch = 1,
    Malformed = 2,
    TooLarge = 3,
    NoSuchLobby = 4,
    NameTaken = 5,
    NameInvalid = 6,
    LobbyFull = 7,
    NotHost = 8,
    BadToken = 9,
    NotInLobby = 10,
    NoSuchPeer = 11,
    AlreadyInLobby = 12,
    /// A server that holds one lobby has one already (DUB-31).
    LobbyExists = 13,
    /// Too many lobbies or connections come from this address (DUB-196).
    TooMany = 14,
    /// The server has as many lobbies as it takes (DUB-196).
    ServerFull = 15,
}

impl ErrorCode {
    fn from_u8(v: u8) -> Result<Self, DecodeError> {
        use ErrorCode::*;
        Ok(match v {
            1 => VersionMismatch,
            2 => Malformed,
            3 => TooLarge,
            4 => NoSuchLobby,
            5 => NameTaken,
            6 => NameInvalid,
            7 => LobbyFull,
            8 => NotHost,
            9 => BadToken,
            10 => NotInLobby,
            11 => NoSuchPeer,
            12 => AlreadyInLobby,
            13 => LobbyExists,
            14 => TooMany,
            15 => ServerFull,
            _ => return Err(DecodeError::Malformed),
        })
    }
}

/// What a player joined from, shown in the host's People list.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Device {
    Desktop = 0,
    Browser = 1,
}

fn read_device(r: &mut Reader) -> Result<Device, DecodeError> {
    match r.u8()? {
        0 => Ok(Device::Desktop),
        1 => Ok(Device::Browser),
        _ => Err(DecodeError::Malformed),
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlayerInfo {
    pub peer: PeerId,
    pub name: String,
    pub device: Device,
    pub connected: bool,
}

/// Client to relay.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ClientFrame {
    /// `host_name` keeps players from joining as the host (DUB-18).
    CreateLobby { install_id: String, host_name: String },
    ResumeHost { code: String, host_token: String },
    /// `key`: a secret of this page or app, new for every party it joins. Whoever brings the key of a place, or as `last`
    /// the one they had before a reload, takes it over, also while the relay still holds its old connection (DUB-216).
    Join { code: String, name: String, device: Device, key: String, last: String },
    Send { to: Route, payload: Vec<u8> },
    Kick { peer: PeerId },
    Leave,
    /// A new name for whoever sends it, host or player, while in a lobby (DUB-36).
    Rename { name: String },
    /// The host is in the lobby and could start a game, or isn't (DUB-196): a lobby that waits too long closes. An older
    /// app doesn't say, and its lobby stays.
    Idle { on: bool },
}

/// Relay to client.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RelayFrame {
    LobbyCreated { code: String, host_token: String },
    HostResumed { code: String, players: Vec<PlayerInfo> },
    Joined { peer: PeerId, rejoined: bool },
    PeerJoined { peer: PeerId, name: String, device: Device, rejoined: bool },
    /// The player left for good (Leave or kicked); their name is free again.
    PeerLeft { peer: PeerId },
    /// The player's connection dropped; their place is kept for a rejoin.
    PeerAway { peer: PeerId },
    HostAway,
    HostBack,
    LobbyClosed,
    Kicked,
    Deliver { from: PeerId, payload: Vec<u8> },
    Error(ErrorCode),
    /// Someone in the lobby has a new name (DUB-36): sent to them and, for a player, to the host.
    Renamed { peer: PeerId, name: String },
    /// The lobby closes after this many seconds unless a game starts; 0 right before it does, None when it won't any more
    /// (DUB-196).
    Closing { seconds: Option<u32> },
    /// Who is in the lobby, for a player who comes while its host is away and can't say (DUB-220). `HostAway` follows.
    People { host_name: String, players: Vec<PlayerInfo> },
}

fn start(kind: u8) -> Writer {
    Writer::default().u8(VERSION).u8(kind)
}

fn open(bytes: &[u8]) -> Result<(u8, Reader<'_>), DecodeError> {
    if bytes.len() > MAX_FRAME {
        return Err(DecodeError::TooLarge);
    }
    let mut r = Reader::new(bytes);
    let version = r.u8()?;
    if version != VERSION {
        return Err(DecodeError::Version(version));
    }
    Ok((r.u8()?, r))
}

fn write_route(w: Writer, to: Route) -> Writer {
    match to {
        Route::Host => w.u8(0),
        Route::Peer(p) => w.u8(1).u32(p),
        Route::AllPlayers => w.u8(2),
    }
}

fn read_route(r: &mut Reader) -> Result<Route, DecodeError> {
    Ok(match r.u8()? {
        0 => Route::Host,
        1 => Route::Peer(r.u32()?),
        2 => Route::AllPlayers,
        _ => return Err(DecodeError::Malformed),
    })
}

fn write_players(mut w: Writer, players: &[PlayerInfo]) -> Writer {
    w = w.u32(players.len() as u32);
    for p in players {
        w = w.u32(p.peer).str(&p.name).u8(p.device as u8).u8(p.connected as u8);
    }
    w
}

fn read_players(r: &mut Reader) -> Result<Vec<PlayerInfo>, DecodeError> {
    let n = r.u32()? as usize;
    if n > crate::MAX_PLAYERS * 4 {
        return Err(DecodeError::Malformed);
    }
    (0..n).map(|_| Ok(PlayerInfo { peer: r.u32()?, name: r.str()?, device: read_device(r)?, connected: read_bool(r)? })).collect()
}

fn read_bool(r: &mut Reader) -> Result<bool, DecodeError> {
    match r.u8()? {
        0 => Ok(false),
        1 => Ok(true),
        _ => Err(DecodeError::Malformed),
    }
}

impl ClientFrame {
    pub fn encode(&self) -> Vec<u8> {
        match self {
            Self::CreateLobby { install_id, host_name } => start(1).str(install_id).str(host_name),
            Self::ResumeHost { code, host_token } => start(2).str(code).str(host_token),
            Self::Join { code, name, device, key, last } => start(3).str(code).str(name).u8(*device as u8).str(key).str(last),
            Self::Send { to, payload } => write_route(start(4), *to).bytes(payload),
            Self::Kick { peer } => start(5).u32(*peer),
            Self::Leave => start(6),
            Self::Rename { name } => start(7).str(name),
            Self::Idle { on } => start(8).u8(*on as u8),
        }
        .done()
    }

    pub fn decode(bytes: &[u8]) -> Result<Self, DecodeError> {
        let (kind, mut r) = open(bytes)?;
        let frame = match kind {
            1 => Self::CreateLobby { install_id: r.str()?, host_name: r.str()? },
            2 => Self::ResumeHost { code: r.str()?, host_token: r.str()? },
            3 => Self::Join { code: r.str()?, name: r.str()?, device: read_device(&mut r)?, key: r.str()?, last: r.str()? },
            4 => Self::Send { to: read_route(&mut r)?, payload: r.bytes()? },
            5 => Self::Kick { peer: r.u32()? },
            6 => Self::Leave,
            7 => Self::Rename { name: r.str()? },
            8 => Self::Idle { on: read_bool(&mut r)? },
            _ => return Err(DecodeError::Malformed),
        };
        r.end()?;
        Ok(frame)
    }
}

impl RelayFrame {
    pub fn encode(&self) -> Vec<u8> {
        match self {
            Self::LobbyCreated { code, host_token } => start(1).str(code).str(host_token),
            Self::HostResumed { code, players } => write_players(start(2).str(code), players),
            Self::Joined { peer, rejoined } => start(3).u32(*peer).u8(*rejoined as u8),
            Self::PeerJoined { peer, name, device, rejoined } => start(4).u32(*peer).str(name).u8(*device as u8).u8(*rejoined as u8),
            Self::PeerLeft { peer } => start(5).u32(*peer),
            Self::HostAway => start(6),
            Self::HostBack => start(7),
            Self::LobbyClosed => start(8),
            Self::Kicked => start(9),
            Self::Deliver { from, payload } => start(10).u32(*from).bytes(payload),
            Self::Error(code) => start(11).u8(*code as u8),
            Self::PeerAway { peer } => start(12).u32(*peer),
            Self::Renamed { peer, name } => start(13).u32(*peer).str(name),
            Self::People { host_name, players } => write_players(start(15).str(host_name), players),
            Self::Closing { seconds } => start(14).u8(seconds.is_some() as u8).u32(seconds.unwrap_or(0)),
        }
        .done()
    }

    pub fn decode(bytes: &[u8]) -> Result<Self, DecodeError> {
        let (kind, mut r) = match open(bytes) {
            // A relay of another version only ever answers that the versions differ.
            Err(DecodeError::Version(_)) => return Ok(Self::Error(ErrorCode::VersionMismatch)),
            opened => opened?,
        };
        let frame = match kind {
            1 => Self::LobbyCreated { code: r.str()?, host_token: r.str()? },
            2 => Self::HostResumed { code: r.str()?, players: read_players(&mut r)? },
            3 => Self::Joined { peer: r.u32()?, rejoined: read_bool(&mut r)? },
            4 => Self::PeerJoined { peer: r.u32()?, name: r.str()?, device: read_device(&mut r)?, rejoined: read_bool(&mut r)? },
            5 => Self::PeerLeft { peer: r.u32()? },
            6 => Self::HostAway,
            7 => Self::HostBack,
            8 => Self::LobbyClosed,
            9 => Self::Kicked,
            10 => Self::Deliver { from: r.u32()?, payload: r.bytes()? },
            11 => Self::Error(ErrorCode::from_u8(r.u8()?)?),
            12 => Self::PeerAway { peer: r.u32()? },
            13 => Self::Renamed { peer: r.u32()?, name: r.str()? },
            14 => {
                let (soon, seconds) = (read_bool(&mut r)?, r.u32()?);
                Self::Closing { seconds: soon.then_some(seconds) }
            }
            15 => Self::People { host_name: r.str()?, players: read_players(&mut r)? },
            _ => return Err(DecodeError::Malformed),
        };
        r.end()?;
        Ok(frame)
    }
}
