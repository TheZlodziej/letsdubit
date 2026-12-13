//! Runs the core's HostSession: carries out its effects with a RelayConnector
//! and reports every change of the lobby view.

use dubparty_core::host::{Effect, HostSession, LobbyView, Status};
use dubparty_core::ports::{FrameReceiver, FrameSender, RelayConnector};
use dubparty_protocol::RelayFrame;
use std::collections::VecDeque;
use std::time::Duration;
use tokio::sync::{mpsc, oneshot};
use tokio::time::Instant;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);

pub enum Cmd {
    Start { relay_url: String, install_id: String },
    Leave(oneshot::Sender<()>),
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

pub async fn run<C: RelayConnector>(connector: C, mut cmds: mpsc::UnboundedReceiver<Cmd>, emit: impl Fn(LobbyView)) {
    let mut session = HostSession::new(String::new(), String::new());
    let mut tx: Option<C::Sender> = None;
    let mut rx: Option<C::Receiver> = None;
    let mut retry_at: Option<Instant> = None;
    loop {
        let mut left: Option<oneshot::Sender<()>> = None;
        let effects = tokio::select! {
            cmd = cmds.recv() => match cmd {
                None => return,
                Some(Cmd::Start { relay_url, install_id }) => {
                    if matches!(session.view().status, Status::Idle | Status::Unreachable | Status::Closed) {
                        // The profile may have changed since the last party.
                        session = HostSession::new(install_id, relay_url);
                    }
                    session.host()
                }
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
                    rx = None;
                }
            }
        }
        emit(session.view());
        if let Some(done) = left {
            let _ = done.send(());
        }
    }
}
