//! Lobbies in memory: codes, host tokens, players and routing. Sans-IO: the
//! runtime feeds frames and the time in, and delivers the `Out` list it gets back.

use crate::limits::{home, Limits};
use crate::ports::Random;
use letsdubit_protocol::{
    clean_name, name_key, normalize_code, validate_name, ClientFrame, DecodeError, Device, ErrorCode, PeerId, PlayerInfo,
    RelayFrame, Route, CODE_DIGITS, CODE_LETTERS, HOST, MAX_NAME_CHARS, MAX_PLAYERS,
};
use std::collections::{BTreeMap, HashMap};
use std::net::IpAddr;
use std::time::{Duration, Instant};

/// How long a lobby waits for its host to come back.
pub const HOST_AWAY_LIMIT: Duration = Duration::from_secs(5 * 60);


/// Removed players a lobby remembers at most.
const REMOVED_MAX: usize = 32;

/// One client connection, numbered by the runtime.
pub type ConnId = u64;

/// Who a connection is, for the server owner's list (DUB-22).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Member {
    Host { code: String, name: String },
    Player { code: String, name: String, device: Device },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Out {
    Send(ConnId, RelayFrame),
    /// Deliver what was sent so far, then close the connection.
    Close(ConnId),
}

/// A lobby of an earlier run of the server.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Held {
    pub code: String,
    pub host_token: String,
    pub host_name: String,
    pub players: Vec<(PeerId, String)>,
}

struct Player {
    name: String,
    device: Device,
    conn: Option<ConnId>,
    /// What they joined with; empty when that isn't known.
    key: String,
    /// The keys their place had before, newest last: another tab or device took it over, and "Use this one" takes it back
    /// with the one it had (DUB-220).
    before: Vec<String>,
}

/// Keys a place remembers at most.
const KEYS_MAX: usize = 8;

impl Player {
    fn has_key(&self, key: &str, last: &str) -> bool {
        !self.key.is_empty() && (self.key == key || self.key == last || (!last.is_empty() && self.before.iter().any(|k| k == last)))
    }

    /// Whoever has `key` has the place from now on.
    fn taken_by(&mut self, key: String) {
        let was = std::mem::replace(&mut self.key, key);
        if was != self.key && !was.is_empty() {
            self.before.push(was);
            let over = self.before.len().saturating_sub(KEYS_MAX);
            self.before.drain(..over);
        }
    }
}

struct Lobby {
    host_token: String,
    host: Option<ConnId>,
    host_away_since: Option<Instant>,
    players: BTreeMap<PeerId, Player>,
    next_peer: PeerId,
    /// Players removed while they were away, by name and key: their app rejoins when it gets through, and is told it was
    /// removed instead (once). A page opened again has another key, so it gets in at once (DUB-216).
    removed: Vec<(String, String)>,
    /// The host's name (as `name_key`), which players can't take.
    host_name: String,
    /// The host's name as they typed it, for the server owner's list.
    host_shown: String,
    /// Whose lobby it is, when known (DUB-196).
    home: Option<IpAddr>,
    /// Since when it waits for a game, and the minutes left that everyone last heard of (DUB-196).
    idle: Option<(Instant, u64)>,
}

impl Lobby {
    fn connected_players(&self) -> impl Iterator<Item = ConnId> + '_ {
        self.players.values().filter_map(|p| p.conn)
    }

    fn infos(&self) -> Vec<PlayerInfo> {
        self.players.iter().map(|(&peer, p)| PlayerInfo { peer, name: p.name.clone(), device: p.device, connected: p.conn.is_some() }).collect()
    }

    fn everyone(&self) -> impl Iterator<Item = ConnId> + '_ {
        self.connected_players().chain(self.host)
    }

    /// For someone who comes after the others heard how long the lobby still waits.
    fn closing(&self, limit: Option<Duration>, now: Instant) -> Option<RelayFrame> {
        Some(closes_in(limit?.saturating_sub(now.duration_since(self.idle?.0))))
    }
}

fn closes_in(left: Duration) -> RelayFrame {
    RelayFrame::Closing { seconds: Some(left.as_secs_f64().ceil() as u32) }
}

/// Begun minutes, so 0 only when no time is left.
fn minutes(left: Duration) -> u64 {
    left.as_nanos().div_ceil(60_000_000_000) as u64
}

pub struct Hub<R: Random> {
    random: R,
    away_limit: Duration,
    lobbies: HashMap<String, Lobby>,
    /// Which lobby and peer each connection is.
    members: HashMap<ConnId, (String, PeerId)>,
    /// One lobby at most, joined without a code (DUB-31).
    one: bool,
    limits: Limits,
    /// Whose each connection is, when known.
    homes: HashMap<ConnId, IpAddr>,
}

impl<R: Random> Hub<R> {
    pub fn new(random: R, away_limit: Duration) -> Self {
        Self { random, away_limit, lobbies: HashMap::new(), members: HashMap::new(), one: false, limits: Limits::NONE, homes: HashMap::new() }
    }

    /// A hub for a server run in the app (DUB-31): one lobby at most, joined without a code.
    pub fn one_lobby(random: R, away_limit: Duration) -> Self {
        Self { one: true, ..Self::new(random, away_limit) }
    }

    /// A hub for a server on the internet (DUB-196).
    pub fn limited(self, limits: Limits) -> Self {
        Self { limits, ..self }
    }

    /// Has this lobby already, its host and players away: a server that is started again after a crash goes on with the one
    /// it had (DUB-151).
    pub fn holding(mut self, held: Held, now: Instant) -> Self {
        let players: BTreeMap<PeerId, Player> = held.players.into_iter().map(|(peer, name)| (peer, Player { name, device: Device::Desktop, conn: None, key: String::new(), before: Vec::new() })).collect();
        let next_peer = players.keys().next_back().map_or(1, |p| p + 1);
        self.lobbies.insert(
            held.code,
            Lobby { host_token: held.host_token, host: None, host_away_since: Some(now), players, next_peer, removed: Vec::new(), host_name: name_key(&held.host_name), host_shown: held.host_name, home: None, idle: None },
        );
        self
    }

    /// Who this connection is, once it hosts or joined a lobby.
    pub fn member(&self, conn: ConnId) -> Option<Member> {
        let (code, peer) = self.members.get(&conn)?;
        let lobby = self.lobbies.get(code)?;
        if *peer == HOST {
            return Some(Member::Host { code: code.clone(), name: lobby.host_shown.clone() });
        }
        let p = lobby.players.get(peer)?;
        Some(Member::Player { code: code.clone(), name: p.name.clone(), device: p.device })
    }

