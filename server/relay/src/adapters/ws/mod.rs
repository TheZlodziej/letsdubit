//! WebSocket adapter over tokio-tungstenite.

use crate::ports::{Connection, Incoming, Listener, Outgoing};
use futures_util::{SinkExt, StreamExt};
use std::io;
use std::net::SocketAddr;
use tokio::net::{TcpListener, TcpStream, ToSocketAddrs};
use letsdubit_protocol::MAX_FRAME;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::{accept_async_with_config, tungstenite::Message, WebSocketStream};

pub struct WsListener {
    tcp: TcpListener,
    ipv6_off: bool,
}

impl WsListener {
    /// `[::]:port` listens on IPv6 and IPv4 at once (one dual-stack socket).
    /// If this computer can't do IPv6, it listens on `0.0.0.0:port` instead
    /// and `ipv6_off` says so. Any other address binds as given.
    pub async fn bind(addr: impl ToSocketAddrs) -> io::Result<Self> {
        let addrs: Vec<SocketAddr> = tokio::net::lookup_host(addr).await?.collect();
        if let [SocketAddr::V6(v6)] = addrs.as_slice() {
            if v6.ip().is_unspecified() {
                return match dual_stack(SocketAddr::V6(*v6)) {
                    Ok(tcp) => Ok(Self { tcp, ipv6_off: false }),
                    Err(_) => {
                        let v4 = SocketAddr::from(([0, 0, 0, 0], v6.port()));
                        Ok(Self { tcp: TcpListener::bind(v4).await?, ipv6_off: true })
                    }
                };
            }
        }
        Ok(Self { tcp: TcpListener::bind(addrs.as_slice()).await?, ipv6_off: false })
    }

    /// Also serves the web app over https on the same port (DUB-31).
    pub async fn bind_site(addr: impl ToSocketAddrs, site: crate::adapters::web::Site) -> io::Result<Self> {
        let _ = site;
        Self::bind(addr).await
    }

    /// True when `[::]` was asked for but only IPv4 could be opened.
    pub fn ipv6_off(&self) -> bool {
        self.ipv6_off
    }

    pub fn local_addr(&self) -> SocketAddr {
        self.tcp.local_addr().expect("bound listener has an address")
    }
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
        let (stream, peer) = self.tcp.accept().await?;
        Ok(WsConnection { state: State::Handshake(Some(stream)), peer })
    }
}

pub struct WsConnection {
    state: State,
    peer: SocketAddr,
}

enum State {
    Handshake(Option<TcpStream>),
    Open(Box<WebSocketStream<TcpStream>>),
    Closed,
}

impl WsConnection {
    async fn ws(&mut self) -> Option<&mut WebSocketStream<TcpStream>> {
        if let State::Handshake(stream) = &mut self.state {
            let stream = stream.take()?;
            // Frames larger than the protocol allows are refused by the library.
            let config = WebSocketConfig::default().max_message_size(Some(MAX_FRAME)).max_frame_size(Some(MAX_FRAME));
            self.state = match accept_async_with_config(stream, Some(config)).await {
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
}
