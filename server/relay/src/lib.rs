//! Let's dub it! relay: forwards messages between a lobby's host and players and stores nothing.
//!
//! `ports` and `rooms` are standard-library only; `adapters` wrap libraries.
//! This file is the runtime: one task owns the lobbies (`rooms::Hub`), and each
//! connection has its own task that reads frames and writes its outbox.

pub mod adapters;
pub mod ports;
pub mod rooms;

use ports::{Connection, Incoming, Listener, Outgoing, Random};
use rooms::{ConnId, Hub, Out};
use std::collections::{HashMap, VecDeque};
use std::time::{Duration, Instant};
use tokio::sync::mpsc;

/// Frames waiting for one slow client before the relay drops it
/// (64 file pieces, about 16 MB).
const OUTBOX_FRAMES: usize = 64;

/// Clients say something (at least "ping") every 10 s; one silent this long is gone.
pub const SILENCE_LIMIT: Duration = Duration::from_secs(30);

enum Event {
    Open(ConnId, mpsc::Sender<Outgoing>),
    Frame(ConnId, Vec<u8>),
    Closed(ConnId),
}

/// Accepts clients forever.
pub async fn serve<L: Listener, R: Random + 'static>(mut listener: L, hub: Hub<R>) {
    let (events, inbox) = mpsc::unbounded_channel();
    tokio::spawn(run_hub(hub, inbox));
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
}

async fn run_hub<R: Random>(mut hub: Hub<R>, mut inbox: mpsc::UnboundedReceiver<Event>) {
    let mut outboxes: HashMap<ConnId, mpsc::Sender<Outgoing>> = HashMap::new();
    let mut tick = tokio::time::interval(Duration::from_secs(1));
    loop {
        let outs = tokio::select! {
            ev = inbox.recv() => match ev {
                None => return,
                Some(Event::Open(id, tx)) => { outboxes.insert(id, tx); continue; }
                Some(Event::Frame(id, bytes)) => hub.on_frame(id, &bytes, Instant::now()),
                Some(Event::Closed(id)) => { outboxes.remove(&id); hub.on_disconnect(id, Instant::now()) }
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
    let mut next = Some(tokio::time::timeout(SILENCE_LIMIT, conn.recv()).await.ok().flatten());
    if events.send(Event::Open(id, tx)).is_err() {
        return;
    }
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
