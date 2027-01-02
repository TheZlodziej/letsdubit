//! Runs a core `Session` (host or player): carries out its effects with a
//! `RelayConnector`, and reports the view after every change.

use letsdubit_core::ports::{FrameReceiver, FrameSender, RelayConnector};
use letsdubit_core::session::{Effect, Session};
use letsdubit_protocol::{ClientFrame, RelayFrame};
use std::collections::VecDeque;
use std::future::Future;
use std::io::ErrorKind;
use std::pin::Pin;
use std::time::Duration;
use tokio::sync::{mpsc, oneshot};
use tokio::task::JoinHandle;
use tokio::time::Instant;

mod left_open;
pub use left_open::{close_for_sure, close_party, end_party, is_open};

pub const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
/// A frame that takes longer means the connection is lost (DUB-121). The biggest is 256 KB.
pub const SEND_TIMEOUT: Duration = Duration::from_secs(30);
/// How long the last frames, such as Leave, may take.
const FLUSH_TIMEOUT: Duration = Duration::from_secs(2);
const CLOSE_TIMEOUT: Duration = Duration::from_secs(1);

/// Something to do to the session, e.g. `|s| s.host()`.
pub type Action<S> = Box<dyn FnOnce(&mut S) -> Vec<Effect> + Send>;

pub enum Cmd<S> {
    Do(Action<S>),
    /// Leave, then answer whether the relay was told. It isn't without a connection, or when the network doesn't take it.
    Leave(oneshot::Sender<bool>),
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

    /// Leaves and waits at most `limit` for the relay to be told. Answers whether it was.
    pub async fn leave(&self, limit: Duration) -> bool {
        let (done, wait) = oneshot::channel();
        self.0.send(Cmd::Leave(done)).is_ok() && matches!(tokio::time::timeout(limit, wait).await, Ok(Ok(true)))
    }
}

pub fn channel<S>() -> (Handle<S>, mpsc::UnboundedReceiver<Cmd<S>>) {
    let (tx, rx) = mpsc::unbounded_channel();
    (Handle(tx), rx)
}

/// An open connection. Frames go out in a task of their own, one at a time, so a network that hangs holds up nothing
/// else (DUB-121).
struct Link<R> {
    rx: R,
    waiting: VecDeque<ClientFrame>,
    sending: bool,
    writer: Writer,
}

struct Writer {
    frames: Option<mpsc::UnboundedSender<ClientFrame>>,
    /// Answers each frame; ends when one couldn't be sent.
    sent: mpsc::UnboundedReceiver<()>,
    /// Whether everything went.
    task: JoinHandle<bool>,
}

impl Drop for Writer {
    fn drop(&mut self) {
        self.task.abort();
    }
}

enum News {
    Frame(RelayFrame),
    Sent,
    Lost,
}

impl<R: FrameReceiver> Link<R> {
    fn new(mut tx: impl FrameSender, rx: R) -> Self {
        let (frames, mut todo) = mpsc::unbounded_channel();
        let (done, sent) = mpsc::unbounded_channel();
        let task = tokio::spawn(async move {
            while let Some(frame) = todo.recv().await {
                if !matches!(tokio::time::timeout(SEND_TIMEOUT, tx.send(frame)).await, Ok(Ok(()))) {
                    return false;
                }
                let _ = done.send(());
            }
            tx.close().await;
            true
        });
        Self { rx, waiting: VecDeque::new(), sending: false, writer: Writer { frames: Some(frames), sent, task } }
    }

    async fn news(&mut self) -> News {
        tokio::select! {
            f = self.rx.recv() => f.map_or(News::Lost, News::Frame),
            s = self.writer.sent.recv() => s.map_or(News::Lost, |_| News::Sent),
        }
    }

    /// Hands the writer the next frame once it's done with the last one.
    fn pump(&mut self) {
        if !self.sending
            && let Some(frame) = self.waiting.pop_front()
            && let Some(frames) = &self.writer.frames
        {
            self.sending = true;
            let _ = frames.send(frame);
        }
    }