    /// The server stops: every lobby closes and everyone is told.
    pub fn close_all(&mut self) -> Vec<Out> {
        let codes: Vec<String> = self.lobbies.keys().cloned().collect();
        codes.iter().flat_map(|c| self.close(c)).collect()
    }

    /// The server's owner disconnects someone: a player is removed as if the host
    /// removed them, a host's lobby closes, anyone else is just closed.
    pub fn drop_member(&mut self, conn: ConnId) -> Vec<Out> {
        let mut out = match self.members.get(&conn).cloned() {
            Some((code, HOST)) => self.close(&code),
            Some((code, peer)) => {
                self.members.remove(&conn);
                let lobby = self.lobbies.get_mut(&code).expect("members point at lobbies");
                lobby.players.remove(&peer);
                let mut out: Vec<Out> = lobby.host.map(|h| Out::Send(h, RelayFrame::PeerLeft { peer })).into_iter().collect();
                out.push(Out::Send(conn, RelayFrame::Kicked));
                out
            }
            None => vec![],
        };
        out.push(Out::Close(conn));
        out
    }

    pub fn on_connect(&mut self, conn: ConnId, origin: Option<IpAddr>) {
        if let Some(ip) = origin {
            self.homes.insert(conn, home(ip));
        }
    }

    pub fn on_frame(&mut self, conn: ConnId, bytes: &[u8], now: Instant) -> Vec<Out> {
        let frame = match ClientFrame::decode(bytes) {
            Ok(f) => f,
            Err(e) => {
                let code = match e {
                    DecodeError::Version(_) => ErrorCode::VersionMismatch,
                    DecodeError::TooLarge => ErrorCode::TooLarge,
                    DecodeError::Malformed => ErrorCode::Malformed,
                };
                return vec![Out::Send(conn, RelayFrame::Error(code))];
            }
        };
        match frame {
            ClientFrame::CreateLobby { host_name, .. } => self.create(conn, &host_name),
            ClientFrame::ResumeHost { code, host_token } => self.resume(conn, &code, &host_token, now),
            ClientFrame::Join { code, name, device, key, last } => self.join(conn, &code, (&name, device), (key, &last), now),
            ClientFrame::Send { to, payload } => self.route(conn, to, payload),
            ClientFrame::Kick { peer } => self.kick(conn, peer),
            ClientFrame::Leave => self.leave(conn, now),
            ClientFrame::Rename { name } => self.rename(conn, &name),
            ClientFrame::Idle { on } => self.idle(conn, on, now),
        }
    }

    /// The connection is gone: a host becomes away, a player keeps their place.
    pub fn on_disconnect(&mut self, conn: ConnId, now: Instant) -> Vec<Out> {
        self.homes.remove(&conn);
        let Some((code, peer)) = self.members.remove(&conn) else { return vec![] };
        let lobby = self.lobbies.get_mut(&code).expect("members point at lobbies");
        if peer == HOST {
            lobby.host = None;
            lobby.host_away_since = Some(now);
            lobby.connected_players().map(|c| Out::Send(c, RelayFrame::HostAway)).collect()
        } else {
            lobby.players.get_mut(&peer).expect("member is a player").conn = None;
            lobby.host.map(|h| Out::Send(h, RelayFrame::PeerAway { peer })).into_iter().collect()
        }
    }

    /// Closes lobbies whose host stayed away too long, or that waited too long for a game (DUB-196).
    pub fn on_tick(&mut self, now: Instant) -> Vec<Out> {
        let expired: Vec<String> = self
            .lobbies
            .iter()
            .filter(|(_, l)| l.host_away_since.is_some_and(|t| now.duration_since(t) >= self.away_limit))
            .map(|(code, _)| code.clone())
            .collect();
        let mut out: Vec<Out> = expired.into_iter().flat_map(|code| self.close(&code)).collect();
        out.extend(self.close_idle(now));
        out
    }

    fn close_idle(&mut self, now: Instant) -> Vec<Out> {
        let Some(limit) = self.limits.idle else { return vec![] };
        let (mut out, mut over) = (Vec::new(), Vec::new());
        for (code, lobby) in &mut self.lobbies {
            let Some((since, told)) = lobby.idle else { continue };
            let left = limit.saturating_sub(now.duration_since(since));
            // Once a minute, so the apps' timers stay right.
            if minutes(left) == told {
                continue;
            }
            if left.is_zero() {
                over.push(code.clone());
            }
            lobby.idle = Some((since, minutes(left)));
            out.extend(lobby.everyone().map(|c| Out::Send(c, closes_in(left))));
        }
        out.extend(over.into_iter().flat_map(|code| self.close(&code)));
        out
    }

    /// The host says whether the lobby waits for a game. The time runs on when it said so already.
    fn idle(&mut self, conn: ConnId, on: bool, now: Instant) -> Vec<Out> {
        let Some((code, from)) = self.members.get(&conn) else { return Self::error(conn, ErrorCode::NotInLobby) };
        if *from != HOST {
            return Self::error(conn, ErrorCode::NotHost);
        }
        let Some(limit) = self.limits.idle else { return vec![] };
        let lobby = self.lobbies.get_mut(code).expect("members point at lobbies");
        if on {
            if lobby.idle.is_some() {
                return vec![];
            }
            lobby.idle = Some((now, minutes(limit)));
        } else if lobby.idle.take().is_none() {
            return vec![];
        }
        let left = lobby.closing(self.limits.idle, now).unwrap_or(RelayFrame::Closing { seconds: None });
        lobby.everyone().map(|c| Out::Send(c, left.clone())).collect()
    }

    fn error(conn: ConnId, code: ErrorCode) -> Vec<Out> {
        vec![Out::Send(conn, RelayFrame::Error(code))]
    }

    fn random_from(&mut self, alphabet: &[u8]) -> u8 {
        // Rejection sampling keeps every symbol equally likely.
        let limit = 256 - 256 % alphabet.len();
        loop {
            let mut b = [0u8];
            self.random.fill(&mut b);
            if (b[0] as usize) < limit {
                return alphabet[b[0] as usize % alphabet.len()];
            }
        }
    }

    fn new_code(&mut self) -> String {
        loop {
            let mut code = Vec::with_capacity(6);
            for _ in 0..3 {
                code.push(self.random_from(CODE_LETTERS));
            }
            for _ in 0..3 {
                code.push(self.random_from(CODE_DIGITS));
            }
            let code = String::from_utf8(code).expect("ASCII alphabet");
            if !self.lobbies.contains_key(&code) {
                return code;
            }
        }
    }

    fn new_token(&mut self) -> String {
        let mut bytes = [0u8; 16];
        self.random.fill(&mut bytes);
        bytes.iter().map(|b| format!("{b:02x}")).collect()
    }

