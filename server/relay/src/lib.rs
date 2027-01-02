//! Let's dub it! relay: forwards messages between a lobby's host and players and stores nothing.
//!
//! `ports`, `limits` and `rooms` are standard-library only; `adapters` wrap libraries.
//! This file is the runtime: one task owns the lobbies (`rooms::Hub`), and each
//! connection has its own task that reads frames and writes its outbox.

pub mod adapters;
pub mod limits;
pub mod ports;
pub mod rooms;

use letsdubit_protocol::{coded, Device, ErrorCode, RelayFrame};
use limits::{Gate, Limits, Pass, Refused};
use ports::{Connection, Incoming, Listener, Outgoing, Random};
use rooms::{ConnId, Hub, Member, Out};
use std::collections::{BTreeMap, HashMap, VecDeque};
use std::future::Future;
use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime};
use tokio::sync::mpsc::error::TrySendError;
use tokio::sync::{mpsc, oneshot, OwnedSemaphorePermit, Semaphore};

/// Frames waiting for one slow client before the relay drops it
/// (64 file pieces, about 16 MB).
const OUTBOX_FRAMES: usize = 64;

/// Frames of one player on their way to the host at most; the relay reads their next one once the host has one of them
/// (DUB-157). So seven players sending as fast as they can (42 frames) don't fill the host's outbox, which would drop
/// the host.
const PLAYER_FRAMES: usize = 6;

/// Held by a player's frame until the host has it, or it turns out not to be for the host.
type Room = Arc<OwnedSemaphorePermit>;

/// A frame on its way to a client, and the room it takes up of the player it's from.
type Queued = (Outgoing, Option<Room>);

/// Clients say something (at least "ping") every 10 s; one silent this long is gone.
pub const SILENCE_LIMIT: Duration = Duration::from_secs(30);

/// How long a client may take to read what was sent last, once the relay hangs up.
const CLOSE_LIMIT: Duration = Duration::from_secs(60);

/// How long a client may take to say hello.
const HELLO_LIMIT: Duration = Duration::from_secs(10);

enum Event {
    Open(ConnId, mpsc::Sender<Queued>, Option<SocketAddr>, Option<IpAddr>),
    Frame(ConnId, Vec<u8>, Option<Room>),
    Closed(ConnId),
    People(oneshot::Sender<Vec<Person>>),
    Disconnect(ConnId),
    Stop,
}

/// Someone connected to the server, for its owner (DUB-22).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Person {
    pub id: ConnId,
    pub address: Option<SocketAddr>,
    pub since: SystemTime,
    pub role: Role,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Role {
    /// Connected, not in a lobby (yet).
    Connecting,
    Host { name: String },
    Player { name: String, device: Device },
}

/// The owner's handle on a running server: who is connected, and disconnecting them.
#[derive(Clone)]
pub struct Control {
    events: mpsc::UnboundedSender<Event>,
}

impl Control {
    /// Everyone connected, in the order they connected.
    pub async fn people(&self) -> Vec<Person> {
        let (tx, rx) = oneshot::channel();
        if self.events.send(Event::People(tx)).is_err() {
            return Vec::new();
        }
        rx.await.unwrap_or_default()
    }

    pub fn disconnect(&self, id: ConnId) {
        let _ = self.events.send(Event::Disconnect(id));
    }

    /// Closes every lobby (players are told), then every connection.
    pub fn stop(&self) {
        let _ = self.events.send(Event::Stop);
    }
}

/// Accepts clients forever.
pub async fn serve<L: Listener, R: Random + 'static>(listener: L, hub: Hub<R>) {
    serve_limited(listener, hub, Limits::NONE).await
}

/// The same for a server on the internet: one address, and all of them, can take only so much (DUB-196).
pub async fn serve_limited<L: Listener, R: Random + 'static>(listener: L, hub: Hub<R>, limits: Limits) {
    start(listener, hub.limited(limits), limits, |_| {}).0.await
}