    /// Sends what waits and hangs up, giving up when the network doesn't take it. Answers whether the relay got it all: it
    /// hangs up too.
    async fn close(mut self) -> bool {
        if let Some(frames) = self.writer.frames.take() {
            for frame in self.waiting.drain(..) {
                let _ = frames.send(frame);
            }
        }
        if !matches!(tokio::time::timeout(FLUSH_TIMEOUT, &mut self.writer.task).await, Ok(Ok(true))) {
            return false;
        }
        // Read until the relay hangs up too. Dropping a socket with
        // unread data resets it, and on Windows the relay then loses
        // what we sent last (such as Leave).
        tokio::time::timeout(CLOSE_TIMEOUT, async { while self.rx.recv().await.is_some() {} }).await.is_ok()
    }
}

async fn news<R: FrameReceiver>(link: &mut Option<Link<R>>) -> News {
    match link {
        Some(l) => l.news().await,
        None => std::future::pending().await,
    }
}

/// Why there is no connection.
enum Failed {
    Unreachable,
    NotEncrypted,
}

type Opened<R> = Result<Link<R>, Failed>;
type Opening<'a, R> = Pin<Box<dyn Future<Output = Opened<R>> + Send + 'a>>;

fn open<C: RelayConnector>(connector: &C, url: String) -> Opening<'_, C::Receiver> {
    Box::pin(async move {
        match tokio::time::timeout(CONNECT_TIMEOUT, connector.connect(&url)).await {
            Ok(Ok((tx, rx))) => Ok(Link::new(tx, rx)),
            Ok(Err(e)) if e.kind() == ErrorKind::Unsupported => Err(Failed::NotEncrypted),
            _ => Err(Failed::Unreachable),
        }
    })
}

async fn opened<R>(opening: &mut Option<Opening<'_, R>>) -> Opened<R> {
    match opening {
        Some(o) => o.await,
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
    mut emit: impl FnMut(&S),
) {
    let mut link: Option<Link<C::Receiver>> = None;
    let mut opening: Option<Opening<'_, C::Receiver>> = None;
    let mut retry_at: Option<Instant> = None;
    loop {
        let mut left: Option<oneshot::Sender<bool>> = None;
        let effects = tokio::select! {
            cmd = cmds.recv() => match cmd {
                None => return,
                Some(Cmd::Do(f)) => f(&mut session),
                Some(Cmd::Leave(done)) => {
                    left = Some(done);
                    retry_at = None;
                    // Nobody needs what still waits: Leave goes next.
                    if let Some(l) = &mut link {
                        l.waiting.clear();
                    }
                    session.leave()
                }
            },
            news = news(&mut link) => match news {
                News::Frame(f) => {
                    let mut fx = session.waiting(link.as_ref().map_or(0, |l| l.waiting.len()));
                    fx.extend(session.frame(f));
                    fx
                }
                News::Sent => {
                    let mut waiting = 0;
                    if let Some(l) = &mut link {
                        l.sending = false;
                        l.pump();
                        waiting = l.waiting.len();
                    }
                    let fx = session.waiting(waiting);
                    if fx.is_empty() {
                        continue;
                    }
                    fx
                }
                News::Lost => {
                    link = None;
                    session.connection_lost()
                }
            },
            made = opened(&mut opening) => {
                opening = None;
                match made {
                    Ok(l) => {
                        link = Some(l);
                        session.connected()
                    }
                    Err(Failed::NotEncrypted) => session.not_encrypted(),
                    Err(Failed::Unreachable) => session.connection_lost(),
                }
            },
            _ = sleep_until(retry_at) => {
                retry_at = None;
                session.retry_due()
            }
        };
        // Nothing to tell it when the session had nothing to leave.
        let mut told = effects.is_empty();
        for effect in effects {
            match effect {
                Effect::Connect(url) => opening = Some(open(&connector, url)),
                Effect::Send(frame) => {
                    if let Some(l) = &mut link {
                        l.waiting.push_back(frame);
                    }
                }
                Effect::RetryAfter(d) => retry_at = Some(Instant::now() + d),
                Effect::Disconnect => {
                    opening = None;
                    if let Some(l) = link.take() {
                        // Shown at once: hanging up can take a moment.
                        emit(&session);
                        told = l.close().await;
                    }
                }
            }
        }
        if let Some(l) = &mut link {
            l.pump();
        }
        emit(&session);
        if let Some(done) = left {
            let _ = done.send(told);
        }
    }
}
