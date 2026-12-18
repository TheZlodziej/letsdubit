//! Let's dub it! relay: forwards messages between a lobby's host and players and stores nothing.
//!
//! `ports` and `rooms` are standard-library only; `adapters` wrap libraries.
//! This file is the runtime: one task owns the lobbies (`rooms::Hub`), and each
//! connection has its own task that reads frames and writes its outbox.

pub mod adapters;
pub mod ports;
pub mod rooms;

use letsdubit_protocol::Device;
use ports::{Connection, Incoming, Listener, Outgoing, Random};
use rooms::{ConnId, Hub, Member, Out};
use std::collections::{BTreeMap, HashMap, VecDeque};
use std::future::Future;
use std::net::SocketAddr;
use std::time::{Duration, Instant, SystemTime};
use tokio::sync::{mpsc, oneshot};

/// Frames waiting for one slow client before the relay drops it
/// (64 file pieces, about 16 MB).
const OUTBOX_FRAMES: usize = 64;

/// Clients say something (at least "ping") every 10 s; one silent this long is gone.
pub const SILENCE_LIMIT: Duration = Duration::from_secs(30);

enum Event {
    Open(ConnId, mpsc::Sender<Outgoing>, Option<SocketAddr>),
    Frame(ConnId, Vec<u8>),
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
    serve_owned(listener, hub, |_| {}).0.await
}

/// The server for an owner who watches it (the desktop's local server): `log` gets
/// a line for each connection, lobby, join, leave and disconnect.
pub fn serve_owned<L: Listener, R: Random + 'static>(
    mut listener: L,
    hub: Hub<R>,
    log: impl Fn(String) + Send + 'static,
) -> (impl Future<Output = ()> + Send, Control) {
    let (events, inbox) = mpsc::unbounded_channel();
    let control = Control { events: events.clone() };
    let server = async move {
        tokio::spawn(run_hub(hub, inbox, log));
        let mut next: ConnId = 0;
        loop {
            match listener.accept().await {
                Ok(conn) => {
                    next += 1;
                    tokio::spawn(serve_connection(next, conn, events.clone()));
                }
                Err(e) => eprintln!("relay: client failed to connect: {e}"),
            }
        }
    };
    (server, control)
}

fn who(m: &Option<Member>) -> String {
    match m {
        Some(Member::Host { name, .. } | Member::Player { name, .. }) => name.clone(),
        None => "Someone".into(),
    }
}

/// A log line when a connection starts or stops hosting or playing.
fn changed(before: &Option<Member>, after: &Option<Member>) -> Option<String> {
    match (before, after) {
        (None, Some(Member::Host { code, name })) => Some(format!("{name} made lobby {code}")),
        (None, Some(Member::Player { code, name, .. })) => Some(format!("{name} joined {code}")),
        (Some(Member::Host { code, name }), None) => Some(format!("{name} closed lobby {code}")),
        (Some(Member::Player { code, name, .. }), None) => Some(format!("{name} left {code}")),
        _ => None,
    }
}

async fn run_hub<R: Random>(mut hub: Hub<R>, mut inbox: mpsc::UnboundedReceiver<Event>, log: impl Fn(String)) {
    let mut outboxes: HashMap<ConnId, mpsc::Sender<Outgoing>> = HashMap::new();
    // Who is connected, for the owner: address and since when.
    let mut seen: BTreeMap<ConnId, (Option<SocketAddr>, SystemTime)> = BTreeMap::new();
    let mut tick = tokio::time::interval(Duration::from_secs(1));
    let addr = |a: &Option<SocketAddr>| a.map_or("an unknown address".to_string(), |a| a.ip().to_string());
    loop {
        let outs = tokio::select! {
            ev = inbox.recv() => match ev {
                None => return,
                Some(Event::Open(id, tx, peer)) => {
                    log(format!("Connected {}", addr(&peer)));
                    outboxes.insert(id, tx);
                    seen.insert(id, (peer, SystemTime::now()));
                    continue;
                }
                Some(Event::Frame(id, bytes)) => {
                    let before = hub.member(id);
                    let outs = hub.on_frame(id, &bytes, Instant::now());
                    if let Some(line) = changed(&before, &hub.member(id)) { log(line); }
                    outs
                }
                Some(Event::Closed(id)) => {
                    let m = hub.member(id);
                    if let Some((peer, _)) = seen.remove(&id) {
                        log(format!("{} disconnected ({})", who(&m), addr(&peer)));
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
                        log(format!("{} disconnected by you ({})", who(&m), addr(&peer)));
                    }
                    hub.drop_member(id)
                }
                Some(Event::Stop) => {
                    log("Server stopped".into());
                    for out in hub.close_all() {
                        if let Out::Send(id, frame) = out
                            && let Some(tx) = outboxes.get(&id)
                        {
                            let _ = tx.try_send(Outgoing::Binary(frame.encode()));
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
                    if tx.try_send(Outgoing::Binary(frame.encode())).is_err() {
                        // Too slow or already gone: drop it, as if it disconnected.
                        outboxes.remove(&id);
                        queue.extend(hub.on_disconnect(id, Instant::now()));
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

async fn serve_connection<C: Connection>(id: ConnId, mut conn: C, events: mpsc::UnboundedSender<Event>) {
    let (tx, mut outbox) = mpsc::channel(OUTBOX_FRAMES);
    // The first read completes the WebSocket handshake; after that, reads can
    // be raced against the outbox safely.
    // Tell the hub first, so the owner sees someone who connected but hasn't spoken yet.
    if events.send(Event::Open(id, tx, conn.peer_addr())).is_err() {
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
    loop {
        let incoming = match next.take() {
            Some(m) => m,
            None => tokio::select! {
                m = tokio::time::timeout(SILENCE_LIMIT, conn.recv()) => m.ok().flatten(),
                o = outbox.recv() => {
                    let Some(o) = o else { break };
                    writable = writable && conn.send(o).await.is_ok();
                    continue;
                }
            },
        };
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
                if events.send(Event::Frame(id, b)).is_err() {
                    break;
                }
            }
        }
    }
    let _ = events.send(Event::Closed(id));
}