/// The server for an owner who watches it (the desktop's local server): `log` gets
/// a line for each connection, lobby, join, leave and disconnect.
pub fn serve_owned<L: Listener, R: Random + 'static>(
    listener: L,
    hub: Hub<R>,
    log: impl Fn(String) + Send + 'static,
) -> (impl Future<Output = ()> + Send, Control) {
    start(listener, hub, Limits::NONE, log)
}

fn start<L: Listener, R: Random + 'static>(
    mut listener: L,
    hub: Hub<R>,
    limits: Limits,
    log: impl Fn(String) + Send + 'static,
) -> (impl Future<Output = ()> + Send, Control) {
    let (events, inbox) = mpsc::unbounded_channel();
    let control = Control { events: events.clone() };
    let server = async move {
        tokio::spawn(run_hub(hub, inbox, log));
        let gate = Gate::new(limits, Instant::now());
        let mut next: ConnId = 0;
        loop {
            match listener.accept().await {
                Ok(conn) => {
                    next += 1;
                    // Full: it hangs up.
                    if let Some(pass) = gate.arrive() {
                        tokio::spawn(let_in(next, conn, pass, events.clone()));
                    }
                }
                Err(e) => {
                    eprintln!("relay: client failed to connect: {e}");
                    tokio::time::sleep(Duration::from_millis(100)).await;
                }
            }
        }
    };
    (server, control)
}

fn who(m: &Option<Member>) -> String {
    match m {
        Some(Member::Host { name, .. } | Member::Player { name, .. }) => name.clone(),
        None => coded("someone", &[]),
    }
}

/// A log line, coded for the UI, when a connection starts or stops hosting or playing.
fn changed(before: &Option<Member>, after: &Option<Member>) -> Option<String> {
    match (before, after) {
        (None, Some(Member::Host { code, name })) => Some(coded("made", &[("name", name), ("code", code)])),
        (None, Some(Member::Player { code, name, .. })) => Some(coded("joined", &[("name", name), ("code", code)])),
        (Some(Member::Host { code, name }), None) => Some(coded("closed", &[("name", name), ("code", code)])),
        (Some(Member::Player { code, name, .. }), None) => Some(coded("left", &[("name", name), ("code", code)])),
        _ => None,
    }
}

