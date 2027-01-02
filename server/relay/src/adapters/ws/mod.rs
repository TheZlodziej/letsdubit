//! WebSocket adapter over tokio-tungstenite.

use crate::limits::origin;
use crate::ports::{Connection, Incoming, Listener, Outgoing};
use futures_util::{SinkExt, StreamExt};
use std::io;
use std::net::{IpAddr, Ipv6Addr, SocketAddr};
use crate::adapters::web::{Io, Served, Site};
use std::future::Future;
use std::sync::Arc;
use std::time::Duration;
use tokio::net::{TcpListener, ToSocketAddrs};
use tokio::sync::mpsc;
use tokio::task::JoinHandle;
use letsdubit_protocol::MAX_FRAME;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tokio_tungstenite::{accept_hdr_async_with_config, tungstenite::Message, WebSocketStream};

pub struct WsListener {
    arriving: Arriving,
    local: SocketAddr,
    ipv6_off: bool,
    ip_header: Option<Arc<str>>,
}

enum Arriving {
    /// Every connection is a WebSocket.
    Direct(TcpListener),
    /// With the web app (DUB-31): a task sorts connections and passes on the WebSockets.
    Sorted(mpsc::Receiver<(Io, SocketAddr)>, JoinHandle<()>),
}

impl Drop for WsListener {
    fn drop(&mut self) {
        if let Arriving::Sorted(_, task) = &self.arriving {
            task.abort();
        }
    }
}

impl WsListener {
    /// `[::]:port` listens on IPv6 and IPv4 at once (one dual-stack socket).
    /// If this computer can't do IPv6, it listens on `0.0.0.0:port` instead
    /// and `ipv6_off` says so. Any other address binds as given.
    pub async fn bind(addr: impl ToSocketAddrs) -> io::Result<Self> {
        let (tcp, ipv6_off) = listen(addr).await?;
        Ok(Self { local: tcp.local_addr()?, arriving: Arriving::Direct(tcp), ipv6_off, ip_header: None })
    }

    /// Also serves the web app over https on the same port (DUB-31).
    pub async fn bind_site(addr: impl ToSocketAddrs, site: Site) -> io::Result<Self> {
        let served = Arc::new(Served::new(site)?);
        let (tcp, ipv6_off) = listen(addr).await?;
        let local = tcp.local_addr()?;
        let (tx, rx) = mpsc::channel(64);
        let task = tokio::spawn(async move {
            loop {
                let (stream, peer) = keep_accepting(|| tcp.accept()).await;
                let (served, tx) = (served.clone(), tx.clone());
                // Each on its own task, so a slow client cannot hold up everyone else.
                tokio::spawn(async move {
                    if let Some(io) = served.sort(stream).await {
                        let _ = tx.send((io, peer)).await;
                    }
                });
            }
        });
        Ok(Self { arriving: Arriving::Sorted(rx, task), local, ipv6_off, ip_header: None })
    }

    /// Behind a proxy, the header in which it says whose connection it is, such as "X-Forwarded-For" (DUB-196).
    pub fn with_ip_header(mut self, name: &str) -> Self {
        self.ip_header = Some(name.into());
        self
    }

    /// True when `[::]` was asked for but only IPv4 could be opened.
    pub fn ipv6_off(&self) -> bool {
        self.ipv6_off
    }

    pub fn local_addr(&self) -> SocketAddr {
        self.local
    }
}

/// How long to wait after a connection that failed, so one that keeps failing doesn't keep a processor core busy.
const ACCEPT_AGAIN: Duration = Duration::from_millis(100);

/// The next client. One that fails, or a computer that has no room for another connection just now, doesn't end the
/// server (DUB-157).
async fn keep_accepting<T, F: Future<Output = io::Result<T>>>(mut accept: impl FnMut() -> F) -> T {
    loop {
        match accept().await {
            Ok(client) => return client,
            Err(_) => tokio::time::sleep(ACCEPT_AGAIN).await,
        }
    }
}

/// The listening socket, and whether IPv6 had to be left out.
async fn listen(addr: impl ToSocketAddrs) -> io::Result<(TcpListener, bool)> {
    let addrs: Vec<SocketAddr> = tokio::net::lookup_host(addr).await?.collect();
    if let [SocketAddr::V6(v6)] = addrs.as_slice() {
        if v6.ip().is_unspecified() {
            let v4 = SocketAddr::from(([0, 0, 0, 0], v6.port()));
            // Windows opens [::] beside another program on the same port of one of these, which then gets its connections.
            for ip in [IpAddr::from([0, 0, 0, 0]), IpAddr::from([127, 0, 0, 1]), Ipv6Addr::UNSPECIFIED.into()] {
                match TcpListener::bind((ip, v6.port())).await {
                    Err(e) if e.kind() == io::ErrorKind::AddrInUse => return Err(e),
                    _ => {}
                }
            }
            return match dual_stack(SocketAddr::V6(*v6)) {
                Ok(tcp) => Ok((tcp, false)),
                Err(e) if e.kind() == io::ErrorKind::AddrInUse => Err(e),
                Err(_) => Ok((TcpListener::bind(v4).await?, true)),
            };
        }
    }
    Ok((TcpListener::bind(addrs.as_slice()).await?, false))
}