    fn create(&mut self, conn: ConnId, host_name: &str) -> Vec<Out> {
        if self.members.contains_key(&conn) {
            return Self::error(conn, ErrorCode::AlreadyInLobby);
        }
        if self.one && !self.lobbies.is_empty() {
            return Self::error(conn, ErrorCode::LobbyExists);
        }
        let home = self.homes.get(&conn).copied();
        if home.is_some() && self.lobbies.values().filter(|l| l.home == home).count() >= self.limits.lobbies_per_address {
            return Self::error(conn, ErrorCode::TooMany);
        }
        if self.lobbies.len() >= self.limits.lobbies {
            return Self::error(conn, ErrorCode::ServerFull);
        }
        // Cleaned, not refused: an older app couldn't say why.
        let host_name = clean_name(host_name, MAX_NAME_CHARS);
        let code = self.new_code();
        let host_token = self.new_token();
        self.lobbies.insert(
            code.clone(),
            Lobby { host_token: host_token.clone(), host: Some(conn), host_away_since: None, players: BTreeMap::new(), next_peer: 1, removed: Vec::new(), host_name: name_key(&host_name), host_shown: host_name, home, idle: None },
        );
        self.members.insert(conn, (code.clone(), HOST));
        vec![Out::Send(conn, RelayFrame::LobbyCreated { code, host_token })]
    }

    fn resume(&mut self, conn: ConnId, code: &str, token: &str, now: Instant) -> Vec<Out> {
        if self.members.contains_key(&conn) {
            return Self::error(conn, ErrorCode::AlreadyInLobby);
        }
        let Some(code) = normalize_code(code) else { return Self::error(conn, ErrorCode::NoSuchLobby) };
        let Some(lobby) = self.lobbies.get_mut(&code) else { return Self::error(conn, ErrorCode::NoSuchLobby) };
        if lobby.host_token != token {
            return Self::error(conn, ErrorCode::BadToken);
        }
        let mut out = Vec::new();
        if let Some(old) = lobby.host.take() {
            // The host came back before the relay noticed the old connection died.
            self.members.remove(&old);
            out.push(Out::Close(old));
        }
        lobby.host = Some(conn);
        lobby.host_away_since = None;
        out.push(Out::Send(conn, RelayFrame::HostResumed { code: code.clone(), players: lobby.infos() }));
        out.extend(lobby.connected_players().map(|c| Out::Send(c, RelayFrame::HostBack)));
        out.extend(lobby.closing(self.limits.idle, now).map(|f| Out::Send(conn, f)));
        self.members.insert(conn, (code, HOST));
        out
    }

    fn join(&mut self, conn: ConnId, code: &str, (name, device): (&str, Device), (secret, last): (String, &str), now: Instant) -> Vec<Out> {
        if self.members.contains_key(&conn) {
            return Self::error(conn, ErrorCode::AlreadyInLobby);
        }
        // A one-lobby server's lobby needs no code.
        let code = if self.one { self.lobbies.keys().next().cloned() } else { normalize_code(code) };
        let Some(code) = code else { return Self::error(conn, ErrorCode::NoSuchLobby) };
        let Some(lobby) = self.lobbies.get_mut(&code) else { return Self::error(conn, ErrorCode::NoSuchLobby) };
        let Ok(name) = validate_name(name) else { return Self::error(conn, ErrorCode::NameInvalid) };
        let key = name_key(&name);
        if let Some(i) = lobby.removed.iter().position(|(name, k)| if k.is_empty() { *name == key } else { *k == secret }) {
            lobby.removed.remove(i);
            return vec![Out::Send(conn, RelayFrame::Kicked), Out::Close(conn)];
        }
        if !lobby.host_name.is_empty() && key == lobby.host_name {
            return Self::error(conn, ErrorCode::NameTaken);
        }
        let existing = lobby.players.iter_mut().find(|(_, p)| name_key(&p.name) == key);
        let mut old = None;
        let (peer, rejoined) = match existing {
            Some((_, p)) if p.conn.is_some() && !p.has_key(&secret, last) => return Self::error(conn, ErrorCode::NameTaken),
            Some((&peer, p)) => {
                // Their old connection died, and the relay hasn't noticed yet.
                old = p.conn.replace(conn);
                p.device = device;
                p.taken_by(secret);
                (peer, true)
            }
            None => {
                // The host is one of the people in the lobby.
                if lobby.players.len() + 1 >= MAX_PLAYERS {
                    return Self::error(conn, ErrorCode::LobbyFull);
                }
                let peer = lobby.next_peer;
                lobby.next_peer += 1;
                lobby.players.insert(peer, Player { name: name.clone(), device, conn: Some(conn), key: secret, before: Vec::new() });
                (peer, false)
            }
        };
        let shown = lobby.players[&peer].name.clone();
        let mut out: Vec<Out> = old.map(Out::Close).into_iter().collect();
        out.push(Out::Send(conn, RelayFrame::Joined { peer, rejoined }));
        match lobby.host {
            Some(h) => out.push(Out::Send(h, RelayFrame::PeerJoined { peer, name: shown, device, rejoined })),
            // The host can't say who is here (DUB-220).
            None => out.extend([RelayFrame::People { host_name: lobby.host_shown.clone(), players: lobby.infos() }, RelayFrame::HostAway].map(|f| Out::Send(conn, f))),
        }
        out.extend(lobby.closing(self.limits.idle, now).map(|f| Out::Send(conn, f)));
        if let Some(old) = old {
            self.members.remove(&old);
        }
        self.members.insert(conn, (code, peer));
        out
    }

    fn route(&mut self, conn: ConnId, to: Route, payload: Vec<u8>) -> Vec<Out> {
        let Some((code, from)) = self.members.get(&conn) else { return Self::error(conn, ErrorCode::NotInLobby) };
        let lobby = &self.lobbies[code];
        let from = *from;
        let deliver = |c: ConnId| Out::Send(c, RelayFrame::Deliver { from, payload: payload.clone() });
        match (from == HOST, to) {
            (false, Route::Host) => lobby.host.map(deliver).into_iter().collect(),
            (false, _) => Self::error(conn, ErrorCode::NotHost),
            (true, Route::Peer(peer)) => match lobby.players.get(&peer) {
                None => Self::error(conn, ErrorCode::NoSuchPeer),
                // A player who is away gets what they missed when they rejoin (the host re-sends).
                Some(p) => p.conn.map(deliver).into_iter().collect(),
            },
            (true, Route::AllPlayers) => lobby.connected_players().map(deliver).collect(),
            (true, Route::Host) => Self::error(conn, ErrorCode::NoSuchPeer),
        }
    }