async fn run_hub<R: Random>(mut hub: Hub<R>, mut inbox: mpsc::UnboundedReceiver<Event>, log: impl Fn(String)) {
    let mut outboxes: HashMap<ConnId, mpsc::Sender<Queued>> = HashMap::new();
    // Who is connected, for the owner: address and since when.
    let mut seen: BTreeMap<ConnId, (Option<SocketAddr>, SystemTime)> = BTreeMap::new();
    let mut tick = tokio::time::interval(Duration::from_secs(1));
    let addr = |a: &Option<SocketAddr>| a.map_or_else(|| coded("unknown_address", &[]), |a| a.ip().to_string());
    loop {
        // The player's whose frame this is.
        let mut room: Option<Room> = None;
        let outs = tokio::select! {
            ev = inbox.recv() => match ev {
                None => return,
                Some(Event::Open(id, tx, peer, origin)) => {
                    hub.on_connect(id, origin);
                    log(coded("connected", &[("who", &addr(&peer))]));
                    outboxes.insert(id, tx);
                    seen.insert(id, (peer, SystemTime::now()));
                    continue;
                }
                Some(Event::Frame(id, bytes, from)) => {
                    let before = hub.member(id);
                    // A slow player must not hold up what the host sends the others.
                    room = from.filter(|_| !matches!(before, Some(Member::Host { .. })));
                    let outs = hub.on_frame(id, &bytes, Instant::now());
                    if let Some(line) = changed(&before, &hub.member(id)) { log(line); }
                    outs
                }
                Some(Event::Closed(id)) => {
                    let m = hub.member(id);
                    if let Some((peer, _)) = seen.remove(&id) {
                        log(coded("disconnected", &[("who", &who(&m)), ("address", &addr(&peer))]));
                    }
                    outboxes.remove(&id);
                    hub.on_disconnect(id, Instant::now())
                }
                Some(Event::People(reply)) => {
                    let people = seen.iter().map(|(&id, &(address, since))| Person {
                        id, address, since,
                        role: match hub.member(id) {
                            Some(Member::Host { name, .. }) => Role::Host { name },
                            Some(Member::Player { name, device, .. }) => Role::Player { name, device },
                            None => Role::Connecting,
                        },
                    }).collect();
                    let _ = reply.send(people);
                    continue;
                }
                Some(Event::Disconnect(id)) => {
                    let m = hub.member(id);
                    if let Some((peer, _)) = seen.remove(&id) {
                        log(coded("disconnected_by_you", &[("who", &who(&m)), ("address", &addr(&peer))]));
                    }
                    hub.drop_member(id)
                }
                Some(Event::Stop) => {
                    log(coded("stopped", &[]));
                    for out in hub.close_all() {
                        if let Out::Send(id, frame) = out
                            && let Some(tx) = outboxes.get(&id)
                        {
                            let _ = tx.try_send((Outgoing::Binary(frame.encode()), None));
                        }
                    }
                    // Dropping the outboxes lets each connection flush, then close.
                    return;
                }
            },
            _ = tick.tick() => hub.on_tick(Instant::now()),
        };
        let mut queue: VecDeque<Out> = outs.into();
        while let Some(out) = queue.pop_front() {
            match out {
                Out::Send(id, frame) => {
                    let Some(tx) = outboxes.get(&id) else { continue };
                    match tx.try_send((Outgoing::Binary(frame.encode()), room.clone())) {
                        Ok(()) => {}
                        // Too slow: drop it, as if it disconnected.
                        Err(TrySendError::Full(_)) => {
                            outboxes.remove(&id);
                            queue.extend(hub.on_disconnect(id, Instant::now()));
                        }
                        // Already hung up. Its last frames (such as Leave) and then
                        // Closed are still in the inbox behind this one: let those
                        // say whether it left or dropped (DUB-45).
                        Err(TrySendError::Closed(_)) => {
                            outboxes.remove(&id);
                        }
                    }
                }
                // Dropping the sender lets the connection flush, then close.
                Out::Close(id) => {
                    outboxes.remove(&id);
                }
            }
        }
    }
}

/// Serves a connection if its address may have one more.
async fn let_in<C: Connection>(id: ConnId, mut conn: C, mut pass: Pass, events: mpsc::UnboundedSender<Event>) {
    if conn.origin().is_none() && tokio::time::timeout(HELLO_LIMIT, conn.open()).await.is_err() {
        return;
    }
    match conn.origin().map_or(Ok(()), |ip| pass.belongs_to(ip, Instant::now())) {
        Ok(()) => serve_connection(id, conn, pass, events).await,
        Err(Refused::TooFast) => {}
        Err(Refused::TooMany) => {
            // Answered once it asked for something: hanging up on what it sends would lose the answer.
            let answer = async {
                if let Some(Incoming::Binary(_)) = conn.recv().await {
                    let _ = conn.send(Outgoing::Binary(RelayFrame::Error(ErrorCode::TooMany).encode())).await;
                }
            };
            let _ = tokio::time::timeout(HELLO_LIMIT, answer).await;
        }
    }
}

