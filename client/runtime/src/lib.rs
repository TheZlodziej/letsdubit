//! Runs a core `Session` (host or player): carries out its effects with a
//! `RelayConnector`, and reports the view after every change.

use letsdubit_core::ports::{FrameReceiver, FrameSender, RelayConnector};
use letsdubit_core::session::{Effect, Session};
use letsdubit_protocol::RelayFrame;
use std::collections::VecDeque;
use std::time::Duration;
use tokio::sync::{mpsc, oneshot};
use tokio::time::Instant;

pub const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const CLOSE_TIMEOUT: Duration = Duration::from_secs(1);

/// Something to do to the session, e.g. `|s| s.host()`.
pub type Action<S> = Box<dyn FnOnce(&mut S) -> Vec<Effect> + Send>;

pub enum Cmd<S> {
    Do(Action<S>),
    /// Leave, then answer once the relay was told (or there was no connection).
    Leave(oneshot::Sender<()>),
}

/// A handle for sending commands to a running session.
pub struct Handle<S>(pub mpsc::UnboundedSender<Cmd<S>>);

impl<S> Clone for Handle<S> {
    fn clone(&self) -> Self {
        Self(self.0.clone())
    }
}

impl<S: Session + 'static> Handle<S> {
    pub fn act(&self, f: impl FnOnce(&mut S) -> Vec<Effect> + Send + 'static) -> bool {
        self.0.send(Cmd::Do(Box::new(f))).is_ok()
    }

    /// Leaves and waits at most `limit` for the relay to be told.
    pub async fn leave(&self, limit: Duration) {
        let (done, wait) = oneshot::channel();
        if self.0.send(Cmd::Leave(done)).is_ok() {
            let _ = tokio::time::timeout(limit, wait).await;
        }
    }
}

pub fn channel<S>() -> (Handle<S>, mpsc::UnboundedReceiver<Cmd<S>>) {
    let (tx, rx) = mpsc::unbounded_channel();
    (Handle(tx), rx)
}

async fn next_frame<R: FrameReceiver>(rx: &mut Option<R>) -> Option<RelayFrame> {
    match rx {
        Some(r) => r.recv().await,
        None => std::future::pending().await,
    }
}

async fn sleep_until(at: Option<Instant>) {
    match at {
        Some(t) => tokio::time::sleep_until(t).await,
        None => std::future::pending().await,
    }
}

/// Runs until every `Handle` is dropped.
pub async fn run<S: Session, C: RelayConnector>(
    connector: C,
    mut session: S,
    mut cmds: mpsc::UnboundedReceiver<Cmd<S>>,
    emit: impl Fn(&S),
) {
    let mut tx: Option<C::Sender> = None;
    let mut rx: Option<C::Receiver> = None;
    let mut retry_at: Option<Instant> = None;
    loop {
        let mut left: Option<oneshot::Sender<()>> = None;
        let effects = tokio::select! {
            cmd = cmds.recv() => match cmd {
                None => return,
                Some(Cmd::Do(f)) => f(&mut session),
                Some(Cmd::Leave(done)) => {
                    left = Some(done);
                    retry_at = None;
                    session.leave()
                }
            },
            frame = next_frame(&mut rx) => match frame {
                Some(f) => session.frame(f),
                None => {
                    tx = None;
                    rx = None;
                    session.connection_lost()
                }
            },
            _ = sleep_until(retry_at) => {
                retry_at = None;
                session.retry_due()
            }
        };
        let mut queue: VecDeque<Effect> = effects.into();
        while let Some(effect) = queue.pop_front() {
            match effect {
                Effect::Connect(url) => match tokio::time::timeout(CONNECT_TIMEOUT, connector.connect(&url)).await {
                    Ok(Ok((t, r))) => {
                        tx = Some(t);
                        rx = Some(r);
                        queue.extend(session.connected());
                    }
                    _ => queue.extend(session.connection_lost()),
                },
                Effect::Send(frame) => {
                    if let Some(t) = &mut tx
                        && t.send(frame).await.is_err()
                    {
                        tx = None;
                        rx = None;
                        queue.extend(session.connection_lost());
                    }
                }
                Effect::RetryAfter(d) => retry_at = Some(Instant::now() + d),
                Effect::Disconnect => {
                    if let Some(mut t) = tx.take() {
                        t.close().await;
                    }
                    // Read until the relay hangs up too. Dropping a socket with
                    // unread data resets it, and on Windows the relay then loses
                    // what we sent last (such as Leave).
                    if let Some(mut r) = rx.take() {
                        let _ = tokio::time::timeout(CLOSE_TIMEOUT, async { while r.recv().await.is_some() {} }).await;
                    }
                }
            }
        }
        emit(&session);
        if let Some(done) = left {
            let _ = done.send(());
        }
    }
}