    fn kick(&mut self, conn: ConnId, peer: PeerId) -> Vec<Out> {
        let Some((code, from)) = self.members.get(&conn).cloned() else { return Self::error(conn, ErrorCode::NotInLobby) };
        if from != HOST {
            return Self::error(conn, ErrorCode::NotHost);
        }
        let lobby = self.lobbies.get_mut(&code).expect("members point at lobbies");
        let Some(player) = lobby.players.remove(&peer) else { return Self::error(conn, ErrorCode::NoSuchPeer) };
        let mut out = vec![Out::Send(conn, RelayFrame::PeerLeft { peer })];
        if let Some(c) = player.conn {
            self.members.remove(&c);
            out.push(Out::Send(c, RelayFrame::Kicked));
            out.push(Out::Close(c));
        } else {
            if lobby.removed.len() >= REMOVED_MAX {
                lobby.removed.remove(0);
            }
            lobby.removed.push((name_key(&player.name), player.key));
        }
        out
    }

    /// A new name for the host or a player (DUB-36). Nobody else in the lobby may have it; the
    /// sender hears Renamed, and so does the host when a player renamed.
    fn rename(&mut self, conn: ConnId, name: &str) -> Vec<Out> {
        let Some((code, peer)) = self.members.get(&conn).cloned() else { return Self::error(conn, ErrorCode::NotInLobby) };
        let Ok(name) = validate_name(name) else { return Self::error(conn, ErrorCode::NameInvalid) };
        let key = name_key(&name);
        let lobby = self.lobbies.get_mut(&code).expect("members point at lobbies");
        let host_has = peer != HOST && !lobby.host_name.is_empty() && key == lobby.host_name;
        let player_has = lobby.players.iter().any(|(&p, x)| p != peer && name_key(&x.name) == key);
        if host_has || player_has {
            return Self::error(conn, ErrorCode::NameTaken);
        }
        let renamed = RelayFrame::Renamed { peer, name: name.clone() };
        if peer == HOST {
            lobby.host_name = key;
            lobby.host_shown = name;
            return vec![Out::Send(conn, renamed)];
        }
        lobby.players.get_mut(&peer).expect("member is a player").name = name;
        let mut out = vec![Out::Send(conn, renamed.clone())];
        out.extend(lobby.host.map(|h| Out::Send(h, renamed)));
        out
    }

    fn leave(&mut self, conn: ConnId, _now: Instant) -> Vec<Out> {
        let Some((code, peer)) = self.members.get(&conn).cloned() else { return vec![] };
        if peer == HOST {
            return self.close(&code);
        }
        self.members.remove(&conn);
        let lobby = self.lobbies.get_mut(&code).expect("members point at lobbies");
        lobby.players.remove(&peer);
        lobby.host.map(|h| Out::Send(h, RelayFrame::PeerLeft { peer })).into_iter().collect()
    }