async fn serve_connection<C: Connection>(id: ConnId, mut conn: C, pass: Pass, events: mpsc::UnboundedSender<Event>) {
    let (tx, mut outbox) = mpsc::channel(OUTBOX_FRAMES);
    // The first read completes the WebSocket handshake; after that, reads can
    // be raced against the outbox safely.
    // Tell the hub first, so the owner sees someone who connected but hasn't spoken yet.
    if events.send(Event::Open(id, tx, conn.peer_addr(), conn.origin())).is_err() {
        return;
    }
    let mut next = Some(tokio::select! {
        m = tokio::time::timeout(SILENCE_LIMIT, conn.recv()) => m.ok().flatten(),
        // The owner disconnected them before they said anything (nothing is sent to
        // a connection before its first frame, so the outbox can only close here).
        None = outbox.recv() => None,
    });
    // A client that leaves may hang up right after its last frame. Writing to
    // it then fails, but what it sent is still waiting to be read: keep reading.
    let mut writable = true;
    let rooms = Arc::new(Semaphore::new(PLAYER_FRAMES));
    // An address that sent a lot is read slower (DUB-196).
    let mut read_at = tokio::time::Instant::now();
    loop {
        let (incoming, room) = match next.take() {
            Some(m) => (m, None),
            None => tokio::select! {
                m = async {
                    let room = rooms.clone().acquire_owned().await.ok().map(Arc::new);
                    tokio::time::sleep_until(read_at).await;
                    (tokio::time::timeout(SILENCE_LIMIT, conn.recv()).await.ok().flatten(), room)
                } => m,
                o = outbox.recv() => {
                    let Some((o, _room)) = o else {
                        // Hanging up on what the client still sends would lose what it hasn't read yet.
                        if writable {
                            let _ = tokio::time::timeout(CLOSE_LIMIT, conn.close()).await;
                        }
                        break;
                    };
                    if writable {
                        // One that takes nothing for this long is gone, as one that says nothing is.
                        let Ok(sent) = tokio::time::timeout(SILENCE_LIMIT, conn.send(o)).await else { break };
                        writable = sent.is_ok();
                    }
                    continue;
                }
            },
        };
        if let Some(m) = &incoming {
            read_at = tokio::time::Instant::now() + pass.read(m.size(), Instant::now());
        }
        match incoming {
            None => break,
            Some(Incoming::Text(t)) => {
                if let Some(answer) = rooms::reply_text(&t)
                    && writable
                {
                    writable = conn.send(Outgoing::Text(answer)).await.is_ok();
                }
            }
            Some(Incoming::Binary(b)) => {
                // A server that stopped hears nothing more, but what it sent still goes out: the outbox ends this.
                let _ = events.send(Event::Frame(id, b, room));
            }
        }
    }
    let _ = events.send(Event::Closed(id));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::adapters::random::OsRandom;
    use crate::rooms::HOST_AWAY_LIMIT;
    use letsdubit_protocol::{ClientFrame, Route};

    async fn next(rx: &mut mpsc::Receiver<Queued>) -> RelayFrame {
        match tokio::time::timeout(Duration::from_secs(5), rx.recv()).await {
            Ok(Some((Outgoing::Binary(b), _))) => RelayFrame::decode(&b).expect("relay frame"),
            other => panic!("expected a frame, got {:?}", other.map(|o| o.is_some())),
        }
    }

    /// DUB-45: the host sends to a player whose connection has just closed, before
    /// the relay reads that player's Leave. The player left; they are not away.
    #[tokio::test]
    async fn a_leave_read_after_a_failed_send_still_counts() {
        let (events, inbox) = mpsc::unbounded_channel();
        tokio::spawn(run_hub(Hub::new(OsRandom, HOST_AWAY_LIMIT), inbox, |_| {}));
        let (host_tx, mut host) = mpsc::channel(OUTBOX_FRAMES);
        let (ola_tx, ola) = mpsc::channel(OUTBOX_FRAMES);
        let frame = |id, f: ClientFrame| Event::Frame(id, f.encode(), None);
        events.send(Event::Open(1, host_tx, None, None)).unwrap();
        events.send(Event::Open(2, ola_tx, None, None)).unwrap();
        events.send(frame(1, ClientFrame::CreateLobby { install_id: "test".into(), host_name: "Jakub".into() })).unwrap();
        let RelayFrame::LobbyCreated { code, .. } = next(&mut host).await else { panic!("no lobby") };
        events.send(frame(2, ClientFrame::Join { code, name: "Ola".into(), device: Device::Browser, key: String::new(), last: String::new() })).unwrap();
        let RelayFrame::PeerJoined { peer, .. } = next(&mut host).await else { panic!("Ola did not join") };

        // Ola's connection read Leave, then hung up; the hub hasn't caught up yet.
        drop(ola);
        events.send(frame(1, ClientFrame::Send { to: Route::AllPlayers, payload: b"lobby".to_vec() })).unwrap();
        events.send(frame(2, ClientFrame::Leave)).unwrap();
        events.send(Event::Closed(2)).unwrap();

        assert_eq!(next(&mut host).await, RelayFrame::PeerLeft { peer });
    }
}