fn dual_stack(addr: SocketAddr) -> io::Result<TcpListener> {
    use socket2::{Domain, Protocol, Socket, Type};
    let socket = Socket::new(Domain::IPV6, Type::STREAM, Some(Protocol::TCP))?;
    socket.set_only_v6(false)?;
    #[cfg(unix)]
    socket.set_reuse_address(true)?;
    socket.set_nonblocking(true)?;
    socket.bind(&addr.into())?;
    socket.listen(1024)?;
    TcpListener::from_std(socket.into())
}

impl Listener for WsListener {
    type Conn = WsConnection;

    async fn accept(&mut self) -> io::Result<WsConnection> {
        // The WebSocket handshake runs later, on the connection's own task,
        // so a slow client cannot hold up everyone else's accept.
        let (io, peer) = match &mut self.arriving {
            Arriving::Direct(tcp) => {
                let (stream, peer) = keep_accepting(|| tcp.accept()).await;
                (Io::plain(stream), peer)
            }
            Arriving::Sorted(rx, _) => rx.recv().await.ok_or(io::ErrorKind::BrokenPipe)?,
        };
        Ok(WsConnection { state: State::Handshake(Some(io)), peer, ip_header: self.ip_header.clone(), forwarded: None })
    }
}

pub struct WsConnection {
    state: State,
    peer: SocketAddr,
    ip_header: Option<Arc<str>>,
    /// What the proxy said, once the handshake is done.
    forwarded: Option<String>,
}

enum State {
    Handshake(Option<Io>),
    Open(Box<WebSocketStream<Io>>),
    Closed,
}

impl WsConnection {
    async fn ws(&mut self) -> Option<&mut WebSocketStream<Io>> {
        if let State::Handshake(stream) = &mut self.state {
            let stream = stream.take()?;
            // Frames larger than the protocol allows are refused by the library.
            let config = WebSocketConfig::default().max_message_size(Some(MAX_FRAME)).max_frame_size(Some(MAX_FRAME));
            let (name, forwarded) = (&self.ip_header, &mut self.forwarded);
            // The library's own type for a refusal is big; none is made here.
            #[allow(clippy::result_large_err)]
            let read = |asked: &Request, answer: Response| -> Result<Response, ErrorResponse> {
                // A header can come more than once; the proxy's own is the last.
                let said = name.as_deref().and_then(|n| asked.headers().get_all(n).iter().next_back()?.to_str().ok());
                *forwarded = said.map(String::from);
                Ok(answer)
            };
            self.state = match accept_hdr_async_with_config(stream, read, Some(config)).await {
                Ok(ws) => State::Open(Box::new(ws)),
                Err(_) => State::Closed,
            };
        }
        match &mut self.state {
            State::Open(ws) => Some(ws),
            _ => None,
        }
    }
}

impl Connection for WsConnection {
    async fn open(&mut self) {
        let _ = self.ws().await;
    }

    fn origin(&self) -> Option<IpAddr> {
        origin(self.peer.ip(), self.forwarded.as_deref())
    }

    fn peer_addr(&self) -> Option<SocketAddr> {
        // An IPv4 client on the dual-stack socket shows as ::ffff:a.b.c.d.
        Some(match self.peer {
            SocketAddr::V6(v6) => v6.ip().to_ipv4_mapped().map_or(self.peer, |v4| SocketAddr::from((v4, v6.port()))),
            v4 => v4,
        })
    }

    async fn recv(&mut self) -> Option<Incoming> {
        let ws = self.ws().await?;
        loop {
            match ws.next().await? {
                Ok(Message::Text(t)) => return Some(Incoming::Text(t.to_string())),
                Ok(Message::Binary(b)) => return Some(Incoming::Binary(b.to_vec())),
                Ok(Message::Close(_)) | Err(_) => return None,
                Ok(_) => continue, // ping/pong frames are handled by the library
            }
        }
    }

    async fn send(&mut self, msg: Outgoing) -> io::Result<()> {
        let frame = match msg {
            Outgoing::Text(t) => Message::text(t),
            Outgoing::Binary(b) => Message::binary(b),
        };
        match self.ws().await {
            Some(ws) => ws.send(frame).await.map_err(io::Error::other),
            None => Err(io::ErrorKind::NotConnected.into()),
        }
    }

    async fn close(&mut self) {
        // One still in its handshake was sent nothing.
        if let State::Open(ws) = &mut self.state
            && WebSocketStream::close(ws, None).await.is_ok()
        {
            while self.recv().await.is_some() {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// DUB-157: after one failed connection a Local server said Running, but nobody could join.
    #[tokio::test]
    async fn a_failed_connection_doesnt_end_the_server() {
        let mut answers = vec![Ok(7), Err(io::ErrorKind::ConnectionAborted.into()), Err(io::Error::other("too many open files"))];
        assert_eq!(keep_accepting(|| std::future::ready(answers.pop().unwrap())).await, 7);
    }
}