    /// Forgets a lobby and tells everyone still in it.
    fn close(&mut self, code: &str) -> Vec<Out> {
        let Some(lobby) = self.lobbies.remove(code) else { return vec![] };
        let mut out = Vec::new();
        for c in lobby.everyone() {
            self.members.remove(&c);
            out.push(Out::Send(c, RelayFrame::LobbyClosed));
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Seeded xorshift: predictable codes and tokens, with a period long enough
    /// that `new_code` always finds a free code.
    struct Counter(u64);
    impl Random for Counter {
        fn fill(&mut self, buf: &mut [u8]) {
            for b in buf {
                self.0 ^= self.0 << 13;
                self.0 ^= self.0 >> 7;
                self.0 ^= self.0 << 17;
                *b = (self.0 >> 24) as u8;
            }
        }
    }

    fn hub() -> Hub<Counter> {
        Hub::new(Counter(0x9E37_79B9_7F4A_7C15), HOST_AWAY_LIMIT)
    }

    fn frame(h: &mut Hub<Counter>, conn: ConnId, f: ClientFrame, now: Instant) -> Vec<Out> {
        h.on_frame(conn, &f.encode(), now)
    }

    fn create(h: &mut Hub<Counter>, conn: ConnId, now: Instant) -> (String, String) {
        match &frame(h, conn, ClientFrame::CreateLobby { install_id: "i".into(), host_name: "Jakub".into() }, now)[..] {
            [Out::Send(c, RelayFrame::LobbyCreated { code, host_token })] if *c == conn => (code.clone(), host_token.clone()),
            other => panic!("{other:?}"),
        }
    }

    fn join(h: &mut Hub<Counter>, conn: ConnId, code: &str, name: &str, now: Instant) -> Vec<Out> {
        join_with(h, conn, code, name, ("", ""), now)
    }

    fn join_with(h: &mut Hub<Counter>, conn: ConnId, code: &str, name: &str, (key, last): (&str, &str), now: Instant) -> Vec<Out> {
        frame(h, conn, ClientFrame::Join { code: code.into(), name: name.into(), device: Device::Browser, key: key.into(), last: last.into() }, now)
    }

    fn one_hub() -> Hub<Counter> {
        Hub::one_lobby(Counter(0x9E37_79B9_7F4A_7C15), HOST_AWAY_LIMIT)
    }

    // Jakub, 17 Dec 16:13: "the local lobby should not need a code because you cannot make 2 lobbies on the
    // same self-hosted server".
    #[test]
    fn a_one_lobby_server_refuses_a_second_lobby() {
        let mut h = one_hub();
        let now = Instant::now();
        create(&mut h, 1, now);
        assert_eq!(
            frame(&mut h, 2, ClientFrame::CreateLobby { install_id: "j".into(), host_name: "Ola".into() }, now),
            vec![Out::Send(2, RelayFrame::Error(ErrorCode::LobbyExists))]
        );
        assert_eq!(h.lobbies.len(), 1);
    }

    #[test]
    fn a_one_lobby_server_is_joined_without_a_code() {
        let mut h = one_hub();
        let now = Instant::now();
        assert_eq!(join(&mut h, 2, "", "Ola", now), vec![Out::Send(2, RelayFrame::Error(ErrorCode::NoSuchLobby))]);
        create(&mut h, 1, now);
        assert_eq!(join(&mut h, 2, "", "Ola", now)[0], Out::Send(2, RelayFrame::Joined { peer: 1, rejoined: false }));
        assert_eq!(join(&mut h, 3, "ABC-123", "Bolt", now)[0], Out::Send(3, RelayFrame::Joined { peer: 2, rejoined: false }));
    }

    // DUB-151: the app that ran the server crashed, and starts it again.
    #[test]
    fn a_server_started_again_goes_on_with_its_lobby() {
        let now = Instant::now();
        let held = Held { code: "KXR428".into(), host_token: "t".into(), host_name: "Jakub".into(), players: vec![(2, "Ola".into()), (5, "Bolt".into())] };
        let mut h = one_hub().holding(held, now);
        // A player is there before the host, on the place they had.
        let out = join(&mut h, 1, "", "Ola", now);
        assert_eq!((out.first(), out.last()), (Some(&Out::Send(1, RelayFrame::Joined { peer: 2, rejoined: true })), Some(&Out::Send(1, RelayFrame::HostAway))));
        assert_eq!(join(&mut h, 2, "", "Jakub", now), vec![Out::Send(2, RelayFrame::Error(ErrorCode::NameTaken))]);
        assert_eq!(
            frame(&mut h, 3, ClientFrame::ResumeHost { code: "KXR428".into(), host_token: "x".into() }, now),
            vec![Out::Send(3, RelayFrame::Error(ErrorCode::BadToken))]
        );
        let back = frame(&mut h, 3, ClientFrame::ResumeHost { code: "KXR428".into(), host_token: "t".into() }, now);
        let there = |peer, name: &str, device, connected| PlayerInfo { peer, name: name.into(), device, connected };
        assert_eq!(back[0], Out::Send(3, RelayFrame::HostResumed { code: "KXR428".into(), players: vec![there(2, "Ola", Device::Browser, true), there(5, "Bolt", Device::Desktop, false)] }));
        assert_eq!(back[1], Out::Send(1, RelayFrame::HostBack));
        // Someone new doesn't get the number of one who isn't back yet.
        assert_eq!(join(&mut h, 4, "", "Vela", now)[0], Out::Send(4, RelayFrame::Joined { peer: 6, rejoined: false }));
        assert_eq!(join(&mut h, 5, "", "Bolt", now)[0], Out::Send(5, RelayFrame::Joined { peer: 5, rejoined: true }));
    }

    #[test]
    fn a_one_lobby_server_takes_a_new_lobby_once_the_old_one_closes() {
        let mut h = one_hub();
        let now = Instant::now();
        create(&mut h, 1, now);
        frame(&mut h, 1, ClientFrame::Leave, now);
        create(&mut h, 2, now);
    }

    #[test]
    fn a_relay_with_codes_still_needs_one() {
        let mut h = hub();
        let now = Instant::now();
        create(&mut h, 1, now);
        create(&mut h, 2, now);
        assert_eq!(join(&mut h, 3, "", "Ola", now), vec![Out::Send(3, RelayFrame::Error(ErrorCode::NoSuchLobby))]);
    }

    #[test]
    fn codes_have_the_lobby_shape_and_are_unique() {
        let mut h = hub();
        let now = Instant::now();
        let codes: Vec<String> = (0..50).map(|c| create(&mut h, c, now).0).collect();
        for c in &codes {
            assert_eq!(normalize_code(c).as_ref(), Some(c));
        }
        let mut unique = codes.clone();
        unique.sort();
        unique.dedup();
        assert_eq!(unique.len(), codes.len());
    }

    #[test]
    fn a_host_cannot_open_two_lobbies_on_one_connection() {
        let mut h = hub();
        let now = Instant::now();
        create(&mut h, 1, now);
        assert_eq!(
            frame(&mut h, 1, ClientFrame::CreateLobby { install_id: "i".into(), host_name: "Jakub".into() }, now),
            vec![Out::Send(1, RelayFrame::Error(ErrorCode::AlreadyInLobby))]
        );
    }

    #[test]
    fn the_lobby_waits_five_minutes_for_its_host() {
        let mut h = hub();
        let t0 = Instant::now();
        let (code, _) = create(&mut h, 1, t0);
        join(&mut h, 2, &code, "Ola", t0);
        assert_eq!(h.on_disconnect(1, t0), vec![Out::Send(2, RelayFrame::HostAway)]);
        assert_eq!(h.on_tick(t0 + HOST_AWAY_LIMIT - Duration::from_secs(1)), vec![]);
        assert_eq!(h.on_tick(t0 + HOST_AWAY_LIMIT), vec![Out::Send(2, RelayFrame::LobbyClosed)]);
        assert_eq!(h.lobbies.len(), 0);
    }

    #[test]
    fn a_resumed_host_stops_the_clock() {
        let mut h = hub();
        let t0 = Instant::now();
        let (code, token) = create(&mut h, 1, t0);
        h.on_disconnect(1, t0);
        frame(&mut h, 3, ClientFrame::ResumeHost { code, host_token: token }, t0);
        assert_eq!(h.on_tick(t0 + HOST_AWAY_LIMIT * 2), vec![]);
        assert_eq!(h.lobbies.len(), 1);
    }

    #[test]
    fn a_host_resuming_over_a_stale_connection_replaces_it() {
        let mut h = hub();
        let now = Instant::now();
        let (code, token) = create(&mut h, 1, now);
        let out = frame(&mut h, 2, ClientFrame::ResumeHost { code: code.clone(), host_token: token }, now);
        assert_eq!(out[0], Out::Close(1));
        assert!(matches!(out[1], Out::Send(2, RelayFrame::HostResumed { .. })));
        // The old connection's late disconnect changes nothing.
        assert_eq!(h.on_disconnect(1, now), vec![]);
        assert_eq!(h.on_tick(now + HOST_AWAY_LIMIT), vec![]);
    }

    #[test]
    fn names_are_unique_ignoring_case_and_rejoin_keeps_the_place() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        assert_eq!(
            join(&mut h, 2, &code, "Ola", now),
            vec![
                Out::Send(2, RelayFrame::Joined { peer: 1, rejoined: false }),
                Out::Send(1, RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false }),
            ]
        );
        assert_eq!(join(&mut h, 3, &code, "oLA", now), vec![Out::Send(3, RelayFrame::Error(ErrorCode::NameTaken))]);
        assert_eq!(h.on_disconnect(2, now), vec![Out::Send(1, RelayFrame::PeerAway { peer: 1 })]);
        let out = join(&mut h, 3, &code, "oLA", now);
        assert_eq!(out[0], Out::Send(3, RelayFrame::Joined { peer: 1, rejoined: true }));
    }

    #[test]
    fn eight_people_fit_including_the_host() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 100, now);
        for i in 0..7 {
            assert!(matches!(join(&mut h, i, &code, &format!("P{i}"), now)[0], Out::Send(_, RelayFrame::Joined { .. })));
        }
        assert_eq!(join(&mut h, 7, &code, "Late", now), vec![Out::Send(7, RelayFrame::Error(ErrorCode::LobbyFull))]);
    }

    #[test]
    fn codes_are_typed_loosely() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        let typed = format!(" {}-{} ", code[..3].to_lowercase(), &code[3..]);
        assert!(matches!(join(&mut h, 2, &typed, "Ola", now)[0], Out::Send(2, RelayFrame::Joined { .. })));
        assert_eq!(join(&mut h, 3, "ZZZ999", "Sam", now), vec![Out::Send(3, RelayFrame::Error(ErrorCode::NoSuchLobby))]);
        assert_eq!(join(&mut h, 4, &code, "  ", now), vec![Out::Send(4, RelayFrame::Error(ErrorCode::NameInvalid))]);
    }

    #[test]
    fn players_can_only_talk_to_the_host() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        join(&mut h, 2, &code, "Ola", now);
        join(&mut h, 3, &code, "Sam", now);
        let send = |to| ClientFrame::Send { to, payload: vec![7] };
        assert_eq!(frame(&mut h, 2, send(Route::Peer(2)), now), vec![Out::Send(2, RelayFrame::Error(ErrorCode::NotHost))]);
        assert_eq!(frame(&mut h, 2, send(Route::AllPlayers), now), vec![Out::Send(2, RelayFrame::Error(ErrorCode::NotHost))]);
        let all = frame(&mut h, 1, send(Route::AllPlayers), now);
        assert_eq!(all.len(), 2);
        assert_eq!(frame(&mut h, 1, send(Route::Peer(9)), now), vec![Out::Send(1, RelayFrame::Error(ErrorCode::NoSuchPeer))]);
        assert_eq!(frame(&mut h, 9, send(Route::Host), now), vec![Out::Send(9, RelayFrame::Error(ErrorCode::NotInLobby))]);
    }

    #[test]
    fn kicking_frees_the_name_and_closes_the_player() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        join(&mut h, 2, &code, "Ola", now);
        assert_eq!(frame(&mut h, 2, ClientFrame::Kick { peer: 1 }, now), vec![Out::Send(2, RelayFrame::Error(ErrorCode::NotHost))]);
        assert_eq!(
            frame(&mut h, 1, ClientFrame::Kick { peer: 1 }, now),
            vec![Out::Send(1, RelayFrame::PeerLeft { peer: 1 }), Out::Send(2, RelayFrame::Kicked), Out::Close(2)]
        );
        assert!(matches!(join(&mut h, 3, &code, "Ola", now)[0], Out::Send(3, RelayFrame::Joined { rejoined: false, .. })));
    }

    /// DUB-18 #27 (review): a player could join with the host's name ("Jakub (host)" and "jakub").
    /// DUB-216, B49: "Name is taken" for up to 30 seconds after a reload or a lost connection.
    #[test]
    fn a_player_takes_their_own_place_over_while_the_old_connection_is_still_held() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        join_with(&mut h, 2, &code, "Ola", ("a", ""), now);
        let taken = |conn| vec![Out::Send(conn, RelayFrame::Error(ErrorCode::NameTaken))];
        assert_eq!(join_with(&mut h, 3, &code, "Ola", ("", ""), now), taken(3), "no key");
        assert_eq!(join_with(&mut h, 3, &code, "Ola", ("x", "y"), now), taken(3), "another one's key");
        // The same page, its connection lost.
        let out = join_with(&mut h, 4, &code, "ola", ("a", ""), now);
        assert!(out.contains(&Out::Close(2)) && out.contains(&Out::Send(4, RelayFrame::Joined { peer: 1, rejoined: true })), "{out:?}");
        assert_eq!(h.on_disconnect(2, now), vec![], "the old connection's end changes nothing");
        assert!(h.member(4).is_some());
        // The page reloaded: a new key, and the one before.
        let out = join_with(&mut h, 5, &code, "Ola", ("b", "a"), now);
        assert!(out.contains(&Out::Close(4)) && out.contains(&Out::Send(5, RelayFrame::Joined { peer: 1, rejoined: true })), "{out:?}");
        // A copy of the tab has only the key before: as `key` it gets nothing, so a page that reconnects by itself doesn't
        // take the place back. Joining with it does (DUB-220).
        assert_eq!(join_with(&mut h, 6, &code, "Ola", ("a", ""), now), taken(6));
        assert!(join_with(&mut h, 6, &code, "Ola", ("c", "a"), now).contains(&Out::Close(5)));
    }

    /// DUB-220 (W15): the first device said "Reconnecting…" for ever once another one had its place. Use this one takes it back.
    #[test]
    fn the_first_device_takes_its_place_back_from_the_second() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        join_with(&mut h, 2, &code, "Ola", ("first", ""), now);
        h.on_disconnect(2, now);
        join_with(&mut h, 3, &code, "Ola", ("second", ""), now);
        assert_eq!(join_with(&mut h, 4, &code, "Ola", ("first", ""), now), vec![Out::Send(4, RelayFrame::Error(ErrorCode::NameTaken))], "by itself");
        let out = join_with(&mut h, 5, &code, "Ola", ("third", "first"), now);
        assert!(out.contains(&Out::Close(3)) && out.contains(&Out::Send(5, RelayFrame::Joined { peer: 1, rejoined: true })), "{out:?}");
        // And the second can too, but nobody else.
        assert!(join_with(&mut h, 6, &code, "Ola", ("x", "second"), now).contains(&Out::Close(5)));
        assert_eq!(join_with(&mut h, 7, &code, "Ola", ("y", "z"), now), vec![Out::Send(7, RelayFrame::Error(ErrorCode::NameTaken))]);
    }

    /// DUB-220 (J27): who loads the page again while the host is away sees who is there.
    #[test]
    fn whoever_joins_while_the_host_is_away_hears_who_is_there() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        join(&mut h, 2, &code, "Sam", now);
        h.on_disconnect(1, now);
        let out = join(&mut h, 3, &code, "Ola", now);
        let people = out.iter().find_map(|o| if let Out::Send(3, RelayFrame::People { host_name, players }) = o { Some((host_name.clone(), players.iter().map(|p| p.name.clone()).collect::<Vec<_>>())) } else { None });
        assert_eq!(people, Some(("Jakub".into(), vec!["Sam".into(), "Ola".into()])));
        assert!(out.contains(&Out::Send(3, RelayFrame::HostAway)));
    }

    #[test]
    fn an_empty_key_takes_nobodys_place() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        join(&mut h, 2, &code, "Ola", now);
        assert_eq!(join(&mut h, 3, &code, "Ola", now), vec![Out::Send(3, RelayFrame::Error(ErrorCode::NameTaken))]);
    }

    /// DUB-216, B64: a page opened again after the removal was refused once, though it may join.
    #[test]
    fn only_the_page_that_was_removed_is_told() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        join_with(&mut h, 2, &code, "Ola", ("a", ""), now);
        h.on_disconnect(2, now);
        frame(&mut h, 1, ClientFrame::Kick { peer: 1 }, now);
        assert_eq!(join_with(&mut h, 3, &code, "Ola", ("b", "a"), now)[0], Out::Send(3, RelayFrame::Joined { peer: 2, rejoined: false }));
        assert_eq!(join_with(&mut h, 4, &code, "Ola", ("a", ""), now), vec![Out::Send(4, RelayFrame::Kicked), Out::Close(4)]);
    }

    #[test]
    fn players_cannot_take_the_host_name() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        assert_eq!(join(&mut h, 2, &code, "jakub", now), vec![Out::Send(2, RelayFrame::Error(ErrorCode::NameTaken))]);
    }

    /// DUB-18 #5 (review): a player removed while away rejoined as a new player when their
    /// connection came back, and never heard they were removed.
    #[test]
    fn a_player_removed_while_away_is_told_when_they_come_back() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        join(&mut h, 2, &code, "Ola", now);
        h.on_disconnect(2, now);
        assert_eq!(frame(&mut h, 1, ClientFrame::Kick { peer: 1 }, now), vec![Out::Send(1, RelayFrame::PeerLeft { peer: 1 })]);
        assert_eq!(join(&mut h, 3, &code, "ola", now), vec![Out::Send(3, RelayFrame::Kicked), Out::Close(3)]);
        // Then the name is free again.
        assert!(matches!(join(&mut h, 4, &code, "Ola", now)[0], Out::Send(4, RelayFrame::Joined { rejoined: false, .. })));
    }

    #[test]
    fn a_player_leaving_frees_their_name() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        join(&mut h, 2, &code, "Ola", now);
        assert_eq!(frame(&mut h, 2, ClientFrame::Leave, now), vec![Out::Send(1, RelayFrame::PeerLeft { peer: 1 })]);
        assert!(matches!(join(&mut h, 3, &code, "Ola", now)[0], Out::Send(3, RelayFrame::Joined { rejoined: false, .. })));
    }

    #[test]
    fn joining_while_the_host_is_away_says_so() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        h.on_disconnect(1, now);
        assert_eq!(join(&mut h, 2, &code, "Ola", now).last(), Some(&Out::Send(2, RelayFrame::HostAway)));
    }

    #[test]
    fn bad_bytes_get_an_error_back() {
        let mut h = hub();
        let now = Instant::now();
        assert_eq!(h.on_frame(1, &[letsdubit_protocol::VERSION, 99], now), vec![Out::Send(1, RelayFrame::Error(ErrorCode::Malformed))]);
    }

    #[test]
    fn says_who_a_connection_is() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        join(&mut h, 2, &code, "Ola", now);
        assert_eq!(h.member(1), Some(Member::Host { code: code.clone(), name: "Jakub".into() }));
        assert_eq!(h.member(2), Some(Member::Player { code, name: "Ola".into(), device: Device::Browser }));
        assert_eq!(h.member(3), None);
    }

    #[test]
    fn dropping_a_player_removes_them_and_tells_the_host() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        join(&mut h, 2, &code, "Ola", now);
        assert_eq!(
            h.drop_member(2),
            vec![Out::Send(1, RelayFrame::PeerLeft { peer: 1 }), Out::Send(2, RelayFrame::Kicked), Out::Close(2)]
        );
        assert_eq!(h.member(2), None);
        assert_eq!(h.drop_member(1), vec![Out::Send(1, RelayFrame::LobbyClosed), Out::Close(1)]);
        assert_eq!(h.lobbies.len(), 0);
        assert_eq!(h.drop_member(9), vec![Out::Close(9)]);
    }

    // DUB-36 AC13: changing Name in the lobby renames you for everyone.
    #[test]
    fn a_player_renames_and_the_host_hears_it() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        join(&mut h, 2, &code, "Ola", now);
        assert_eq!(
            frame(&mut h, 2, ClientFrame::Rename { name: " Ola K ".into() }, now),
            vec![Out::Send(2, RelayFrame::Renamed { peer: 1, name: "Ola K".into() }), Out::Send(1, RelayFrame::Renamed { peer: 1, name: "Ola K".into() })]
        );
        assert_eq!(h.member(2), Some(Member::Player { code: code.clone(), name: "Ola K".into(), device: Device::Browser }));
        // The old name is free again; the new one is taken.
        assert_eq!(join(&mut h, 3, &code, "Ola", now)[0], Out::Send(3, RelayFrame::Joined { peer: 2, rejoined: false }));
        assert_eq!(join(&mut h, 4, &code, "ola k", now), vec![Out::Send(4, RelayFrame::Error(ErrorCode::NameTaken))]);
    }

    #[test]
    fn a_name_someone_else_has_is_refused() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        join(&mut h, 2, &code, "Ola", now);
        join(&mut h, 3, &code, "Marek", now);
        assert_eq!(frame(&mut h, 2, ClientFrame::Rename { name: "marek".into() }, now), vec![Out::Send(2, RelayFrame::Error(ErrorCode::NameTaken))]);
        assert_eq!(frame(&mut h, 2, ClientFrame::Rename { name: "Jakub".into() }, now), vec![Out::Send(2, RelayFrame::Error(ErrorCode::NameTaken))]);
        assert_eq!(frame(&mut h, 1, ClientFrame::Rename { name: "Ola".into() }, now), vec![Out::Send(1, RelayFrame::Error(ErrorCode::NameTaken))]);
        assert_eq!(frame(&mut h, 2, ClientFrame::Rename { name: "  ".into() }, now), vec![Out::Send(2, RelayFrame::Error(ErrorCode::NameInvalid))]);
        // Your own name in other letters is fine.
        assert_eq!(frame(&mut h, 2, ClientFrame::Rename { name: "OLA".into() }, now), vec![Out::Send(2, RelayFrame::Renamed { peer: 1, name: "OLA".into() }), Out::Send(1, RelayFrame::Renamed { peer: 1, name: "OLA".into() })]);
        assert_eq!(frame(&mut h, 9, ClientFrame::Rename { name: "Bolt".into() }, now), vec![Out::Send(9, RelayFrame::Error(ErrorCode::NotInLobby))]);
    }

    #[test]
    fn the_host_renames_and_players_cannot_take_the_new_name() {
        let mut h = hub();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        assert_eq!(frame(&mut h, 1, ClientFrame::Rename { name: "Kuba".into() }, now), vec![Out::Send(1, RelayFrame::Renamed { peer: HOST, name: "Kuba".into() })]);
        assert_eq!(h.member(1), Some(Member::Host { code: code.clone(), name: "Kuba".into() }));
        assert_eq!(join(&mut h, 2, &code, "kuba", now), vec![Out::Send(2, RelayFrame::Error(ErrorCode::NameTaken))]);
        assert_eq!(join(&mut h, 3, &code, "Jakub", now)[0], Out::Send(3, RelayFrame::Joined { peer: 1, rejoined: false }));
    }

    const MIN: Duration = Duration::from_secs(60);

    fn online() -> Hub<Counter> {
        hub().limited(Limits { lobbies_per_address: 2, lobbies: 3, ..Limits::ONLINE })
    }

    fn from(h: &mut Hub<Counter>, conn: ConnId, ip: &str) {
        h.on_connect(conn, Some(ip.parse().unwrap()));
    }

    /// Jakub, 27 Dec: "stops one ip from making thousands of games".
    #[test]
    fn one_address_has_only_so_many_lobbies() {
        let mut h = online();
        let now = Instant::now();
        for conn in 1..=4 {
            from(&mut h, conn, "203.0.113.7");
        }
        create(&mut h, 1, now);
        create(&mut h, 2, now);
        let make = || ClientFrame::CreateLobby { install_id: "x".into(), host_name: "Jakub".into() };
        // Hanging up doesn't make room: the lobby still waits for its host.
        h.on_disconnect(1, now);
        assert_eq!(frame(&mut h, 3, make(), now), vec![Out::Send(3, RelayFrame::Error(ErrorCode::TooMany))]);
        // Closing one does.
        frame(&mut h, 2, ClientFrame::Leave, now);
        create(&mut h, 3, now);
        // Another address, and one nobody knows, only share the server's room.
        from(&mut h, 5, "203.0.113.8");
        create(&mut h, 5, now);
        assert_eq!(frame(&mut h, 6, make(), now), vec![Out::Send(6, RelayFrame::Error(ErrorCode::ServerFull))]);
    }

    #[test]
    fn a_hosts_name_is_cut_and_cleaned() {
        let mut h = online();
        let now = Instant::now();
        frame(&mut h, 1, ClientFrame::CreateLobby { install_id: "x".into(), host_name: "\u{202e}Ola ".repeat(20_000) }, now);
        assert_eq!(h.member(1).map(|m| matches!(m, Member::Host { name, .. } if name == "Ola Ola Ola Ola Ola Ola")), Some(true));
    }

    fn closing(conns: &[ConnId], seconds: Option<u32>) -> Vec<Out> {
        conns.iter().map(|&c| Out::Send(c, RelayFrame::Closing { seconds })).collect()
    }

    /// Jakub, 27 Dec: "lobby open for 15 mins - close it, even after playing a game when sitting in lobby".
    #[test]
    fn a_lobby_that_waits_too_long_for_a_game_closes_and_everyone_hears_it_first() {
        let mut h = online();
        let t0 = Instant::now();
        let (code, _) = create(&mut h, 1, t0);
        join(&mut h, 2, &code, "Ola", t0);
        // Everyone has the time from the start (Jakub: "a lobby should have lobby timer"), and again every minute.
        assert_eq!(frame(&mut h, 1, ClientFrame::Idle { on: true }, t0), closing(&[2, 1], Some(900)));
        assert_eq!(h.on_tick(t0 + MIN - Duration::from_secs(1)), vec![]);
        assert_eq!(h.on_tick(t0 + MIN), closing(&[2, 1], Some(840)));
        assert_eq!(h.on_tick(t0 + MIN + Duration::from_secs(1)), vec![], "once a minute");
        assert_eq!(h.on_tick(t0 + 10 * MIN), closing(&[2, 1], Some(300)));
        // Whoever comes now hears it too.
        assert!(join(&mut h, 3, &code, "Marta", t0 + 12 * MIN).contains(&Out::Send(3, RelayFrame::Closing { seconds: Some(180) })));
        // Saying again that it waits doesn't give it more time.
        assert_eq!(frame(&mut h, 1, ClientFrame::Idle { on: true }, t0 + 13 * MIN), vec![]);
        assert_eq!(h.on_tick(t0 + 14 * MIN), closing(&[2, 3, 1], Some(60)));
        let mut end = closing(&[2, 3, 1], Some(0));
        end.extend([2, 3, 1].map(|c| Out::Send(c, RelayFrame::LobbyClosed)));
        assert_eq!(h.on_tick(t0 + 15 * MIN), end);
        assert_eq!(join(&mut h, 4, &code, "Late", t0 + 15 * MIN), vec![Out::Send(4, RelayFrame::Error(ErrorCode::NoSuchLobby))]);
    }

    /// A check right before the end once took it for over, and the lobby stayed for ever.
    #[test]
    fn a_lobby_checked_just_before_its_end_still_closes() {
        let mut h = online();
        let t0 = Instant::now();
        create(&mut h, 1, t0);
        frame(&mut h, 1, ClientFrame::Idle { on: true }, t0);
        h.on_tick(t0 + 15 * MIN - Duration::from_nanos(1));
        assert!(h.on_tick(t0 + 15 * MIN).contains(&Out::Send(1, RelayFrame::LobbyClosed)));
    }

    #[test]
    fn a_game_stops_the_time_and_the_lobby_after_it_starts_it_again() {
        let mut h = online();
        let t0 = Instant::now();
        create(&mut h, 1, t0);
        frame(&mut h, 1, ClientFrame::Idle { on: true }, t0);
        h.on_tick(t0 + 10 * MIN);
        assert_eq!(frame(&mut h, 1, ClientFrame::Idle { on: false }, t0 + 11 * MIN), closing(&[1], None));
        assert_eq!(h.on_tick(t0 + 200 * MIN), vec![]);
        assert_eq!(frame(&mut h, 1, ClientFrame::Idle { on: true }, t0 + 200 * MIN), closing(&[1], Some(900)));
    }

    #[test]
    fn a_lobby_of_an_older_app_or_of_a_local_party_stays() {
        let t0 = Instant::now();
        let mut older = online();
        create(&mut older, 1, t0);
        assert_eq!(older.on_tick(t0 + 60 * MIN), vec![]);
        let mut local = Hub::one_lobby(Counter(7), HOST_AWAY_LIMIT);
        create(&mut local, 1, t0);
        assert_eq!(frame(&mut local, 1, ClientFrame::Idle { on: true }, t0), vec![], "no timer either");
        assert_eq!(local.on_tick(t0 + 60 * MIN), vec![]);
    }

    #[test]
    fn only_the_host_says_whether_the_lobby_waits() {
        let mut h = online();
        let now = Instant::now();
        let (code, _) = create(&mut h, 1, now);
        join(&mut h, 2, &code, "Ola", now);
        assert_eq!(frame(&mut h, 2, ClientFrame::Idle { on: false }, now), vec![Out::Send(2, RelayFrame::Error(ErrorCode::NotHost))]);
    }
}
